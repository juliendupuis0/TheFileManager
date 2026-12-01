const express = require('express');
const { GetObjectCommand } = require('@aws-sdk/client-s3');
const { eq } = require('drizzle-orm');
const router = express.Router();

const { s3 } = require('@/config/s3');
const db = require('@/database/db.js');
const { file } = require('@/database/schema.js');

function isMissingStorageObject(error) {
    return ['NoSuchKey', 'NotFound'].includes(error.name)
        || error.$metadata?.httpStatusCode === 404
        || error.statusCode === 404
        || error.$response?.statusCode === 404;
}

router.get('/storage/download', async (req, res) => {
    const id = Number(req.query?.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).render('error', { message: 'Identifiant de fichier invalide.' });
    }

    try {
        const [fileRecord] = await db
            .select({ name: file.name, extension: file.extension })
            .from(file)
            .where(eq(file.id, id))
            .limit(1);
        if (!fileRecord) {
            return res.status(404).render('error', { message: 'Fichier introuvable.' });
        }

        const object = await s3.send(new GetObjectCommand({
            Bucket: process.env.S3_BUCKET,
            Key: String(id),
        }));
        if (!object.Body || typeof object.Body.pipe !== 'function') {
            throw new Error('The stored file has no readable body.');
        }

        const filename = fileRecord.extension
            ? `${fileRecord.name}.${fileRecord.extension}`
            : fileRecord.name;
        res.attachment(filename);
        res.setHeader('Content-Type', object.ContentType || 'application/octet-stream');
        if (object.ContentLength !== undefined) {
            res.setHeader('Content-Length', object.ContentLength);
        }

        object.Body.on('error', (error) => {
            console.error('Failed to stream downloaded file:', error);
            if (res.headersSent) {
                res.destroy(error);
            } else {
                res.removeHeader('Content-Disposition');
                res.status(500).render('error', { message: 'Impossible de télécharger le fichier.' });
            }
        });
        object.Body.pipe(res);
    } catch (error) {
        if (isMissingStorageObject(error)) {
            return res.status(404).render('error', { message: 'Ce fichier est référencé dans la base de données, mais il est absent du stockage.' });
        }

        console.error('Failed to download file:', error);
        return res.status(500).render('error', { message: 'Impossible de télécharger le fichier.' });
    }
});

module.exports = router;
