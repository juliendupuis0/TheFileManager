require("dotenv").config();
const path = require("path");

const express = require("express");
const hbs = require("hbs");
const fileUpload = require("express-fileupload");

// Connect to S3 (and create the bucket if needed)
const { initializeStorage } = require("./config/s3");
initializeStorage().catch((error) => {
    console.error("Failed to initialize S3 storage:", error.message);
    process.exit(1);
});

const app = express();

// Public folder (compiled Tailwind CSS)
app.use(express.static(path.join(__dirname, "public")));

app.set("view engine", "hbs");
app.set("views", path.join(__dirname, "views"));
hbs.registerPartials(path.join(__dirname, "views", "partials"));

// Usable in the views: {{formatDate file.date}}
const { formatDate } = require("./helpers/formatDate");
hbs.registerHelper("formatDate", formatDate);

// Form fields -> req.body
app.use(express.urlencoded({ extended: true }));
// Imported files -> req.files
app.use(fileUpload());

// Every file of routes/
require("./config/loadRoutes")(app);

// No route matched -> 404
app.use((req, res, next) => {
    res.status(404).render("404");
});

// A route called next(error) -> 500, details in the terminal
app.use((err, req, res, next) => {
    console.error(`Error on ${req.method} ${req.originalUrl}:`, err);
    res.status(500).render("error");
});

// Port 3000 by default, like in .env.example
const PORT = process.env.SERVER_PORT ?? 3000;
// Express 5 passes the error (e.g. port already used) to this callback
app.listen(PORT, (error) => {
    if (error) {
        console.error(`Cannot start on port ${PORT}:`, error.message);
        process.exit(1);
    }
    console.log(`App is up and running on http://localhost:${PORT}`);
});
