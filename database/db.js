// SQLite connection shared by every model (path in DATABASE_URL, .env)

// Also used by the seed, which does not go through index.js
require("dotenv").config();
const { drizzle } = require("drizzle-orm/libsql");

const db = drizzle(process.env.DATABASE_URL);

module.exports = db;
