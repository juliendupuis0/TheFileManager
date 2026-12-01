import { uploadDroppedFiles } from './directory-data.js';

const ITEM_DRAG_TYPE = 'application/x-thefilemanager-item';

function hasInternalItem(event) {
    return Array.from(event.dataTransfer.types).includes(ITEM_DRAG_TYPE);
}

function readDraggedItem(dataTransfer, status) {
    try {
        const item = JSON.parse(dataTransfer.getData(ITEM_DRAG_TYPE));
        const id = Number(item.id);
        if (!Number.isInteger(id) || id <= 0 || !['file', 'folder'].includes(item.type)) {
            throw new Error('Données de déplacement invalides.');
        }
        return { id, type: item.type };
    } catch (error) {
        console.error('Failed to read dragged item:', error);
        status.textContent = 'Impossible de déplacer cet élément.';
        return null;
    }
}

export function initializeDragAndDrop({
    itemsGrid,
    foldersList,
    container,
    status,
    moveGridItem,
}) {
    itemsGrid.addEventListener('dragstart', (event) => {
        const button = event.target.closest('[data-item-type]');
        if (!button) return;

        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData(ITEM_DRAG_TYPE, JSON.stringify({
            id: button.dataset.itemId,
            type: button.dataset.itemType,
        }));
        button.closest('li').dataset.dragging = 'true';
    });

    itemsGrid.addEventListener('dragend', (event) => {
        const button = event.target.closest('[data-item-type]');
        if (button) button.closest('li').dataset.dragging = 'false';

        document.querySelectorAll('[data-drop-target="true"]').forEach((target) => {
            target.dataset.dropTarget = 'false';
        });
    });

    foldersList.addEventListener('dragover', (event) => {
        const backTarget = event.target.closest('#back-folder');
        const internalItem = hasInternalItem(event);
        if (backTarget) {
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = internalItem ? 'move' : 'none';
            backTarget.dataset.dropTarget = String(internalItem);
            return;
        }

        const folderTarget = event.target.closest('[data-directory-id]');
        if (!folderTarget || (!internalItem && !event.dataTransfer.types.includes('Files'))) return;

        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = internalItem ? 'move' : 'copy';
        container.dataset.dragging = 'false';
        folderTarget.dataset.dropTarget = String(internalItem);
        folderTarget.dataset.dragging = String(!internalItem);
    });

    foldersList.addEventListener('dragleave', (event) => {
        const backTarget = event.target.closest('#back-folder');
        if (backTarget && !backTarget.contains(event.relatedTarget)) {
            backTarget.dataset.dropTarget = 'false';
        }

        const folderTarget = event.target.closest('[data-directory-id]');
        if (!folderTarget || folderTarget.contains(event.relatedTarget)) return;
        folderTarget.dataset.dragging = 'false';
        folderTarget.dataset.dropTarget = 'false';
    });

    foldersList.addEventListener('drop', (event) => {
        const backTarget = event.target.closest('#back-folder');
        if (backTarget) {
            event.preventDefault();
            event.stopPropagation();
            backTarget.dataset.dropTarget = 'false';

            if (hasInternalItem(event)) {
                const item = readDraggedItem(event.dataTransfer, status);
                if (item) {
                    const parentId = backTarget.dataset.parentId
                        ? Number(backTarget.dataset.parentId)
                        : null;
                    moveGridItem(item, parentId);
                }
            }
            return;
        }

        const folderTarget = event.target.closest('[data-directory-id]');
        if (!folderTarget) return;

        event.preventDefault();
        event.stopPropagation();
        folderTarget.dataset.dragging = 'false';
        folderTarget.dataset.dropTarget = 'false';

        if (hasInternalItem(event)) {
            const item = readDraggedItem(event.dataTransfer, status);
            if (item) moveGridItem(item, Number(folderTarget.dataset.directoryId));
            return;
        }

        const files = Array.from(event.dataTransfer.files);
        if (files.length > 0) uploadDroppedFiles(files, folderTarget);
    });

    container.addEventListener('dragover', (event) => {
        if (hasInternalItem(event) || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        container.dataset.dragging = 'true';
    });

    container.addEventListener('dragleave', (event) => {
        if (!container.contains(event.relatedTarget)) {
            container.dataset.dragging = 'false';
        }
    });

    container.addEventListener('drop', (event) => {
        if (hasInternalItem(event)) return;
        event.preventDefault();
        container.dataset.dragging = 'false';
        const files = Array.from(event.dataTransfer.files);
        if (files.length > 0) uploadDroppedFiles(files);
    });
}
