const express = require('express');
const router = express.Router();

const {
    allDirectoriesWithParent,
    directoryById,
    allDirectoryDir,
    allDirectoryFiles,
} = require('@/modele/modeleDirectory.js');
const {
    createFolder,
    changeName,
    changeDate,
    moveItem,
    deleteItem,
    countPinned,
    getItemVersions,
} = require('@/modele/modeleFile.js');
const {
    allCollections,
    collectionsOfDirectory,
    setDirectoryCollections,
} = require('@/modele/modeleCollection.js');
const { RECENTS_ID, FAVORIS_ID, MAX_PINNED } = require('@/config/collections.js');
const { deleteStorageFiles } = require('@/config/s3.js');
const { toCard } = require('@/helpers/itemCard.js');
const { getInvalidNameMessage } = require('@/helpers/validateName.js');
const { toVersionRows } = require('@/helpers/versionLabels.js');
const { toDateTimeLocal, parseDateTimeLocal } = require('@/helpers/formatDate.js');

// Messages shown when moveItem refuses a move (it returns { reason } instead of throwing)
const MOVE_ERRORS = {
    'self-drop': 'Un dossier ne peut pas être déplacé dans lui-même.',
    'invalid-folder-hierarchy': 'Un dossier ne peut pas être déplacé dans l’un de ses sous-dossiers.',
    'destination-not-found': 'Le dossier de destination n’existe pas.',
    'item-not-found': 'Ce dossier n’existe plus.',
};

// Turn a URL parameter or a form field into a positive integer, or null if invalid
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// A form field always arrives as a string: we remove the spaces around it
function readText(value) {
    return typeof value === 'string' ? value.trim() : '';
}

// Checkboxes: absent if none is checked, a string if one is, an array if several are
function readIdList(value) {
    if (value === undefined) return [];
    return [].concat(value).map(parseId).filter((id) => id !== null);
}

// Render the list of all folders (also used to show an error of the creation form)
async function renderFolderList(res, extra = {}, status = 200) {
    const folders = await allDirectoriesWithParent();
    res.status(status).render('folders/index', { folders, ...extra });
}

// Render the details page of one folder. Returns false if the folder does not exist.
async function renderFolderDetails(res, id, extra = {}, status = 200) {
    // Drizzle always returns an array: we take the first element
    const [folder] = await directoryById(id);
    if (!folder) return false;

    // The parent is shown as a link (null when the folder is at the root)
    let parent = null;
    if (folder.parentId) {
        [parent] = await directoryById(folder.parentId);
    }

    // Content of the folder, shown with the same cards as the home page
    const subFolders = (await allDirectoryDir(id)).map((item) => toCard(item, 'folder'));
    const files = (await allDirectoryFiles(id)).map((item) => toCard(item, 'file'));
    // "Récents" is computed automatically, it is not shown as a real collection
    const collections = (await collectionsOfDirectory(id)).filter((item) => item.id !== RECENTS_ID);

    // Most recent version first (sorted in SQL by the model)
    const versions = toVersionRows(await getItemVersions(id, 'folder'));

    // At most MAX_PINNED pinned items: the "Épingler" button is disabled when the limit is reached
    const pinnedCount = await countPinned();

    res.status(status).render('folders/details', {
        folder,
        parent,
        subFolders,
        files,
        collections,
        versions,
        itemUrl: `/folders/${id}`, // Base URL of the pin / favorite forms
        isFavorite: collections.some((item) => item.id === FAVORIS_ID),
        canPin: folder.pinned || pinnedCount < MAX_PINNED,
        maxPinned: MAX_PINNED,
        ...extra,
    });
    return true;
}

// Render the edit form, with the values to show in the fields
async function renderEditForm(res, folder, values, error = null) {
    // Parent drop-down: every folder except the folder itself.
    // (moveItem also refuses its sub-folders and returns a message.)
    const parentOptions = (await allDirectoriesWithParent())
        .filter((item) => item.id !== folder.id)
        .map((item) => ({ id: item.id, name: item.name, selected: item.id === values.parentId }));

    // Collection checkboxes: "Récents" is computed automatically, so it is not offered
    const collectionOptions = (await allCollections())
        .filter((item) => item.id !== RECENTS_ID)
        .map((item) => ({ id: item.id, name: item.name, checked: values.collectionIds.includes(item.id) }));

    res.status(error ? 400 : 200).render('folders/edit', {
        folder,
        name: values.name,
        date: values.date, // Value of the datetime-local field
        isRoot: values.parentId === null,
        parentOptions,
        collectionOptions,
        error,
    });
}

// List of all the folders, sorted by name, each one clickable
router.get('/folders', async (req, res, next) => {
    try {
        await renderFolderList(res);
    } catch (error) {
        next(error); // Sent to the error middleware (500)
    }
});

// Create a folder (form "Nouveau dossier" on /folders and on a folder page)
router.post('/folders', async (req, res, next) => {
    try {
        const name = readText(req.body.name);
        // Empty parentId = create at the root
        const parentId = req.body.parentId ? parseId(req.body.parentId) : null;

        // If the parent was given, it must exist
        if (req.body.parentId) {
            const [parent] = parentId ? await directoryById(parentId) : [];
            if (!parent) return res.status(404).render('404');
        }

        const nameError = getInvalidNameMessage(name, 'folder');
        if (nameError) {
            // Show the same page again with the message and the typed name
            const extra = { createError: nameError, createName: name };
            if (parentId) return await renderFolderDetails(res, parentId, extra, 400);
            return await renderFolderList(res, extra, 400);
        }

        await createFolder(name, parentId);

        // Redirect after POST: the browser loads the page with a GET,
        // so refreshing it does not create the folder twice
        res.redirect(parentId ? `/folders/${parentId}` : '/folders');
    } catch (error) {
        next(error);
    }
});

// Details page of one folder: information, content and collections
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

// Edit form of a folder, filled with its current values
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

// Save the edit form: name, parent folder and collections
router.post('/folders/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [folder] = id ? await directoryById(id) : [];
        if (!folder) return res.status(404).render('404');

        const values = {
            name: readText(req.body.name),
            date: readText(req.body.date),
            parentId: req.body.parentId ? parseId(req.body.parentId) : null,
            // "Récents" is computed, it can never be stored
            collectionIds: readIdList(req.body.collections).filter((cid) => cid !== RECENTS_ID),
        };

        const nameError = getInvalidNameMessage(values.name, 'folder');
        if (nameError) return await renderEditForm(res, folder, values, nameError);

        const parsedDate = parseDateTimeLocal(values.date);
        if (parsedDate.error) return await renderEditForm(res, folder, values, parsedDate.error);

        // Move first: if it is refused, nothing has been changed yet.
        // moveItem is only called if the parent really changed.
        if (values.parentId !== folder.parentId) {
            const result = await moveItem(id, 'folder', values.parentId);
            if (result.reason && result.reason !== 'same-location') {
                return await renderEditForm(res, folder, values, MOVE_ERRORS[result.reason] ?? 'Déplacement impossible.');
            }
        }

        // Rename only if the name really changed (each rename creates a version)
        if (values.name !== folder.name) {
            await changeName(id, values.name, 'folder');
        }

        // Change the date only if it really changed (compared to the minute, like the field)
        if (values.date !== toDateTimeLocal(folder.date)) {
            await changeDate(id, 'folder', parsedDate.date);
        }

        // Keep only the ids of collections that really exist
        const existingIds = (await allCollections()).map((item) => item.id);
        await setDirectoryCollections(id, values.collectionIds.filter((cid) => existingIds.includes(cid)));

        res.redirect(`/folders/${id}`);
    } catch (error) {
        next(error);
    }
});

// Delete a folder with all its content (sub-folders, files, and their data in S3)
router.post('/folders/:id/delete', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [folder] = id ? await directoryById(id) : [];
        if (!folder) return res.status(404).render('404');

        await deleteItem(id, 'folder', deleteStorageFiles);

        // Go back to the parent folder, or to the list if it was at the root
        res.redirect(folder.parentId ? `/folders/${folder.parentId}` : '/folders');
    } catch (error) {
        next(error);
    }
});

module.exports = router;
