// Database queries for files, and actions shared with folders (rename, move, pin, delete).
const { asc, count, desc, eq, inArray, isNull } = require('drizzle-orm');
const db = require('@/database/db.js');
const {
    file,
    directory,
    fileCollections,
    directoryCollections,
    versions,
} = require('@/database/schema.js');
const { MAX_PINNED } = require('@/config/collections.js');

// ---------- Read ----------

// All files sorted by name, with the name of their folder (null at the root)
async function allFilesWithParent() {
    return db
        .select({
            id: file.id,
            name: file.name,
            extension: file.extension,
            date: file.date,
            pinned: file.pinned,
            parentId: file.parentId,
            parentName: directory.name,
        })
        .from(file)
        .leftJoin(directory, eq(file.parentId, directory.id))
        .orderBy(asc(file.name));
}

// Returns [file], or [] if not found
async function fileById(id) {
    return db.select().from(file).where(eq(file.id, id)).limit(1);
}

// Number of pinned files and folders (`execute` = db or a transaction)
async function countPinned(execute = db) {
    const [{ files }] = await execute.select({ files: count() }).from(file).where(eq(file.pinned, true));
    const [{ folders }] = await execute.select({ folders: count() }).from(directory).where(eq(directory.pinned, true));
    return files + folders;
}

// Pinned files and folders (MAX_PINNED at most), sorted by name
async function pinnedItems() {
    const files = await db
        .select({ id: file.id, name: file.name, extension: file.extension, parentId: file.parentId })
        .from(file)
        .where(eq(file.pinned, true))
        .orderBy(asc(file.name));
    const directories = await db
        .select({ id: directory.id, name: directory.name, parentId: directory.parentId })
        .from(directory)
        .where(eq(directory.pinned, true))
        .orderBy(asc(directory.name));
    return { files, directories };
}

// Content of a folder (null = root), sorted by name
async function getItemsInDirectory(directoryId) {
    const fileParent = directoryId === null
        ? isNull(file.parentId)
        : eq(file.parentId, Number(directoryId));
    const directoryParent = directoryId === null
        ? isNull(directory.parentId)
        : eq(directory.parentId, Number(directoryId));

    const files = await db.select().from(file).where(fileParent).orderBy(asc(file.name));
    const directories = await db.select().from(directory).where(directoryParent).orderBy(asc(directory.name));
    return { files, directories };
}

// Version history of a file or a folder, most recent first
async function getItemVersions(id, type) {
    const itemIdColumn = type === 'folder' ? versions.directoryId : versions.fileId;
    return db
        .select({
            id: versions.id,
            type: versions.type,
            date: versions.date,
        })
        .from(versions)
        .where(eq(itemIdColumn, id))
        .orderBy(desc(versions.date), desc(versions.id));
}

// One version with the name of its file or folder (LEFT JOIN: the other one is null)
async function versionById(id) {
    return db
        .select({
            id: versions.id,
            type: versions.type,
            date: versions.date,
            fileId: versions.fileId,
            fileName: file.name,
            fileExtension: file.extension,
            directoryId: versions.directoryId,
            directoryName: directory.name,
        })
        .from(versions)
        .leftJoin(file, eq(versions.fileId, file.id))
        .leftJoin(directory, eq(versions.directoryId, directory.id))
        .where(eq(versions.id, id))
        .limit(1);
}

// ---------- Internal helpers ----------

// Error code if the folder cannot go into destinationId (itself or a sub-folder), else null.
// We walk up from the destination to the root, looking for the folder.
async function getFolderMoveError(tx, folderId, destinationId) {
    if (destinationId === folderId) return 'self-drop';

    const visited = new Set();
    let ancestorId = destinationId;
    while (ancestorId !== null) {
        if (ancestorId === folderId || visited.has(ancestorId)) {
            return 'invalid-folder-hierarchy';
        }
        visited.add(ancestorId);

        const [ancestor] = await tx
            .select({ parentId: directory.parentId })
            .from(directory)
            .where(eq(directory.id, ancestorId))
            .limit(1);
        if (!ancestor) return 'destination-not-found';
        ancestorId = ancestor.parentId;
    }

    return null;
}

// Ids of a folder and of all its sub-folders, at any depth
async function getFolderTreeIds(tx, rootId) {
    const ids = [rootId];
    for (let index = 0; index < ids.length; index += 1) {
        const children = await tx
            .select({ id: directory.id })
            .from(directory)
            .where(eq(directory.parentId, ids[index]));
        ids.push(...children.map((child) => child.id));
    }
    return ids;
}

// ---------- Create ----------

// Create a folder and its "creation" version
async function createFolder(name, parentId) {
    return db.transaction(async (tx) => {
        const [createdFolder] = await tx
            .insert(directory)
            .values({ name, parentId })
            .returning({ id: directory.id });

        await tx.insert(versions).values({
            type: 'creation',
            directoryId: createdFolder.id,
        });

        return createdFolder;
    });
}

// Create a file and its version, then send its content to S3 (storeContent).
// One transaction: if S3 fails, nothing is saved.
async function importFile(name, extension, parentId, storeContent) {
    return db.transaction(async (tx) => {
        const [created] = await tx
            .insert(file)
            .values({ name, extension, parentId })
            .returning({ id: file.id });
        await tx.insert(versions).values({ type: 'creation', fileId: created.id });
        await storeContent(created.id);
        return created;
    });
}

// ---------- Update ----------

// Rename a file or a folder and add a version. Returns [] if the item does not exist.
async function changeName(id, newName, type = 'file', extension) {
    if (type === 'folder') {
        return db.transaction(async (tx) => {
            const updated = await tx
                .update(directory)
                .set({ name: newName })
                .where(eq(directory.id, id))
                .returning({ id: directory.id });

            if (updated.length > 0) {
                await tx.insert(versions).values({ type: 'renommage', directoryId: id });
            }
            return updated;
        });
    }

    const values = { name: newName };
    if (extension !== undefined) values.extension = extension;

    return db.transaction(async (tx) => {
        const updated = await tx
            .update(file)
            .set(values)
            .where(eq(file.id, id))
            .returning({ id: file.id });

        if (updated.length > 0) {
            await tx.insert(versions).values({ type: 'renommage', fileId: id });
        }
        return updated;
    });
}

// Change the date and add a version. Returns [] if the item does not exist.
async function changeDate(id, type, date) {
    const isFolder = type === 'folder';
    const table = isFolder ? directory : file;
    const idColumn = isFolder ? directory.id : file.id;

    return db.transaction(async (tx) => {
        const updated = await tx
            .update(table)
            .set({ date })
            .where(eq(idColumn, id))
            .returning({ id: idColumn });

        if (updated.length > 0) {
            await tx.insert(versions).values({
                type: 'modification',
                [isFolder ? 'directoryId' : 'fileId']: id,
            });
        }
        return updated;
    });
}

// Move a file or a folder (null = root) and add a version.
// Returns { moved: true }, or { reason } if refused (shown as a message by the route).
async function moveItem(id, type, parentId) {
    return db.transaction(async (tx) => {
        const isFolder = type === 'folder';
        const table = isFolder ? directory : file;
        const idColumn = isFolder ? directory.id : file.id;
        const parentColumn = isFolder ? directory.parentId : file.parentId;
        const versionKey = isFolder ? 'directoryId' : 'fileId';

        const [item] = await tx
            .select({ parentId: parentColumn })
            .from(table)
            .where(eq(idColumn, id))
            .limit(1);
        if (!item) return { reason: 'item-not-found' };

        if (isFolder) {
            const moveError = await getFolderMoveError(tx, id, parentId);
            if (moveError) return { reason: moveError };
        } else if (parentId !== null) {
            const [destination] = await tx
                .select({ id: directory.id })
                .from(directory)
                .where(eq(directory.id, parentId))
                .limit(1);
            if (!destination) return { reason: 'destination-not-found' };
        }

        if (item.parentId === parentId) return { reason: 'same-location' };

        await tx.update(table).set({ parentId }).where(eq(idColumn, id));
        await tx.insert(versions).values({
            type: 'deplacement',
            [versionKey]: id,
        });
        return { moved: true };
    });
}

// Pin or unpin. Returns { reason: 'pin-limit' } above MAX_PINNED.
async function setPinned(id, type, pinned) {
    return db.transaction(async (tx) => {
        const isFolder = type === 'folder';
        const table = isFolder ? directory : file;
        const idColumn = isFolder ? directory.id : file.id;
        const pinnedColumn = isFolder ? directory.pinned : file.pinned;

        const [item] = await tx
            .select({ pinned: pinnedColumn })
            .from(table)
            .where(eq(idColumn, id))
            .limit(1);
        if (!item) return { reason: 'item-not-found' };
        if (item.pinned === pinned) return { pinned };

        // Counted inside the transaction
        if (pinned && await countPinned(tx) >= MAX_PINNED) {
            return { reason: 'pin-limit' };
        }

        await tx.update(table).set({ pinned }).where(eq(idColumn, id));
        return { pinned };
    });
}

// ---------- Delete ----------

// Delete a file, or a folder with all its content, plus their versions, links and S3 content.
// Returns null if the item does not exist.
async function deleteItem(id, type, deleteStorageFiles) {
    if (type !== 'file' && type !== 'folder') {
        throw new Error('Invalid item type.');
    }

    return db.transaction(async (tx) => {
        let directoryIds = [];
        let fileIds = [];

        if (type === 'folder') {
            const [folder] = await tx
                .select({ id: directory.id })
                .from(directory)
                .where(eq(directory.id, id))
                .limit(1);
            if (!folder) return null;

            directoryIds = await getFolderTreeIds(tx, id);
            const files = await tx
                .select({ id: file.id })
                .from(file)
                .where(inArray(file.parentId, directoryIds));
            fileIds = files.map((item) => item.id);
        } else {
            const [existingFile] = await tx
                .select({ id: file.id })
                .from(file)
                .where(eq(file.id, id))
                .limit(1);
            if (!existingFile) return null;
            fileIds = [id];
        }

        // Links and versions first, because they point to the items
        if (fileIds.length > 0) {
            await tx.delete(fileCollections).where(inArray(fileCollections.fileId, fileIds));
            await tx.delete(versions).where(inArray(versions.fileId, fileIds));
            await tx.delete(file).where(inArray(file.id, fileIds));
        }

        if (directoryIds.length > 0) {
            await tx.delete(directoryCollections).where(inArray(directoryCollections.directoryId, directoryIds));
            await tx.delete(versions).where(inArray(versions.directoryId, directoryIds));
            // Deepest folders first
            for (const directoryId of directoryIds.reverse()) {
                await tx.delete(directory).where(eq(directory.id, directoryId));
            }
        }

        // Last: if S3 fails, the transaction is cancelled
        await deleteStorageFiles(fileIds);
        return { deletedFiles: fileIds.length, deletedFolders: directoryIds.length };
    });
}

module.exports = {
    allFilesWithParent,
    fileById,
    countPinned,
    pinnedItems,
    getItemsInDirectory,
    getItemVersions,
    versionById,
    createFolder,
    importFile,
    changeName,
    changeDate,
    moveItem,
    setPinned,
    deleteItem,
};
