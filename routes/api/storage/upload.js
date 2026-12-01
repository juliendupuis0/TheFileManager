const express = require('express');
const path = require('path');
const { PutObjectCommand } = require('@aws-sdk/client-s3');
const router = express.Router();

const { s3 } = require('@/config/s3');
const db = require('@/database/db.js');
const { versions } = require('@/database/schema.js');
const { directoryById } = require('@/modele/modeleDirectory.js');
const { newFile } = require('@/modele/modeleFile.js');
const { redirectWithMessage } = require('@/utils/formRedirect.js');

router.post('/storage/upload', async (req, res) => {
    const uploadedFiles = req.files?.files;
    const uploadedFile = Array.isArray(uploadedFiles) ? uploadedFiles[0] : uploadedFiles;
    if (!uploadedFile) {
        return redirectWithMessage(res, req.body?.returnTo, 'error', 'Aucun fichier n’a été fourni.');
    }

    const requestedDirectoryId = req.body?.directoryId;
    let directoryId = null;
    if (requestedDirectoryId !== undefined && requestedDirectoryId !== '') {
        directoryId = Number(requestedDirectoryId);
        if (!Number.isInteger(directoryId) || directoryId <= 0) {
            return redirectWithMessage(res, req.body?.returnTo, 'error', 'Identifiant de dossier invalide.');
        }
    }

    try {
        if (directoryId !== null) {
            const [existingDirectory] = await directoryById(directoryId);
            if (!existingDirectory) {
                return redirectWithMessage(res, req.body?.returnTo, 'error', 'Dossier introuvable.');
            }
        }

        const parsedName = path.parse(uploadedFile.name);
        await db.transaction(async (tx) => {
            const [record] = await newFile(parsedName.name, parsedName.ext.replace(/^\./, ''), directoryId, tx);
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

        return redirectWithMessage(res, req.body?.returnTo, 'notice', 'Fichier importé avec succès.');
    } catch (error) {
        console.error('File upload failed:', error);
        return redirectWithMessage(res, req.body?.returnTo, 'error', 'Échec de l’import du fichier.');
    }
});

module.exports = router;
