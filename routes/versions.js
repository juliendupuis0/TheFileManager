const express = require('express');
const router = express.Router();

const { versionById } = require('@/modele/modeleFile.js');
const { versionLabel } = require('@/helpers/versionLabels.js');

// Turn the :id URL parameter into a positive integer, or null if invalid
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Details page of one version: its type, its date, and the file or folder it belongs to
router.get('/versions/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        // Drizzle always returns an array: we take the first element
        const [version] = id ? await versionById(id) : [];
        // A version always belongs to a file or a folder (deleting them deletes their versions)
        if (!version || (!version.fileId && !version.directoryId)) return res.status(404).render('404');

        // A version belongs to a file OR a folder: we build a link to the right page
        const item = version.fileId
            ? {
                isFolder: false,
                url: `/files/${version.fileId}`,
                name: version.fileExtension ? `${version.fileName}.${version.fileExtension}` : version.fileName,
            }
            : {
                isFolder: true,
                url: `/folders/${version.directoryId}`,
                name: version.directoryName,
            };

        res.render('versions/details', {
            version: { ...version, label: versionLabel(version.type) },
            item,
        });
    } catch (error) {
        next(error); // Sent to the error middleware (500)
    }
});

module.exports = router;
