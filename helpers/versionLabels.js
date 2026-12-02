// Label of each version type
const VERSION_LABELS = {
    creation: 'Création',
    modification: 'Modification',
    renommage: 'Renommage',
    deplacement: 'Déplacement',
};

function versionLabel(type) {
    return VERSION_LABELS[type] ?? type;
}

// Rows for the version_history partial
function toVersionRows(versions) {
    return versions.map((version) => ({
        id: version.id,
        label: versionLabel(version.type),
        date: version.date,
    }));
}

module.exports = { versionLabel, toVersionRows };
