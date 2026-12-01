const express = require('express');
const router = express.Router();

const { RECENTS_ID, FAVORIS_ID } = require('@/config/collections.js');
const {
    allCollections,
    collectionById,
    collectionItemCounts,
    filesOfCollection,
    directoriesOfCollection,
    recentItems,
} = require('@/modele/modeleCollection.js');
const { formatDate } = require('@/helpers/formatDate.js');

// "Récents" et "Favoris" en premier, puis les autres par ordre alphabétique.
function sortCollections(a, b) {
    const rank = (collection) => (collection.id === RECENTS_ID ? 0 : collection.id === FAVORIS_ID ? 1 : 2);
    return rank(a) - rank(b) || a.name.localeCompare(b.name, 'fr');
}

// Met un fichier ou un dossier au format attendu par le partial item_card.
function toCard(item, type, meta, removable) {
    return {
        id: item.id,
        type,
        isFolder: type === 'folder',
        displayName: type === 'file' && item.extension ? `${item.name}.${item.extension}` : item.name,
        href: `/details/${type}/${item.id}`,
        pinned: item.pinned,
        meta,
        removable,
    };
}

router.get('/collections', async (req, res) => {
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
            isProtected: collection.id === RECENTS_ID || collection.id === FAVORIS_ID,
        }));

    res.render('collections', { collections });
});

router.get('/collections/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).render('404');

    const [collection] = await collectionById(id);
    if (!collection) return res.status(404).render('404');

    const isRecents = id === RECENTS_ID;
    let folders;
    let files;

    if (isRecents) {
        // "Récents" est calculée à partir des versions : rien à retirer à la main.
        const recents = await recentItems();
        const activity = (item) => `Dernière activité : ${formatDate(item.lastDate)}`;
        folders = recents.directories.map((item) => toCard(item, 'folder', activity(item), false));
        files = recents.files.map((item) => toCard(item, 'file', activity(item), false));
    } else {
        const created = (item) => (item.date ? `Créé le ${formatDate(item.date)}` : null);
        folders = (await directoriesOfCollection(id)).map((item) => toCard(item, 'folder', created(item), true));
        files = (await filesOfCollection(id)).map((item) => toCard(item, 'file', created(item), true));
    }

    res.render('collection', {
        collection,
        isRecents,
        isFavoris: id === FAVORIS_ID,
        folders,
        files,
        isEmpty: folders.length === 0 && files.length === 0,
    });
});

module.exports = router;
