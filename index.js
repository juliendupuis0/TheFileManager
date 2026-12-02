require('dotenv').config();
const path = require('path');
require('module-alias/register');

const express = require('express');
const hbs = require('hbs');
const fileUpload = require('express-fileupload');

// Initialize the S3 bucket (created if it does not exist).
// It does not depend on anything else, so it is called first.
const { initializeStorage } = require('@/config/s3');
initializeStorage().catch((error) => {
    console.error('Failed to initialize S3 storage:', error.message);
    process.exit(1);
});

const app = express();

// Serve the public folder (compiled Tailwind CSS)
app.use(express.static(path.join(__dirname, 'public')));

app.set('view engine', 'hbs');
app.set('views', path.join(__dirname, 'views'));
hbs.registerPartials(path.join(__dirname, 'views', 'partials'));

// Make formatDate usable in every view: {{formatDate file.date}}
const { formatDate } = require('@/helpers/formatDate');
hbs.registerHelper('formatDate', formatDate);

// Read HTML form fields (method="post") into req.body
app.use(express.urlencoded({ extended: true }));
// Read the files sent by the import form (enctype="multipart/form-data") into req.files
app.use(fileUpload());

// Load every file of the routes folder
require('@/config/loadRoutes')(app);

// Errors: no route matched the URL -> 404 page
app.use((req, res, next) => {
    res.status(404).render('404');
});

// Errors: a route called next(error) -> 500 page, details in the terminal
app.use((err, req, res, next) => {
    console.error(`Error on ${req.method} ${req.originalUrl}:`, err);
    res.status(500).render('error');
});

// Start the server (port 3000 by default, like in .env.example)
const PORT = process.env.SERVER_PORT ?? 3000;
app.listen(PORT, () => {
    console.log(`App is up and running on http://localhost:${PORT}`);
});
