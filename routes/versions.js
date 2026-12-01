const express = require('express');
const router = express.Router();

const { allDirectories, directoryById } = require('@/models/directory.js');
const { allFiles, fileById } = require('@/models/file.js');
const {
    allVersions,
    allVersionsByFile,
    allVersionsByDirectory,
} = require('@/models/version.js');

async function renderAllVersions(req, res, next) {
    try {
        const [versions, files, directories] = await Promise.all([
            allVersions(),
            allFiles(),
            allDirectories(),
        ]);
        const filesById = new Map(files.map((item) => [item.id, item]));
        const directoriesById = new Map(directories.map((item) => [item.id, item]));
        versions.sort((left, right) => right.date.getTime() - left.date.getTime());

        const items = versions.map((version) => {
            const isFile = version.fileId !== null;
            const item = isFile
                ? filesById.get(version.fileId)
                : directoriesById.get(version.directoryId);
            return {
                action: version.type,
                date: version.date.toLocaleString('fr-FR'),
                itemName: item
                    ? (isFile && item.extension ? `${item.name}.${item.extension}` : item.name)
                    : isFile ? 'Fichier introuvable' : 'Dossier introuvable',
                itemType: isFile ? 'Fichier' : 'Dossier',
                propertiesUrl: isFile ? `/file/${version.fileId}` : `/folder/${version.directoryId}`,
                iconClass: isFile ? 'ph-file' : 'ph-folder',
            };
        });

        return res.render('pages/versions/index', { pageTitle: 'Versions', items });
    } catch (error) {
        return next(error);
    }
}

async function renderItemVersions(req, res, next) {
    const { type } = req.params;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0 || !['file', 'folder'].includes(type)) {
        return res.status(404).render('404');
    }

    try {
        let item;
        let versions;
        if (type === 'file') {
            [item] = await fileById(id);
            if (item) versions = await allVersionsByFile(id);
        } else {
            [item] = await directoryById(id);
            if (item) versions = await allVersionsByDirectory(id);
        }
        if (!item) return res.status(404).render('404');

        versions.sort((left, right) => right.date.getTime() - left.date.getTime());
        return res.render('pages/versions/index', {
            pageTitle: 'Versions',
            selectedItem: {
                name: type === 'file' && item.extension ? `${item.name}.${item.extension}` : item.name,
                type: type === 'file' ? 'Fichier' : 'Dossier',
                propertiesUrl: type === 'file' ? `/file/${id}` : `/folder/${id}`,
            },
            versions: versions.map((version) => ({
                type: version.type,
                date: version.date.toLocaleString('fr-FR'),
            })),
        });
    } catch (error) {
        return next(error);
    }
}

router.get('/versions', renderAllVersions);
router.get('/versions/:type/:id', renderItemVersions);

module.exports = router;
