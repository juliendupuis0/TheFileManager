// Page de détail d'un fichier ou d'un dossier : favoris, épingle et collections.
// Après chaque action réussie, on recharge la page pour afficher l'état à jour.

async function sendRequest(url, method, body) {
    const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(result.message || `Échec de la requête (${response.status})`);
    }
    return result;
}

function initializeDetailsPage() {
    const page = document.getElementById('details-page');
    const status = document.getElementById('details-status');
    if (!page || !status) return;

    const item = {
        id: Number(page.dataset.itemId),
        type: page.dataset.itemType,
    };
    const favorisId = Number(page.dataset.favorisId);

    async function run(button, action) {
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

    const addToCollection = (collectionId) =>
        sendRequest('/items/collections', 'POST', { ...item, collectionId });
    const removeFromCollection = (collectionId) =>
        sendRequest('/items/collections', 'DELETE', { ...item, collectionId });

    page.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action]');
        if (!button) return;
        const isActive = button.dataset.active === 'true';

        if (button.dataset.action === 'toggle-favorite') {
            run(button, () => (isActive ? removeFromCollection(favorisId) : addToCollection(favorisId)));
        } else if (button.dataset.action === 'toggle-pin') {
            run(button, () => sendRequest('/items/pin', 'PATCH', { ...item, pinned: !isActive }));
        } else if (button.dataset.action === 'remove-collection') {
            run(button, () => removeFromCollection(Number(button.dataset.collectionId)));
        }
    });

    const addForm = document.getElementById('add-collection-form');
    addForm?.addEventListener('submit', (event) => {
        event.preventDefault();
        const collectionId = Number(addForm.elements.collectionId.value);
        if (!collectionId) return;
        run(addForm.querySelector('button[type="submit"]'), () => addToCollection(collectionId));
    });
}

document.addEventListener('DOMContentLoaded', initializeDetailsPage);
