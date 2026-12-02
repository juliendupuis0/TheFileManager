// Check the name of a file or folder typed in a form.
// Returns an error message (in French, shown to the user), or null if the name is valid.
// The rules avoid names that some operating systems refuse (Windows, macOS, Linux).
function getInvalidNameMessage(name, type) {
    if (!name) return 'Le nom ne peut pas être vide.';
    if (name.length > 255) return 'Le nom doit contenir 255 caractères ou moins.';
    if (name === '.' || name === '..') return 'Les noms « . » et « .. » ne sont pas autorisés.';
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) {
        return 'Le nom contient des caractères incompatibles avec certains systèmes d’exploitation.';
    }
    if (/[ .]$/.test(name)) {
        return 'Le nom ne peut pas se terminer par un espace ou un point.';
    }
    if (type === 'file' && name.lastIndexOf('.') === 0) {
        return 'Saisissez un nom de fichier avant l’extension.';
    }

    // Names reserved by Windows (CON, PRN, COM1...), even with an extension
    const deviceName = name.split('.')[0].replace(/[ .]+$/, '');
    if (/^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/i.test(deviceName)) {
        return 'Ce nom est réservé par Windows et ne peut pas être utilisé.';
    }

    return null;
}

module.exports = { getInvalidNameMessage };
