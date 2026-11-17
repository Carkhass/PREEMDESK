import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { parseEnv } from 'node:util';
import {
	checkPassword,
	createThrottle,
	SESSION_MS,
	signSession,
	verifySession
} from '#lib/auth/session.server.js';
import {
	applyServices,
	describeServices,
	describeSources,
	planSourceEdit,
	removeSource,
	resolveForTest,
	setEnvValues
} from '#lib/config/sources-file.js';
import { guardRawEdit, plainSecrets } from '#lib/config/raw-edit.js';
import {
	cardSourceErrors,
	dataKey,
	parseDataKey,
	providerInstances,
	cardLink,
	openAddress,
	providersView,
	sourceChoices,
	sourcesProblem
} from '#lib/config/instances.js';
import { describeKey, documentedKeys, keysAt } from '#lib/config/key-docs.js';
import { locate, pathAt } from '#lib/config/yaml-path.js';
import { ConfigSchema, layoutProblem } from '#lib/config/schema.js';
import { readProbe, readProbeError } from '#lib/providers/probe.server.js';
import { createNodePick, PICK_RELEASE_MS } from '#lib/fx/node-pick.js';
import { baseNodeId } from '#lib/widgets/flow/overview.js';
import { moveTab, newDesk, toggleTab } from '#lib/widgets/edit.js';
import { fitSheet, visibleTypes } from '#lib/widgets/layout.js';
import { scaleRefresh } from '#lib/theme/appearance.js';
import * as v from 'valibot';
import assert from 'node:assert/strict';
import {
	sparkPoints,
	barWidth,
	percent,
	polylinePoints,
	ratio,
	withUnit,
	fitRange,
	formatBytes,
	formatRate,
	formatShare,
	formatUptime,
	curvePath
} from '#lib/format.js';
import {
	DEFAULTS,
	appearanceQuery,
	appliedAppearance,
	cardVars,
	paceVars,
	parseAppearance
} from '#lib/theme/appearance.js';
import { drawRetroScene, mix, sceneSize, sunBands } from '#lib/theme/retro-scene.js';
import { FRAME, LETTERS, parseOutline } from '#lib/theme/brand.js';
import { accentFill, themeVars, THEMES } from '#lib/theme/themes.js';
import {
	checkWallpaper,
	isWallpaperName,
	MAX_WALLPAPER_BYTES,
	MAX_WALLPAPER_SIDE,
	readImageInfo,
	sanitizeWallpaperName,
	uniqueWallpaperName,
	wallpaperType,
	wallpaperUrl
} from '#lib/theme/wallpaper.js';
import { scramble } from '#lib/fx/decode.js';
import { keyframesStyle, motionKeyframes, pathPoints } from '#lib/fx/path-motion.js';
import { placedTypes, resolveLayout, slotKey, toDesks } from '#lib/widgets/layout.js';
import { interpolate } from '#lib/config/interpolate.js';
import { parseConfigText } from '#lib/config/parse.js';
import { closest, editDistance } from '#lib/config/explain.js';
import { EditsSchema } from '#lib/config/schema.js';
import { applyMetrics, pingState } from '#lib/providers/http-ping.js';
import { lineSource, visibleLines } from '#lib/widgets/terminal/sources.js';
import { createMinuteHistory, parseTemperatures } from '#lib/providers/sensors.js';
import {
	applyAlertsToServices,
	buildAlerts,
	containersAlert,
	createAlertTracker,
	severityOf,
	severityChoices,
	stuckTorrentsAlert,
	tileOf
} from '#lib/providers/alerts.js';
import { contrastOnBlack, oklabDistance } from '#lib/theme/color.js';
import { heartbeat } from '#lib/fx/ecg.js';
import { applyEdits, EditRefused } from '#lib/config/write.js';
import { MIN_HEIGHTS } from '#lib/widgets/types.js';
import {
	addCard as plateauAddCard,
	addToPlateau as plateauAddTo,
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
import { moveInOrder } from '#lib/widgets/edit.js';
import {
	buildGraph,
	diffGraph,
	discoverGraph,
	ipOfUrl,
	pickAddress,
	stateOf
} from '#lib/providers/graph.js';
import { parseCaddyMetrics } from '#lib/providers/caddy.js';
import { createRates } from '#lib/providers/rates.js';
import { layoutColumns, lensLinks } from '#lib/widgets/flow/layout.js';
import { layoutScene, placeLabels, sceneLinks } from '#lib/widgets/topology/scene.js';
import { diffEvents, tickerItems } from '#lib/providers/events.js';
import { cameraHeight, createFrigate, eventLabel, mapCameras } from '#lib/providers/frigate.js';
import { canFrame, normalizeAddress, refusedOrigins } from '#lib/frame.js';
import {
	isNoteFile,
	noteFilesOf,
	noteTitle,
	parseInline,
	parseNote,
	toggleTask
} from '#lib/notes.js';
import { jsonClient, splitLogin } from '#lib/providers/json.js';
import {
	mapCalendar,
	mapCounters,
	mapPlex,
	mapReleases,
	mergeNowPlaying
} from '#lib/providers/media.js';
import {
	jellyfinHeaders,
	jellyfinTitle,
	mapJellyfinHistory,
	mapJellyfinSessions
} from '#lib/providers/jellyfin.js';
import { mapAdguard, mapNetwork } from '#lib/providers/network.js';
import { createPihole, mapPihole } from '#lib/providers/pihole.js';
import { forgetSessions } from '#lib/providers/sessions.js';
import { mapUnraidGuests, mapUnraidNode, mapUnraidStorage } from '#lib/providers/unraid.js';
import { createQbittorrent, mapDownloads, mapTorrents } from '#lib/providers/qbittorrent.js';
import { NoteConflict, readNote, writeNote } from '#lib/providers/notes.server.js';
import {
	containerProblem,
	createContainerTraffic,
	createPortainer,
	mapContainers,
	networkBytes,
	shortStatus,
	tunnelClients,
	watchedContainers
} from '#lib/providers/portainer.js';
import {
	createProxmox,
	mapGuests,
	mapNode,
	mapStorage,
	mapTraffic,
	reduceSeries,
	rrdTtl
} from '#lib/providers/proxmox.js';
import { linkTip, litNodes, overview } from '#lib/widgets/flow/overview.js';
import {
	packets,
	routeLinks,
	separateLabels,
	thickness,
	traceLinks
} from '#lib/widgets/flow/route.js';
import { canServe, elapsedLabel, isFrozen } from '#lib/freshness.js';
import { normalize } from '#lib/fx/search.js';
import {
	filterServices,
	boardRows,
	moveName,
	moveWithin,
	orderServices,
	sortServices
} from '#lib/widgets/services/filter.js';
import { groupByManager } from '#lib/providers/managers.js';
import { cellAt } from '#lib/fx/list-drag.js';
import { findPeaks, peakLabels } from '#lib/widgets/traffic/peaks.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { CONFIG, starterYaml } from '#lib/config/defaults.js';

const layout = { ...toDesks(CONFIG.layouts)[0].desktop, mobile: CONFIG.layouts.mobile.widgets };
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
	assert.equal(parsed.cardOpacity, 100);
	assert.equal(parsed.scanlines, DEFAULTS.scanlines);
	assert.equal(parsed.cameras, DEFAULTS.cameras);
});

test("l'apparence fait l'aller-retour avec l'adresse", () => {
	assert.equal(appearanceQuery(DEFAULTS), '');
	const custom = { ...DEFAULTS, theme: 'cyan', glow: false, glowLevel: 60, cardOpacity: 70 };
	assert.deepEqual(parseAppearance(new URLSearchParams(appearanceQuery(custom))), custom);
});

test('les cartes suivent le fond et le style', () => {
	assert.match(cardVars({ ...DEFAULTS, background: 'oled' }), /--card-bg:#000/);
	assert.match(cardVars(DEFAULTS), /--card-bg:rgba\(0,0,0,0\.85\)/);
	assert.match(cardVars({ ...DEFAULTS, cards: 'glass' }), /blur\(14px\)/);
	// Le trait : gris discret sans couleur posée (une carte touchée garde son accent), sinon celle du thème.
	assert.match(cardVars(DEFAULTS), /--edge-w:1px/);
	assert.doesNotMatch(cardVars(DEFAULTS), /--edge-c/);
	assert.match(
		cardVars({ ...DEFAULTS, cardEdge: 3, cardEdgeColor: 'second' }),
		/--edge-w:3px;--edge-c:var\(--sec\)/
	);
	assert.equal(parseAppearance(new URLSearchParams('cardEdge=9')).cardEdge, 4);
});

test('les thèmes exposent leurs variables', () => {
	assert.equal(Object.keys(THEMES).length, 5);
	assert.equal(accentFill(THEMES.jaune), '#fcee0a');
	assert.match(accentFill(THEMES.signature), /linear-gradient/);
	assert.match(themeVars('inconnu'), /--acc:#9a6cff/);
	// Le badge : un thème sans dégradé garde son accent partout, et sa seconde couleur pour le contour.
	assert.match(
		themeVars('jaune'),
		/--brand-a:#fcee0a;--brand-b:#fcee0a;--brand-c:#fcee0a;--brand-edge:#3ad6e0/
	);
	assert.match(
		themeVars('signature'),
		/--brand-a:#3ad6e0;--brand-b:#9a6cff;--brand-c:#ff55a8;--brand-edge:#ff55a8/
	);
});

test('le fond est déterministe', () => {});

test('le décodage révèle le texte et garde les espaces', () => {
	assert.equal(scramble('MY LAB', 1), 'MY LAB');
	assert.equal(scramble('MY LAB', 0, () => 0)[2], ' ');
	assert.equal(scramble('MY LAB', 0.5, () => 0).slice(0, 3), 'MY ');
});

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

test('une source hors ligne ne renvoie aucune donnée', () => {
	const widgets = fetchMockWidgets(['node', 'guests', 'inconnu'], new Set(['guests']));
	assert.equal(widgets.node.status, 'ok');
	assert.ok(widgets.node.data);
	assert.deepEqual(widgets.guests, { data: null, status: 'down', source: 'mock' });
	assert.equal(widgets.inconnu.status, 'down');
});

test('les données factices sont complètes et sans NaN', () => {
	const all = fetchMockWidgets(CONFIG.layouts.mobile.widgets.filter((type) => type !== 'tabs'));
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

test('ordre custom : la case visée se trouve dans le repère de la liste', () => {
	const cells = [
		{ left: 0, top: 0, width: 100, height: 40 },
		{ left: 108, top: 0, width: 100, height: 40 },
		{ left: 0, top: 48, width: 100, height: 40 }
	];
	assert.equal(cellAt({ x: 150, y: 20 }, cells), 1);
	assert.equal(cellAt({ x: 10, y: 60 }, cells), 2);
	// Dans l'espace entre deux cases ou hors de la grille : aucune.
	assert.equal(cellAt({ x: 104, y: 20 }, cells), -1);
	assert.equal(cellAt({ x: 150, y: 60 }, cells), -1);
});

test('ordre custom : écrit après la section services, puis réécrit sur place', () => {
	const text = `# en-tête
services:
  - group: infra # groupe
    items:
      - { name: "Proxmox: pve", href: "https://pve.example.com" }

# commentaire des schémas
topology:
  nodes: []
layouts:
  desktop:
    columns: [1fr]
    widgets: []
`;
	const first = applyEdits(text, { serviceOrder: ['Proxmox: pve', 'B'] });
	const { config, errors } = parseConfigText(first, {});
	assert.deepEqual(errors, []);
	assert.deepEqual(config.serviceOrder, ['Proxmox: pve', 'B']);
	assert.match(first, /# groupe/);
	assert.match(first, /# commentaire des schémas/);
	assert.ok(first.indexOf('services:') < first.indexOf('serviceOrder:'));
	assert.ok(first.indexOf('serviceOrder:') < first.indexOf('topology:'));

	const second = applyEdits(first, { serviceOrder: ['B'] });
	assert.equal(second.match(/serviceOrder:/g)?.length, 1);
	assert.deepEqual(parseConfigText(second, {}).config.serviceOrder, ['B']);
	// Sans section services, la liste se pose à la fin du fichier ; sans modification, rien ne change.
	assert.deepEqual(
		parseConfigText(
			applyEdits('layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n', {
				serviceOrder: ['A']
			}),
			{}
		).config.serviceOrder,
		['A']
	);
	assert.doesNotMatch(applyEdits(text, {}), /serviceOrder/);
	// L'écriture ne prend que des noms.
	assert.equal(v.safeParse(EditsSchema, { revision: 1, serviceOrder: [''] }).success, false);
	assert.equal(v.safeParse(EditsSchema, { revision: 1, serviceOrder: ['A'] }).success, true);
});

test('docker : les clients se rattachent à leur tunnel, un conteneur arrêté ne se relève pas', () => {
	const docker = mapContainers([
		{ Id: 'g1', Names: ['/gluetun'], Image: 'qmcgaw/gluetun', State: 'running', environment: 3 },
		{
			Id: 'g2',
			Names: ['/vpn2'],
			Image: 'ghcr.io/qdm12/gluetun:v3',
			State: 'exited',
			Status: 'Exited (0)'
		},
		{
			Id: 'a',
			Names: ['/qbittorrent'],
			State: 'running',
			HostConfig: { NetworkMode: 'container:g1' }
		},
		{
			Id: 'b',
			Names: ['/prowlarr'],
			State: 'running',
			HostConfig: { NetworkMode: 'container:g1' }
		},
		{
			Id: 'c',
			Names: ['/flaresolverr'],
			State: 'running',
			HostConfig: { NetworkMode: 'container:g1' }
		},
		{ Id: 'd', Names: ['/web'], State: 'running', HostConfig: { NetworkMode: 'bridge' } },
		{ Id: 'e', Names: ['/autre'], State: 'running', environment: 4 }
	]);
	assert.deepEqual(docker.vpn?.tunnels, [
		{ name: 'gluetun', clients: ['qbittorrent', 'prowlarr', 'flaresolverr'] },
		{ name: 'vpn2', clients: [] }
	]);
	assert.deepEqual(tunnelClients(docker), {
		'docker.gluetun.clients': 'qbittorrent, prowlarr +1',
		'docker.vpn2.clients': ''
	});
	// Les tunnels en marche et ce que la config cite, rien d'autre.
	assert.deepEqual(
		watchedContainers(docker, [
			'docker.autre.down',
			'caddy.total',
			undefined,
			'docker.absent.up'
		]).map((ref) => ref.name),
		['gluetun', 'autre']
	);
	assert.deepEqual(watchedContainers(docker)[0], { name: 'gluetun', id: 'g1', environment: 3 });
	assert.equal(mapContainers([{ Names: ['/web'], State: 'running' }]).vpn, null);
	assert.deepEqual(watchedContainers(null), []);
	assert.deepEqual(tunnelClients(null), {});
});

test('docker : les compteurs additionnent les réseaux, un conteneur sans réseau ne donne rien', async () => {
	assert.deepEqual(
		networkBytes({
			networks: { eth0: { rx_bytes: 10, tx_bytes: 1 }, eth1: { rx_bytes: 5, tx_bytes: 2 } }
		}),
		{ down: 15, up: 3 }
	);
	assert.equal(networkBytes({ read: '...' }), null);
	assert.equal(networkBytes({ networks: {} }), null);
	assert.equal(networkBytes(null), null);

	/** @type {string[]} */
	const asked = [];
	const traffic = createContainerTraffic(
		{ url: 'https://p', key: 'k' },
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				asked.push(url);
				if (url.includes('/casse/')) throw new Error('HTTP 500');
				return { networks: { eth0: { rx_bytes: 7, tx_bytes: 8 } } };
			}
		)
	);
	assert.deepEqual(
		await traffic([
			{ name: 'a', id: 'bon', environment: 3 },
			{ name: 'b', id: 'casse', environment: 3 }
		]),
		{ a: { down: 7, up: 8 }, b: null }
	);
	assert.equal(
		asked[0],
		'https://p/api/endpoints/3/docker/containers/bon/stats?stream=false&one-shot=true'
	);
});

test('docker : le graphe chiffre le tunnel et y affiche ses clients', () => {
	const { links, nodes } = buildGraph(
		{
			nodes: [
				{ id: 'internet', kind: 'internet', name: 'INTERNET' },
				{ id: 'g', kind: 'vpn', name: 'G', metric: 'docker.g.clients' }
			],
			links: [
				{ from: 'internet', to: 'g', kind: 'vpn', metric: 'docker.g.down', views: ['entrant'] },
				{ from: 'g', to: 'internet', kind: 'vpn', metric: 'docker.muet.up' }
			]
		},
		{
			metrics: { 'docker.g.clients': 'qbittorrent' },
			measures: { 'docker.g.down': 2048, 'docker.muet.up': null }
		}
	);
	assert.equal(links[0].rate, 2048);
	assert.ok(links[0].text);
	// Sans relevé, le trait reste sans chiffre.
	assert.equal(links[1].rate, null);
	assert.equal(links[1].text, '');
	assert.match(nodes.find((n) => n.id === 'g')?.sub ?? '', /qbittorrent/);
});

test('flux, vue complète : Internet aux deux bouts, un seul trait par paire de liens', () => {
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
	assert.equal(toNet?.to, 'net|sortie');
	assert.equal(toNet?.forward, 2048);
	assert.equal(toNet?.back, 1024);
	assert.equal(toNet?.rate, 2048);
	// Son débit est sur le bloc du tunnel : le trait n'a pas à le répéter.
	assert.equal(toNet?.text, '');
	assert.equal(view.links.find((l) => l.from === 'box')?.to, 'vpn');

	// Plus de boucle : Internet part à gauche et finit à droite.
	const columns = layoutColumns(view.nodes, view.links);
	assert.ok(columns[0].includes('net'));
	assert.ok(columns.at(-1)?.includes('net|sortie'));
	assert.deepEqual(
		['net', 'net|sortie'].map((id) => view.nodes.find((n) => n.id === id)?.sub),
		['entrée', 'sortie']
	);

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
		['net|sortie', 'vpn']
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

test("graphe : l'état d'un nœud peut venir d'un conteneur, sans panne affirmée sans preuve", () => {
	const containers = {
		failing: [{ name: 'casse' }],
		refs: [{ name: 'caddy' }]
	};
	/** @param {string} reference @param {any} [docker] */
	const of = (reference, docker = containers) => stateOf(reference, { containers: docker });
	assert.equal(of('container:caddy'), 'up');
	assert.equal(of('container:casse'), 'down');
	// Arrêté proprement ou supprimé, ou Portainer muet : on ne sait pas.
	assert.equal(of('container:parti'), 'unknown');
	assert.equal(of('container:caddy', null), 'unknown');
	assert.equal(
		parseConfigText(
			`topology:
  nodes:
    - { id: a, kind: proxy, name: A, status: "container:caddy" }
layouts:
  desktop:
    columns: [1fr]
    widgets: []
`,
			{}
		).errors.length,
		0
	);
});

test('gestionnaires : chaque service trouve sa place, le reste reste visible', () => {
	/** @param {string} name @param {string} [state] */
	const service = (name, state = 'up') => ({ name, state, meta: '1 ms' });
	const { managers, services } = groupByManager({
		services: [
			service('Sonarr'),
			service('Calibre'),
			service('Mon app'),
			service('Plex'),
			service('Domotique'),
			service('Hyperviseur'),
			service('NAS'),
			service('Prowlarr'),
			service('Web')
		],
		items: [
			{ name: 'Sonarr', href: 'https://sonarr.example.com' },
			{ name: 'Calibre', ping: 'http://10.0.0.21:8083', href: 'https://x.example.com' },
			{ name: 'Mon app', href: 'https://y.example.com', container: 'autre-nom' },
			{ name: 'Plex', ping: 'http://10.0.0.66:32400', href: 'https://p.example.com' },
			{ name: 'Domotique', href: 'https://d.example.com', guest: 100 },
			{ name: 'Hyperviseur', href: 'https://10.0.0.7:8006' },
			{ name: 'NAS', href: 'http://10.0.0.2/' },
			{ name: 'Prowlarr', ping: 'http://10.0.0.21:9696', href: 'https://z.example.com' },
			{ name: 'Web', ping: 'http://10.0.0.21:9999', href: 'https://w.example.com' }
		],
		containers: [
			{ name: 'sonarr', state: 'running' },
			{ name: 'calibre-web', state: 'running', ports: [8083] },
			{ name: 'autre-nom', state: 'failing', reason: 'arrêté, code 1' },
			{ name: 'gluetun', state: 'running', ports: [9696], gateway: true },
			{ name: 'caddy', state: 'failing', reason: 'unhealthy' },
			{ name: 'tache', state: 'stopped', status: 'Exited (0)' }
		],
		dockerIp: '10.0.0.21',
		guests: [
			{ id: '100', name: 'haos', kind: 'VM', status: 'running' },
			{ id: '101', name: 'plex-lxc', kind: 'LXC', status: 'running' },
			{ id: '102', name: 'docker', kind: 'LXC', status: 'running' },
			{ id: '105', name: 'proxy', kind: 'LXC', status: 'stopped' }
		],
		addresses: { 100: '10.0.0.60', 101: '10.0.0.66', 102: '10.0.0.21' },
		hostIp: '10.0.0.7'
	});
	const of = (/** @type {string} */ id) => managers.find((m) => m.id === id);

	// Par nom, par nom forcé, par port publié, ou à défaut par l'adresse de l'hôte Docker.
	assert.deepEqual(of('portainer')?.services, ['Sonarr', 'Calibre', 'Mon app', 'Prowlarr', 'Web']);
	// Par nom forcé, par adresse d'invité, ou parce que c'est l'hyperviseur lui-même.
	assert.deepEqual(of('proxmox')?.services, ['Plex', 'Domotique', 'Hyperviseur']);
	assert.deepEqual(of('other')?.services, ['NAS']);

	// Ce qui n'a pas de service reste affiché ; le port d'un tunnel ne lui retire pas sa pastille.
	assert.deepEqual(
		of('portainer')?.dots.map((d) => [d.name, d.state, d.meta]),
		[
			['gluetun', 'up', ''],
			['caddy', 'off', 'unhealthy'],
			['tache', 'stopped', 'Exited (0)']
		]
	);
	// L'hôte Docker reste une pastille ; un invité arrêté est en panne, faute de savoir si c'est voulu.
	assert.deepEqual(
		of('proxmox')?.dots.map((d) => [d.name, d.state, d.meta]),
		[
			['docker', 'up', 'LXC 102'],
			['proxy', 'off', 'LXC 105 · arrêté']
		]
	);
	// La panne du conteneur prime sur le ping, et se compte.
	const app = services.find((s) => s.name === 'Mon app');
	assert.equal(app?.state, 'off');
	assert.equal(app?.meta, 'arrêté, code 1');
	assert.equal(of('portainer')?.up, 5);
	assert.equal(of('portainer')?.total, 8);
	assert.equal(of('proxmox')?.up, 4);
	assert.equal(of('proxmox')?.total, 5);
});

test("gestionnaires : un invité déclaré éteint n'est plus une panne", () => {
	const guests = [{ id: '105', name: 'proxy', kind: 'LXC', status: 'stopped' }];
	const dots = (/** @type {string[]} */ quietGuests) =>
		groupByManager({ services: [], guests, quietGuests }).managers[0].dots;
	assert.equal(dots([])[0].state, 'off');
	assert.deepEqual(dots(['105'])[0], { name: 'proxy', state: 'stopped', meta: 'LXC 105 · éteint' });
});

test('gestionnaires : sans gestionnaire, la liste reste à plat', () => {
	const services = [{ name: 'A', state: 'up' }];
	assert.deepEqual(groupByManager({ services }), { services, managers: [] });
	const noDocker = groupByManager({ services, guests: [], items: [] });
	assert.deepEqual(
		noDocker.managers.map((m) => m.id),
		['proxmox', 'other']
	);
});

test('docker : la durée de marche tient sur une pastille', () => {
	assert.equal(shortStatus('Up 15 hours'), '15 h');
	assert.equal(shortStatus('Up 3 days (healthy)'), '3 j');
	assert.equal(shortStatus('Up About an hour'), '1 h');
	assert.equal(shortStatus('Up About a minute'), '1 min');
	assert.equal(shortStatus('Up 2 weeks'), '2 sem');
	assert.equal(shortStatus('Up 4 months'), '4 mois');
	assert.equal(shortStatus('Up Less than a second'), '< 1 min');
	assert.equal(shortStatus('Exited (0) 3 hours ago'), 'arrêté');
	// Un format inconnu reste lisible plutôt que de disparaître.
	assert.equal(shortStatus('Up longtemps'), 'longtemps');
	assert.equal(shortStatus('Created'), 'Created');
	assert.equal(shortStatus(''), '');
});

test('docker : la liste affichée ne garde ni identifiant ni conteneur ignoré', () => {
	const { list } = mapContainers(
		[
			{
				Id: 'secret',
				Names: ['/web'],
				Image: 'nginx',
				State: 'running',
				Status: 'Up 2 days',
				Ports: [{ PublicPort: 80 }, { PrivatePort: 81 }]
			},
			{ Id: 'b', Names: ['/job'], State: 'exited', Status: 'Exited (1) now' },
			{ Id: 'c', Names: ['/voulu'], State: 'exited', Status: 'Exited (2) now' },
			{ Id: 'd', Names: ['/fini'], State: 'exited', Status: 'Exited (0) now' }
		],
		['voulu']
	);
	assert.deepEqual(list, [
		{ name: 'web', state: 'running', status: '2 j', ports: [80], gateway: false },
		{
			name: 'job',
			state: 'failing',
			reason: 'arrêté, code 1',
			status: 'arrêté',
			ports: [],
			gateway: false
		},
		{ name: 'fini', state: 'stopped', status: 'arrêté', ports: [], gateway: false }
	]);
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
	assert.equal(boardRows([0, 4], 1000, 100), 1);
});

test('charge : le tracé suivi par la comète est en pixels et borne ses valeurs', () => {
	assert.equal(curvePath([0, 100, 50], 200, 100), 'M0.0 100.0L100.0 0.0L200.0 50.0');
	assert.equal(curvePath([150, -5], 10, 10), 'M0.0 0.0L10.0 10.0');
	// Une valeur absente n'est pas dessinée à zéro ; sans place ni deux points, pas de tracé.
	assert.equal(curvePath([null, 50], 10, 10), '');
	assert.equal(curvePath([50], 10, 10), '');
	assert.equal(curvePath([1, 2], 0, 10), '');
});

test('rafraîchissement : le réglage change le rythme, sans descendre sous la seconde', () => {
	assert.equal(scaleRefresh(10), 10);
	assert.equal(scaleRefresh(10, 'normal'), 10);
	assert.equal(scaleRefresh(10, 'fast'), 5);
	assert.equal(scaleRefresh(10, 'eco'), 30);
	assert.equal(scaleRefresh(1, 'fast'), 1);
	assert.equal(scaleRefresh(10, 'inconnu'), 10);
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

test('topologie : un nœud non surveillé ne déclenche plus rien', () => {
	const graph = {
		nodes: [
			{ id: 'a', kind: 'proxy', name: 'A', status: 'service:Mort' },
			{ id: 'b', kind: 'proxy', name: 'B' }
		],
		links: [{ from: 'b', to: 'a', kind: 'https' }]
	};
	const state = { services: [{ name: 'Mort', state: 'off' }] };
	const watched = buildGraph(graph, state);
	assert.equal(watched.nodes.find((n) => n.id === 'a')?.state, 'down');
	assert.equal(watched.links[0].down, true);

	const quiet = buildGraph(graph, { ...state, unwatched: ['a'] });
	const node = quiet.nodes.find((n) => n.id === 'a');
	assert.equal(node?.state, 'unknown');
	assert.equal(node?.unwatched, true);
	assert.equal(quiet.links[0].down, false);
	assert.equal(quiet.nodes.find((n) => n.id === 'b')?.unwatched, false);
});

test('topologie : un invité arrêté est en panne, sauf déclaré éteint', () => {
	const graph = {
		nodes: [
			{ id: 'a', kind: 'guest', name: 'A', guest: '105' },
			{ id: 'b', kind: 'proxy', name: 'B' }
		],
		links: [{ from: 'b', to: 'a', kind: 'https' }]
	};
	/** @param {string} status @param {string[]} [switchedOff] */
	const of = (status, switchedOff) =>
		buildGraph(graph, { guests: [{ id: '105', name: 'a', status }], switchedOff });

	assert.equal(of('stopped').nodes.find((n) => n.id === 'a')?.state, 'down');
	assert.equal(of('stopped').links[0].down, true);

	const off = of('stopped', ['a']);
	assert.equal(off.nodes.find((n) => n.id === 'a')?.state, 'off');
	assert.equal(off.nodes.find((n) => n.id === 'a')?.switchedOff, true);
	assert.equal(off.links[0].down, false);

	// Relancé, il redevient simplement en ligne.
	assert.equal(of('running', ['a']).nodes.find((n) => n.id === 'a')?.state, 'up');
	// Non surveillé et déclaré éteint : non surveillé l'emporte.
	const both = buildGraph(graph, {
		guests: [{ id: '105', name: 'a', status: 'stopped' }],
		switchedOff: ['a'],
		unwatched: ['a']
	});
	assert.equal(both.nodes.find((n) => n.id === 'a')?.state, 'unknown');
});

test("topologie : la liste se lit et s'écrit sans toucher au reste", () => {
	const text = `# en-tête
topology:
  nodes:
    - { id: a, kind: proxy, name: A } # gardé
layouts:
  desktop:
    columns: [1fr]
    widgets: []
`;
	const once = applyEdits(text, { unwatched: ['a', '105'], switchedOff: ['b'] });
	const { config, errors } = parseConfigText(once, {});
	assert.deepEqual(errors, []);
	assert.deepEqual(config.topology.unwatched, ['a', '105']);
	assert.deepEqual(config.topology.switchedOff, ['b']);
	assert.equal(v.safeParse(EditsSchema, { revision: 1, switchedOff: ['b'] }).success, true);
	assert.match(once, /# gardé/);
	// Vide : la clé disparaît.
	assert.doesNotMatch(applyEdits(once, { unwatched: [] }), /unwatched/);
	// Sans section topologie, elle se crée, et le fichier reste valide.
	const bare = applyEdits('layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n', {
		unwatched: ['105']
	});
	assert.deepEqual(parseConfigText(bare, {}).errors, []);
	assert.deepEqual(parseConfigText(bare, {}).config.topology.unwatched, ['105']);
	assert.equal(v.safeParse(EditsSchema, { revision: 1, unwatched: ['105'] }).success, true);
	assert.equal(v.safeParse(EditsSchema, { revision: 1, unwatched: [''] }).success, false);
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

test('les formats restent lisibles et sans NaN', () => {
	assert.equal(formatBytes(1024 ** 3 * 16), '16 Go');
	assert.equal(formatBytes(1024 ** 3 * 19.4, { short: true }), '19.4 G');
	assert.equal(formatBytes(undefined), '—');
	assert.equal(formatRate(3 * 1024 * 1024), '3.0 Mo/s');
	assert.equal(formatRate(NaN), '—');
	assert.equal(formatUptime(86400 * 12 + 3600 * 6), '12j 06h');
	assert.equal(formatUptime(3600 + 60 * 5), '1h 05m');
	assert.equal(formatUptime(null), '—');
});

test('interpolation : secret remplacé, variable absente signalée sans valeur', () => {
	const errors = /** @type {any[]} */ ([]);
	const out = interpolate(
		{ a: { token: '${T}' }, list: ['x${T}', 3], miss: '${NON}' },
		{ T: 'v=!1' },
		errors
	);
	assert.deepEqual(out.a, { token: 'v=!1' });
	assert.deepEqual(out.list, ['xv=!1', 3]);
	assert.equal(errors.length, 1);
	assert.deepEqual(errors[0].path, ['miss']);
	assert.match(errors[0].message, /NON/);
});

const MINIMAL = `layouts:
  desktop:
    columns: [24rem, 1fr]
    widgets:
      - { type: node, col: 1 }
`;

test('une config valide passe, avec ses valeurs par défaut', () => {
	const { config, errors } = parseConfigText(MINIMAL, {});
	assert.deepEqual(errors, []);
	assert.equal(config.title, 'Preemdesk');
	assert.deepEqual(config.services, []);
});

test('une erreur de config nomme sa clé et sa ligne, jamais sa valeur', () => {
	const text =
		`appearance:
  theme: vert
providers:
  proxmox:
    url: https://pve.local:8006
    node: pve
    token: "\${PVE_TOKEN}"
` + MINIMAL.replace('type: node', 'type: inconnu');
	const { config, errors } = parseConfigText(text, {});
	assert.equal(config, null);
	const keys = errors.map((e) => e.key);
	assert.ok(keys.includes('appearance.theme'));
	assert.ok(keys.includes('providers.proxmox.token'));
	assert.ok(keys.includes('layouts.desktop.widgets.0.type'));
	assert.equal(errors.find((e) => e.key === 'appearance.theme')?.line, 2);

	const secret = parseConfigText(
		`providers:\n  proxmox: { url: pas-une-url, node: pve, token: "\${T}" }\n` + MINIMAL,
		{ T: 'SECRET' }
	);
	assert.ok(!JSON.stringify(secret.errors).includes('SECRET'));
	assert.equal(parseConfigText('a: [', {}).errors[0].key, 'yaml');
});

test('le ping classe les réponses sans se tromper sur une page de connexion', () => {
	assert.deepEqual(pingState(401, 12), { state: 'up', meta: '12 ms' });
	assert.deepEqual(pingState(302, 8), { state: 'up', meta: '8 ms' });
	assert.equal(pingState(503, 8).state, 'warn');
	assert.equal(pingState(null).state, 'off');
});

const GO = 1024 ** 3;
const STATUS = {
	cpu: 0.14,
	wait: 0.033,
	uptime: 86400,
	loadavg: ['0.07', '0.1', '0.1'],
	memory: { used: 15 * GO, total: 31 * GO },
	swap: { used: 0, total: 8 * GO },
	rootfs: { used: 10 * GO, total: 100 * GO },
	cpuinfo: { cores: 6, cpus: 12 },
	pveversion: 'pve-manager/9.1.1/abc'
};

test('Proxmox : le nœud se mappe sans NaN, même sur une réponse incomplète', () => {
	const rrd = [{ netin: 1024, netout: 2048, memused: 1, memtotal: 2, iowait: 0.1 }];
	const node = mapNode(STATUS, rrd, 'pve-01');
	assert.equal(node.name, 'PVE-01');
	assert.equal(node.cpu, 14);
	assert.equal(node.ram, 48);
	assert.match(node.spec, /6c\/12t · 31 Go · Proxmox VE 9\.1/);
	assert.match(node.net, /1\.0 Ko\/s/);
	assert.ok(!JSON.stringify(mapNode({}, [], 'x')).includes('NaN'));
});

test('Proxmox : invités triés, modèles exclus, volumes inactifs retirés', () => {
	const { guests } = mapGuests(
		[
			{
				vmid: 102,
				type: 'lxc',
				name: 'b',
				status: 'running',
				cpu: 0.5,
				mem: GO,
				maxmem: 2 * GO,
				maxcpu: 2
			},
			{ vmid: 100, type: 'qemu', name: 'a', status: 'stopped' },
			{ vmid: 900, type: 'qemu', name: 'modele', template: 1 }
		],
		'https://pve'
	);
	assert.deepEqual(
		guests.map((g) => g.id),
		['100', '102']
	);
	assert.equal(guests[0].kind, 'VM');
	assert.equal(guests[1].memPct, 50);
	assert.ok(!JSON.stringify(guests).includes('NaN'));

	const storages = [
		{ storage: 'b', active: 1, total: 100, used: 90 },
		{ storage: 'a', active: 1, total: 100, used: 10 },
		{ storage: 'off', active: 0, total: 100, used: 10 }
	];
	assert.deepEqual(
		mapStorage(storages).volumes.map((s) => s.name),
		['a', 'b']
	);
	assert.deepEqual(
		mapStorage(storages, ['b']).volumes.map((s) => s.name),
		['b']
	);
	assert.equal(mapStorage(storages).volumes[1].color, 'var(--color-warn)');
	const traffic = mapTraffic(
		[{ cpu: 0.5, memused: 1, memtotal: 4, pressureiosome: 0.2, time: 1000 }],
		STATUS
	);
	assert.equal(traffic.times[0], 1000);
	assert.equal(mapGuests([{ vmid: 1, maxmem: 8 * GO }], 'x').guests[0].mem, '8 Go');
	assert.equal(traffic.cpu[0], 50);
	assert.equal(traffic.io[0], 0.2);
	assert.deepEqual(reduceSeries([1, 9, 2, null, null, 3], 3), [9, 2, 3]);
});

test("Proxmox : le token reste dans l'en-tête, jamais dans les données ni les erreurs", async () => {
	/** @type {Record<string, string>[]} */
	const seen = [];
	const client = createProxmox(
		{ url: 'https://pve', node: 'n', token: 'id!t=SECRET' },
		async (_, { headers = {} } = {}) => {
			seen.push(headers);
			return { status: 200, body: JSON.stringify({ data: STATUS }), ms: 1, headers: {} };
		}
	);
	assert.equal(seen.length, 0);
	await assert.rejects(
		createProxmox({ url: 'https://pve', node: 'n', token: 'id!t=SECRET' }, async () => ({
			status: 401,
			body: '',
			ms: 1,
			headers: {}
		})).storage(),
		(/** @type {any} */ error) =>
			/HTTP 401/.test(error.message) && !error.message.includes('SECRET')
	);
	const node = await client.traffic().catch(() => null);
	assert.ok(seen.every((h) => h.Authorization === 'PVEAPIToken=id!t=SECRET'));
	assert.ok(!JSON.stringify(node).includes('SECRET'));
});

const METRICS = `# HELP node_hwmon_temp_celsius Hardware monitor for temperature
node_hwmon_chip_names{chip="nvme_nvme0",chip_name="nvme"} 1
node_hwmon_chip_names{chip="platform_coretemp_0",chip_name="coretemp"} 1
node_hwmon_sensor_label{chip="platform_coretemp_0",label="Core 0",sensor="temp2"} 1
node_hwmon_sensor_label{chip="platform_coretemp_0",label="Package id 0",sensor="temp1"} 1
node_hwmon_temp_celsius{chip="nvme_nvme0",sensor="temp1"} 49.85
node_hwmon_temp_celsius{chip="platform_coretemp_0",sensor="temp1"} 56
node_hwmon_temp_celsius{chip="platform_coretemp_0",sensor="temp2"} 70
`;

test('les sondes donnent la température du processeur et du disque', () => {
	assert.deepEqual(parseTemperatures(METRICS), { cpu: 56, disk: 49.85, diskLabel: 'nvme temp' });
	assert.deepEqual(parseTemperatures(''), { cpu: null, disk: null, diskLabel: 'disque temp' });
});

test('le nœud affiche les températures si elles existent, sinon ses mesures de repli', () => {
	const hot = mapNode(STATUS, [], 'n', {
		cores: null,
		cache: null,
		cpu: 90,
		disk: 50,
		diskLabel: 'nvme temp',
		cpuHistory: [90],
		diskHistory: [50]
	});
	assert.deepEqual(
		hot.metrics.map((m) => m.label),
		['cpu temp', 'nvme temp', 'swap']
	);
	assert.equal(hot.metrics[0].value, '90 °C');
	assert.equal(hot.metrics[0].warn, true);
	const none = mapNode(STATUS, [], 'n');
	assert.deepEqual(
		none.metrics.map((m) => m.label),
		['swap', 'attente i/o', 'disque système']
	);
});

test("identifiants : seul le premier point d'exclamation sépare", () => {
	assert.deepEqual(splitLogin('moi!mot!de!passe'), { user: 'moi', password: 'mot!de!passe' });
	assert.deepEqual(splitLogin('moi'), { user: 'moi', password: '' });
});

test('une erreur de service ne cite jamais son adresse ni sa clé', async () => {
	const json = jsonClient(async () => ({ status: 401, body: '', ms: 1, headers: {} }));
	await assert.rejects(
		json('http://svc/api?apikey=SECRET', { label: 'Tautulli' }),
		(/** @type {any} */ error) => error.message === 'Tautulli a répondu HTTP 401'
	);
	const down = jsonClient(async () => {
		throw Object.assign(new Error('http://svc/api?apikey=SECRET'), { code: 'ECONNREFUSED' });
	});
	await assert.rejects(
		down('http://svc/api?apikey=SECRET', { label: 'Tautulli' }),
		(/** @type {any} */ error) => !error.message.includes('SECRET')
	);
});

test('compteurs : une source en panne affiche un tiret, une source absente disparaît', () => {
	const { items } = mapCounters({
		movies: [{ hasFile: true }, { hasFile: false }],
		moviesWanted: 15,
		series: undefined,
		requests: { total: 300, pending: 0 }
	});
	assert.deepEqual(
		items.map((i) => i.label),
		['films', 'séries', 'requêtes']
	);
	assert.equal(items[0].value, '1');
	assert.equal(items[1].value, '—');
	assert.match(items[2].sub, /0 en attente/);
	assert.ok(!JSON.stringify(items).includes('NaN'));
});

test('Plex : plusieurs flux sont tous gardés, sans valeur cassée', () => {
	const plex = mapPlex({
		stream_count_transcode: 1,
		sessions: [
			{
				session_key: 1,
				full_title: 'A',
				friendly_name: 'moi',
				progress_percent: '42',
				transcode_decision: 'transcode'
			},
			{ session_key: 2, full_title: 'B', progress_percent: 'x' }
		]
	});
	assert.equal(plex.streams.length, 2);
	assert.equal(plex.streams[0].progress, 42);
	assert.equal(plex.streams[1].progress, 0);
	assert.equal(plex.streams[1].decision, 'direct');
	assert.equal(mapPlex(undefined).streams.length, 0);
	assert.deepEqual(mapPlex(undefined).recent, []);
	const history = mapPlex(
		undefined,
		[{ title: 'À voir', when: '10 nov', source: 'radarr' }],
		[
			{ full_title: 'Film', friendly_name: 'moi', stopped: 1700000000 },
			{ title: 'Autre', user: 'toi', date: 1600000000 },
			{}
		]
	);
	assert.deepEqual(history.recent, [
		{ title: 'Film', user: 'moi', at: 1700000000, source: 'plex' },
		{ title: 'Autre', user: 'toi', at: 1600000000, source: 'plex' },
		{ title: '—', user: '—', at: null, source: 'plex' }
	]);
	assert.equal(history.upcoming[0].when, '10 nov');
});

test('calendrier : trié, sans le passé ni les dates invalides', () => {
	const now = new Date('2026-11-03T12:00:00');
	const { items } = mapCalendar(
		[
			{
				airDateUtc: '2026-11-10T20:00:00Z',
				series: { title: 'Série' },
				seasonNumber: 2,
				episodeNumber: 6
			},
			{
				airDateUtc: '2026-10-01T20:00:00Z',
				series: { title: 'Passé' },
				seasonNumber: 1,
				episodeNumber: 1
			}
		],
		[{ title: 'Film', digitalRelease: '2026-11-05T00:00:00Z' }, { title: 'Sans date' }],
		now
	);
	assert.deepEqual(
		items.map((i) => i.title),
		['Film', 'Série S02E06']
	);
	assert.equal(items[1].source, 'sonarr');
});

test('qBittorrent : seul un téléchargement bloqué depuis assez longtemps compte', () => {
	const now = 100 * 86400;
	const summary = mapTorrents(
		[
			{ name: 'vieux', state: 'stalledDL', last_activity: 10 * 86400 },
			{ name: 'récent', state: 'stalledDL', last_activity: 99 * 86400 },
			{ name: 'jamais', state: 'stalledDL', last_activity: 0, added_on: 1 },
			{ name: 'envoi', state: 'stalledUP', last_activity: 1 },
			{ name: 'actif', state: 'downloading' }
		],
		30,
		now
	);
	assert.deepEqual(summary.stuck, ['vieux', 'jamais']);
	assert.equal(summary.downloading, 1);
	assert.equal(summary.total, 5);
});

test('qBittorrent : le bilan lit les inachevés, la liste entière seulement pour le total', async () => {
	/** @type {string[]} */
	const paths = [];
	const library = [
		{ name: 'bloqué', state: 'stalledDL', last_activity: 1 },
		{ name: 'fini 1', state: 'stalledUP' },
		{ name: 'fini 2', state: 'uploading' }
	];
	const client = createQbittorrent(
		{ url: 'http://qbit.test', login: 'a!b' },
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				const path = url.replace('http://qbit.test', '');
				paths.push(path);
				if (path === '/api/v2/auth/login') {
					return { status: 200, body: 'Ok.', headers: { 'set-cookie': ['SID=x; path=/'] } };
				}
				const list = path.endsWith('filter=downloading') ? library.slice(0, 1) : library;
				return { status: 200, body: JSON.stringify(list), headers: {} };
			}
		)
	);
	const first = await client.summary(30);
	assert.deepEqual([first.total, first.stuck], [3, ['bloqué']]);
	await client.summary(30);
	const reads = paths.filter((path) => path.startsWith('/api/v2/torrents/info'));
	assert.deepEqual(reads, [
		'/api/v2/torrents/info?filter=downloading',
		'/api/v2/torrents/info',
		'/api/v2/torrents/info?filter=downloading'
	]);
});

test('réseau : routes du tunnel sans la règle finale, panne visible', () => {
	const ok = mapNetwork({
		tunnel: { status: 'healthy', connections: [1, 2, 3, 4] },
		tunnelConfig: { config: { ingress: Array(9) } },
		dns: { num_dns_queries: 200, num_blocked_filtering: 50, avg_processing_time: 0.029 },
		dnsStatus: { running: true, protection_enabled: true, version: 'v1' },
		hasTunnel: true,
		hasDns: true
	});
	assert.equal(ok.state, 'secure');
	assert.match(ok.checks[0].meta, /healthy · 8 routes/);
	assert.deepEqual(
		ok.stats.map((s) => s.value),
		['200', '25.0%', '29 ms']
	);
	const down = mapNetwork({ hasTunnel: true, hasDns: true });
	assert.equal(down.state, 'dégradé');
	assert.ok(!JSON.stringify(down).includes('NaN'));
});

test('caméras : dernier événement par caméra, filtre et événement récent', () => {
	const events = [{ camera: 'A', label: 'person', start_time: 1000, data: { score: 0.86 } }];
	const cams = mapCameras(['A', 'B'], events, { now: 1010 });
	assert.equal(cams.event, true);
	assert.match(cams.cams[0].caption, /person · 86 %/);
	assert.equal(cams.cams[1].caption, 'aucun événement récent');
	// L'heure part brute, en millisecondes : le navigateur l'écrit dans son fuseau, pas le conteneur.
	assert.equal(cams.cams[0].caption, 'person · 86 %');
	assert.equal(cams.cams[0].seen, 1_000_000);
	assert.equal(cams.cams[1].seen, undefined);
	assert.equal(mapCameras(['A', 'B'], events, { now: 2000 }).event, false);
	assert.deepEqual(
		mapCameras(['A', 'B'], [], { only: ['B'], now: 1 }).cams.map((c) => c.id),
		['B']
	);
	assert.equal(eventLabel({ label: 'car' }), 'car');
});

test('alertes : chaque règle se déclenche, et rien sans source', () => {
	assert.deepEqual(buildAlerts({}), []);
	const torrents = { stuck: ['A', 'B', 'C'], stalledDays: 30 };
	const alerts = buildAlerts(
		{
			services: [
				{ name: 'Plex', state: 'off', meta: 'hors ligne', href: 'p' },
				{ name: 'qBittorrent', state: 'up', meta: '1 ms', href: 'q' }
			],
			volumes: [
				{ name: 'nas', pct: 95, value: '19 / 20 To' },
				{ name: 'ok', pct: 10, value: '' }
			],
			metrics: [{ label: 'cpu temp', warn: true, value: '90 °C' }],
			checks: [{ name: 'AdGuard', ok: false, meta: 'injoignable' }],
			torrents
		},
		{ diskPercent: 90 }
	);
	assert.deepEqual(
		alerts.map((a) => a.title),
		[
			'Plex ne répond plus',
			'3 téléchargements bloqués depuis plus de 30 j',
			'Stockage nas à 95 %',
			'Nœud : cpu temp élevée',
			'AdGuard en défaut'
		]
	);
	assert.equal(alerts[1].href, 'q');
	assert.match(alerts[1].meta, /A, B…/);
});

test('une alerte liée à un service le marque, sans masquer une panne', () => {
	const stuck = stuckTorrentsAlert({ stuck: ['A'], stalledDays: 30 });
	assert.ok(stuck);
	const services = applyAlertsToServices(
		[
			{ name: 'qBittorrent', state: 'up', meta: '1 ms' },
			{ name: 'Plex', state: 'up', meta: '2 ms' }
		],
		[stuck]
	);
	assert.equal(services[0].state, 'warn');
	assert.equal(services[0].meta, '1 bloqué');
	assert.equal(services[1].state, 'up');
	const off = applyAlertsToServices([{ name: 'qBittorrent', state: 'off', meta: 'x' }], [stuck]);
	assert.equal(off[0].state, 'off');
	assert.equal(stuckTorrentsAlert({ stuck: [], stalledDays: 30 }), null);
});

test('une panne, une alerte : la tuile tombée réunit sa source, et l’inconnu n’alerte pas', () => {
	const pihole = {
		name: 'Pi-hole',
		source: 'pihole',
		reachable: false,
		version: null,
		running: false,
		protection: null,
		queries: null,
		blocked: null,
		latencyMs: null
	};
	const { checks } = mapNetwork({ hasTunnel: false, filters: [pihole] });
	const providers = { pihole: { severity: 'critical' } };

	// Tuile tombée : une seule ligne, à la gravité la plus haute.
	const one = buildAlerts(
		{
			services: [{ name: 'Pi-hole', state: 'off', meta: 'hors ligne', severity: 'warning' }],
			checks
		},
		{ providers }
	);
	assert.deepEqual(
		one.map((a) => [a.title, a.severity, a.meta]),
		[['Pi-hole ne répond plus', 'critical', 'hors ligne · API injoignable aussi']]
	);

	// Sans tuile : la source seule, sans la protection qu'on ne peut plus lire.
	assert.deepEqual(
		buildAlerts({ checks }).map((a) => a.title),
		['Pi-hole en défaut']
	);

	// Une source tombée rejoint sa tuile par sa mesure, quel que soit son nom.
	const merged = buildAlerts({
		services: [{ name: 'Hyperviseur', state: 'off', meta: 'hors ligne', metric: 'proxmox.guests' }],
		down: [{ id: 'proxmox', name: 'Proxmox' }]
	});
	assert.deepEqual(
		merged.map((a) => [a.title, a.severity]),
		[['Hyperviseur ne répond plus', 'critical']]
	);
	// Tuile en ligne : chaque panne garde sa ligne.
	assert.equal(
		buildAlerts({
			services: [{ name: 'Proxmox', state: 'up', meta: '1 ms' }],
			down: [{ id: 'proxmox', name: 'Proxmox' }]
		}).length,
		1
	);
});

test('une alerte rejoint sa tuile par la source : mesure, nom, puis bout de nom', () => {
	const stuck = stuckTorrentsAlert({ stuck: ['A'], stalledDays: 30 });
	assert.ok(stuck);
	const [torrents, other] = applyAlertsToServices(
		[
			{ name: 'Torrents', state: 'up', meta: '1 ms', metric: 'qbittorrent.torrents' },
			{ name: 'qBit', state: 'up', meta: '1 ms' }
		],
		[stuck]
	);
	assert.equal(torrents.state, 'warn');
	assert.equal(other.state, 'up');
	assert.equal(applyAlertsToServices([{ name: 'qBit', state: 'up' }], [stuck])[0].state, 'warn');
	assert.equal(tileOf([{ name: 'Proxmox 2' }, { name: 'Proxmox' }], 'proxmox')?.name, 'Proxmox');
	assert.equal(tileOf([{ name: 'Plex' }], 'pihole'), null);
	// Par un bout du nom, seulement s'il n'y a qu'une tuile pour répondre.
	assert.equal(tileOf([{ name: 'qBit' }], 'qbittorrent')?.name, 'qBit');
	assert.equal(tileOf([{ name: 'qBit' }, { name: 'qBittorrent VPN' }], 'qbittorrent'), null);
	assert.equal(
		tileOf(
			[{ name: 'qBit' }, { name: 'qBittorrent VPN', metric: 'qbittorrent.torrents' }],
			'qbittorrent'
		)?.name,
		'qBittorrent VPN'
	);
});

test("journal : seuls les changements s'écrivent, avec un bilan périodique", () => {
	const start = 1000000;
	const first = diffEvents(
		null,
		{
			services: [{ name: 'Plex', state: 'up', meta: '1 ms' }],
			detections: [{ camera: 'A', label: 'person', start_time: 5 }],
			streams: []
		},
		start
	);
	assert.ok(first.lines.some((l) => l.text.includes('1 services en ligne sur 1')));
	assert.ok(first.lines.some((l) => l.text.includes('[frigate] person · A')));

	const calm = diffEvents(
		first.snapshot,
		{ ...first.snapshot, summaryAt: undefined },
		start + 1000
	);
	assert.deepEqual(calm.lines, []);

	const down = diffEvents(
		calm.snapshot,
		{
			services: [{ name: 'Plex', state: 'off', meta: 'hors ligne' }],
			detections: [
				{ camera: 'A', label: 'car', start_time: 9 },
				{ camera: 'A', label: 'person', start_time: 5 }
			],
			streams: [{ id: '1', title: 'Film', user: 'moi' }]
		},
		start + 2000
	);
	assert.deepEqual(
		down.lines.map((l) => l.text),
		['[ping] Plex ne répond plus', '[frigate] car · A', '[plex] moi regarde Film']
	);
	assert.equal(down.lines[0].kind, 'alert');

	const later = diffEvents(
		down.snapshot,
		{ ...down.snapshot, summaryAt: undefined },
		start + 6 * 60000
	);
	assert.ok(later.lines.some((l) => l.text.startsWith('[ping] 0 services')));
	assert.ok(tickerItems(later.snapshot).includes('plex · 1 flux'));
	assert.deepEqual(tickerItems(null), []);
});

test('sorties : rangées par jour, animés distingués, hors période ignorées', () => {
	const now = new Date('2026-11-03T12:00:00');
	const { days } = mapReleases(
		[
			{
				airDateUtc: '2026-11-03T18:00:00',
				series: { title: 'Série', seriesType: 'standard' },
				seasonNumber: 1,
				episodeNumber: 2,
				hasFile: true
			},
			{
				airDateUtc: '2026-11-05T18:00:00',
				series: { title: 'Animé', seriesType: 'anime' },
				seasonNumber: 1,
				episodeNumber: 3
			},
			{
				airDateUtc: '2027-01-05T18:00:00',
				series: { title: 'Loin' },
				seasonNumber: 1,
				episodeNumber: 1
			}
		],
		[{ title: 'Film', inCinemas: '2026-11-05T12:00:00' }, { title: 'Sans date' }],
		{ now }
	);
	assert.equal(days.length, 14);
	assert.equal(days[0].today, true);
	assert.deepEqual(days[0].items, [{ title: 'Série S01E02', kind: 'series', ready: true }]);
	assert.deepEqual(
		days[2].items.map((i) => i.kind),
		['anime', 'movie']
	);
	assert.equal(days.flatMap((d) => d.items).length, 3);
});

test('durée du trafic : 12 h garde la fin de la journée, et la valeur est validée', () => {
	const points = Array.from({ length: 5 }, (_, i) => ({ time: i * 21600, cpu: 0.1 }));
	assert.equal(mapTraffic(points, STATUS, '24h').cpu.length, 5);
	const half = mapTraffic(points, STATUS, '12h');
	assert.equal(half.cpu.length, 3);
	assert.equal(half.range, '12h');
	// La carte nomme la machine dont elle trace la charge.
	assert.equal(mapTraffic(points, STATUS, '24h', 'pve-dell').name, 'PVE-DELL');
	assert.equal(parseAppearance(new URLSearchParams('trafficRange=1y')).trafficRange, '1y');
	assert.equal(parseAppearance(new URLSearchParams('trafficRange=2j')).trafficRange, '24h');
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

test('services : la mesure choisie précède la latence, sans cacher une panne', () => {
	const services = applyMetrics(
		[
			{ name: 'A', state: 'up', meta: '5 ms', metric: 'x' },
			{ name: 'B', state: 'off', meta: 'hors ligne', metric: 'x' },
			{ name: 'C', state: 'up', meta: '6 ms', metric: 'absente' },
			{ name: 'D', state: 'up', meta: '7 ms' }
		],
		{ x: '15 wanted' }
	);
	assert.deepEqual(
		services.map((s) => s.meta),
		['15 wanted · 5 ms', 'hors ligne', '6 ms', '7 ms']
	);
	assert.ok(services.every((s) => !('metric' in s)));
	assert.equal(mapCounters({ moviesWanted: 15 }).metrics['radarr.wanted'], '15 wanted');
});

test("conteneurs : une panne est signalée, un arrêt demandé ne l'est pas", () => {
	assert.equal(containerProblem({ State: 'running', Status: 'Up 2 days (healthy)' }), null);
	assert.equal(
		containerProblem({ State: 'running', Status: 'Up 2 days (unhealthy)' }),
		'unhealthy'
	);
	assert.equal(containerProblem({ State: 'exited', Status: 'Exited (0) 3 days ago' }), null);
	assert.equal(containerProblem({ State: 'exited', Status: 'Exited (143) 3 days ago' }), null);
	assert.equal(
		containerProblem({ State: 'exited', Status: 'Exited (1) 3 days ago' }),
		'arrêté, code 1'
	);
	assert.equal(containerProblem({ State: 'restarting' }), 'redémarre en boucle');

	const docker = mapContainers(
		[
			{ Names: ['/web'], State: 'running', Status: 'Up' },
			{ Names: ['/job'], State: 'exited', Status: 'Exited (1) now' },
			{ Names: ['/voulu'], State: 'exited', Status: 'Exited (2) now' }
		],
		['voulu']
	);
	assert.equal(docker.total, 3);
	assert.equal(docker.running, 1);
	assert.deepEqual(docker.failing, [{ name: 'job', reason: 'arrêté, code 1' }]);

	const alert = containersAlert(docker);
	assert.equal(alert?.title, '1 conteneur en panne');
	assert.equal(containersAlert({ failing: [] }), null);
	assert.equal(containersAlert(null), null);
	const services = applyAlertsToServices(
		[{ name: 'Portainer', state: 'up', meta: '1 ms' }],
		alert ? [alert] : []
	);
	assert.equal(services[0].state, 'warn');
	assert.ok(buildAlerts({ containers: docker }).some((a) => a.title === '1 conteneur en panne'));
});

test("journal : un conteneur qui tombe puis repart s'écrit une fois chacun", () => {
	const base = { summaryAt: 1 };
	const fail = { failing: [{ name: 'web', reason: 'mort' }], running: 0, total: 1 };
	const ok = { failing: [], running: 1, total: 1 };
	const down = diffEvents({ ...base, containers: ok }, { containers: fail }, 2);
	assert.deepEqual(down.lines, [{ kind: 'alert', text: '[portainer] web : mort' }]);
	assert.deepEqual(diffEvents(down.snapshot, { containers: fail }, 3).lines, []);
	const up = diffEvents(down.snapshot, { containers: ok }, 4);
	assert.deepEqual(up.lines, [{ kind: 'ok', text: '[portainer] web va de nouveau bien' }]);
});

test('Plex : une affiche est annoncée seulement si la session en a une', () => {
	const { streams } = mapPlex({
		sessions: [
			{ session_key: 1, grandparent_thumb: '/library/metadata/1/thumb/2' },
			{ session_key: 2, thumb: '/library/metadata/2/thumb/3' },
			{ session_key: 3 }
		]
	});
	assert.deepEqual(
		streams.map((/** @type {any} */ s) => s.poster),
		[true, true, false]
	);
	assert.ok(!JSON.stringify(streams).includes('/library'));
});

test("une donnée n'est figée qu'après plusieurs relevés manqués", () => {
	const now = 1000000;
	// Rythme de 60 s : figé après 3 minutes.
	assert.equal(isFrozen(now - 170000, 60, now), false);
	assert.equal(isFrozen(now - 190000, 60, now), true);
	// Rythme de 5 s : le plancher de 20 s s'applique.
	assert.equal(isFrozen(now - 19000, 5, now), false);
	assert.equal(isFrozen(now - 21000, 5, now), true);
	// Sans date ni rythme (données factices, terminal) : jamais figé.
	assert.equal(isFrozen(undefined, 60, now), false);
	assert.equal(isFrozen(now - 999999, undefined, now), false);
});

test('la durée écoulée se lit en clair', () => {
	assert.equal(elapsedLabel(45000), '45 s');
	assert.equal(elapsedLabel(240000), '4 min');
	assert.equal(elapsedLabel(7200000), '2 h');
	assert.equal(elapsedLabel(259200000), '3 j');
	assert.equal(elapsedLabel(-5), '0 s');
});

test('gravité : défauts par source, tag de la config prioritaire, info jamais en alerte', () => {
	assert.equal(severityOf('proxmox'), 'critical');
	assert.equal(severityOf('qbittorrent'), 'warning');
	assert.equal(severityOf('proxmox', { proxmox: { severity: 'info' } }), 'info');
	assert.equal(severityOf('inconnue'), 'warning');

	const alerts = buildAlerts(
		{
			down: [{ id: 'proxmox', name: 'Proxmox' }],
			services: [
				{ name: 'Coffre', state: 'off', meta: 'hors ligne', severity: 'critical' },
				{ name: 'Jeu', state: 'off', meta: 'hors ligne', severity: 'info' },
				{ name: 'Lent', state: 'warn', meta: 'HTTP 503', severity: 'critical' }
			],
			checks: [{ name: 'Tunnel', source: 'cloudflare', ok: false, meta: 'down' }],
			volumes: [{ name: 'nas', pct: 98, value: '' }]
		},
		{ providers: {} }
	);
	/** @param {string} id */
	const level = (id) => alerts.find((a) => a.id === id)?.severity;
	assert.equal(level('source:proxmox'), 'critical');
	assert.equal(level('service:Coffre'), 'critical');
	assert.equal(level('service:Jeu'), undefined);
	assert.equal(level('service:Lent'), 'warning');
	assert.equal(level('check:Tunnel'), 'critical');
	assert.equal(level('disk:nas'), 'critical');
});

test('suivi des alertes : confirmation, vu, puis réarmement si la situation change', () => {
	let clock = 0;
	const tracker = createAlertTracker(() => clock);
	/** @param {string} title @param {boolean} [flappy] */
	const alert = (title, flappy = true) => ({
		id: 'x',
		title,
		meta: '',
		severity: /** @type {const} */ ('critical'),
		flappy
	});

	// Une panne fugace n'apparaît pas tout de suite, une alerte stable si.
	assert.equal(tracker.update([alert('Panne')]).length, 0);
	clock = 25000;
	const [confirmed] = tracker.update([alert('Panne')]);
	assert.equal(confirmed.ageMs, 25000);
	assert.equal(confirmed.seen, false);
	assert.ok(!('flappy' in confirmed));
	assert.equal(createAlertTracker(() => 0).update([alert('Stable', false)]).length, 1);

	// Vu : il tient tant que rien ne change, et une alerte inconnue est refusée.
	assert.equal(tracker.see('x'), true);
	assert.equal(tracker.see('autre'), false);
	assert.equal(tracker.update([alert('Panne')])[0].seen, true);
	assert.equal(tracker.update([alert('Panne aggravée')])[0].seen, false);

	// Résolue puis revenue : tout recommence.
	tracker.see('x');
	tracker.update([]);
	assert.equal(tracker.update([alert('Panne aggravée')]).length, 0);

	const order = createAlertTracker(() => 0).update([
		{ id: 'a', title: 'a', meta: '', severity: 'warning' },
		{ id: 'c', title: 'c', meta: '', severity: 'critical' }
	]);
	assert.deepEqual(
		order.map((a) => a.id),
		['c', 'a']
	);
});

test("le tracé a la forme d'un battement : pointe R nette, retour à la ligne de base", () => {
	assert.ok(heartbeat(0.42) > 0.9);
	assert.ok(heartbeat(0.39) < 0.2);
	assert.ok(Math.abs(heartbeat(0)) < 0.01);
	assert.ok(Math.abs(heartbeat(0.95)) < 0.01);
	assert.ok(heartbeat(0.2) > 0.1 && heartbeat(0.2) < 0.2);
});

test('topologie : un état vient de sa source, une source muette reste inconnue', () => {
	const state = {
		services: [
			{ name: 'Web', state: 'up' },
			{ name: 'Lent', state: 'warn' },
			{ name: 'Mort', state: 'off' }
		],
		checks: [{ name: 'Tunnel', ok: false }],
		guests: [{ id: '105', status: 'stopped' }]
	};
	assert.equal(stateOf('service:Web', state), 'up');
	assert.equal(stateOf('service:Lent', state), 'up');
	assert.equal(stateOf('service:Mort', state), 'down');
	assert.equal(stateOf('check:Tunnel', state), 'down');
	assert.equal(stateOf('guest:105', state), 'down');
	assert.equal(stateOf('guest:999', state), 'unknown');
	assert.equal(stateOf('service:Web', {}), 'unknown');
	assert.equal(stateOf(undefined, state), 'unknown');
});

test('graphe : invités, mesures et pannes lus par API, sans rien inventer', () => {
	const graph = {
		nodes: [
			{ id: 'home', kind: 'clients', name: 'MAISON' },
			{ id: 'proxy', kind: 'proxy', name: 'CADDY', guest: '105' },
			{
				id: 'nas',
				kind: 'nas',
				name: 'NAS',
				ip: '10.0.0.2',
				status: 'service:NAS',
				volume: 'tank'
			},
			{ id: 'tun', kind: 'tunnel', name: 'TUN', status: 'check:T', metric: 'cf' }
		],
		links: [
			{ from: 'home', to: 'proxy', kind: 'https', metric: 'caddy.total' },
			{ from: 'proxy', to: '100', kind: 'https', metric: 'caddy.target' },
			{ from: 'proxy', to: '101', kind: 'https' },
			{ from: 'tun', to: '105', kind: 'tunnel', label: '2 routes' },
			{ from: 'host', to: 'nas', kind: 'storage' },
			{ from: 'tun', to: '999', kind: 'tunnel' }
		]
	};
	const state = {
		hasHost: true,
		hostName: 'PVE',
		hostIp: '10.0.0.1',
		node: { name: 'PVE', cpu: 9, ram: 60 },
		guests: [
			{ id: '100', kind: 'VM', name: 'a', status: 'running', cpu: 2, memPct: 50 },
			{ id: '101', kind: 'LXC', name: 'b', status: 'stopped', cpu: 0, memPct: 0 },
			{ id: '105', kind: 'LXC', name: 'caddy', status: 'running', cpu: 1, memPct: 9 }
		],
		checks: [{ name: 'T', ok: true }],
		metrics: { cf: '8 routes' },
		services: [{ name: 'NAS', state: 'off' }],
		volumes: [{ name: 'tank', pct: 66, value: '13 To / 20 To' }],
		addresses: { 100: '10.0.0.21', 105: '10.0.0.26' },
		guestRates: { 100: 2048 },
		measures: { 'caddy.total': 5000, 'caddy.host.web.test': 3000 },
		hosted: [
			{ name: 'Web', host: 'web.test', ip: '10.0.0.21', severity: 'critical' },
			{ name: 'Autre', host: 'autre.test', ip: '10.0.0.21' }
		]
	};
	const result = buildGraph(graph, state);
	/** @param {string} id */
	const node = (id) => result.nodes.find((/** @type {any} */ n) => n.id === id);

	// L'invité représenté par un nœud n'apparaît qu'une fois, et le lien par numéro le retrouve.
	assert.equal(result.nodes.filter((n) => n.guest === '105').length, 1);
	assert.equal(result.links.find((l) => l.from === 'tun')?.to, 'proxy');
	assert.equal(node('proxy')?.ip, '10.0.0.26');
	assert.equal(node('100')?.name, 'a');
	assert.equal(node('100')?.total, 'total 2.0 Ko/s');
	assert.equal(node('100')?.services, 2);
	assert.equal(node('100')?.impact, 'critical');
	assert.equal(node('nas')?.state, 'down');
	assert.equal(node('nas')?.full, 66);
	assert.equal(node('tun')?.sub, '8 routes');
	assert.equal(node('host')?.name, 'PVE');
	// Le proxy et l'hôte portent ce qui tombe avec eux.
	assert.equal(node('proxy')?.services, 2);
	assert.equal(node('host')?.impact, 'critical');

	// Un lien sans mesure n'a pas de chiffre ; un invité inconnu n'a pas de lien.
	assert.equal(result.links.length, 5);
	const [total, target, plain] = result.links;
	assert.equal(total.rate, 5000);
	assert.equal(target.rate, 3000);
	assert.equal(plain.rate, null);
	assert.equal(plain.text, '');
	assert.equal(plain.down, true);
	assert.deepEqual(result.lenses, ['acces', 'stockage', 'tout']);

	// Proxmox muet : le graphe garde ses nœuds, sans état inventé ni lien vers des inconnus.
	const silent = buildGraph(graph, { hasHost: true, hostName: 'PVE' });
	assert.equal(
		silent.links.some((l) => l.to === '100'),
		false
	);
	assert.equal(silent.nodes.find((n) => n.id === 'host')?.name, 'PVE');
	assert.equal(silent.nodes.find((n) => n.id === 'host')?.state, 'unknown');
	assert.equal(silent.nodes.find((n) => n.id === 'nas')?.state, 'unknown');
	// Caddy pas encore mesuré : aucun chiffre sur le lien vers sa cible.
	const noMeasure = buildGraph(graph, { ...state, measures: {} });
	assert.equal(noMeasure.links[1].rate, null);
});

test('graphe : détection depuis les sources configurées', () => {
	const found = discoverGraph({
		hasHost: true,
		hostIp: '10.0.0.1',
		guests: [
			{ id: '100', name: 'web' },
			{ id: '103', name: 'mqtt' },
			{ id: '105', name: 'caddy' }
		],
		addresses: { 100: '10.0.0.21', 103: '10.0.0.23', 105: '10.0.0.26' },
		gateway: '10.0.0.254',
		storages: [
			{ name: 'a', type: 'nfs', server: '10.0.0.2' },
			{ name: 'b', type: 'nfs', server: '10.0.0.2' }
		],
		tunnel: {
			name: 'CF',
			services: ['http://10.0.0.21:80', 'http://10.0.0.21:81', 'http_status:404']
		},
		caddy: {
			ip: '10.0.0.26',
			upstreams: ['10.0.0.21:80', '10.0.0.2:80', '10.0.0.26:9180', '8.8.8.8:1']
		},
		adguardIp: '10.0.0.25',
		vpn: {
			ip: '10.0.0.21',
			tunnels: [
				{ name: 'gluetun', clients: ['qbittorrent', 'prowlarr'] },
				{ name: 'Gluetun-B', clients: [] }
			]
		},
		cameras: { ip: '10.0.0.21', count: 2 },
		hosted: [{ name: 'Unraid', ip: '10.0.0.2' }]
	});
	/** @param {string} id */
	const byId = (id) => found.nodes.find((n) => n.id === id);
	/**
	 * @param {string} from
	 * @param {string} to
	 */
	const link = (from, to) => found.links.find((l) => l.from === from && l.to === to);
	assert.equal(byId('router')?.ip, '10.0.0.254');
	assert.equal(byId('nas')?.status, 'service:Unraid');
	assert.equal(byId('proxy')?.guest, '105');
	assert.equal(byId('mqtt')?.kind, 'broker');
	assert.equal(link('host', 'nas')?.label, 'NFS ×2');
	assert.equal(link('tunnel', '100')?.label, '2 routes');
	assert.equal(link('proxy', '100')?.metric, 'caddy.target');
	assert.ok(link('proxy', 'nas'));
	assert.equal(
		found.links.some((l) => l.from === 'proxy' && l.to === '105'),
		false
	);
	// Le DNS est hors du chemin : rien ne passe de lui vers le proxy.
	assert.equal(link('home', 'dns')?.kind, 'dns');
	assert.equal(link('dns', 'proxy'), undefined);
	// Un nœud et ses quatre liens par tunnel : le nouveau tunnel est proposé, mesures comprises.
	assert.equal(byId('vpn-gluetun')?.name, 'GLUETUN');
	assert.equal(byId('vpn-gluetun')?.metric, 'docker.gluetun.clients');
	assert.equal(link('100', 'vpn-gluetun')?.metric, 'docker.gluetun.up');
	assert.equal(link('vpn-gluetun', 'internet')?.metric, 'docker.gluetun.up');
	assert.equal(link('vpn-gluetun', '100')?.metric, 'docker.gluetun.down');
	assert.deepEqual(link('vpn-gluetun', '100')?.views, ['entrant']);
	assert.equal(link('internet', 'vpn-gluetun')?.metric, 'docker.gluetun.down');
	assert.deepEqual(link('internet', 'vpn-gluetun')?.views, ['entrant']);
	assert.equal(link('internet', 'vpn-gluetun-b')?.metric, 'docker.Gluetun-B.down');
	assert.ok(link('cams', '100'));

	// Sans aucune source : pas de nœud inventé.
	assert.deepEqual(discoverGraph({}), { nodes: [], links: [] });
});

test("graphe : la détection n'ajoute que ce que la config n'a pas", () => {
	const declared = {
		nodes: [
			{ id: 'net', kind: 'internet', name: 'NET' },
			{ id: 'caddy', kind: 'proxy', name: 'C', guest: '105' }
		],
		links: [{ from: 'caddy', to: '100', kind: 'https' }]
	};
	const found = {
		nodes: [
			{ id: 'internet', kind: 'internet', name: 'INTERNET' },
			{ id: 'proxy', kind: 'proxy', name: 'CADDY', guest: '105' },
			{ id: 'vpn', kind: 'vpn', name: 'VPN' }
		],
		links: [
			{ from: 'proxy', to: '100', kind: 'https' },
			{ from: 'proxy', to: '101', kind: 'https' },
			{ from: 'vpn', to: 'internet', kind: 'vpn' }
		]
	};
	const diff = diffGraph(declared, found);
	assert.deepEqual(
		diff.nodes.map((n) => n.id),
		['vpn']
	);
	assert.deepEqual(
		diff.links.map((l) => `${l.from}>${l.to}`),
		['caddy>101', 'vpn>net']
	);
});

test('graphe : adresse retenue parmi les interfaces', () => {
	assert.equal(pickAddress(['172.17.0.1/16', '10.0.0.5/24'], '10.0.0.1'), '10.0.0.5');
	assert.equal(
		pickAddress(['127.0.0.1', 'fe80::1', '169.254.1.1', '172.17.0.1'], '10.0.0.1'),
		'172.17.0.1'
	);
	assert.equal(pickAddress([], '10.0.0.1'), '');
	assert.equal(ipOfUrl('http://10.0.0.5:9180/metrics'), '10.0.0.5');
	assert.equal(ipOfUrl('https://exemple.test'), '');
	assert.equal(ipOfUrl('http_status:404'), '');
});

test('caddy : octets par site, sans les relevés ni sans per_host', () => {
	const text = [
		'# TYPE caddy_http_response_size_bytes histogram',
		'caddy_http_response_size_bytes_sum{code="200",host="a.test",method="GET",server="srv0"} 100',
		'caddy_http_response_size_bytes_sum{code="404",host="a.test",method="GET",server="srv0"} 50',
		'caddy_http_request_size_bytes_sum{code="200",host="a.test",method="GET",server="srv0"} 10',
		'caddy_http_response_size_bytes_sum{code="200",host="_other",method="GET",server="srv1"} 9000',
		'caddy_http_response_size_bytes_count{code="200",host="a.test",method="GET",server="srv0"} 3',
		'caddy_reverse_proxy_upstreams_healthy{upstream="10.0.0.5:80"} 1',
		'go_goroutines 12'
	].join('\n');
	assert.deepEqual(parseCaddyMetrics(text), {
		hosts: { 'a.test': 160 },
		requests: { 'a.test': 10 },
		total: 160,
		requestTotal: 10,
		upstreams: ['10.0.0.5:80']
	});
	const noPerHost = parseCaddyMetrics('caddy_http_response_size_bytes_sum{code="200"} 100');
	assert.equal(noPerHost.total, null);
	// per_host actif, mais aucune requête encore : une mesure à zéro, pas une absence de mesure.
	const idle = parseCaddyMetrics('caddy_http_requests_total{host="_other",server="s"} 1');
	assert.equal(idle.total, 0);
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

	// La config par défaut est valide et montre plusieurs desks.
	assert.equal(toDesks(CONFIG.layouts).length, 2);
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

test('écriture : les desks gardent leurs options et se réordonnent sans rien perdre', () => {
	const text = `# en-tête
layouts:
  desktop:
    columns: [1fr]
    widgets:
      - { type: node, col: 1 }
  desks:
    - id: a # commentaire du desk
      name: A
      columns: [1fr]
      widgets:
        - { type: alerts, col: 1, options: { diskPercent: 80 } } # gardé
    - { id: b, name: B, columns: [1fr], widgets: [{ type: flow, col: 1 }] }
`;
	const widgets = [{ type: 'alerts', col: 1 }];
	const next = applyEdits(text, {
		layouts: {
			desktop: {
				name: 'MAISON',
				columns: ['1fr'],
				widgets: [{ type: 'tabs', id: 't', col: 1, tabs: ['flow'] }]
			},
			desks: [
				{ id: 'b', name: 'B2', columns: ['1fr'], widgets: [{ type: 'flow', col: 1 }] },
				{ id: 'a', name: 'A', columns: ['20rem'], widgets },
				{ id: 'c', name: 'C', columns: ['1fr'], widgets: [{ type: 'terminal', col: 1 }] }
			]
		}
	});
	const { config, errors } = parseConfigText(next, {});
	assert.deepEqual(errors, []);
	assert.match(next, /commentaire du desk/);
	assert.match(next, /# gardé/);
	assert.equal(config.layouts.desktop.name, 'MAISON');
	assert.deepEqual(config.layouts.desktop.widgets[0].tabs, ['flow']);
	assert.deepEqual(
		config.layouts.desks.map((/** @type {any} */ d) => d.id),
		['b', 'a', 'c']
	);
	assert.equal(config.layouts.desks[0].name, 'B2');
	assert.deepEqual(config.layouts.desks[1].widgets[0].options, { diskPercent: 80 });
	assert.deepEqual(config.layouts.desks[1].columns, ['20rem']);

	// Plus aucun desk : la section disparaît.
	const none = applyEdits(next, { layouts: { desks: [] } });
	assert.doesNotMatch(none, /desks:/);
	// Le nom par défaut reste implicite.
	const plain = applyEdits('layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n', {
		layouts: { desktop: { name: 'DESK', columns: ['1fr'], widgets: [] } }
	});
	assert.doesNotMatch(plain, /name:/);
});

test('débits : deux relevés font une mesure, un redémarrage ne fait pas de pic', () => {
	let now = 0;
	const rate = createRates(() => now);
	assert.equal(rate('a', 100), null);
	now = 10000;
	assert.equal(rate('a', 1100), 100);
	// Trop tôt : la dernière valeur reste valable.
	now = 10500;
	assert.equal(rate('a', 9000), 100);
	now = 20000;
	assert.equal(rate('a', 50), null);
	now = 30000;
	assert.equal(rate('a', 150), 10);
	assert.equal(rate('b', null), null);
	assert.equal(rate('b', undefined), null);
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
	// Entre invités : rien. Vers l'extérieur : rapporté à l'hôte, une seule fois.
	const hostNas = lines.filter(({ from, to }) => [from.id, to.id].sort().join() === 'host,nas');
	assert.equal(hostNas.length, 1);
	assert.equal(
		lines.some(({ from, to }) => from.onPlate || to.onPlate),
		false
	);

	const heights = placeLabels([
		{ id: 'a', x: 100, y: 100, width: 60, priority: 2 },
		{ id: 'b', x: 110, y: 100, width: 60, priority: 4 },
		{ id: 'c', x: 500, y: 100, width: 60, priority: 1 }
	]);
	assert.equal(heights.get('b'), 100);
	assert.equal(heights.get('a'), 88);
	assert.equal(heights.get('c'), 100);
	const crowded = placeLabels(
		Array.from({ length: 6 }, (_, i) => ({ id: String(i), x: 100, y: 100, width: 60, priority: i }))
	);
	assert.equal([...crowded.values()].filter((y) => y === null).length, 3);
});

test('config : la topologie refuse un lien vers un nœud inconnu', () => {
	const base = `
layouts:
  desktop: { columns: [1fr], widgets: [] }
topology:
  nodes: [{ id: wan, kind: internet, name: NET }]
`;
	const ok = parseConfigText(
		`${base}  links: [{ from: wan, to: 100, kind: https }, { from: host, to: wan, kind: storage }]\n`,
		{}
	);
	assert.deepEqual(ok.errors, []);
	assert.equal(ok.config.topology.links[0].to, '100');
	const bad = parseConfigText(`${base}  links: [{ from: wan, to: nulle-part, kind: https }]\n`, {});
	assert.equal(bad.errors.length, 1);
	assert.match(bad.errors[0].key, /topology/);
	const kind = parseConfigText(`${base}  links: [{ from: wan, to: 100, kind: inconnu }]\n`, {});
	assert.equal(kind.errors.length, 1);
});

test("écriture : l'interface ne peut ajouter à la topologie que des nœuds et des liens valides", () => {
	const node = { id: 'b', kind: 'vpn', name: 'B', token: 'à écarter' };
	const ok = v.safeParse(EditsSchema, {
		revision: 1,
		topology: { nodes: [node], links: [{ from: 'b', to: 100, kind: 'vpn' }] }
	});
	assert.equal(ok.success, true);
	assert.equal(ok.output?.topology?.links[0].to, '100');
	assert.equal(JSON.stringify(ok.output).includes('token'), false);
	const bad = v.safeParse(EditsSchema, {
		revision: 1,
		topology: { nodes: [{ id: 'b', kind: 'inconnu', name: 'B' }], links: [] }
	});
	assert.equal(bad.success, false);
});

test("écriture : la détection ajoute au YAML sans toucher à l'existant", () => {
	const text = `# entête
topology:
  nodes:
    - { id: a, kind: internet, name: A } # à garder
  links:
    - { from: a, to: 100, kind: https }
`;
	const next = applyEdits(text, {
		topology: {
			nodes: [
				{ id: 'a', kind: 'internet', name: 'AUTRE' },
				{ id: 'b', kind: 'vpn', name: 'B' }
			],
			links: [
				{ from: 'a', to: '100', kind: 'https', label: 'doublon' },
				{ from: 'b', to: 'a', kind: 'vpn' }
			]
		}
	});
	assert.match(next, /# à garder/);
	assert.match(next, /# entête/);
	assert.match(next, /name: A }/);
	assert.doesNotMatch(next, /AUTRE|doublon/);
	assert.match(next, /id: b/);
	assert.match(next, /from: b/);
	// Sans section topology : elle est créée.
	const created = applyEdits('title: x\n', {
		topology: { nodes: [{ id: 'b', kind: 'vpn', name: 'B' }], links: [] }
	});
	assert.match(created, /topology:/);
	assert.match(created, /id: b/);
});

test("alertes : ce qui se dégrade est marqué, ce qui est tombé ne l'est pas", () => {
	const alerts = buildAlerts({
		services: [
			{ name: 'Mort', state: 'off', meta: '' },
			{ name: 'Lent', state: 'warn', meta: '' }
		],
		volumes: [
			{ name: 'plein', pct: 92, value: '' },
			{ name: 'sature', pct: 99, value: '' }
		],
		metrics: [{ label: 'temp', warn: true, value: '90 °C' }],
		down: [{ id: 'proxmox', name: 'Proxmox' }]
	});
	/** @param {string} id */
	const warn = (id) => Boolean(alerts.find((a) => a.id === id)?.warn);
	assert.equal(warn('service:Lent'), true);
	assert.equal(warn('disk:plein'), true);
	assert.equal(warn('metric:temp'), true);
	assert.equal(warn('service:Mort'), false);
	assert.equal(warn('disk:sature'), false);
	assert.equal(warn('source:proxmox'), false);
});

test("palette des thèmes : lisible sur noir, séries distinctes, loin des couleurs d'état", () => {
	const STATES = { rouge: ['#ff1a1a', 0.15], orange: ['#ff9f1c', 0.15], vert: ['#7ad46a', 0.12] };
	for (const [name, theme] of Object.entries(THEMES)) {
		const series = [theme.acc, theme.sec, ...theme.data];
		for (const color of [...series, ...(theme.stops ?? [])]) {
			assert.ok(contrastOnBlack(color) >= 4.5, `${name} ${color} : contraste`);
			for (const [state, [value, min]] of Object.entries(STATES)) {
				const distance = oklabDistance(color, /** @type {string} */ (value));
				assert.ok(
					distance >= /** @type {number} */ (min),
					`${name} ${color} trop proche du ${state}`
				);
			}
		}
		series.forEach((a, i) =>
			series.slice(i + 1).forEach((b) => {
				assert.ok(oklabDistance(a, b) >= 0.15, `${name} : ${a} et ${b} se confondent`);
			})
		);
	}
});

test('une valeur encore servie ne déclenche jamais NO SIGNAL, à aucun rythme', () => {
	for (const refresh of [5, 10, 15, 30, 60, 300, 1800]) {
		const now = 1_000_000_000;
		for (let age = 0; age < refresh * 6000; age += 500) {
			if (canServe(age, refresh)) {
				assert.equal(
					isFrozen(now - age, refresh, now),
					false,
					`rythme ${refresh} s, âge ${age} ms`
				);
			}
		}
	}
	assert.equal(canServe(19000, 10), true);
	assert.equal(canServe(20000, 10), false);
});

const EDITABLE = `# En-tête gardé
title: T # titre
providers:
  sonarr: { url: http://s.example, key: "\${SONARR_KEY}" } # source
  proxmox:
    url: https://p.example
    node: n
    token: "\${PVE_TOKEN}"
appearance:
  theme: signature # thème
services:
  - group: infra
    items:
      - { name: Web, href: https://w.example } # service
layouts:
  # Disposition
  desktop:
    columns: [24rem, 1fr]
    widgets:
      - { type: node, col: 1 } # nœud
      - { type: alerts, col: 2, options: { diskPercent: 80 } } # règles
      - { type: traffic, col: 2, refresh: 30 }
`;
const ENV = { SONARR_KEY: 'k', PVE_TOKEN: 't' };

test('écriture du YAML : commentaires, secrets et options restent en place', () => {
	const next = applyEdits(EDITABLE, {
		layouts: {
			desktop: {
				columns: ['26rem', '1fr'],
				widgets: [
					{ type: 'alerts', col: 1 },
					{ type: 'node', col: 2, grow: 2 },
					{ type: 'storage', col: 2, row: 'bottom', span: 1 },
					{ type: 'releases', col: 2 }
				]
			}
		},
		appearance: { theme: 'cyan', scale: 110 },
		severities: { services: { Web: 'critique' }, providers: { proxmox: 'info', absent: 'info' } }
	});
	for (const kept of [
		'# En-tête gardé',
		'# titre',
		'# source',
		'# thème',
		'# service',
		'# Disposition',
		'# nœud',
		'# règles'
	]) {
		assert.ok(next.includes(kept), kept);
	}
	assert.ok(next.includes('"${SONARR_KEY}"'));
	assert.ok(next.includes('"${PVE_TOKEN}"'));
	assert.ok(!next.includes('type: traffic'));

	const { config, errors } = parseConfigText(next, ENV);
	assert.deepEqual(errors, []);
	const { widgets, columns } = config.layouts.desktop;
	assert.deepEqual(columns, ['26rem', '1fr']);
	assert.deepEqual(widgets[0], { type: 'alerts', col: 1, options: { diskPercent: 80 } });
	assert.equal(widgets[1].grow, 2);
	assert.ok(!('span' in widgets[2]));
	assert.equal(widgets[3].type, 'releases');
	assert.equal(config.appearance.theme, 'cyan');
	// Le mot français d'avant, écrit tel quel, se relit en anglais.
	assert.equal(config.services[0].items[0].severity, 'critical');
	assert.equal(config.providers.proxmox.severity, 'info');
	assert.ok(!('absent' in config.providers));

	// Les sources ne changent pas, à la valeur près.
	const before = parseConfigText(EDITABLE, ENV).config;
	assert.deepEqual({ ...config.providers.sonarr }, { ...before.providers.sonarr });
	assert.equal(config.providers.proxmox.token, before.providers.proxmox.token);
});

test('écriture du YAML : disposition grand écran et ordre mobile', () => {
	const wide = { columns: ['1fr'], widgets: [{ type: 'node', col: 1 }] };
	const added = applyEdits(EDITABLE, { layouts: { wide, mobile: ['node', 'alerts'] } });
	const { config } = parseConfigText(added, ENV);
	assert.deepEqual(config.layouts.wide.columns, ['1fr']);
	assert.deepEqual(config.layouts.mobile.widgets, ['node', 'alerts']);
	const removed = parseConfigText(applyEdits(added, { layouts: { wide: null } }), ENV).config;
	assert.equal(removed.layouts.wide, undefined);
});

test('schéma des modifications : aucune source ni champ inconnu ne passe', () => {
	const parsed = v.safeParse(EditsSchema, {
		revision: 1,
		providers: { x: { url: 'http://evil' } }
	});
	assert.equal(parsed.success, true);
	assert.ok(parsed.success && !('providers' in parsed.output));
	const bad = { revision: 1, layouts: { desktop: { columns: ['url(x)'], widgets: [] } } };
	assert.equal(v.safeParse(EditsSchema, bad).success, false);
	assert.equal(
		v.safeParse(EditsSchema, { revision: 1, appearance: { theme: 'nope' } }).success,
		false
	);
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

test('pathPoints suit les segments droits et courbes', () => {
	assert.deepEqual(pathPoints('M0.0 100.0L100.0 0.0L200.0 50.0'), [
		[0, 100],
		[100, 0],
		[200, 50]
	]);
	// Une courbe se découpe et finit exactement à son point d'arrivée.
	const curve = pathPoints('M0 0C50 0 50 100 100 100L120 100');
	assert.ok(curve.length > 6);
	assert.deepEqual(curve[0], [0, 0]);
	assert.deepEqual(curve.at(-2), [100, 100]);
	assert.deepEqual(curve.at(-1), [120, 100]);
	// Un tracé illisible ne produit rien plutôt que des NaN.
	assert.deepEqual(pathPoints('M0 xL10 10'), []);
	assert.deepEqual(pathPoints('C0 0 1 1 2 2'), []);
	assert.deepEqual(pathPoints(''), []);
});

test('motionKeyframes garde une vitesse constante', () => {
	// 30 px puis 10 px : le point intermédiaire tombe aux trois quarts du temps.
	assert.equal(
		motionKeyframes('a', 'M0.0 0.0L30.0 0.0L40.0 0.0'),
		'@keyframes a{0.000%{transform:translate(0.0px,0.0px)}75.000%{transform:translate(30.0px,0.0px)}100.000%{transform:translate(40.0px,0.0px)}}'
	);
});

test('motionKeyframes fait attendre au bout quand le trajet finit plus tôt', () => {
	const rule = motionKeyframes('a', 'M0 0L10 0', 25);
	assert.ok(rule.includes('25.000%{transform:translate(10.0px,0.0px)}'));
	assert.ok(rule.endsWith('100%{transform:translate(10.0px,0.0px)}}'));
});

test('motionKeyframes ne produit rien pour un tracé sans longueur', () => {
	assert.equal(motionKeyframes('a', ''), '');
	assert.equal(motionKeyframes('a', 'M5 5L5 5'), '');
	assert.ok(!motionKeyframes('a', 'M0 0L1 1').includes('NaN'));
});

test('keyframesStyle ignore les règles vides', () => {
	assert.equal(keyframesStyle(['', '']), '');
	assert.equal(keyframesStyle(['@keyframes a{}', '']), '<style>@keyframes a{}</style>');
});

test('un choix partagé se relâche 15 s après le départ du pointeur', () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		/** @type {(string | null)[]} */
		const seen = [];
		const pick = createNodePick((id) => seen.push(id));
		assert.equal(PICK_RELEASE_MS, 15000);
		pick.hold();
		pick.toggle('unraid');
		mock.timers.tick(60000);
		assert.equal(pick.current, 'unraid', 'rien ne se relâche tant que le pointeur est là');
		pick.letGo();
		mock.timers.tick(14999);
		assert.equal(pick.current, 'unraid');
		// Passer d'une carte liée à l'autre repart de zéro.
		pick.hold();
		mock.timers.tick(60000);
		assert.equal(pick.current, 'unraid');
		pick.letGo();
		mock.timers.tick(15000);
		assert.equal(pick.current, null);
		assert.deepEqual(seen, ['unraid', null]);
	} finally {
		mock.timers.reset();
	}
});

test('un choix sans pointeur, au doigt par exemple, se relâche aussi', () => {
	mock.timers.enable({ apis: ['setTimeout'] });
	try {
		const pick = createNodePick(() => {});
		pick.hold();
		pick.letGo();
		pick.toggle('plex');
		mock.timers.tick(15000);
		assert.equal(pick.current, null);
	} finally {
		mock.timers.reset();
	}
});

test('un clic sur la même cible, ou à côté, relâche', () => {
	const pick = createNodePick(() => {});
	pick.hold();
	pick.toggle('a');
	pick.toggle('b');
	assert.equal(pick.current, 'b');
	pick.toggle('b');
	assert.equal(pick.current, null);
	pick.toggle('a');
	pick.toggle(null);
	assert.equal(pick.current, null);
});

test("baseNodeId retrouve la machine derrière son double d'arrivée", () => {
	assert.equal(baseNodeId('internet|sortie'), 'internet');
	assert.equal(baseNodeId('unraid'), 'unraid');
});

test('le mode léger passe par-dessus les réglages sans toucher au reste', () => {
	const mine = /** @type {typeof DEFAULTS} */ ({
		...DEFAULTS,
		background: 'crt',
		scanlines: 25,
		refreshRate: 'fast',
		lightMode: true
	});
	const shown = appliedAppearance(mine);
	assert.equal(shown.animations, false);
	assert.equal(shown.glitches, false);
	assert.equal(shown.glow, false);
	assert.equal(shown.background, 'oled');
	assert.equal(shown.scanlines, 0);
	// Les données gardent leur rythme, et les réglages restent intacts pour la sortie du mode.
	assert.equal(shown.refreshRate, 'fast');
	assert.equal(mine.background, 'crt');
	assert.equal(mine.animations, true);
	const off = { ...DEFAULTS, lightMode: false };
	assert.equal(appliedAppearance(off), off);
});

test("le mode léger se lit dans l'adresse", () => {
	assert.equal(parseAppearance(new URLSearchParams('lightMode=1')).lightMode, true);
	assert.equal(parseAppearance(new URLSearchParams('')).lightMode, false);
});

test('le mot de passe se compare exactement, et rien ne passe sans mot de passe défini', () => {
	assert.equal(checkPassword('bon', 'bon'), true);
	assert.equal(checkPassword('mauvais', 'bon'), false);
	assert.equal(checkPassword('', 'bon'), false);
	assert.equal(checkPassword('bon', undefined), false);
	assert.equal(checkPassword(undefined, undefined), false);
	assert.equal(checkPassword(['bon'], 'bon'), false);
});

test('une session se vérifie, expire, et meurt avec le mot de passe', () => {
	const now = 1000000;
	const cookie = signSession('secret', now);
	assert.equal(verifySession(cookie, 'secret', now + 1), true);
	assert.equal(verifySession(cookie, 'secret', now + SESSION_MS + 1), false);
	assert.equal(verifySession(cookie, 'autre', now + 1), false);
	assert.equal(verifySession(cookie, undefined, now + 1), false);
	assert.equal(verifySession(undefined, 'secret', now + 1), false);
	// Prolonger la session à la main casse la signature.
	const [, mac] = cookie.split('.');
	assert.equal(verifySession(`${now + 2 * SESSION_MS}.${mac}`, 'secret', now + 1), false);
	assert.equal(verifySession('nimporte.quoi', 'secret', now + 1), false);
	assert.equal(verifySession(`${cookie}.en-trop`, 'secret', now + 1), false);
});

test('les essais de mot de passe se freinent par adresse, de plus en plus', () => {
	const throttle = createThrottle({
		max: 2,
		blockMs: 1000,
		maxBlockMs: 3000,
		forgetMs: 60_000,
		maxEntries: 2
	});
	assert.equal(throttle.wait('a', 0), 0);
	throttle.fail('a', 0);
	assert.equal(throttle.wait('a', 0), 0);
	throttle.fail('a', 0);
	assert.equal(throttle.wait('a', 0), 1);
	// Le voisin n'attend pas.
	assert.equal(throttle.wait('b', 0), 0);
	assert.equal(throttle.wait('a', 1000), 0);
	// Chaque nouvel échec double l'attente, jusqu'au plafond.
	throttle.fail('a', 1000);
	assert.equal(throttle.wait('a', 1000), 2);
	throttle.fail('a', 3000);
	assert.equal(throttle.wait('a', 3000), 3);
	// Longtemps après, l'adresse repart de zéro ; un succès aussi.
	assert.equal(throttle.wait('a', 100_000), 0);
	throttle.fail('a', 100_000);
	assert.equal(throttle.wait('a', 100_000), 0);
	throttle.fail('b', 0);
	throttle.succeed('b');
	assert.equal(throttle.wait('b', 0), 0);
	// La mémoire reste bornée : la plus ancienne s'oublie.
	throttle.fail('c', 100_000);
	throttle.fail('c', 100_000);
	throttle.fail('d', 100_000);
	throttle.fail('e', 100_000);
	assert.equal(throttle.wait('c', 100_000), 0);
});

test('visiteur : un proxy connu donne l’adresse, un /64 compte pour un en IPv6', async () => {
	const { addressKey, parseAddress, visitorOf } = await import('#lib/zones.js');
	const header = (/** @type {string} */ name) =>
		name === 'x-forwarded-for' ? '203.0.113.9, 198.51.100.4' : null;
	assert.deepEqual(visitorOf({ peer: '10.0.0.30', header }), parseAddress('198.51.100.4'));
	// Une connexion directe ne choisit pas son adresse.
	assert.deepEqual(visitorOf({ peer: '198.51.100.7', header }), parseAddress('198.51.100.7'));
	assert.equal(visitorOf({ peer: null, header }), null);
	assert.equal(
		addressKey(parseAddress('2001:db8:1:2::5')),
		addressKey(parseAddress('2001:db8:1:2:ffff::9'))
	);
	assert.notEqual(
		addressKey(parseAddress('2001:db8:1:2::5')),
		addressKey(parseAddress('2001:db8:1:3::5'))
	);
	assert.equal(addressKey(null), 'inconnue');
});

const SOURCES_YAML = `# ma config
providers:
  # les films
  radarr: { url: http://10.0.0.1:7878, key: "\${RADARR_KEY}" }
  sonarr: { url: http://10.0.0.1:8989, key: en-clair }
  frigate: { url: http://10.0.0.2:5000 }
layouts:
  desktop: { columns: [1fr], widgets: [] }
`;

test('describeSources dit si un secret est défini, jamais sa valeur', () => {
	const fileEnv = { RADARR_KEY: 'valeur-secrete' };
	const sources = describeSources(SOURCES_YAML, fileEnv, {});
	const text = JSON.stringify(sources);
	assert.ok(!text.includes('valeur-secrete'));
	assert.ok(!text.includes('en-clair'));
	const radarr = sources.find((s) => s.id === 'radarr');
	assert.deepEqual(radarr?.secrets.key, { set: true, env: 'RADARR_KEY', locked: false });
	assert.equal(radarr?.values.url, 'http://10.0.0.1:7878');
	assert.equal(sources.find((s) => s.id === 'sonarr')?.secrets.key.set, true);
	assert.equal(sources.find((s) => s.id === 'portainer')?.configured, false);
	// Imposée par le processus : pas modifiable depuis l'interface.
	const locked = describeSources(SOURCES_YAML, {}, { RADARR_KEY: 'x' });
	assert.equal(locked.find((s) => s.id === 'radarr')?.secrets.key.locked, true);
});

test('planSourceEdit écrit une clé dans .env et une référence dans le YAML', () => {
	const plan = planSourceEdit(
		SOURCES_YAML,
		'radarr',
		{ url: 'http://10.0.0.1:7878', key: 'nouvelle' },
		{ RADARR_KEY: 'ancienne' },
		{}
	);
	assert.deepEqual(plan.errors, []);
	assert.deepEqual(plan.env, { RADARR_KEY: 'nouvelle' });
	assert.ok(plan.text.includes('\${RADARR_KEY}'));
	assert.ok(!plan.text.includes('nouvelle'));
	assert.ok(plan.text.includes('# les films'), 'les commentaires restent');
});

test('une clé en clair dans le YAML passe dans .env quand on la change', () => {
	const plan = planSourceEdit(
		SOURCES_YAML,
		'sonarr',
		{ url: 'http://10.0.0.1:8989', key: 'neuve' },
		{},
		{}
	);
	assert.deepEqual(plan.env, { SONARR_KEY: 'neuve' });
	assert.ok(plan.text.includes('\${SONARR_KEY}'));
	assert.ok(!plan.text.includes('en-clair'));
});

test('un secret laissé vide reste inchangé, un champ optionnel vide disparaît', () => {
	const plan = planSourceEdit(
		SOURCES_YAML,
		'radarr',
		{ url: 'http://10.0.0.1:7878' },
		{ RADARR_KEY: 'x' },
		{}
	);
	assert.deepEqual(plan.errors, []);
	assert.deepEqual(plan.env, {});
	assert.ok(plan.text.includes('\${RADARR_KEY}'));
	const frigate = planSourceEdit(
		SOURCES_YAML.replace('5000 }', '5000, href: https://cam.example }'),
		'frigate',
		{ url: 'http://10.0.0.2:5000', href: '' },
		{},
		{}
	);
	assert.ok(!frigate.text.includes('href'));
});

test('une clé enregistrée ne part pas vers une nouvelle adresse sans être ressaisie', () => {
	const env = { RADARR_KEY: 'secrete' };
	const moved = { url: 'https://ailleurs.example' };
	const plan = planSourceEdit(SOURCES_YAML, 'radarr', moved, env, {});
	assert.equal(plan.errors[0]?.field, 'key');
	assert.equal(plan.text, SOURCES_YAML, 'rien ne change');
	const test1 = resolveForTest(SOURCES_YAML, 'radarr', moved, env);
	assert.equal(test1.errors[0]?.field, 'key');
	// Ressaisie, elle passe. Un simple changement de chemin n'est pas un déménagement.
	assert.deepEqual(
		planSourceEdit(SOURCES_YAML, 'radarr', { ...moved, key: 'retapee' }, env, {}).errors,
		[]
	);
	assert.deepEqual(
		planSourceEdit(SOURCES_YAML, 'radarr', { url: 'http://10.0.0.1:7878/radarr' }, env, {}).errors,
		[]
	);
});

test("une référence \${…} n'entre pas par l'interface : elle ferait sortir une autre clé", () => {
	const env = { PVE_TOKEN: 'secret' };
	const url = 'http://pirate.example/\${PVE_TOKEN}';
	const plan = planSourceEdit(SOURCES_YAML, 'frigate', { url }, env, {});
	assert.equal(plan.errors[0]?.field, 'url');
	assert.equal(resolveForTest(SOURCES_YAML, 'frigate', { url }, env).errors[0]?.field, 'url');
	const list = planSourceEdit(
		SOURCES_YAML,
		'portainer',
		{ url: 'http://x.example', key: 'k', ignore: ['\${PVE_TOKEN}'] },
		env,
		{}
	);
	assert.equal(list.errors[0]?.field, 'ignore');
	const services = applyServices(SOURCES_YAML, [
		{ group: 'g', items: [{ name: 'A', href: 'http://x.example/\${PVE_TOKEN}' }] }
	]);
	assert.equal(services.errors[0]?.field, 'href');
	// Celle déjà écrite dans le fichier reste permise.
	const stored = SOURCES_YAML.replace('http://10.0.0.2:5000', '"${FRIGATE_URL}"');
	assert.deepEqual(
		planSourceEdit(stored, 'frigate', { url: '\${FRIGATE_URL}' }, { FRIGATE_URL: 'http://f' }, {})
			.errors,
		[]
	);
});

test("une variable imposée ou réservée ne s'écrit pas", () => {
	const imposed = planSourceEdit(
		SOURCES_YAML,
		'radarr',
		{ url: 'http://10.0.0.1:7878', key: 'x' },
		{},
		{ RADARR_KEY: 'docker' }
	);
	assert.equal(imposed.errors[0]?.field, 'key');
	const reserved = planSourceEdit(
		SOURCES_YAML.replace('\${RADARR_KEY}', '\${PREEMDESK_PASSWORD}'),
		'radarr',
		{ url: 'http://10.0.0.1:7878', key: 'x' },
		{},
		{}
	);
	assert.equal(reserved.errors[0]?.field, 'key');
});

test('un champ obligatoire vide et une source inconnue sont refusés', () => {
	assert.equal(
		planSourceEdit(SOURCES_YAML, 'radarr', { url: '' }, { RADARR_KEY: 'x' }, {}).errors[0]?.field,
		'url'
	);
	assert.equal(
		planSourceEdit(SOURCES_YAML, 'portainer', { url: 'http://x' }, {}, {}).errors[0]?.field,
		'key'
	);
	assert.equal(planSourceEdit(SOURCES_YAML, 'inconnue', {}, {}, {}).errors[0]?.field, 'id');
});

test('resolveForTest prend le secret enregistré quand le champ est vide', () => {
	const { values, errors } = resolveForTest(
		SOURCES_YAML,
		'radarr',
		{ url: 'http://10.0.0.1:7878' },
		{ RADARR_KEY: 'secrete' }
	);
	assert.deepEqual(errors, []);
	assert.equal(values.key, 'secrete');
});

test('removeSource retire la source et garde le reste', () => {
	const next = removeSource(SOURCES_YAML, 'radarr');
	assert.ok(!next.includes('radarr'));
	assert.ok(next.includes('sonarr'));
	assert.ok(next.includes('# ma config'));
});

test('setEnvValues garde le fichier et relit chaque valeur à l\u2019identique', () => {
	const text = '# clés\nA=1\n\n# fin\nB=2\n';
	const { text: next, errors } = setEnvValues(text, { A: 'neuf', C: 'ajout' });
	assert.deepEqual(errors, []);
	assert.ok(next.startsWith('# clés\nA=neuf\n'));
	assert.ok(next.includes('# fin\nB=2\n'));
	assert.equal(parseEnv(next).C, 'ajout');
	for (const value of ['a b', 'a#b', "l'ami", 'x"y', 'a=b!c', 'user@pam!tok=1-2', '$HOME']) {
		const result = setEnvValues('', { K: value });
		assert.deepEqual(result.errors, [], value);
		assert.equal(parseEnv(result.text).K, value);
	}
	assert.deepEqual(setEnvValues('', { K: 'a\'b"c`d' }).errors, ['K']);
});

const SERVICES_YAML = `services:
  - group: medias # mes médias
    items:
      - { name: Plex, mono: PX, href: https://plex.example, severity: critique } # le mien
      - { name: Sonarr, href: https://sonarr.example, ping: false }
  - group: infra
    items:
      - { name: Proxmox, href: https://pve.example }
serviceOrder: [Sonarr, Plex, Proxmox]
topology:
  nodes:
    - { id: a, kind: guest, name: A, status: "service:Plex" }
layouts:
  desktop: { columns: [1fr], widgets: [] }
`;

test('applyServices garde gravité et commentaires, suit un renommage', () => {
	const groups = describeServices(SERVICES_YAML);
	groups[0].items[0] = { was: 'Plex', name: 'Jellyfin', mono: 'JF', href: 'https://plex.example' };
	const { text, errors } = applyServices(SERVICES_YAML, /** @type {any} */ (groups));
	assert.deepEqual(errors, []);
	const after = describeServices(text);
	assert.equal(after[0].items[0].name, 'Jellyfin');
	assert.equal(after[0].items[0].severity, 'critique');
	assert.equal(after[0].items[1].ping, false);
	assert.ok(text.includes('# mes médias'));
	assert.ok(text.includes('[ Sonarr, Jellyfin, Proxmox ]'));
	assert.ok(text.includes('service:Jellyfin'));
	assert.ok(!text.includes('service:Plex'));
});

test('applyServices ajoute, déplace, retire, et supprime un groupe vide', () => {
	const groups = describeServices(SERVICES_YAML);
	const [proxmox] = groups[1].items;
	groups[1].items = [];
	groups[0].items.push(proxmox);
	groups.push({ group: 'maison', items: [{ name: 'Home', href: 'https://home.example' }] });
	groups[0].items = groups[0].items.filter((item) => item.name !== 'Sonarr');
	const { text, errors } = applyServices(SERVICES_YAML, groups);
	assert.deepEqual(errors, []);
	const after = describeServices(text);
	assert.deepEqual(
		after.map((g) => g.group),
		['medias', 'maison']
	);
	assert.deepEqual(
		after[0].items.map((i) => i.name),
		['Plex', 'Proxmox']
	);
	assert.ok(text.includes('[ Plex, Proxmox ]'), "un service retiré quitte l'ordre manuel");
});

test('deux services de même nom sont refusés', () => {
	const groups = [
		{
			group: 'g',
			items: [
				{ name: 'A', href: 'https://a.example' },
				{ name: 'A', href: 'https://b.example' }
			]
		}
	];
	assert.equal(applyServices(SERVICES_YAML, groups).errors[0]?.field, 'name');
});

test('le résultat d\u2019un test ne renvoie jamais le corps de la réponse', () => {
	assert.deepEqual(readProbe('sonarr', { status: 200, body: 'secret', ms: 12 }), {
		ok: true,
		message: 'connecté en 12 ms'
	});
	assert.equal(
		readProbe('sonarr', { status: 401, body: 'secret', ms: 1 }).message,
		'identifiants refusés'
	);
	assert.equal(readProbe('sonarr', { status: 500, body: 'secret', ms: 1 }).message, 'réponse 500');
	assert.equal(readProbe('qbittorrent', { status: 200, body: 'Fails.', ms: 1 }).ok, false);
	assert.equal(readProbe('qbittorrent', { status: 200, body: 'Ok.', ms: 1 }).ok, true);
	assert.equal(readProbeError({ code: 'ECONNREFUSED' }), 'connexion refusée');
	assert.equal(readProbeError({ code: 'DEPTH_ZERO_SELF_SIGNED_CERT' }), 'certificat refusé');
	assert.equal(readProbeError({ code: 'ETIMEDOUT' }), 'pas de réponse à temps');
	assert.equal(readProbeError(new Error('http://secret.example refuse')), 'connexion impossible');
});

test("le bandeau s'affiche par défaut, et se masque depuis l'adresse", () => {
	assert.equal(parseAppearance(new URLSearchParams('')).ticker, true);
	assert.equal(parseAppearance(new URLSearchParams('ticker=0')).ticker, false);
	// Le mode léger n'y touche pas : ce n'est pas lui qui décide de ce qui s'affiche.
	assert.equal(appliedAppearance({ ...DEFAULTS, lightMode: true }).ticker, true);
});

test('les traits du soleil restent dans leur zone et grossissent en descendant', () => {
	const bands = sunBands(100, 400, 10);
	assert.equal(bands.length, 10);
	assert.ok(bands.every((band) => band.y >= 100 && band.y + band.height <= 400.001));
	for (let i = 1; i < bands.length; i++) {
		assert.ok(bands[i].height > bands[i - 1].height, 'le vide s\u2019élargit');
		assert.ok(
			bands[i].y > bands[i - 1].y + bands[i - 1].height,
			'une tranche de lumière reste entre deux traits'
		);
	}
	// La tranche de lumière s'amincit d'un trait à l'autre.
	const light = bands.slice(1).map((band, i) => band.y - (bands[i].y + bands[i].height));
	for (let i = 1; i < light.length; i++) assert.ok(light[i] < light[i - 1]);
});

test('la taille du fond suit la fenêtre, avec un plafond de pixels', () => {
	assert.deepEqual(sceneSize(1920, 1080, 1), {
		pixelWidth: 1920,
		pixelHeight: 1080,
		logicalWidth: 1920
	});
	const dense = sceneSize(1600, 900, 2);
	assert.equal(dense.pixelWidth, 2560);
	assert.equal(dense.pixelHeight, 1440);
	const phone = sceneSize(375, 812, 3);
	assert.equal(phone.pixelWidth, 1125);
	assert.ok(phone.logicalWidth < 500, 'une scène étroite sur un téléphone');
	assert.equal(sceneSize(3840, 2160, 1).pixelWidth, 2560);
});

test('mix mélange deux couleurs', () => {
	assert.equal(mix('#000000', '#ffffff', 0), '#000000');
	assert.equal(mix('#000000', '#ffffff', 1), '#ffffff');
	assert.equal(mix('#102030', '#102030', 0.5), '#102030');
});

test('le fond rétro se dessine sur chaque thème et chaque largeur, à l\u2019identique', () => {
	/** Un faux contexte : il retient les appels, et refuse les valeurs qui trahiraient un calcul raté. */
	const fakeCanvas = () => {
		const calls = /** @type {string[]} */ ([]);
		const canvas = { width: 0, height: 0, calls, getContext: () => ctx };
		const ctx = new Proxy(
			{ canvas },
			{
				get(target, key) {
					if (key in target) return /** @type {any} */ (target)[key];
					if (key === 'createLinearGradient' || key === 'createRadialGradient') {
						return () => ({
							addColorStop(/** @type {number} */ at, /** @type {string} */ color) {
								assert.ok(at >= 0 && at <= 1, 'position de dégradé');
								assert.ok(!/NaN|undefined/.test(color), color);
							}
						});
					}
					return (/** @type {any[]} */ ...args) => {
						assert.ok(!args.some((arg) => Number.isNaN(arg)), String(key));
						calls.push(String(key));
					};
				},
				set(target, key, value) {
					assert.ok(!/NaN|undefined/.test(String(value)), String(key));
					/** @type {any} */ (target)[key] = value;
					return true;
				}
			}
		);
		return canvas;
	};
	for (const theme of Object.values(THEMES)) {
		const palette = { ...theme.retro, acc: theme.acc, sec: theme.sec };
		for (const logicalWidth of [499, 1920, 2580]) {
			const draw = () => {
				const canvas = fakeCanvas();
				canvas.width = 1920;
				canvas.height = 1080;
				drawRetroScene(canvas, { palette, logicalWidth, createCanvas: fakeCanvas });
				return canvas.calls;
			};
			const first = draw();
			assert.ok(first.length > 100, String(logicalWidth));
			assert.deepEqual(first, draw(), 'le même fond à chaque dessin');
		}
	}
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

test('le logo se lit en contours, creux compris', () => {
	const frame = parseOutline(FRAME);
	assert.equal(frame.length, 1);
	assert.deepEqual(frame[0][0], [-67, -34]);
	assert.deepEqual(frame[0].at(-1), [-67, 104]);
	assert.equal(LETTERS.length, 9);
	// P, R et D ont un creux : deux contours.
	assert.deepEqual(
		LETTERS.map((d) => parseOutline(d).length),
		[2, 2, 1, 1, 1, 2, 1, 1, 1]
	);
	const points = LETTERS.flatMap((d) => parseOutline(d).flat());
	assert.ok(points.every(([x, y]) => Number.isFinite(x) && y >= 0 && y <= 100));
});

test('les options de fond se lisent dans l\u2019adresse', () => {
	assert.equal(parseAppearance(new URLSearchParams('background=crt')).background, 'crt');
	// Le fond logo est retiré : dans l'adresse, il retombe sur le défaut.
	assert.equal(
		parseAppearance(new URLSearchParams('background=logo')).background,
		DEFAULTS.background
	);
	assert.equal(parseAppearance(new URLSearchParams('wallpaper=circuit')).wallpaper, 'circuit');
	assert.equal(
		parseAppearance(new URLSearchParams('wallpaper=inconnu')).wallpaper,
		DEFAULTS.wallpaper
	);
});

/** Fichiers d'essai : juste l'en-tête que lit `readImageInfo`. */
const wallpaperBytes = {
	/** @param {number} width @param {number} height @param {{ animated?: boolean }} [options] */
	png(width, height, { animated = false } = {}) {
		const u32 = (/** @type {number} */ n) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 0xff);
		/** @param {string} kind @param {number[]} data */
		const chunk = (kind, data) => [
			...u32(data.length),
			...[...kind].map((c) => c.charCodeAt(0)),
			...data,
			0,
			0,
			0,
			0
		];
		return new Uint8Array([
			...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
			...chunk('IHDR', [...u32(width), ...u32(height), 8, 6, 0, 0, 0]),
			...(animated ? chunk('acTL', [0, 0, 0, 2, 0, 0, 0, 0]) : []),
			...chunk('IDAT', [1, 2, 3])
		]);
	},
	/** @param {number} width @param {number} height */
	jpeg(width, height) {
		return new Uint8Array([
			...[0xff, 0xd8],
			...[0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0],
			...[0xff, 0xdb, 0x00, 0x04, 0, 0],
			...[0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3],
			...[1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1],
			...[0xff, 0xd9]
		]);
	},
	/** @param {'VP8 ' | 'VP8L' | 'VP8X'} kind @param {number} width @param {number} height @param {boolean} [animated] */
	webp(kind, width, height, animated = false) {
		const bytes = new Uint8Array(40);
		const text = (/** @type {string} */ s, /** @type {number} */ at) =>
			bytes.set(
				[...s].map((c) => c.charCodeAt(0)),
				at
			);
		text('RIFF', 0);
		text('WEBP', 8);
		text(kind, 12);
		if (kind === 'VP8 ') {
			bytes.set([0x9d, 0x01, 0x2a, width & 0xff, width >> 8, height & 0xff, height >> 8], 23);
		} else if (kind === 'VP8L') {
			const bits = (width - 1) | ((height - 1) << 14);
			bytes.set([0x2f, bits & 0xff, (bits >>> 8) & 0xff, (bits >>> 16) & 0xff, bits >>> 24], 20);
		} else {
			bytes[20] = animated ? 0x02 : 0;
			const [w, h] = [width - 1, height - 1];
			bytes.set([w & 0xff, (w >> 8) & 0xff, w >> 16, h & 0xff, (h >> 8) & 0xff, h >> 16], 24);
		}
		return bytes;
	}
};

test('un fond se reconnaît à son contenu, pas à son nom', () => {
	assert.deepEqual(readImageInfo(wallpaperBytes.png(3840, 2160)), {
		type: 'image/png',
		width: 3840,
		height: 2160,
		animated: false
	});
	assert.deepEqual(readImageInfo(wallpaperBytes.jpeg(5120, 1440)), {
		type: 'image/jpeg',
		width: 5120,
		height: 1440,
		animated: false
	});
	for (const kind of /** @type {const} */ (['VP8 ', 'VP8L', 'VP8X'])) {
		const info = readImageInfo(wallpaperBytes.webp(kind, 1920, 1080));
		assert.equal(info?.type, 'image/webp', kind);
		assert.equal(info?.width, 1920, kind);
		assert.equal(info?.height, 1080, kind);
	}
	const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
	assert.equal(readImageInfo(svg), null);
	assert.equal(readImageInfo(new TextEncoder().encode('GIF89a' + '\0'.repeat(40))), null);
	// Une signature seule ne suffit pas.
	assert.equal(readImageInfo(new Uint8Array([0xff, 0xd8, 0xff, 0x00])), null);
});

test('un fond trop lourd, trop grand, animé ou vide est refusé', () => {
	assert.equal(checkWallpaper(wallpaperBytes.png(2560, 1440)).error, null);
	assert.match(checkWallpaper(new Uint8Array()).error ?? '', /vide/);
	assert.match(checkWallpaper(wallpaperBytes.png(MAX_WALLPAPER_SIDE + 1, 9)).error ?? '', /grande/);
	assert.match(checkWallpaper(wallpaperBytes.png(0, 100)).error ?? '', /illisible/);
	assert.match(
		checkWallpaper(wallpaperBytes.png(800, 600, { animated: true })).error ?? '',
		/animée/
	);
	assert.match(checkWallpaper(wallpaperBytes.webp('VP8X', 800, 600, true)).error ?? '', /animée/);
	assert.match(
		checkWallpaper(new TextEncoder().encode('bonjour')).error ?? '',
		/JPEG, PNG ou WebP/
	);
	const heavy = new Uint8Array(MAX_WALLPAPER_BYTES + 1);
	heavy.set(wallpaperBytes.png(100, 100));
	assert.match(checkWallpaper(heavy).error ?? '', /lourde/);
});

test('le nom d\u2019un fond est assaini et ne sort jamais de son dossier', () => {
	assert.equal(
		sanitizeWallpaperName('Nuit à Néo-Tokyo (4K).PNG', 'png'),
		'nuit-a-neo-tokyo-4k.png'
	);
	assert.equal(sanitizeWallpaperName('../../etc/passwd', 'jpg'), 'passwd.jpg');
	assert.equal(sanitizeWallpaperName('C:\\Users\\moi\\fond.jpeg', 'jpg'), 'fond.jpg');
	assert.equal(sanitizeWallpaperName('photo.svg', 'webp'), 'photo.webp');
	assert.equal(sanitizeWallpaperName('…', 'png'), 'fond.png');
	assert.equal(sanitizeWallpaperName('', 'png'), 'fond.png');
	assert.ok(isWallpaperName(sanitizeWallpaperName('a'.repeat(300), 'jpg')));
	for (const name of [
		'../fond.jpg',
		'fond.JPG',
		'fond.svg',
		'Fond.jpg',
		'.jpg',
		'a--b.png',
		'x/fond.jpg'
	]) {
		assert.equal(isWallpaperName(name), false, name);
	}
	assert.equal(isWallpaperName('nuit-a-neo-tokyo-4k.png'), true);
	assert.equal(uniqueWallpaperName('ville.jpg', []), 'ville.jpg');
	assert.equal(uniqueWallpaperName('ville.jpg', ['ville.jpg', 'ville-2.jpg']), 'ville-3.jpg');
	const long = `${'a'.repeat(60)}.jpg`;
	assert.ok(isWallpaperName(uniqueWallpaperName(long, [long])));
	assert.equal(wallpaperType('ville.webp'), 'image/webp');
	assert.equal(wallpaperUrl('ville.jpg'), '/api/wallpapers/ville.jpg');
});

test('le fond image et son fichier se lisent dans l\u2019adresse et dans le YAML', () => {
	const query = parseAppearance(new URLSearchParams('background=custom&wallpaper=ville-2.jpg'));
	assert.equal(query.background, 'custom');
	assert.equal(query.wallpaper, 'ville-2.jpg');
	assert.equal(parseAppearance(new URLSearchParams('wallpaper=../.env')).wallpaper, '');
	assert.equal(parseAppearance(new URLSearchParams('wallpaper=')).wallpaper, '');
	assert.equal(
		appearanceQuery({ ...DEFAULTS, background: 'custom', wallpaper: 'a.png' }),
		'background=custom&wallpaper=a.png'
	);
	// Le mode léger repasse en noir ; l'image retenue reste dans les réglages.
	const light = appliedAppearance({
		...DEFAULTS,
		background: 'custom',
		wallpaper: 'a.png',
		lightMode: true
	});
	assert.equal(light.background, 'oled');
	assert.equal(light.wallpaper, 'a.png');

	const yaml = (/** @type {string} */ wallpaper) =>
		`appearance:\n  background: custom\n  wallpaper: ${wallpaper}\nlayouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n`;
	const valid = parseConfigText(yaml('ville.jpg'), {});
	assert.deepEqual(valid.errors, []);
	assert.equal(valid.config.appearance.wallpaper, 'ville.jpg');
	const invalid = parseConfigText(yaml('../secret.jpg'), {});
	assert.ok(invalid.errors.some((error) => error.key === 'appearance.wallpaper'));
	assert.ok(v.safeParse(EditsSchema, { revision: 1, appearance: { wallpaper: '' } }).success);
	assert.ok(!v.safeParse(EditsSchema, { revision: 1, appearance: { wallpaper: 'x.gif' } }).success);
});

test('à 100 %, les cartes deviennent opaques, sans flou', () => {
	const glass = cardVars({ ...DEFAULTS, background: 'retro', cards: 'glass', cardOpacity: 100 });
	assert.ok(glass.startsWith('--card-bg:#0e0c1a;--card-blur:none;'));
	const holo = cardVars({ ...DEFAULTS, background: 'retro', cards: 'holo', cardOpacity: 100 });
	assert.ok(holo.startsWith('--card-bg:#000;--card-blur:none;'));
	assert.ok(
		cardVars({ ...DEFAULTS, background: 'retro', cards: 'glass', cardOpacity: 95 }).includes(
			'blur(14px)'
		)
	);
	// Le verre monte sans à-coup jusqu'au plein : plus de saut entre 95 et 100 %.
	const alpha = (/** @type {number} */ pct) =>
		Number(
			cardVars({ ...DEFAULTS, background: 'retro', cards: 'glass', cardOpacity: pct }).match(
				/rgba\(14,12,26,([\d.]+)\)/
			)?.[1]
		);
	assert.equal(alpha(30), 0.24);
	assert.ok(alpha(95) >= 0.85 && alpha(99) >= 0.96);
	for (let pct = 31; pct < 100; pct += 1) assert.ok(alpha(pct) >= alpha(pct - 1));
});

test('un ancien choix de style du fond logo ne casse pas la config', () => {
	assert.equal(
		parseAppearance(new URLSearchParams('logoStyle=neon')).background,
		DEFAULTS.background
	);
	assert.ok(!('logoStyle' in DEFAULTS));
	// Les fonds retirés : logo devient rétro, l'horizon ville ou baie est toléré, sans effet.
	const { config, errors } = parseConfigText(
		'appearance:\n  background: logo\n  horizon: city\n  wallpaper: circuit\nlayouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n',
		{}
	);
	assert.deepEqual(errors, []);
	assert.equal(config?.appearance.background, 'retro');
	assert.equal(config?.appearance.wallpaper, 'circuit');
});

test('le titre et le badge se relaient selon des durées réglables, bornées', () => {
	const shown = parseAppearance(new URLSearchParams(''));
	assert.equal(shown.titleSeconds, 12);
	assert.equal(shown.badgeSeconds, 4);
	const custom = parseAppearance(new URLSearchParams('titleSeconds=30&badgeSeconds=0'));
	assert.equal(custom.titleSeconds, 30);
	// 0 : le badge ne revient plus, le titre reste seul.
	assert.equal(custom.badgeSeconds, 0);
	const wild = parseAppearance(new URLSearchParams('titleSeconds=1&badgeSeconds=900'));
	assert.equal(wild.titleSeconds, 4);
	assert.equal(wild.badgeSeconds, 30);
});

test('une erreur de config se lit sans connaître valibot, et ne recopie jamais la valeur', () => {
	const base = [
		'title: T',
		'providers:',
		'  proxmox: { url: "https://pve:8006", node: pve, token: "${PVE}" }',
		'appearance:',
		'  cardOpacity: 85',
		'layouts:',
		'  desktop:',
		'    columns: [1fr]',
		'    widgets:',
		'      - { type: node, col: 1 }',
		''
	].join('\n');
	const env = { PVE: 'jeton-secret' };
	/** @param {string} text @param {Record<string, string>} [vars] */
	const first = (text, vars = env) => parseConfigText(text, vars).errors[0];

	assert.deepEqual(parseConfigText(base, env).errors, []);
	const typo = first(base.replace('cardOpacity: 85', 'cardOpaciti: 85'));
	assert.equal(typo.line, 5);
	assert.equal(typo.message, 'clé inconnue. Vouliez-vous dire « cardOpacity » ?');
	assert.equal(
		first(base.replace('cardOpacity: 85', 'cardOpacity: 300')).message,
		'hors limites : attendu entre 30 et 100'
	);
	assert.equal(
		first(base.replace('cardOpacity: 85', 'cardOpacity: beaucoup')).message,
		'attendu un nombre, trouvé du texte'
	);
	assert.match(
		first(base.replace('cardOpacity: 85', 'background: retr')).message,
		/^choix inconnu : attendu oled, .*custom\. Vouliez-vous dire « retro » \?$/
	);
	assert.equal(first('title: T\n').message, 'clé obligatoire manquante');
	// « hote:8006 » passe pour une adresse aux yeux de valibot ; pas aux nôtres.
	assert.match(first(base.replace('https://pve:8006', 'pve:8006')).message, /http:\/\//);
	// Les messages écrits dans le schéma restent tels quels.
	assert.match(
		first(base.replace('cardOpacity: 85', 'wallpaper: "A B.JPG"')).message,
		/^fond inconnu/
	);

	// Variable absente : une seule erreur, pas une seconde « vide » qui n'apprendrait rien.
	const unset = parseConfigText(base, {}).errors;
	assert.equal(unset.length, 1);
	assert.match(unset[0].message, /PVE absente/);

	// Syntaxe : une phrase par ligne fautive, pas un code.
	assert.equal(
		first(base.replace('  cardOpacity', '\tcardOpacity')).message.startsWith('tabulation'),
		true
	);
	assert.equal(
		first(base.replace('title: T', 'title: a: b')).message.startsWith('deux-points'),
		true
	);

	// Une valeur fautive, peut-être un secret une fois interpolée, n'apparaît jamais.
	const leaky = base.replace('cardOpacity: 85', 'cardOpacity: "${PVE}"');
	assert.ok(
		parseConfigText(leaky, env).errors.every((error) => !error.message.includes('jeton-secret'))
	);
});

test("la suggestion ne retient qu'une vraie faute de frappe", () => {
	assert.equal(closest('cardOpaciti', ['cardOpacity', 'cards']), 'cardOpacity');
	assert.equal(closest('lava', ['oled', 'crt', 'neon', 'retro']), '');
	assert.equal(editDistance('node', 'nodes'), 1);
});

test('le décodage du titre et le rythme du bandeau et des comètes se règlent', () => {
	const shown = parseAppearance(new URLSearchParams(''));
	assert.equal(shown.decodeMs, 900);
	assert.equal(paceVars(shown), '--ticker-pace:1;--comet-pace:1');
	const custom = parseAppearance(
		new URLSearchParams('decodeMs=0&tickerSpeed=fast&cometSpeed=slow')
	);
	assert.equal(custom.decodeMs, 0);
	// Plus rapide, l'animation dure moins longtemps.
	assert.equal(paceVars(custom), '--ticker-pace:0.6;--comet-pace:1.6');
	assert.equal(parseAppearance(new URLSearchParams('tickerSpeed=turbo')).tickerSpeed, 'normal');
	assert.equal(parseAppearance(new URLSearchParams('decodeMs=99999')).decodeMs, 3000);
});

test("l'éditeur YAML refuse ce qui ferait sortir une clé de .env", () => {
	const before = [
		'title: Maison',
		'providers:',
		'  sonarr:',
		'    url: http://sonarr.lan:8989',
		'    key: ${SONARR_KEY}',
		''
	].join('\n');
	const env = { SONARR_KEY: 'cle-de-sonarr' };
	const keys = (/** @type {{ key: string }[]} */ list) => list.map(({ key }) => key);

	// Un commentaire, un titre, une référence retirée : rien à redire.
	assert.deepEqual(guardRawEdit(before, `# note\n${before.replace('Maison', 'Bureau')}`, env), []);
	assert.deepEqual(guardRawEdit(before, before.replace(/ {4}key.*\n/, ''), env), []);

	// Une référence déplacée afficherait la clé dans la page.
	const moved = guardRawEdit(before, before.replace('title: Maison', 'title: ${SONARR_KEY}'), env);
	assert.deepEqual(keys(moved), ['title']);
	assert.equal(moved[0].line, 1);

	// La même clé envoyée à une autre adresse.
	const elsewhere = guardRawEdit(before, before.replace('sonarr.lan', 'ailleurs.example'), env);
	assert.deepEqual(keys(elsewhere), ['providers.sonarr.url']);
	assert.equal(elsewhere[0].line, 4);
	// Changer de chemin sur la même machine est libre.
	assert.deepEqual(guardRawEdit(before, before.replace(':8989', ':8989/sonarr'), env), []);

	// Une clé en clair est refusée, et le message ne la recopie pas.
	const plain = guardRawEdit(before, before.replace('${SONARR_KEY}', 'abc123secret'), env);
	assert.deepEqual(keys(plain), ['providers.sonarr.key']);
	assert.ok(!JSON.stringify(plain).includes('abc123secret'));

	// Un YAML cassé ne révèle rien : la validation s'en charge.
	assert.deepEqual(guardRawEdit(before, 'providers: [', env), []);
});

test("un fichier qui contient une clé en clair n'est pas envoyé à l'éditeur", () => {
	const text =
		'providers:\n  proxmox:\n    url: https://pve:8006\n    node: pve\n    token: root@pam!x=1\n';
	const found = plainSecrets(text);
	assert.deepEqual(
		found.map(({ key, line }) => [key, line]),
		[['providers.proxmox.token', 5]]
	);
	assert.ok(!JSON.stringify(found).includes('root@pam'));
	assert.deepEqual(plainSecrets(text.replace('root@pam!x=1', '${PVE_TOKEN}')), []);
});

test("l'éditeur YAML retrouve la clé sous le curseur, en blocs comme entre accolades", () => {
	const text = [
		'appearance:',
		'  theme: signature   # commentaire',
		'providers:',
		'  sonarr: { url: http://h:8989, key: "${SONARR_KEY}" }',
		'layouts:',
		'  desktop:',
		'    widgets:',
		'      - { type: alerts, col: 3, options: { diskPercent: 90 } }',
		'      - type: node',
		'        col: 1',
		'  mobile:',
		'    widgets: [node, alerts]',
		''
	].join('\n');
	/** @param {string} needle @param {number} [shift] */
	const at = (needle, shift = 1) => pathAt(text, text.indexOf(needle) + shift)?.path.join('.');
	assert.equal(at('theme'), 'appearance.theme');
	assert.equal(at('signature'), 'appearance.theme');
	assert.equal(at('key:'), 'providers.sonarr.key');
	assert.equal(at('diskPercent'), 'layouts.desktop.widgets.*.options.diskPercent');
	assert.equal(at('col: 1'), 'layouts.desktop.widgets.*.col');
	assert.equal(at('alerts]'), 'layouts.mobile.widgets.*');
	assert.equal(pathAt(text, text.indexOf('commentaire') + 2), null);

	// En cours de frappe : la clé commencée et le bloc qui la contient.
	const typing = 'appearance:\n  theme: signature\n  car';
	assert.deepEqual(locate(typing, typing.length), {
		container: ['appearance'],
		slot: 'key',
		key: null,
		partial: 'car',
		from: typing.length - 3
	});
	const value = 'appearance:\n  theme: syn';
	assert.equal(locate(value, value.length).key, 'theme');
	assert.equal(locate(value, value.length).partial, 'syn');
});

test('chaque clé du schéma a sa description, avec bornes, choix et défaut', () => {
	/** @type {string[]} */
	const missing = [];
	/** @param {any} schema @param {string[]} path */
	const walk = (schema, path) => {
		let current = schema;
		while (current?.wrapped) current = current.wrapped;
		if (path.length && !describeKey(path)?.text) missing.push(path.join('.'));
		if (current?.entries) {
			for (const [key, child] of Object.entries(current.entries)) walk(child, [...path, key]);
		} else if (current?.type === 'array' && current.item?.entries) {
			for (const [key, child] of Object.entries(current.item.entries)) {
				walk(child, [...path, '*', key]);
			}
		}
	};
	walk(ConfigSchema, []);
	assert.deepEqual(missing, []);

	const opacity = describeKey(['appearance', 'cardOpacity']);
	assert.deepEqual(opacity?.range, [30, 100]);
	assert.equal(opacity?.fallback, '85');
	assert.ok(describeKey(['appearance', 'theme'])?.choices.includes('synthwave'));
	assert.ok(
		describeKey(['layouts', 'desks', '*', 'widgets', '*', 'type'])?.choices.includes('node')
	);
	assert.equal(describeKey(['providers', 'radarr', 'url'])?.text?.startsWith('Adresse'), true);
	assert.ok(
		keysAt(['layouts', 'desktop', 'widgets', '*', 'options']).some(({ key }) => key === 'cams')
	);
	assert.ok(!keysAt(['appearance']).some(({ key }) => key === 'logoStyle'));
});

test('chaque description vise une clé qui existe encore dans le schéma', () => {
	const orphans = documentedKeys().filter((name) => {
		const parts = name.split('.');
		// Les options de carte ne sont pas dans le schéma ; les clés communes aux sources se vérifient ailleurs.
		if (parts.includes('options') && parts.at(-1) !== 'options') return false;
		if (parts[0] === 'providers' && parts[1] === '*') return false;
		const path = parts[0] === 'layout' ? ['layouts', 'desks', '*', ...parts.slice(1)] : parts;
		return describeKey(path)?.kind === undefined;
	});
	assert.deepEqual(orphans, []);
});

test('plusieurs sources du même service, chacune sous son nom', () => {
	const providers = {
		proxmox: { url: 'https://a:8006', node: 'a', token: 'x' },
		sensors: { url: 'http://a:9100/metrics' },
		'pve-garage': { kind: 'proxmox', url: 'https://b:8006', node: 'b', token: 'y' },
		tautulli: { url: 'http://t', key: 'k' }
	};
	const instances = providerInstances(providers);
	assert.deepEqual(
		instances.map(({ name, kind }) => `${name}:${kind}`),
		['proxmox:proxmox', 'sensors:sensors', 'pve-garage:proxmox', 'tautulli:tautulli']
	);

	// Par défaut, la première source de chaque service ; une carte peut nommer la sienne.
	assert.equal(providersView(instances).proxmox.node, 'a');
	assert.equal(providersView(instances).sensors.url, 'http://a:9100/metrics');
	const garage = providersView(instances, ['pve-garage']);
	assert.equal(garage.proxmox.node, 'b');
	// Les sondes appartiennent au premier hyperviseur, pas au second.
	assert.equal(garage.sensors, undefined);
	assert.equal(garage.tautulli.url, 'http://t');

	// Une clé de données par carte : deux cartes nœud ne se confondent pas.
	assert.equal(dataKey('node'), 'node');
	assert.equal(dataKey('node', ['pve-garage']), 'node@pve-garage');
	assert.deepEqual(parseDataKey('counters@sonarr+radarr'), {
		type: 'counters',
		sources: ['sonarr', 'radarr']
	});
	assert.notEqual(slotKey({ type: 'node' }), slotKey({ type: 'node', sources: ['pve-garage'] }));

	// Ce qu'une carte ne peut pas lire.
	assert.equal(sourcesProblem('node', ['pve-garage'], instances), null);
	assert.match(String(sourcesProblem('node', ['proxmox', 'pve-garage'], instances)), /une seule/);
	assert.match(String(sourcesProblem('node', ['tautulli'], instances)), /ne convient pas/);
	assert.match(String(sourcesProblem('node', ['nas'], instances)), /source inconnue : nas/);
	assert.match(String(sourcesProblem('services', ['proxmox'], instances)), /toutes les sources/);
});

test('une carte qui nomme une source absente est signalée à sa ligne', () => {
	const config = {
		providers: { proxmox: { url: 'https://a', node: 'a', token: 'x' } },
		layouts: {
			desktop: { columns: ['1fr'], widgets: [{ type: 'node', col: 1, sources: ['nas'] }] },
			desks: [{ name: 'B', columns: ['1fr'], widgets: [{ type: 'guests', col: 1 }] }]
		}
	};
	assert.deepEqual(cardSourceErrors(config), [
		{
			path: ['layouts', 'desktop', 'widgets', 0, 'sources'],
			message: 'source inconnue : nas (à déclarer sous providers)'
		}
	]);
});

test("l'éditeur YAML garde aussi les clés des sources nommées", () => {
	const before = [
		'providers:',
		'  pve-garage: { kind: proxmox, url: https://b:8006, node: b, token: "${PVE2_TOKEN}" }',
		''
	].join('\n');
	const env = { PVE2_TOKEN: 'secret' };
	const plain = plainSecrets(before.replace('"${PVE2_TOKEN}"', 'root@pam!x=1'));
	assert.deepEqual(
		plain.map(({ key }) => key),
		['providers.pve-garage.token']
	);
	assert.ok(!JSON.stringify(plain).includes('root@pam'));
	const moved = guardRawEdit(
		before,
		before.replace('https://b:8006', 'https://ailleurs:8006'),
		env
	);
	assert.deepEqual(
		moved.map(({ key }) => key),
		['providers.pve-garage.url']
	);
	// Recopier une référence sous un nouveau nom la ferait partir ailleurs.
	const copied = guardRawEdit(
		before,
		`${before}  pve-autre: { kind: proxmox, url: https://c:8006, node: c, token: "\${PVE2_TOKEN}" }\n`,
		env
	);
	assert.deepEqual(
		copied.map(({ key }) => key),
		['providers.pve-autre.token']
	);
});

test('le mode édition retrouve chaque carte par ses sources, sans les écrire', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    columns: [1fr]',
		'    widgets:',
		'      - { type: node, col: 1 } # par défaut',
		'      - { type: node, col: 1, sources: [pve-bis], refresh: 7 } # la seconde',
		''
	].join('\n');
	const out = applyEdits(text, {
		layouts: {
			desktop: {
				columns: ['1fr', '1fr'],
				widgets: [
					{ type: 'node', col: 2, sources: ['pve-bis'] },
					{ type: 'node', col: 1 }
				]
			}
		}
	});
	const lines = out.split('\n').filter((line) => line.includes('type: node'));
	assert.match(lines[0], /col: 2, sources: \[ pve-bis \], refresh: 7 }.*la seconde/);
	assert.match(lines[1], /col: 1 }.*par défaut/);
});

test('Jellyfin : flux en cours et derniers vus dans la forme commune', () => {
	assert.deepEqual(jellyfinHeaders('ab"c'), { Authorization: 'MediaBrowser Token="abc"' });
	const sessions = [
		{ Id: 'idle', UserName: 'bob' },
		{
			Id: 's1',
			UserName: 'alice',
			DeviceName: 'Salon',
			NowPlayingItem: {
				Type: 'Episode',
				Name: 'Pilote',
				SeriesName: 'Série',
				SeriesId: 'serie',
				SeriesPrimaryImageTag: 'tag',
				RunTimeTicks: 1000
			},
			PlayState: { PositionTicks: 250, IsPaused: true, PlayMethod: 'Transcode' }
		}
	];
	assert.deepEqual(mapJellyfinSessions(sessions, 'jellyfin'), [
		{
			id: 'jellyfin:jellyfin:s1',
			title: 'Série - Pilote',
			user: 'alice',
			state: 'paused',
			progress: 25,
			decision: 'transcode',
			player: 'Salon',
			poster: true,
			source: 'jellyfin'
		}
	]);
	// Sans durée connue, pas de NaN.
	const [noLength] = mapJellyfinSessions(
		[{ Id: 'x', NowPlayingItem: { Type: 'Movie', Name: 'Film' }, PlayState: {} }],
		'jf'
	);
	assert.equal(noLength.progress, 0);
	assert.equal(noLength.decision, 'direct');
	assert.equal(jellyfinTitle(undefined), '—');

	const recent = mapJellyfinHistory(
		[
			{ Type: 'SessionStarted', ItemId: 'zz', UserId: 'u1', Date: '2026-11-07T10:00:00Z' },
			{ Type: 'VideoPlaybackStopped', ItemId: 'm1', UserId: 'u1', Date: '2026-11-07T09:00:00Z' }
		],
		{ m1: { Type: 'Movie', Name: 'Film' } },
		{ u1: 'alice' },
		5
	);
	assert.deepEqual(recent, [
		{
			title: 'Film',
			user: 'alice',
			at: Date.parse('2026-11-07T09:00:00Z') / 1000,
			source: 'jellyfin'
		}
	]);
});

test('la lecture en cours réunit Plex et Jellyfin dans une seule carte', () => {
	const plex = mapPlex(
		{
			sessions: [
				{ session_key: '1', full_title: 'Film', user: 'bob', transcode_decision: 'transcode' }
			],
			lan_bandwidth: 8000
		},
		[],
		[{ full_title: 'Vieux', user: 'bob', stopped: 100 }]
	);
	const jelly = {
		source: 'jellyfin',
		streams: [{ id: 'jellyfin:jf:s', title: 'Épisode', decision: 'direct', source: 'jellyfin' }],
		recent: [{ title: 'Récent', user: 'alice', at: 200, source: 'jellyfin' }]
	};
	const merged = mergeNowPlaying([plex, jelly], [], 5);
	assert.equal(merged.label, 'LECTURE');
	assert.equal(merged.mixed, true);
	assert.equal(merged.source, 'tautulli · jellyfin');
	assert.deepEqual(mergeNowPlaying([{ ...jelly, href: 'http://j.lan' }, plex], [], 5).origins, [
		{ name: 'jellyfin', href: 'http://j.lan' },
		{ name: 'tautulli', href: null }
	]);
	assert.deepEqual(
		merged.streams.map((stream) => stream.source),
		['plex', 'jellyfin']
	);
	// Le plus récent d'abord, quel que soit le lecteur.
	assert.deepEqual(
		merged.recent.map((item) => item.title),
		['Récent', 'Vieux']
	);
	assert.equal(merged.idle, 'idle · 1 transcodage');
	assert.equal(merged.bandwidth.lan, 1000000);
	// Un lecteur seul garde son nom.
	assert.equal(mergeNowPlaying([jelly], [], 5).label, 'JELLYFIN');
	assert.equal(mergeNowPlaying([plex], [], 5).label, 'PLEX');
	assert.equal(mergeNowPlaying([plex], [], 5).mixed, false);
});

test("une seconde source du même service s'ajoute depuis l'interface, avec sa propre variable", () => {
	const text = 'providers:\n  proxmox: { url: https://a:8006, node: a, token: "${PVE_TOKEN}" }\n';
	const env = { PVE_TOKEN: 'x' };
	const plan = planSourceEdit(
		text,
		'pve-garage',
		{ url: 'https://b:8006', node: 'b', token: 'secret-b' },
		env,
		{},
		'proxmox'
	);
	assert.deepEqual(plan.errors, []);
	assert.deepEqual(plan.env, { PVE_GARAGE_TOKEN: 'secret-b' });
	assert.match(plan.text, /pve-garage:/);
	assert.match(plan.text, /kind: proxmox/);
	assert.match(plan.text, /\$\{PVE_GARAGE_TOKEN\}/);
	assert.ok(!plan.text.includes('secret-b'));

	// Le nom d'une source déjà prise par un autre service est refusé.
	const clash = planSourceEdit(text, 'proxmox', { url: 'http://x', key: 'k' }, env, {}, 'sonarr');
	assert.match(clash.errors[0].message, /déjà une autre source/);

	// La liste de l'onglet API : les sources du fichier sous leur nom, puis le reste du catalogue.
	const states = describeSources(plan.text, { ...env, PVE_GARAGE_TOKEN: 'secret-b' }, {});
	const garage = states.find((state) => state.id === 'pve-garage');
	assert.equal(garage?.kind, 'proxmox');
	assert.equal(garage?.configured, true);
	assert.deepEqual(garage?.secrets.token, { set: true, env: 'PVE_GARAGE_TOKEN', locked: false });
	assert.ok(states.some((state) => state.id === 'jellyfin' && !state.configured));
	assert.ok(!JSON.stringify(states).includes('secret-b'));
});

test("les températures du nœud couvrent l'heure, une case par minute, quel que soit le rythme", () => {
	const history = createMinuteHistory(60);
	const start = Date.UTC(2026, 10, 7, 12, 0, 10);
	// Trois relevés dans la même minute : le dernier compte.
	history.add(start, 50, 40);
	history.add(start + 5000, 52, 41);
	let last = history.add(start + 20000, 55, 42);
	assert.equal(last.first.length, 60);
	assert.equal(last.first.at(-1), 55);
	assert.equal(last.second.at(-1), 42);
	assert.equal(last.first.filter((value) => value !== null).length, 1);
	// Dix minutes sans relevé restent vides, rien n'est inventé.
	last = history.add(start + 10 * 60000, 60, 43);
	assert.equal(last.first.at(-1), 60);
	assert.equal(last.first.at(-11), 55);
	assert.deepEqual(last.first.slice(-10, -1), Array(9).fill(null));
	// Au-delà de l'heure, la vieille minute sort.
	last = history.add(start + 70 * 60000, 61, 44);
	assert.equal(last.first.filter((value) => value !== null).length, 1);
});

test('la petite courbe saute les valeurs manquantes au lieu de tomber à zéro', () => {
	const { line, area } = sparkPoints([null, null, 40, 50, null, 60], 100);
	// Trois points seulement, placés à leur rang : x = 40, 60, 100.
	assert.equal(line.split(' ').length, 3);
	assert.ok(line.startsWith('40.0,'));
	assert.ok(line.includes(' 60.0,'));
	assert.ok(line.endsWith(' 100.0,10.0'));
	assert.ok(area.startsWith('40.0,100 '));
	assert.ok(area.endsWith(' 100.0,100'));
	assert.deepEqual(sparkPoints([null, 5, null], 100), { line: '', area: '' });
});

test('filtrage DNS : AdGuard et Pi-hole additionnés dans la carte réseau', () => {
	const pihole = mapPihole(
		{ queries: { total: 300, blocked: 30 } },
		{ blocking: 'enabled' },
		{ version: { core: { local: { version: 'v6.1' } } } }
	);
	assert.equal(pihole.protection, true);
	assert.equal(pihole.version, 'v6.1');
	const adguard = mapAdguard(
		{ num_dns_queries: 100, num_blocked_filtering: 20, avg_processing_time: 0.03 },
		{ running: true, protection_enabled: true, version: 'v0.107' }
	);
	const net = mapNetwork({ hasTunnel: false, filters: [adguard, pihole] });
	assert.deepEqual(
		net.stats.map((stat) => stat.value),
		['400', '12.5%', '30 ms']
	);
	assert.deepEqual(
		net.checks.map((check) => check.name),
		['AdGuard', 'Protection AdGuard', 'Pi-hole', 'Protection Pi-hole']
	);
	assert.equal(net.state, 'secure');
	assert.equal(net.metrics['pihole.blocked'], '10.0% bloquées');
	assert.equal(net.metrics['dns.queries'], '400 req');
	// Seul, un filtre garde « Protection DNS » ; injoignable, il passe en défaut sans NaN.
	const lone = mapNetwork({
		hasTunnel: false,
		filters: [mapPihole(undefined, undefined, undefined)]
	});
	assert.equal(lone.checks[1].name, 'Protection DNS');
	assert.equal(lone.state, 'dégradé');
	assert.deepEqual(
		lone.stats.map((stat) => stat.value),
		['—', '—', '—']
	);
	assert.ok(!JSON.stringify(lone).includes('NaN'));
	// Masquer « adguard », comme avant, masque la ligne DNS du journal.
	assert.deepEqual(visibleLines([{ text: '[dns] dns 24h 400' }], 'adguard'), []);
});

test('Pi-hole : une seule session, rouverte une fois quand elle expire', async () => {
	forgetSessions();
	/** @type {string[]} */
	const calls = [];
	let sessions = 0;
	let expired = false;
	/** @param {string} url @param {any} [options] */
	const request = async (url, options = {}) => {
		const path = new URL(url).pathname;
		calls.push(`${options.method ?? 'GET'} ${path}`);
		if (path === '/api/auth') {
			sessions += 1;
			return {
				status: 200,
				body: JSON.stringify({ session: { valid: true, sid: `s${sessions}` } })
			};
		}
		if (expired && options.headers?.['X-FTL-SID'] === 's1') return { status: 401, body: '{}' };
		const bodies = {
			'/api/stats/summary': { queries: { total: 10, blocked: 2 } },
			'/api/dns/blocking': { blocking: 'enabled' },
			'/api/info/version': { version: {} }
		};
		return { status: 200, body: JSON.stringify(/** @type {any} */ (bodies)[path] ?? {}) };
	};
	const read = createPihole(
		{ url: 'http://pihole.test', key: 'app' },
		/** @type {any} */ (request)
	);
	const first = await read();
	assert.equal(first.queries, 10);
	await read();
	assert.equal(sessions, 1);
	// Un autre adaptateur pour la même source (config rechargée, carte qui nomme ses sources,
	// rechargement à chaud) reprend la même session au lieu d'en ouvrir une.
	const reloaded = createPihole(
		{ url: 'http://pihole.test', key: 'app' },
		/** @type {any} */ (request)
	);
	await Promise.all([reloaded(), read()]);
	assert.equal(sessions, 1);
	expired = true;
	const after = await read();
	assert.equal(after.blocked, 2);
	assert.equal(sessions, 2);
	assert.equal(calls.filter((call) => call === 'POST /api/auth').length, 2);
});

test('Unraid : nœud, stockage et invités dans les formes de Proxmox', () => {
	const data = {
		info: {
			os: { hostname: 'nas', uptime: '2026-11-01T00:00:00Z' },
			cpu: { cores: 4, threads: 4, packages: { temp: [48] } },
			versions: { core: { unraid: '7.3.2' } }
		},
		metrics: {
			cpu: { percentTotal: 1.6 },
			// `used` compte le cache : c'est le pourcentage qui fait foi.
			memory: {
				total: 4 * 1024 ** 3,
				used: 3.9 * 1024 ** 3,
				percentTotal: 30,
				swapTotal: 0,
				swapUsed: 0
			},
			network: [
				{ name: 'lo', rxSec: 0, txSec: 0, operstate: 'unknown' },
				{ name: 'br0', rxSec: 2048, txSec: 1024, operstate: 'up' }
			]
		},
		array: {
			state: 'STARTED',
			capacity: { kilobytes: { free: '1000', used: '3000', total: '4000' } },
			disks: [
				{ name: 'disk1', fsSize: 3000, fsUsed: 2900, temp: 35, status: 'DISK_OK', numErrors: 0 },
				{ name: 'disk2', fsSize: 1000, fsUsed: 100, temp: 41, status: 'DISK_DSBL', numErrors: 0 }
			],
			parities: [{ name: 'parity', temp: 38, status: 'DISK_OK' }],
			caches: []
		},
		vms: { domains: [{ name: 'Ubuntu', state: 'SHUTOFF' }] },
		docker: { containers: [{ names: ['/files'], state: 'RUNNING' }] }
	};
	const node = mapUnraidNode(data, undefined, Date.parse('2026-11-03T06:00:00Z'));
	assert.equal(node.name, 'NAS');
	assert.equal(node.spec, '4c/4t · 4 Go · Unraid 7.3.2');
	assert.equal(node.uptime, '2j 06h');
	assert.equal(node.ram, 30);
	// La RAM est dans l'anneau, avec ses gigaoctets : pas de barre en double.
	assert.deepEqual(
		node.metrics.map((metric) => metric.label),
		['cpu temp']
	);
	assert.equal(node.ramDetail, '1.2/4 G');
	assert.equal(node.net, '↓ 2.0 Ko/s · ↑ 1.0 Ko/s');
	assert.ok(!JSON.stringify(node).includes('NaN'));
	// Une mesure par disque, parité d'abord, chacune avec sa courbe.
	assert.deepEqual(
		node.disks.map((disk) => `${disk.label} ${disk.value}`),
		['parity 38 °C', 'disk1 35 °C', 'disk2 41 °C']
	);
	assert.equal(
		node.disks.some((disk) => disk.warn),
		false
	);

	const storage = mapUnraidStorage(data);
	assert.deepEqual(
		storage.volumes.map((volume) => volume.name),
		['array', 'disk1', 'disk2']
	);
	assert.equal(storage.volumes[0].pct, 75);
	// Plein à 97 % : en alerte ; désactivé : en alerte aussi, même presque vide.
	assert.equal(storage.volumes[1].alert, true);
	assert.equal(storage.volumes[2].alert, true);
	assert.equal(storage.note, 'started · 2 disques · parité ok');

	const guests = mapUnraidGuests(data, 'http://nas');
	assert.deepEqual(
		guests.guests.map((guest) => `${guest.kind} ${guest.name} ${guest.status}`),
		['VM Ubuntu stopped', 'Docker files running']
	);
	assert.equal(guests.guests[0].cpu, null);
	assert.ok(!JSON.stringify(mapUnraidNode(undefined)).includes('NaN'));
	assert.deepEqual(mapUnraidStorage(undefined).volumes.length, 1);
});

test('Le menu de source d’une carte : les choix, puis l’écriture pour cette carte seule', () => {
	const instances = [
		{ name: 'proxmox', kind: 'proxmox' },
		{ name: 'unraid', kind: 'unraid' },
		{ name: 'tautulli', kind: 'tautulli' }
	];
	assert.deepEqual(
		sourceChoices('storage', instances).map((choice) => choice.name),
		['proxmox', 'unraid']
	);
	// Une carte qui réunit ses services n'a rien à choisir.
	assert.deepEqual(sourceChoices('plex-now', instances), []);

	const text = [
		'layouts:',
		'  desktop:',
		'    columns: [1fr]',
		'    widgets:',
		'      - { type: node, col: 1 } # le nœud',
		'      - { type: storage, col: 1, sources: [unraid] }',
		'  desks:',
		'    - id: reseau',
		'      name: RÉSEAU',
		'      columns: [1fr]',
		'      widgets:',
		'        - { type: storage, col: 1 }',
		''
	].join('\n');
	/** @type {import('#lib/config/write.js').CardSourcesEdit} */
	const edit = { desk: 'main', layout: 'desktop', index: 0, type: 'node', sources: ['unraid'] };
	const chosen = applyEdits(text, { cardSources: /** @type {any} */ (edit) });
	assert.match(chosen, /- \{ type: node, col: 1, sources: \[ unraid \] \} # le nœud/);
	assert.match(chosen, /type: storage, col: 1, sources: \[ unraid \]/);
	// Un autre desk, par son identifiant.
	assert.match(
		applyEdits(text, {
			cardSources: {
				desk: 'reseau',
				layout: 'desktop',
				index: 0,
				type: 'storage',
				sources: ['unraid']
			}
		}),
		/- \{ type: storage, col: 1, sources: \[ unraid \] \}\n$/
	);
	// La carte a bougé : rien n'est écrit.
	assert.throws(() => applyEdits(text, { cardSources: { ...edit, index: 1 } }), EditRefused);
	// Deux cartes Stockage sur la même source se confondraient.
	assert.throws(
		() =>
			applyEdits(text.replace('type: node, col: 1', 'type: storage, col: 1'), {
				cardSources: { ...edit, type: 'storage' }
			}),
		EditRefused
	);
});

test('historique par minute : autant de séries que de noms, une minute absente reste vide', () => {
	const history = createMinuteHistory(3);
	const minute = 60_000;
	history.record(0, { cpu: 50, 'disk:a': 30 });
	const series = history.record(2 * minute, { cpu: 52, 'disk:b': 40 });
	assert.deepEqual(series.cpu, [50, null, 52]);
	assert.deepEqual(series['disk:a'], [30, null, null]);
	assert.deepEqual(series['disk:b'], [null, null, 40]);
	assert.equal(formatShare(1.2 * 1024 ** 3, 4 * 1024 ** 3), '1.2/4 G');
	assert.equal(formatShare(512 * 1024 ** 2, 4 * 1024 ** 3), '512 M/4 G');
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

test('plateau : le YAML passe des colonnes au plateau, à la place des colonnes et sans leurs champs', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    name: DESK',
		'    columns: [24rem, 1fr] # deux colonnes',
		'    widgets:',
		'      - { type: node, col: 1, height: 12 }',
		'      - { type: alerts, col: 2, options: { diskPercent: 80 } }',
		''
	].join('\n');
	const next = applyEdits(text, {
		layouts: {
			desktop: {
				name: 'DESK',
				plateau: { cols: 78, rows: 39, guides: [16] },
				widgets: [
					{ type: 'node', x: 0, y: 0, w: 16, h: 12 },
					{ type: 'alerts', x: 16, y: 0, w: 20, h: 8 }
				]
			}
		}
	});
	assert.match(next, /name: DESK\n {4}plateau: \{ cols: 78, rows: 39, guides: \[ 16 \] \}/);
	assert.doesNotMatch(next, /columns|col:|height:/);
	assert.match(next, /- \{ type: node, x: 0, y: 0, w: 16, h: 12 \}/);
	// Les réglages de la carte la suivent.
	assert.match(next, /type: alerts, options: \{ diskPercent: 80 \}, x: 16, y: 0, w: 20, h: 8/);
	assert.equal(
		layoutProblem({ plateau: { cols: 1, rows: 1 }, widgets: [{ x: 0 }] }),
		'carte 1 : sur un plateau, chaque carte demande x, y, w et h'
	);
	assert.equal(layoutProblem({ columns: ['1fr'], widgets: [{ col: 1 }] }), null);
	assert.match(String(layoutProblem({ widgets: [] })), /columns ou plateau/);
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
	const { cards, guides } = plateauFromColumns(
		columns,
		['24rem', '1fr', '26rem'],
		size,
		(t) => t === 'cameras'
	);
	assert.deepEqual(guides, [16, 62]);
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

test('téléchargements : en cours, bloqués, derniers terminés', () => {
	const now = 1000 * 86400;
	const waiting = [
		{
			hash: 'a',
			name: 'Lent',
			state: 'downloading',
			progress: 0.5,
			dlspeed: 10,
			eta: 60,
			added_on: 1
		},
		{
			hash: 'b',
			name: 'Vif',
			state: 'forcedDL',
			progress: 0.1,
			dlspeed: 90,
			eta: 8640000,
			added_on: 1
		},
		{
			hash: 'c',
			name: 'Récent',
			state: 'stalledDL',
			progress: 0.2,
			last_activity: now - 86400,
			added_on: 1
		},
		{
			hash: 'd',
			name: 'Ancien',
			state: 'stalledDL',
			progress: 0.3,
			last_activity: now - 40 * 86400,
			added_on: 1
		},
		{
			hash: 'e',
			name: 'Cassé',
			state: 'error',
			progress: 0.4,
			last_activity: -1,
			added_on: now - 86400 * 2
		},
		{ hash: 'f', name: 'En file', state: 'queuedDL', progress: 0, added_on: 1 },
		// Présent dans deux filtres de qBittorrent : compté une seule fois.
		{
			hash: 'e',
			name: 'Cassé',
			state: 'error',
			progress: 0.4,
			last_activity: -1,
			added_on: now - 86400 * 2
		}
	];
	const finished = Array.from({ length: 7 }, (_, i) => ({
		hash: `t${i}`,
		name: `T${i}`,
		size: 10,
		completion_on: now - i * 3600
	}));
	const result = mapDownloads(waiting, [...finished, { hash: 'x', completion_on: -1 }], 30, now);
	assert.deepEqual(
		result.active.map((item) => item.name),
		['Vif', 'Lent']
	);
	assert.equal(result.active[0].eta, null);
	assert.equal(result.active[1].eta, 60);
	assert.deepEqual(
		result.stalled.map((item) => item.name),
		['Ancien', 'Cassé', 'Récent']
	);
	assert.deepEqual(
		result.stalled.map((item) => item.old),
		[true, false, false]
	);
	assert.equal(result.stalled[1].broken, true);
	assert.equal(result.stalledCount, 3);
	assert.deepEqual(
		result.done.map((item) => item.name),
		['T0', 'T1', 'T2', 'T3', 'T4']
	);
	assert.equal(result.done[1].agoMs, 3600000);
	assert.equal(mapDownloads([], finished, 30, now, { count: 2 }).done.length, 2);
	assert.equal(mapDownloads([], finished, 30, now, { count: 20 }).done.length, 7);
	// Une catégorie masquée libère ses rangs ; ne compte que ce qui reste.
	const sorted = [
		{ hash: '1', name: 'Doublon', category: 'cross-seed-link', size: 1, completion_on: now },
		{ hash: '2', name: 'Film', category: 'radarr', size: 1, completion_on: now - 10 },
		{ hash: '3', name: 'Sans', size: 1, completion_on: now - 20 }
	];
	assert.deepEqual(
		mapDownloads([], sorted, 30, now, { hidden: ['cross-seed-link'] }).done.map(
			(item) => item.name
		),
		['Film', 'Sans']
	);
	assert.deepEqual(
		mapDownloads([], sorted, 30, now, { hidden: [''] }).done.map((item) => item.name),
		['Doublon', 'Film']
	);
	const yaml =
		'providers:\n  qbittorrent: { url: http://q, login: a }\n  sonarr: { url: http://s, key: k }\nlayouts:\n  desktop: { columns: [1fr], widgets: [] }\n';
	const hiding = { source: 'qbittorrent', categories: ['cross-seed-link', 'a b'] };
	const written = applyEdits(yaml, { downloadsDone: hiding });
	assert.match(written, /hideCategories:|hideCategories/);
	assert.doesNotMatch(
		applyEdits(written, { downloadsDone: { source: 'qbittorrent', categories: [] } }),
		/hideCategories/
	);
	assert.throws(
		() => applyEdits(yaml, { downloadsDone: { source: 'sonarr', categories: ['x'] } }),
		/n.existe plus/
	);
	assert.equal(
		v.safeParse(EditsSchema, { revision: 1, downloadsDone: { source: '../x', categories: [] } })
			.success,
		false
	);
});

test('téléchargements : le nombre de derniers terminés', () => {
	const yaml =
		'providers:\n  qbittorrent: { url: http://q, login: a }\nlayouts:\n  desktop: { columns: [1fr], widgets: [] }\n';
	const edit = (/** @type {number} */ count) => ({
		downloadsDone: { source: 'qbittorrent', count }
	});
	const ten = applyEdits(yaml, edit(10));
	assert.match(ten, /doneCount: 10/);
	// 5 est le défaut : rien à écrire, et rien ne change aux catégories.
	assert.doesNotMatch(applyEdits(ten, edit(5)), /doneCount/);
	for (const [count, ok] of [
		[1, true],
		[20, true],
		[0, false],
		[21, false],
		[2.5, false]
	]) {
		const parsed = v.safeParse(EditsSchema, {
			revision: 1,
			downloadsDone: { source: 'qbittorrent', count }
		});
		assert.equal(parsed.success, ok, String(count));
	}
});

test('notes : un fichier reste dans son dossier', () => {
	for (const good of ['notes.md', 'Courses.MD', 'Projets/Maison.md', 'a b/é.md']) {
		assert.equal(isNoteFile(good), true, good);
	}
	for (const bad of [
		'../x.md',
		'a/../../x.md',
		'/etc/x.md',
		'C:/x.md',
		'a\\b.md',
		'x.txt',
		'.md/..',
		12,
		undefined
	]) {
		assert.equal(isNoteFile(bad), false, String(bad));
	}
	const config = {
		layouts: {
			desktop: { widgets: [{ type: 'notes', options: { file: 'A.md' } }, { type: 'node' }] },
			desks: [
				{
					widgets: [{ type: 'notes', options: { file: '../hors.md' } }],
					screens: [{ widgets: [{ type: 'notes', options: { file: 'B.md' } }] }]
				}
			]
		}
	};
	assert.deepEqual(noteFilesOf(config), ['notes.md', 'A.md', 'B.md']);
	assert.equal(noteTitle('notes.md'), 'notes');
	assert.equal(noteTitle('Projets/Maison.md'), 'Maison');
});

test('notes : le Markdown devient des blocs, jamais du HTML', () => {
	const text = [
		'---',
		'tags: [a]',
		'---',
		'# Titre',
		'',
		'- [ ] à faire',
		'  - [x] **fait**',
		'- simple',
		'1. un',
		'> citation',
		'ligne une',
		'ligne deux',
		'```',
		'# pas un titre',
		'```',
		'---'
	].join('\n');
	const blocks = /** @type {any[]} */ (parseNote(text));
	assert.deepEqual(
		blocks.map((block) => block.type),
		['heading', 'task', 'task', 'item', 'item', 'quote', 'paragraph', 'code', 'rule']
	);
	assert.equal(blocks[1].line, 5);
	assert.deepEqual([blocks[2].checked, blocks[2].depth], [true, 1]);
	assert.equal(blocks[4].mark, '1.');
	assert.equal(blocks[6].parts[0].v, 'ligne une ligne deux');
	assert.equal(blocks[7].text, '# pas un titre');
	assert.deepEqual(
		parseInline('**g** et *i* et `c`').map((part) => part.t),
		['bold', 'text', 'italic', 'text', 'code']
	);
	assert.deepEqual(parseInline('[[Page|Alias]]'), [{ t: 'wiki', v: 'Alias' }]);
	assert.deepEqual(parseInline('[a](https://x.org)'), [
		{ t: 'link', v: 'a', href: 'https://x.org' }
	]);
	// Seul http(s) fait un lien.
	assert.deepEqual(parseInline('[a](javascript:alert)'), [
		{ t: 'text', v: '[a](javascript:alert)' }
	]);
	assert.deepEqual(parseInline('<b>x</b>'), [{ t: 'text', v: '<b>x</b>' }]);
	// La ponctuation reste dans la phrase.
	assert.deepEqual(parseInline('voir https://x.org.'), [
		{ t: 'text', v: 'voir ' },
		{ t: 'link', v: 'https://x.org', href: 'https://x.org' },
		{ t: 'text', v: '.' }
	]);
});

test('notes : le fichier s’écrit d’un coup, et rien n’écrase une version plus récente', () => {
	const dir = mkdtempSync(join(tmpdir(), 'preemdesk-notes-'));
	try {
		assert.deepEqual(readNote(dir, 'absente.md'), { text: '', mtime: 0 });
		const first = writeNote(dir, 'Projets/Maison.md', 'un', 0);
		assert.equal(readNote(dir, 'Projets/Maison.md').text, 'un');
		// Modifiée ailleurs entre-temps : refusé, sauf à le demander.
		assert.throws(() => writeNote(dir, 'Projets/Maison.md', 'deux', first.mtime + 1), NoteConflict);
		assert.equal(readNote(dir, 'Projets/Maison.md').text, 'un');
		writeNote(dir, 'Projets/Maison.md', 'deux', first.mtime + 1, true);
		assert.equal(readNote(dir, 'Projets/Maison.md').text, 'deux');
		// Rien de temporaire ne reste à côté, et personne ne sort du dossier.
		assert.deepEqual(readdirSync(join(dir, 'Projets')), ['Maison.md']);
		assert.throws(() => writeNote(dir, '../hors.md', 'x', 0, true), /hors de son dossier/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('notes : cocher une tâche ne touche qu’à sa ligne', () => {
	const text = 'intro\r\n- [ ] a\n  * [X] b\nfin';
	assert.equal(toggleTask(text, 1), 'intro\r\n- [x] a\n  * [X] b\nfin');
	assert.equal(toggleTask(text, 2), 'intro\r\n- [ ] a\n  * [ ] b\nfin');
	assert.equal(toggleTask(text, 0), text);
	assert.equal(toggleTask(text, 99), text);
});

test('navigateur intégré : ce qui peut s’ouvrir dans la page', () => {
	assert.equal(canFrame('https://s.example.org/', 'https:'), true);
	assert.equal(canFrame('http://s.example.org/', 'http:'), true);
	// Une page en https ne peut pas contenir une page en http.
	assert.equal(canFrame('http://10.0.0.1:8080/', 'https:'), false);
	assert.equal(canFrame('javascript:alert(1)', 'https:'), false);
	assert.equal(canFrame('pas une adresse', 'https:'), false);
	const config = {
		services: [
			{
				items: [
					{ name: 'A', href: 'https://a.example.org/app', frame: false },
					{ name: 'B', href: 'https://b.example.org' },
					{ name: 'C', href: 'invalide', frame: false }
				]
			}
		]
	};
	const refused = refusedOrigins(config);
	assert.deepEqual(refused, ['https://a.example.org']);
	assert.equal(canFrame('https://a.example.org/autre/page', 'https:', refused), false);
	assert.equal(canFrame('https://b.example.org/', 'https:', refused), true);
	assert.deepEqual(refusedOrigins({}), []);
	// qBittorrent plante dans une iframe : sa source l'exclut d'elle-même, par son adresse à ouvrir.
	const torrents = {
		providers: {
			qbittorrent: { url: 'http://10.0.0.5:8080', href: 'https://qbit.example.org' },
			seedbox: { kind: 'qbittorrent', url: 'https://seed.example.org' },
			sonarr: { url: 'https://sonarr.example.org' }
		}
	};
	assert.deepEqual(refusedOrigins(torrents), [
		'https://qbit.example.org',
		'https://seed.example.org'
	]);
	// Un certificat auto-signé : dans la page, il casserait son cadenas. Un `href` vers un autre hôte,
	// lui, a son propre certificat, et s'ouvre dans la page.
	const selfSigned = {
		providers: {
			portainer: { url: 'https://10.0.0.20:9443', insecure: true },
			proxmox: { url: 'https://10.0.0.10:8006/', insecure: true, href: 'https://pve.example.org' },
			unraid: { url: 'https://10.0.0.30', insecure: true, href: 'https://10.0.0.30/Dashboard' },
			sonarr: { url: 'https://sonarr.example.org' }
		}
	};
	assert.deepEqual(refusedOrigins(selfSigned), ['https://10.0.0.20:9443', 'https://10.0.0.30']);
	assert.equal(
		canFrame('https://10.0.0.20:9443/#!/home', 'https:', refusedOrigins(selfSigned)),
		false
	);
	assert.equal(normalizeAddress(' sonarr.example.org/queue '), 'https://sonarr.example.org/queue');
	assert.equal(normalizeAddress('nas.lan:8080'), 'https://nas.lan:8080/');
	assert.equal(normalizeAddress('http://10.0.0.1:81/x'), 'http://10.0.0.1:81/x');
	assert.equal(normalizeAddress('javascript:alert(1)'), null);
	assert.equal(normalizeAddress('deux mots'), null);
	assert.equal(normalizeAddress(''), null);
});

test('raccourcis : le titre ouvre le service d’une carte qui en lit un seul', () => {
	const instances = providerInstances({
		proxmox: { url: 'https://pve.lan:8006', node: 'a', token: 't' },
		unraid: { url: 'http://nas.lan', href: 'https://nas.example.org', key: 'k' },
		sonarr: { url: 'http://s.lan', key: 'k' },
		radarr: { url: 'http://r.lan', key: 'k' },
		tautulli: { url: 'http://t.lan', key: 'k' },
		cloudflare: { account: 'a', tunnel: 't', key: 'k' },
		qbittorrent: { url: 'http://user:pass@q.lan', login: 'l' }
	});
	// La première source déclarée, ou celle que la carte nomme ; `href` passe avant `url`.
	assert.deepEqual(cardLink('node', instances), { href: 'https://pve.lan:8006', name: 'proxmox' });
	assert.deepEqual(cardLink('node@unraid', instances), {
		href: 'https://nas.example.org',
		name: 'unraid'
	});
	// La lecture en cours mène à ses sources par leurs noms, pas par son titre.
	assert.equal(cardLink('plex-now', instances), null);
	// Plusieurs services, aucune carte de source, ou pas d'adresse : pas de lien.
	assert.equal(cardLink('counters', instances), null);
	assert.equal(cardLink('services', instances), null);
	assert.equal(cardLink('network', instances), null);
	// Une adresse qui porte des identifiants ne part pas au navigateur.
	assert.equal(openAddress({ url: 'http://user:pass@q.lan' }), null);
	assert.equal(openAddress({ url: 'http://q.lan' }), 'http://q.lan');
	assert.equal(openAddress(undefined), null);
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

test('en-tête : la place des chaînes s’écrit, et disparaît quand elle redevient automatique', () => {
	const text = 'layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n';
	const placed = applyEdits(text, { layouts: { header: { desks: 0.2, tools: null } } });
	assert.match(placed, /header: \{ desks: 0\.2 \}/);
	assert.doesNotMatch(applyEdits(placed, { layouts: { header: null } }), /header/);
	// En bas, le bord s'écrit ; en haut, c'est le défaut : rien à écrire.
	const low = applyEdits(text, { layouts: { header: { side: 'bottom', desks: 0.2 } } });
	assert.match(low, /header: \{ side: bottom, desks: 0\.2 \}/);
	assert.doesNotMatch(applyEdits(text, { layouts: { header: { side: 'top' } } }), /header/);
	assert.equal(
		v.safeParse(EditsSchema, { revision: 1, layouts: { header: { side: 'left' } } }).success,
		false
	);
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

test('plateau : les écrans s’écrivent sous la disposition, et reprennent les réglages des cartes', () => {
	const text = [
		'layouts:',
		'  desktop:',
		'    plateau: { cols: 86, rows: 39 }',
		'    widgets:',
		'      - { type: alerts, options: { diskPercent: 80 }, x: 0, y: 0, w: 20, h: 10 }',
		''
	].join('\n');
	const next = applyEdits(text, {
		layouts: {
			desktop: {
				plateau: { cols: 86, rows: 39 },
				widgets: [{ type: 'alerts', x: 0, y: 0, w: 20, h: 10 }],
				screens: [
					{
						plateau: { cols: 38, rows: 22 },
						widgets: [{ type: 'alerts', x: 0, y: 0, w: 38, h: 22 }]
					}
				]
			}
		}
	});
	assert.match(next, /screens:\n {6}- plateau: \{ cols: 38, rows: 22 \}/);
	assert.match(next, /type: alerts, options: \{ diskPercent: 80 \}, x: 0, y: 0, w: 38, h: 22/);
	// Le menu de source vise la carte de cet écran.
	const sourced = applyEdits(next, {
		cardSources: {
			desk: 'main',
			layout: 'desktop',
			index: 0,
			type: 'alerts',
			sources: ['proxmox'],
			screen: 1
		}
	});
	const [mainPart, screenPart] = sourced.split('screens:');
	assert.doesNotMatch(mainPart, /proxmox/);
	assert.match(screenPart, /sources: \[ proxmox \]/);
	// Sans écran, la liste disparaît.
	const none = applyEdits(next, {
		layouts: {
			desktop: {
				plateau: { cols: 86, rows: 39 },
				widgets: [{ type: 'alerts', x: 0, y: 0, w: 20, h: 10 }],
				screens: []
			}
		}
	});
	assert.doesNotMatch(none, /screens/);
});

test('caméras : une image à la taille de la vignette, sans relire la config à chaque image', async () => {
	assert.equal(cameraHeight(170), 240);
	assert.equal(cameraHeight(300), 360);
	assert.equal(cameraHeight(5000), 720);
	assert.equal(cameraHeight('n’importe quoi'), 360);
	assert.equal(cameraHeight(-1), 360);

	/** @type {string[]} */
	const asked = [];
	const frigate = createFrigate(
		{ url: 'http://frigate.test' },
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				asked.push(url);
				return { cameras: { salon: {} } };
			}
		),
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				asked.push(url);
				return { status: 200, buffer: Buffer.from('jpg') };
			}
		)
	);
	await frigate.image('salon', 240);
	await frigate.image('salon', 240);
	assert.equal(await frigate.image('ailleurs'), null);
	assert.deepEqual(asked, [
		'http://frigate.test/api/config',
		'http://frigate.test/api/salon/latest.jpg?height=240&h=240',
		'http://frigate.test/api/salon/latest.jpg?height=240&h=240'
	]);
});

test('Portainer : les environnements sans snapshots, le nom de l’hôte relu rarement', async () => {
	/** @type {string[]} */
	const asked = [];
	const read = createPortainer(
		{ url: 'https://portainer.test', key: 'k' },
		/** @type {any} */ (
			async (/** @type {string} */ url) => {
				asked.push(url.replace('https://portainer.test', ''));
				if (url.endsWith('/api/endpoints?excludeSnapshots=true')) return [{ Id: 2 }];
				if (url.endsWith('/docker/info')) return { Name: 'docker-host' };
				return [];
			}
		)
	);
	assert.deepEqual((await read()).hosts, [{ name: 'docker-host' }]);
	await read();
	assert.equal(asked.filter((path) => path.endsWith('/docker/info')).length, 1);
	assert.ok(
		asked.every((path) => !path.endsWith('/api/endpoints')),
		'jamais les snapshots'
	);
});

test('Proxmox : une courbe longue se relit moins souvent qu’une courte', () => {
	assert.equal(rrdTtl('hour'), 60000);
	assert.equal(rrdTtl('day'), 300000);
	assert.equal(rrdTtl('year'), 1800000);
	assert.equal(rrdTtl('inconnu'), 60000);
});

test('config : les seuils des alertes, bornés, le critique au-dessus du simple', () => {
	const base = 'layouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n';
	const ok = parseConfigText(`alerts:\n  stalledTorrentDays: 14\n  diskPercent: 85\n${base}`, {});
	assert.deepEqual(ok.errors, []);
	assert.deepEqual(ok.config.alerts, { stalledTorrentDays: 14, diskPercent: 85 });
	assert.ok(
		parseConfigText(`alerts:\n  diskPercent: 95\n  diskCriticalPercent: 90\n${base}`, {}).errors
			.length
	);
	assert.ok(parseConfigText(`alerts:\n  stalledTorrentDays: 0\n${base}`, {}).errors.length);
});

test('origine : seule cette page, et une origine illisible est refusée', async () => {
	const { sameOrigin } = await import('#lib/auth/origin.js');
	assert.equal(sameOrigin('https://dash.example.com', 'dash.example.com'), true);
	assert.equal(sameOrigin('http://localhost:5173', 'localhost:5173'), true);
	assert.equal(sameOrigin('https://evil.example', 'dash.example.com'), false);
	assert.equal(sameOrigin('null', 'dash.example.com'), false);
	assert.equal(sameOrigin(null, 'dash.example.com'), false);
	assert.equal(sameOrigin('https://dash.example.com', null), false);
});

test('Lidarr : albums additionnés par artiste, calendrier et sorties', () => {
	const counters = mapCounters({
		artists: [{ statistics: { albumCount: 12 } }, { statistics: { albumCount: 3 } }, {}],
		albumsWanted: 4
	});
	assert.deepEqual(counters.items[0], {
		label: 'albums',
		value: '15',
		sub: 'lidarr · 4 wanted',
		color: 'var(--sec)'
	});
	assert.equal(counters.metrics['lidarr.albums'], '15 albums');
	assert.equal(mapCounters({ artists: undefined }).items[0].value, '—', 'Lidarr en panne');

	const now = new Date('2026-11-03T12:00:00');
	const albums = [
		{
			title: 'Disque',
			releaseDate: '2026-11-04T00:00:00Z',
			artist: { artistName: 'Groupe' },
			statistics: { trackFileCount: 0 }
		}
	];
	const { items } = mapCalendar([], [], now, albums);
	assert.deepEqual(
		items.map((i) => `${i.title} ${i.source}`),
		['Groupe — Disque lidarr']
	);
	const { days } = mapReleases([], [], { now, albums });
	assert.deepEqual(days[1].items, [{ title: 'Groupe — Disque', kind: 'album', ready: false }]);
});

test('journal : chaque ligne porte son heure en millisecondes, sans fuseau', async () => {
	const { announce, eventLines } = await import('#lib/providers/events.server.js');
	const before = Date.now();
	announce('info', '[essai] une ligne');
	const line = /** @type {{ at: number }} */ (eventLines().at(-1));
	assert.equal(typeof line.at, 'number');
	assert.ok(line.at >= before && line.at <= Date.now());
	assert.equal('ts' in line, false);
});

test('gravités : écrites en anglais ou en français, lues partout en anglais', async () => {
	const v = await import('valibot');
	const { EditsSchema } = await import('#lib/config/schema.js');
	const yaml = `providers:
  proxmox: { url: http://10.0.0.10:8006, node: pve, token: x, severity: critique }
  pihole: { url: http://10.0.0.11, key: x, severity: warning }
services:
  - group: infra
    items:
      - { name: Coffre, href: http://10.0.0.20, severity: alerte }
      - { name: Web, href: http://10.0.0.21, severity: critical }
layouts:
  desktop: { plateau: { cols: 10, rows: 10 }, widgets: [] }
`;
	const { config, errors } = parseConfigText(yaml, {});
	assert.deepEqual(errors, []);
	assert.equal(severityOf('proxmox', config.providers), 'critical');
	assert.equal(severityOf('pihole', config.providers), 'warning');
	assert.deepEqual(
		config.services[0].items.map((/** @type {any} */ item) => item.severity),
		['warning', 'critical']
	);
	// Une alerte critique le reste de bout en bout : la tuile tombée de Web part en critique.
	const alerts = buildAlerts({
		services: [{ name: 'Web', state: 'off', meta: 'hors ligne', severity: 'critical' }]
	});
	assert.equal(alerts[0].severity, 'critical');
	// L'interface envoie l'anglais ; un mot français reçu est converti avant d'être écrit.
	const edits = v.parse(EditsSchema, {
		revision: 1,
		severities: { providers: { proxmox: 'critique' } }
	});
	assert.equal(edits.severities?.providers?.proxmox, 'critical');
	assert.ok(
		!v.safeParse(EditsSchema, { revision: 1, severities: { providers: { proxmox: 'grave' } } })
			.success
	);
});

test('onglet GRAVITÉ : toute source déclarée qui a une gravité, sous son nom', () => {
	const choices = severityChoices({
		proxmox: { url: 'x' },
		'pve-garage': { kind: 'proxmox', url: 'x', severity: 'info' },
		unraid: { url: 'x' },
		nut: { host: 'x' },
		sonarr: { url: 'x', key: 'x' }
	});
	assert.deepEqual(choices, [
		{ id: 'proxmox', severity: 'critical' },
		{ id: 'pve-garage', severity: 'info' },
		{ id: 'unraid', severity: 'critical' },
		{ id: 'nut', severity: 'warning' }
	]);
	assert.deepEqual(severityChoices(undefined), []);
});

test('Hyperviseur : charge par cœur, cache du noyau et RAM par propriétaire', async () => {
	const { coreLoads, parseKernelCache, readCpuCounters } =
		await import('#lib/providers/sensors.js');
	const { ramParts } = await import('#lib/providers/proxmox.js');
	const { mapUnraidNode } = await import('#lib/providers/unraid.js');
	/** @param {number} idle0 @param {number} user0 @param {number} idle1 @param {number} user1 */
	const scrape = (idle0, user0, idle1, user1) =>
		[
			`node_cpu_seconds_total{cpu="0",mode="idle"} ${idle0}`,
			`node_cpu_seconds_total{cpu="0",mode="user"} ${user0}`,
			`node_cpu_seconds_total{cpu="1",mode="idle"} ${idle1}`,
			`node_cpu_seconds_total{cpu="1",mode="iowait"} 0`,
			`node_cpu_seconds_total{cpu="1",mode="user"} ${user1}`
		].join('\n');
	const before = readCpuCounters(scrape(100, 100, 100, 100));
	// Cœur 0 : 9 s de travail sur 10 ; cœur 1 : 1 sur 10.
	assert.deepEqual(
		coreLoads(before, readCpuCounters(scrape(101, 109, 109, 101)))?.map(Math.round),
		[90, 10]
	);
	assert.equal(coreLoads(undefined, before), null);
	assert.equal(coreLoads(before, before), null);
	assert.equal(
		parseKernelCache(
			'node_memory_Cached_bytes 6e9\nnode_memory_Buffers_bytes 1e9\nnode_memory_SReclaimable_bytes 1e9\nnode_memory_MemTotal_bytes 32e9'
		),
		8e9
	);
	assert.equal(parseKernelCache(''), null);

	const status = { memory: { used: 20, total: 32 } };
	const guests = [
		{ node: 'n', status: 'running', name: 'docker', mem: 6 },
		{ node: 'n', status: 'running', name: 'media', mem: 10 },
		{ node: 'n', status: 'stopped', name: 'off', mem: 4 },
		{ node: 'other', status: 'running', name: 'away', mem: 4 }
	];
	assert.deepEqual(
		ramParts(status, guests, 'n', 9)?.map((part) => `${part.name} ${part.bytes} ${part.kind}`),
		['media 10 guest', 'docker 6 guest', 'hôte 4 host', 'cache du noyau 9 cache', 'libre 3 free']
	);
	// Des invités qui déclarent plus que l'utilisé sont ramenés à lui ; le cache ne dépasse pas le libre.
	const crowded = ramParts({ memory: { used: 8, total: 10 } }, guests, 'n', 50) ?? [];
	assert.deepEqual(
		crowded.map((part) => part.bytes),
		[5, 3, 0, 2, 0]
	);
	assert.equal(ramParts({}, guests, 'n', null), null);

	const unraid = mapUnraidNode({
		metrics: {
			cpu: { percentTotal: 20, cpus: [{ percentTotal: 30 }, { percentTotal: 10 }] },
			memory: { total: 100, used: 90, free: 10, buffcache: 60, percentTotal: 30 }
		}
	});
	assert.deepEqual(unraid.cores, [30, 10]);
	assert.deepEqual(
		unraid.ramParts?.map((part) => `${part.name} ${part.bytes}`),
		['système 30', 'cache du noyau 60', 'libre 10']
	);
	assert.equal(mapUnraidNode(undefined).cores, null);
});

test('Unraid sans charge par cœur ni cache : la carte se replie sur la requête simple', async () => {
	const { createUnraid, UNRAID_QUERY, UNRAID_BASIC_QUERY } =
		await import('#lib/providers/unraid.js');
	/** @type {string[]} */
	const asked = [];
	/** @param {string} _url @param {{ body: string }} options */
	const json = async (_url, { body }) => {
		const { query } = JSON.parse(body);
		asked.push(query === UNRAID_QUERY ? 'complète' : query === UNRAID_BASIC_QUERY ? 'simple' : '?');
		if (query === UNRAID_QUERY) throw new Error('Unraid a répondu HTTP 400');
		return {
			data: { metrics: { cpu: { percentTotal: 12 }, memory: { total: 100, percentTotal: 40 } } }
		};
	};
	const unraid = createUnraid({ url: 'http://nas', key: 'k' }, /** @type {any} */ (json));
	const node = await unraid.node();
	assert.equal(node.cpu, 12);
	assert.equal(node.cores, null);
	assert.equal(node.ramParts, null);
	await new Promise((resolve) => setTimeout(resolve, 3100));
	await unraid.node();
	// Le refus est retenu : la requête complète n'est plus redemandée.
	assert.deepEqual(asked, ['complète', 'simple', 'simple']);
});

test('un service muet est réessayé une fois avant de passer au rouge', async () => {
	const { createPing } = await import('#lib/providers/http-ping.js');
	let calls = 0;
	// Muet au premier essai (réseau Docker pas encore branché), joignable au second.
	const request = async () => {
		calls += 1;
		if (calls === 1) throw new Error('ETIMEDOUT');
		return { status: 200, ms: 12, body: '' };
	};
	const ping = createPing(
		[{ group: 'g', items: [{ name: 'Radarr', href: 'http://radarr:7878' }] }],
		/** @type {any} */ (request),
		0
	);
	const { services } = await ping();
	assert.equal(services[0].state, 'up');
	assert.equal(calls, 2);
	// Toujours muet : rouge, après deux essais.
	const down = createPing(
		[{ group: 'g', items: [{ name: 'Sonarr', href: 'http://sonarr:8989' }] }],
		/** @type {any} */ (async () => null),
		0
	);
	assert.equal((await down()).services[0].state, 'off');
});

test('une vignette de fond est une petite image fixe', async () => {
	const { thumbProblem, wallpaperThumb, MAX_THUMB_SIDE } = await import('#lib/theme/wallpaper.js');
	assert.equal(thumbProblem(wallpaperBytes.png(384, 216)), null);
	assert.match(thumbProblem(wallpaperBytes.png(MAX_THUMB_SIDE + 1, 9)) ?? '', /grande/);
	assert.match(thumbProblem(new TextEncoder().encode('<svg></svg>')) ?? '', /image/);
	assert.match(thumbProblem(new Uint8Array(300 * 1024)) ?? '', /lourde/);
	// Livrée, rangée, ou l'image elle-même tant qu'elle n'a pas la sienne.
	assert.equal(wallpaperThumb('circuit'), '/wallpapers/thumbs/circuit.webp');
	assert.equal(wallpaperThumb('nuit.jpg', true), '/api/wallpapers/nuit.jpg/thumb');
	assert.equal(wallpaperThumb('nuit.jpg'), '/api/wallpapers/nuit.jpg');
});

test('la config écrite au premier lancement est la démo, valide', () => {
	const { config, errors } = parseConfigText(starterYaml(), {});
	assert.deepEqual(errors, []);
	assert.equal(config.title, CONFIG.title);
	assert.deepEqual(config.providers, {});
});
