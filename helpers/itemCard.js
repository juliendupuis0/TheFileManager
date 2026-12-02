// Met un fichier ou un dossier au format attendu par le partial item_card.
//   item      : ligne de la base (id, name, extension pour un fichier, pinned…)
//   type      : 'file' ou 'folder'
//   meta      : petite ligne de texte sous le nom (optionnelle)
//   removable : affiche le bouton « Retirer » (pages de collection)
function toCard(item, type, meta = null, removable = false) {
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

module.exports = { toCard };
