const express = require('express');
const path = require('path');
const { GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
const router = express.Router();

const { s3, deleteStorageFiles } = require('@/config/s3.js');
const { RECENTS_ID, FAVORIS_ID, MAX_PINNED } = require('@/config/collections.js');
const {
    countPinned,
    allFilesWithParent,
    fileById,
    getItemVersions,
    importFile,
    changeName,
    changeDate,
    moveItem,
    deleteItem,
} = require('@/modele/modeleFile.js');
const { directoryById, allDirectoriesWithParent } = require('@/modele/modeleDirectory.js');
const { allCollections, collectionsOfFile, setFileCollections } = require('@/modele/modeleCollection.js');
const { getInvalidNameMessage } = require('@/helpers/validateName.js');
const { toVersionRows } = require('@/helpers/versionLabels.js');
const { toDateTimeLocal, parseDateTimeLocal } = require('@/helpers/formatDate.js');

// Turn a URL parameter or a form field into a positive integer, or null if invalid
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Full name shown to the user: "rapport.pdf" (the extension is stored apart)
function displayName(file) {
    return file.extension ? `${file.name}.${file.extension}` : file.name;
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

// Render the edit form, with the values to show in the fields
async function renderEditForm(res, file, values, error = null) {
    // Folder drop-down ("Racine" is added by the view)
    const folderOptions = (await allDirectoriesWithParent())
        .map((folder) => ({ id: folder.id, name: folder.name, selected: folder.id === values.parentId }));

    // Collection checkboxes: "Récents" is computed automatically, so it is not offered
    const collectionOptions = (await allCollections())
        .filter((item) => item.id !== RECENTS_ID)
        .map((item) => ({ id: item.id, name: item.name, checked: values.collectionIds.includes(item.id) }));

    res.status(error ? 400 : 200).render('files/edit', {
        file: { ...file, displayName: displayName(file) },
        name: values.name,
        date: values.date, // Value of the datetime-local field
        isRoot: values.parentId === null,
        folderOptions,
        collectionOptions,
        error,
    });
}

// Render the list of all files with the import form
// (also used to show an error of the import form)
async function renderFileList(res, extra = {}, status = 200) {
    const files = (await allFilesWithParent()).map((file) => ({
        ...file,
        displayName: displayName(file),
    }));
    // Drop-down of the import form: the folder where the file will be stored
    const folderOptions = (await allDirectoriesWithParent()).map((folder) => ({
        id: folder.id,
        name: folder.name,
        selected: folder.id === extra.selectedFolderId,
    }));
    res.status(status).render('files/index', { files, folderOptions, ...extra });
}

// List of all the files, sorted by name, with the folder they are in
router.get('/files', async (req, res, next) => {
    try {
        await renderFileList(res);
    } catch (error) {
        next(error); // Sent to the error middleware (500)
    }
});

// Import a file (form on /files and on a folder page).
// The form uses enctype="multipart/form-data": express-fileupload puts the file in req.files.
router.post('/files', async (req, res, next) => {
    try {
        // Empty parentId = import at the root
        const parentId = req.body.parentId ? parseId(req.body.parentId) : null;
        if (req.body.parentId) {
            const [parent] = parentId ? await directoryById(parentId) : [];
            if (!parent) return res.status(404).render('404');
        }

        const uploaded = req.files?.file;
        if (!uploaded || Array.isArray(uploaded)) {
            return await renderFileList(res, { uploadError: 'Choisissez un fichier à importer.', selectedFolderId: parentId }, 400);
        }

        const nameError = getInvalidNameMessage(uploaded.name, 'file');
        if (nameError) {
            return await renderFileList(res, { uploadError: nameError, selectedFolderId: parentId }, 400);
        }

        // "rapport.pdf" -> name "rapport", extension "pdf" (stored in 2 columns)
        const parsed = path.parse(uploaded.name);
        const extension = parsed.ext.replace(/^\./, '');

        // The model creates the row and its version in a transaction, then calls our
        // function to send the content to S3. If S3 fails, the row is cancelled too,
        // so the database never lists a file whose content does not exist.
        await importFile(parsed.name, extension, parentId, (id) => s3.send(new PutObjectCommand({
            Bucket: process.env.S3_BUCKET,
            Key: String(id), // The S3 key is the file id
            Body: uploaded.data,
            ContentType: uploaded.mimetype,
        })));

        // Redirect after POST, back to where the file was imported
        res.redirect(parentId ? `/folders/${parentId}` : '/files');
    } catch (error) {
        next(error);
    }
});

// Details page of one file: information, collections and version history
router.get('/files/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        // Drizzle always returns an array: we take the first element
        const [file] = id ? await fileById(id) : [];
        if (!file) return res.status(404).render('404');

        // The folder that contains the file (null when it is at the root)
        let parent = null;
        if (file.parentId) {
            [parent] = await directoryById(file.parentId);
        }

        // "Récents" is computed automatically, it is not shown as a real collection
        const collections = (await collectionsOfFile(id)).filter((item) => item.id !== RECENTS_ID);

        // Most recent version first (sorted in SQL by the model)
        const versions = toVersionRows(await getItemVersions(id, 'file'));

        // At most MAX_PINNED pinned items: the "Épingler" button is disabled when the limit is reached
        const pinnedCount = await countPinned();

        res.render('files/details', {
            file: { ...file, displayName: displayName(file) },
            parent,
            collections,
            versions,
            itemUrl: `/files/${id}`, // Base URL of the pin / favorite forms
            isFavorite: collections.some((item) => item.id === FAVORIS_ID),
            canPin: file.pinned || pinnedCount < MAX_PINNED,
            maxPinned: MAX_PINNED,
        });
    } catch (error) {
        next(error);
    }
});

// Edit form of a file, filled with its current values
router.get('/files/:id/edit', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [file] = id ? await fileById(id) : [];
        if (!file) return res.status(404).render('404');

        const collectionIds = (await collectionsOfFile(id)).map((item) => item.id);
        await renderEditForm(res, file, {
            name: displayName(file),
            date: toDateTimeLocal(file.date),
            parentId: file.parentId,
            collectionIds,
        });
    } catch (error) {
        next(error);
    }
});

// Save the edit form: full name (with extension), folder and collections
router.post('/files/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [file] = id ? await fileById(id) : [];
        if (!file) return res.status(404).render('404');

        const values = {
            name: readText(req.body.name),
            date: readText(req.body.date),
            parentId: req.body.parentId ? parseId(req.body.parentId) : null,
            // "Récents" is computed, it can never be stored
            collectionIds: readIdList(req.body.collections).filter((cid) => cid !== RECENTS_ID),
        };

        const nameError = getInvalidNameMessage(values.name, 'file');
        if (nameError) return await renderEditForm(res, file, values, nameError);

        const parsedDate = parseDateTimeLocal(values.date);
        if (parsedDate.error) return await renderEditForm(res, file, values, parsedDate.error);

        // Move first: if it is refused, nothing has been changed yet.
        // moveItem is only called if the folder really changed.
        if (values.parentId !== file.parentId) {
            const result = await moveItem(id, 'file', values.parentId);
            if (result.reason === 'destination-not-found') {
                return await renderEditForm(res, file, values, 'Le dossier de destination n’existe pas.');
            }
        }

        // Rename only if the name really changed (each rename creates a version).
        // "rapport.pdf" -> name "rapport", extension "pdf"
        if (values.name !== displayName(file)) {
            const parsed = path.parse(values.name);
            await changeName(id, parsed.name, 'file', parsed.ext.replace(/^\./, ''));
        }

        // Change the date only if it really changed (compared to the minute, like the field)
        if (values.date !== toDateTimeLocal(file.date)) {
            await changeDate(id, 'file', parsedDate.date);
        }

        // Keep only the ids of collections that really exist
        const existingIds = (await allCollections()).map((item) => item.id);
        await setFileCollections(id, values.collectionIds.filter((cid) => existingIds.includes(cid)));

        res.redirect(`/files/${id}`);
    } catch (error) {
        next(error);
    }
});

// Delete a file: its row, its versions, its collections, and its content in S3
router.post('/files/:id/delete', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [file] = id ? await fileById(id) : [];
        if (!file) return res.status(404).render('404');

        await deleteItem(id, 'file', deleteStorageFiles);

        // Go back to its folder, or to the list if it was at the root
        res.redirect(file.parentId ? `/folders/${file.parentId}` : '/files');
    } catch (error) {
        next(error);
    }
});

// Download the content of a file, stored in S3 under the key = file id
router.get('/files/:id/download', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [file] = id ? await fileById(id) : [];
        if (!file) return res.status(404).render('404');

        let object;
        try {
            object = await s3.send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: String(id) }));
        } catch (error) {
            // The file exists in the database but its content is missing from S3
            if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
                return res.status(404).render('404');
            }
            throw error;
        }

        // "attachment" makes the browser save the file with its real name
        res.attachment(displayName(file));
        res.setHeader('Content-Type', object.ContentType || 'application/octet-stream');
        if (object.ContentLength !== undefined) {
            res.setHeader('Content-Length', object.ContentLength);
        }

        // Stream the content from S3 to the browser without loading it all in memory
        object.Body.on('error', (error) => {
            if (res.headersSent) res.destroy(error);
            else next(error);
        });
        object.Body.pipe(res);
    } catch (error) {
        next(error);
    }
});

module.exports = router;
