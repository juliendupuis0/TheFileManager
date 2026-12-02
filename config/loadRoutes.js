// Mounts every .js file of routes/ (alphabetical order): adding a route file is enough.

const fs = require('fs');
const path = require('path');

module.exports = (app) => {
    const routesPath = path.join(__dirname, '../routes');

    function loadRoutes(dir) {
        fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
            const fullPath = path.join(dir, entry.name);

            if (entry.isDirectory()) {
                loadRoutes(fullPath);
                return;
            }

            if (entry.isFile() && entry.name.endsWith('.js')) {
                // Each file exports a router with its full URLs (e.g. '/files/:id')
                app.use(require(fullPath));
            }
        });
    }

    loadRoutes(routesPath);
};
