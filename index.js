require('dotenv').config();
const path = require('path');
require("module-alias/register");

const express = require("express");
const hbs = require("hbs");
const fileUpload = require('express-fileupload');
const authMiddleware = require('@/middleware/auth');

//Initialize our S3 bucket, if it doesn't exist, create it.
//It doesn't depend on anything so we call it first.
const { s3, initializeStorage } = require("@/config/s3");
initializeStorage().catch(error => {
	console.error("Failed to initialize S3 storage:", error.message);
	process.exit(1);
});

const app = express();

//Allow the hbs files to access the public folder.
app.use(express.static(path.join(__dirname, 'public')));

app.set("view engine", "hbs");
app.set("views", path.join(__dirname, "views"));
hbs.registerPartials(path.join(__dirname, "views", "partials"));

// Make formatDate usable in every view: {{formatDate file.date}}
const { formatDate } = require("@/helpers/formatDate");
hbs.registerHelper("formatDate", formatDate);

// Read HTML form fields (method="post") into req.body
app.use(express.urlencoded({ extended: true }));
// Read the files sent by the import form (enctype="multipart/form-data") into req.files
app.use(fileUpload());
app.use(authMiddleware);

//Load the routes.
require('@/config/loadRoutes')(app);

//|‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾|
//|   _____ ____  ____   ___  ____  ____    |
//|  | ____|  _ \|  _ \ / _ \|  _ \/ ___|   |
//|  |  _| | |_) | |_) | | | | |_) \___ \   |
//|  | |___|  _ <|  _ <| |_| |  _ < ___) |  |
//|  |_____|_| \_\_| \_\\___/|_| \_\____/   |
//|_________________________________________|
app.use((req, res, next) => {
	res.status(404).render("404");
});

app.use((err, req, res, next) => {
	console.error(`Erreur sur ${req.method} ${req.originalUrl} :`, err);
	// Every page gets a readable HTML error page
	res.status(500).render("error");
});

//|‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾|
//|   _     ___ ____ _____ _____ _   _   |
//|  | |   |_ _/ ___|_   _| ____| \ | |  |
//|  | |    | |\___ \ | | |  _| |  \| |  |
//|  | |___ | | ___) || | | |___| |\  |  |
//|  |_____|___|____/ |_| |_____|_| \_|  |
//|______________________________________|
const PORT = process.env.SERVER_PORT ?? 4000;
app.listen(PORT, () => {
	console.log(`App is up and running on http://localhost:${PORT}`)
})