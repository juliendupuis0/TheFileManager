const express = require('express');
const router = express.Router();
const { allFilesWithParent, pinnedItems } = require("@/modele/modeleFile.js");
const { directoryById, allDirectoriesWithParent } = require("@/modele/modeleDirectory.js");
const { recentItems, filesOfCollection, directoriesOfCollection } = require("@/modele/modeleCollection.js");
const { FAVORIS_ID, RECENTS_ID, MAX_PINNED } = require("@/config/collections.js");
const { formatDate } = require("@/helpers/formatDate.js");
const { toCard } = require("@/helpers/itemCard.js");

// Nombre d'éléments montrés par section sur l'accueil (le reste via « Voir tout »).
const HOME_SECTION_LIMIT = 6;

// Données de mise en avant de l'accueil : épinglés, récents et favoris.
async function getHighlights() {
    const pinned = await pinnedItems();
    const pinnedCards = [
        ...pinned.directories.map((item) => toCard({ ...item, pinned: false }, 'folder')),
        ...pinned.files.map((item) => toCard({ ...item, pinned: false }, 'file')),
    ];

    // Récents : dossiers et fichiers mélangés, du plus récent au plus ancien.
    const recents = await recentItems();
    const recentCards = [
        ...recents.directories.map((item) => ({ item, type: 'folder' })),
        ...recents.files.map((item) => ({ item, type: 'file' })),
    ]
        .sort((a, b) => b.item.lastDate - a.item.lastDate)
        .map(({ item, type }) => toCard(item, type, formatDate(item.lastDate)));

    const favoriteCards = [
        ...(await directoriesOfCollection(FAVORIS_ID)).map((item) => toCard(item, 'folder')),
        ...(await filesOfCollection(FAVORIS_ID)).map((item) => toCard(item, 'file')),
    ];

    return {
        pinned: pinnedCards,
        maxPinned: MAX_PINNED,
        recents: recentCards.slice(0, HOME_SECTION_LIMIT),
        recentsTotal: recentCards.length,
        recentsUrl: `/collections/${RECENTS_ID}`,
        favorites: favoriteCards.slice(0, HOME_SECTION_LIMIT),
        favoritesTotal: favoriteCards.length,
        favoritesUrl: `/collections/${FAVORIS_ID}`,
    };
}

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
    res.render("index", { highlights: await getHighlights() });
});

router.get("/folder/:id", async (req, res) => {
    const id = Number(req.params.id) || 0;
    const [folder] = await directoryById(id);
    if (!folder) return res.status(404).render("404");
    res.render("index", { id: folder.id, name: folder.name });
});

module.exports = router;
