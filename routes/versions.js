const express = require("express");
const router = express.Router();

const { versionById } = require("../models/file.js");
const { versionLabel } = require("../helpers/versionLabels.js");
const { parseId } = require("../helpers/formFields.js");
const { displayName } = require("../helpers/itemCard.js");

// Details page of a version
router.get("/versions/:id", async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [version] = id ? await versionById(id) : [];
        if (!version) return res.status(404).render("404");

        // Link to its file or its folder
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

        res.render("versions/details", {
            version: { ...version, label: versionLabel(version.type) },
            item,
        });
    } catch (error) {
        next(error); // Error page (500)
    }
});

module.exports = router;
