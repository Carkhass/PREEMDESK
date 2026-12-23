import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFacts, dayFacts, englishFacts, frenchFacts } from '#lib/providers/facts.js';
import { immichPictures, nasaPictures, wallhavenPictures } from '#lib/providers/gallery.js';
import { createGallery } from '#lib/providers/gallery.server.js';
import { parse } from 'yaml';
import { cardInstances, cardSourceErrors, galleryChoices } from '#lib/config/instances.js';
import { parseConfigText } from '#lib/config/parse.js';
import { planSourceEdit } from '#lib/config/sources-file.js';
import factsSource from '#lib/sources/facts.js';
import gallerySource from '#lib/sources/gallery.js';
import { alternate, shardCells } from '#lib/widgets/facts/shard.js';

const HOME = `<h2 id="Lumière_sur"><span></span>Lumière</h2><ul><li>rien</li></ul>
<h2 id="Le_saviez-vous_?" class="x"><span></span>Le saviez-vous ?</h2>
<figure><img src="x.jpg"><figcaption>Une légende</figcaption></figure>
<ul><li>Sur la <a href="/wiki/Lune" title="Lune">Lune</a>, l’<i><b><a href="/wiki/Rover_%C3%A9lectrique" title="Rover &amp; fils">engin</a></b></i> <i>(photo)</i> roule&#160;encore.</li>
<li><figure><figcaption>Vue du port.</figcaption></figure>Un <b><a href="javascript:alert(1)" title="Piège">piège</a></b> &lt;script&gt;.</li></ul>
<div><ul><li><b><a href="/wiki/Archives" title="Archives">Archives</a></b></li></ul></div>`;

test('Culture : les anecdotes de l’accueil français, en texte brut et liens de Wikipédia', () => {
	const facts = frenchFacts(HOME);
	assert.equal(facts.length, 2);
	assert.deepEqual(facts[0], {
		kind: 'dyk',
		title: 'Rover & fils',
		href: 'https://fr.wikipedia.org/wiki/Rover_%C3%A9lectrique',
		text: 'Sur la Lune, l’engin roule encore.'
	});
	assert.equal(facts[1].href, null);
	assert.equal(facts[1].text, 'Un piège .');
	assert.deepEqual(frenchFacts('<p>page refaite</p>'), []);
});

test('Culture : le flux anglais et ce jour-là', () => {
	const [fact] = englishFacts({
		dyk: [
			{
				html: '... that <b><a rel="mw:WikiLink" href="https://en.wikipedia.org/wiki/Moon" title="Moon">it</a></b> <i>(pictured)</i> glows?'
			}
		]
	});
	assert.equal(fact.text, '... that it glows?');
	assert.equal(fact.href, 'https://en.wikipedia.org/wiki/Moon');
	const page = {
		titles: { normalized: 'Transistor' },
		content_urls: { desktop: { page: 'https://evil.example/wiki/x' } }
	};
	const days = dayFacts(
		{
			selected: [
				{ year: 1947, text: 'Le transistor.', pages: [page] },
				{ year: 1482, text: 'un traité.' },
				{ year: -44, text: 'Avant notre ère.' }
			]
		},
		'fr'
	);
	assert.equal(days[0].text, 'Un traité.');
	assert.deepEqual(
		days.map((d) => [d.year, d.title, d.href]),
		[
			[1482, '', null],
			[1947, 'Transistor', null]
		]
	);
});

test('Culture : une des deux lectures peut tomber, pas les deux', async () => {
	const today = { selected: [{ year: 1947, text: 'Le transistor.' }] };
	const half = createFacts(
		{},
		async (url) => {
			if (url.includes('onthisday')) return today;
			throw new Error('panne');
		},
		() => 'fr'
	);
	assert.equal((await half()).items.length, 1);
	const none = createFacts(
		{ lang: 'en' },
		() => Promise.reject(new Error('panne')),
		() => 'fr'
	);
	await assert.rejects(none(), /panne/);
});

test('Une tuile sans adresse d’API ouvre le site de sa source', () => {
	assert.equal(factsSource.site?.({ lang: 'en' }), 'https://en.wikipedia.org');
	assert.equal(gallerySource.site?.({ from: '' }), 'https://wallhaven.cc');
	assert.equal(
		gallerySource.site?.({ from: 'immich', url: 'http://192.0.2.10' }),
		'http://192.0.2.10'
	);
	assert.equal(gallerySource.site?.({ from: 'folder' }), null);
});

test('Culture : genres en alternance, puce stable', () => {
	const kinds = (/** @type {string[]} */ list) => list.map((kind) => ({ kind }));
	assert.deepEqual(
		alternate(kinds(['dyk', 'dyk', 'dyk', 'today'])).map((i) => i.kind),
		['dyk', 'today', 'dyk', 'dyk']
	);
	assert.deepEqual(shardCells('Transistor'), shardCells('Transistor'));
	assert.notDeepEqual(shardCells('Transistor'), shardCells('Lune'));
	assert.equal(shardCells('').length, 72);
});

test('Galerie : seules les images sûres de chaque origine', () => {
	const wall = { id: 'a1', purity: 'sfw', file_size: 5, dimension_x: 1, dimension_y: 2 };
	const path = 'https://w.wallhaven.cc/full/a1.jpg';
	assert.equal(
		wallhavenPictures(
			{
				data: [
					{ ...wall, path },
					{ ...wall, path, purity: 'sketchy' },
					{ ...wall, path, file_size: 1e9 },
					{ ...wall, path: 'http://192.0.2.1/x.jpg' }
				]
			},
			'outrun'
		).length,
		1
	);
	const hdurl = 'https://assets.science.nasa.gov/content/dam/science/cds/apod/a.jpg';
	const nasa = nasaPictures([
		{
			media_type: 'image',
			hdurl,
			title: 'M 31',
			date: '2026-12-23',
			credit: '<a href="x">Moi</a>',
			explanation: '<strong>Explanation:</strong> Une <a href="x">galaxie</a>.',
			permalink: 'https://science.nasa.gov/x/'
		},
		{ media_type: 'video', hdurl },
		{ media_type: 'image', hdurl: 'http://192.0.2.1/x.jpg' }
	]);
	assert.equal(nasa.length, 1);
	assert.equal(nasa[0].text, 'Une galaxie.');
	assert.equal(nasa[0].meta, 'Moi');
	assert.equal(nasa[0].urls.at(-1), hdurl);
	assert.equal(immichPictures([{ id: '../users' }], 'http://immich').length, 0);
	assert.deepEqual(nasaPictures({ code: 'erreur' }), []);
});

/** Un PNG de 1 × 1, l'en-tête seul : ce que lit `checkWallpaper`. */
const PNG = Buffer.from(
	'89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000049454e44ae426082',
	'hex'
);

test('Galerie : l’image d’un dossier par son identifiant, rien d’autre', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'preemdesk-gallery-'));
	try {
		writeFileSync(join(dir, 'ville_de-nuit.png'), PNG);
		writeFileSync(join(dir, 'faux.jpg'), '<html>');
		writeFileSync(join(dir, 'secret.txt'), 'non');
		const none = () => Promise.reject(new Error('pas de réseau'));
		const gallery = createGallery({ from: 'folder', dir }, none, none);
		const { images, personal } = await gallery.list();
		assert.equal(personal, true);
		assert.equal(images.length, 2);
		assert.ok(!JSON.stringify(images).includes('preemdesk-gallery-'), 'aucun chemin ne sort');
		const city = images.find((image) => image.title === 'ville de nuit');
		assert.equal((await gallery.image(city?.id ?? ''))?.type, 'image/png');
		const fake = images.find((image) => image.title === 'faux');
		await assert.rejects(async () => gallery.image(fake?.id ?? ''));
		assert.equal(gallery.image('../secret.txt'), null);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('Galerie : un seul tirage au sort par jour', async () => {
	let draws = 0;
	const gallery = createGallery(
		{},
		() => Promise.reject(new Error('inutile')),
		async () => ({
			data: [
				{
					id: `w${++draws}`,
					purity: 'sfw',
					file_size: 5,
					path: `https://w.wallhaven.cc/${draws}.jpg`
				}
			]
		})
	);
	assert.deepEqual(await gallery.list(), await gallery.list());
	assert.equal(draws, 1);
});

test('Galerie : la taille d’écran manque, l’originale la remplace ; une image lue deux fois se demande une fois', async () => {
	const hdurl = 'https://assets.science.nasa.gov/content/dam/science/a.png';
	/** @type {string[]} */
	const asked = [];
	const gallery = createGallery(
		{ from: 'nasa' },
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				asked.push(url);
				return url === hdurl ? { status: 200, buffer: PNG } : { status: 404 };
			}
		),
		async () => [{ media_type: 'image', hdurl, title: 'A', date: '2026-12-23' }]
	);
	const { images } = await gallery.list();
	assert.ok(!('urls' in images[0]));
	await Promise.all([gallery.image(images[0].id), gallery.image(images[0].id)]);
	assert.equal(asked.length, 2);
});

test('Une source sans rien à régler s’enregistre, même la première', () => {
	const blank = { from: '', query: '', dir: '', url: '', key: '', album: '', insecure: false };
	for (const yaml of [
		'# à moi\ntitle: a\n',
		'title: a\nproviders:\n',
		'title: a\nproviders:\n  # garde\n  weather: { city: Lyon }\n'
	]) {
		const facts = planSourceEdit(yaml, 'facts', { lang: '' }, {}, {});
		assert.deepEqual(facts.errors, []);
		const both = planSourceEdit(facts.text, 'gallery', blank, {}, {});
		const parsed = parseConfigText(
			`${both.text}layouts: { desktop: { plateau: { cols: 78, rows: 39 }, widgets: [] } }\n`,
			{}
		);
		assert.deepEqual(parsed.errors, []);
		const { facts: first, gallery } = parse(both.text).providers;
		assert.deepEqual([first, gallery], [{}, {}]);
		for (const comment of yaml.match(/#.*/g) ?? []) assert.ok(both.text.includes(comment));
	}
});

test('Galerie : Wallhaven et la NASA se choisissent sans être déclarées, une origine une seule fois', () => {
	const names = (/** @type {any} */ providers) => galleryChoices(providers).map(({ name }) => name);
	assert.deepEqual(names({ gallery: {} }), ['gallery', 'nasa']);
	assert.deepEqual(names({ photos: { kind: 'gallery', from: 'folder' } }), [
		'photos',
		'wallhaven',
		'nasa'
	]);
	assert.deepEqual(names({ gallery: {}, ciel: { kind: 'gallery', from: 'nasa' } }), [
		'gallery',
		'ciel'
	]);
	assert.deepEqual(names({ weather: {} }), []);
	assert.equal(cardInstances({ weather: {} }).length, 1);
	// Le nom d'une source du fichier garde son sens, et une carte peut nommer une galerie d'office.
	assert.equal(
		cardInstances({ gallery: {}, nasa: { kind: 'api' } }).filter((one) => one.name === 'nasa')
			.length,
		1
	);
	const widgets = [{ type: 'gallery', sources: ['nasa'] }];
	assert.deepEqual(
		cardSourceErrors({ providers: { gallery: {} }, layouts: { desktop: { widgets } } }),
		[]
	);
});
