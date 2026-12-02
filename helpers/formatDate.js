// Format a date for display in French, e.g. "1 décembre 2026 à 16:10".
// Returns null if the date is missing or invalid.
// Registered as a Handlebars helper in index.js: {{formatDate file.date}}
function formatDate(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
}

module.exports = { formatDate };
