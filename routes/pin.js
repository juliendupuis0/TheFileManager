const express = require('express');
const router = express.Router();

const { FAVORIS_ID } = require('@/config/collections.js');
const { setPinned, fileById } = require('@/modele/modeleFile.js');
const { directoryById } = require('@/modele/modeleDirectory.js');
const {
    setCollectionToFile,
    setCollectionToDirectory,
    supprCollectionToFile,
    supprCollectionToDirectory,
} = require('@/modele/modeleCollection.js');

// Turn the :id URL parameter into a positive integer, or null if invalid
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// The same 2 actions exist for files and folders: we declare them once for each.
//   urlPrefix : start of the URL ("/files/12", "/folders/3")
//   type      : type expected by the models ('file' or 'folder')
const RESOURCES = [
    { urlPrefix: 'files', type: 'file', findById: fileById, addTo: setCollectionToFile, removeFrom: supprCollectionToFile },
    { urlPrefix: 'folders', type: 'folder', findById: directoryById, addTo: setCollectionToDirectory, removeFrom: supprCollectionToDirectory },
];

for (const resource of RESOURCES) {
    // Pin or unpin (form field pinned = "true" or "false")
    router.post(`/${resource.urlPrefix}/:id/pin`, async (req, res, next) => {
        try {
            const id = parseId(req.params.id);
            const [item] = id ? await resource.findById(id) : [];
            if (!item) return res.status(404).render('404');

            // setPinned refuses a 6th pinned item: it returns { reason: 'pin-limit' }.
            // The button is already disabled in that case, so we just go back to the page.
            await setPinned(id, resource.type, req.body.pinned === 'true');

            res.redirect(`/${resource.urlPrefix}/${id}`);
        } catch (error) {
            next(error); // Sent to the error middleware (500)
        }
    });

    // Add to or remove from the "Favoris" collection (form field favorite = "true" or "false")
    router.post(`/${resource.urlPrefix}/:id/favorite`, async (req, res, next) => {
        try {
            const id = parseId(req.params.id);
            const [item] = id ? await resource.findById(id) : [];
            if (!item) return res.status(404).render('404');

            if (req.body.favorite === 'true') {
                await resource.addTo(id, FAVORIS_ID);
            } else {
                await resource.removeFrom(id, FAVORIS_ID);
            }

            res.redirect(`/${resource.urlPrefix}/${id}`);
        } catch (error) {
            next(error);
        }
    });
}

module.exports = router;
