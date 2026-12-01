// Pages /collections (créer, renommer, supprimer) et /collections/:id (retirer un élément).
// Après chaque action réussie, on recharge la page pour afficher l'état à jour.

async function sendRequest(url, method, body) {
    const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(result.message || `Échec de la requête (${response.status})`);
    }
    return result;
}

async function run(status, button, action) {
    if (button) button.disabled = true;
    status.textContent = '';
    try {
        await action();
        window.location.reload();
    } catch (error) {
        console.error(error);
        status.textContent = error.message;
        if (button) button.disabled = false;
    }
}

function showRenameForm(card, visible) {
    const view = card.querySelector('[data-view]');
    const form = card.querySelector('[data-rename-form]');
    view.hidden = visible;
    form.hidden = !visible;
    if (visible) {
        form.elements.name.focus();
        form.elements.name.select();
    }
}

function initializeCollectionsList(page) {
    const status = document.getElementById('collections-status');
    const createForm = document.getElementById('create-collection-form');

    createForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const name = createForm.elements.name.value.trim();
        run(status, createForm.querySelector('button[type="submit"]'),
            () => sendRequest('/collections', 'POST', { name }));
    });

    page.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action]');
        if (!button) return;
        const card = button.closest('[data-collection-id]');
        const id = card?.dataset.collectionId;

        if (button.dataset.action === 'start-rename') {
            showRenameForm(card, true);
        } else if (button.dataset.action === 'cancel-rename') {
            showRenameForm(card, false);
        } else if (button.dataset.action === 'delete') {
            const confirmed = window.confirm(
                `Supprimer la collection « ${button.dataset.name} » ?\nLes fichiers et dossiers qu’elle contient ne sont pas supprimés.`,
            );
            if (confirmed) {
                run(status, button, () => sendRequest(`/collections/${encodeURIComponent(id)}`, 'DELETE'));
            }
        }
    });

    page.addEventListener('submit', (event) => {
        const form = event.target.closest('[data-rename-form]');
        if (!form) return;
        event.preventDefault();
        const id = form.closest('[data-collection-id]').dataset.collectionId;
        const name = form.elements.name.value.trim();
        run(status, form.querySelector('button[type="submit"]'),
            () => sendRequest(`/collections/${encodeURIComponent(id)}`, 'PATCH', { name }));
    });

    page.addEventListener('keydown', (event) => {
        const form = event.target.closest('[data-rename-form]');
        if (form && event.key === 'Escape') showRenameForm(form.closest('[data-collection-id]'), false);
    });
}

function initializeCollectionContent(page) {
    const status = document.getElementById('collection-status');
    const collectionId = Number(page.dataset.collectionId);

    page.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action="remove-item"]');
        if (!button) return;
        run(status, button, () => sendRequest('/items/collections', 'DELETE', {
            id: Number(button.dataset.itemId),
            type: button.dataset.itemType,
            collectionId,
        }));
    });
}

document.addEventListener('DOMContentLoaded', () => {
    const listPage = document.getElementById('collections-page');
    const contentPage = document.getElementById('collection-page');
    if (listPage) initializeCollectionsList(listPage);
    if (contentPage) initializeCollectionContent(contentPage);
});
