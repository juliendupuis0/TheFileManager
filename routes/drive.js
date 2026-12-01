const express = require('express');
const router = express.Router();

const { allDirectories, directoryById } = require('@/models/directory.js');
const { allFiles, getItemsInDirectory } = require('@/models/file.js');
const { allVersions } = require('@/models/version.js');
const { allCollections, getItemCollectionAssignments } = require('@/models/collection.js');
const { createItemList } = require('@/utils/itemListing.js');

async function renderDrive(req, res, next) {
    const parentId = req.params.id === undefined ? null : Number(req.params.id);
    if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
        return res.status(404).render('404');
    }

    try {
        let parentDirectory = null;
        if (parentId !== null) {
            [parentDirectory] = await directoryById(parentId);
            if (!parentDirectory) return res.status(404).render('404');
        }

        const [{ files, directories }, versions, collections] = await Promise.all([
            getItemsInDirectory(parentId),
            allVersions(),
            allCollections(),
        ]);
        const assignments = await getItemCollectionAssignments(
            files.map((item) => item.id),
            directories.map((item) => item.id),
        );
        const listing = createItemList(files, directories, versions, req.query, collections, assignments);

        return res.render('pages/drive/index', {
            pageTitle: parentDirectory ? parentDirectory.name : 'Mon drive',
            currentFolderPropertiesUrl: parentDirectory ? `/folder/${parentDirectory.id}` : null,
            showListingFilters: true,
            showItemTypeFilter: true,
            showCollectionFilter: true,
            ...listing,
            listingUrl: parentDirectory ? `/drive/${parentDirectory.id}` : '/drive',
            directoryId: parentId ?? '',
            parentUrl: parentDirectory
                ? (parentDirectory.parentId === null ? '/drive' : `/drive/${parentDirectory.parentId}`)
                : null,
            notice: typeof req.query.notice === 'string' ? req.query.notice : null,
            errorMessage: typeof req.query.error === 'string' ? req.query.error : null,
        });
    } catch (error) {
        return next(error);
    }
}

async function renderAllItems(req, res, next) {
    try {
        const [files, directories, versions, collections] = await Promise.all([
            allFiles(),
            allDirectories(),
            allVersions(),
            allCollections(),
        ]);
        const assignments = await getItemCollectionAssignments(
            files.map((item) => item.id),
            directories.map((item) => item.id),
        );
        const listing = createItemList(files, directories, versions, req.query, collections, assignments);
        return res.render('pages/drive/all', {
            pageTitle: 'Tous les éléments',
            listingUrl: '/all-items',
            showListingFilters: true,
            showItemTypeFilter: true,
            showCollectionFilter: true,
            ...listing,
        });
    } catch (error) {
        return next(error);
    }
}

router.get('/drive', renderDrive);
router.get('/drive/:id', renderDrive);
router.get('/all-items', renderAllItems);

module.exports = router;
