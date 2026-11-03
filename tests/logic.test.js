import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barWidth, percent, polylinePoints, ratio, withUnit, fitRange } from '#lib/format.js';
import { DEFAULTS, appearanceQuery, cardVars, parseAppearance } from '#lib/theme/appearance.js';
import { accentFill, retroCity, retroStars, themeVars, THEMES } from '#lib/theme/themes.js';
import { scramble } from '#lib/fx/decode.js';
import { resolveLayout } from '#lib/widgets/layout.js';
import { routeLinks } from '#lib/widgets/flow/route.js';
import { normalize } from '#lib/fx/search.js';
import { filterServices, sortServices } from '#lib/widgets/services/filter.js';
import { findPeaks, peakLabels } from '#lib/widgets/traffic/peaks.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { CONFIG } from '#lib/config/defaults.js';

const layout = CONFIG.layouts.desktop;
/** @param {Partial<typeof DEFAULTS>} over */
const types = (over) =>
	resolveLayout(layout, { ...DEFAULTS, ...over }).flatMap((c) =>
		[...c.main, ...c.bottom].map((s) => s.type)
	);

test('le formatage ne produit jamais NaN', () => {
	for (const bad of [NaN, undefined, null, Infinity, 'x']) {
		assert.equal(percent(bad), '—');
		assert.equal(withUnit(bad, 'Go'), '—');
		assert.equal(barWidth(bad), '0%');
		assert.equal(ratio(bad, 10), 0);
		assert.equal(ratio(10, bad), 0);
	}
	assert.equal(ratio(5, 0), 0);
	assert.ok(!polylinePoints([1, NaN, undefined, 3], 100).includes('NaN'));
});

test('le formatage borne et calcule', () => {
	assert.equal(ratio(19.4, 31).toFixed(0), '63');
	assert.equal(ratio(40, 20), 100);
	assert.equal(barWidth(140), '100%');
	assert.equal(barWidth(-3), '0%');
	assert.equal(percent(14.42, 1), '14.4%');
	assert.equal(polylinePoints([0, 100], 50), '0.0,100.0 50.0,0.0');
	assert.equal(polylinePoints([5], 50), '');
});

test("l'apparence rejette les valeurs invalides", () => {
	const parsed = parseAppearance(
		new URLSearchParams(
			'theme=vert&background=crt&cardOpacity=500&scanlines=abc&counters=peut-être'
		)
	);
	assert.equal(parsed.theme, DEFAULTS.theme);
	assert.equal(parsed.background, 'crt');
	assert.equal(parsed.cardOpacity, 95);
	assert.equal(parsed.scanlines, DEFAULTS.scanlines);
	assert.equal(parsed.counters, DEFAULTS.counters);
});

test("l'apparence fait l'aller-retour avec l'adresse", () => {
	assert.equal(appearanceQuery(DEFAULTS), '');
	const custom = { ...DEFAULTS, theme: 'cyan', terminal: false, cardOpacity: 70 };
	assert.deepEqual(parseAppearance(new URLSearchParams(appearanceQuery(custom))), custom);
});

test('les cartes suivent le fond et le style', () => {
	assert.match(cardVars({ ...DEFAULTS, background: 'oled' }), /--card-bg:#000/);
	assert.match(cardVars(DEFAULTS), /--card-bg:rgba\(0,0,0,0\.85\)/);
	assert.match(cardVars({ ...DEFAULTS, cards: 'glass' }), /blur\(14px\)/);
});

test('les thèmes exposent leurs variables', () => {
	assert.equal(Object.keys(THEMES).length, 5);
	assert.equal(accentFill(THEMES.jaune), '#fcee0a');
	assert.match(accentFill(THEMES.signature), /linear-gradient/);
	assert.match(themeVars('inconnu'), /--acc:#9a6cff/);
});

test('le fond est déterministe', () => {
	assert.equal(retroStars(), retroStars());
	assert.deepEqual(retroCity(), retroCity());
	assert.ok(retroCity().every((b) => b.y + b.h === 160));
});

test('le décodage révèle le texte et garde les espaces', () => {
	assert.equal(scramble('MY LAB', 1), 'MY LAB');
	assert.equal(scramble('MY LAB', 0, () => 0)[2], ' ');
	assert.equal(scramble('MY LAB', 0.5, () => 0).slice(0, 3), 'MY ');
});

test('la disposition applique les choix de blocs', () => {
	assert.ok(types({}).includes('traffic'));
	assert.ok(types({ center: 'flow' }).includes('flow'));
	assert.ok(!types({ center: 'flow' }).includes('traffic'));
	assert.ok(!types({ counters: false }).includes('counters'));
	assert.ok(!types({ cameras: false }).includes('cameras'));
	const noTerminal = types({ terminal: false });
	assert.ok(noTerminal.includes('calendar') && !noTerminal.includes('terminal'));

	const xl = resolveLayout(layout, { ...DEFAULTS, center: 'flow', servicesXl: true });
	const services = xl[1].main.find((s) => s.type === 'services');
	assert.equal(services?.options.xl, true);
	// Le mode agrandi garde le bloc central ; seul son réglage dédié le masque.
	assert.ok(xl[1].main.some((s) => s.center));
	const noCenter = resolveLayout(layout, { ...DEFAULTS, centerBlock: false });
	assert.ok(!noCenter[1].main.some((s) => s.center));
	assert.equal(noCenter[1].main.find((s) => s.type === 'services')?.options.expand, true);
});

test('sur mobile, les alertes passent en premier', () => {
	const slots = resolveLayout(layout, DEFAULTS).flatMap((c) => [...c.main, ...c.bottom]);
	const first = slots.reduce((a, b) => (b.order < a.order ? b : a));
	assert.equal(first.type, 'alerts');
});

test('le filtre de services combine rubrique et recherche', () => {
	const services = [
		{ name: 'Plex', group: 'medias', meta: 'films' },
		{ name: 'Frigate', group: 'maison', meta: '2 caméras' },
		{ name: 'Caddy', group: 'infra', meta: '27 routes' }
	];
	assert.equal(filterServices(services, {}).length, 3);
	assert.deepEqual(
		filterServices(services, { section: 'home' }).map((s) => s.name),
		['Frigate']
	);
	assert.deepEqual(
		filterServices(services, { query: ' CAMÉ ' }).map((s) => s.name),
		['Frigate']
	);
	assert.equal(filterServices(services, { section: 'media', query: 'caddy' }).length, 0);
});

test('une source hors ligne ne renvoie aucune donnée', () => {
	const widgets = fetchMockWidgets(['node', 'guests', 'inconnu'], new Set(['guests']));
	assert.equal(widgets.node.status, 'ok');
	assert.ok(widgets.node.data);
	assert.deepEqual(widgets.guests, { data: null, status: 'down' });
	assert.equal(widgets.inconnu.status, 'down');
});

test('les données factices sont complètes et sans NaN', () => {
	const all = fetchMockWidgets(CONFIG.layouts.desktop.mobile);
	for (const [type, widget] of Object.entries(all)) assert.equal(widget.status, 'ok', type);
	assert.ok(!JSON.stringify(all).includes('NaN'));
});

test('les pics ignorent le bruit et les valeurs absentes', () => {
	const flat = Array.from({ length: 12 }, (_, i) => (i % 2 ? 11 : 9));
	assert.deepEqual(findPeaks(flat), []);
	const values = [5, 5, 5, 5, 40, 5, NaN, 5, 5, 90, 5, 5, null, 5];
	assert.deepEqual(findPeaks(values), [
		{ index: 9, value: 90 },
		{ index: 4, value: 40 }
	]);
	assert.deepEqual(findPeaks([]), []);
});

test('une étiquette de pic suit son sommet et ne chevauche pas une plus haute', () => {
	/** @param {number} at @param {number} value */
	const peak = (at, value) => Array.from({ length: 21 }, (_, i) => (i === at ? value : 2));
	const [label] = peakLabels([{ values: peak(10, 80), color: 'a' }]);
	assert.equal(label.x, 50);
	assert.equal(label.y, 20);
	const labels = peakLabels([
		{ values: peak(10, 80), color: 'a' },
		{ values: peak(10, 75), color: 'b' },
		{ values: peak(10, 20), color: 'c' }
	]);
	assert.deepEqual(
		labels.map((l) => l.color),
		['a', 'c']
	);
});

test('les liens partent et arrivent sur les bords, sans se superposer', () => {
	const rects = {
		tunnel: { left: 100, right: 200, top: 0, bottom: 20 },
		proxy: { left: 300, right: 400, top: 100, bottom: 120 },
		dns: { left: 100, right: 200, top: 100, bottom: 120 },
		g1: { left: 600, right: 700, top: 0, bottom: 20 },
		g2: { left: 600, right: 700, top: 50, bottom: 70 }
	};
	/** @param {string} from @param {string} to */
	const link = (from, to) => ({ from, to, duration: 1, delay: 0 });
	const routes = routeLinks(rects, [
		link('dns', 'proxy'),
		link('tunnel', 'g2'),
		link('proxy', 'g2'),
		link('proxy', 'g1'),
		link('proxy', 'absent')
	]);
	assert.equal(routes.length, 4);
	assert.equal(routes[0].d, 'M200 110.5H300');
	assert.ok(routes[1].d.startsWith('M200 10.5H'));
	assert.ok(routes[1].d.endsWith('H600'));
	// Deux liens vers la même cible : deux ports, deux couloirs.
	const port = (/** @type {string} */ d) => d.match(/L[\d.]+ ([\d.]+)H600$/)?.[1];
	const lane = (/** @type {string} */ d) => Number(d.match(/L([\d.]+) [\d.]+V/)?.[1]);
	assert.notEqual(port(routes[1].d), port(routes[2].d));
	assert.ok(lane(routes[1].d) > lane(routes[2].d));
});

test("le classement remonte les services en panne et garde l'ordre du fichier à égalité", () => {
	const services = [
		{ name: 'Zeta', state: 'up' },
		{ name: 'Alpha', state: 'up' },
		{ name: 'Beta', state: 'warn' },
		{ name: 'Gamma', state: 'off' }
	];
	/** @param {string} [mode] */
	const names = (mode) => sortServices(services, mode).map((s) => s.name);
	assert.deepEqual(names(), ['Gamma', 'Beta', 'Zeta', 'Alpha']);
	assert.deepEqual(names('config'), ['Zeta', 'Alpha', 'Beta', 'Gamma']);
	assert.deepEqual(names('name'), ['Alpha', 'Beta', 'Gamma', 'Zeta']);
});

test('la recherche ignore la casse et les accents', () => {
	assert.equal(normalize('  Caméra '), 'camera');
	assert.equal(normalize(null), '');
});

test('un graphique montre la forme de sa série, sans casser sur une valeur absente', () => {
	assert.deepEqual(fitRange([50, 60]), [10, 90]);
	assert.deepEqual(fitRange([1, 1]), [10, 10]);
	assert.deepEqual(fitRange([50, NaN, 60]), [10, 0, 90]);
	assert.deepEqual(fitRange([null, null]), [0, 0]);
});
