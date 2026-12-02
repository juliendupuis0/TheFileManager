// Automatic loading of the routes.
// Instead of writing one app.use(...) per route file in index.js, this function reads the
// routes folder (and its sub-folders) and mounts every .js file it finds.
// Adding a route file is enough: no need to touch index.js.
// Files are read in alphabetical order, so the routes are registered in that order.

const fs = require('fs');
const path = require('path');

module.exports = (app) => {
    const routesPath = path.join(__dirname, '../routes');

    // Read one folder: go down into sub-folders, mount the .js files
    function loadRoutes(dir) {
        fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
            const fullPath = path.join(dir, entry.name);

            if (entry.isDirectory()) {
                loadRoutes(fullPath);
                return;
            }

            if (entry.isFile() && entry.name.endsWith('.js')) {
                // Each route file exports an Express router, mounted at the root:
                // the full URL is written in the file itself (e.g. router.get('/files/:id'))
                app.use(require(fullPath));
            }
        });
    }

    loadRoutes(routesPath);
};
