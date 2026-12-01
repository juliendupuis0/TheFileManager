const { eq, and, gte } = require("drizzle-orm");
const db = require("@/database/db.js");
const { file, directory, collection, directoryCollections, fileCollections, versions } = require("@/database/schema.js");

//_________________________________________________accesseurs_______________________________________________________

async function allDirectories() {
   return await db.select().from(directory);
}

async function directoryById(id) {
   return await db.select({id : directory.id, name : directory.name, parentId : directory.parentId }).from(directory).where(eq(directory.id,id)).limit(1);
}

async function allDirectoryFiles(id) {
    return await db.select({id : directory.id, name : directory.name, parentId : directory.parentId })
  .from(directory)
  .innerJoin(file,eq(file.parentId,directory.id))
  .where(eq(file.id,id));
}

async function allDirectoryDir(id) {
   return await db.select({id : directory.id, name : directory.name, parentId : directory.parentId })
  .from(directory)
  .innerJoin(directory,eq(directory.parentId,directory.id))
  .where(eq(directory.id,id));
}

//_________________________________________________modifier_______________________________________________________

async function updateDirectoryName(id, newName) {
   return await db.update(directory).set({name: newName}).where(eq(directory.id,id)).returning();
}

async function updateDirectoryParent(id, newParentId) {
   return await db.update(directory).set({parentId: newParentId}).where(eq(directory.id,id)).returning();
}

async function updateDirectoryDate(id, newDate) {
   return await db.update(directory).set({date: newDate}).where(eq(directory.id,id)).returning();
}

//_________________________________________________constructeur_______________________________________________________

async function setNewDirectory(name, parentId) {
   return await db.insert(directory).values({ name: name, parentId: parentId}).returning();
}

//_________________________________________________destructeurs_______________________________________________________

async function supprDirectory(id) {
   await db.delete(directoryCollections).where(eq(directoryCollections.directoryId,id));
   await db.delete(versions).where(eq(versions.directoryId,id));
   return db.delete(directory).where(eq(directory.id,id));
}

module.exports = {
    allDirectories,
    directoryById,
    allDirectoryFiles,
    allDirectoryDir,
    updateDirectoryName,
    updateDirectoryParent,
    setNewDirectory,
    supprDirectory,
    updateDirectoryDate
};

