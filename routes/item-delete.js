const express = require('express');
const { DeleteObjectCommand } = require('@aws-sdk/client-s3');
const router = express.Router();

const { s3 } = require('@/config/s3');
const { directoryById } = require('@/models/directory.js');
const { deleteItem, fileById } = require('@/models/file.js');

async function deleteStoredFiles(fileIds) {
    for (const id of fileIds) {
        await s3.send(new DeleteObjectCommand({
            Bucket: process.env.S3_BUCKET,
            Key: String(id),
        }));
    }
}

async function removeItem(req, res, next, type) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).render('404');

    try {
        const [item] = type === 'file'
            ? await fileById(id)
            : await directoryById(id);
        if (!item) return res.status(404).render('404');

        const driveUrl = item.parentId === null ? '/drive' : `/drive/${item.parentId}`;
        const result = await deleteItem(id, type, deleteStoredFiles);
        if (!result) return res.status(404).render('404');

        const message = type === 'folder'
            ? 'Le dossier et tout son contenu ont été supprimés définitivement.'
            : 'Le fichier a été supprimé définitivement.';
        return res.redirect(303, `${driveUrl}?notice=${encodeURIComponent(message)}`);
    } catch (error) {
        return next(error);
    }
}

router.post('/file/:id/delete', (req, res, next) => removeItem(req, res, next, 'file'));
router.post('/folder/:id/delete', (req, res, next) => removeItem(req, res, next, 'folder'));

module.exports = router;
