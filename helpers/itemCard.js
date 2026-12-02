// Full name of a file shown to the user: "rapport.pdf" (the extension is stored apart).
// A file without extension, or a folder, keeps its name as it is.
function displayName(item) {
    return item.extension ? `${item.name}.${item.extension}` : item.name;
}

// Put a file or a folder in the format expected by the item_card partial.
//   item : row from the database (id, name, extension for a file, pinned...)
//   type : 'file' or 'folder'
//   meta : small line of text under the name (optional)
function toCard(item, type, meta = null) {
    return {
        id: item.id,
        type,
        isFolder: type === 'folder',
        displayName: type === 'file' ? displayName(item) : item.name,
        // Each card opens the details page of the file or the folder
        href: type === 'folder' ? `/folders/${item.id}` : `/files/${item.id}`,
        pinned: item.pinned,
        meta,
    };
}

module.exports = { displayName, toCard };
