// Read form fields and URL parameters (they always arrive as text)

// Positive integer, or null
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Text without surrounding spaces ('' if missing)
function readText(value) {
    return typeof value === "string" ? value.trim() : "";
}

// Checkboxes: missing, one value or an array -> array of ids
function readIdList(value) {
    if (value === undefined) return [];
    return [].concat(value).map(parseId).filter((id) => id !== null);
}

module.exports = { parseId, readText, readIdList };
