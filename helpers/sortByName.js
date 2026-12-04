// French alphabetical order: ignores case and accents ("À archiver" comes before "Travail").
// SQLite compares bytes, so accented and lowercase names would come after "Z".
const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

// Sorts a list of rows by their `name` and returns it
function sortByName(rows) {
    return rows.sort((a, b) => collator.compare(a.name, b.name));
}

module.exports = { sortByName };
