// Read queries for folders (the other actions are in models/file.js)
const { asc, eq } = require("drizzle-orm");
const { alias } = require("drizzle-orm/sqlite-core");
const db = require("../database/db.js");
const { file, directory } = require("../database/schema.js");

// All folders with the name of their parent (the table is joined with itself)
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

// Returns [folder], or [] if not found
async function directoryById(id) {
   return await db.select({id : directory.id, name : directory.name, parentId : directory.parentId, date : directory.date, pinned : directory.pinned }).from(directory).where(eq(directory.id,id)).limit(1);
}

// Files directly inside folder `id`, sorted by name
async function allDirectoryFiles(id) {
   return await db.select().from(file).where(eq(file.parentId,id)).orderBy(asc(file.name));
}

// Sub-folders directly inside folder `id`, sorted by name
async function allDirectoryDir(id) {
   return await db.select({id : directory.id, name : directory.name, parentId : directory.parentId, date : directory.date, pinned : directory.pinned })
  .from(directory)
  .where(eq(directory.parentId,id))
  .orderBy(asc(directory.name));
}

module.exports = {
    allDirectoriesWithParent,
    directoryById,
    allDirectoryFiles,
    allDirectoryDir,
};
