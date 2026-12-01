const { asc, eq } = require("drizzle-orm");
const { alias } = require("drizzle-orm/sqlite-core");
const db = require("@/database/db.js");
const { file, directory, directoryCollections, versions } = require("@/database/schema.js");

//_________________________________________________accesseurs_______________________________________________________

async function allDirectories() {
   return await db.select().from(directory);
}

// Tous les dossiers, triés par nom, avec le nom de leur dossier parent (null à la racine).
async function allDirectoriesWithParent() {
   const parent = alias(directory, "parent");
   return await db.select({
         id : directory.id,
         name : directory.name,
         date : directory.date,
         pinned : directory.pinned,
         parentId : directory.parentId,
         parentName : parent.name,
      })
      .from(directory)
      .leftJoin(parent, eq(directory.parentId, parent.id))
      .orderBy(asc(directory.name));
}

async function directoryById(id) {
   return await db.select({id : directory.id, name : directory.name, parentId : directory.parentId, date : directory.date, pinned : directory.pinned }).from(directory).where(eq(directory.id,id)).limit(1);
}

async function allDirectoryFiles(id) {
   return await db.select().from(file).where(eq(file.parentId,id));
}

async function allDirectoryDir(id) {
   return await db.select({id : directory.id, name : directory.name, parentId : directory.parentId })
  .from(directory)
  .where(eq(directory.parentId,id));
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
    allDirectoriesWithParent,
    directoryById,
    allDirectoryFiles,
    allDirectoryDir,
    updateDirectoryName,
    updateDirectoryParent,
    setNewDirectory,
    supprDirectory,
    updateDirectoryDate
};
