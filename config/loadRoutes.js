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
                // Each route file exports an Express router, mounted at the root
                app.use(require(fullPath));
            }
        });
    }

    loadRoutes(routesPath);
};