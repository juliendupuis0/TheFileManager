// Structure of the database, written with Drizzle ORM.
// Each sqliteTable() describes one SQL table and its columns.
// drizzle-kit reads this file to generate the migrations (database/migrations),
// and the models import these tables to write their queries.

const {
    sqliteTable,
    integer,
    text,
    primaryKey,
} = require("drizzle-orm/sqlite-core");

// Entity B: a folder.
// parentId points to the folder that contains it (null = at the root): this gives sub-folders.
const directory = sqliteTable("directory", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    parentId: integer("parentId").references(() => directory.id),
    // SQLite has no date type: the date is stored as a number (timestamp)
    // and Drizzle turns it back into a JavaScript Date
    date: integer("date", { mode: "timestamp" })
        .notNull()
        .$defaultFn(() => new Date()),
    // Shown in the "Épinglés" section of the home page (5 items at most, checked by the model)
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
});

// A collection that files and folders can be put in.
// Ids 1 and 2 are the special collections "Récents" and "Favoris" (see config/collections.js).
const collection = sqliteTable("collection", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull().unique(), // Two collections cannot have the same name
});

// Entity A: a file.
// Only its information is stored here: its content is in the S3 storage, under the key = id.
// "rapport.pdf" is stored as name "rapport" and extension "pdf".
const file = sqliteTable("file", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    extension: text("extension").notNull(),
    date: integer("date", { mode: "timestamp" })
        .$defaultFn(() => new Date()),
    // 1-N relation: the folder that contains the file (null = at the root)
    parentId: integer("parentId").references(() => directory.id),
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
});

// History of a file or a folder: one row per creation, date change, rename or move.
// A version belongs to a file (fileId) OR to a folder (directoryId): the other one is null.
const versions = sqliteTable("versions", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: integer("date", { mode: "timestamp" })
        .notNull()
        .$defaultFn(() => new Date()),
    type: text("type").notNull(), // 'creation', 'modification', 'renommage' or 'deplacement'
    directoryId: integer("directoryId").references(() => directory.id),
    fileId: integer("fileId").references(() => file.id),
});

// N-N relation between files and collections (link table).
// The primary key is the pair (fileId, collectionId): a file cannot be twice in the same collection.
const fileCollections = sqliteTable(
    "file_collections",
    {
        fileId: integer("fileId")
            .notNull()
            .references(() => file.id),
        collectionId: integer("collectionId")
            .notNull()
            .references(() => collection.id),
    },
    (t) => [primaryKey({ columns: [t.fileId, t.collectionId] })],
);

// N-N relation between folders and collections (same principle as fileCollections)
const directoryCollections = sqliteTable(
    "directory_collections",
    {
        directoryId: integer("directoryId")
            .notNull()
            .references(() => directory.id),
        collectionId: integer("collectionId")
            .notNull()
            .references(() => collection.id),
    },
    (t) => [primaryKey({ columns: [t.directoryId, t.collectionId] })],
);

module.exports = {
    directory,
    collection,
    file,
    versions,
    fileCollections,
    directoryCollections,
};
