const showOptions = [
    { value: 'all', label: 'Fichiers et dossiers' },
    { value: 'files', label: 'Fichiers uniquement' },
    { value: 'folders', label: 'Dossiers uniquement' },
];

const sortOptions = [
    { value: 'lastVersion', label: 'Dernière version' },
    { value: 'creationDate', label: 'Date de création' },
    { value: 'name', label: 'Nom' },
    { value: 'fileType', label: 'Type de fichier' },
];

const directionOptions = [
    { value: 'asc', label: 'Croissant' },
    { value: 'desc', label: 'Décroissant' },
];

function getListingOptions(query = {}, collections = []) {
    const show = showOptions.some((option) => option.value === query.show) ? query.show : 'all';
    const sort = sortOptions.some((option) => option.value === query.sort) ? query.sort : 'name';
    const defaultDirection = ['lastVersion', 'creationDate'].includes(sort) ? 'desc' : 'asc';
    const direction = directionOptions.some((option) => option.value === query.direction)
        ? query.direction
        : defaultDirection;
    const requestedCollectionId = typeof query.collectionId === 'string' ? query.collectionId : '';
    const collectionId = collections.some((collection) => String(collection.id) === requestedCollectionId)
        ? requestedCollectionId
        : '';

    return {
        show,
        sort,
        direction,
        collectionId,
        showOptions: showOptions.map((option) => ({ ...option, selected: option.value === show })),
        sortOptions: sortOptions.map((option) => ({ ...option, selected: option.value === sort })),
        directionOptions: directionOptions.map((option) => ({
            ...option,
            selected: option.value === direction,
        })),
        collectionOptions: [
            { id: '', name: 'Toutes les collections', selected: collectionId === '' },
            ...collections.map((collection) => ({
                id: collection.id,
                name: collection.name,
                selected: String(collection.id) === collectionId,
            })),
        ],
    };
}

function getTimestamp(value) {
    if (value === null || value === undefined) return 0;
    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? timestamp : 0;
}

function createItemList(files, directories, versions, query, collections = [], assignments = {}) {
    const options = getListingOptions(query, collections);
    const latestVersions = new Map();
    const collectionMemberships = new Map();

    for (const version of versions) {
        const isFile = version.fileId !== null;
        const itemId = isFile ? version.fileId : version.directoryId;
        if (itemId === null || itemId === undefined) continue;

        const key = `${isFile ? 'file' : 'folder'}:${itemId}`;
        const timestamp = getTimestamp(version.date);
        if (!latestVersions.has(key) || timestamp > latestVersions.get(key)) {
            latestVersions.set(key, timestamp);
        }
    }

    for (const assignment of assignments.files || []) {
        const key = `file:${assignment.fileId}`;
        if (!collectionMemberships.has(key)) collectionMemberships.set(key, new Set());
        collectionMemberships.get(key).add(String(assignment.collectionId));
    }
    for (const assignment of assignments.directories || []) {
        const key = `folder:${assignment.directoryId}`;
        if (!collectionMemberships.has(key)) collectionMemberships.set(key, new Set());
        collectionMemberships.get(key).add(String(assignment.collectionId));
    }

    const fileItems = files.filter((item) => (
        !options.collectionId
        || collectionMemberships.get(`file:${item.id}`)?.has(options.collectionId)
    )).map((item) => ({
        name: item.extension ? `${item.name}.${item.extension}` : item.name,
        type: 'Fichier',
        isFolder: false,
        extension: item.extension || '',
        creationTimestamp: getTimestamp(item.date),
        lastVersionTimestamp: latestVersions.get(`file:${item.id}`) || 0,
        propertiesUrl: `/file/${item.id}`,
    }));
    const folderItems = directories.filter((item) => (
        !options.collectionId
        || collectionMemberships.get(`folder:${item.id}`)?.has(options.collectionId)
    )).map((item) => ({
        name: item.name,
        type: 'Dossier',
        isFolder: true,
        extension: '',
        creationTimestamp: getTimestamp(item.date),
        lastVersionTimestamp: latestVersions.get(`folder:${item.id}`) || 0,
        propertiesUrl: `/folder/${item.id}`,
        openUrl: `/drive/${item.id}`,
    }));

    const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
    function sortItems(items) {
        items.sort((left, right) => {
            let comparison = 0;
            if (options.sort === 'lastVersion') {
                comparison = left.lastVersionTimestamp - right.lastVersionTimestamp;
            } else if (options.sort === 'creationDate') {
                comparison = left.creationTimestamp - right.creationTimestamp;
            } else if (options.sort === 'fileType') {
                comparison = collator.compare(left.extension, right.extension);
            } else {
                comparison = collator.compare(left.name, right.name);
            }

            if (comparison === 0) comparison = collator.compare(left.name, right.name);
            return options.direction === 'desc' ? -comparison : comparison;
        });
    }

    sortItems(folderItems);
    sortItems(fileItems);

    return {
        folders: options.show === 'files' ? [] : folderItems,
        files: options.show === 'folders' ? [] : fileItems,
        showFolders: options.show !== 'files',
        showFiles: options.show !== 'folders',
        ...options,
    };
}

module.exports = { createItemList };
