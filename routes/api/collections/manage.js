const express = require('express');
const router = express.Router();

const { RECENTS_ID, FAVORIS_ID } = require('@/config/collections.js');
const {
    collectionById,
    collectionByName,
    setNewCollection,
    updateCollectionName,
    deleteCollection,
} = require('@/modele/modeleCollection.js');

const MAX_NAME_LENGTH = 50;

function isProtected(id) {
    return id === RECENTS_ID || id === FAVORIS_ID;
}

// Renvoie un message d'erreur, ou null si le nom est valide.
function getInvalidNameMessage(name) {
    if (!name) return 'Le nom de la collection ne peut pas être vide.';
    if (name.length > MAX_NAME_LENGTH) return `Le nom doit contenir ${MAX_NAME_LENGTH} caractères ou moins.`;
    return null;
}

function readName(body) {
    return typeof body?.name === 'string' ? body.name.trim() : '';
}

function readId(params) {
    const id = Number(params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
}

router.post('/collections', async (req, res) => {
    const name = readName(req.body);
    const invalidNameMessage = getInvalidNameMessage(name);
    if (invalidNameMessage) {
        return res.status(400).json({ message: invalidNameMessage, data: null });
    }

    try {
        if (await collectionByName(name)) {
            return res.status(409).json({ message: `Une collection « ${name} » existe déjà.`, data: null });
        }
        const [created] = await setNewCollection(name);
        return res.status(201).json({ message: `Collection « ${name} » créée.`, data: created });
    } catch (error) {
        console.error('Failed to create collection:', error);
        return res.status(500).json({ message: 'Impossible de créer la collection.', data: null });
    }
});

router.patch('/collections/:id', async (req, res) => {
    const id = readId(req.params);
    const name = readName(req.body);

    if (!id) return res.status(400).json({ message: 'Collection invalide.', data: null });
    if (isProtected(id)) {
        return res.status(400).json({ message: 'Cette collection ne peut pas être renommée.', data: null });
    }
    const invalidNameMessage = getInvalidNameMessage(name);
    if (invalidNameMessage) {
        return res.status(400).json({ message: invalidNameMessage, data: null });
    }

    try {
        const [existing] = await collectionById(id);
        if (!existing) return res.status(404).json({ message: 'Collection introuvable.', data: null });

        const sameName = await collectionByName(name);
        if (sameName && sameName.id !== id) {
            return res.status(409).json({ message: `Une collection « ${name} » existe déjà.`, data: null });
        }

        const [updated] = await updateCollectionName(id, name);
        return res.status(200).json({ message: 'Collection renommée.', data: updated });
    } catch (error) {
        console.error('Failed to rename collection:', error);
        return res.status(500).json({ message: 'Impossible de renommer la collection.', data: null });
    }
});

router.delete('/collections/:id', async (req, res) => {
    const id = readId(req.params);

    if (!id) return res.status(400).json({ message: 'Collection invalide.', data: null });
    if (isProtected(id)) {
        return res.status(400).json({ message: 'Cette collection ne peut pas être supprimée.', data: null });
    }

    try {
        const deleted = await deleteCollection(id);
        if (deleted.length === 0) {
            return res.status(404).json({ message: 'Collection introuvable.', data: null });
        }
        return res.status(200).json({ message: 'Collection supprimée.', data: null });
    } catch (error) {
        console.error('Failed to delete collection:', error);
        return res.status(500).json({ message: 'Impossible de supprimer la collection.', data: null });
    }
});

module.exports = router;
