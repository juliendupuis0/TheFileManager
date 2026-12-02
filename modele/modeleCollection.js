const { eq, and, asc, desc, gte, count, max } = require("drizzle-orm");
const db = require("@/database/db.js");
const { file, directory, collection, directoryCollections, fileCollections, versions } = require("@/database/schema.js");
const { RECENTS_ID, FAVORIS_ID } = require("@/config/collections.js");

//_________________________________________________accesseurs_______________________________________________________

async function collectionById(id) {
   return await db.select({id : collection.id, name : collection.name }).from(collection).where(eq(collection.id,id));
}

async function allCollections() {
   return await db.select({id : collection.id, name : collection.name }).from(collection);
}

async function collectionByName(name) {
   const [found] = await db.select({id : collection.id, name : collection.name }).from(collection).where(eq(collection.name,name)).limit(1);
   return found ?? null;
}

// Fichiers rangés dans la collection `id`, triés par nom.
async function filesOfCollection(id) {
   return await db.select({ id: file.id, name: file.name, extension: file.extension, date: file.date, pinned: file.pinned })
      .from(file)
      .innerJoin(fileCollections, eq(file.id, fileCollections.fileId))
      .where(eq(fileCollections.collectionId, id))
      .orderBy(asc(file.name));
}

// Dossiers rangés dans la collection `id`, triés par nom.
async function directoriesOfCollection(id) {
   return await db.select({ id: directory.id, name: directory.name, date: directory.date, pinned: directory.pinned })
      .from(directory)
      .innerJoin(directoryCollections, eq(directory.id, directoryCollections.directoryId))
      .where(eq(directoryCollections.collectionId, id))
      .orderBy(asc(directory.name));
}

// Nombre d'éléments (fichiers + dossiers) par collection : { [collectionId]: nombre }.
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
   // Transaction : soit tout est supprimé, soit rien.
   return await db.transaction(async (tx) => {
      await tx.delete(fileCollections).where(eq(fileCollections.collectionId,id));
      await tx.delete(directoryCollections).where(eq(directoryCollections.collectionId,id));
      return await tx.delete(collection).where(eq(collection.id,id)).returning();
   });
}

async function supprCollectionToFile(idfile,idcollection) {
   return await db.delete(fileCollections).where(and(eq(fileCollections.collectionId,idcollection), eq(fileCollections.fileId,idfile)));
}

async function supprCollectionToDirectory(iddirectory,idcollection) {
   return await db.delete(directoryCollections).where(and(eq(directoryCollections.collectionId,idcollection), eq(directoryCollections.directoryId,iddirectory)));
}

//_________________________________________________recent_______________________________________________________

// Contenu calculé de la collection "Récents" : les fichiers et dossiers qui ont
// une version (création, modification, renommage, déplacement) dans les `days`
// derniers jours, du plus récent au plus ancien. `lastDate` = date de la dernière version.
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

module.exports = { allCollections, collectionsOfFile, collectionsOfDirectory, updateCollectionName, setCollectionToFile, setCollectionToDirectory, setNewCollection, deleteCollection, supprCollectionToFile, supprCollectionToDirectory, collectionById, collectionByName, filesOfCollection, directoriesOfCollection, collectionItemCounts, recentItems};