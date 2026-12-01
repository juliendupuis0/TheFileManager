export function getCurrentDirectoryId() {
    const pathSegments = window.location.pathname.split('/').filter(Boolean);
    return pathSegments[0] === 'folder'
        ? decodeURIComponent(pathSegments[1] || '')
        : null;
}

function createGridRenameEditor() {
    const editor = document.createElement('div');
    editor.hidden = true;
    editor.dataset.gridRenameEditor = 'true';
    editor.className = 'flex min-w-0 flex-1 items-center gap-1 px-2';

    const input = document.createElement('input');
    input.type = 'text';
    input.dataset.gridRenameInput = 'true';
    input.setAttribute('aria-label', 'Nouveau nom');
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.className = 'min-w-0 flex-1 border-b border-blue-500 bg-transparent text-sm font-medium text-slate-900 outline-none';

    const cancelButton = document.createElement('button');
    cancelButton.type = 'button';
    cancelButton.dataset.gridRenameCancel = 'true';
    cancelButton.setAttribute('aria-label', 'Annuler le renommage');
    cancelButton.title = 'Annuler le renommage';
    cancelButton.className = 'shrink-0 rounded-md p-1.5 text-slate-500 hover:bg-slate-100';

    const cancelIcon = document.createElement('i');
    cancelIcon.className = 'ph ph-x';
    cancelIcon.setAttribute('aria-hidden', 'true');
    cancelButton.append(cancelIcon);

    editor.append(input, cancelButton);
    return editor;
}

export function getItemNameValidationError(name, type) {
    if (!name) return 'Le nom ne peut pas être vide.';
    if (name.length > 255) return 'Le nom doit contenir 255 caractères ou moins.';
    if (name === '.' || name === '..') return 'Les noms « . » et « .. » ne sont pas autorisés.';
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) {
        return 'Le nom contient des caractères incompatibles avec certains systèmes d’exploitation.';
    }
    if (/[ .]$/.test(name)) {
        return 'Le nom ne peut pas se terminer par un espace ou un point.';
    }

    if (type === 'file' && name.lastIndexOf('.') === 0) {
        return 'Saisissez un nom de fichier avant l’extension.';
    }

    const deviceName = name.split('.')[0].replace(/[ .]+$/, '');
    if (/^(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/i.test(deviceName)) {
        return 'Ce nom est réservé par Windows et ne peut pas être utilisé.';
    }

    return '';
}

export async function loadDirectory() {
    const foldersList = document.getElementById('folders-list');
    const filesList = document.getElementById('files-list');
    const backFolder = document.getElementById('back-folder');

    if (!foldersList || !filesList || !backFolder) return;

    try {
        const directoryId = getCurrentDirectoryId();
        backFolder.hidden = !directoryId;
        const fetchUrl = new URL('/storage/fetch', window.location.origin);
        if (directoryId) fetchUrl.searchParams.set('id', directoryId);

        const response = await fetch(fetchUrl);
        if (!response.ok) {
            throw new Error(`Échec de la requête (${response.status})`);
        }

        const { data } = await response.json();
        backFolder.dataset.parentId = data.parentId == null ? '' : String(data.parentId);

        const folderItems = data.directories.map((folder) => {
            const item = document.createElement('li');
            item.dataset.directoryId = folder.id;
            item.dataset.dragging = 'false';
            item.dataset.dropTarget = 'false';
            item.dataset.selected = 'false';
            item.className = 'flex min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-blue-300 hover:shadow-sm data-[dragging=true]:border-blue-600 data-[dragging=true]:bg-blue-50 data-[drop-target=true]:border-blue-500 data-[drop-target=true]:bg-blue-50 data-[selected=true]:border-blue-500 data-[selected=true]:bg-blue-50';

            const button = document.createElement('button');
            button.type = 'button';
            button.draggable = true;
            button.dataset.itemType = 'folder';
            button.dataset.itemId = folder.id;
            button.dataset.itemName = folder.name;
            button.dataset.itemBaseName = folder.name;
            button.dataset.itemExtension = '';
            button.setAttribute('aria-pressed', 'false');
            button.className = 'flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left text-slate-800';

            const icon = document.createElement('span');
            icon.className = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-xs font-bold text-amber-700';
            icon.textContent = 'DOS';

            const name = document.createElement('span');
            name.className = 'min-w-0 flex-1 truncate text-sm font-medium';
            name.textContent = folder.name;

            button.append(icon, name);
            item.append(button, createGridRenameEditor());
            return item;
        });
        foldersList.replaceChildren(backFolder, ...folderItems);

        const fileItems = data.files.map((file) => {
            const item = document.createElement('li');
            item.dataset.fileId = file.id;
            item.dataset.dropTarget = 'false';
            item.dataset.selected = 'false';
            item.className = 'flex min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-slate-300 hover:shadow-sm data-[dragging=true]:border-blue-600 data-[dragging=true]:bg-blue-50 data-[selected=true]:border-blue-500 data-[selected=true]:bg-blue-50';

            const button = document.createElement('button');
            button.type = 'button';
            button.draggable = true;
            button.dataset.itemType = 'file';
            button.dataset.itemId = file.id;
            button.dataset.itemName = file.extension ? `${file.name}.${file.extension}` : file.name;
            button.dataset.itemBaseName = file.name;
            button.dataset.itemExtension = file.extension;
            button.setAttribute('aria-pressed', 'false');
            button.className = 'flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left text-slate-800';

            const icon = document.createElement('span');
            icon.className = 'flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 px-1 text-[0.65rem] font-bold uppercase text-slate-600';
            icon.textContent = file.extension || 'FICH';

            const name = document.createElement('span');
            name.className = 'min-w-0 flex-1 truncate text-sm font-medium';
            name.textContent = button.dataset.itemName;

            button.append(icon, name);
            item.append(button, createGridRenameEditor());
            return item;
        });
        filesList.replaceChildren(...fileItems);
    } catch (error) {
        console.error('Failed to fetch files and folders:', error);
    }
}

export async function uploadDroppedFiles(files, targetFolder = null) {
    const status = document.getElementById('upload-status');
    const directoryId = targetFolder
        ? targetFolder.dataset.directoryId
        : getCurrentDirectoryId();
    let uploadedCount = 0;
    const fileCount = (count) => `${count} fichier${count === 1 ? '' : 's'}`;
    status.textContent = `Importation de ${fileCount(files.length)} en cours…`;

    try {
        for (const file of files) {
            const formData = new FormData();
            formData.append('files', file);
            if (directoryId) formData.append('directoryId', directoryId);

            const response = await fetch('/storage/upload', {
                method: 'POST',
                body: formData,
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(`Échec de l’import de ${file.name} : ${result.message || `Échec de la requête (${response.status})`}`);
            }

            uploadedCount += 1;
        }

        status.textContent = `${fileCount(uploadedCount)} importé${uploadedCount === 1 ? '' : 's'} avec succès.`;
    } catch (error) {
        console.error('Failed to upload dropped files:', error);
        status.textContent = `Importation partielle : ${fileCount(uploadedCount)} importé${uploadedCount === 1 ? '' : 's'} sur ${fileCount(files.length)}. ${error.message}`;
    } finally {
        if (uploadedCount > 0) await loadDirectory();
    }
}
