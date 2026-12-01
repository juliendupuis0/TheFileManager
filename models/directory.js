const { eq } = require('drizzle-orm');
const db = require('@/database/db.js');
const { directory } = require('@/database/schema.js');

async function allDirectories() {
    return db.select().from(directory);
}

async function directoryById(id) {
    return db
        .select({
            id: directory.id,
            name: directory.name,
            parentId: directory.parentId,
            date: directory.date,
        })
        .from(directory)
        .where(eq(directory.id, id))
        .limit(1);
}

module.exports = { allDirectories, directoryById };
