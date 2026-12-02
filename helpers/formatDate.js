// Date in French, e.g. "1 décembre 2026 à 16:10" (null if invalid)
function formatDate(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
}

// Value of a datetime-local field: "2026-12-01T16:10" ('' if invalid)
function toDateTimeLocal(value) {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
        + `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Read a datetime-local field: returns { date }, or { error } with a message
function parseDateTimeLocal(value) {
    if (typeof value !== 'string' || !value) return { error: 'La date est obligatoire.' };
    // Expected format: "YYYY-MM-DDTHH:mm" (seconds are optional)
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return { error: 'La date est invalide.' };
    // Read as local time
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return { error: 'La date est invalide.' };
    if (date > new Date()) return { error: 'La date de création ne peut pas être dans le futur.' };
    return { date };
}

module.exports = { formatDate, toDateTimeLocal, parseDateTimeLocal };
