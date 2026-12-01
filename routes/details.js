const express = require('express');
const router = express.Router();

const { RECENTS_ID, FAVORIS_ID, MAX_PINNED } = require('@/config/collections.js');
const { fileById, getItemVersions, countPinned } = require('@/modele/modeleFile.js');
const { directoryById } = require('@/modele/modeleDirectory.js');
const {
    allCollections,
    collectionsOfFile,
    collectionsOfDirectory,
} = require('@/modele/modeleCollection.js');

const VERSION_LABELS = {
    creation: 'Création',
    modification: 'Modification',
    renommage: 'Renommage',
    deplacement: 'Déplacement',
};

function formatDate(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
}

// Charge le fichier ou le dossier et le met au même format pour la vue.
async function loadItem(id, type) {
    if (type === 'file') {
        const found = await fileById(id);
        if (!found) return null;
        return {
            ...found,
            displayName: found.extension ? `${found.name}.${found.extension}` : found.name,
        };
    }

    const [found] = await directoryById(id);
    if (!found) return null;
    return { ...found, displayName: found.name };
}

router.get('/details/:type/:id', async (req, res) => {
    const { type } = req.params;
    const id = Number(req.params.id);
    if (!['file', 'folder'].includes(type) || !Number.isInteger(id) || id <= 0) {
        return res.status(404).render('404');
    }

    const item = await loadItem(id, type);
    if (!item) return res.status(404).render('404');

    const [parent] = item.parentId ? await directoryById(item.parentId) : [];

    const versions = (await getItemVersions(id, type)).map((version) => ({
        label: VERSION_LABELS[version.type] || version.type,
        date: formatDate(version.date) || 'Date indisponible',
    }));

    // "Récents" est calculée automatiquement : on ne la gère pas ici.
    const collections = (type === 'file' ? await collectionsOfFile(id) : await collectionsOfDirectory(id))
        .filter((collection) => collection.id !== RECENTS_ID);
    const memberIds = new Set(collections.map((collection) => collection.id));
    const availableCollections = (await allCollections())
        .filter((collection) => collection.id !== RECENTS_ID && !memberIds.has(collection.id));

    const pinnedCount = await countPinned();

    res.render('details', {
        item: {
            id: item.id,
            type,
            displayName: item.displayName,
            extension: item.extension,
            date: formatDate(item.date),
            pinned: item.pinned,
        },
        isFolder: type === 'folder',
        parent: parent ?? null,
        backUrl: parent ? `/folder/${parent.id}` : '/',
        versions,
        collections,
        availableCollections,
        isFavorite: memberIds.has(FAVORIS_ID),
        favorisId: FAVORIS_ID,
        pinnedCount,
        maxPinned: MAX_PINNED,
        canPin: item.pinned || pinnedCount < MAX_PINNED,
    });
});

module.exports = router;
