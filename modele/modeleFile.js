const { asc, count, desc, eq, inArray, isNull } = require('drizzle-orm');
const db = require('@/database/db.js');
const {
    file,
    directory,
    collection,
    fileCollections,
    directoryCollections,
    versions,
} = require('@/database/schema.js');
const { MAX_PINNED } = require('@/config/collections.js');

//_________________________________________________accesseurs_______________________________________________________

async function allFiles() {
    return db.select().from(file);
}

// Tous les fichiers, triés par nom, avec le nom de leur dossier (null à la racine).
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

async function fileById(id) {
    const [found] = await db.select().from(file).where(eq(file.id, id)).limit(1);
    return found ?? null;
}

// Nombre d'éléments épinglés, fichiers et dossiers confondus.
async function countPinned(execute = db) {
    const [{ files }] = await execute.select({ files: count() }).from(file).where(eq(file.pinned, true));
    const [{ folders }] = await execute.select({ folders: count() }).from(directory).where(eq(directory.pinned, true));
    return files + folders;
}

// Fichiers et dossiers épinglés (MAX_PINNED au plus), triés par nom.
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

async function getItemsInDirectory(directoryId) {
    const fileParent = directoryId === null
        ? isNull(file.parentId)
        : eq(file.parentId, Number(directoryId));
    const directoryParent = directoryId === null
        ? isNull(directory.parentId)
        : eq(directory.parentId, Number(directoryId));

    const files = await db.select().from(file).where(fileParent);
    const directories = await db.select().from(directory).where(directoryParent);
    return { files, directories };
}

async function getDirectoryParentId(directoryId) {
    const [currentDirectory] = await db
        .select({ parentId: directory.parentId })
        .from(directory)
        .where(eq(directory.id, Number(directoryId)))
        .limit(1);
    return currentDirectory?.parentId ?? null;
}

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

async function directoryFiles(dir) {
    return db.select().from(file).innerJoin(directory, eq(file.parentId, directory.id)).where(eq(file.parentId, dir));
}

async function collectionFile(col) {
    return db.select().from(file).innerJoin(fileCollections, eq(file.id, fileCollections.fileId)).innerJoin(collection, eq(fileCollections.collectionId,
        collection.id)).where(eq(collection.id, col));
}


//_________________________________________________modificateurs_______________________________________________________

async function changeName(id, newName, type = 'file', extension) {
    if (type === 'folder') {
        return db
            .update(directory)
            .set({ name: newName })
            .where(eq(directory.id, id))
            .returning({ id: directory.id });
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

async function changeExtention(id, newExtention) {
    return db.update(file).set({ extension: newExtention }).where(eq(file.id, id));
}

async function changeRoute(id, newRoute) {
    return db.update(file).set({ parentId: newRoute }).where(eq(file.id, id));
}

//_________________________________________________deplacement_______________________________________________________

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

//_________________________________________________epingles_______________________________________________________

// Épingle ou désépingle un fichier ou un dossier, dans la limite de MAX_PINNED.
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

        if (pinned && await countPinned(tx) >= MAX_PINNED) {
            return { reason: 'pin-limit' };
        }

        await tx.update(table).set({ pinned }).where(eq(idColumn, id));
        return { pinned };
    });
}

//_________________________________________________destructeurs_______________________________________________________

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

        if (fileIds.length > 0) {
            await tx.delete(fileCollections).where(inArray(fileCollections.fileId, fileIds));
            await tx.delete(versions).where(inArray(versions.fileId, fileIds));
            await tx.delete(file).where(inArray(file.id, fileIds));
        }

        if (directoryIds.length > 0) {
            await tx.delete(directoryCollections).where(inArray(directoryCollections.directoryId, directoryIds));
            await tx.delete(versions).where(inArray(versions.directoryId, directoryIds));
            for (const directoryId of directoryIds.reverse()) {
                await tx.delete(directory).where(eq(directory.id, directoryId));
            }
        }

        await deleteStorageFiles(fileIds);
        return { deletedFiles: fileIds.length, deletedFolders: directoryIds.length };
    });
}

async function deleteFile(id) {
    await db.delete(fileCollections).where(eq(fileCollections.fileId, id));
    await db.delete(versions).where(eq(versions.fileId, id));
    return db.delete(file).where(eq(file.id, id));
}


//_________________________________________________constructeurs_______________________________________________________

async function newFile(name, extension, route, execute = db) {
    return execute.insert(file).values({ name, extension, parentId: route }).returning({ id: file.id });
}


module.exports = {
    allFiles,
    allFilesWithParent,
    fileById,
    countPinned,
    pinnedItems,
    setPinned,
    createFolder,
    getItemsInDirectory,
    getDirectoryParentId,
    changeName,
    getItemVersions,
    moveItem,
    deleteItem,
    directoryFiles,
    collectionFile,
    newFile,
    changeExtention,
    changeRoute,
    deleteFile,
};
