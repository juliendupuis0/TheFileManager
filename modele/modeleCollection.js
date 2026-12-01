const { eq, and, gte } = require("drizzle-orm");
const db = require("@/database/db.js");
const { file, directory, collection, directoryCollections, fileCollections } = require("@/database/schema.js");
const { RECENTS_ID, FAVORIS_ID } = require("@/config/collections.js");

//_________________________________________________accesseurs_______________________________________________________

async function collectionById(id) {
   return await db.select({id : collection.id, name : collection.name }).from(collection).where(eq(collection.id,id));
}

async function allCollections() {
   return await db.select({id : collection.id, name : collection.name }).from(collection);
}

async function collectionsOfFile(id) {
    return await db.select({id : collection.id, name : collection.name })
  .from(collection)
  .innerJoin(fileCollections,eq(collection.id,fileCollections.collectionId))
  .innerJoin(file,eq(file.id,fileCollections.fileId))
  .where(eq(file.id,id));
}

async function collectionsOfDirectory(id) {
   return await db.select({id : collection.id, name : collection.name })
  .from(collection)
  .innerJoin(directoryCollections,eq(collection.id,directoryCollections.collectionId))
  .innerJoin(directory,eq(directory.id,directoryCollections.directoryId))
  .where(eq(directory.id,id));
}

//_________________________________________________modifier_______________________________________________________

async function updateCollectionName(id, newName) {
   if (id==RECENTS_ID) {
      throw new Error("recent ne peut pas etre modifier");
   }
   else if (id==FAVORIS_ID) {
      throw new Error("favori ne peut pas etre modifier");
   }
   return await db.update(collection).set({name: newName}).where(eq(collection.id,id)).returning();
}

//_________________________________________________constructeur_______________________________________________________

async function setCollectionToFile(idfile,idcollection) {
   // onConflictDoNothing : ajouter deux fois le même élément ne provoque pas d'erreur.
   return await db.insert(fileCollections).values({fileId: idfile,collectionId: idcollection}).onConflictDoNothing().returning();
}

async function setCollectionToDirectory(iddirectory,idcollection) {
   return await db.insert(directoryCollections).values({directoryId: iddirectory,collectionId: idcollection}).onConflictDoNothing().returning();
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
   if (id==RECENTS_ID) {
      throw new Error("recent ne peut pas etre supprimer");
   }
   else if (id==FAVORIS_ID) {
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
   await db.delete(fileCollections).where(eq(fileCollections.collectionId, RECENTS_ID));
   await db.delete(directoryCollections).where(eq(directoryCollections.collectionId, RECENTS_ID));

   const dateMin= new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
   const files = await db.select({ id: file.id }).from(file).where(gte(file.date, dateMin));
   const directories = await db.select({ id: directory.id }).from(directory).where(gte(directory.date, dateMin));

   for (const f of files) {
      await db.insert(fileCollections).values({ fileId: f.id, collectionId: RECENTS_ID });
   }
   for (const d of directories) {
      await db.insert(directoryCollections).values({ directoryId: d.id, collectionId: RECENTS_ID });
   }
}

module.exports = { allCollections, collectionsOfFile, collectionsOfDirectory, updateCollectionName, setCollectionToFile, setCollectionToDirectory, setNewCollection, deleteCollection, supprCollectionToFile, supprCollectionToDirectory, collectionById, changesRecent};