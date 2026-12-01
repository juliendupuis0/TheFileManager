const { eq, desc, and, gte } = require("drizzle-orm");
const db = require("@/database/db.js");
const { file, directory, collection, directoryCollections, fileCollections, versions } = require("@/database/schema.js");

//_________________________________________________accesseurs_______________________________________________________

async function allVersions() {
   return await db.select().from(versions);
}

async function allVersionsByFile(id) {
   return await db.select().from(versions).where(eq(versions.fileId,id));
}

async function allVersionsByDirectory(id) {
   return await db.select().from(versions).where(eq(versions.directoryId,id));
}

async function getVersionById(id) {
   return await db.select().from(versions).where(eq(versions.id,id)).limit(1);
}

async function getLastVersionByFileId(id) {
   return await db.select().from(versions).where(eq(versions.fileId,id)).orderBy(desc(versions.id)).limit(1);
}

async function getLastVersionByDirectoryId(id) {
   return await db.select().from(versions).where(eq(versions.directoryId,id)).orderBy(desc(versions.id)).limit(1);
}

//_________________________________________________destructeurs_______________________________________________________

async function supprAllVersionsFromDirectory(id) {
   return await db.delete(versions).where(eq(versions.directoryId,id));
}

async function supprAllVersionsFromFile(id) {
   return await db.delete(versions).where(eq(versions.fileId,id));
}

async function deleteVersion(id) {
   return await db.delete(versions).where(eq(versions.id,id));
}

//_________________________________________________modifier_______________________________________________________

async function updateVersionType(id, newType) {
   return await db.update(versions).set({type: newType}).where(eq(versions.id,id)).returning();
}

async function updateVersionFile(id, newFileId) {
   return await db.update(versions).set({fileId: newFileId}).where(eq(versions.id,id)).returning();
}

async function updateVersionDirectory(id, newDirectoryId) {
   return await db.update(versions).set({directoryId: newDirectoryId}).where(eq(versions.id,id)).returning();
}

//_________________________________________________constructeur_______________________________________________________

async function createVersion(type, fileId, directoryId) {
   return await db.insert(versions).values({ type: type, fileId: fileId, directoryId: directoryId }).returning();
}

module.exports = { allVersions, allVersionsByFile, allVersionsByDirectory, createVersion, supprAllVersionsFromDirectory, supprAllVersionsFromFile, deleteVersion, updateVersionType, updateVersionFile, updateVersionDirectory, getVersionById, getLastVersionByFileId, getLastVersionByDirectoryId };