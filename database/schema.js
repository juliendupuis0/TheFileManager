// Database tables (Drizzle). drizzle-kit generates the migrations from this file.

const {
    sqliteTable,
    integer,
    text,
    primaryKey,
} = require("drizzle-orm/sqlite-core");

// Entity B: folder. parentId = parent folder (null = root).
const directory = sqliteTable("directory", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    parentId: integer("parentId").references(() => directory.id),
    // Stored as a timestamp, read as a JavaScript Date
    date: integer("date", { mode: "timestamp" })
        .notNull()
        .$defaultFn(() => new Date()),
    // Shown in "Épinglés" on the home page
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
});

// Collection. Ids 1 and 2 = "Récents" and "Favoris" (config/collections.js).
const collection = sqliteTable("collection", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull().unique(),
});

// Entity A: file. Its content is in S3 (key = id). "rapport.pdf" = name + extension.
const file = sqliteTable("file", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    extension: text("extension").notNull(),
    date: integer("date", { mode: "timestamp" })
        .$defaultFn(() => new Date()),
    // 1-N: folder that contains the file (null = root)
    parentId: integer("parentId").references(() => directory.id),
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
});

// History: one row per change of a file (fileId) OR of a folder (directoryId)
const versions = sqliteTable("versions", {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: integer("date", { mode: "timestamp" })
        .notNull()
        .$defaultFn(() => new Date()),
    type: text("type").notNull(), // 'creation', 'modification', 'renommage' or 'deplacement'
    directoryId: integer("directoryId").references(() => directory.id),
    fileId: integer("fileId").references(() => file.id),
});

// N-N link table files <-> collections (the key prevents duplicates)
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

// N-N link table folders <-> collections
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
