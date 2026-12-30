import test from 'node:test';
import assert from 'node:assert/strict';
import { setLocale } from '#lib/i18n/t.js';
import { buildAlerts } from '#lib/providers/alerts.js';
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

test('alert-banner : sources nommées (cardSource / cardInstances) — un autre Proxmox n’est pas désigné', () => {
	const providers = {
		'pve-garage': { kind: 'proxmox' },
		'pve-salon': { kind: 'proxmox' }
	};
	const desks = [
		{ id: 'main', name: 'PRINCIPAL', widgets: [{ type: 'services' }] },
		// Carte node sans sources : lit la 1re déclarée (`pve-garage`)
		{ id: 'garage', name: 'GARAGE', widgets: [{ type: 'node' }] },
		// Carte node ciblant explicitement `pve-salon` : ne lit PAS `pve-garage`
		{ id: 'salon', name: 'SALON', widgets: [{ type: 'node', sources: ['pve-salon'] }] },
		// Carte node multi-sources : lit les deux
		{ id: 'baie', name: 'BAIE', widgets: [{ type: 'node', sources: ['pve-garage', 'pve-salon'] }] }
	];

	const locGarage = locateIncidentDesks(
		[{ id: 'source:pve-garage', title: 'pve-garage injoignable' }],
		desks,
		0,
		{ providers }
	);
	assert.deepEqual([...locGarage.alertDesks], [1, 3]);
	assert.equal(locGarage.singleOtherDesk?.id, 'garage');

	const locSalon = locateIncidentDesks(
		[{ id: 'source:pve-salon', title: 'pve-salon injoignable' }],
		desks,
		0,
		{ providers }
	);
	assert.deepEqual([...locSalon.alertDesks], [2, 3]);
	assert.equal(locSalon.singleOtherDesk?.id, 'salon');
});

test('alert-banner : toutes les familles réelles via buildAlerts (FR et EN) — texte et cartes attendues', () => {
	const providers = {
		plex: { kind: 'plex', severity: 'critical' },
		pbs: { kind: 'pbs', severity: 'critical' },
		prowlarr: { kind: 'prowlarr', severity: 'critical' },
		uptimekuma: { kind: 'uptimekuma', severity: 'critical' },
		qbittorrent: { kind: 'qbittorrent', severity: 'critical' },
		docker: { kind: 'docker', severity: 'critical' },
		nut: { kind: 'nut', severity: 'critical' }
	};

	/** @type {{ name: string, input: any, expectedWidget: string, offline: boolean }[]} */
	const cases = [
		{
			name: 'source down',
			input: { down: [{ id: 'plex', name: 'Plex' }] },
			expectedWidget: 'plex-now',
			offline: true
		},
		{
			name: 'service down',
			input: {
				services: [{ name: 'Jellyfin', state: 'off', meta: 'timeout', severity: 'critical' }]
			},
			expectedWidget: 'services',
			offline: true
		},
		{
			name: 'service slow (jamais HORS LIGNE)',
			input: {
				services: [{ name: 'Radarr', state: 'warn', meta: '2400 ms', severity: 'warning' }]
			},
			expectedWidget: 'services',
			offline: false
		},
		{
			name: 'backups (sans deux-points)',
			input: {
				backups: {
					kind: 'pbs',
					source: 'pbs',
					items: [{ id: 'vm/100', name: 'vm-100', kind: 'qemu', state: 'failed' }]
				}
			},
			expectedWidget: 'backups',
			offline: false
		},
		{
			name: 'containers (sans deux-points)',
			input: {
				containers: {
					source: 'docker',
					failing: [{ name: 'caddy', reason: 'code 1' }]
				}
			},
			expectedWidget: 'containers',
			offline: false
		},
		{
			name: 'indexers (sans deux-points)',
			input: {
				indexers: {
					source: 'prowlarr',
					rows: [{ name: 'TrackerA', lasting: true, state: 'failing' }]
				}
			},
			expectedWidget: 'indexers',
			offline: false
		},
		{
			name: 'torrents (sans deux-points)',
			input: {
				torrents: {
					service: 'qbittorrent',
					stuck: ['ISO Linux'],
					stalledDays: 7
				}
			},
			expectedWidget: 'downloads',
			offline: false
		},
		{
			name: 'uptimekuma (sans deux-points)',
			input: {
				uptime: {
					source: 'uptimekuma',
					rows: [{ name: 'Site', state: 'down' }]
				}
			},
			expectedWidget: 'uptime',
			offline: false
		},
		{
			name: 'disk-health',
			input: {
				volumes: [{ name: 'pool-z', problem: 'DEGRADED', value: 'DEGRADED · 4 To', pct: 40 }]
			},
			expectedWidget: 'storage',
			offline: false
		},
		{
			name: 'ups',
			input: { ups: [{ name: 'Eaton', state: 'low', charge: 12, runtime: 300 }] },
			expectedWidget: 'ups',
			offline: false
		},
		{
			name: 'latency down (Coupure : X injoignable — pas de doublon HORS LIGNE)',
			input: {
				speed: { targets: [{ name: 'Cloudflare', host: '1.1.1.1', now: { ms: null, loss: 100 } }] }
			},
			expectedWidget: 'speed',
			offline: false
		},
		{
			name: 'latency slow (répond lentement — jamais HORS LIGNE)',
			input: {
				speed: { targets: [{ name: 'Cloudflare', host: '1.1.1.1', now: { ms: 250, loss: 0 } }] }
			},
			expectedWidget: 'speed',
			offline: false
		},
		{
			name: 'router line',
			input: { router: { name: 'Freebox', up: false, state: 'down' } },
			expectedWidget: 'router',
			offline: false
		},
		{
			name: 'git',
			input: {
				git: [
					{
						severity: 'critical',
						data: {
							repos: [{ id: 'nova/holo', branch: 'main', mainCi: 'fail', private: false, runs: [] }]
						}
					}
				]
			},
			expectedWidget: 'git',
			offline: false
		},
		{
			name: 'kvm (déjà KVM hors ligne — pas de doublon)',
			input: { kvm: { kvms: [{ id: 'pikvm-1', name: 'Rack', online: false }] } },
			expectedWidget: 'kvm',
			offline: false
		},
		{
			name: 'cert',
			input: { certificates: { rows: [{ host: 'app.local', daysLeft: -2, state: 'expired' }] } },
			expectedWidget: 'certificates',
			offline: false
		}
	];

	for (const lang of ['fr-FR', 'en-GB']) {
		setLocale(lang);
		try {
			for (const c of cases) {
				const built = buildAlerts(c.input, { providers });
				assert.ok(built.length >= 1, `${lang} / ${c.name} : buildAlerts doit produire >= 1 alerte`);
				const alert = built[0];
				assert.equal(
					isOfflineIncident(alert),
					c.offline,
					`${lang} / ${c.name} (id=${alert.id}, title=${alert.title}) : offline attendu=${c.offline}`
				);
				const banner = formatPulseBanner([{ ...alert, since: NOW - 2 * MIN }], NOW, {
					phase: 'live'
				});
				if (!c.offline) {
					assert.equal(
						banner.text,
						alert.title,
						`${lang} / ${c.name} : doit conserver son propre titre`
					);
				}
				assert.doesNotMatch(
					banner.text,
					/HORS LIGNE.*HORS LIGNE|OFFLINE.*OFFLINE|COUPURE.*HORS LIGNE|OUTAGE.*OFFLINE/i,
					`${lang} / ${c.name} : pas de doublon dans « ${banner.text} »`
				);

				// Vérifie que locateIncidentDesks désigne exactement le desk portant `expectedWidget`
				const desks = [
					{ id: 'home', name: 'HOME', widgets: [{ type: 'weather' }] },
					{ id: 'target', name: 'TARGET', widgets: [{ type: c.expectedWidget }] }
				];
				const loc = locateIncidentDesks([alert], desks, 0, { providers });
				assert.deepEqual(
					[...loc.alertDesks],
					[1],
					`${lang} / ${c.name} (id=${alert.id}) : doit désigner la carte ${c.expectedWidget}`
				);
			}
		} finally {
			setLocale('fr-FR');
		}
	}
});
