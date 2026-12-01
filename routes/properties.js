const express = require('express');
const router = express.Router();

const { directoryById } = require('@/models/directory.js');
const { fileById } = require('@/models/file.js');
const {
    getDirectoryCollections,
    getFileCollections,
} = require('@/models/collection.js');

async function renderProperties(req, res, next, type) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(404).render('404');
    }

    try {
        const [item] = type === 'file'
            ? await fileById(id)
            : await directoryById(id);
        if (!item) return res.status(404).render('404');

        const isFile = type === 'file';
        const parentId = item.parentId;
        let parentDirectory = null;
        if (parentId !== null) {
            [parentDirectory] = await directoryById(parentId);
        }
        const collections = (type === 'file'
            ? await getFileCollections(item.id)
            : await getDirectoryCollections(item.id))
            .map((collection) => ({
                ...collection,
                url: `/collections/${encodeURIComponent(collection.name)}`,
            }));

        return res.render('pages/items/properties', {
            pageTitle: isFile ? 'Propriétés du fichier' : 'Propriétés du dossier',
            itemName: isFile && item.extension ? `${item.name}.${item.extension}` : item.name,
            itemType: isFile ? 'Fichier' : 'Dossier',
            extension: isFile ? item.extension : null,
            date: item.date ? item.date.toLocaleString('fr-FR') : 'Inconnue',
            parentName: parentDirectory ? parentDirectory.name : 'Racine',
            parentUrl: parentId === null ? '/drive' : `/drive/${parentId}`,
            notice: typeof req.query.notice === 'string' ? req.query.notice : null,
            errorMessage: typeof req.query.error === 'string' ? req.query.error : null,
            collections,
            editUrl: `/${type}/${item.id}/edit`,
            deleteUrl: `/${type}/${item.id}/delete`,
            deleteWarning: isFile
                ? 'Ce fichier sera définitivement supprimé.'
                : 'Ce dossier, ses fichiers et tous ses sous-dossiers seront définitivement supprimés.',
            isFile,
            downloadUrl: isFile ? `/files/${item.id}` : null,
            openUrl: isFile ? null : `/drive/${item.id}`,
            versionsUrl: `/versions/${type}/${item.id}`,
        });
    } catch (error) {
        return next(error);
    }
}

router.get('/file/:id', (req, res, next) => renderProperties(req, res, next, 'file'));
router.get('/folder/:id', (req, res, next) => renderProperties(req, res, next, 'folder'));

module.exports = router;
