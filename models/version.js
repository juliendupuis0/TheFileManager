const { eq } = require('drizzle-orm');
const db = require('@/database/db.js');
const { versions } = require('@/database/schema.js');

async function allVersions() {
    return db.select().from(versions);
}

async function allVersionsByFile(id) {
    return db.select().from(versions).where(eq(versions.fileId, id));
}

async function allVersionsByDirectory(id) {
    return db.select().from(versions).where(eq(versions.directoryId, id));
}

module.exports = { allVersions, allVersionsByFile, allVersionsByDirectory };
