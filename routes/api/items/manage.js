const express = require('express');
const { eq } = require('drizzle-orm');
const router = express.Router();

const db = require('@/database/db.js');
const { directory, file } = require('@/database/schema.js');
const { directoryById } = require('@/modele/modeleDirectory.js');
const {
    collectionById,
    setCollectionToDirectory,
    setCollectionToFile,
    supprCollectionToDirectory,
    supprCollectionToFile,
} = require('@/modele/modeleCollection.js');
const { createFolder } = require('@/modele/modeleFile.js');
const { redirectWithMessage } = require('@/utils/formRedirect.js');

function getInvalidFolderNameMessage(name) {
    if (!name) return 'Le nom ne peut pas être vide.';
    if (name.length > 255) return 'Le nom doit contenir 255 caractères ou moins.';
    if (name === '.' || name === '..') return 'Les noms « . » et « .. » ne sont pas autorisés.';
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) {
        return 'Le nom contient des caractères incompatibles avec certains systèmes d’exploitation.';
    }
    if (/[ .]$/.test(name)) {
        return 'Le nom ne peut pas se terminer par un espace ou un point.';
    }

    const deviceName = name.split('.')[0].replace(/[ .]+$/, '');
    if (/^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/i.test(deviceName)) {
        return 'Ce nom est réservé par Windows et ne peut pas être utilisé.';
    }
    return null;
}

router.post('/items/folder', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const requestedParentId = req.body?.parentId;
    const parentId = requestedParentId === '' || requestedParentId === undefined
        ? null
        : Number(requestedParentId);

    const invalidNameMessage = getInvalidFolderNameMessage(name);
    if (invalidNameMessage) {
        return redirectWithMessage(res, req.body?.returnTo, 'error', invalidNameMessage);
    }
    if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
        return redirectWithMessage(res, req.body?.returnTo, 'error', 'Dossier parent invalide.');
    }

    try {
        if (parentId !== null) {
            const [parent] = await directoryById(parentId);
            if (!parent) {
                return redirectWithMessage(res, req.body?.returnTo, 'error', 'Dossier parent introuvable.');
            }
        }

        await createFolder(name, parentId);
        return redirectWithMessage(res, req.body?.returnTo, 'notice', 'Dossier créé.');
    } catch (error) {
        console.error('Failed to create folder:', error);
        return redirectWithMessage(res, req.body?.returnTo, 'error', 'Impossible de créer le dossier.');
    }
});

router.post('/items/collections', async (req, res) => {
    const id = Number(req.body?.id);
    const collectionId = Number(req.body?.collectionId);
    const { type, operation } = req.body || {};
    if (!Number.isInteger(id) || id <= 0
        || !Number.isInteger(collectionId) || collectionId <= 0
        || !['file', 'folder'].includes(type)
        || !['add', 'remove'].includes(operation)) {
        return redirectWithMessage(res, req.body?.returnTo, 'error', 'Élément ou collection invalide.');
    }

    try {
        const table = type === 'file' ? file : directory;
        const [item] = await db.select({ id: table.id }).from(table).where(eq(table.id, id)).limit(1);
        const [targetCollection] = await collectionById(collectionId);
        if (!item || !targetCollection) {
            return redirectWithMessage(res, req.body?.returnTo, 'error', 'Élément ou collection introuvable.');
        }

        if (operation === 'add') {
            if (type === 'file') await setCollectionToFile(id, collectionId);
            else await setCollectionToDirectory(id, collectionId);
        } else if (type === 'file') {
            await supprCollectionToFile(id, collectionId);
        } else {
            await supprCollectionToDirectory(id, collectionId);
        }

        const message = operation === 'add'
            ? 'Collection ajoutée à l’élément.'
            : 'Collection retirée de l’élément.';
        return redirectWithMessage(res, req.body?.returnTo, 'notice', message);
    } catch (error) {
        console.error('Failed to update item collections:', error);
        return redirectWithMessage(res, req.body?.returnTo, 'error', 'Impossible de modifier les collections.');
    }
});

module.exports = router;
