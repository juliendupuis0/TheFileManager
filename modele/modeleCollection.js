const { eq, and, gte, asc, count, inArray } = require("drizzle-orm");
const db = require("@/database/db.js");
const { file, directory, collection, directoryCollections, fileCollections } = require("@/database/schema.js");

//_________________________________________________accesseurs_______________________________________________________

async function collectionById(id) {
   return await db.select({id : collection.id, name : collection.name }).from(collection).where(eq(collection.id,id));
}

async function allCollections() {
   return await db.select({id : collection.id, name : collection.name }).from(collection);
}

async function allCollectionsWithCounts() {
   const [collections, fileCounts, directoryCounts] = await Promise.all([
      db.select({ id: collection.id, name: collection.name }).from(collection).orderBy(asc(collection.name)),
      db.select({ collectionId: fileCollections.collectionId, count: count() })
         .from(fileCollections)
         .groupBy(fileCollections.collectionId),
      db.select({ collectionId: directoryCollections.collectionId, count: count() })
         .from(directoryCollections)
         .groupBy(directoryCollections.collectionId),
   ]);
   const countsByCollection = new Map();

   for (const item of [...fileCounts, ...directoryCounts]) {
      countsByCollection.set(
         item.collectionId,
         (countsByCollection.get(item.collectionId) || 0) + item.count,
      );
   }

   return collections.map((item) => ({
      ...item,
      itemCount: countsByCollection.get(item.id) || 0,
   }));
}

async function getDashboardItems(collectionIds) {
   if (collectionIds.length === 0) return [];

   const [files, directories] = await Promise.all([
      db.select({
         id: file.id,
         name: file.name,
         extension: file.extension,
         parentId: file.parentId,
         date: file.date,
         collectionId: fileCollections.collectionId,
      })
         .from(fileCollections)
         .innerJoin(file, eq(file.id, fileCollections.fileId))
         .where(inArray(fileCollections.collectionId, collectionIds)),
      db.select({
         id: directory.id,
         name: directory.name,
         parentId: directory.parentId,
         date: directory.date,
         collectionId: directoryCollections.collectionId,
      })
         .from(directoryCollections)
         .innerJoin(directory, eq(directory.id, directoryCollections.directoryId))
         .where(inArray(directoryCollections.collectionId, collectionIds)),
   ]);

   const itemsByKey = new Map();
   for (const [type, records] of [['file', files], ['folder', directories]]) {
      for (const record of records) {
         const key = `${type}:${record.id}`;
         if (!itemsByKey.has(key)) {
            itemsByKey.set(key, {
               ...record,
               type,
               collectionIds: [],
            });
         }
         itemsByKey.get(key).collectionIds.push(record.collectionId);
      }
   }

   return Array.from(itemsByKey.values());
}

async function getCollectionItems(id) {
   const [files, directories] = await Promise.all([
      db.select({
         id: file.id,
         name: file.name,
         extension: file.extension,
         parentId: file.parentId,
         date: file.date,
      })
         .from(file)
         .innerJoin(fileCollections, eq(file.id, fileCollections.fileId))
         .where(eq(fileCollections.collectionId, id))
         .orderBy(asc(file.name)),
      db.select({
         id: directory.id,
         name: directory.name,
         parentId: directory.parentId,
         date: directory.date,
      })
         .from(directory)
         .innerJoin(directoryCollections, eq(directory.id, directoryCollections.directoryId))
         .where(eq(directoryCollections.collectionId, id))
         .orderBy(asc(directory.name)),
   ]);

   return { files, directories };
}

async function getFileCollections(id) {
   return db.select({ id: collection.id, name: collection.name })
      .from(fileCollections)
      .innerJoin(collection, eq(fileCollections.collectionId, collection.id))
      .where(eq(fileCollections.fileId, id))
      .orderBy(asc(collection.name));
}

async function getDirectoryCollections(id) {
   return db.select({ id: collection.id, name: collection.name })
      .from(directoryCollections)
      .innerJoin(collection, eq(directoryCollections.collectionId, collection.id))
      .where(eq(directoryCollections.directoryId, id))
      .orderBy(asc(collection.name));
}

async function allCollectionFiles(id) {
    return await db.select({id : collection.id, name : collection.name })
  .from(collection)
  .innerJoin(fileCollections,eq(collection.id,fileCollections.collectionId))
  .innerJoin(file,eq(file.id,fileCollections.fileId))
  .where(eq(file.id,id));
}

async function allCollectionDir(id) {
   return await db.select({id : collection.id, name : collection.name })
  .from(collection)
  .innerJoin(directoryCollections,eq(collection.id,directoryCollections.collectionId))
  .innerJoin(directory,eq(directory.id,directoryCollections.directoryId))
  .where(eq(directory.id,id));
}

//_________________________________________________modifier_______________________________________________________

async function updateCollectionName(id, newName) {
   if (id==1) {
      throw new Error("recent ne peut pas etre modifier");
   }
   else if (id==2) {
      throw new Error("favori ne peut pas etre modifier");
   }
   return await db.update(collection).set({name: newName}).where(eq(collection.id,id)).returning();
}

//_________________________________________________constructeur_______________________________________________________

async function setCollectionToFile(idfile,idcollection) {
   return db.insert(fileCollections)
      .values({fileId: idfile,collectionId: idcollection})
      .onConflictDoNothing()
      .returning();
}

async function setCollectionToDirectory(iddirectory,idcollection) {
   return db.insert(directoryCollections)
      .values({directoryId: iddirectory,collectionId: idcollection})
      .onConflictDoNothing()
      .returning();
}

async function setNewCollection(name) {
   return await db.insert(collection).values({ name: name}).returning();
}

//_________________________________________________destructeurs_______________________________________________________

async function supprAllCollectionFromDirectory(id) {
   return await db.delete(directoryCollections).where(eq(directoryCollections.collectionId,id));
}

async function supprAllCollectionFromFile(id) {
   return await db.delete(fileCollections).where(eq(fileCollections.collectionId,id));
}

async function deleteCollection(id) {
   if (id==1) {
      throw new Error("recent ne peut pas etre supprimer");
   }
   else if (id==2) {
      throw new Error("favori ne peut pas etre supprimer");
   }
   await supprAllCollectionFromFile(id);
   await supprAllCollectionFromDirectory(id);
   return await db.delete(collection).where(eq(collection.id,id));
}

async function supprCollectionToFile(idfile,idcollection) {
   return await db.delete(fileCollections).where(and(eq(fileCollections.collectionId,idcollection), eq(fileCollections.fileId,idfile)));
}

async function supprCollectionToDirectory(iddirectory,idcollection) {
   return await db.delete(directoryCollections).where(and(eq(directoryCollections.collectionId,idcollection), eq(directoryCollections.directoryId,iddirectory)));
}

//_________________________________________________recent_______________________________________________________

async function changesRecent() {
   await db.delete(fileCollections).where(eq(fileCollections.collectionId, 1));
   await db.delete(directoryCollections).where(eq(directoryCollections.collectionId, 1));

   const dateMin= new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
   const files = await db.select({ id: file.id }).from(file).where(gte(file.date, dateMin));
   const directories = await db.select({ id: directory.id }).from(directory).where(gte(directory.date, dateMin));

   for (const f of files) {
      await db.insert(fileCollections).values({ fileId: f.id, collectionId: 1 });
   }
   for (const d of directories) {
      await db.insert(directoryCollections).values({ directoryId: d.id, collectionId: 1 });
   }
}

module.exports = {
   allCollections,
   allCollectionsWithCounts,
   getDashboardItems,
   allCollectionFiles,
   allCollectionDir,
   getCollectionItems,
   getFileCollections,
   getDirectoryCollections,
   updateCollectionName,
   setCollectionToFile,
   setCollectionToDirectory,
   setNewCollection,
   deleteCollection,
   supprCollectionToFile,
   supprCollectionToDirectory,
   collectionById,
   changesRecent,
};