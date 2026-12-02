// Format a date for display in French, e.g. "1 décembre 2026 à 16:10".
// Returns null if the date is missing or invalid.
// Registered as a Handlebars helper in index.js: {{formatDate file.date}}
function formatDate(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
}

// Value of an <input type="datetime-local">: "2026-12-01T16:10" (local time, to the minute).
// Returns '' if the date is missing or invalid (the field is then empty).
function toDateTimeLocal(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
        + `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Check the date sent by a datetime-local field.
// Returns { date } if it is valid, or { error } with a message for the user.
function parseDateTimeLocal(value) {
    if (typeof value !== 'string' || !value) return { error: 'La date est obligatoire.' };
    // Expected format: "YYYY-MM-DDTHH:mm" (seconds are optional)
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return { error: 'La date est invalide.' };
    // Without a time zone, JavaScript reads this format as local time
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return { error: 'La date est invalide.' };
    if (date > new Date()) return { error: 'La date de création ne peut pas être dans le futur.' };
    return { date };
}

module.exports = { formatDate, toDateTimeLocal, parseDateTimeLocal };
