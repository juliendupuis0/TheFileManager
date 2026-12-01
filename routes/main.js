const express = require('express');
const router = express.Router();

const { allFiles } = require('@/models/file.js');
const { allVersions } = require('@/models/version.js');
const { allCollections, getItemCollectionAssignments } = require('@/models/collection.js');
const { createItemList } = require('@/utils/itemListing.js');

function normalizeCollectionName(name) {
    return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr');
}

router.get('/', async (req, res, next) => {
    try {
        const [files, versions, collections] = await Promise.all([
            allFiles(),
            allVersions(),
            allCollections(),
        ]);
        const assignments = await getItemCollectionAssignments(files.map((item) => item.id), []);
        const selectedIdSet = new Set(
            collections
                .filter((collection) => ['recents', 'favoris'].includes(normalizeCollectionName(collection.name)))
                .map((collection) => collection.id),
        );
        const selectedFileIds = new Set(
            assignments.files
                .filter((assignment) => selectedIdSet.has(assignment.collectionId))
                .map((assignment) => assignment.fileId),
        );
        const selectedFiles = files.filter((item) => selectedFileIds.has(item.id));
        const listing = createItemList(
            selectedFiles,
            [],
            versions,
            { show: 'files', sort: 'name', direction: 'asc' },
        );

        return res.render('pages/home/index', {
            pageTitle: 'Accueil',
            fileListTitle: 'Contenu suggéré',
            ...listing,
            showFolders: false,
            showFiles: true,
        });
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
