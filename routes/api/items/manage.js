const express = require('express');
const path = require('path');
const { eq } = require('drizzle-orm');
const { DeleteObjectsCommand } = require('@aws-sdk/client-s3');
const router = express.Router();

const { s3 } = require('@/config/s3');
const db = require('@/database/db.js');
const { directory } = require('@/database/schema.js');
const {
    changeName,
    createFolder,
    getItemVersions,
    moveItem,
    deleteItem,
} = require('@/modele/modeleFile.js');

function getInvalidNameMessage(name, type) {
    if (!name) return 'Le nom ne peut pas être vide.';
    if (name.length > 255) return 'Le nom doit contenir 255 caractères ou moins.';
    if (name === '.' || name === '..') return 'Les noms « . » et « .. » ne sont pas autorisés.';
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) {
        return 'Le nom contient des caractères incompatibles avec certains systèmes d’exploitation.';
    }
    if (/[ .]$/.test(name)) {
        return 'Le nom ne peut pas se terminer par un espace ou un point.';
    }
    if (type === 'file' && name.lastIndexOf('.') === 0) {
        return 'Saisissez un nom de fichier avant l’extension.';
    }

    const deviceName = name.split('.')[0].replace(/[ .]+$/, '');
    if (/^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/i.test(deviceName)) {
        return 'Ce nom est réservé par Windows et ne peut pas être utilisé.';
    }

    return null;
}

router.post('/items/folder', async (req, res) => {
    const requestedName = req.body?.name;
    const name = typeof requestedName === 'string' ? requestedName.trim() : '';
    const requestedParentId = req.body?.parentId;
    const parentId = requestedParentId === null ? null : Number(requestedParentId);

    const invalidNameMessage = getInvalidNameMessage(name, 'folder');
    if (invalidNameMessage) {
        return res.status(400).json({ message: invalidNameMessage, data: null });
    }
    if (requestedParentId === undefined || (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0))) {
        return res.status(400).json({ message: 'Dossier parent invalide.', data: null });
    }

    try {
        if (parentId !== null) {
            const [parent] = await db
                .select({ id: directory.id })
                .from(directory)
                .where(eq(directory.id, parentId))
                .limit(1);
            if (!parent) {
                return res.status(404).json({ message: 'Dossier parent introuvable.', data: null });
            }
        }

        const folder = await createFolder(name, parentId);
        return res.status(201).json({
            message: 'Dossier créé avec succès.',
            data: folder,
        });
    } catch (error) {
        console.error('Failed to create folder:', error);
        return res.status(500).json({ message: 'Impossible de créer le dossier.', data: null });
    }
});

router.get('/items/versions', async (req, res) => {
    const id = Number(req.query?.id);
    const type = req.query?.type;

    if (!Number.isInteger(id) || id <= 0 || !['file', 'folder'].includes(type)) {
        return res.status(400).json({ message: 'Élément invalide.', data: null });
    }

    try {
        const versions = await getItemVersions(id, type);
        return res.status(200).json({ data: versions });
    } catch (error) {
        console.error('Failed to fetch item versions:', error);
        return res.status(500).json({ message: 'Impossible de charger les versions.', data: null });
    }
});

router.patch('/items/rename', async (req, res) => {
    const id = Number(req.body?.id);
    const { type, name: requestedName } = req.body || {};
    const name = typeof requestedName === 'string' ? requestedName.trim() : '';

    if (!Number.isInteger(id) || id <= 0 || !['file', 'folder'].includes(type)) {
        return res.status(400).json({ message: 'Élément invalide.', data: null });
    }
    const invalidNameMessage = getInvalidNameMessage(name, type);
    if (invalidNameMessage) {
        return res.status(400).json({ message: invalidNameMessage, data: null });
    }

    try {
        let updated;
        if (type === 'file') {
            const parsedName = path.parse(name);
            updated = await changeName(id, parsedName.name, type, parsedName.ext.replace(/^\./, ''));
        } else {
            updated = await changeName(id, name, type);
        }

        if (updated.length === 0) {
            return res.status(404).json({ message: 'Élément introuvable.', data: null });
        }

        return res.status(200).json({ message: 'Élément renommé avec succès.' });
    } catch (error) {
        console.error('Failed to rename item:', error);
        return res.status(500).json({ message: 'Impossible de renommer l’élément.', data: null });
    }
});

router.patch('/items/move', async (req, res) => {
    const id = Number(req.body?.id);
    const { type, parentId: requestedParentId } = req.body || {};
    const parentId = requestedParentId === null ? null : Number(requestedParentId);

    if (!Number.isInteger(id) || id <= 0 || !['file', 'folder'].includes(type)) {
        return res.status(400).json({ message: 'Élément invalide.', data: null });
    }
    if (requestedParentId === undefined || (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0))) {
        return res.status(400).json({ message: 'Dossier de destination invalide.', data: null });
    }

    try {
        const result = await moveItem(id, type, parentId);
        if (result.reason === 'item-not-found') {
            return res.status(404).json({ message: 'Élément introuvable.', data: null });
        }
        if (result.reason === 'destination-not-found') {
            return res.status(404).json({ message: 'Dossier de destination introuvable.', data: null });
        }
        if (result.reason === 'self-drop') {
            return res.status(200).json({ message: 'Aucun changement.', data: result });
        }
        if (result.reason === 'invalid-folder-hierarchy') {
            return res.status(400).json({ message: 'Un dossier ne peut pas être déplacé dans lui-même ou dans l’un de ses sous-dossiers.', data: null });
        }
        if (result.reason === 'same-location') {
            return res.status(200).json({ message: 'L’élément se trouve déjà dans ce dossier.', data: result });
        }

        return res.status(200).json({ message: 'Élément déplacé avec succès.', data: result });
    } catch (error) {
        console.error('Failed to move item:', error);
        return res.status(500).json({ message: 'Impossible de déplacer l’élément.', data: null });
    }
});

async function deleteStorageFiles(fileIds) {
    for (let offset = 0; offset < fileIds.length; offset += 1000) {
        const objects = fileIds
            .slice(offset, offset + 1000)
            .map((id) => ({ Key: String(id) }));
        const result = await s3.send(new DeleteObjectsCommand({
            Bucket: process.env.S3_BUCKET,
            Delete: { Objects: objects, Quiet: true },
        }));

        if (result.Errors?.length) {
            throw new Error(`Impossible de supprimer ${result.Errors.length} fichier(s) du stockage.`);
        }
    }
}

router.delete('/items/delete', async (req, res) => {
    const id = Number(req.body?.id);
    const { type } = req.body || {};

    if (!Number.isInteger(id) || id <= 0 || !['file', 'folder'].includes(type)) {
        return res.status(400).json({ message: 'Élément invalide.', data: null });
    }

    try {
        const deleted = await deleteItem(id, type, deleteStorageFiles);
        if (!deleted) {
            return res.status(404).json({ message: 'Élément introuvable.', data: null });
        }

        return res.status(200).json({
            message: type === 'folder'
                ? 'Le dossier et son contenu ont été supprimés avec succès.'
                : 'Le fichier a été supprimé avec succès.',
            data: deleted,
        });
    } catch (error) {
        console.error('Failed to delete item:', error);
        return res.status(500).json({ message: 'Impossible de supprimer l’élément.', data: null });
    }
});

module.exports = router;
