const express = require('express');
const router = express.Router();

const { RECENTS_ID, MAX_PINNED } = require('@/config/collections.js');
const { fileById, setPinned } = require('@/modele/modeleFile.js');
const { directoryById } = require('@/modele/modeleDirectory.js');
const {
    collectionById,
    setCollectionToFile,
    setCollectionToDirectory,
    supprCollectionToFile,
    supprCollectionToDirectory,
} = require('@/modele/modeleCollection.js');

// Lit et valide { id, type } dans le corps de la requête.
function parseItem(body) {
    const id = Number(body?.id);
    const type = body?.type;
    if (!Number.isInteger(id) || id <= 0 || !['file', 'folder'].includes(type)) return null;
    return { id, type };
}

async function itemExists({ id, type }) {
    if (type === 'file') return (await fileById(id)) !== null;
    const [folder] = await directoryById(id);
    return Boolean(folder);
}

// Validation commune à l'ajout et au retrait d'une collection.
async function checkCollectionRequest(req, res) {
    const item = parseItem(req.body);
    const collectionId = Number(req.body?.collectionId);

    if (!item) {
        res.status(400).json({ message: 'Élément invalide.', data: null });
        return null;
    }
    if (!Number.isInteger(collectionId) || collectionId <= 0) {
        res.status(400).json({ message: 'Collection invalide.', data: null });
        return null;
    }
    if (collectionId === RECENTS_ID) {
        res.status(400).json({ message: 'La collection « Récents » est remplie automatiquement.', data: null });
        return null;
    }
    if (!(await itemExists(item))) {
        res.status(404).json({ message: 'Élément introuvable.', data: null });
        return null;
    }
    const [collection] = await collectionById(collectionId);
    if (!collection) {
        res.status(404).json({ message: 'Collection introuvable.', data: null });
        return null;
    }

    return { ...item, collection };
}

router.post('/items/collections', async (req, res) => {
    try {
        const request = await checkCollectionRequest(req, res);
        if (!request) return;

        const { id, type, collection } = request;
        if (type === 'file') await setCollectionToFile(id, collection.id);
        else await setCollectionToDirectory(id, collection.id);

        return res.status(200).json({ message: `Ajouté à « ${collection.name} ».`, data: null });
    } catch (error) {
        console.error('Failed to add item to collection:', error);
        return res.status(500).json({ message: 'Impossible d’ajouter l’élément à la collection.', data: null });
    }
});

router.delete('/items/collections', async (req, res) => {
    try {
        const request = await checkCollectionRequest(req, res);
        if (!request) return;

        const { id, type, collection } = request;
        if (type === 'file') await supprCollectionToFile(id, collection.id);
        else await supprCollectionToDirectory(id, collection.id);

        return res.status(200).json({ message: `Retiré de « ${collection.name} ».`, data: null });
    } catch (error) {
        console.error('Failed to remove item from collection:', error);
        return res.status(500).json({ message: 'Impossible de retirer l’élément de la collection.', data: null });
    }
});

router.patch('/items/pin', async (req, res) => {
    const item = parseItem(req.body);
    const pinned = req.body?.pinned;

    if (!item) {
        return res.status(400).json({ message: 'Élément invalide.', data: null });
    }
    if (typeof pinned !== 'boolean') {
        return res.status(400).json({ message: 'Valeur « pinned » invalide.', data: null });
    }

    try {
        const result = await setPinned(item.id, item.type, pinned);
        if (result.reason === 'item-not-found') {
            return res.status(404).json({ message: 'Élément introuvable.', data: null });
        }
        if (result.reason === 'pin-limit') {
            return res.status(400).json({
                message: `Vous ne pouvez pas épingler plus de ${MAX_PINNED} éléments. Désépinglez-en un d’abord.`,
                data: null,
            });
        }

        return res.status(200).json({
            message: pinned ? 'Élément épinglé.' : 'Élément désépinglé.',
            data: result,
        });
    } catch (error) {
        console.error('Failed to pin item:', error);
        return res.status(500).json({ message: 'Impossible de modifier l’épingle.', data: null });
    }
});

module.exports = router;
