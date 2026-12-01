const { eq, inArray, isNull } = require('drizzle-orm');
const db = require('@/database/db.js');
const {
    file,
    directory,
    fileCollections,
    directoryCollections,
    versions,
} = require('@/database/schema.js');

async function allFiles() {
    return db.select().from(file);
}

async function fileById(id) {
    return db.select().from(file).where(eq(file.id, Number(id))).limit(1);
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

async function createFile(name, extension, parentId, execute = db) {
    return execute.insert(file).values({ name, extension, parentId }).returning({ id: file.id });
}

module.exports = {
    allFiles,
    fileById,
    getItemsInDirectory,
    changeName,
    deleteItem,
    createFile,
};
