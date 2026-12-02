// Formate une date pour l'affichage, ex. « 1 décembre 2026 à 16:10 ».
// Renvoie null si la date est absente ou invalide.
function formatDate(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
}

module.exports = { formatDate };
