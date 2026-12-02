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
} = require('@/models/file.js');
const { directoryById, allDirectoriesWithParent } = require('@/models/directory.js');
const { allCollections, collectionsOfFile, setFileCollections } = require('@/models/collection.js');
const { getInvalidNameMessage } = require('@/helpers/validateName.js');
const { toVersionRows } = require('@/helpers/versionLabels.js');
const { toDateTimeLocal, parseDateTimeLocal } = require('@/helpers/formatDate.js');
const { parseId, readText, readIdList } = require('@/helpers/formFields.js');
const { displayName } = require('@/helpers/itemCard.js');

// Show the edit form with the given values
async function renderEditForm(res, file, values, error = null) {
    // Folder drop-down ("Racine" is added by the view)
    const folderOptions = (await allDirectoriesWithParent())
        .map((folder) => ({ id: folder.id, name: folder.name, selected: folder.id === values.parentId }));

    // "Récents" is computed automatically: it is not offered
    const collectionOptions = (await allCollections())
        .filter((item) => item.id !== RECENTS_ID)
        .map((item) => ({ id: item.id, name: item.name, checked: values.collectionIds.includes(item.id) }));

    res.status(error ? 400 : 200).render('files/edit', {
        file: { ...file, displayName: displayName(file) },
        name: values.name,
        date: values.date,
        isRoot: values.parentId === null,
        folderOptions,
        collectionOptions,
        error,
    });
}

// Show the file list (and the import form error, if any)
async function renderFileList(res, extra = {}, status = 200) {
    const files = (await allFilesWithParent()).map((file) => ({
        ...file,
        displayName: displayName(file),
    }));
    // Folders offered by the import form
    const folderOptions = (await allDirectoriesWithParent()).map((folder) => ({
        id: folder.id,
        name: folder.name,
        selected: folder.id === extra.selectedFolderId,
    }));
    res.status(status).render('files/index', { files, folderOptions, ...extra });
}

// List of all files
router.get('/files', async (req, res, next) => {
    try {
        await renderFileList(res);
    } catch (error) {
        next(error); // Error page (500)
    }
});

// Import a file (express-fileupload puts it in req.files)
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

        // "rapport.pdf" -> name "rapport", extension "pdf"
        const parsed = path.parse(uploaded.name);
        const extension = parsed.ext.replace(/^\./, '');

        // The model saves the file, then calls this function to send its content to S3
        await importFile(parsed.name, extension, parentId, (id) => s3.send(new PutObjectCommand({
            Bucket: process.env.S3_BUCKET,
            Key: String(id), // The S3 key is the file id
            Body: uploaded.data,
            ContentType: uploaded.mimetype,
        })));

        // Back to where the file was imported
        res.redirect(parentId ? `/folders/${parentId}` : '/files');
    } catch (error) {
        next(error);
    }
});

// Details page of a file
router.get('/files/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [file] = id ? await fileById(id) : [];
        if (!file) return res.status(404).render('404');

        // Its folder (null at the root)
        let parent = null;
        if (file.parentId) {
            [parent] = await directoryById(file.parentId);
        }

        // "Récents" is computed: not shown as a collection
        const collections = (await collectionsOfFile(id)).filter((item) => item.id !== RECENTS_ID);

        const versions = toVersionRows(await getItemVersions(id, 'file'));

        // The "Épingler" button is disabled when MAX_PINNED is reached
        const pinnedCount = await countPinned();

        res.render('files/details', {
            file: { ...file, displayName: displayName(file) },
            parent,
            collections,
            versions,
            itemUrl: `/files/${id}`, // Used by the pin / favorite forms
            isFavorite: collections.some((item) => item.id === FAVORIS_ID),
            canPin: file.pinned || pinnedCount < MAX_PINNED,
            maxPinned: MAX_PINNED,
        });
    } catch (error) {
        next(error);
    }
});

// Edit form of a file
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

// Save the edit form
router.post('/files/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [file] = id ? await fileById(id) : [];
        if (!file) return res.status(404).render('404');

        const values = {
            name: readText(req.body.name),
            date: readText(req.body.date),
            parentId: req.body.parentId ? parseId(req.body.parentId) : null,
            // "Récents" is computed: never stored
            collectionIds: readIdList(req.body.collections).filter((cid) => cid !== RECENTS_ID),
        };

        const nameError = getInvalidNameMessage(values.name, 'file');
        if (nameError) return await renderEditForm(res, file, values, nameError);

        const parsedDate = parseDateTimeLocal(values.date);
        if (parsedDate.error) return await renderEditForm(res, file, values, parsedDate.error);

        // Move first: if it is refused, nothing has been changed yet
        if (values.parentId !== file.parentId) {
            const result = await moveItem(id, 'file', values.parentId);
            if (result.reason === 'destination-not-found') {
                return await renderEditForm(res, file, values, 'Le dossier de destination n’existe pas.');
            }
        }

        // Each change below is saved only if the value changed (each one adds a version)
        if (values.name !== displayName(file)) {
            const parsed = path.parse(values.name);
            await changeName(id, parsed.name, 'file', parsed.ext.replace(/^\./, ''));
        }

        if (values.date !== toDateTimeLocal(file.date)) {
            await changeDate(id, 'file', parsedDate.date);
        }

        // Ignore ids of collections that do not exist
        const existingIds = (await allCollections()).map((item) => item.id);
        await setFileCollections(id, values.collectionIds.filter((cid) => existingIds.includes(cid)));

        res.redirect(`/files/${id}`);
    } catch (error) {
        next(error);
    }
});

// Delete a file (and its content in S3)
router.post('/files/:id/delete', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [file] = id ? await fileById(id) : [];
        if (!file) return res.status(404).render('404');

        await deleteItem(id, 'file', deleteStorageFiles);

        res.redirect(file.parentId ? `/folders/${file.parentId}` : '/files');
    } catch (error) {
        next(error);
    }
});

// Download a file from S3 (key = file id)
router.get('/files/:id/download', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [file] = id ? await fileById(id) : [];
        if (!file) return res.status(404).render('404');

        let object;
        try {
            object = await s3.send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: String(id) }));
        } catch (error) {
            // Content missing from S3
            if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
                return res.status(404).render('404');
            }
            throw error;
        }

        // Save the file with its real name
        res.attachment(displayName(file));
        res.setHeader('Content-Type', object.ContentType || 'application/octet-stream');
        if (object.ContentLength !== undefined) {
            res.setHeader('Content-Length', object.ContentLength);
        }

        // Stream from S3 to the browser, without loading it all in memory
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
