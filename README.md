<p align="center">
  <img src="public/icon.svg" width="64" alt="Logo The File Manager">
</p>

<h1 align="center">The File Manager</h1>

<p align="center">Un gestionnaire de fichiers dans le navigateur, avec collections et historique des versions.</p>

<p align="center">
  <a href="#aperçu">Aperçu</a> ·
  <a href="#lancement">Lancement</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#pages">Pages</a> ·
  <a href="#correspondance-avec-le-sujet">Correspondance avec le sujet</a>
</p>

<p align="center">
  <img src="docs/screenshots/parcours.gif" width="800" alt="Créer un dossier, y importer un fichier, l'épingler">
</p>

## Présentation

The File Manager est un gestionnaire de fichiers utilisable depuis un navigateur.
On peut créer des dossiers, importer, télécharger, renommer, déplacer et supprimer des fichiers.
Les créations, renommages, déplacements et changements de date sont enregistrés dans un historique de versions.
Les fichiers et les dossiers se rangent dans des collections, dont « Récents » et « Favoris », affichées sur l'accueil avec les éléments épinglés.

Tout est rendu côté serveur : chaque action est un formulaire HTML, suivi d'une redirection.

## Aperçu

| Accueil | Dossier |
|---|---|
| ![Accueil : épinglés, récents, favoris](docs/screenshots/accueil.png) | ![Contenu et historique d'un dossier](docs/screenshots/dossier.png) |
| **Fichier** | **Collection** |
| ![Détail d'un fichier et ses versions](docs/screenshots/fichier.png) | ![Collection « Récents »](docs/screenshots/collection.png) |

## Stack technique

- **Langage** : JavaScript (Node.js)
- **Serveur** : Express 5
- **Vues** : Handlebars (`hbs`)
- **Style** : Tailwind CSS 4, icônes Phosphor
- **Base de données** : SQLite, avec Drizzle ORM (schéma, migrations, requêtes)
- **Contenu des fichiers** : SeaweedFS (compatible S3) dans Docker, client `@aws-sdk/client-s3`
- **Import de fichiers** : `express-fileupload`

## Architecture

```mermaid
flowchart LR
    B["Navigateur"] -->|formulaire ou lien| R["Routes Express<br>routes/"]
    R -->|page HTML| V["Vues Handlebars<br>views/"]
    V --> B
    R --> M["Modèles<br>models/"]
    M -->|Drizzle ORM| DB[("SQLite<br>métadonnées")]
    R -->|client S3| S3[("SeaweedFS<br>contenu des fichiers")]
```

## Prérequis

- **Node.js 22**
- **Docker** avec Docker Compose (Docker Desktop sur macOS et Windows), **démarré** avant le lancement
- **Git**

Les ports **3000** (application) et **8333** (stockage S3) doivent être libres.

## Lancement

```bash
git clone https://github.com/juliendupuis0/TheFileManager.git
cd TheFileManager

# Variables d'environnement (les valeurs de l'exemple fonctionnent en local)
cp .env.example .env

# Installation des dépendances
npm install

# Démarrage du stockage S3 dans Docker
docker compose up -d

# Création de la base de données, puis données de test
npm run migrate-db
npm run seed-db

# Démarrage
npm start
```

URL de l'application une fois lancée : http://localhost:3000

Pour arrêter : `Ctrl+C`, puis `docker compose down`.

<details>
<summary><h2>Désinstallation</h2></summary>

Depuis le dossier du projet :

```bash
# Arrêt du conteneur et suppression des fichiers stockés
docker compose down -v
# Suppression de l'image SeaweedFS
docker rmi chrislusf/seaweedfs:4.54
# Suppression du projet
cd .. && rm -rf TheFileManager
```

</details>

## Comptes de test

Aucun : l'application n'a pas de connexion.

<details>
<summary><h2>Correspondance avec le sujet</h2></summary>

### Entités, relations et seed

- **Entité A** : fichier (`file`)
- **Entité B** : dossier (`directory`)
- **Autres entités** : collection (`collection`), version (`versions`)
- **Relations 1-N** : un dossier contient plusieurs fichiers (`file.parentId`) ; un fichier a plusieurs versions (`versions.fileId`) ; un dossier a plusieurs versions (`versions.directoryId`) et plusieurs sous-dossiers (`directory.parentId`)
- **Relation N-N** : fichiers ↔ collections et dossiers ↔ collections (tables `file_collections` et `directory_collections`)
- **Seed** : 5 dossiers, 5 fichiers (avec leur contenu dans S3), 5 collections (« Récents », « Favoris » et 3 autres), 10 versions, 4 éléments épinglés et 3 favoris

### Exigences

| Exigence | Où la vérifier |
|---|---|
| D1 | `database/schema.js` : `file`, `directory`, `collection`, `versions` |
| D2 | `database/schema.js` : `file.parentId`, `versions.fileId` |
| D3 | `database/schema.js` : `fileCollections`, `directoryCollections` |
| D4 | `npm run seed-db` (`database/seed.js`) : vide la base et le stockage avant de les remplir, donc pas de doublons |
| F1 | Formulaire « Importer un fichier » sur `/`, `/files` et `/folders/:id` |
| F2 | `/files` |
| F3 | `/files/:id` |
| F4 | `/files/:id/edit` : nom, date, dossier, collections ; bouton « Épingler » sur `/files/:id` |
| F5 | Bouton « Supprimer » sur `/files/:id` |
| F6 | Formulaire « Nouveau dossier » sur `/`, `/folders` et `/folders/:id` |
| F7 | `/folders` |
| F8 | `/folders/:id` |
| F9 | `/folders/:id/edit` : nom, date, dossier parent, collections ; bouton « Épingler » sur `/folders/:id` |
| F10 | Bouton « Supprimer » sur `/folders/:id` (supprime aussi son contenu) |
| F11 | Contenu d'un dossier : `/folders/:id` ; versions : `/files/:id` et `/folders/:id` |
| F12 | Cases à cocher de `/files/:id/edit` et `/folders/:id/edit`, bouton « Retirer » sur `/collections/:id` ; visible sur `/files/:id`, `/folders/:id` et `/collections/:id` |
| F13 | `/` : sections « Épinglés », « Récents » et « Favoris » |
| F14 | Boutons « Épingler » et « Ajouter aux favoris » sur `/files/:id` et `/folders/:id` |
| N1 | `views/partials/navbar.hbs`, inclus dans `views/layout.hbs` |
| N2 | Chaque carte, ligne de tableau, dossier parent, collection et version est un lien vers sa page de détail |
| N3 | Voir « Ordre des listes » ci-dessous |
| N4 | `try/catch` dans chaque route, page 404 pour un id inconnu, message d'erreur pour un formulaire invalide |

### Ordre des listes (N3)

Toutes les listes sont triées par ordre alphabétique, sans tenir compte des majuscules ni des accents (`helpers/sortByName.js`), sauf :

- **Récents** et **historique des versions** : du plus récent au plus ancien ;
- **page des collections** : « Récents » et « Favoris » d'abord, puis les autres par ordre alphabétique ;
- **listes mélangées** : les dossiers avant les fichiers.

</details>

## Pages

| Page | URL |
|---|---|
| Accueil | `/` |
| Fichiers | `/files`, `/files/:id`, `/files/:id/edit` |
| Dossiers | `/folders`, `/folders/:id`, `/folders/:id/edit` |
| Collections | `/collections`, `/collections/:id` (1 = Récents, 2 = Favoris) |
| Détail d'une version | `/versions/:id` |
