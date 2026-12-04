const express = require("express");
const router = express.Router();

const { RECENTS_ID, FAVORIS_ID } = require("../config/collections.js");
const {
    allCollections,
    collectionById,
    collectionByName,
    collectionItemCounts,
    filesOfCollection,
    directoriesOfCollection,
    recentItems,
    setNewCollection,
    updateCollectionName,
    deleteCollection,
    supprCollectionToFile,
    supprCollectionToDirectory,
} = require("../models/collection.js");
const { formatDate } = require("../helpers/formatDate.js");
const { toCard } = require("../helpers/itemCard.js");
const { parseId, readText } = require("../helpers/formFields.js");

const MAX_NAME_LENGTH = 50;

// "Récents" and "Favoris" can be neither renamed nor deleted
function isProtected(id) {
    return id === RECENTS_ID || id === FAVORIS_ID;
}

// Error message for an invalid name, or null. `currentId` = collection being renamed.
async function getInvalidCollectionNameMessage(name, currentId = null) {
    if (!name) return "Le nom de la collection ne peut pas être vide.";
    if (name.length > MAX_NAME_LENGTH) return `Le nom doit contenir ${MAX_NAME_LENGTH} caractères ou moins.`;
    // UNIQUE in the database: checked here to show a clear message
    const [existing] = await collectionByName(name);
    if (existing && existing.id !== currentId) return `Une collection « ${name} » existe déjà.`;
    return null;
}

// "Récents" and "Favoris" first, then the others (already sorted by name)
function sortCollections(a, b) {
    const rank = (collection) => (collection.id === RECENTS_ID ? 0 : collection.id === FAVORIS_ID ? 1 : 2);
    return rank(a) - rank(b);
}

// Show the collection list (and the creation form error, if any)
async function renderCollectionList(res, extra = {}, status = 200) {
    const counts = await collectionItemCounts();
    const recents = await recentItems();
    counts[RECENTS_ID] = recents.files.length + recents.directories.length;

    const collections = (await allCollections())
        .sort(sortCollections)
        .map((collection) => ({
            ...collection,
            count: counts[collection.id] ?? 0,
            isRecents: collection.id === RECENTS_ID,
            isFavoris: collection.id === FAVORIS_ID,
        }));

    res.status(status).render("collections/index", { collections, ...extra });
}

// Show the page of a collection. Returns false if it does not exist.
async function renderCollectionPage(res, id, extra = {}, status = 200) {
    const [collection] = await collectionById(id);
    if (!collection) return false;

    const isRecents = id === RECENTS_ID;
    let folders;
    let files;

    if (isRecents) {
        // "Récents" is computed: no "Retirer" button
        const recents = await recentItems();
        const activity = (item) => `Dernière activité : ${formatDate(item.lastDate)}`;
        folders = recents.directories.map((item) => toCard(item, "folder", activity(item)));
        files = recents.files.map((item) => toCard(item, "file", activity(item)));
    } else {
        // Each card gets a "Retirer" button
        const created = (item) => (item.date ? `Créé le ${formatDate(item.date)}` : null);
        const removable = (card) => ({ ...card, removeUrl: `/collections/${id}/remove` });
        folders = (await directoriesOfCollection(id)).map((item) => removable(toCard(item, "folder", created(item))));
        files = (await filesOfCollection(id)).map((item) => removable(toCard(item, "file", created(item))));
    }

    res.status(status).render("collections/details", {
        collection,
        isRecents,
        isFavoris: id === FAVORIS_ID,
        isProtected: isProtected(id),
        folders,
        files,
        isEmpty: folders.length === 0 && files.length === 0,
        name: collection.name, // Rename field
        ...extra,
    });
    return true;
}

// List of all collections, with their number of items
router.get("/collections", async (req, res, next) => {
    try {
        await renderCollectionList(res);
    } catch (error) {
        next(error); // Error page (500)
    }
});

// Create a collection
router.post("/collections", async (req, res, next) => {
    try {
        const name = readText(req.body.name);
        const nameError = await getInvalidCollectionNameMessage(name);
        if (nameError) {
            return await renderCollectionList(res, { createError: nameError, createName: name }, 400);
        }

        await setNewCollection(name);
        res.redirect("/collections");
    } catch (error) {
        next(error);
    }
});

// Page of a collection
router.get("/collections/:id", async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        if (!id || !(await renderCollectionPage(res, id))) {
            return res.status(404).render("404");
        }
    } catch (error) {
        next(error);
    }
});

// Rename a collection
router.post("/collections/:id", async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [collection] = id ? await collectionById(id) : [];
        if (!collection) return res.status(404).render("404");
        if (isProtected(id)) return res.status(403).render("error");

        const name = readText(req.body.name);
        const nameError = await getInvalidCollectionNameMessage(name, id);
        if (nameError) {
            return await renderCollectionPage(res, id, { renameError: nameError, name }, 400);
        }

        await updateCollectionName(id, name);
        res.redirect(`/collections/${id}`);
    } catch (error) {
        next(error);
    }
});

// Delete a collection (its files and folders are kept)
router.post("/collections/:id/delete", async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [collection] = id ? await collectionById(id) : [];
        if (!collection) return res.status(404).render("404");
        if (isProtected(id)) return res.status(403).render("error");

        await deleteCollection(id);
        res.redirect("/collections");
    } catch (error) {
        next(error);
    }
});

// Remove a file or a folder from a collection
router.post("/collections/:id/remove", async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [collection] = id ? await collectionById(id) : [];
        if (!collection) return res.status(404).render("404");
        // "Récents" is computed: nothing to remove
        if (id === RECENTS_ID) return res.status(403).render("error");

        const itemId = parseId(req.body.itemId);
        if (!itemId) return res.status(404).render("404");

        if (req.body.type === "file") {
            await supprCollectionToFile(itemId, id);
        } else if (req.body.type === "folder") {
            await supprCollectionToDirectory(itemId, id);
        } else {
            return res.status(404).render("404");
        }

        res.redirect(`/collections/${id}`);
    } catch (error) {
        next(error);
    }
});

module.exports = router;
