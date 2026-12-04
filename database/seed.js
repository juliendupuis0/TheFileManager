// Fills the database with test data: npm run seed-db
// WARNING: it empties the tables and the S3 storage first.

const db = require("./db");
const {
    directory,
    collection,
    file,
    versions,
    fileCollections,
    directoryCollections,
} = require("./schema");
const { RECENTS_ID, FAVORIS_ID } = require("../config/collections");
const { s3, initializeStorage } = require("../config/s3");
const {
    ListObjectsV2Command,
    DeleteObjectsCommand,
    PutObjectCommand,
} = require("@aws-sdk/client-s3");

const bucket = process.env.S3_BUCKET;

// Empty the S3 bucket (old contents would no longer match the new ids)
async function emptyBucket() {
    let token;
    do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: token }));
        const objects = (page.Contents ?? []).map(({ Key }) => ({ Key }));
        if (objects.length > 0) {
            await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: objects, Quiet: true } }));
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
}

// Date n days ago (to get different version dates)
const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

// Rows -> { name: id }, to find an id by its name
const idsByName = (rows) => Object.fromEntries(rows.map((r) => [r.name, r.id]));

async function seed() {
    // 0) Connect to S3 first: if it fails, nothing has been emptied yet
    await initializeStorage();

    // 1) Empty the tables, those with foreign keys first
    await db.delete(fileCollections);
    await db.delete(directoryCollections);
    await db.delete(versions);
    await db.delete(file);
    await db.delete(collection);
    await db.delete(directory);

    await emptyBucket();

    // 2) 5 folders (2 sub-folders, 2 pinned)
    const rootDirectories = idsByName(
        await db
            .insert(directory)
            .values([
                { name: "Documents", pinned: true },
                { name: "Images" },
                { name: "Téléchargements" },
            ])
            .returning(),
    );
    const childDirectories = idsByName(
        await db
            .insert(directory)
            .values([
                { name: "Projets", parentId: rootDirectories["Documents"], pinned: true },
                { name: "Archives", parentId: rootDirectories["Images"] },
            ])
            .returning(),
    );
    const directories = { ...rootDirectories, ...childDirectories };

    // 3) 5 collections: "Récents" and "Favoris" (fixed ids 1 and 2) + 3 others
    await db.insert(collection).values([
        { id: RECENTS_ID, name: "Récents" },
        { id: FAVORIS_ID, name: "Favoris" },
    ]);
    const collections = idsByName(
        await db
            .insert(collection)
            .values([{ name: "Travail" }, { name: "Perso" }, { name: "À archiver" }])
            .returning(),
    );

    collections["Favoris"] = FAVORIS_ID;

    // 4) 5 files (2 pinned)
    const files = idsByName(
        await db
            .insert(file)
            .values([
                { name: "rapport", extension: "pdf", parentId: directories["Documents"], pinned: true },
                { name: "budget", extension: "xlsx", parentId: directories["Documents"] },
                { name: "photo-vacances", extension: "jpg", parentId: directories["Images"], pinned: true },
                { name: "notes", extension: "txt", parentId: directories["Projets"] },
                { name: "presentation", extension: "pptx", parentId: directories["Projets"] },
            ])
            .returning(),
    );

    // Each file gets a small content in S3, so it can be downloaded
    for (const [name, id] of Object.entries(files)) {
        await s3.send(new PutObjectCommand({
            Bucket: bucket,
            Key: String(id),
            Body: `Fichier de démonstration « ${name} » créé par la seed.\n`,
            ContentType: "text/plain; charset=utf-8",
        }));
    }

    // 5) 10 versions, several for the same file or folder
    await db.insert(versions).values([
        { type: "creation", fileId: files["rapport"], date: daysAgo(30) },
        { type: "modification", fileId: files["rapport"], date: daysAgo(20) },
        { type: "modification", fileId: files["rapport"], date: daysAgo(5) },
        { type: "creation", fileId: files["budget"], date: daysAgo(15) },
        { type: "renommage", fileId: files["budget"], date: daysAgo(2) },
        { type: "creation", fileId: files["photo-vacances"], date: daysAgo(10) },
        { type: "creation", directoryId: directories["Projets"], date: daysAgo(25) },
        { type: "renommage", directoryId: directories["Projets"], date: daysAgo(3) },
        { type: "creation", directoryId: directories["Documents"], date: daysAgo(40) },
        { type: "creation", directoryId: directories["Images"], date: daysAgo(12) },
    ]);

    // 6) Links files / folders <-> collections
    await db.insert(fileCollections).values([
        { fileId: files["rapport"], collectionId: collections["Travail"] },
        { fileId: files["budget"], collectionId: collections["Travail"] },
        { fileId: files["photo-vacances"], collectionId: collections["Perso"] },
        { fileId: files["photo-vacances"], collectionId: collections["Favoris"] },
        { fileId: files["presentation"], collectionId: collections["Favoris"] },
        { fileId: files["notes"], collectionId: collections["À archiver"] },
    ]);

    await db.insert(directoryCollections).values([
        { directoryId: directories["Projets"], collectionId: collections["Travail"] },
        { directoryId: directories["Images"], collectionId: collections["Favoris"] },
        { directoryId: directories["Archives"], collectionId: collections["À archiver"] },
    ]);

    console.log("Seed done: 5 folders, 5 files, 5 collections, 10 versions, 4 pinned items.");
}

seed().catch((error) => {
    console.error("Error during the seed:", error);
    process.exit(1);
});
