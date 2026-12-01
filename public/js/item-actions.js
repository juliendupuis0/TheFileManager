import {
    getCurrentDirectoryId,
    getItemNameValidationError,
    loadDirectory,
} from './directory-data.js';

export function initializeItemActions({
    container,
    itemsGrid,
    foldersList,
    filesList,
    versionItemName,
    versionItemType,
    versionDetailsLink,
    versionState,
    versionsList,
    contextMenu,
    createFolderDialog,
    createFolderForm,
    createFolderName,
    createFolderError,
    deleteConfirmationDialog,
    deleteConfirmationTitle,
    deleteConfirmationMessage,
    deleteConfirmationButton,
    status,
}, navigateIntoFolder) {
    let versionRequestId = 0;
    let editingItem = null;
    let editingEditor = null;
    let editingInput = null;
    let contextMenuTarget = null;
    let deleteTarget = null;
    const createFolderAction = contextMenu.querySelector('[data-context-action="create-folder"]');
    const renameAction = contextMenu.querySelector('[data-context-action="rename"]');
    const downloadAction = contextMenu.querySelector('[data-context-action="download"]');
    const deleteAction = contextMenu.querySelector('[data-context-action="delete"]');

    function hideInlineRename() {
        if (editingItem) {
            editingItem.hidden = false;
            if (editingEditor) editingEditor.hidden = true;
        }
        editingItem = null;
        editingEditor = null;
        editingInput = null;
    }

    async function openProperties(button) {
        hideInlineRename();
        document.querySelectorAll('[data-item-type]').forEach((itemButton) => {
            const selected = itemButton === button;
            itemButton.setAttribute('aria-pressed', String(selected));
            itemButton.closest('li').dataset.selected = String(selected);
        });
        versionItemName.textContent = button.dataset.itemName;
        versionItemType.textContent = button.dataset.itemType === 'folder' ? 'Dossier' : 'Fichier';
        versionDetailsLink.href = `/details/${encodeURIComponent(button.dataset.itemType)}/${encodeURIComponent(button.dataset.itemId)}`;
        versionDetailsLink.hidden = false;
        versionState.textContent = 'Chargement des versions…';
        versionsList.replaceChildren();

        const requestId = ++versionRequestId;
        const versionsUrl = new URL('/items/versions', window.location.origin);
        versionsUrl.searchParams.set('id', button.dataset.itemId);
        versionsUrl.searchParams.set('type', button.dataset.itemType);

        try {
            const response = await fetch(versionsUrl);
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.message || `Échec de la requête (${response.status})`);
            }
            if (requestId !== versionRequestId) return;

            if (!Array.isArray(result.data) || result.data.length === 0) {
                versionState.textContent = 'Aucune version enregistrée.';
                return;
            }

            versionState.textContent = '';
            versionsList.replaceChildren(...result.data.map((version) => {
                const item = document.createElement('li');
                item.className = 'rounded-lg border border-slate-200 bg-white px-3 py-2';

                const label = {
                    creation: 'Création',
                    modification: 'Modification',
                    renommage: 'Renommage',
                    deplacement: 'Déplacement',
                }[version.type] || version.type;
                const action = document.createElement('span');
                action.className = 'block font-medium text-slate-800';
                action.textContent = label;

                const date = new Date(version.date);
                const time = document.createElement('time');
                time.className = 'mt-1 block text-xs text-slate-500';
                if (!Number.isNaN(date.getTime())) {
                    time.dateTime = date.toISOString();
                    time.textContent = date.toLocaleString('fr-FR');
                } else {
                    time.textContent = 'Date indisponible';
                }

                item.append(action, time);
                return item;
            }));
        } catch (error) {
            if (requestId !== versionRequestId) return;
            console.error('Failed to fetch item versions:', error);
            versionState.textContent = error.message || 'Impossible de charger les versions.';
        }
    }

    function clearVersionSelection() {
        versionRequestId += 1;
        hideInlineRename();
        document.querySelectorAll('[data-item-type]').forEach((button) => {
            button.setAttribute('aria-pressed', 'false');
            button.closest('li').dataset.selected = 'false';
        });
        versionItemName.textContent = 'Sélectionnez un élément';
        versionItemType.textContent = '';
        versionDetailsLink.hidden = true;
        versionState.textContent = 'Sélectionnez un dossier ou un fichier pour afficher ses propriétés.';
        versionsList.replaceChildren();
    }

    function startInlineRename(button) {
        hideInlineRename();
        editingItem = button;
        editingEditor = button.closest('li').querySelector('[data-grid-rename-editor]');
        editingInput = editingEditor.querySelector('[data-grid-rename-input]');
        button.hidden = true;
        editingEditor.hidden = false;
        editingInput.value = button.dataset.itemName;
        editingInput.focus();

        const baseNameLength = button.dataset.itemBaseName.length;
        if (baseNameLength < editingInput.value.length) {
            editingInput.setSelectionRange(0, baseNameLength);
        } else {
            editingInput.select();
        }
    }

    async function saveInlineRename() {
        const button = editingItem;
        const input = editingInput;
        if (!button || !input) return;

        const name = input.value.trim();
        const type = button.dataset.itemType;
        const validationError = getItemNameValidationError(name, type);
        if (validationError) {
            status.textContent = validationError;
            return;
        }

        if (name === button.dataset.itemName) {
            hideInlineRename();
            return;
        }

        try {
            const response = await fetch('/items/rename', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    id: button.dataset.itemId,
                    type,
                    name,
                }),
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.message || `Échec de la requête (${response.status})`);
            }

            const itemId = button.dataset.itemId;
            hideInlineRename();
            status.textContent = 'Élément renommé avec succès.';
            await loadDirectory();
            const updatedButton = Array.from(document.querySelectorAll('[data-item-type]'))
                .find((itemButton) => itemButton.dataset.itemId === itemId && itemButton.dataset.itemType === type);
            if (updatedButton) await openProperties(updatedButton);
        } catch (error) {
            console.error('Failed to rename item:', error);
            status.textContent = error.message;
        }
    }

    function openDeleteDialog(button) {
        const type = button.dataset.itemType;
        const name = button.dataset.itemName;
        deleteTarget = button;
        deleteConfirmationTitle.textContent = type === 'folder'
            ? 'Supprimer ce dossier ?'
            : 'Supprimer ce fichier ?';
        deleteConfirmationMessage.textContent = type === 'folder'
            ? `« ${name} » et tout son contenu seront supprimés définitivement, y compris les fichiers stockés.`
            : `« ${name} » sera supprimé définitivement, y compris du stockage.`;
        deleteConfirmationDialog.showModal();
    }

    async function deleteItem() {
        const button = deleteTarget;
        if (!button) return;
        const type = button.dataset.itemType;
        deleteTarget = null;
        deleteConfirmationDialog.close();

        try {
            const response = await fetch('/items/delete', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: button.dataset.itemId, type }),
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.message || `Échec de la requête (${response.status})`);
            }

            clearVersionSelection();
            status.textContent = result.message;
            await loadDirectory();
        } catch (error) {
            console.error('Failed to delete item:', error);
            status.textContent = error.message;
        }
    }

    async function moveGridItem(item, parentId) {
        if (item.type === 'folder' && Number(item.id) === parentId) {
            status.textContent = 'Aucun changement.';
            return;
        }

        try {
            const response = await fetch('/items/move', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...item, parentId }),
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.message || `Échec de la requête (${response.status})`);
            }

            if (!result.data?.moved) {
                status.textContent = result.message;
                return;
            }

            status.textContent = result.message;
            clearVersionSelection();
            await loadDirectory();
        } catch (error) {
            console.error('Failed to move item:', error);
            status.textContent = error.message;
        }
    }

    function downloadItem(button) {
        const downloadUrl = new URL('/storage/download', window.location.origin);
        downloadUrl.searchParams.set('id', button.dataset.itemId);

        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = button.dataset.itemName;
        document.body.append(link);
        link.click();
        link.remove();
        status.textContent = `Téléchargement de « ${button.dataset.itemName} » en cours.`;
    }

    function hideContextMenu() {
        contextMenu.hidden = true;
        contextMenuTarget = null;
    }

    function showContextMenu(event, target) {
        contextMenuTarget = target;
        createFolderAction.hidden = Boolean(target);
        renameAction.hidden = !target;
        downloadAction.hidden = target?.dataset.itemType !== 'file';
        deleteAction.hidden = !target;
        contextMenu.hidden = false;
        const bounds = contextMenu.getBoundingClientRect();
        const left = Math.min(event.clientX, window.innerWidth - bounds.width - 8);
        const top = Math.min(event.clientY, window.innerHeight - bounds.height - 8);
        contextMenu.style.left = `${Math.max(8, left)}px`;
        contextMenu.style.top = `${Math.max(8, top)}px`;
    }

    function openCreateFolderDialog() {
        hideContextMenu();
        createFolderError.textContent = '';
        createFolderName.value = '';
        createFolderDialog.showModal();
        createFolderName.focus();
    }

    async function createFolder(event) {
        event.preventDefault();
        const name = createFolderName.value.trim();
        const validationError = getItemNameValidationError(name, 'folder');
        if (validationError) {
            createFolderError.textContent = validationError;
            return;
        }

        const currentDirectoryId = getCurrentDirectoryId();
        const parentId = currentDirectoryId ? Number(currentDirectoryId) : null;
        try {
            const response = await fetch('/items/folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, parentId }),
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.message || `Échec de la requête (${response.status})`);
            }

            createFolderDialog.close();
            status.textContent = result.message;
            await loadDirectory();
        } catch (error) {
            console.error('Failed to create folder:', error);
            createFolderError.textContent = error.message || 'Impossible de créer le dossier.';
        }
    }

    itemsGrid.addEventListener('click', (event) => {
        if (event.target.closest('[data-grid-rename-cancel]')) hideInlineRename();
    });

    itemsGrid.addEventListener('keydown', (event) => {
        if (!event.target.matches('[data-grid-rename-input]')) return;
        if (event.key === 'Enter') {
            event.preventDefault();
            saveInlineRename();
        } else if (event.key === 'Escape') {
            hideInlineRename();
        }
    });

    container.addEventListener('contextmenu', (event) => {
        const button = event.target.closest('[data-item-type]');
        event.preventDefault();
        if (button) openProperties(button);
        showContextMenu(event, button);
    });

    contextMenu.addEventListener('click', async (event) => {
        const action = event.target.closest('[data-context-action]');
        if (!action) return;

        const target = contextMenuTarget;
        hideContextMenu();
        if (action.dataset.contextAction === 'create-folder') {
            openCreateFolderDialog();
        } else if (action.dataset.contextAction === 'rename' && target) {
            startInlineRename(target);
        } else if (action.dataset.contextAction === 'download' && target?.dataset.itemType === 'file') {
            downloadItem(target);
        } else if (action.dataset.contextAction === 'delete' && target) {
            openDeleteDialog(target);
        }
    });

    createFolderForm.addEventListener('submit', createFolder);
    createFolderForm.querySelector('[data-create-folder-cancel]').addEventListener('click', () => {
        createFolderDialog.close();
    });
    deleteConfirmationButton.addEventListener('click', deleteItem);
    deleteConfirmationDialog.querySelector('[data-delete-cancel]').addEventListener('click', () => {
        deleteTarget = null;
        deleteConfirmationDialog.close();
    });
    deleteConfirmationDialog.addEventListener('close', () => {
        deleteTarget = null;
    });

    document.addEventListener('click', (event) => {
        if (!contextMenu.contains(event.target)) hideContextMenu();
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') hideContextMenu();
    });

    window.addEventListener('resize', hideContextMenu);

    foldersList.addEventListener('click', (event) => {
        const button = event.target.closest('[data-item-type="folder"]');
        if (!button) return;
        if (event.detail > 1) return;
        openProperties(button);
    });

    foldersList.addEventListener('dblclick', (event) => {
        const button = event.target.closest('[data-item-type="folder"]');
        if (!button) return;

        event.preventDefault();
        navigateIntoFolder(button.closest('[data-directory-id]').dataset.directoryId);
    });

    filesList.addEventListener('click', (event) => {
        const button = event.target.closest('[data-item-type="file"]');
        if (button) openProperties(button);
    });

    return { moveGridItem };
}
