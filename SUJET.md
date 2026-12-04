# Fiche de projet - The File Manager

## Pitch

The File Manager est un gestionnaire de fichiers utilisable depuis un navigateur.
On peut créer des dossiers, importer des fichiers et les ranger dans des collections.
Deux collections sont prédéfinies et affichées sur l'accueil : « Récents » (remplie automatiquement) et « Favoris ».
On peut aussi épingler jusqu'à 5 fichiers ou dossiers.

## Membres du groupe

- Théo Girard
- Esteban Tassi
- Julien Dupuis
- Louis Schill

## Stack technique

- **Node.js, Express, Handlebars, SQLite, Drizzle** : la stack vue en cours, que tout le groupe maîtrise.
- **Tailwind CSS** : mettre en forme les pages directement dans le HTML.
- **SeaweedFS (S3) avec Docker** : stocker le contenu des fichiers en dehors de la base de données.

## Entités

- **file** (entité A) : nom, extension, date, épinglé, dossier
- **directory** (entité B) : nom, date, épinglé, dossier parent
- **collection** : nom
- **versions** : type (création, changement de date, renommage, déplacement), date

## Relations

- 1-N : un dossier contient plusieurs fichiers.
- 1-N : un dossier contient plusieurs sous-dossiers.
- 1-N : un fichier a plusieurs versions.
- 1-N : un dossier a plusieurs versions.
- N-N : fichiers ↔ collections, et dossiers ↔ collections.

## Entités A et B

- **A : fichier**, entièrement gérable (F1 à F5).
- **B : dossier**, entièrement gérable (F6 à F10).

## Contenu du seed

- 5 dossiers et 5 fichiers (chaque fichier a un contenu dans S3)
- 5 collections : « Récents », « Favoris » et 3 collections classiques
- 10 versions
- 2 fichiers et 2 dossiers épinglés, 2 fichiers et 1 dossier en favoris

## Mise en avant sur l'accueil

- **Épinglés** : 5 fichiers ou dossiers au maximum, avec un bouton « Épingler » / « Désépingler ».
- **Récents** : éléments créés ou modifiés ces 7 derniers jours, calculés automatiquement.
- **Favoris** : sans limite, avec un bouton « Ajouter aux favoris » / « Retirer des favoris ».
