# Fiche de projet - The File Manager

## Pitch

    The File Manager est un gestionnaire de fichiers pour parcourir vos fichiers.
    Il permet de créer des dossiers et de stocker des fichiers.
    Les fichiers et les dossiers peuvent être rangés dans des collections prédéfinies ou créées par l'utilisateur.
    Deux collections sont prédéfinies et mises en avant dès l'arrivée sur l'accueil :
    "Récents" (remplie automatiquement) et "Favoris" (remplie par l'utilisateur).
    Il est possible d'épingler jusqu'à 5 fichiers ou dossiers.

## Membres du groupe

- Théo Girard
- Esteban Tassi
- Julien Dupuis
- Louis Schill

## Stack technique

- SQLite
- JavaScript
- Node.js (Express)
- HTML
- CSS (Tailwind)
- SeaweedFS
- Drizzle ORM
- Docker

## Entités

- **Entité A** : file (fichier)
- **Entité B** : directory (dossier)
- collection
- versions (historique : création, modification de la date, renommage, déplacement)

## Relations

- File n -> 1 Directory (le dossier qui contient le fichier)
- Directory n -> 1 Directory (un dossier peut être dans un autre dossier)
- Versions n -> 1 File
- Versions n -> 1 Directory
- File n -> n Collection
- Directory n -> n Collection

## Entités gérables

### File
- id
- name
- extension
- date
- pinned
- parentId (dossier)

### Directory
- id
- name
- date
- pinned
- parentId (dossier parent)

## La mise en avant
- Épinglé : cela peut être un fichier ou un dossier, avec un maximum de 5 éléments à la fois affiché sur la page d'accueil
- Récents : une collection prédéfinie, remplie automatiquement avec les fichiers et dossiers créés, modifiés, renommés ou déplacés ces 7 derniers jours, affichée sur la page d'accueil
- Favoris : une collection prédéfinie, sans nombre limite de fichiers ou dossiers, affichée sur la page d'accueil

## Contenu du seed

- 5 fichiers
- 5 dossiers
- 5 collections : "Récents" et "Favoris" sont spéciales (ni renommables ni supprimables) et 3 collections classiques
> "Favoris" contient 2 fichiers et 1 dossier ; "Récents" est calculée à partir des versions
- 10 versions, pour que plusieurs versions soient liées à un même fichier ou dossier
- 2 fichiers et 2 dossiers épinglés


