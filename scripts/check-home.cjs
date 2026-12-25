const assert = require('node:assert/strict');
const babel = require('@babel/core');
const fs = require('node:fs');

// Exécuter le scraper de l'application avec une réponse HTTP contrôlée.
function load(file, imports = {}) {
    const { code } = babel.transformFileSync(file, {
        babelrc: false, configFile: false,
        plugins: ['@babel/plugin-transform-modules-commonjs'],
    });
    const output = {};
    new Function('exports', 'require', code)(output, name => imports[name] || require(name));
    return output;
}

const card = (name, compact = false) => {
    const cls = compact ? 'recommended-list' : 'news-list';
    const link = '<a href="/category/original/' + encodeURIComponent(name) + '/">' + name + '</a>';
    return '<div class="title"><b>' + name + '</b></div><div class="' + cls +
        '"><ul><li><div class="' + cls + (compact ? '-txt">' + link : '-tit"><h5>' + link + '</h5>') +
        '</div></li></ul></div>';
};

async function test() {
    const data = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') :
        '<div>' + card('Original') + card('Populaire', true) + card('Recommandé') +
        card('Evasion') + card('Nouvelle Parution') + card('En Vedette', true) + '</div>';
    const scraper = load('src/services/ChiReadsScraper.js', {
        '../utils/URLDetector': load('src/utils/URLDetector.js'),
        axios: { create: () => ({ get: async () => ({ data }) }) },
    }).default;
    const home = await scraper.getHome();
    const $ = require('react-native-cheerio').load(data);
    for (const [key, label] of Object.entries({
        featured: 'En Vedette', popular: 'Populaire',
        recommended: 'Recommandé', newReleases: 'Nouvelle Parution',
    })) {
        const urls = [];
        $('b').each((i, el) => {
            if ($(el).text().trim() !== label) return;
            $(el).parent().next().find('li').each((j, li) => {
                urls.push(new URL($(li).find('a').first().attr('href'), 'https://chireads.com').href);
            });
        });
        assert.ok(urls.length, label);
        assert.deepEqual(home[key].map(book => book.url), urls);
        console.log(label, urls.length);
    }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
