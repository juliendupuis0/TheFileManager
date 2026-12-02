// Model of collections, and of the links between collections and files / folders
// (tables "fileCollections" and "directoryCollections": a file can be in several
// collections, and a collection can contain several files).
const { eq, and, asc, desc, gte, count, max } = require("drizzle-orm");
const db = require("@/database/db.js");
const { file, directory, collection, directoryCollections, fileCollections, versions } = require("@/database/schema.js");
const { RECENTS_ID, FAVORIS_ID } = require("@/config/collections.js");

//_________________________________________________read_______________________________________________________

// Like every Drizzle select, returns an array: [collection] or [] if not found
async function collectionById(id) {
   return await db.select({id : collection.id, name : collection.name }).from(collection).where(eq(collection.id,id));
}

// All collections, sorted by name
async function allCollections() {
   return await db.select({id : collection.id, name : collection.name }).from(collection).orderBy(asc(collection.name));
}

// [collection] with this exact name, or [] (the name is UNIQUE in the database)
async function collectionByName(name) {
   return await db.select({id : collection.id, name : collection.name }).from(collection).where(eq(collection.name,name)).limit(1);
}

// Files in collection `id`, sorted by name
async function filesOfCollection(id) {
   return await db.select({ id: file.id, name: file.name, extension: file.extension, date: file.date, pinned: file.pinned })
      .from(file)
      .innerJoin(fileCollections, eq(file.id, fileCollections.fileId))
      .where(eq(fileCollections.collectionId, id))
      .orderBy(asc(file.name));
}

// Folders in collection `id`, sorted by name
async function directoriesOfCollection(id) {
   return await db.select({ id: directory.id, name: directory.name, date: directory.date, pinned: directory.pinned })
      .from(directory)
      .innerJoin(directoryCollections, eq(directory.id, directoryCollections.directoryId))
      .where(eq(directoryCollections.collectionId, id))
      .orderBy(asc(directory.name));
}

// Number of items (files + folders) in each collection: { [collectionId]: number }.
// GROUP BY counts the links of each collection in SQL.
async function collectionItemCounts() {
   const counts = {};
   const fileCounts = await db.select({ id: fileCollections.collectionId, n: count() })
      .from(fileCollections).groupBy(fileCollections.collectionId);
   const directoryCounts = await db.select({ id: directoryCollections.collectionId, n: count() })
      .from(directoryCollections).groupBy(directoryCollections.collectionId);
   for (const { id, n } of [...fileCounts, ...directoryCounts]) {
      counts[id] = (counts[id] ?? 0) + n;
   }
   return counts;
}

// Collections that contain file `id`
async function collectionsOfFile(id) {
    return await db.select({id : collection.id, name : collection.name })
  .from(collection)
  .innerJoin(fileCollections,eq(collection.id,fileCollections.collectionId))
  .innerJoin(file,eq(file.id,fileCollections.fileId))
  .where(eq(file.id,id));
}

// Collections that contain folder `id`
async function collectionsOfDirectory(id) {
   return await db.select({id : collection.id, name : collection.name })
  .from(collection)
  .innerJoin(directoryCollections,eq(collection.id,directoryCollections.collectionId))
  .innerJoin(directory,eq(directory.id,directoryCollections.directoryId))
  .where(eq(directory.id,id));
}

// Content of "Récents", computed from the versions: the files and folders that have a
// version (creation, modification, rename, move) in the last `days` days, most recent first.
// `lastDate` = date of their last version (MAX in SQL).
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

//_________________________________________________create_______________________________________________________

async function setNewCollection(name) {
   return await db.insert(collection).values({ name: name}).returning();
}

// Add a file to a collection.
// onConflictDoNothing: adding the same file twice does not raise an error.
async function setCollectionToFile(idfile,idcollection) {
   return await db.insert(fileCollections).values({fileId: idfile,collectionId: idcollection}).onConflictDoNothing().returning();
}

// Add a folder to a collection (same as setCollectionToFile)
async function setCollectionToDirectory(iddirectory,idcollection) {
   return await db.insert(directoryCollections).values({directoryId: iddirectory,collectionId: idcollection}).onConflictDoNothing().returning();
}

//_________________________________________________update_______________________________________________________

// "Récents" and "Favoris" can never be renamed: the model refuses it even if a route forgets to check
async function updateCollectionName(id, newName) {
   if (id==RECENTS_ID) {
      throw new Error("Récents cannot be renamed");
   }
   else if (id==FAVORIS_ID) {
      throw new Error("Favoris cannot be renamed");
   }
   return await db.update(collection).set({name: newName}).where(eq(collection.id,id)).returning();
}

// Replace all the collections of a file with `collectionIds` (checkboxes of a form).
// Transaction: either both the delete and the insert are applied, or neither.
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

//_________________________________________________delete_______________________________________________________

// Delete a collection and its links. The files and folders themselves are kept.
// "Récents" and "Favoris" can never be deleted.
async function deleteCollection(id) {
   if (id==RECENTS_ID) {
      throw new Error("Récents cannot be deleted");
   }
   else if (id==FAVORIS_ID) {
      throw new Error("Favoris cannot be deleted");
   }
   // Transaction: either everything is deleted, or nothing
   return await db.transaction(async (tx) => {
      await tx.delete(fileCollections).where(eq(fileCollections.collectionId,id));
      await tx.delete(directoryCollections).where(eq(directoryCollections.collectionId,id));
      return await tx.delete(collection).where(eq(collection.id,id)).returning();
   });
}

// Remove a file from a collection (the file itself is kept)
async function supprCollectionToFile(idfile,idcollection) {
   return await db.delete(fileCollections).where(and(eq(fileCollections.collectionId,idcollection), eq(fileCollections.fileId,idfile)));
}

// Remove a folder from a collection (the folder itself is kept)
async function supprCollectionToDirectory(iddirectory,idcollection) {
   return await db.delete(directoryCollections).where(and(eq(directoryCollections.collectionId,idcollection), eq(directoryCollections.directoryId,iddirectory)));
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
