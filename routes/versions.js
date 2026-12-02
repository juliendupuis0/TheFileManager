const express = require('express');
const router = express.Router();

const { versionById } = require('@/modele/modeleFile.js');
const { versionLabel } = require('@/helpers/versionLabels.js');
const { parseId } = require('@/helpers/formFields.js');
const { displayName } = require('@/helpers/itemCard.js');

// Details page of one version: its type, its date, and the file or folder it belongs to
router.get('/versions/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        // Drizzle always returns an array: we take the first element
        const [version] = id ? await versionById(id) : [];
        if (!version) return res.status(404).render('404');

        // A version belongs to a file OR a folder: we build a link to the right page
        const item = version.fileId
            ? {
                isFolder: false,
                url: `/files/${version.fileId}`,
                name: displayName({ name: version.fileName, extension: version.fileExtension }),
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
