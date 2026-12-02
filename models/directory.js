// Model of folders ("directory" table): read queries.
// Creating, renaming, moving and deleting a folder are in models/file.js,
// because these actions are shared with files.
const { asc, eq } = require("drizzle-orm");
const { alias } = require("drizzle-orm/sqlite-core");
const db = require("@/database/db.js");
const { file, directory } = require("@/database/schema.js");

// All folders sorted by name, with the name of their parent folder (null at the root).
// The table is joined with itself: `parent` is a second name (alias) for "directory".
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

// Like every Drizzle select, returns an array: [folder] or [] if not found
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
