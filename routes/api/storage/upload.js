const express = require('express');
const path = require('path');
const { PutObjectCommand } = require('@aws-sdk/client-s3');
const router = express.Router();

const { s3 } = require('@/config/s3');
const db = require('@/database/db.js');
const { versions } = require('@/database/schema.js');
const { directoryById } = require('@/models/directory.js');
const { createFile } = require('@/models/file.js');

router.post('/files', async (req, res) => {
    let driveUrl = '/drive';
    try {
        const requestedDirectoryId = req.body?.directoryId;
        let directoryId = null;
        if (requestedDirectoryId !== undefined && requestedDirectoryId !== '') {
            directoryId = Number(requestedDirectoryId);
            if (!Number.isInteger(directoryId) || directoryId <= 0) {
                return res.redirect(303, `/drive?error=${encodeURIComponent('Identifiant de dossier invalide.')}`);
            }
        }

        if (directoryId !== null) {
            const [existingDirectory] = await directoryById(directoryId);
            if (!existingDirectory) {
                return res.redirect(303, `/drive?error=${encodeURIComponent('Dossier introuvable.')}`);
            }
            driveUrl = `/drive/${directoryId}`;
        }

        const uploadedFiles = req.files?.files;
        const uploadedFile = Array.isArray(uploadedFiles) ? uploadedFiles[0] : uploadedFiles;
        if (!uploadedFile) {
            return res.redirect(303, `${driveUrl}?error=${encodeURIComponent('Aucun fichier n’a été fourni.')}`);
        }

        const parsedName = path.parse(uploadedFile.name);
        await db.transaction(async (tx) => {
            const [record] = await createFile(parsedName.name, parsedName.ext.replace(/^\./, ''), directoryId, tx);
            await tx.insert(versions).values({
                type: 'creation',
                fileId: record.id,
            });
            await s3.send(new PutObjectCommand({
                Bucket: process.env.S3_BUCKET,
                Key: String(record.id),
                Body: uploadedFile.data,
                ContentType: uploadedFile.mimetype,
            }));
        });

        return res.redirect(303, `${driveUrl}?notice=${encodeURIComponent('Fichier importé avec succès.')}`);
    } catch (error) {
        console.error('File upload failed:', error);
        return res.redirect(303, `${driveUrl}?error=${encodeURIComponent('Échec de l’import du fichier.')}`);
    }
});

module.exports = router;
