// Read the values sent by the HTML forms and the URL parameters.
// Everything arrives as text (or is missing): these functions turn it into clean values.

// Turn a URL parameter or a form field into a positive integer, or null if invalid
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// A form field always arrives as a string: we remove the spaces around it
function readText(value) {
    return typeof value === 'string' ? value.trim() : '';
}

// Checkboxes: absent if none is checked, a string if one is, an array if several are
function readIdList(value) {
    if (value === undefined) return [];
    return [].concat(value).map(parseId).filter((id) => id !== null);
}

module.exports = { parseId, readText, readIdList };
