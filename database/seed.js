// database/seed.js : remplit la base avec des données de test.
// Lancer depuis la RACINE du projet : npm run seed-db
//
// Les id sont en autoIncrement : on les récupère avec .returning(),
// sauf pour les collections spéciales "Récents" et "Favoris" (ids fixes).
//
// ATTENTION : le script VIDE les tables avant de les remplir.
// À utiliser uniquement sur ta base de développement.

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

// Vide le bucket S3 : les fichiers sont stockés sous la clé = id du fichier,
// les anciens objets ne correspondraient plus à rien après la seed.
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

// Date il y a n jours (pour avoir des dates de versions différentes)
const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

// Transforme un tableau de lignes en objet { nom: id } pour retrouver un id par son nom
const idsByName = (rows) => Object.fromEntries(rows.map((r) => [r.name, r.id]));

async function seed() {
    // 1) On vide les tables : d'abord celles qui ont des clés étrangères,
    //    ensuite les tables parentes. (Pas de .where() ici : c'est voulu.)
    await db.delete(fileCollections);
    await db.delete(directoryCollections);
    await db.delete(versions);
    await db.delete(file);
    await db.delete(collection);
    await db.delete(directory);

    // Le stockage S3 est vidé aussi (le bucket est créé s'il n'existe pas).
    await initializeStorage();
    await emptyBucket();

    // 2) Les 5 dossiers : 3 à la racine, 2 sous-dossiers.
    //    2 dossiers épinglés : Documents et Projets.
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

    // 3) Les 5 collections : 2 spéciales (ids fixes 1 et 2) + 3 classiques (ids générés).
    //    Les ids 1 et 2 sont réservés à "Récents" et "Favoris" : le modèle
    //    refuse de les supprimer (voir PROTECTED_COLLECTION_IDS).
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


    // 4) Les 5 fichiers. 2 fichiers épinglés : rapport et photo-vacances.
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

    //    Chaque fichier reçoit un petit contenu texte dans S3 pour pouvoir être téléchargé.
    for (const [name, id] of Object.entries(files)) {
        await s3.send(new PutObjectCommand({
            Bucket: bucket,
            Key: String(id),
            Body: `Fichier de démonstration « ${name} » créé par la seed.\n`,
            ContentType: "text/plain; charset=utf-8",
        }));
    }

    // 5) Les 10 versions
    //    - un file OU un directory par version (l'autre colonne reste vide)
    //    - plusieurs versions sur un même file : rapport (x3), budget (x2)
    //    - plusieurs versions sur un même directory : Projets (x2)
    await db.insert(versions).values([
        // rapport : 3 versions
        { type: "creation", fileId: files["rapport"], date: daysAgo(30) },
        { type: "modification", fileId: files["rapport"], date: daysAgo(20) },
        { type: "modification", fileId: files["rapport"], date: daysAgo(5) },
        // budget : 2 versions
        { type: "creation", fileId: files["budget"], date: daysAgo(15) },
        { type: "renommage", fileId: files["budget"], date: daysAgo(2) },
        // photo-vacances : 1 version
        { type: "creation", fileId: files["photo-vacances"], date: daysAgo(10) },
        // Projets : 2 versions
        { type: "creation", directoryId: directories["Projets"], date: daysAgo(25) },
        { type: "renommage", directoryId: directories["Projets"], date: daysAgo(3) },
        // Documents : 1 version
        { type: "creation", directoryId: directories["Documents"], date: daysAgo(40) },
        // Images : 1 version
        { type: "creation", directoryId: directories["Images"], date: daysAgo(12) },
    ]);

    // 6) Les tables de liaison.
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
