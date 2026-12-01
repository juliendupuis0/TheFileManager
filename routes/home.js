const express = require('express');
const { eq } = require('drizzle-orm');
const router = express.Router();

const db = require('@/database/db.js');
const { directory, file } = require('@/database/schema.js');
const { directoryById } = require('@/modele/modeleDirectory.js');
const {
    allCollectionsWithCounts,
    collectionById,
    getDashboardItems,
    getCollectionItems,
    getDirectoryCollections,
    getFileCollections,
} = require('@/modele/modeleCollection.js');
const {
    getAllItems,
    getDirectoryParentId,
    getItemVersions,
    getItemsInDirectory,
} = require('@/modele/modeleFile.js');

const sortOptions = [
    { value: 'date', label: 'Date la plus récente' },
    { value: 'name', label: 'Nom (A à Z)' },
];
const filterOptions = [
    { value: 'all', label: 'Fichiers et dossiers' },
    { value: 'file', label: 'Fichiers uniquement' },
    { value: 'folder', label: 'Dossiers uniquement' },
];

function getRepeatedValues(value) {
    if (value === undefined) return [];
    return (Array.isArray(value) ? value : [value]).map(String);
}

function getDashboardCollectionIds(query) {
    if (query.collectionSelectionSubmitted !== undefined) {
        return getRepeatedValues(query.collectionIds)
            .map(Number)
            .filter((id) => Number.isInteger(id) && id > 0);
    }

    return [1, 2];
}

function sortAndFilterItems(files, directories, sortBy, itemType) {
    const items = [
        ...files.map((item) => ({ ...item, type: 'file', displayName: item.extension ? `${item.name}.${item.extension}` : item.name })),
        ...directories.map((item) => ({ ...item, type: 'folder', displayName: item.name })),
    ].filter((item) => itemType === 'all' || item.type === itemType);

    items.sort((left, right) => {
        let comparison = 0;
        if (sortBy === 'name') {
            comparison = left.displayName.localeCompare(right.displayName, 'fr', { sensitivity: 'base' });
        } else {
            comparison = new Date(right.date).getTime() - new Date(left.date).getTime();
        }

        if (comparison !== 0) return comparison;
        if (left.type !== right.type) return left.type === 'folder' ? -1 : 1;
        return left.displayName.localeCompare(right.displayName, 'fr', { sensitivity: 'base' });
    });

    return items;
}

function buildItemUrl(req, item, state) {
    const params = new URLSearchParams();
    params.set('sort', state.sortBy);
    params.set('filter', state.itemType);
    if (state.pageMode === 'dashboard') {
        params.set('collectionSelectionSubmitted', '1');
        for (const id of state.collectionIds) params.append('collectionIds', String(id));
    }
    params.set('itemId', String(item.id));
    params.set('itemType', item.type);
    return `${req.path}?${params.toString()}`;
}

function getReturnTo(req) {
    const url = new URL(req.originalUrl, 'http://localhost');
    url.searchParams.delete('notice');
    url.searchParams.delete('error');
    return `${url.pathname}${url.search}`;
}

async function renderBrowser(req, res, configuration) {
    const sortBy = sortOptions.some((option) => option.value === req.query.sort)
        ? req.query.sort
        : 'date';
    const itemType = filterOptions.some((option) => option.value === req.query.filter)
        ? req.query.filter
        : 'all';
    const state = {
        pageMode: configuration.pageMode,
        sortBy,
        itemType,
        collectionIds: [],
    };

    let files = [];
    let directories = [];
    let collections = [];
    let currentCollection = null;
    let parentId = null;

    if (configuration.pageMode === 'dashboard') {
        collections = await allCollectionsWithCounts();
        state.collectionIds = getDashboardCollectionIds(req.query)
            .filter((id) => collections.some((collection) => collection.id === id));
        files = [];
        directories = [];
        const items = await getDashboardItems(state.collectionIds);
        files = items.filter((item) => item.type === 'file');
        directories = items.filter((item) => item.type === 'folder');
    } else if (configuration.pageMode === 'folder') {
        const [currentFolder] = await directoryById(configuration.id);
        if (!currentFolder) return res.status(404).render('404');
        configuration.pageTitle = currentFolder.name;
        configuration.name = currentFolder.name;
        ({ files, directories } = await getItemsInDirectory(currentFolder.id));
        parentId = await getDirectoryParentId(currentFolder.id);
    } else if (configuration.pageMode === 'collection') {
        [currentCollection] = await collectionById(configuration.id);
        if (!currentCollection) return res.status(404).render('404');
        configuration.pageTitle = currentCollection.name;
        configuration.collectionName = currentCollection.name;
        ({ files, directories } = await getCollectionItems(currentCollection.id));
    } else {
        ({ files, directories } = await getAllItems());
        if (configuration.pageMode === 'files') directories = [];
    }

    const returnTo = getReturnTo(req);
    const items = sortAndFilterItems(files, directories, sortBy, itemType);
    for (const item of items) {
        item.itemUrl = buildItemUrl(req, item, state);
        item.isFolder = item.type === 'folder';
        item.downloadUrl = `/storage/download?id=${encodeURIComponent(item.id)}`;
        item.openUrl = item.isFolder ? `/folder/${encodeURIComponent(item.id)}` : null;
        item.versionsPath = `/versions/${item.type}/${encodeURIComponent(item.id)}`;
    }

    for (const option of sortOptions) option.selected = option.value === sortBy;
    for (const option of filterOptions) option.selected = option.value === itemType;
    for (const collection of collections) {
        collection.selected = state.collectionIds.includes(collection.id);
    }

    const selectedItemId = Number(req.query.itemId);
    const selectedItemType = req.query.itemType;
    let selectedItem = null;
    if (Number.isInteger(selectedItemId) && selectedItemId > 0
        && ['file', 'folder'].includes(selectedItemType)) {
        const table = selectedItemType === 'file' ? file : directory;
        const [record] = await db.select().from(table).where(eq(table.id, selectedItemId)).limit(1);
        if (record) {
            const itemCollections = selectedItemType === 'file'
                ? await getFileCollections(selectedItemId)
                : await getDirectoryCollections(selectedItemId);
            selectedItem = {
                ...record,
                type: selectedItemType,
                displayName: selectedItemType === 'file' && record.extension
                    ? `${record.name}.${record.extension}`
                    : record.name,
                collections: itemCollections,
                availableCollections: collections.length > 0
                    ? collections.filter((collection) => !itemCollections.some((item) => item.id === collection.id))
                    : await allCollectionsWithCounts().then((all) => all.filter((collection) => !itemCollections.some((item) => item.id === collection.id))),
            };
        }
    }

    const browserUrl = req.originalUrl.split('?')[0];
    const view = configuration.pageMode === 'files' ? 'files' : 'index';
    return res.render(view, {
        ...configuration,
        pageMode: configuration.pageMode,
        items,
        collections,
        selectedItem,
        parentUrl: parentId === null ? null : `/folder/${parentId}`,
        currentDirectoryId: configuration.pageMode === 'folder' ? configuration.id : '',
        browserUrl,
        sortOptions,
        filterOptions,
        sortBy,
        itemType,
        selectedCollectionIds: state.collectionIds,
        isDashboard: configuration.pageMode === 'dashboard',
        canCreateFolder: ['drive', 'folder'].includes(configuration.pageMode),
        notice: typeof req.query.notice === 'string' ? req.query.notice : null,
        errorMessage: typeof req.query.error === 'string' ? req.query.error : null,
        returnTo,
    });
}

router.get('/files', (req, res, next) => renderBrowser(req, res, {
    pageMode: 'files',
    pageTitle: 'Fichiers',
}).catch(next));

router.get('/', (req, res, next) => renderBrowser(req, res, {
    pageMode: 'dashboard',
    pageTitle: 'Accueil',
}).catch(next));

router.get('/drive', (req, res, next) => renderBrowser(req, res, {
    pageMode: 'drive',
    pageTitle: 'Mon drive',
}).catch(next));

router.get('/all-items', (req, res, next) => renderBrowser(req, res, {
    pageMode: 'all-items',
    pageTitle: 'Tous les éléments',
}).catch(next));

router.get('/folder/:id', (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).render('404');
    return renderBrowser(req, res, {
        id,
        pageMode: 'folder',
        pageTitle: 'Dossier',
    }).catch(next);
});

router.get('/collections', async (req, res, next) => {
    try {
        const collections = await allCollectionsWithCounts();
        return res.render('collections', { collections });
    } catch (error) {
        return next(error);
    }
});

router.get('/collection/:id', (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).render('404');
    return renderBrowser(req, res, {
        id,
        pageMode: 'collection',
        pageTitle: 'Collection',
    }).catch(next);
});

router.get('/versions/:type/:id', async (req, res, next) => {
    const { type } = req.params;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0 || !['file', 'folder'].includes(type)) {
        return res.status(404).render('404');
    }

    try {
        const table = type === 'file' ? file : directory;
        const [record] = await db.select().from(table).where(eq(table.id, id)).limit(1);
        if (!record) return res.status(404).render('404');

        const versions = (await getItemVersions(id, type)).map((version) => ({
            ...version,
            dateIso: version.date.toISOString(),
            dateLabel: version.date.toLocaleString('fr-FR'),
        }));
        const item = {
            ...record,
            type,
            displayName: type === 'file' && record.extension
                ? `${record.name}.${record.extension}`
                : record.name,
        };
        const requestedReturnTo = req.query.returnTo;
        const returnTo = typeof requestedReturnTo === 'string'
            && requestedReturnTo.startsWith('/')
            && !requestedReturnTo.startsWith('//')
            && !requestedReturnTo.includes('\\')
            ? requestedReturnTo
            : type === 'folder' && record.parentId
                ? `/folder/${record.parentId}`
                : '/drive';

        return res.render('versions', { item, versions, returnTo });
    } catch (error) {
        return next(error);
    }
});

module.exports = router;
