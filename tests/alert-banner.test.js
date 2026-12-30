import test from 'node:test';
import assert from 'node:assert/strict';
import {
	formatPulseBanner,
	incidentSubject,
	isOfflineIncident,
	locateIncidentDesks
} from '#lib/ui/alert-banner.js';

const NOW = 1_700_000_000_000;
const MIN = 60_000;

test('alert-banner : texte selon 1, 2 et 5 pannes hors ligne', () => {
	/** @param {string} id @param {string} title */
	const inc = (id, title, minsAgo = 2) => ({
		id,
		title,
		meta: 'injoignable',
		since: NOW - minsAgo * MIN
	});

	// 1 panne : « PLEX HORS LIGNE » + durée « 2 min »
	const one = formatPulseBanner([inc('source:plex', 'Plex ne répond plus', 2)], NOW, {
		phase: 'live'
	});
	assert.equal(one.text, 'Plex HORS LIGNE');
	assert.equal(one.elapsed, '2 min');
	assert.equal(one.more, '');
	assert.equal(one.mobileCount, 1);
	assert.equal(one.mobileName, 'Plex');

	// 2 pannes : « Plex · Caddy HORS LIGNE »
	const two = formatPulseBanner(
		[inc('source:plex', 'Plex ne répond plus', 2), inc('source:caddy', 'Caddy ne répond plus', 5)],
		NOW,
		{ phase: 'live' }
	);
	assert.equal(two.text, 'Plex · Caddy HORS LIGNE');
	assert.equal(two.more, '');

	// 5 pannes : « Plex HORS LIGNE » + « +4 »
	const five = formatPulseBanner(
		[
			inc('source:plex', 'Plex ne répond plus', 2),
			inc('source:caddy', 'Caddy ne répond plus', 3),
			inc('service:Radarr', 'Radarr ne répond plus', 4),
			inc('service:Sonarr', 'Sonarr ne répond plus', 5),
			inc('source:adguard', 'AdGuard ne répond plus', 6)
		],
		NOW,
		{ phase: 'live' }
	);
	assert.equal(five.text, 'Plex HORS LIGNE');
	assert.equal(five.more, '+4');
	assert.equal(five.mobileCount, 5);
});

test('alert-banner : alerte critique qui n’est pas une panne garde son propre titre (pas HORS LIGNE)', () => {
	const disk = {
		id: 'disk-health:/mnt/pool',
		title: 'Disque /mnt/pool en défaut',
		meta: 'DEGRADED',
		since: NOW - 4 * MIN
	};
	assert.equal(isOfflineIncident(disk), false);
	assert.equal(incidentSubject(disk), 'Disque /mnt/pool en défaut');

	const banner = formatPulseBanner([disk], NOW, { phase: 'live' });
	assert.equal(banner.text, 'Disque /mnt/pool en défaut');
	assert.doesNotMatch(banner.text, /HORS LIGNE/i);
	assert.equal(banner.elapsed, '4 min');

	const quorum = {
		id: 'quorum:pve',
		title: 'Quorum Proxmox perdu',
		meta: '1/3 nœuds',
		since: NOW - 1 * MIN
	};
	assert.equal(isOfflineIncident(quorum), false);
	assert.equal(formatPulseBanner([quorum], NOW, { phase: 'live' }).text, 'Quorum Proxmox perdu');

	// Nom long : conservé en entier (jamais tronqué par le formateur)
	const longName = 'Serveur-Media-Principal-Salle-Technique-Nord-01';
	const longBanner = formatPulseBanner(
		[{ id: 'service:long', title: `${longName} ne répond plus`, since: NOW - MIN }],
		NOW,
		{ phase: 'live' }
	);
	assert.ok(longBanner.text.includes(longName));
	assert.doesNotMatch(longBanner.text, /…|\.\.\./);
});

test('alert-banner : retour à la normale « PLEX RÉTABLI » et sourdine sans « rétabli »', () => {
	const back = formatPulseBanner([], NOW, { phase: 'back', lastSubject: 'Plex' });
	assert.equal(back.text, 'Plex RÉTABLI');

	const hushedNone = formatPulseBanner([], NOW, { phase: 'none', lastSubject: 'Plex' });
	assert.equal(hushedNone.text, '');
});

test('alert-banner : desk concerné — ailleurs, ici, les deux, nulle part (avec tileOf)', () => {
	const desks = [
		{ id: 'pulse', name: 'POULS', labels: {} },
		{ id: 'main', name: 'PRINCIPAL', widgets: [{ type: 'media' }, { type: 'storage' }] },
		{ id: 'reseau', name: 'RÉSEAU', widgets: [{ type: 'services' }, { type: 'network' }] },
		{ id: 'media2', name: 'MÉDIA 2', widgets: [{ type: 'media' }] }
	];
	const ctx = {
		services: [{ name: 'Caddy', state: 'off', metric: 'caddy.up' }],
		widgetSources: {
			media: ['plex', 'jellyfin'],
			network: ['adguard', 'pihole'],
			storage: ['proxmox']
		}
	};

	// 1. Panne uniquement ailleurs (Caddy sur RÉSEAU, on est sur PRINCIPAL) → losange sur RÉSEAU + VOIR 2 RÉSEAU →
	const elsewhere = locateIncidentDesks([{ id: 'source:caddy', title: 'Caddy' }], desks, 1, ctx);
	assert.deepEqual([...elsewhere.alertDesks], [2]);
	assert.equal(elsewhere.singleOtherDesk?.id, 'reseau');
	assert.equal(elsewhere.singleOtherDesk?.num, 2);

	const bannerWithJump = formatPulseBanner(
		[{ id: 'source:caddy', title: 'Caddy ne répond plus', since: NOW - 2 * MIN }],
		NOW,
		{ phase: 'live', singleOtherDesk: elsewhere.singleOtherDesk }
	);
	assert.equal(bannerWithJump.jumpLabel, 'VOIR 2 RÉSEAU →');
	assert.equal(bannerWithJump.jumpDesk, 2);

	// 2. Panne sur le desk affiché uniquement (storage sur PRINCIPAL) → ni losange, ni ALLER
	const hereOnly = locateIncidentDesks([{ id: 'disk-health:zfs', title: 'ZFS' }], desks, 1, ctx);
	assert.deepEqual([...hereOnly.alertDesks], []);
	assert.equal(hereOnly.byIncident.size, 0);
	assert.equal(hereOnly.singleOtherDesk, null);

	// 3. Panne présente sur le desk affiché ET ailleurs (plex sur PRINCIPAL et MÉDIA 2) → pas de losange !
	const both = locateIncidentDesks([{ id: 'source:plex', title: 'Plex' }], desks, 1, ctx);
	assert.deepEqual([...both.alertDesks], []);
	assert.equal(both.byIncident.size, 0);

	// 4. Panne portée par aucune carte (test ou source absente) → ni losange, ni ALLER
	const nowhere = locateIncidentDesks(
		[
			{ id: 'test', title: "Test de l'alerte" },
			{ id: 'source:unknown-src', title: 'Inconnu' }
		],
		desks,
		1,
		ctx
	);
	assert.deepEqual([...nowhere.alertDesks], []);
	assert.equal(nowhere.byIncident.size, 0);
	assert.equal(nowhere.singleOtherDesk, null);
});
