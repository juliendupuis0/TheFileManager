const express = require('express');
const router = express.Router();

const {
    allDirectoriesWithParent,
    directoryById,
    allDirectoryDir,
    allDirectoryFiles,
} = require('@/models/directory.js');
const {
    createFolder,
    changeName,
    changeDate,
    moveItem,
    deleteItem,
    countPinned,
    getItemVersions,
} = require('@/models/file.js');
const {
    allCollections,
    collectionsOfDirectory,
    setDirectoryCollections,
} = require('@/models/collection.js');
const { RECENTS_ID, FAVORIS_ID, MAX_PINNED } = require('@/config/collections.js');
const { deleteStorageFiles } = require('@/config/s3.js');
const { toCard } = require('@/helpers/itemCard.js');
const { getInvalidNameMessage } = require('@/helpers/validateName.js');
const { toVersionRows } = require('@/helpers/versionLabels.js');
const { toDateTimeLocal, parseDateTimeLocal } = require('@/helpers/formatDate.js');
const { parseId, readText, readIdList } = require('@/helpers/formFields.js');

// Messages for the moves refused by moveItem
const MOVE_ERRORS = {
    'self-drop': 'Un dossier ne peut pas être déplacé dans lui-même.',
    'invalid-folder-hierarchy': 'Un dossier ne peut pas être déplacé dans l’un de ses sous-dossiers.',
    'destination-not-found': 'Le dossier de destination n’existe pas.',
    'item-not-found': 'Ce dossier n’existe plus.',
};

// Show the folder list (and the creation form error, if any)
async function renderFolderList(res, extra = {}, status = 200) {
    const folders = await allDirectoriesWithParent();
    res.status(status).render('folders/index', { folders, ...extra });
}

// Show the details page of a folder. Returns false if it does not exist.
async function renderFolderDetails(res, id, extra = {}, status = 200) {
    const [folder] = await directoryById(id);
    if (!folder) return false;

    // Its parent folder (null at the root)
    let parent = null;
    if (folder.parentId) {
        [parent] = await directoryById(folder.parentId);
    }

    // Content of the folder, as cards
    const subFolders = (await allDirectoryDir(id)).map((item) => toCard(item, 'folder'));
    const files = (await allDirectoryFiles(id)).map((item) => toCard(item, 'file'));
    // "Récents" is computed: not shown as a collection
    const collections = (await collectionsOfDirectory(id)).filter((item) => item.id !== RECENTS_ID);

    const versions = toVersionRows(await getItemVersions(id, 'folder'));

    // The "Épingler" button is disabled when MAX_PINNED is reached
    const pinnedCount = await countPinned();

    res.status(status).render('folders/details', {
        folder,
        parent,
        subFolders,
        files,
        collections,
        versions,
        itemUrl: `/folders/${id}`, // Used by the pin / favorite forms
        isFavorite: collections.some((item) => item.id === FAVORIS_ID),
        canPin: folder.pinned || pinnedCount < MAX_PINNED,
        maxPinned: MAX_PINNED,
        ...extra,
    });
    return true;
}

// Show the edit form with the given values
async function renderEditForm(res, folder, values, error = null) {
    // Every folder except itself (moveItem also refuses its sub-folders)
    const parentOptions = (await allDirectoriesWithParent())
        .filter((item) => item.id !== folder.id)
        .map((item) => ({ id: item.id, name: item.name, selected: item.id === values.parentId }));

    // "Récents" is computed automatically: it is not offered
    const collectionOptions = (await allCollections())
        .filter((item) => item.id !== RECENTS_ID)
        .map((item) => ({ id: item.id, name: item.name, checked: values.collectionIds.includes(item.id) }));

    res.status(error ? 400 : 200).render('folders/edit', {
        folder,
        name: values.name,
        date: values.date,
        isRoot: values.parentId === null,
        parentOptions,
        collectionOptions,
        error,
    });
}

// List of all folders
router.get('/folders', async (req, res, next) => {
    try {
        await renderFolderList(res);
    } catch (error) {
        next(error); // Error page (500)
    }
});

// Create a folder
router.post('/folders', async (req, res, next) => {
    try {
        const name = readText(req.body.name);
        // Empty parentId = root
        const parentId = req.body.parentId ? parseId(req.body.parentId) : null;

        // If the parent was given, it must exist
        if (req.body.parentId) {
            const [parent] = parentId ? await directoryById(parentId) : [];
            if (!parent) return res.status(404).render('404');
        }

        const nameError = getInvalidNameMessage(name, 'folder');
        if (nameError) {
            const extra = { createError: nameError, createName: name };
            if (parentId) return await renderFolderDetails(res, parentId, extra, 400);
            return await renderFolderList(res, extra, 400);
        }

        await createFolder(name, parentId);

        // Redirect after POST: refreshing the page does not create it twice
        res.redirect(parentId ? `/folders/${parentId}` : '/folders');
    } catch (error) {
        next(error);
    }
});

// Details page of a folder
router.get('/folders/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        if (!id || !(await renderFolderDetails(res, id))) {
            return res.status(404).render('404');
        }
    } catch (error) {
        next(error);
    }
});

// Edit form of a folder
router.get('/folders/:id/edit', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [folder] = id ? await directoryById(id) : [];
        if (!folder) return res.status(404).render('404');

        const collectionIds = (await collectionsOfDirectory(id)).map((item) => item.id);
        await renderEditForm(res, folder, {
            name: folder.name,
            date: toDateTimeLocal(folder.date),
            parentId: folder.parentId,
            collectionIds,
        });
    } catch (error) {
        next(error);
    }
});

// Save the edit form
router.post('/folders/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [folder] = id ? await directoryById(id) : [];
        if (!folder) return res.status(404).render('404');

        const values = {
            name: readText(req.body.name),
            date: readText(req.body.date),
            parentId: req.body.parentId ? parseId(req.body.parentId) : null,
            // "Récents" is computed: never stored
            collectionIds: readIdList(req.body.collections).filter((cid) => cid !== RECENTS_ID),
        };

        const nameError = getInvalidNameMessage(values.name, 'folder');
        if (nameError) return await renderEditForm(res, folder, values, nameError);

        const parsedDate = parseDateTimeLocal(values.date);
        if (parsedDate.error) return await renderEditForm(res, folder, values, parsedDate.error);

        // Move first: if it is refused, nothing has been changed yet
        if (values.parentId !== folder.parentId) {
            const result = await moveItem(id, 'folder', values.parentId);
            if (result.reason && result.reason !== 'same-location') {
                return await renderEditForm(res, folder, values, MOVE_ERRORS[result.reason] ?? 'Déplacement impossible.');
            }
        }

        // Each change below is saved only if the value changed (each one adds a version)
        if (values.name !== folder.name) {
            await changeName(id, values.name, 'folder');
        }

        if (values.date !== toDateTimeLocal(folder.date)) {
            await changeDate(id, 'folder', parsedDate.date);
        }

        // Ignore ids of collections that do not exist
        const existingIds = (await allCollections()).map((item) => item.id);
        await setDirectoryCollections(id, values.collectionIds.filter((cid) => existingIds.includes(cid)));

        res.redirect(`/folders/${id}`);
    } catch (error) {
        next(error);
    }
});

// Delete a folder with all its content
router.post('/folders/:id/delete', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [folder] = id ? await directoryById(id) : [];
        if (!folder) return res.status(404).render('404');

        await deleteItem(id, 'folder', deleteStorageFiles);

        res.redirect(folder.parentId ? `/folders/${folder.parentId}` : '/folders');
    } catch (error) {
        next(error);
    }
});

module.exports = router;
