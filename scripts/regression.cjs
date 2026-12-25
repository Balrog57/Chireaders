const assert = require('node:assert/strict');
const babel = require('@babel/core');
const { test } = require('node:test');

function load(file, imports = {}) {
    const { code } = babel.transformFileSync(file, {
        babelrc: false, configFile: false,
        plugins: ['@babel/plugin-transform-modules-commonjs'],
    });
    const output = {};
    new Function('exports', 'require', code)(output, name => imports[name] || require(name));
    return output;
}

test('recherche exacte avant approximative, termes courts stricts', () => {
    const { searchBooks } = load('src/utils/search.js');
    const books = ['Super Gène', 'Super Genre', 'La Tour'].map(title => ({ title }));
    for (const word of ['supr', 'supeer', 'suprr', 'suepr']) {
        assert.equal(searchBooks(books, [word, 'gene'])[0], books[0]);
    }
    assert.equal(searchBooks(books, ['genre'])[0], books[1]);
    assert.deepEqual(searchBooks(books, ['xyz']), []);
});

test('sauvegarde UTF-8 raccourcie, écritures successives et ancienne fin résiduelle', async () => {
    let file = Buffer.alloc(0);
    const saf = {
        readDirectoryAsync: async () => ['test/chireaders_backup.json'],
        readAsStringAsync: async () => file.toString(),
        writeAsStringAsync: async (_, text) => {
            const bytes = Buffer.from(text);
            file = Buffer.concat([bytes, file.subarray(bytes.length)]);
        },
    };
    const { default: service, parseBackup } = load('src/services/BackupService.js', {
        '@react-native-async-storage/async-storage': { getItem: async () => 'test' },
        'expo-file-system/legacy': { StorageAccessFramework: saf },
        'react-native': {},
        '../utils/FileHelper.mjs': load('src/utils/FileHelper.mjs'),
    });
    const long = { favorites: [{ title: '中文 📚 } " é'.repeat(100) }] };
    const short = { favorites: [], readChapters: {} };
    assert.deepEqual(await Promise.all([service.autoBackup(long), service.autoBackup(short)]), [true, true]);
    assert.deepEqual(JSON.parse(file.toString()), short);
    assert.deepEqual(await service.restoreFromBackup(), short);
    assert.deepEqual(parseBackup(JSON.stringify(long) + '5} ancienne fin'), long);
    for (const invalid of ['{"favorites":[', '{}', '{"favorites":3}', '{"favorites": [}']) {
        assert.equal(parseBackup(invalid), null);
    }
});

test('notification unique, référence absente, permissions et changements pendant le téléchargement', async () => {
    let task, duringFetch, granted = true;
    const values = new Map();
    const alerts = [];
    const fav = { url: 'roman', dateAdded: 1, latestKnownChapterUrl: 'a' };
    const save = (...items) => values.set('favorites', JSON.stringify(items));
    const chapters = [{ url: 'a' }, { url: 'b' }];
    load('src/services/BackgroundNotificationTask.js', {
        '@react-native-async-storage/async-storage': {
            getItem: async key => values.get(key),
            setItem: async (key, value) => values.set(key, value),
        },
        'expo-task-manager': { defineTask: (_, handler) => { task = handler; } },
        'expo-constants': {},
        'expo-background-fetch': { BackgroundFetchResult: { NewData: 1, NoData: 0, Failed: -1 } },
        'expo-notifications': {
            setNotificationHandler() {},
            getPermissionsAsync: async () => ({ granted }),
            scheduleNotificationAsync: async item => alerts.push(item),
        },
        './ChiReadsScraper': { getNovelDetails: async () => { duringFetch?.(); return { chapters }; } },
    });
    for (const changed of [[], [{ ...fav, notificationsEnabled: false }], [{ ...fav, dateAdded: 2 }]]) {
        save(fav);
        duringFetch = () => save(...changed);
        assert.equal(await task(), 0);
        assert.deepEqual(JSON.parse(values.get('favorites')), changed);
    }
    duringFetch = null;
    save({ ...fav, latestKnownChapterUrl: null });
    assert.equal(await task(), 0);
    assert.equal(await task(), 0);
    chapters.push({ url: 'c', title: 'Trois' });
    granted = false;
    assert.equal(await task(), 0);
    assert.equal(alerts.length, 0);
    granted = true;
    await Promise.all([task(), task()]);
    assert.equal(await task(), 0);
    assert.equal(alerts.length, 1);
    assert.match(alerts[0].content.body, /Trois/);
    save({ ...fav, dateAdded: 3 });
    assert.equal(await task(), 1);
    assert.equal(alerts.length, 2);
    chapters.pop();
    assert.equal(await task(), 0);
});
