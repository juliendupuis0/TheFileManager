# The File Manager

## Présentation

The File Manager est un gestionnaire de fichiers utilisable depuis un navigateur.
Il permet de créer des dossiers (et des sous-dossiers), d'importer des fichiers, de les télécharger, de les renommer, de les déplacer et de les supprimer.
Chaque création, changement de date, renommage ou déplacement est enregistré dans un historique de versions.
Les fichiers et les dossiers peuvent être rangés dans des collections, prédéfinies ou créées par l'utilisateur.
Deux collections sont prédéfinies et mises en avant sur l'accueil : « Récents » (remplie automatiquement) et « Favoris » (remplie par l'utilisateur).
On peut aussi épingler jusqu'à 5 fichiers ou dossiers, affichés en haut de l'accueil.

L'application est entièrement rendue côté serveur : chaque action passe par un formulaire HTML, puis le serveur redirige vers la page à jour.

## Stack technique

- **Langage** : JavaScript (Node.js)
- **Serveur web** : Express 5
- **Vues** : Handlebars (`hbs`), avec un layout et des partials
- **Style** : Tailwind CSS 4 et les icônes Phosphor
- **Base de données** : SQLite (via `@libsql/client`)
- **ORM** : Drizzle ORM (schéma, migrations avec `drizzle-kit`, requêtes)
- **Stockage du contenu des fichiers** : SeaweedFS, compatible S3, lancé avec Docker Compose (client `@aws-sdk/client-s3`)
- **Import de fichiers** : `express-fileupload`

## Prérequis

- **Node.js 22** (testé avec Node.js 22.23 et npm 12)
- **Docker** avec Docker Compose (Docker Desktop sur macOS et Windows). Docker doit être **démarré** avant le lancement.
- **Git**

Les ports **3000** (application) et **8333** (stockage S3) doivent être libres.

## Lancement

Depuis un clone vierge du dépôt :

```bash
git clone https://github.com/juliendupuis0/TheFileManager.git
cd TheFileManager

# Variables d'environnement (les valeurs de l'exemple fonctionnent en local)
cp .env.example .env

# Installation des dépendances
npm install

# Démarrage du stockage S3 (SeaweedFS) dans Docker
docker compose up -d

# Création de la base de données, puis remplissage avec les données de test
npm run migrate-db
npm run seed-db

# Démarrage
npm start
```

URL de l'application une fois lancée : http://localhost:3000

Pour arrêter : `Ctrl+C`, puis `docker compose down` pour arrêter le stockage S3.

## Comptes de test

Aucun : l'application n'a pas de connexion.

## Correspondance avec le sujet

### Entités, relations et seed

| Élément | Valeur |
|---|---|
| Entité A | **Fichier** (`file` : nom, extension, date, épinglé, dossier) |
| Entité B | **Dossier** (`directory` : nom, date, épinglé, dossier parent) |
| Autres entités | **Collection** (`collection` : nom), **Version** (`versions` : type, date) |
| Relation 1-N n°1 | Un dossier contient plusieurs fichiers (`file.parentId`) |
| Relation 1-N n°2 | Un fichier a plusieurs versions (`versions.fileId`) |
| Autres relations 1-N | Un dossier a plusieurs versions (`versions.directoryId`) ; un dossier contient plusieurs sous-dossiers (`directory.parentId`) |
| Relation N-N | Fichiers ↔ collections (table `fileCollections`), et dossiers ↔ collections (table `directoryCollections`) |
| Seed | 5 dossiers (dont 2 épinglés), 5 fichiers (dont 2 épinglés), 5 collections (« Récents », « Favoris » et 3 classiques), 10 versions, et des liens fichiers/dossiers ↔ collections. Chaque fichier reçoit un contenu dans S3 pour pouvoir être téléchargé. |

### Exigences

| Exigence | Où la vérifier |
|---|---|
| D1 | `database/schema.js` : `file`, `directory`, `collection`, `versions` |
| D2 | `database/schema.js` : `file.parentId` → `directory`, `versions.fileId` → `file` (voir le tableau ci-dessus) |
| D3 | `database/schema.js` : tables de liaison `fileCollections` et `directoryCollections` |
| D4 | `database/seed.js` (`npm run seed-db`) : le script vide les tables et le stockage avant de les remplir, donc le relancer ne crée pas de doublons |
| F1 | Formulaire « Importer un fichier » sur `/files` (choix du dossier), sur `/folders/:id` et sur `/` |
| F2 | `/files` |
| F3 | `/files/:id` : informations, dossier, collections, historique des versions, téléchargement |
| F4 | `/files/:id/edit` : nom avec l'extension, date de création, dossier (relation 1-N) et collections (relation N-N) ; l'épinglage se modifie avec le bouton « Épingler » de `/files/:id` |
| F5 | Bouton « Supprimer » sur `/files/:id` (supprime aussi le contenu dans S3) |
| F6 | Formulaire « Nouveau dossier » sur `/folders`, sur `/folders/:id` (sous-dossier) et sur `/` |
| F7 | `/folders` |
| F8 | `/folders/:id` : informations, dossier parent, collections, historique des versions, sous-dossiers et fichiers |
| F9 | `/folders/:id/edit` : nom, date de création, dossier parent (relation 1-N) et collections (relation N-N) ; l'épinglage se modifie avec le bouton « Épingler » de `/folders/:id` |
| F10 | Bouton « Supprimer » sur `/folders/:id` (supprime le dossier et tout son contenu) |
| F11 | Fichiers et sous-dossiers d'un dossier : `/folders/:id` ; versions d'un fichier : `/files/:id` ; versions d'un dossier : `/folders/:id` |
| F12 | Ajouter ou retirer : cases à cocher de `/files/:id/edit` et `/folders/:id/edit`, bouton « Retirer » sur `/collections/:id`, bouton « Ajouter aux favoris ». Visible des deux côtés : `/files/:id` et `/folders/:id` (leurs collections), `/collections/:id` (ses fichiers et dossiers) |
| F13 | `/` : sections « Épinglés », « Récents » et « Favoris » |
| F14 | Boutons « Épingler » / « Désépingler » et « Ajouter aux favoris » / « Retirer des favoris » sur `/files/:id` et `/folders/:id` |
| N1 | `views/partials/navbar.hbs`, inclus dans `views/layout.hbs` (toutes les pages) |
| N2 | `helpers/itemCard.js` et `views/partials/item_card.hbs` : chaque carte mène à `/files/:id` ou `/folders/:id` ; les tableaux, dossiers parents et collections sont aussi des liens ; chaque version de l'historique mène à `/versions/:id`, qui renvoie à son fichier ou son dossier |
| N3 | Voir « Ordre des listes » ci-dessous |
| N4 | Chaque route a un `try/catch` qui passe l'erreur au middleware d'erreur (`index.js`, page `views/error.hbs`) ; un id inconnu affiche la page 404 ; un formulaire invalide réaffiche la page avec un message |

### Ordre des listes (N3)

- Par ordre alphabétique : fichiers, dossiers, contenu d'un dossier, collections, éléments d'une collection, éléments épinglés, choix des listes déroulantes. Le tri est fait en SQL (`orderBy`).
- Exceptions, avec un ordre explicite :
  - **Récents** : de l'activité la plus récente à la plus ancienne ;
  - **historique des versions** : de la plus récente à la plus ancienne ;
  - **page des collections** : « Récents » et « Favoris » d'abord, puis les autres par ordre alphabétique ;
  - quand une liste mélange dossiers et fichiers, les dossiers sont affichés avant les fichiers.

## Pages

| Page | URL |
|---|---|
| Accueil : épinglés, récents, favoris et contenu de la racine | `/` |
| Liste des fichiers, import | `/files` |
| Détail d'un fichier (versions, collections, épingle, favori) | `/files/:id` |
| Modification d'un fichier | `/files/:id/edit` |
| Liste des dossiers, création | `/folders` |
| Détail d'un dossier (contenu, collections, épingle, favori) | `/folders/:id` |
| Modification d'un dossier | `/folders/:id/edit` |
| Liste des collections, création | `/collections` |
| Contenu d'une collection, renommage, suppression | `/collections/:id` (`/collections/1` = Récents, `/collections/2` = Favoris) |
| Détail d'une version (type, date, fichier ou dossier concerné) | `/versions/:id` |
