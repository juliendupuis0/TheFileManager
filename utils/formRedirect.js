function getReturnPath(value) {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
        return '/';
    }

    const url = new URL(value, 'http://localhost');
    if (url.origin !== 'http://localhost') return '/';
    return `${url.pathname}${url.search}${url.hash}`;
}

function redirectWithMessage(res, returnTo, key, message) {
    const target = new URL(getReturnPath(returnTo), 'http://localhost');
    target.searchParams.set(key, message);
    return res.redirect(303, `${target.pathname}${target.search}${target.hash}`);
}

module.exports = { redirectWithMessage };
