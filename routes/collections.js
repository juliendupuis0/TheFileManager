const express = require('express');
const router = express.Router();

const { RECENTS_ID, FAVORIS_ID } = require('@/config/collections.js');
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
} = require('@/modele/modeleCollection.js');
const { formatDate } = require('@/helpers/formatDate.js');
const { toCard } = require('@/helpers/itemCard.js');

const MAX_NAME_LENGTH = 50;

// Turn a URL parameter or a form field into a positive integer, or null if invalid
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// A form field always arrives as a string: we remove the spaces around it
function readText(value) {
    return typeof value === 'string' ? value.trim() : '';
}

// "Récents" (computed) and "Favoris" (used by the star button) can be neither renamed nor deleted
function isProtected(id) {
    return id === RECENTS_ID || id === FAVORIS_ID;
}

// Check a collection name. Returns an error message, or null if the name is valid.
// `currentId` is the collection being renamed (it may keep its own name).
async function getInvalidNameMessage(name, currentId = null) {
    if (!name) return 'Le nom de la collection ne peut pas être vide.';
    if (name.length > MAX_NAME_LENGTH) return `Le nom doit contenir ${MAX_NAME_LENGTH} caractères ou moins.`;
    // The name is UNIQUE in the database: we check it first to show a clear message
    const [existing] = await collectionByName(name);
    if (existing && existing.id !== currentId) return `Une collection « ${name} » existe déjà.`;
    return null;
}

// "Récents" and "Favoris" first, then the others (already sorted by name in SQL)
function sortCollections(a, b) {
    const rank = (collection) => (collection.id === RECENTS_ID ? 0 : collection.id === FAVORIS_ID ? 1 : 2);
    return rank(a) - rank(b);
}

// Render the list of collections (also used to show an error of the creation form)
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

    res.status(status).render('collections/index', { collections, ...extra });
}

// Render the page of one collection. Returns false if the collection does not exist.
async function renderCollectionPage(res, id, extra = {}, status = 200) {
    // Drizzle always returns an array: we take the first element
    const [collection] = await collectionById(id);
    if (!collection) return false;

    const isRecents = id === RECENTS_ID;
    let folders;
    let files;

    if (isRecents) {
        // "Récents" is computed from the versions: nothing can be removed by hand
        const recents = await recentItems();
        const activity = (item) => `Dernière activité : ${formatDate(item.lastDate)}`;
        folders = recents.directories.map((item) => toCard(item, 'folder', activity(item)));
        files = recents.files.map((item) => toCard(item, 'file', activity(item)));
    } else {
        // Each card gets a "Retirer" form that posts to /collections/:id/remove
        const created = (item) => (item.date ? `Créé le ${formatDate(item.date)}` : null);
        const removable = (card) => ({ ...card, removeUrl: `/collections/${id}/remove` });
        folders = (await directoriesOfCollection(id)).map((item) => removable(toCard(item, 'folder', created(item))));
        files = (await filesOfCollection(id)).map((item) => removable(toCard(item, 'file', created(item))));
    }

    res.status(status).render('collections/details', {
        collection,
        isRecents,
        isFavoris: id === FAVORIS_ID,
        isProtected: isProtected(id),
        folders,
        files,
        isEmpty: folders.length === 0 && files.length === 0,
        name: collection.name, // Value of the rename field
        ...extra,
    });
    return true;
}

// List of all the collections, with the number of items in each one
router.get('/collections', async (req, res, next) => {
    try {
        await renderCollectionList(res);
    } catch (error) {
        next(error); // Sent to the error middleware (500)
    }
});

// Create a collection
router.post('/collections', async (req, res, next) => {
    try {
        const name = readText(req.body.name);
        const nameError = await getInvalidNameMessage(name);
        if (nameError) {
            return await renderCollectionList(res, { createError: nameError, createName: name }, 400);
        }

        await setNewCollection(name);
        // Redirect after POST: refreshing the page does not create it twice
        res.redirect('/collections');
    } catch (error) {
        next(error);
    }
});

// Page of one collection: its folders and files
router.get('/collections/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        if (!id || !(await renderCollectionPage(res, id))) {
            return res.status(404).render('404');
        }
    } catch (error) {
        next(error);
    }
});

// Rename a collection
router.post('/collections/:id', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [collection] = id ? await collectionById(id) : [];
        if (!collection) return res.status(404).render('404');
        // The model throws an error for protected collections: we refuse earlier with a 403
        if (isProtected(id)) return res.status(403).render('error');

        const name = readText(req.body.name);
        const nameError = await getInvalidNameMessage(name, id);
        if (nameError) {
            return await renderCollectionPage(res, id, { renameError: nameError, name }, 400);
        }

        await updateCollectionName(id, name);
        res.redirect(`/collections/${id}`);
    } catch (error) {
        next(error);
    }
});

// Delete a collection (its files and folders are NOT deleted, only the link to them)
router.post('/collections/:id/delete', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [collection] = id ? await collectionById(id) : [];
        if (!collection) return res.status(404).render('404');
        if (isProtected(id)) return res.status(403).render('error');

        await deleteCollection(id);
        res.redirect('/collections');
    } catch (error) {
        next(error);
    }
});

// Remove one file or folder from a collection (button "Retirer" of a card)
router.post('/collections/:id/remove', async (req, res, next) => {
    try {
        const id = parseId(req.params.id);
        const [collection] = id ? await collectionById(id) : [];
        if (!collection) return res.status(404).render('404');
        // "Récents" is computed: removing an item from it makes no sense
        if (id === RECENTS_ID) return res.status(403).render('error');

        const itemId = parseId(req.body.itemId);
        if (!itemId) return res.status(404).render('404');

        if (req.body.type === 'file') {
            await supprCollectionToFile(itemId, id);
        } else if (req.body.type === 'folder') {
            await supprCollectionToDirectory(itemId, id);
        } else {
            return res.status(404).render('404');
        }

        res.redirect(`/collections/${id}`);
    } catch (error) {
        next(error);
    }
});

module.exports = router;
