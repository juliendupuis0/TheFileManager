const express = require('express');
const router = express.Router();
const { allFilesWithParent } = require("@/modele/modeleFile.js");
const { directoryById, allDirectoriesWithParent } = require("@/modele/modeleDirectory.js");
const { formatDate } = require("@/helpers/formatDate.js");

router.get("/files", async (req, res) => {
    const files = (await allFilesWithParent()).map((item) => ({
        ...item,
        displayName: item.extension ? `${item.name}.${item.extension}` : item.name,
        date: formatDate(item.date),
    }));
    res.render("files", { files });
});

router.get("/folders", async (req, res) => {
    const folders = (await allDirectoriesWithParent()).map((item) => ({
        ...item,
        date: formatDate(item.date),
    }));
    res.render("folders", { folders });
});

router.get("/", async (req, res) => {

    res.render("index", {
    });
});

router.get("/folder/:id", async (req, res) => {
    const id = Number(req.params.id) || 0;
    const [folder] = await directoryById(id);
    if (!folder) return res.status(404).render("404");
    res.render("index", { id: folder.id, name: folder.name });
});

module.exports = router;
