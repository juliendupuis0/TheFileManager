// Full name of a file: "rapport.pdf"
function displayName(item) {
    return item.extension ? `${item.name}.${item.extension}` : item.name;
}

// Data for the item_card partial. meta = small text under the name (optional).
function toCard(item, type, meta = null) {
    return {
        id: item.id,
        type,
        isFolder: type === "folder",
        displayName: type === "file" ? displayName(item) : item.name,
        href: type === "folder" ? `/folders/${item.id}` : `/files/${item.id}`,
        pinned: item.pinned,
        meta,
    };
}

module.exports = { displayName, toCard };
