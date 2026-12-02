// Connection to the SQLite database, shared by every model.
// DATABASE_URL (in .env) gives the path of the database file, e.g. "file:./database/database.db".
// drizzle-orm/libsql uses the @libsql/client package to open this file.

// Load .env here too: this file is also used by the seed, without index.js
require("dotenv").config();
const { drizzle } = require("drizzle-orm/libsql");

// The db object is used to write the queries: db.select().from(file)...
const db = drizzle(process.env.DATABASE_URL);

module.exports = db;
