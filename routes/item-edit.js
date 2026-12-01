const express = require('express');
const path = require('path');
const router = express.Router();

const { directoryById } = require('@/models/directory.js');
const { changeName, fileById } = require('@/models/file.js');
const {
    allCollections,
    getDirectoryCollections,
    getFileCollections,
    replaceDirectoryCollections,
    replaceFileCollections,
} = require('@/models/collection.js');

function getInvalidNameMessage(name) {
    if (!name) return 'Le nom ne peut pas être vide.';
    if (name.length > 255) return 'Le nom doit contenir 255 caractères ou moins.';
    if (name === '.' || name === '..') return 'Les noms « . » et « .. » ne sont pas autorisés.';
    if (/[<>:"\\|?*\u0000-\u001f]/.test(name) || name.includes('/')) {
        return 'Le nom contient des caractères incompatibles avec certains systèmes d’exploitation.';
    }
    if (/[ .]$/.test(name)) return 'Le nom ne peut pas se terminer par un espace ou un point.';

    const deviceName = name.split('.')[0].replace(/[ .]+$/, '');
    if (/^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/i.test(deviceName)) {
        return 'Ce nom est réservé par Windows et ne peut pas être utilisé.';
    }
    return null;
}

function getItem(type, id) {
    return type === 'file' ? fileById(id) : directoryById(id);
}

function getItemCollections(type, id) {
    return type === 'file' ? getFileCollections(id) : getDirectoryCollections(id);
}

function getEditUrl(type, id) {
    return `/${type}/${id}/edit`;
}

function getPropertiesUrl(type, id) {
    return `/${type}/${id}`;
}

async function renderEditPage(req, res, next, type) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).render('404');

    try {
        const [itemRows, collections, assignedCollections] = await Promise.all([
            getItem(type, id),
            allCollections(),
            getItemCollections(type, id),
        ]);
        const [item] = itemRows;
        if (!item) return res.status(404).render('404');

        const assignedIds = new Set(assignedCollections.map((collection) => collection.id));
        const editableName = type === 'file' && item.extension
            ? `${item.name}.${item.extension}`
            : item.name;

        return res.render('pages/items/edit', {
            pageTitle: 'Modifier les propriétés',
            itemName: editableName,
            itemType: type === 'file' ? 'Fichier' : 'Dossier',
            isFile: type === 'file',
            nameUpdateUrl: `${getEditUrl(type, id)}/name`,
            collectionsUpdateUrl: `${getEditUrl(type, id)}/collections`,
            propertiesUrl: getPropertiesUrl(type, id),
            collections: collections.map((collection) => ({
                ...collection,
                selected: assignedIds.has(collection.id),
            })),
            errorMessage: typeof req.query.error === 'string' ? req.query.error : null,
        });
    } catch (error) {
        return next(error);
    }
}

async function updateItemName(req, res, next, type) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).render('404');

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const invalidNameMessage = getInvalidNameMessage(name);
    if (invalidNameMessage) {
        return res.redirect(303, `${getEditUrl(type, id)}?error=${encodeURIComponent(invalidNameMessage)}`);
    }

    try {
        const [item] = await getItem(type, id);
        if (!item) return res.status(404).render('404');

        if (type === 'file') {
            const parsedName = path.parse(name);
            const extension = parsedName.ext.replace(/^\./, '');
            if (parsedName.name === item.name && extension === item.extension) {
                return res.redirect(303, `${getPropertiesUrl(type, id)}?notice=${encodeURIComponent('Le nom est inchangé.')}`);
            }
            await changeName(id, parsedName.name, type, extension);
        } else {
            if (name === item.name) {
                return res.redirect(303, `${getPropertiesUrl(type, id)}?notice=${encodeURIComponent('Le nom est inchangé.')}`);
            }
            await changeName(id, name, type);
        }

        return res.redirect(303, `${getPropertiesUrl(type, id)}?notice=${encodeURIComponent('Élément modifié.')}`);
    } catch (error) {
        return next(error);
    }
}

async function updateItemCollections(req, res, next, type) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).render('404');

    const submittedIds = req.body?.collectionIds === undefined
        ? []
        : (Array.isArray(req.body.collectionIds) ? req.body.collectionIds : [req.body.collectionIds]);
    const collectionIds = submittedIds.map(Number);
    if (collectionIds.some((collectionId) => !Number.isInteger(collectionId) || collectionId <= 0)
        || new Set(collectionIds).size !== collectionIds.length) {
        return res.redirect(303, `${getEditUrl(type, id)}?error=${encodeURIComponent('Sélection de collections invalide.')}`);
    }

    try {
        const [itemRows, collections] = await Promise.all([
            getItem(type, id),
            allCollections(),
        ]);
        if (itemRows.length === 0) return res.status(404).render('404');

        const availableIds = new Set(collections.map((collection) => collection.id));
        if (collectionIds.some((collectionId) => !availableIds.has(collectionId))) {
            return res.redirect(303, `${getEditUrl(type, id)}?error=${encodeURIComponent('Une collection sélectionnée est introuvable.')}`);
        }

        if (type === 'file') await replaceFileCollections(id, collectionIds);
        else await replaceDirectoryCollections(id, collectionIds);
        return res.redirect(303, `${getPropertiesUrl(type, id)}?notice=${encodeURIComponent('Collections mises à jour.')}`);
    } catch (error) {
        return next(error);
    }
}

for (const type of ['file', 'folder']) {
    router.get(`/${type}/:id/edit`, (req, res, next) => renderEditPage(req, res, next, type));
    router.post(`/${type}/:id/edit/name`, (req, res, next) => updateItemName(req, res, next, type));
    router.post(`/${type}/:id/edit/collections`, (req, res, next) => updateItemCollections(req, res, next, type));
}

module.exports = router;
