// Une insertion, suppression, substitution ou inversion de lettres voisines.
function oneEdit(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    if (a.length > b.length) return oneEdit(b, a);
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
    return a.slice(i + 1) === b.slice(i + 1) ||
        (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function searchBooks(books, terms) {
    const exact = [];
    const similar = [];
    for (const book of books) {
        const title = book._normalizedTitle || book.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        const missing = terms.filter(term => !title.includes(term));
        if (!missing.length) {
            exact.push(book);
        } else {
            const words = title.split(/[\s|｜.,!?():’'_-]+/);
            if (missing.every(term => term.length >= 4 && words.some(word => oneEdit(term, word)))) {
                similar.push(book);
            }
        }
    }
    return exact.concat(similar);
}
