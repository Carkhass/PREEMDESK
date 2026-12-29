import { join } from 'node:path';
import { test } from 'node:test';
import { linkTip, litNodes, overview } from '#lib/widgets/flow/overview.js';
import {
	buildDesk,
	cardFeeds,
	deskCards,
	libraryGroups,
	moveTab,
	newDesk,
	toggleTab,
	moveInOrder
} from '#lib/widgets/edit.js';
import { CARD_CATEGORIES, WIDGET_TYPES } from '#lib/widgets/types.js';
import {
	fitSheet,
	visibleTypes,
	placedTypes,
	resolveLayout,
	toDesks
} from '#lib/widgets/layout.js';
import { DEFAULTS, parseAppearance } from '#lib/theme/appearance.js';
import * as v from 'valibot';
import assert from 'node:assert/strict';
import { parseConfigText } from '#lib/config/parse.js';
import { lineSource, visibleLines } from '#lib/widgets/terminal/sources.js';
import {
	addCard as plateauAddCard,
	addToPlateau as plateauAddTo,
	cardsOf as plateauCardsOf,
	distribute as plateauDistribute,
	fits as plateauFits,
	fromColumns as plateauFromColumns,
	moveCard as plateauMoveCard,
	moveEdge as plateauMoveEdge,
	moveEdges as plateauMoveEdges,
	placeCard as plateauPlace,
	pickVariant as plateauPick,
	plateauSize,
	sameScreen as plateauSameScreen,
	scaleCards as plateauScale
} from '#lib/widgets/plateau.js';
import {
	layoutColumns,
	lensLinks,
	overviewLayout,
	staggerColumns,
	throughBox
} from '#lib/widgets/flow/layout.js';
import { layoutScene, placeLabels, sceneLinks } from '#lib/widgets/topology/scene.js';
import { CHOOM_PHRASES, builtinPhrases } from '#lib/widgets/ticker/choom.js';
import {
	packets,
	routeLinks,
	separateLabels,
	thickness,
	traceLinks
} from '#lib/widgets/flow/route.js';
import {
	filterServices,
	boardRows,
	pillLines,
	mdGrid,
	moveName,
	moveWithin,
	orderServices,
	planTileSections,
	serviceGroupIds,
	sortServices
} from '#lib/widgets/services/filter.js';
import { findPeaks, peakLabels } from '#lib/widgets/traffic/peaks.js';
import { CONFIG } from '#lib/config/defaults.js';
import { cardRefresh, refreshSteps, refreshTable, rhythmLabel } from '#lib/widgets/refresh.js';
import { shareRoom, zoomGraph } from '#lib/widgets/flow/zoom.js';
import { routeTraces, splitOnFloor } from '#lib/widgets/topology/traces.js';

const layout = { ...toDesks(CONFIG.layouts)[0].desktop, mobile: CONFIG.layouts.mobile.widgets };

/** @param {Partial<typeof DEFAULTS>} over */
const types = (over) =>
	resolveLayout(layout, { ...DEFAULTS, ...over }).flatMap((c) =>
		[...c.main, ...c.bottom].map((s) => s.type)
	);

test('la disposition applique les réglages', () => {
	assert.ok(types({}).includes('tabs'));
	// Masquer les images ne retire pas la carte : sa place appartient à la disposition.
	assert.ok(types({ cameras: false }).includes('cameras'));

	const xl = resolveLayout(layout, { ...DEFAULTS, servicesXl: true });
	const services = xl[1].main.find((s) => s.type === 'services');
	assert.equal(services?.options.xl, true);
	// Le mode agrandi garde la carte à onglets.
	assert.ok(xl[1].main.some((s) => s.type === 'tabs'));
});

test('sur mobile, les alertes passent en premier', () => {
	const slots = resolveLayout(layout, DEFAULTS).flatMap((c) => [...c.main, ...c.bottom]);
	const first = slots.reduce((a, b) => (b.order < a.order ? b : a));
	assert.equal(first.type, 'alerts');
});

test('les filtres gardent les groupes connus puis chaque groupe personnalisé une seule fois', () => {
	const services = [
		{ group: 'Studio' },
		{ group: 'infra' },
		{ group: 'Docker' },
		{ group: 'Studio' },
		{ group: 'medias' }
	];
	assert.deepEqual(serviceGroupIds(services, ['medias', 'maison', 'infra', 'outils']), [
		'medias',
		'infra',
		'Studio',
		'Docker'
	]);
	assert.deepEqual(serviceGroupIds([{}, { group: '  ' }], ['infra']), []);
});

test('un groupe personnalisé garde sa casse et ses accents pendant la recherche', () => {
	const services = [
		{ group: 'Côté cour', name: 'Atlas', meta: 'plans' },
		{ group: 'côté cour', name: 'Planète', meta: 'images' },
		{ group: 'Côté cour', name: 'Galerie', meta: 'photos' }
	];
	const groups = serviceGroupIds(services, ['infra']);
	assert.deepEqual(groups, ['Côté cour', 'côté cour']);
	assert.deepEqual(filterServices(services, { group: groups[0], query: 'PLAN' }), [services[0]]);
});

test('le filtre de services combine rubrique et recherche', () => {
	const services = [
		{ name: 'Plex', group: 'medias', meta: 'films' },
		{ name: 'Frigate', group: 'maison', meta: '2 caméras' },
		{ name: 'Caddy', group: 'infra', meta: '27 routes' }
	];
	assert.equal(filterServices(services, {}).length, 3);
	assert.deepEqual(
		filterServices(services, { group: 'maison' }).map((s) => s.name),
		['Frigate']
	);
	assert.deepEqual(
		filterServices(services, { query: ' CAMÉ ' }).map((s) => s.name),
		['Frigate']
	);
	assert.equal(filterServices(services, { group: 'medias', query: 'caddy' }).length, 0);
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

test('flux : chaque lien a sa place, et seul ce qui est mesuré est épais', () => {
	const rects = {
		a: { left: 0, right: 50, top: 0, bottom: 40 },
		b: { left: 200, right: 250, top: 0, bottom: 20 },
		c: { left: 200, right: 250, top: 30, bottom: 50 }
	};
	const routes = routeLinks(rects, [
		{ from: 'a', to: 'b', kind: 'https', rate: 2000000, text: '2 Mo/s' },
		{ from: 'a', to: 'c', kind: 'dns', text: 'résolution' },
		{ from: 'a', to: 'absent', kind: 'https' }
	]);
	assert.equal(routes.length, 2);
	assert.notEqual(routes[0].d.split('C')[0], routes[1].d.split('C')[0]);
	assert.ok(routes[0].width > routes[1].width);
	assert.equal(routes[1].width, thickness(null));
	assert.equal(routes[1].measured, false);
	assert.equal(routes[0].text, '2 Mo/s');

	// Un lien qui retourne en arrière part à gauche de sa source.
	const back = routeLinks(rects, [{ from: 'b', to: 'a', kind: 'vpn' }]);
	assert.match(back[0].d, /^M200\.0 /);
	// Un lien tombé reste fin et ne transporte plus rien.
	const off = routeLinks(rects, [{ from: 'a', to: 'b', kind: 'https', rate: 900000, down: true }]);
	assert.equal(off[0].width, thickness(null));
	assert.equal(off[0].packets.count, 0);
});

test('flux : paquets et épaisseur ne disent le débit que mesuré', () => {
	assert.equal(thickness(null), thickness(0));
	assert.ok(thickness(50_000_000) <= 14);
	assert.deepEqual(packets(0, false).count, 0);
	assert.equal(packets(null, false).count, 1);
	assert.equal(packets(null, false).small, true);
	assert.ok(packets(50_000_000, false).count > packets(3000, false).count);
	assert.equal(packets(50_000_000, true).count, 1);
});

test('flux : deux textes voisins ne se chevauchent pas', () => {
	const near = { x: 100, y: 50, text: 'a' };
	const result = separateLabels([near, { x: 110, y: 52, text: 'b' }, { x: 400, y: 50, text: 'c' }]);
	assert.ok(Math.abs(result[0].y - result[1].y) >= 11);
	assert.equal(result[2].y, 50);
	assert.equal(separateLabels([{ x: 0, y: 0, text: 'x', down: true }])[0].text, '');
});

test('flux : une colonne trop haute passe en quinconce si la largeur le permet', () => {
	const room = { height: 400, width: 1600, gap: 5, columnGap: 60, narrowest: 200 };
	const fits = { count: 4, block: 50 };
	const tall = { count: 9, block: 50 };
	const taller = { count: 12, block: 50 };
	assert.deepEqual([...staggerColumns([fits, tall, fits], room)], [1]);
	// Pas de place pour deux : la plus débordante seulement.
	const narrow = { ...room, width: 4 * 200 + 3 * 60 + 230 };
	assert.deepEqual([...staggerColumns([fits, tall, fits, taller], narrow)], [3]);
	assert.equal(staggerColumns([tall], { ...room, width: 300 }).size, 0);
	// Desk masqué : la scène n'a pas de taille, rien ne bouge.
	assert.equal(staggerColumns([tall], { ...room, height: 0 }).size, 0);
});

test('flux : colonnes suivant le sens des liens, DNS en marge', () => {
	const nodes = [
		{ id: 'net', kind: 'internet' },
		{ id: 'home', kind: 'clients' },
		{ id: 'tun', kind: 'tunnel' },
		{ id: 'dns', kind: 'dns' },
		{ id: 'proxy', kind: 'proxy' },
		{ id: '102', kind: 'guest' },
		{ id: 'loin', kind: 'guest' }
	];
	const links = [
		{ from: 'net', to: 'tun', views: ['acces'] },
		{ from: 'tun', to: '102', views: ['acces'] },
		{ from: 'home', to: 'dns', views: ['acces'] },
		{ from: 'home', to: 'proxy', views: ['acces'] },
		{ from: 'proxy', to: '102', views: ['acces'] },
		{ from: '102', to: 'net', views: ['sortant'] }
	];
	const columns = layoutColumns(nodes, lensLinks(links, 'acces'));
	assert.deepEqual([...columns[0]].sort(), ['home', 'net']);
	assert.deepEqual([...columns[1]].sort(), ['dns', 'proxy', 'tun']);
	assert.equal(columns[1].at(-1), 'dns');
	assert.deepEqual(columns[2], ['102']);
	assert.equal(columns.flat().includes('loin'), false);

	// Une boucle (la vue complète) ne bloque pas le placement, et chaque nœud y figure une fois.
	const all = layoutColumns(nodes, lensLinks(links, 'tout'));
	assert.equal(all.flat().length, 6);
	assert.equal(new Set(all.flat()).size, 6);
	assert.deepEqual(layoutColumns(nodes, []), []);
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

test('ordre custom : suit la liste, les services non cités viennent après', () => {
	const services = [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }];
	/** @param {any[]} list */
	const names = (list) => list.map((s) => s.name);
	assert.deepEqual(names(orderServices(services, ['C', 'Parti', 'A'])), ['C', 'A', 'B', 'D']);
	assert.deepEqual(names(sortServices(services, 'custom', ['D'])), ['D', 'A', 'B', 'C']);
	assert.deepEqual(names(sortServices(services, 'custom')), ['A', 'B', 'C', 'D']);
	assert.deepEqual(names(services), ['A', 'B', 'C', 'D']);
});

test('ordre custom : déplacer un nom décale les autres, sans sortir de la liste', () => {
	const list = ['A', 'B', 'C', 'D'];
	assert.deepEqual(moveName(list, 'A', 2), ['B', 'C', 'A', 'D']);
	assert.deepEqual(moveName(list, 'D', 0), ['D', 'A', 'B', 'C']);
	assert.deepEqual(moveName(list, 'B', 99), ['A', 'C', 'D', 'B']);
	assert.deepEqual(moveName(list, 'B', -1), ['B', 'A', 'C', 'D']);
	assert.equal(moveName(list, 'Parti', 0), list);
});

test('flux, vue complète : un seul trait par paire de liens, de gauche à droite', () => {
	const nodes = [
		{ id: 'net', kind: 'internet', name: 'NET' },
		{ id: 'cf', kind: 'tunnel', name: 'CF' },
		{ id: 'box', kind: 'guest', name: 'BOX' },
		{ id: 'vpn', kind: 'vpn', name: 'VPN', sub: 'qbittorrent' }
	];
	const links = [
		{ from: 'net', to: 'cf', kind: 'tunnel' },
		{ from: 'cf', to: 'box', kind: 'tunnel' },
		{ from: 'box', to: 'vpn', kind: 'vpn', rate: 2048 },
		{ from: 'vpn', to: 'net', kind: 'vpn', rate: 2048 },
		{ from: 'net', to: 'vpn', kind: 'vpn', rate: 1024, views: ['entrant'] },
		{ from: 'vpn', to: 'box', kind: 'vpn', rate: 1024, views: ['entrant'] }
	];
	const view = overview(nodes, links);

	assert.equal(view.links.length, 4);
	const toNet = view.links.find((l) => l.from === 'vpn');
	// Le trait suit ce qui sort, et son retour est ce qui entre.
	assert.equal(toNet?.to, 'net');
	assert.equal(toNet?.forward, 2048);
	assert.equal(toNet?.back, 1024);
	assert.equal(toNet?.rate, 2048);
	// Son débit est sur le bloc du tunnel : le trait n'a pas à le répéter.
	assert.equal(toNet?.text, '');
	assert.equal(view.links.find((l) => l.from === 'box')?.to, 'vpn');

	// Plus de boucle : en colonnes fixes, le trait qui revient vers Internet est retourné, débits compris.
	const placed = overviewLayout(view.nodes, view.links);
	assert.deepEqual(placed.roles, ['origines', 'entree', 'machines']);
	assert.deepEqual(placed.columns[0], ['net']);
	const fromNet = placed.links.find((l) => l.from === 'net' && l.to === 'vpn');
	assert.equal(fromNet?.forward, 1024);
	assert.equal(fromNet?.back, 2048);

	// Le débit du tunnel passe sur son bloc, ses clients restent en infobulle.
	const vpn = view.nodes.find((n) => n.id === 'vpn');
	assert.equal(vpn?.sub, '↓1.0 Ko/s ↑2.0 Ko/s');
	assert.equal(vpn?.detail, 'qbittorrent');

	// Les données d'origine ne bougent pas : les autres vues s'en servent.
	assert.equal(links.length, 6);
	assert.equal(nodes[3].sub, 'qbittorrent');
});

test("flux, vue complète : sans mesure ni sortie, rien n'est inventé", () => {
	const nodes = [
		{ id: 'net', kind: 'internet', name: 'NET', sub: 'x' },
		{ id: 'vpn', kind: 'vpn', name: 'VPN', sub: 'slskd' }
	];
	const silent = overview(nodes, [
		{ from: 'vpn', to: 'net', kind: 'vpn', text: 'a' },
		{ from: 'net', to: 'vpn', kind: 'vpn', views: ['entrant'] }
	]);
	assert.deepEqual(
		silent.nodes.map((n) => n.id),
		['net', 'vpn']
	);
	assert.equal(silent.nodes[0].sub, 'x');
	assert.equal(silent.nodes[1].sub, 'slskd');
	assert.equal(silent.links[0].rate, null);
	assert.equal(silent.links[0].text, 'a');

	// Deux natures différentes restent deux traits.
	const two = overview(
		[
			{ id: 'a', kind: 'host' },
			{ id: 'b', kind: 'nas' }
		],
		[
			{ from: 'a', to: 'b', kind: 'storage' },
			{ from: 'b', to: 'a', kind: 'backup' }
		]
	);
	assert.equal(two.links.length, 2);

	// Hors tunnel, les deux débits restent sur le trait ; le total d'un invité passe en infobulle.
	const pair = overview(
		[
			{ id: 'a', kind: 'guest', sub: 'LXC 1', total: 'total 3 Ko/s' },
			{ id: 'b', kind: 'guest' }
		],
		[
			{ from: 'a', to: 'b', kind: 'other', rate: 2048 },
			{ from: 'b', to: 'a', kind: 'other', rate: null, views: ['entrant'] }
		]
	);
	assert.equal(pair.links[0].text, '↓— ↑2.0 Ko/s');
	assert.equal(pair.nodes[0].total, '');
	assert.equal(pair.nodes[0].sub, 'LXC 1');
	assert.equal(pair.nodes[0].detail, 'LXC 1 · total 3 Ko/s');
	assert.deepEqual(
		overview([{ id: 'net', kind: 'internet' }], []).nodes.map((n) => n.id),
		['net']
	);
});

test("flux, vue complète : l'hôte est un cadre, les liens vers lui font un tronc", () => {
	const nodes = [
		{ id: 'home', kind: 'clients' },
		{ id: 'caddy', kind: 'proxy' },
		{ id: 'host', kind: 'host' },
		{ id: 'plex', kind: 'guest', guest: '101' },
		{ id: 'haos', kind: 'guest', guest: '100' },
		{ id: 'mqtt', kind: 'broker', guest: '103' },
		{ id: 'pve-lab/host', kind: 'host' },
		{ id: 'zoo', kind: 'guest', guest: 'pve-lab/200' },
		{ id: 'nas', kind: 'nas' }
	];
	const placed = overviewLayout(nodes, [
		{ from: 'home', to: 'caddy', kind: 'https' },
		{ from: 'caddy', to: 'plex', kind: 'https', rate: 1000 },
		{ from: 'caddy', to: 'haos', kind: 'https', rate: 24 },
		{ from: 'caddy', to: 'host', kind: 'https' },
		{ from: 'caddy', to: 'zoo', kind: 'https' },
		{ from: 'haos', to: 'mqtt', kind: 'mqtt' },
		{ from: 'plex', to: 'host', kind: 'mount' },
		{ from: 'nas', to: 'host', kind: 'backup' }
	]);
	assert.deepEqual(placed.roles, ['origines', 'entree', 'machines', 'stockage']);
	// Chaque invité dans le cadre de son hôte, un autre Proxmox compris ; un invité sans trait vers
	// l'extérieur reste dans son cadre.
	assert.deepEqual(placed.columns[2].toSorted(), ['host', 'pve-lab/host']);
	assert.deepEqual(placed.frames.get('host')?.toSorted(), ['haos', 'mqtt', 'plex']);
	assert.deepEqual(placed.frames.get('pve-lab/host'), ['zoo']);
	// Rien entre deux blocs d'un même cadre.
	assert.ok(!placed.links.some((l) => l.kind === 'mount' || l.kind === 'mqtt'));
	// Trois liens de Caddy vers le cadre : un tronc qui porte leur somme, ramifié vers les invités.
	const trunk = placed.links.find((l) => l.from === 'caddy' && l.to === 'host');
	assert.equal(trunk?.count, 3);
	assert.equal(trunk?.rate, 1024);
	assert.deepEqual(trunk?.twigs?.map((l) => l.to).toSorted(), ['haos', 'plex']);
	// Un seul lien vers un cadre reste un trait vers son invité.
	assert.ok(placed.links.some((l) => l.from === 'caddy' && l.to === 'zoo'));
	// La sauvegarde, de droite à gauche dans le YAML, part du cadre vers le stockage.
	assert.ok(placed.links.some((l) => l.from === 'host' && l.to === 'nas' && l.kind === 'backup'));

	// Sans hôte, pas de cadre : les invités sont des blocs comme les autres.
	const bare = overviewLayout(
		nodes.slice(0, 4).filter((n) => n.kind !== 'host'),
		[{ from: 'caddy', to: 'plex', kind: 'https' }]
	);
	assert.equal(bare.frames.size, 0);
	assert.deepEqual(bare.columns, [['caddy'], ['plex']]);
});

test('flux : un lien dans la même colonne fait un arc à droite, un trait longe les cadres', () => {
	const rects = {
		a: { left: 0, right: 100, top: 0, bottom: 20 },
		b: { left: 0, right: 100, top: 60, bottom: 80 },
		frame: { left: 200, right: 300, top: 0, bottom: 100 },
		inner: { left: 220, right: 300, top: 10, bottom: 90 },
		far: { left: 400, right: 500, top: 40, bottom: 60 }
	};
	const [arc] = traceLinks(rects, [{ from: 'a', to: 'b', kind: 'tunnel' }]);
	assert.match(arc.d, /^M100\.0 10\.0C124\.0 10\.0 124\.0 70\.0 100\.0 70\.0$/);
	// Le cadre traversé compte seul : le trait passe sous lui, pas entre ses blocs.
	const [long] = traceLinks(rects, [{ from: 'a', to: 'far', kind: 'https' }], [], 140);
	assert.match(long.d, / 106\.0L300\.0 106\.0/);
});

test("flux : l'infobulle d'un trait mesuré donne sa nature et son débit", () => {
	assert.equal(linkTip({ text: '', hint: '↓1 ↑2' }, 'sortie VPN'), 'sortie VPN · ↓1 ↑2');
	assert.equal(linkTip({ text: '1.0 Ko/s' }, 'requêtes'), 'requêtes · 1.0 Ko/s');

	// Le débit retiré du trait d'un tunnel reste disponible pour son infobulle.
	const view = overview(
		[
			{ id: 'g', kind: 'vpn' },
			{ id: 'b', kind: 'guest' }
		],
		[
			{ from: 'b', to: 'g', kind: 'vpn', rate: 2048 },
			{ from: 'g', to: 'b', kind: 'vpn', rate: 1024, views: ['entrant'] }
		]
	);
	assert.equal(view.links[0].text, '');
	assert.equal(linkTip(view.links[0], 'sortie VPN'), 'sortie VPN · ↓1.0 Ko/s ↑2.0 Ko/s');
});

test('flux : viser un bloc allume ses voisins directs', () => {
	const links = [
		{ from: 'a', to: 'b' },
		{ from: 'b', to: 'c' },
		{ from: 'c', to: 'd' }
	];
	assert.equal(litNodes(null, links), null);
	assert.deepEqual([...(litNodes('b', links) ?? [])].sort(), ['a', 'b', 'c']);
});

test('flux : un lien long contourne les blocs des colonnes traversées', () => {
	/** @param {number} left @param {number} top */
	const rect = (left, top) => ({ left, right: left + 100, top, bottom: top + 30 });
	const rects = {
		a: rect(0, 100),
		// Pile sur la ligne droite entre a et c.
		mid: rect(200, 100),
		other: rect(200, 30),
		c: rect(400, 100)
	};
	const [route] = traceLinks(rects, [{ from: 'a', to: 'c', kind: 'https' }], [], 200);
	const stops = route.d.match(/L[\d.]+ ([\d.]+)/);
	const y = Number(stops?.[1]);
	assert.ok(y < 100 - 5 || y > 130 + 5, `le trait passe à ${y}`);
	assert.ok(y < 30 - 5 || y > 60 + 5, `le trait passe à ${y}`);
	assert.equal(route.y < y, true);

	// Colonnes voisines : pas de détour.
	const [near] = traceLinks(rects, [{ from: 'a', to: 'mid', kind: 'https' }], [], 200);
	assert.doesNotMatch(near.d, /L/);
	// Rien de libre : le trait passe derrière plutôt que hors de la scène.
	const full = {
		a: rect(0, 0),
		mid: { left: 200, right: 300, top: 0, bottom: 60 },
		c: rect(400, 0)
	};
	const [behind] = traceLinks(full, [{ from: 'a', to: 'c', kind: 'https' }], [], 60);
	assert.match(behind.d, /L/);
});

test('flux : un trait à deux sens a des paquets dans chaque sens, selon ce qui est mesuré', () => {
	const rects = {
		a: { left: 0, right: 10, top: 0, bottom: 10 },
		b: { left: 50, right: 60, top: 0, bottom: 10 }
	};
	const route = (/** @type {any} */ link) =>
		traceLinks(rects, [{ from: 'a', to: 'b', kind: 'vpn', ...link }])[0];
	assert.ok(route({ rate: 9000, forward: 9000, back: 8000 }).packetsBack.count > 0);
	assert.equal(route({ rate: null, forward: null, back: null }).packetsBack.count, 0);
	assert.equal(route({ rate: 0, forward: 0, back: 0 }).packets.count, 0);
	assert.equal(route({ rate: 9000 }).packetsBack.count, 0);
	assert.equal(route({ rate: 9000, forward: 9000, back: 8000, down: true }).packets.count, 0);
});

test('ordre custom : une tuile reste dans son gestionnaire, les autres ne bougent pas', () => {
	const groups = [
		['A', 'B', 'C'],
		['D', 'E']
	];
	assert.deepEqual(moveWithin(groups, 'A', 2), ['B', 'C', 'A', 'D', 'E']);
	assert.deepEqual(moveWithin(groups, 'E', 0), ['A', 'B', 'C', 'E', 'D']);
	// Un rang au-delà de son groupe reste au bout de ce groupe.
	assert.deepEqual(moveWithin(groups, 'D', 9), ['A', 'B', 'C', 'E', 'D']);
	assert.deepEqual(moveWithin(groups, 'Parti', 0), ['A', 'B', 'C', 'D', 'E']);
});

test('services : le moins de rangées possible, tant que tout tient en largeur', () => {
	// 7, 30 et 2 objets : à 4 rangées, 2 + 8 + 1 = 11 colonnes de 100.
	assert.equal(boardRows([7, 30, 2], 1100, 100), 4);
	// Plus de largeur : moins de rangées, donc une carte moins haute.
	assert.equal(boardRows([7, 30, 2], 2000, 100), 2);
	// L'écart entre gestionnaires compte.
	assert.equal(boardRows([7, 30, 2], 1100, 100, 20), 5);
	// Rien ne tient : un gestionnaire par colonne, au plus haut.
	assert.equal(boardRows([3, 5], 50, 100), 5);
	assert.equal(boardRows([], 1000, 100), 1);
	// Les puces se suivent, à la ligne quand la suivante ne tient plus ; une puce trop large a sa ligne.
	assert.equal(pillLines([], 100), 0);
	assert.equal(pillLines([40, 40, 40, 40, 40], 100), 3);
	assert.equal(pillLines([40, 40, 40, 40, 40], 200), 1);
	assert.equal(pillLines([150, 40], 100), 2);
	assert.equal(boardRows([0, 4], 1000, 100), 1);
});

test('services : en M, les tuiles se serrent au lieu de déborder', () => {
	const tile = { width: 200, height: 60, gap: 10, minWidth: 150 };
	// Assez haut : la taille normale, autant de colonnes que la largeur en porte.
	assert.deepEqual(mdGrid(12, 630, 300, tile), { cols: 3, rows: 4, fill: false });
	// Pas encore mesurée : pareil.
	assert.equal(mdGrid(12, 630, 0, tile).fill, false);
	// Trop bas : la grille se partage la hauteur, et toutes les tuiles y ont leur place.
	const tight = mdGrid(12, 630, 200, tile);
	assert.equal(tight.fill, true);
	assert.ok(tight.cols * tight.rows >= 12);
});

test('services : en L, les socles à 1 colonne gardent la même largeur et les grands socles prennent les colonnes', () => {
	const opts = {
		tileWidth: 216,
		tileHeight: 65.6,
		tileGap: 7.2,
		minTileWidth: 168,
		maxTileWidth: 352,
		sectionGap: 12,
		sectionPad: 19.2,
		headerHeight: 41.6,
		podColWidth: 198.4,
		podRowHeight: 28,
		podChrome: 24.8
	};
	const sections = [
		{ items: 4, pods: 4, hasHeader: true },
		{ items: 12, pods: 20, hasHeader: true },
		{ items: 9, pods: 0, hasHeader: true }
	];
	// 1250 × 710 : Proxmox (1 col) et Autres (1 col) restent identiques, Portainer prend 3 cols.
	const wide = planTileSections(sections, 1250, 710, opts);
	assert.deepEqual(
		wide.map((p) => p.cols),
		[1, 3, 1]
	);
	assert.deepEqual(
		wide.map((p) => p.fill),
		[false, false, false]
	);
	// Carte moins haute (500 px) : Autres (9 tuiles) déborde en 1 col et passe à 2 cols.
	const shorter = planTileSections(sections, 1400, 500, opts);
	assert.ok(shorter[2].cols >= 2);
	// Deux services de plus dans Autres (11) ne prennent pas à Portainer la largeur de ses conteneurs.
	const more = planTileSections(
		[...sections.slice(0, 2), { ...sections[2], items: 11 }],
		1032,
		704,
		opts
	);
	assert.deepEqual(
		more.map((p) => p.cols),
		[1, 3, 1]
	);
	assert.equal(more[1].fill, false);
	// Quand rien ne tient, la répartition qui défile le moins : Portainer garde ses 2 colonnes.
	const small = planTileSections(
		[...sections.slice(0, 2), { ...sections[2], items: 11 }],
		800,
		679,
		opts
	);
	assert.equal(small[1].cols, 2);
	// Vue à plat (1 socle, 10 tuiles) sur 1250 px : répartie en plusieurs colonnes au lieu de s'étirer.
	const flat = planTileSections([{ items: 10, pods: 0, hasHeader: false }], 1250, 710, opts);
	assert.ok(flat[0].cols >= 3);
	// Avant mesure de la hauteur (SSR) : répartition confortable selon la densité.
	const ssr = planTileSections(sections, 1250, 0, opts);
	assert.equal(ssr[0].cols, 1);
	assert.ok(ssr[1].cols >= 2);
});

test("desk : seul ce qu'il affiche est à interroger, onglets compris", () => {
	assert.deepEqual(
		visibleTypes({
			widgets: [
				{ type: 'node' },
				{ type: 'tabs', tabs: ['flow', 'calendar'] },
				{ type: 'tabs' },
				{ type: 'flow' }
			]
		}),
		['node', 'flow', 'calendar', 'traffic', 'releases']
	);
});

test('terminal : masquer une source garde les autres, et le nœud tombe dans « système »', () => {
	assert.equal(lineSource('[frigate] person · A'), 'frigate');
	assert.equal(lineSource('[réseau] AdGuard en défaut'), 'réseau');
	assert.equal(lineSource('[pve-01] cpu 3 %'), 'système');
	const lines = [{ text: '[frigate] a' }, { text: '[ping] b' }, { text: '[pve] c' }];
	assert.deepEqual(visibleLines(lines, 'frigate,système'), [{ text: '[ping] b' }]);
	assert.equal(visibleLines(lines, '').length, 3);
	const query = new URLSearchParams('terminalHide=frigate,r%C3%A9seau');
	assert.equal(parseAppearance(query).terminalHide, 'frigate,réseau');
	const invalid = new URLSearchParams('terminalHide=%3Cscript%3E');
	assert.equal(parseAppearance(invalid).terminalHide, '');
});

test('desks : une config sans desks en a un seul, les suivants gardent leur id', () => {
	const base = { columns: ['1fr'], widgets: [{ type: 'node', col: 1 }] };
	const one = toDesks({ desktop: base });
	assert.equal(one.length, 1);
	assert.equal(one[0].name, 'DESK');
	const many = toDesks({
		desktop: { ...base, name: 'MAISON' },
		desks: [
			{ id: 'reseau', name: 'RÉSEAU', ...base, wide: base },
			{ name: 'TROIS', ...base }
		]
	});
	assert.deepEqual(
		many.map((desk) => [desk.id, desk.name]),
		[
			['main', 'MAISON'],
			['reseau', 'RÉSEAU'],
			['desk-3', 'TROIS']
		]
	);
	assert.deepEqual(many[1].wide?.columns, ['1fr']);

	// Tout ce qui s'affiche quelque part est chargé, onglets compris.
	const types = placedTypes(
		toDesks({
			desktop: {
				columns: ['1fr'],
				widgets: [{ type: 'tabs', col: 1, tabs: ['flow', 'releases'] }]
			},
			desks: [{ name: 'B', columns: ['1fr'], widgets: [{ type: 'topology', col: 1 }] }]
		}),
		DEFAULTS
	);
	assert.deepEqual(types, ['flow', 'releases', 'topology']);

	// La config par défaut est valide et montre plusieurs desks, dont la vue en étiquettes.
	assert.equal(toDesks(CONFIG.layouts).length, 3);
	const parsed = parseConfigText(
		`layouts:
  desktop:
    name: A
    columns: [1fr]
    widgets:
      - { type: tabs, col: 1, tabs: [flow, traffic] }
  desks:
    - { id: reseau, name: B, columns: [1fr], widgets: [{ type: flow, col: 1 }] }
`,
		{}
	);
	assert.deepEqual(parsed.errors, []);
	assert.deepEqual(parsed.config.layouts.desktop.widgets[0].tabs, ['flow', 'traffic']);
	const refused = parseConfigText(
		`layouts:
  desktop:
    columns: [1fr]
    widgets:
      - { type: tabs, col: 1, tabs: [topology] }
`,
		{}
	);
	assert.equal(refused.errors.length, 1);
});

test('desks : un nouveau desk arrive avec les alertes et le terminal', () => {
	const desk = newDesk(['main', 'desk-3'], 3);
	assert.equal(desk.id, 'desk-4');
	assert.equal(desk.name, 'DESK 3');
	assert.deepEqual(
		desk.desktop.widgets.map((w) => w.type),
		['alerts', 'terminal']
	);
});

test('onglets : choix, ordre, et toujours au moins un', () => {
	const base = {
		columns: ['1fr'],
		widgets: [{ type: 'tabs', id: 'a', col: 1, tabs: ['flow', 'traffic'] }]
	};
	const more = toggleTab(base, 0, 'releases');
	assert.deepEqual(more.widgets[0].tabs, ['flow', 'traffic', 'releases']);
	const less = toggleTab(toggleTab(base, 0, 'flow'), 0, 'traffic');
	assert.deepEqual(less.widgets[0].tabs, ['traffic']);
	assert.deepEqual(moveTab(base, 0, 'traffic', -1).widgets[0].tabs, ['traffic', 'flow']);

	// Plusieurs cartes à onglets sur un plateau : chacune a son identité.
	const board = {
		plateau: { cols: 78, rows: 40 },
		widgets: [{ type: 'tabs', id: 'tabs-1', x: 0, y: 0, w: 20, h: 10 }]
	};
	const one = /** @type {any} */ (plateauAddTo(board, 'tabs', ['traffic']));
	const two = /** @type {any} */ (plateauAddTo(one, 'tabs', ['traffic']));
	const ids = two.widgets
		.filter((/** @type {any} */ w) => w.type === 'tabs')
		.map((/** @type {any} */ w) => w.id);
	assert.equal(new Set(ids).size, 3);
});

test('topologie : un plateau par Proxmox, chacun ses invités', () => {
	const placed = layoutScene([
		{ id: 'host', kind: 'host', name: 'PVE-A' },
		{ id: 'pve-b/host', kind: 'host', name: 'PVE-B' },
		{ id: 'nas', kind: 'nas', name: 'NAS' },
		{ id: '100', kind: 'guest', name: 'web', guest: '100' },
		{ id: '101', kind: 'guest', name: 'db', guest: '101' },
		{ id: 'pve-b/100', kind: 'guest', name: 'dns', guest: 'pve-b/100' }
	]);
	const plates = placed.filter((node) => node.plate);
	assert.deepEqual(
		plates.map((plate) => plate.id),
		['host', 'pve-b/host']
	);
	const [a, b] = plates;
	assert.ok(a.y + a.d <= b.y, 'les plateaux ne se chevauchent pas');
	for (const guest of placed.filter((node) => node.onPlate)) {
		const plate = plates.find((one) => one.id === guest.plateOf);
		assert.ok(plate, `${guest.id} a son plateau`);
		assert.ok(
			guest.y >= plate.y && guest.y + guest.d <= plate.y + plate.d,
			`${guest.id} sur son plateau`
		);
	}
	assert.equal(placed.find((node) => node.id === 'pve-b/100')?.plateOf, 'pve-b/host');
	// D'un plateau à l'autre, la piste se trace ; sur un même plateau, non. Elle monte sur chaque socle.
	const lines = sceneLinks(placed, [
		{ from: '100', to: 'pve-b/100' },
		{ from: '100', to: '101' }
	]);
	assert.equal(lines.length, 1);
	const runs = splitOnFloor(lines[0].path, plates);
	assert.ok(runs.filter((run) => run.up).length >= 2, 'sur les deux socles');
});

test('topologie : scène placée par zones, étiquettes sans chevauchement', () => {
	/** @param {number} count */
	const nodes = (count) => [
		{ id: 'host', kind: 'host', name: 'PVE' },
		{ id: 'router', kind: 'router', name: 'BOX' },
		{ id: 'net', kind: 'internet', name: 'NET' },
		{ id: 'nas', kind: 'nas', name: 'NAS', full: 66 },
		{ id: 'cam', kind: 'device', name: 'CAM' },
		...Array.from({ length: count }, (_, i) => ({
			id: String(100 + i),
			kind: 'guest',
			name: `g${i}`,
			guest: String(100 + i),
			ram: i * 3
		}))
	];
	for (const count of [0, 3, 12, 30]) {
		const placed = layoutScene(nodes(count));
		const plate = placed.find((node) => node.plate);
		assert.ok(plate);
		assert.equal(placed.length, count + 5);
		for (const guest of placed.filter((node) => node.onPlate)) {
			assert.ok(guest.x >= plate.x && guest.x + guest.w <= plate.x + plate.w, 'dans le plateau');
			assert.ok(guest.y >= plate.y && guest.y + guest.d <= plate.y + plate.d, 'dans le plateau');
			assert.ok(Number.isFinite(guest.h) && guest.h > 0);
		}
		// Aucune machine ne se chevauche avec une autre hors du plateau.
		const free = placed.filter((node) => !node.onPlate);
		for (const a of free) {
			for (const b of free) {
				if (a === b) continue;
				const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.d <= b.y || b.y + b.d <= a.y;
				assert.ok(apart, `${a.id} et ${b.id} se chevauchent à ${count} invités`);
			}
		}
	}
	const placed = layoutScene(nodes(3));
	const lines = sceneLinks(placed, [
		{ from: '100', to: '101' },
		{ from: '100', to: 'nas' },
		{ from: 'host', to: 'nas' }
	]);
	// Entre invités : rien. Vers l'extérieur : une piste chacun, l'invité comme son hôte, une seule fois.
	const ends = lines.map(({ from, to }) => [from.id, to.id].sort().join());
	assert.equal(ends.filter((pair) => pair === 'host,nas').length, 1);
	assert.equal(ends.filter((pair) => pair === '100,nas').length, 1);
	assert.equal(ends.includes('100,101'), false);

	const heights = placeLabels([
		{ id: 'a', x: 100, y: 100, width: 60, priority: 2 },
		{ id: 'b', x: 110, y: 100, width: 60, priority: 4 },
		{ id: 'c', x: 500, y: 100, width: 60, priority: 1 }
	]);
	assert.equal(heights.get('b'), 100);
	assert.equal(heights.get('a'), 88);
	assert.equal(heights.get('c'), 100);
	// En 4K, une étiquette plus haute monte d'autant.
	const tall = ['a', 'b'].map((id, i) => ({ id, x: 100, y: 100 + 15 * i, width: 60, priority: i }));
	assert.deepEqual([placeLabels(tall).get('a'), placeLabels(tall, 22).get('a')], [100, 78]);
	const crowded = placeLabels(
		Array.from({ length: 6 }, (_, i) => ({ id: String(i), x: 100, y: 100, width: 60, priority: i }))
	);
	assert.equal([...crowded.values()].filter((y) => y === null).length, 3);
});

test('édition : ordre mobile', () => {
	assert.deepEqual(moveInOrder(['a', 'b'], 'b', -1), ['b', 'a']);
	assert.deepEqual(moveInOrder(['a', 'b'], 'a', -1), ['a', 'b']);
});

test('disposition : carte étalée, carte détachée, grand écran', () => {
	const base = {
		columns: ['24rem', '1fr', '26rem'],
		mobile: [],
		widgets: [
			{ type: 'node', col: 1, grow: 2 },
			{ type: 'releases', col: 1 },
			{ type: 'tabs', col: 2, tabs: ['flow', 'traffic'] },
			{ type: 'alerts', col: 2, row: /** @type {const} */ ('bottom'), span: 2 }
		]
	};
	const columns = resolveLayout(base, DEFAULTS);
	assert.equal(columns[0].main[0].grow, 2);
	assert.equal(columns[0].main[1].type, 'releases');
	assert.deepEqual(columns[1].main[0].options.tabs, ['flow', 'traffic']);
	assert.equal(columns[1].band?.type, 'alerts');
	assert.equal(columns[1].band?.span, 2);
	assert.equal(columns[2].covered, true);
	assert.equal(columns[0].covered, false);

	// Trop large ou zone déjà prise : la carte reste dans sa colonne plutôt que de disparaître.
	const tooWide = {
		...base,
		widgets: [{ type: 'alerts', col: 3, row: /** @type {const} */ ('bottom'), span: 2 }]
	};
	assert.equal(resolveLayout(tooWide, DEFAULTS)[2].bottom[0].type, 'alerts');

	const config = { layouts: { desktop: base, wide: { columns: ['1fr'], widgets: [] } } };
	assert.deepEqual(toDesks(config.layouts)[0].wide?.columns, ['1fr']);
	assert.deepEqual(toDesks(config.layouts)[0].desktop.columns, base.columns);
	assert.equal(toDesks({ desktop: base })[0].wide, null);
});

test('fitSheet pose le desk entier sous la barre, sans jamais l’agrandir', () => {
	const screen = { width: 1920, height: 1080 };
	const fitted = fitSheet({ width: 1920, height: 1080 }, screen, 64, 12);
	assert.ok(fitted.y >= 64 + 12);
	assert.ok(fitted.y + 1080 * fitted.scale <= 1080 - 12 + 0.001);
	assert.ok(fitted.x > 0);
	assert.equal(fitted.x, (1920 - 1920 * fitted.scale) / 2);
	// Un desk plus haut que l'écran rentre lui aussi.
	const tall = fitSheet({ width: 1920, height: 1500 }, screen, 64, 12);
	assert.ok(1500 * tall.scale <= 1080 - 64 - 24 + 0.001);
	// Un petit desk garde sa taille.
	assert.equal(fitSheet({ width: 800, height: 400 }, screen, 64, 12).scale, 1);
	// La bibliothèque ouverte à droite : le desk se réduit à sa gauche, entier.
	const beside = fitSheet({ width: 1920, height: 1080 }, screen, 64, 12, 400);
	assert.ok(beside.x + 1920 * beside.scale <= 1920 - 400 - 12 + 0.001);
	assert.ok(beside.scale < fitted.scale && beside.scale >= 0.7);
	// Sur un écran étroit, il ne descend pas sous 70 % : la bibliothèque en couvre un bord.
	const narrow = fitSheet({ width: 1280, height: 720 }, { width: 1280, height: 720 }, 64, 12, 600);
	assert.equal(narrow.scale, 0.7);
	assert.equal(narrow.x, 12);
});

test('une scène encore sans largeur ne produit aucun tracé invalide', () => {
	const flat = { left: 0, right: 0, top: 0, bottom: 0 };
	const routes = traceLinks(
		{ a: flat, b: flat, c: flat },
		[{ from: 'a', to: 'c', kind: 'http' }],
		[],
		0
	);
	assert.ok(routes.length);
	assert.ok(routes.every((route) => !route.d.includes('NaN')));
});

test('plateau : bords partagés, cascade jusqu’aux minimums, échange et ajout', () => {
	const size = { cols: 78, rows: 40 };
	/** @type {(...v: any[]) => any} */
	const mk = (id, x, y, w, h, minW, minH) => ({ id, x, y, w, h, minW, minH });
	const desk = [
		mk('node', 0, 0, 20, 17, 14, 13),
		mk('guests', 0, 17, 20, 12, 12, 7),
		mk('storage', 0, 29, 20, 11, 12, 6),
		mk('counters', 20, 0, 36, 5, 20, 4),
		mk('services', 20, 5, 36, 18, 18, 8),
		mk('tabs', 20, 23, 36, 9, 18, 7),
		mk('plex', 20, 32, 18, 8, 12, 7),
		mk('cams', 38, 32, 18, 8, 12, 7),
		mk('alerts', 56, 0, 22, 9, 12, 5),
		mk('terminal', 56, 9, 22, 19, 12, 7),
		mk('network', 56, 28, 22, 12, 14, 9)
	];
	/** @type {(cards: any[], id: string) => any} */
	const at = (cards, id) => cards.find((c) => c.id === id);
	const index = (/** @type {string} */ id) => desk.findIndex((c) => c.id === id);
	assert.ok(plateauFits(desk, size));
	let r = plateauMoveEdge(desk, index('node'), 'right', 4, size);
	assert.equal(r.applied, 4);
	assert.deepEqual([at(r.cards, 'counters').x, at(r.cards, 'services').w], [24, 32]);
	// En cascade : Compteurs et Services à leur minimum poussent Alertes et Terminal, 26 cases au plus.
	r = plateauMoveEdge(desk, index('node'), 'right', 40, size);
	assert.equal(r.applied, 26);
	assert.ok(r.limited && plateauFits(r.cards, size));
	r = plateauMoveEdge(desk, index('alerts'), 'left', 3, size);
	assert.deepEqual([at(r.cards, 'alerts').x, at(r.cards, 'counters').w], [53, 33]);
	// Réduire : la voisine collée reprend la place, sauf si on le refuse.
	r = plateauMoveEdge(desk, index('alerts'), 'bottom', -3, size);
	assert.deepEqual([at(r.cards, 'terminal').y, at(r.cards, 'terminal').h], [6, 22]);
	r = plateauMoveEdge(desk, index('alerts'), 'bottom', -3, size, false);
	assert.equal(at(r.cards, 'terminal').y, 9);
	// Échange de deux cartes de même taille ; aucune place libre pour une autre.
	let m = plateauMoveCard(desk, index('plex'), 38, 32, size);
	assert.equal(m.kind, 'swap');
	assert.equal(at(m.cards, 'cams').x, 20);
	assert.equal(plateauMoveCard(desk, index('plex'), 50, 10, size).kind, 'blocked');
	assert.equal(plateauAddCard(desk, mk('x', 0, 0, 14, 8, 12, 7), size), null);
	// Aucune taille d'écran imposée : sur 22 × 12 cases, le nœud (min 14 × 13) tient en 20 × 12.
	const tiny = { cols: 22, rows: 12 };
	const alone = /** @type {any[]} */ (plateauAddCard([], mk('node', 0, 0, 20, 17, 14, 13), tiny));
	assert.deepEqual([alone[0].w, alone[0].h], [20, 12]);
	assert.ok(plateauFits(alone, tiny));
	assert.ok(
		plateauFits(plateauScale(desk, size, { cols: 156, rows: 80 }), { cols: 156, rows: 80 })
	);
	assert.deepEqual(plateauSize(1888, 968, 16, 12), { cols: 79, rows: 40 });
});

test('plateau : à l’échelle d’un écran plus bas, la carte du bas reste sur le plateau', () => {
	const from = { cols: 86, rows: 39 };
	const to = { cols: 86, rows: 34 };
	const cards = [
		{ type: 'links', x: 0, y: 0, w: 18, h: 26, minW: 8, minH: 6 },
		{ type: 'node', x: 0, y: 26, w: 18, h: 13, minW: 12, minH: 13 }
	];
	const out = plateauScale(cards, from, to);
	assert.ok(plateauFits(out, to));
	// L'hyperviseur garde son minimum : c'est la carte du dessus qui rétrécit.
	assert.deepEqual(
		out.map((c) => [c.y, c.h]),
		[
			[0, 21],
			[21, 13]
		]
	);
	// Sur une suite d'écrans, tout tient toujours.
	for (const rows of [30, 33, 36, 42, 50]) {
		for (const cols of [60, 75, 86, 100]) {
			assert.ok(plateauFits(plateauScale(cards, from, { cols, rows }), { cols, rows }));
		}
	}
});

test('plateau : une disposition en colonnes devient un plateau plein, sans chevauchement', () => {
	const size = { cols: 79, rows: 40 };
	/** @type {(type: string, extra?: object) => any} */
	const slot = (type, extra = {}) => ({
		type,
		height: null,
		grow: 1,
		span: 1,
		beside: false,
		...extra
	});
	const columns = [
		{
			main: [slot('node'), slot('guests'), slot('storage')],
			bottom: [],
			band: null,
			covered: false
		},
		{
			main: [
				slot('counters', { height: 3 }),
				slot('services', { height: 16 }),
				slot('tabs', { height: 8 })
			],
			bottom: [slot('plex-now', { height: 9 }), slot('cameras')],
			band: null,
			covered: false
		},
		{
			main: [slot('alerts'), slot('terminal'), slot('network')],
			bottom: [],
			band: null,
			covered: false
		}
	];
	const { cards } = plateauFromColumns(
		columns,
		['24rem', '1fr', '26rem'],
		size,
		(t) => t === 'cameras'
	);
	assert.ok(plateauFits(cards, size));
	// Chaque colonne remplit la hauteur ; les hauteurs réglées sont gardées.
	for (const x of [0, 16, 62]) {
		const column = cards.filter((c) => c.x === x || (x === 16 && c.x > 16 && c.x < 62));
		assert.equal(Math.max(...column.map((c) => c.y + c.h)), 40);
	}
	assert.equal(cards.find((c) => c.type === 'services')?.h, 16);
	// La rangée du bas : deux cartes côte à côte, en bas de la colonne du milieu.
	const plex = /** @type {any} */ (cards.find((c) => c.type === 'plex-now'));
	const cams = /** @type {any} */ (cards.find((c) => c.type === 'cameras'));
	assert.equal(plex.y + plex.h, 40);
	assert.equal(cams.x, plex.x + plex.w);
	// Trop de cartes pour la hauteur : elles cèdent jusqu'à leur minimum, et tout reste sur le plateau.
	const crowded = plateauFromColumns(
		[
			{
				main: ['node', 'guests', 'storage', 'alerts', 'terminal', 'network'].map((t) => slot(t)),
				bottom: [],
				band: null,
				covered: false
			}
		],
		['1fr'],
		{ cols: 20, rows: 30 },
		() => false
	);
	assert.equal(Math.max(...crowded.cards.map((c) => c.y + c.h)), 30);
	assert.deepEqual(plateauDistribute(10, [1, 1, 1]), [4, 3, 3]);
});

test('plateau : poser une carte fait de la place, ou échange les rectangles sur un plateau plein', () => {
	const size = { cols: 78, rows: 40 };
	/** @type {(...v: any[]) => any} */
	const mk = (id, x, y, w, h, minW, minH) => ({ id, x, y, w, h, minW, minH });
	// Plein, et la carte recouverte ne peut rétrécir d'aucun côté : les deux échangent leurs
	// rectangles, chacune à la taille de l'autre.
	const full = [mk('a', 0, 0, 30, 40, 10, 10), mk('b', 30, 0, 48, 40, 20, 10)];
	let r = plateauPlace(full, 0, 39, 0, size);
	assert.equal(r.kind, 'swap');
	assert.deepEqual([r.cards[0].x, r.cards[0].w, r.cards[1].x, r.cards[1].w], [30, 48, 0, 30]);
	assert.ok(plateauFits(r.cards, size));
	// De la place : la carte recouverte se décale vers la place libre la plus proche.
	const roomy = [mk('node', 0, 0, 16, 16, 12, 13), mk('services', 20, 0, 50, 20, 18, 8)];
	r = plateauPlace(roomy, 0, 20, 0, size);
	assert.equal(r.kind, 'make-room');
	assert.deepEqual([r.cards[1].x, r.cards[1].y], [20, 16]);
	assert.ok(plateauFits(r.cards, size));
	// Sur de la place libre, elle s'y pose simplement.
	assert.equal(plateauPlace(roomy, 0, 0, 20, size).kind, 'move');
});

test('plateau : un coin change la largeur et la hauteur à la fois', () => {
	const size = { cols: 40, rows: 40 };
	/** @type {(type: string, x: number, y: number, w: number, h: number, minW?: number, minH?: number) => any} */
	const card = (type, x, y, w, h, minW = 4, minH = 4) => ({ type, x, y, w, h, minW, minH });
	// Les deux à la fois, dans la place libre.
	let result = plateauMoveEdges(
		[card('a', 0, 0, 10, 10)],
		0,
		[
			{ edge: 'right', delta: 5 },
			{ edge: 'bottom', delta: 3 }
		],
		size
	);
	assert.deepEqual(
		[result.cards[0].x, result.cards[0].y, result.cards[0].w, result.cards[0].h],
		[0, 0, 15, 13]
	);
	assert.equal(result.limited, null);
	// Le coin haut gauche : la carte s'étend vers le haut et la gauche, son coin opposé ne bouge pas.
	result = plateauMoveEdges(
		[card('a', 10, 10, 10, 10)],
		0,
		[
			{ edge: 'left', delta: 4 },
			{ edge: 'top', delta: 2 }
		],
		size
	);
	assert.deepEqual(
		[result.cards[0].x, result.cards[0].y, result.cards[0].w, result.cards[0].h],
		[6, 8, 14, 12]
	);
	// Rétrécir s'arrête au minimum, et le dit.
	result = plateauMoveEdges(
		[card('a', 0, 0, 10, 10)],
		0,
		[
			{ edge: 'right', delta: -8 },
			{ edge: 'bottom', delta: 0 }
		],
		size
	);
	assert.equal(result.cards[0].w, 4);
	assert.deepEqual(result.limited, { edge: 'right', delta: -8 });
	// Le plateau reste valide quand une voisine doit céder sa place.
	result = plateauMoveEdges(
		[card('a', 0, 0, 10, 10), card('b', 10, 0, 10, 10)],
		0,
		[
			{ edge: 'right', delta: 3 },
			{ edge: 'bottom', delta: 3 }
		],
		size
	);
	assert.ok(plateauFits(result.cards, size));
	assert.deepEqual([result.cards[0].w, result.cards[0].h], [13, 13]);
});

test('plateau : chaque écran prend la disposition la plus proche de sa taille', () => {
	const variants = [
		{ plateau: { cols: 86, rows: 39 } },
		{ plateau: { cols: 38, rows: 22 } },
		{ plateau: { cols: 146, rows: 78 } }
	];
	assert.equal(plateauPick(variants, { cols: 84, rows: 40 }), 0);
	assert.equal(plateauPick(variants, { cols: 40, rows: 20 }), 1);
	assert.equal(plateauPick(variants, { cols: 150, rows: 80 }), 2);
	// Une disposition en colonnes n'a pas de taille : rien à choisir, elle se convertit.
	assert.equal(plateauPick([{}], { cols: 80, rows: 40 }), -1);
	// À 10 % près, c'est le même écran : une fenêtre un peu plus petite ne crée rien de neuf.
	assert.ok(plateauSameScreen({ cols: 86, rows: 39 }, { cols: 80, rows: 37 }));
	assert.ok(!plateauSameScreen({ cols: 86, rows: 39 }, { cols: 38, rows: 22 }));
});

test('flux : un libellé ne passe jamais sous un bloc, il se pose à côté ou se tait', () => {
	const box = { left: 80, right: 200, top: 40, bottom: 70 };
	// « 8 routes » tomberait dans le bloc : il descend sous lui… ou monte au-dessus.
	const [moved] = separateLabels([{ x: 120, y: 60, text: '8 routes' }], [box]);
	assert.ok(moved.y > 70 + 3 || moved.y - 11 < 40);
	assert.equal(moved.text, '8 routes');
	// Coincé entre deux blocs serrés : il se tait plutôt que d'être caché.
	const tight = [
		{ left: 0, right: 400, top: 0, bottom: 39 },
		{ left: 0, right: 400, top: 41, bottom: 200 }
	];
	assert.equal(separateLabels([{ x: 120, y: 40, text: 'x' }], tight)[0].text, '');
});

test('bandeau : une phrase maison toutes les N infos, sans répétition avant le tour complet', async () => {
	const { nextEntry, startRotation } = await import('#lib/widgets/ticker/rotation.js');
	const items = ['a', 'b', 'c'].map((title) => ({
		source: 'K',
		title,
		href: `https://x/${title}`
	}));
	const phrases = [{ source: 'CHOOM', every: 2, lines: ['p1', 'p2', 'p3'] }];
	const rotation = startRotation();
	const seen = Array.from({ length: 12 }, () => nextEntry(rotation, items, phrases)?.title);
	// Deux infos, une phrase, et ainsi de suite ; les infos reprennent où elles en étaient.
	assert.deepEqual(
		seen.map((title) => (title?.startsWith('p') ? 'P' : title)),
		['a', 'b', 'P', 'c', 'a', 'P', 'b', 'c', 'P', 'a', 'b', 'P']
	);
	// Les trois premières phrases sont les trois du fichier, chacune une fois.
	const firstTurn = seen.filter((title) => title?.startsWith('p')).slice(0, 3);
	assert.deepEqual([...firstTurn].sort(), ['p1', 'p2', 'p3']);

	// Sans infos : les phrases seules ; sans rien : rien.
	const alone = startRotation();
	assert.equal(nextEntry(alone, [], phrases)?.source, 'CHOOM');
	assert.equal(nextEntry(startRotation(), [], []), null);

	// Une étiquette en tête de ligne devient le nom ; sans texte après elle, la ligne reste entière.
	const { labelled } = await import('#lib/widgets/ticker/rotation.js');
	assert.deepEqual(labelled('[SYS//NET] Intrusion bloquée.', 'CHOOM'), {
		source: 'SYS//NET',
		title: 'Intrusion bloquée.'
	});
	assert.deepEqual(labelled('Sans étiquette.', 'CHOOM'), {
		source: 'CHOOM',
		title: 'Sans étiquette.'
	});
	assert.deepEqual(labelled('[SEUL]', 'CHOOM'), { source: 'CHOOM', title: '[SEUL]' });
});

test('bibliothèque : chaque carte a sa rubrique et sa description', async () => {
	const ids = CARD_CATEGORIES.map((c) => c.id);
	for (const type of WIDGET_TYPES) {
		const { meta } = await import(`#lib/widgets/${type}/meta.js`);
		assert.ok(ids.includes(meta.category ?? ''), `${type} : rubrique`);
		assert.ok(meta.description, `${type} : description`);
	}
});

test('bibliothèque : rangée par rubrique, alphabétique, filtrée sans accents', () => {
	const entries = [
		{ title: 'Réseau', note: 'DNS', category: 'network' },
		{ title: 'Stockage', note: 'disques', category: 'infra' },
		{ title: 'Hyperviseur', note: 'CPU', category: 'infra' },
		{ title: 'Débit', note: 'latence', category: 'network' }
	];
	assert.deepEqual(
		libraryGroups(entries, '').map((g) => [g.id, g.entries.map((e) => e.title)]),
		[
			['infra', ['Hyperviseur', 'Stockage']],
			['network', ['Débit', 'Réseau']]
		]
	);
	assert.deepEqual(
		libraryGroups(entries, 'DEBIT').flatMap((g) => g.entries.map((e) => e.title)),
		['Débit']
	);
	// Le nom d'une rubrique la trouve entière.
	assert.equal(libraryGroups(entries, 'réseau')[0].entries.length, 2);
	assert.deepEqual(libraryGroups(entries, 'zzz'), []);
});

test('bibliothèque : chaque carte dit ses sources, et la recherche les trouve', () => {
	const instances = [
		{ name: 'proxmox', kind: 'proxmox' },
		{ name: 'pve-garage', kind: 'proxmox' },
		{ name: 'adguard', kind: 'adguard' },
		{ name: 'pihole', kind: 'pihole' }
	];
	// Une carte à source unique lit la première, ou celle qu'elle nomme.
	assert.equal(cardFeeds('node', instances), 'Proxmox');
	assert.equal(cardFeeds('node', instances, 'pve-garage'), 'Proxmox · pve-garage');
	// Une carte qui réunit plusieurs services les nomme tous.
	assert.equal(cardFeeds('network', instances), 'AdGuard, Pi-hole');
	assert.equal(cardFeeds('notes', instances), '');
	const entries = [
		{ title: 'Hyperviseur', note: 'CPU', from: 'Proxmox', category: 'infra' },
		{ title: 'Hyperviseur', note: 'CPU', from: 'Proxmox · pve-garage', category: 'infra' },
		{ title: 'Réseau', note: 'DNS', from: 'AdGuard, Pi-hole', category: 'network' }
	];
	assert.deepEqual(
		libraryGroups(entries, 'pve-garage').flatMap((g) => g.entries.map((e) => e.from)),
		['Proxmox · pve-garage']
	);
	assert.equal(libraryGroups(entries, 'proxmox')[0].entries.length, 2);
});

test('desk construit : les cartes des API, la principale de chacune d’abord', () => {
	const instances = [
		{ name: 'proxmox', kind: 'proxmox' },
		{ name: 'pve-garage', kind: 'proxmox' },
		{ name: 'adguard', kind: 'adguard' },
		{ name: 'pihole', kind: 'pihole' }
	];
	const categoryOf = (/** @type {string} */ type) =>
		type === 'network' ? 'network' : type === 'notes' ? 'tools' : 'infra';
	const cards = deskCards(instances, { categoryOf, services: true });
	// Services, puis la carte principale de chaque API, puis les suivantes.
	assert.deepEqual(cards.slice(0, 4), [
		{ type: 'services', main: true },
		{ type: 'node', main: true },
		{ type: 'node', sources: ['pve-garage'], main: true },
		{ type: 'network', main: true }
	]);
	// Les Invités réunissent les deux Proxmox ; Réseau n'est posé qu'une fois.
	assert.deepEqual(
		cards.filter((card) => card.type === 'guests'),
		[{ type: 'guests', sources: ['proxmox', 'pve-garage'] }]
	);
	assert.equal(cards.filter((card) => card.type === 'network').length, 1);
	assert.deepEqual(deskCards(instances, { categoryOf, category: 'network' }), [
		{ type: 'network', main: true }
	]);
	// Sans Hyperviseur, la carte principale de Proxmox devient la suivante de sa fiche.
	assert.deepEqual(deskCards(instances, { categoryOf, usable: (type) => type !== 'node' })[0], {
		type: 'guests',
		sources: ['proxmox', 'pve-garage'],
		main: true
	});
});

test('desk construit : il remplit le plateau sans trou ni chevauchement, chaque carte à son minimum', () => {
	const instances = [
		{ name: 'proxmox', kind: 'proxmox' },
		{ name: 'pve-garage', kind: 'proxmox' },
		{ name: 'glances', kind: 'glances' },
		{ name: 'adguard', kind: 'adguard' }
	];
	const cards = deskCards(instances, { categoryOf: () => 'infra', services: true });
	for (const size of [
		{ cols: 60, rows: 30 },
		{ cols: 90, rows: 44 },
		{ cols: 30, rows: 20 }
	]) {
		const { widgets, left } = buildDesk(cards, size);
		assert.equal(widgets.length + left, cards.length);
		assert.ok(plateauFits(plateauCardsOf(widgets), size), `${size.cols} × ${size.rows}`);
		const area = widgets.reduce((sum, w) => sum + w.w * w.h, 0);
		assert.equal(area, size.cols * size.rows, `${size.cols} × ${size.rows} : rempli`);
		// Les cartes principales passent avant les autres.
		const mains = cards.filter((card) => card.main).length;
		assert.ok(widgets.length >= Math.min(mains, Math.floor(size.cols / 18)));
		assert.ok(widgets.every((w) => !('main' in w)));
	}
	assert.deepEqual(buildDesk([], { cols: 60, rows: 30 }), { widgets: [], left: 0 });
});

test('plateau : une carte verrouillée ne bouge ni ne change de taille', () => {
	const size = { cols: 40, rows: 20 };
	/** @type {(type: string, x: number, y: number, w: number, h: number, locked?: boolean) => any} */
	const card = (type, x, y, w, h, locked = false) => ({
		type,
		x,
		y,
		w,
		h,
		minW: 4,
		minH: 4,
		locked
	});
	const box = (/** @type {any} */ c) => [c.x, c.y, c.w, c.h];
	// Elle-même : ni tirée, ni déplacée.
	const alone = [card('a', 0, 0, 10, 10, true)];
	assert.equal(plateauMoveEdge(alone, 0, 'right', 5, size).applied, 0);
	assert.equal(plateauMoveCard(alone, 0, 5, 5, size).kind, 'blocked');
	assert.equal(plateauPlace(alone, 0, 5, 5, size).kind, 'blocked');
	// Sa voisine grandit jusqu'à elle, sans la pousser ni la rétrécir.
	let cards = [card('a', 0, 0, 10, 10), card('b', 10, 0, 10, 10, true)];
	let result = plateauMoveEdge(cards, 0, 'right', 6, size);
	assert.equal(result.applied, 0);
	assert.deepEqual(box(result.cards[1]), [10, 0, 10, 10]);
	// Une voisine qui rétrécit ne lui laisse pas la place.
	result = plateauMoveEdge(cards, 0, 'right', -3, size);
	assert.deepEqual(box(result.cards[1]), [10, 0, 10, 10]);
	// Posée dessus, une carte ne la déloge pas : elle prend la place libre la plus proche.
	cards = [card('a', 30, 0, 10, 10), card('b', 0, 0, 10, 10, true)];
	const placed = plateauPlace(cards, 0, 2, 0, size);
	assert.deepEqual(box(placed.cards[1]), [0, 0, 10, 10]);
	assert.ok(plateauFits(placed.cards, size));
	// Un échange avec elle est refusé.
	cards = [card('a', 20, 0, 10, 10), card('b', 0, 0, 10, 10, true)];
	assert.deepEqual(box(plateauMoveCard(cards, 0, 0, 0, size).cards[1]), [0, 0, 10, 10]);
});

test('rythmes : celui de la carte, son plancher, et la plus vive de deux cartes aux mêmes données', () => {
	assert.equal(cardRefresh('node', null, 'normal'), 5);
	assert.equal(cardRefresh('node', null, 'eco'), 15);
	// Un rythme choisi ne dépend pas du réglage global, et ne descend pas sous sa source.
	assert.equal(cardRefresh('node', 2, 'eco'), 2);
	assert.equal(cardRefresh('services', 5), 30);
	assert.deepEqual(refreshSteps('weather'), [900, 1800, 3600]);
	assert.equal(refreshSteps('node')[0], 2);
	const table = refreshTable(
		['node', 'services'],
		[
			{ type: 'node', sources: ['pve-b'], refresh: 10 },
			{ type: 'node', sources: ['pve-b'], refresh: 3 },
			{ type: 'node' },
			{ type: 'calendar', refresh: 60 }
		],
		'normal'
	);
	assert.deepEqual(table, { node: 5, services: 30, 'node@pve-b': 3 });
	// Plus lent que son type, sans source nommée : sa clé est celle du type, et il l'emporte.
	assert.equal(refreshTable(['weather'], [{ type: 'weather', refresh: 1800 }]).weather, 1800);
	// Sauf si une autre carte lit les mêmes données, à son rythme par défaut.
	assert.equal(
		refreshTable(['weather'], [{ type: 'weather', refresh: 1800 }, { type: 'weather' }]).weather,
		900
	);
	assert.equal(rhythmLabel(900), '15 min');
});

test('flux : la box se place entre Internet et le reste', () => {
	const nodes = [
		{ id: 'net', kind: 'internet' },
		{ id: 'box', kind: 'router' },
		{ id: 'vpn', kind: 'vpn' },
		{ id: 'lxc', kind: 'guest' }
	];
	const links = throughBox(nodes, [
		{ from: 'net', to: 'box', kind: 'wan', views: ['entrant'] },
		{ from: 'net', to: 'vpn', kind: 'vpn', views: ['entrant'] },
		{ from: 'vpn', to: 'lxc', kind: 'vpn', views: ['entrant'] }
	]);
	assert.deepEqual(layoutColumns(nodes, lensLinks(links, 'entrant')), [
		['net'],
		['box'],
		['vpn'],
		['lxc']
	]);
	// Sans ligne déclarée, rien ne change.
	const plain = [{ from: 'net', to: 'vpn', kind: 'vpn' }];
	assert.equal(throughBox(nodes, plain), plain);
});

test('zoom du flux : la colonne garde ce qu’elle loge, rangé par nom', () => {
	const row = (/** @type {string} */ name, /** @type {number} */ rate) => ({
		name,
		rateIn: rate,
		rateOut: 0,
		web: false,
		docker: true,
		via: '',
		state: 'running'
	});
	const zoom = {
		id: 'lxc',
		rows: [row('zeta', 30), row('alpha', 20), row('mid', 10), row('low', 1)],
		more: 0,
		loaded: true
	};
	const machine = { id: 'lxc', name: 'LXC' };
	// Une colonne de un bloc, trois colonnes au plus : les deux plus actifs, puis « +2 ».
	const view = zoomGraph(
		{ nodes: [machine, { id: 'autre' }] },
		[zoom],
		'out',
		(r) => `${r} o/s`,
		1
	);
	assert.deepEqual(
		view.nodes.map((/** @type {any} */ node) => node.name),
		['LXC', 'alpha', 'zeta', '+2']
	);
	assert.equal(view.nodes[1].sub, 'conteneur · 20 o/s');
	assert.deepEqual(view.columns, [['lxc'], ['zoom:lxc:alpha'], ['zoom:lxc:zeta'], ['zoom:lxc:+2']]);
	assert.deepEqual(
		view.links.slice(0, 2).map((/** @type {any} */ link) => [link.from, link.to, link.rate]),
		[
			['lxc', 'zoom:lxc:alpha', 20],
			['lxc', 'zoom:lxc:zeta', 30]
		]
	);
	// En Sortant, les services vont vers la machine, posée à droite.
	const back = zoomGraph({ nodes: [machine] }, [zoom], 'in', String, 10);
	assert.equal(back.links[0].to, 'lxc');
	assert.deepEqual(back.columns.at(-1), ['lxc']);
	assert.equal(back.columns.length, 2);
});

test('zoom du flux : une carte large garde ce qui mène à la machine', () => {
	const nodes = [
		{ id: 'net', name: 'NET' },
		{ id: 'box', name: 'BOX' },
		{ id: 'vpn', name: 'VPN' },
		{ id: 'dns', name: 'DNS' },
		{ id: 'lxc', name: 'LXC' }
	];
	const links = [
		{ from: 'net', to: 'box' },
		{ from: 'box', to: 'vpn' },
		{ from: 'vpn', to: 'lxc' },
		{ from: 'box', to: 'dns' }
	];
	const layout = [['net'], ['box'], ['vpn', 'dns'], ['lxc']];
	const zoom = {
		id: 'lxc',
		rows: [
			{ name: 'app', rateIn: 1, rateOut: 1, web: false, docker: true, via: '', state: 'running' }
		],
		more: 0,
		loaded: true
	};
	// Large : tout le chemin, sans le DNS qui n'y mène pas.
	const wide = zoomGraph({ nodes, links }, [zoom], 'out', String, 5, 7, layout);
	assert.deepEqual(wide.columns, [['net'], ['box'], ['vpn'], ['lxc'], ['zoom:lxc:app']]);
	assert.equal(wide.links.length, 4);
	// Étroite : les colonnes les plus proches seulement, puis plus rien.
	assert.deepEqual(zoomGraph({ nodes, links }, [zoom], 'out', String, 5, 3, layout).columns, [
		['vpn'],
		['lxc'],
		['zoom:lxc:app']
	]);
	assert.deepEqual(zoomGraph({ nodes, links }, [zoom], 'out', String, 5, 2, layout).columns, [
		['lxc'],
		['zoom:lxc:app']
	]);
});

test('zoom du flux : plusieurs machines, chacune face à ses services', () => {
	const row = (/** @type {string} */ name) => ({
		name,
		rateIn: 1,
		rateOut: 0,
		web: false,
		docker: true,
		via: '',
		state: 'running'
	});
	const nodes = [{ id: 'net' }, { id: 'a' }, { id: 'b' }];
	const links = [
		{ from: 'net', to: 'a' },
		{ from: 'net', to: 'b' }
	];
	const zooms = [
		{ id: 'b', rows: [row('web'), row('db')], more: 0, loaded: true },
		{ id: 'a', rows: [row('web'), row('x'), row('y'), row('z')], more: 0, loaded: true }
	];
	const graph = zoomGraph({ nodes, links }, zooms, 'out', String, 3, 9, [['net'], ['a', 'b']]);
	// Dans l'ordre de la vue ; un service du même nom sur deux machines reste deux blocs.
	assert.deepEqual(graph.columns, [
		['net'],
		['a', 'b'],
		['zoom:a:web', 'zoom:a:x', 'zoom:b:db'],
		['zoom:a:y', 'zoom:a:z', 'zoom:b:web']
	]);
	assert.equal(graph.links.filter((link) => link.from === 'b').length, 2);
	// Une seule ouverte : sa voisine reste à sa place, rétractée.
	const one = zoomGraph({ nodes, links }, [zooms[0]], 'out', String, 3, 9, [['net'], ['a', 'b']]);
	assert.deepEqual(one.columns, [['net'], ['a', 'b'], ['zoom:b:db', 'zoom:b:web']]);
	assert.ok(one.nodes.some((/** @type {any} */ node) => node.id === 'a'));
	// La place que les petites laissent revient à la grande.
	assert.deepEqual(shareRoom([1, 1, 31, 1], 9), [1, 1, 6, 1]);
	assert.deepEqual(shareRoom([1, 31, 1], 15), [1, 13, 1]);
});

test('topologie : les pistes contournent les blocs, à angle droit, sans se superposer', () => {
	const a = { id: 'a', x: 0, y: 0, w: 2, d: 2 };
	const b = { id: 'b', x: 12, y: 0, w: 2, d: 2 };
	const wall = { id: 'wall', x: 6, y: -3, w: 2, d: 8 };
	const c = { id: 'c', x: 0, y: 8, w: 2, d: 2 };
	const d = { id: 'd', x: 12, y: 8, w: 2, d: 2 };
	const routes = routeTraces(
		[a, b, wall, c, d],
		[
			[a, b],
			[c, d]
		]
	);
	/** @param {[number, number]} p @param {{ x: number, y: number, w: number, d: number }} n */
	const within = (p, n) => p[0] > n.x && p[0] < n.x + n.w && p[1] > n.y && p[1] < n.y + n.d;
	for (const { path } of routes) {
		// Aucun point dans le mur, et chaque segment droit ou à 45° (les coins coupés).
		assert.ok(path.every((p) => !within(p, wall)));
		for (let k = 1; k < path.length; k++) {
			const [dx, dy] = [path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]];
			assert.ok(
				Math.abs(dx) < 1e-9 || Math.abs(dy) < 1e-9 || Math.abs(Math.abs(dx) - Math.abs(dy)) < 1e-9
			);
		}
	}
	// a → b passe par-dessus ou par-dessous le mur, jamais à travers.
	const top = routes[0].path;
	assert.equal(top[0][0], 2);
	assert.equal(top.at(-1)?.[0], 12);
	assert.ok(top.some((p) => p[1] < -3 || p[1] > 5));
	// Sans place autour d'un bloc, un tracé en L d'un centre à l'autre.
	const boxed = routeTraces([a, { id: 'big', x: -1, y: -1, w: 4, d: 4 }], [[a, a]]);
	assert.equal(boxed[0].path.length, 3);
});

test('topologie : un tronc pour les pistes d’un même bloc, un via au bord du plateau', () => {
	const hub = { id: 'hub', x: 0, y: 0, w: 2, d: 2 };
	const one = { id: 'one', x: 30, y: -2, w: 2, d: 2 };
	const two = { id: 'two', x: 30, y: 4, w: 2, d: 2 };
	const [a, b] = routeTraces(
		[hub, one, two],
		[
			[hub, one],
			[hub, two]
		]
	);
	// Les deux pistes partent du même port et partagent leur premier segment.
	assert.deepEqual(a.path[0], b.path[0]);
	assert.deepEqual(a.path[1], b.path[1]);

	const plate = { id: 'plate', x: 4, y: -2, w: 6, d: 6 };
	const runs = splitOnFloor(
		[
			[0, 1],
			[14, 1]
		],
		plate
	);
	assert.deepEqual(
		runs.map((run) => [run.up, run.points]),
		[
			[
				false,
				[
					[0, 1],
					[4, 1]
				]
			],
			[
				true,
				[
					[4, 1],
					[10, 1]
				]
			],
			[
				false,
				[
					[10, 1],
					[14, 1]
				]
			]
		]
	);
});

test('bandeau : le pack choom intégré suit la langue active (FR / EN)', () => {
	assert.equal(CHOOM_PHRASES.fr.length, CHOOM_PHRASES.en.length);
	assert.ok(CHOOM_PHRASES.fr.length >= 70);
	assert.equal(builtinPhrases('choom.txt', 'fr-FR'), CHOOM_PHRASES.fr);
	assert.equal(builtinPhrases('choom.txt', 'en-GB'), CHOOM_PHRASES.en);
	assert.equal(builtinPhrases('choom.fr.txt', 'en-GB'), CHOOM_PHRASES.fr);
	assert.equal(builtinPhrases('choom.en.txt', 'fr-FR'), CHOOM_PHRASES.en);
	assert.equal(builtinPhrases('custom.txt', 'en-GB'), null);
});

test('services M : une hauteur très basse (< 90 px) déclenche quand même le tassement fill', () => {
	const tile = { width: 216, height: 65.6, gap: 7.2, minWidth: 160 };
	assert.equal(mdGrid(2, 500, 58, tile).fill, true);
	assert.equal(mdGrid(2, 500, 80, tile).fill, false);
});
