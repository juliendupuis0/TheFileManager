const express = require('express');
const router = express.Router();
const { allFiles } = require("@/modele/modeleFile.js");
const { directoryById } = require("@/modele/modeleDirectory.js");
const { eq } = require("drizzle-orm");
const db = require("@/database/db.js");
const { directory } = require("@/database/schema.js");

router.get("/files", async (req, res) => {
    const files = await allFiles();
    res.render("files", { files });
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