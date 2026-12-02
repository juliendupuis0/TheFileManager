// database/seed.js: fills the database with test data.
// Run from the ROOT of the project: npm run seed-db
//
// Ids are autoIncrement: we get them back with .returning(),
// except for the special collections "Récents" and "Favoris" (fixed ids).
//
// WARNING: the script EMPTIES the tables before filling them.
// Only use it on your development database.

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

// Empty the S3 bucket: files are stored under the key = file id,
// so old objects would no longer match anything after the seed.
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

// Turn an array of rows into an object { name: id } to find an id by its name
const idsByName = (rows) => Object.fromEntries(rows.map((r) => [r.name, r.id]));

async function seed() {
    // 0) Connect to S3 first (waits for it if it is still starting, and creates the bucket).
    //    If S3 is not reachable, the seed stops here, before the tables are emptied.
    await initializeStorage();

    // 1) Empty the tables: first those with foreign keys,
    //    then the parent tables. (No .where() here: on purpose.)
    await db.delete(fileCollections);
    await db.delete(directoryCollections);
    await db.delete(versions);
    await db.delete(file);
    await db.delete(collection);
    await db.delete(directory);

    // The S3 storage is emptied too
    await emptyBucket();

    // 2) The 5 folders: 3 at the root, 2 sub-folders.
    //    2 pinned folders: Documents and Projets.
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

    // 3) The 5 collections: 2 special ones (fixed ids 1 and 2) + 3 normal ones (generated ids).
    //    Ids 1 and 2 are reserved for "Récents" and "Favoris": the model
    //    refuses to rename or delete them (see config/collections.js).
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


    // 4) The 5 files. 2 pinned files: rapport and photo-vacances.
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

    //    Each file gets a small text content in S3 so it can be downloaded.
    for (const [name, id] of Object.entries(files)) {
        await s3.send(new PutObjectCommand({
            Bucket: bucket,
            Key: String(id),
            Body: `Fichier de démonstration « ${name} » créé par la seed.\n`,
            ContentType: "text/plain; charset=utf-8",
        }));
    }

    // 5) The 10 versions
    //    - one file OR one directory per version (the other column stays empty)
    //    - several versions of the same file: rapport (x3), budget (x2)
    //    - several versions of the same directory: Projets (x2)
    await db.insert(versions).values([
        // rapport: 3 versions
        { type: "creation", fileId: files["rapport"], date: daysAgo(30) },
        { type: "modification", fileId: files["rapport"], date: daysAgo(20) },
        { type: "modification", fileId: files["rapport"], date: daysAgo(5) },
        // budget: 2 versions
        { type: "creation", fileId: files["budget"], date: daysAgo(15) },
        { type: "renommage", fileId: files["budget"], date: daysAgo(2) },
        // photo-vacances: 1 version
        { type: "creation", fileId: files["photo-vacances"], date: daysAgo(10) },
        // Projets: 2 versions
        { type: "creation", directoryId: directories["Projets"], date: daysAgo(25) },
        { type: "renommage", directoryId: directories["Projets"], date: daysAgo(3) },
        // Documents: 1 version
        { type: "creation", directoryId: directories["Documents"], date: daysAgo(40) },
        // Images: 1 version
        { type: "creation", directoryId: directories["Images"], date: daysAgo(12) },
    ]);

    // 6) The link tables (file <-> collection, folder <-> collection).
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

    console.log("Seed terminée : 5 dossiers, 5 fichiers, 5 collections, 10 versions, 4 éléments épinglés.");
}

seed().catch((error) => {
    console.error("Erreur pendant la seed :", error);
    process.exit(1);
});
