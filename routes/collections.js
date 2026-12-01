const express = require('express');
const router = express.Router();

const {
    allCollections,
    collectionByName,
    getCollectionItems,
    getItemCollectionAssignments,
    createCollection,
} = require('@/models/collection.js');
const { allVersions } = require('@/models/version.js');
const { createItemList } = require('@/utils/itemListing.js');

router.get('/collections', async (req, res, next) => {
    try {
        const collections = (await allCollections()).map((collection) => ({
            ...collection,
            url: `/collections/${encodeURIComponent(collection.name)}`,
        }));
        return res.render('pages/collections/index', {
            collections,
            notice: typeof req.query.notice === 'string' ? req.query.notice : null,
            errorMessage: typeof req.query.error === 'string' ? req.query.error : null,
        });
    } catch (error) {
        return next(error);
    }
});

router.post('/collections', async (req, res, next) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
        return res.redirect(303, `/collections?error=${encodeURIComponent('Le nom de la collection est obligatoire.')}`);
    }

    try {
        const [existingCollection] = await collectionByName(name);
        if (existingCollection) {
            return res.redirect(303, `/collections?error=${encodeURIComponent('Une collection porte déjà ce nom.')}`);
        }

        await createCollection(name);
        return res.redirect(303, `/collections?notice=${encodeURIComponent('Collection créée.')}`);
    } catch (error) {
        return next(error);
    }
});

router.get('/collections/:collection', async (req, res, next) => {
    try {
        const [selectedCollection] = await collectionByName(req.params.collection);
        if (!selectedCollection) return res.status(404).render('404');

        const [{ files, directories }, versions, collections] = await Promise.all([
            getCollectionItems(selectedCollection.id),
            allVersions(),
            allCollections(),
        ]);
        const assignments = await getItemCollectionAssignments(
            files.map((item) => item.id),
            directories.map((item) => item.id),
        );
        const listing = createItemList(files, directories, versions, req.query, collections, assignments);

        return res.render('pages/collections/detail', {
            pageTitle: selectedCollection.name,
            listingUrl: `/collections/${encodeURIComponent(selectedCollection.name)}`,
            showListingFilters: true,
            showItemTypeFilter: true,
            showCollectionFilter: true,
            ...listing,
        });
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
