const express = require("express");
const router = express.Router();

const { FAVORIS_ID } = require("../config/collections.js");
const { setPinned, fileById } = require("../models/file.js");
const { directoryById } = require("../models/directory.js");
const {
    setCollectionToFile,
    setCollectionToDirectory,
    supprCollectionToFile,
    supprCollectionToDirectory,
} = require("../models/collection.js");
const { parseId } = require("../helpers/formFields.js");

// The same 2 routes, for files and for folders
const RESOURCES = [
    { urlPrefix: "files", type: "file", findById: fileById, addTo: setCollectionToFile, removeFrom: supprCollectionToFile },
    { urlPrefix: "folders", type: "folder", findById: directoryById, addTo: setCollectionToDirectory, removeFrom: supprCollectionToDirectory },
];

for (const resource of RESOURCES) {
    // Pin or unpin
    router.post(`/${resource.urlPrefix}/:id/pin`, async (req, res, next) => {
        try {
            const id = parseId(req.params.id);
            const [item] = id ? await resource.findById(id) : [];
            if (!item) return res.status(404).render("404");

            // Above the limit, nothing happens (the button is already disabled)
            await setPinned(id, resource.type, req.body.pinned === "true");

            res.redirect(`/${resource.urlPrefix}/${id}`);
        } catch (error) {
            next(error); // Error page (500)
        }
    });

    // Add to or remove from "Favoris"
    router.post(`/${resource.urlPrefix}/:id/favorite`, async (req, res, next) => {
        try {
            const id = parseId(req.params.id);
            const [item] = id ? await resource.findById(id) : [];
            if (!item) return res.status(404).render("404");

            if (req.body.favorite === "true") {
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
