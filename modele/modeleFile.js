// Model of files (and of the actions shared by files and folders: rename, move, pin, delete).
// A model is the only place where we query the database with Drizzle:
// routes call these functions and never write SQL themselves.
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

//_________________________________________________read_______________________________________________________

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

// Like every Drizzle select, returns an array: [file] or [] if not found
async function fileById(id) {
    return db.select().from(file).where(eq(file.id, id)).limit(1);
}

// Number of pinned items, files and folders together.
// `execute` is db, or a transaction (tx) when called inside one.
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

// Files and folders directly inside a folder (directoryId = null for the root), sorted by name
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

// One version, with the name of the file or folder it belongs to.
// A version belongs to a file OR a folder: the other columns are null (LEFT JOIN).
// Like every Drizzle select, returns an array: [version] or [] if not found.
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

//_________________________________________________internal helpers_______________________________________________________

// Check that a folder can be moved into `destinationId` (null = root).
// Walks up from the destination to the root: if we meet the folder itself,
// the move would put the folder inside its own sub-folder (a loop).
// Returns an error code, or null if the move is allowed.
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

// Ids of a folder and of all its sub-folders, at any depth (breadth-first walk)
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

//_________________________________________________create_______________________________________________________

// Create a folder and its "creation" version in one transaction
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

// Create a file row and its "creation" version, then store its content with
// `storeContent(id)` (sends it to S3). Everything is in one transaction: if storing
// the content fails, the row and the version are cancelled too.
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

//_________________________________________________update_______________________________________________________

// Rename a file (name + extension) or a folder, and record a "renommage" version.
// Returns the updated rows: an empty array means the item does not exist.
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

// Change the creation date of a file or a folder, and record a "modification" version.
// Returns the updated rows: an empty array means the item does not exist.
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

// Move a file or a folder into `parentId` (null = root) and record a "deplacement" version.
// Does not throw for a refused move: returns { reason: '...' } so the route can show a message,
// or { moved: true } when it worked.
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

// Pin or unpin a file or a folder. Refuses a pin above MAX_PINNED: returns { reason: 'pin-limit' }.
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

        // Counted with `tx`: in the same transaction as the update below
        if (pinned && await countPinned(tx) >= MAX_PINNED) {
            return { reason: 'pin-limit' };
        }

        await tx.update(table).set({ pinned }).where(eq(idColumn, id));
        return { pinned };
    });
}

//_________________________________________________delete_______________________________________________________

// Delete a file, or a folder with all its content (sub-folders and files at any depth).
// Also deletes their versions and collection links, then calls
// `deleteStorageFiles(fileIds)` to delete the contents in S3.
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

        // Links and versions first: they point to the files and folders (foreign keys)
        if (fileIds.length > 0) {
            await tx.delete(fileCollections).where(inArray(fileCollections.fileId, fileIds));
            await tx.delete(versions).where(inArray(versions.fileId, fileIds));
            await tx.delete(file).where(inArray(file.id, fileIds));
        }

        if (directoryIds.length > 0) {
            await tx.delete(directoryCollections).where(inArray(directoryCollections.directoryId, directoryIds));
            await tx.delete(versions).where(inArray(versions.directoryId, directoryIds));
            // Deepest folders first, so a parent is never deleted before its children
            for (const directoryId of directoryIds.reverse()) {
                await tx.delete(directory).where(eq(directory.id, directoryId));
            }
        }

        // Last step: if S3 fails, the whole transaction is cancelled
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
