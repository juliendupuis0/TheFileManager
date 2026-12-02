// Labels shown for a version (the database stores a short code)
const VERSION_LABELS = {
    creation: 'Création',
    modification: 'Modification',
    renommage: 'Renommage',
    deplacement: 'Déplacement',
};

// Label of one version type, e.g. 'renommage' -> 'Renommage'
function versionLabel(type) {
    return VERSION_LABELS[type] ?? type;
}

// Turn the versions returned by getItemVersions into { id, label, date } for the version_history partial
function toVersionRows(versions) {
    return versions.map((version) => ({
        id: version.id, // Used for the link to /versions/:id
        label: versionLabel(version.type),
        date: version.date,
    }));
}

module.exports = { versionLabel, toVersionRows };
