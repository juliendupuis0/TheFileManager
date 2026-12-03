const express = require("express");
const router = express.Router();
const { pinnedItems, getItemsInDirectory } = require("../models/file.js");
const { recentItems, filesOfCollection, directoriesOfCollection } = require("../models/collection.js");
const { FAVORIS_ID, RECENTS_ID, MAX_PINNED } = require("../config/collections.js");
const { formatDate } = require("../helpers/formatDate.js");
const { toCard } = require("../helpers/itemCard.js");

// Items per section (the rest via "Voir tout")
const HOME_SECTION_LIMIT = 6;

// Pinned items, recent items and favorites
async function getHighlights() {
    const pinned = await pinnedItems();
    const pinnedCards = [
        ...pinned.directories.map((item) => toCard({ ...item, pinned: false }, "folder")),
        ...pinned.files.map((item) => toCard({ ...item, pinned: false }, "file")),
    ];

    // Most recent first
    const recents = await recentItems();
    const recentCards = [
        ...recents.directories.map((item) => ({ item, type: "folder" })),
        ...recents.files.map((item) => ({ item, type: "file" })),
    ]
        .sort((a, b) => b.item.lastDate - a.item.lastDate)
        .map(({ item, type }) => toCard(item, type, formatDate(item.lastDate)));

    const favoriteCards = [
        ...(await directoriesOfCollection(FAVORIS_ID)).map((item) => toCard(item, "folder")),
        ...(await filesOfCollection(FAVORIS_ID)).map((item) => toCard(item, "file")),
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

// Home page: highlights, then the content of the root
router.get("/", async (req, res, next) => {
    try {
        const root = await getItemsInDirectory(null);
        res.render("index", {
            highlights: await getHighlights(),
            rootFolders: root.directories.map((item) => toCard(item, "folder")),
            rootFiles: root.files.map((item) => toCard(item, "file")),
        });
    } catch (error) {
        next(error); // Error page (500)
    }
});

module.exports = router;
