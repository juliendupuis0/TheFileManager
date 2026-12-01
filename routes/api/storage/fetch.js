const express = require('express');
const router = express.Router();

const { getItemsInDirectory, getDirectoryParentId } = require('@/modele/modeleFile.js');

router.get('/storage/fetch', async (req, res) => {
    try {
        const directoryID = req.query?.id ?? null;

        const { files, directories } = await getItemsInDirectory(directoryID);
        const parentId = directoryID === null
            ? null
            : await getDirectoryParentId(directoryID);

        return res.status(200).json({
            message: 'Fichiers et dossiers récupérés avec succès.',
            data: { files, directories, parentId },
        });
    } catch (error) {
        console.error('Failed to fetch files:', error);
        return res.status(500).json({ message: 'Impossible de récupérer les fichiers.', data: null });
    }
});

module.exports = router;