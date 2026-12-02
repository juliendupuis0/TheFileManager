import { loadDirectory } from './directory-data.js';
import { initializeDragAndDrop } from './drag-and-drop.js';
import { initializeItemActions } from './item-actions.js';

function navigateIntoFolder(folderId) {
    window.location.assign(`/folder/${encodeURIComponent(folderId)}`);
}

function initializeDirectoryPage() {
    const elements = {
        container: document.getElementById('folder-container'),
        foldersList: document.getElementById('folders-list'),
        filesList: document.getElementById('files-list'),
        itemsGrid: document.getElementById('items-grid'),
        backFolder: document.getElementById('back-folder'),
        backButton: document.getElementById('back-button'),
        createFolderDialog: document.getElementById('create-folder-dialog'),
        createFolderForm: document.getElementById('create-folder-form'),
        createFolderName: document.getElementById('create-folder-name'),
        createFolderError: document.getElementById('create-folder-error'),
        deleteConfirmationDialog: document.getElementById('delete-confirmation-dialog'),
        deleteConfirmationTitle: document.getElementById('delete-confirmation-title'),
        deleteConfirmationMessage: document.getElementById('delete-confirmation-message'),
        deleteConfirmationButton: document.getElementById('delete-confirmation-button'),
        versionItemName: document.getElementById('version-item-name'),
        versionItemType: document.getElementById('version-item-type'),
        versionDetailsLink: document.getElementById('version-details-link'),
        versionState: document.getElementById('version-state'),
        versionsList: document.getElementById('versions-list'),
        contextMenu: document.getElementById('item-context-menu'),
        status: document.getElementById('upload-status'),
    };

    if (Object.values(elements).some((element) => !element)) return;

    const { moveGridItem } = initializeItemActions(elements, navigateIntoFolder);
    initializeDragAndDrop({ ...elements, moveGridItem });

    elements.backButton.addEventListener('dblclick', () => {
        const parentId = elements.backFolder.dataset.parentId;
        window.location.assign(parentId ? `/folder/${encodeURIComponent(parentId)}` : '/');
    });

    loadDirectory();
}

document.addEventListener('DOMContentLoaded', initializeDirectoryPage);
