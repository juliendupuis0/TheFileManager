const { eq, inArray } = require('drizzle-orm');
const db = require('@/database/db.js');
const {
    file,
    directory,
    collection,
    directoryCollections,
    fileCollections,
} = require('@/database/schema.js');

async function collectionByName(name) {
    return db
        .select({ id: collection.id, name: collection.name })
        .from(collection)
        .where(eq(collection.name, name))
        .limit(1);
}

async function allCollections() {
    return db.select({ id: collection.id, name: collection.name }).from(collection);
}

async function getCollectionItems(id) {
    const files = await db
        .select({
            id: file.id,
            name: file.name,
            extension: file.extension,
            date: file.date,
            parentId: file.parentId,
        })
        .from(file)
        .innerJoin(fileCollections, eq(file.id, fileCollections.fileId))
        .where(eq(fileCollections.collectionId, id));
    const directories = await db
        .select({
            id: directory.id,
            name: directory.name,
            parentId: directory.parentId,
            date: directory.date,
        })
        .from(directory)
        .innerJoin(directoryCollections, eq(directory.id, directoryCollections.directoryId))
        .where(eq(directoryCollections.collectionId, id));
    return { files, directories };
}

async function getItemCollectionAssignments(fileIds, directoryIds) {
    const [files, directories] = await Promise.all([
        fileIds.length
            ? db
                .select({ fileId: fileCollections.fileId, collectionId: fileCollections.collectionId })
                .from(fileCollections)
                .where(inArray(fileCollections.fileId, fileIds))
            : [],
        directoryIds.length
            ? db
                .select({
                    directoryId: directoryCollections.directoryId,
                    collectionId: directoryCollections.collectionId,
                })
                .from(directoryCollections)
                .where(inArray(directoryCollections.directoryId, directoryIds))
            : [],
    ]);
    return { files, directories };
}

async function replaceFileCollections(fileId, collectionIds) {
    return db.transaction(async (tx) => {
        await tx.delete(fileCollections).where(eq(fileCollections.fileId, fileId));
        if (collectionIds.length > 0) {
            await tx.insert(fileCollections).values(
                collectionIds.map((collectionId) => ({ fileId, collectionId })),
            );
        }
    });
}

async function replaceDirectoryCollections(directoryId, collectionIds) {
    return db.transaction(async (tx) => {
        await tx.delete(directoryCollections).where(eq(directoryCollections.directoryId, directoryId));
        if (collectionIds.length > 0) {
            await tx.insert(directoryCollections).values(
                collectionIds.map((collectionId) => ({ directoryId, collectionId })),
            );
        }
    });
}

async function getFileCollections(fileId) {
    return db
        .select({ id: collection.id, name: collection.name })
        .from(collection)
        .innerJoin(fileCollections, eq(collection.id, fileCollections.collectionId))
        .innerJoin(file, eq(file.id, fileCollections.fileId))
        .where(eq(file.id, fileId));
}

async function getDirectoryCollections(directoryId) {
    return db
        .select({ id: collection.id, name: collection.name })
        .from(collection)
        .innerJoin(directoryCollections, eq(collection.id, directoryCollections.collectionId))
        .innerJoin(directory, eq(directory.id, directoryCollections.directoryId))
        .where(eq(directory.id, directoryId));
}

async function createCollection(name) {
    return db.insert(collection).values({ name }).returning();
}

module.exports = {
    allCollections,
    collectionByName,
    getCollectionItems,
    getItemCollectionAssignments,
    replaceFileCollections,
    replaceDirectoryCollections,
    getFileCollections,
    getDirectoryCollections,
    createCollection,
};
