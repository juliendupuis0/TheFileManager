const express = require('express');
const router = express.Router();
const { allFiles } = require("@/modele/modeleFile.js");

router.get("/files", async (req, res) => {
    const files = await allFiles();
    res.render("files", { files });
});

router.get("/", async (req, res) => {

    res.render("index", {
    });
});

router.get("/folder/:id", async (req, res) => {
    const id = req.params.id;

    res.render("index", {
        id
    });
});

module.exports = router;