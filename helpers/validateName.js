// Error message if the name of a file or folder is invalid, else null
function getInvalidNameMessage(name) {
    if (!name) return "Le nom ne peut pas être vide.";
    if (name.length > 255) return "Le nom doit contenir 255 caractères ou moins.";
    if (/[\/\\:*?"<>|]/.test(name)) return "Le nom ne peut pas contenir / \\ : * ? \" < > |";
    return null;
}

module.exports = { getInvalidNameMessage };
