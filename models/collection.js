// Database queries for collections and their links to files and folders (N-N relation)
const { eq, and, asc, desc, gte, count, max } = require('drizzle-orm');
const db = require('@/database/db.js');
const { file, directory, collection, directoryCollections, fileCollections, versions } = require('@/database/schema.js');
const { RECENTS_ID, FAVORIS_ID } = require('@/config/collections.js');

// ---------- Read ----------

// Returns [collection], or [] if not found
async function collectionById(id) {
    return db.select({ id: collection.id, name: collection.name })
        .from(collection)
        .where(eq(collection.id, id));
}

// All collections, sorted by name
async function allCollections() {
    return db.select({ id: collection.id, name: collection.name })
        .from(collection)
        .orderBy(asc(collection.name));
}

// Returns [collection] with this name, or []
async function collectionByName(name) {
    return db.select({ id: collection.id, name: collection.name })
        .from(collection)
        .where(eq(collection.name, name))
        .limit(1);
}

// Files in collection `id`, sorted by name
async function filesOfCollection(id) {
    return db.select({ id: file.id, name: file.name, extension: file.extension, date: file.date, pinned: file.pinned })
        .from(file)
        .innerJoin(fileCollections, eq(file.id, fileCollections.fileId))
        .where(eq(fileCollections.collectionId, id))
        .orderBy(asc(file.name));
}

// Folders in collection `id`, sorted by name
async function directoriesOfCollection(id) {
    return db.select({ id: directory.id, name: directory.name, date: directory.date, pinned: directory.pinned })
        .from(directory)
        .innerJoin(directoryCollections, eq(directory.id, directoryCollections.directoryId))
        .where(eq(directoryCollections.collectionId, id))
        .orderBy(asc(directory.name));
}

// Number of files and folders in each collection: { collectionId: number } (GROUP BY)
async function collectionItemCounts() {
    const counts = {};
    const fileCounts = await db.select({ id: fileCollections.collectionId, n: count() })
        .from(fileCollections)
        .groupBy(fileCollections.collectionId);
    const directoryCounts = await db.select({ id: directoryCollections.collectionId, n: count() })
        .from(directoryCollections)
        .groupBy(directoryCollections.collectionId);
    for (const { id, n } of [...fileCounts, ...directoryCounts]) {
        counts[id] = (counts[id] ?? 0) + n;
    }
    return counts;
}

// Collections that contain file `id`
async function collectionsOfFile(id) {
    return db.select({ id: collection.id, name: collection.name })
        .from(collection)
        .innerJoin(fileCollections, eq(collection.id, fileCollections.collectionId))
        .innerJoin(file, eq(file.id, fileCollections.fileId))
        .where(eq(file.id, id));
}

// Collections that contain folder `id`
async function collectionsOfDirectory(id) {
    return db.select({ id: collection.id, name: collection.name })
        .from(collection)
        .innerJoin(directoryCollections, eq(collection.id, directoryCollections.collectionId))
        .innerJoin(directory, eq(directory.id, directoryCollections.directoryId))
        .where(eq(directory.id, id));
}

// Content of "Récents": files and folders with a version in the last `days` days.
// lastDate = date of their last version.
async function recentItems(days = 7) {
    const dateMin = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const lastDate = max(versions.date);

    const files = await db.select({ id: file.id, name: file.name, extension: file.extension, pinned: file.pinned, lastDate })
        .from(file)
        .innerJoin(versions, eq(versions.fileId, file.id))
        .where(gte(versions.date, dateMin))
        .groupBy(file.id)
        .orderBy(desc(lastDate));

    const directories = await db.select({ id: directory.id, name: directory.name, pinned: directory.pinned, lastDate })
        .from(directory)
        .innerJoin(versions, eq(versions.directoryId, directory.id))
        .where(gte(versions.date, dateMin))
        .groupBy(directory.id)
        .orderBy(desc(lastDate));

    return { files, directories };
}

// ---------- Create ----------

// Create a collection
async function setNewCollection(name) {
    return db.insert(collection).values({ name }).returning();
}

// Add a file to a collection (no error if it is already in it)
async function setCollectionToFile(fileId, collectionId) {
    return db.insert(fileCollections).values({ fileId, collectionId }).onConflictDoNothing().returning();
}

// Add a folder to a collection (same as setCollectionToFile)
async function setCollectionToDirectory(directoryId, collectionId) {
    return db.insert(directoryCollections).values({ directoryId, collectionId }).onConflictDoNothing().returning();
}

// ---------- Update ----------

// Rename a collection ("Récents" and "Favoris" are refused)
async function updateCollectionName(id, newName) {
    if (id === RECENTS_ID) {
        throw new Error('Récents cannot be renamed');
    } else if (id === FAVORIS_ID) {
        throw new Error('Favoris cannot be renamed');
    }
    return db.update(collection).set({ name: newName }).where(eq(collection.id, id)).returning();
}

// Replace all the collections of a file (checkboxes of the edit form)
async function setFileCollections(fileId, collectionIds) {
    return db.transaction(async (tx) => {
        await tx.delete(fileCollections).where(eq(fileCollections.fileId, fileId));
        if (collectionIds.length > 0) {
            await tx.insert(fileCollections).values(
                collectionIds.map((collectionId) => ({ fileId, collectionId })),
            );
        }
    });
}

// Same as setFileCollections, for a folder
async function setDirectoryCollections(directoryId, collectionIds) {
    return db.transaction(async (tx) => {
        await tx.delete(directoryCollections).where(eq(directoryCollections.directoryId, directoryId));
        if (collectionIds.length > 0) {
            await tx.insert(directoryCollections).values(
                collectionIds.map((collectionId) => ({ directoryId, collectionId })),
            );
        }
    });
}

// ---------- Delete ----------

// Delete a collection and its links (the items are kept). Refused for "Récents" and "Favoris".
async function deleteCollection(id) {
    if (id === RECENTS_ID) {
        throw new Error('Récents cannot be deleted');
    } else if (id === FAVORIS_ID) {
        throw new Error('Favoris cannot be deleted');
    }
    return db.transaction(async (tx) => {
        await tx.delete(fileCollections).where(eq(fileCollections.collectionId, id));
        await tx.delete(directoryCollections).where(eq(directoryCollections.collectionId, id));
        return tx.delete(collection).where(eq(collection.id, id)).returning();
    });
}

// Remove a file from a collection (the file itself is kept)
async function supprCollectionToFile(fileId, collectionId) {
    return db.delete(fileCollections)
        .where(and(eq(fileCollections.collectionId, collectionId), eq(fileCollections.fileId, fileId)));
}

// Remove a folder from a collection (the folder itself is kept)
async function supprCollectionToDirectory(directoryId, collectionId) {
    return db.delete(directoryCollections)
        .where(and(eq(directoryCollections.collectionId, collectionId), eq(directoryCollections.directoryId, directoryId)));
}

module.exports = {
    collectionById,
    allCollections,
    collectionByName,
    filesOfCollection,
    directoriesOfCollection,
    collectionItemCounts,
    collectionsOfFile,
    collectionsOfDirectory,
    recentItems,
    setNewCollection,
    setCollectionToFile,
    setCollectionToDirectory,
    updateCollectionName,
    setFileCollections,
    setDirectoryCollections,
    deleteCollection,
    supprCollectionToFile,
    supprCollectionToDirectory,
};
