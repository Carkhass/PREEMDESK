import assert from 'node:assert/strict';
import { test } from 'node:test';
import { siteOrigins, certificateAlerts, mapCertificates } from '#lib/providers/certificates.js';
import { mapUptimeKuma, uptimeKumaAlert } from '#lib/providers/uptimekuma.js';
import { mapHeadscale, mapTailscale, remoteAlerts } from '#lib/providers/remote.js';

const NOW = Date.UTC(2026, 10, 24, 12);
const DAY = 86_400_000;

test('Certificats : expiré, puis bientôt, puis non reconnu, puis les autres par échéance', () => {
	const card = mapCertificates(
		new Map([
			[
				'https://a.example.org',
				{ verdict: 'valid', expires: NOW + 60 * DAY, issuer: "Let's Encrypt" }
			],
			[
				'https://b.example.org',
				{ verdict: 'valid', expires: NOW + 5 * DAY, issuer: "Let's Encrypt" }
			],
			['https://c.example.org', { verdict: 'invalid', expires: NOW - DAY }],
			['https://pve.lan:8006', { verdict: 'invalid', expires: NOW + 600 * DAY }],
			['https://d.example.org', { verdict: 'unknown' }]
		]),
		NOW
	);
	assert.deepEqual(
		card.rows.map((row) => [row.host, row.state, row.days]),
		[
			['c.example.org', 'expired', -1],
			['b.example.org', 'soon', 5],
			['pve.lan:8006', 'untrusted', 600],
			['a.example.org', 'ok', 60],
			['d.example.org', 'unknown', null]
		]
	);
	const alerts = certificateAlerts(card);
	assert.deepEqual(
		alerts.map((alert) => alert.severity),
		['critical', 'warning']
	);
	assert.deepEqual(siteOrigins(['sonarr.example.org', '192.0.2.4', 'localhost', '*.example.org']), [
		'https://sonarr.example.org'
	]);
});

test('Uptime Kuma : les sondes lues dans les métriques, groupes écartés, en panne d’abord', () => {
	const text = [
		'# HELP monitor_status Monitor Status (1 = UP, 0= DOWN, 2= PENDING, 3= MAINTENANCE)',
		'monitor_status{monitor_name="Nextcloud",monitor_type="http",monitor_url="https://cloud.example.org"} 0',
		'monitor_status{monitor_name="AdGuard",monitor_type="dns"} 1',
		'monitor_status{monitor_name="Médias",monitor_type="group"} 0',
		'monitor_response_time{monitor_name="AdGuard",monitor_type="dns"} 12',
		'monitor_response_time{monitor_name="Nextcloud",monitor_type="http"} -1',
		'monitor_cert_days_remaining{monitor_name="Nextcloud",monitor_type="http"} 41'
	].join('\n');
	const card = mapUptimeKuma(text);
	assert.deepEqual(
		card.rows.map((row) => [row.name, row.state, row.ms, row.certDays]),
		[
			['Nextcloud', 'down', null, 41],
			['AdGuard', 'up', 12, null]
		]
	);
	assert.deepEqual([card.total, card.up, card.down], [2, 1, 1]);
	assert.equal(uptimeKumaAlert(card)?.title, "1 sonde d'Uptime Kuma en panne");
	assert.equal(uptimeKumaAlert(mapUptimeKuma('')), null);
});

test('Accès distant : Tailscale et Headscale dans la même forme, alerte des clés qui expirent', () => {
	const tailscale = mapTailscale(
		{
			devices: [
				{
					hostname: 'nas-01',
					os: 'linux',
					addresses: ['100.64.0.2', 'fd7a::2'],
					connectedToControl: true,
					lastSeen: new Date(NOW).toISOString(),
					expires: new Date(NOW + 3 * DAY).toISOString()
				},
				{
					name: 'ipad.tail1234.ts.net',
					os: 'iOS',
					lastSeen: new Date(NOW - 2 * 3600000).toISOString(),
					keyExpiryDisabled: true,
					expires: '0001-01-01T00:00:00Z'
				}
			]
		},
		NOW
	);
	assert.deepEqual(
		tailscale.peers.map((peer) => [peer.name, peer.ip, peer.online, peer.expiresDays]),
		[
			['nas-01', '100.64.0.2', true, 3],
			['ipad', '', false, null]
		]
	);
	assert.equal(tailscale.expiring, 1);
	assert.equal(
		remoteAlerts({ ...tailscale, source: 'tailscale' })[0].title,
		'Clé de nas-01 : 3 j avant expiration'
	);
	const headscale = mapHeadscale(
		{
			nodes: [
				{
					givenName: 'pve',
					online: true,
					ipAddresses: ['100.64.0.1'],
					expiry: '0001-01-01T00:00:00Z'
				}
			]
		},
		NOW
	);
	assert.deepEqual(headscale.peers[0], {
		name: 'pve',
		os: '',
		ip: '100.64.0.1',
		online: true,
		seenMs: null,
		expiresDays: null
	});
	assert.deepEqual(remoteAlerts(headscale), []);
});

test('Reverse proxys : les hôtes en https de NPM et de Traefik, pas ceux sans certificat', async () => {
	const { npmHosts, traefikHosts } = await import('#lib/providers/proxies.js');
	assert.deepEqual(
		npmHosts([
			{ enabled: 1, certificate_id: 3, domain_names: ['cloud.example.org', 'nc.example.org'] },
			{ enabled: 1, certificate_id: 0, domain_names: ['plain.example.org'] },
			{ enabled: 0, certificate_id: 4, domain_names: ['off.example.org'] }
		]),
		['cloud.example.org', 'nc.example.org']
	);
	assert.deepEqual(npmHosts({ error: 'nope' }), []);
	assert.deepEqual(
		traefikHosts([
			{ rule: 'Host(`git.example.org`) && PathPrefix(`/api`)', tls: {}, status: 'enabled' },
			{
				rule: 'Host(`a.example.org`, `b.example.org`) || Host("c.example.org")',
				tls: { certResolver: 'le' }
			},
			{ rule: 'HostRegexp(`{sub:[a-z]+}.example.org`)', tls: {} },
			{ rule: 'Host(`http.example.org`)', status: 'enabled' },
			{ rule: 'Host(`off.example.org`)', tls: {}, status: 'disabled' }
		]),
		['git.example.org', 'a.example.org', 'b.example.org', 'c.example.org']
	);
});

test('Scrutiny : chaque disque, sain ou en défaut, au nom de sa machine quand il y en a plusieurs', async () => {
	const { mapScrutiny } = await import('#lib/providers/scrutiny.js');
	const body = {
		data: {
			summary: {
				w1: {
					device: { device_name: 'sdb', host_id: 'nas', model_name: 'WDC WD40', device_status: 0 },
					smart: { temp: 34 }
				},
				w2: {
					device: {
						device_name: 'sda',
						host_id: 'atelier',
						model_name: ' ST2000 ',
						device_status: 1
					},
					smart: { temp: 0 }
				},
				w3: { device: {} }
			}
		}
	};
	assert.deepEqual(mapScrutiny(body), [
		{
			name: 'atelier/sda',
			model: 'ST2000',
			health: 'failed',
			reason: 'SMART en échec',
			temp: null,
			wear: null
		},
		{ name: 'nas/sdb', model: 'WDC WD40', health: 'ok', temp: 34, wear: null }
	]);
	assert.deepEqual(mapScrutiny({ success: false }), []);
});

test('Gatus : le dernier résultat de chaque sonde, en panne d’abord, et son alerte à son nom', async () => {
	const { mapGatus } = await import('#lib/providers/gatus.js');
	const { uptimeKumaAlert } = await import('#lib/providers/uptimekuma.js');
	const card = mapGatus([
		{
			name: 'Nextcloud',
			group: 'core',
			results: [
				{ success: false, duration: 1 },
				{ success: true, duration: 42_000_000 }
			]
		},
		{ name: 'Plex', results: [{ success: true }, { success: false, duration: 3_000_000_000 }] },
		{ name: 'Neuf', results: [] }
	]);
	assert.deepEqual(
		card.rows.map((row) => [row.name, row.state, row.ms]),
		[
			['Plex', 'down', 3000],
			['Neuf', 'pending', null],
			['core / Nextcloud', 'up', 42]
		]
	);
	assert.equal(card.up, 1);
	assert.equal(uptimeKumaAlert({ ...card, source: 'gatus' })?.title, '1 sonde de Gatus en panne');
	assert.equal(
		uptimeKumaAlert({ ...card, label: undefined })?.title,
		"1 sonde d'Uptime Kuma en panne"
	);
});

test('CrowdSec : les bannissements locaux, les plus récents d’abord, sans la liste communautaire', async () => {
	const { goDuration, mapCrowdsec } = await import('#lib/providers/crowdsec.js');
	assert.equal(goDuration('3h58m2.5s'), 3 * 3600000 + 58 * 60000 + 2500);
	assert.equal(goDuration('-12s'), -12000);
	assert.equal(goDuration('demain'), null);
	const card = mapCrowdsec([
		{
			value: '198.51.100.7',
			origin: 'crowdsec',
			type: 'ban',
			scenario: 'crowdsecurity/ssh-bf',
			duration: '1h'
		},
		{
			value: '203.0.113.9',
			origin: 'crowdsec',
			type: 'ban',
			scenario: 'crowdsecurity/ssh-bf',
			duration: '3h59m'
		},
		{ value: '192.0.2.44', origin: 'cscli', type: 'captcha', scenario: 'manual', duration: '20m' },
		{
			value: '198.51.100.200',
			origin: 'CAPI',
			type: 'ban',
			scenario: 'http:scan',
			duration: '160h'
		},
		{ value: '198.51.100.8', origin: 'crowdsec', type: 'ban', scenario: 'x/y', duration: '-3s' }
	]);
	assert.deepEqual(
		card.bans.map((ban) => [ban.value, ban.scenario, ban.manual]),
		[
			['203.0.113.9', 'ssh-bf', false],
			['198.51.100.7', 'ssh-bf', false],
			['192.0.2.44', 'manual', true]
		]
	);
	assert.deepEqual(card.scenarios[0], { name: 'ssh-bf', count: 2 });
	assert.equal(mapCrowdsec(null).total, 0);
});

test('Agenda iCal : événements du jour au mois, lignes repliées, répétitions simples, annulés écartés', async () => {
	const { parseIcal, icalDate } = await import('#lib/providers/ical.js');
	const text = [
		'BEGIN:VCALENDAR',
		'BEGIN:VEVENT',
		'DTSTART;TZID=Europe/Paris:20261203T093000',
		'SUMMARY:Dentiste\\, contrôle',
		'END:VEVENT',
		'BEGIN:VEVENT',
		'DTSTART;VALUE=DATE:19900105',
		'RRULE:FREQ=YEARLY',
		'SUMMARY:Anniversaire de',
		'  Camille',
		'END:VEVENT',
		'BEGIN:VEVENT',
		'DTSTART:20261130T180000Z',
		'RRULE:FREQ=WEEKLY;COUNT=3',
		'SUMMARY:Sport',
		'END:VEVENT',
		'BEGIN:VEVENT',
		'DTSTART:20261201',
		'STATUS:CANCELLED',
		'SUMMARY:Annulé',
		'END:VEVENT',
		'BEGIN:VEVENT',
		'DTSTART:20250101',
		'SUMMARY:Passé',
		'END:VEVENT',
		'END:VCALENDAR'
	].join('\r\n');
	const events = parseIcal(text, new Date(2026, 10, 29), new Date(2027, 0, 28));
	const seen = events
		.map(
			(event) =>
				`${event.date.getFullYear()}-${event.date.getMonth() + 1}-${event.date.getDate()} ${event.title}`
		)
		.sort();
	assert.deepEqual(
		seen.filter((line) => !line.includes('Sport')),
		['2026-12-3 Dentiste, contrôle', '2027-1-5 Anniversaire de Camille']
	);
	assert.equal(seen.filter((line) => line.includes('Sport')).length, 3);
	assert.equal(events.find((event) => event.title.startsWith('Dentiste'))?.timed, true);
	assert.equal(icalDate('2026-12-03'), null);
	assert.deepEqual(parseIcal('pas un agenda', new Date(), new Date()), []);
});

test('Agenda iCal : ses événements rejoignent les sorties de la carte Calendrier, par date', async () => {
	const { mapCalendar } = await import('#lib/providers/media.js');
	const now = new Date(2026, 10, 29, 12);
	const card = mapCalendar(
		[],
		[{ title: 'Un film', digitalRelease: new Date(2026, 11, 5).toISOString() }],
		now,
		[],
		[{ date: new Date(2026, 11, 2, 9, 30), title: 'Dentiste', source: 'perso · 09:30' }]
	);
	assert.deepEqual(
		card.items.map((item) => [item.day, item.title, item.source]),
		[
			['02', 'Dentiste', 'perso · 09:30'],
			['05', 'Un film', 'radarr']
		]
	);
});

test('Écoute : Navidrome et Audiobookshelf dans la forme des flux de la lecture en cours', async () => {
	const { mapNavidrome, mapAudiobookshelf } = await import('#lib/providers/listening.server.js');
	const now = mapNavidrome({
		'subsonic-response': {
			status: 'ok',
			nowPlaying: {
				entry: [
					{
						id: 't1',
						title: 'Nightcall',
						artist: 'Kavinsky',
						username: 'camille',
						minutesAgo: 1,
						playerName: 'Feishin'
					},
					{ id: 't2', title: 'Oublié', username: 'camille', minutesAgo: 90 }
				]
			}
		}
	});
	assert.deepEqual(
		now.map((stream) => [stream.title, stream.user, stream.player, stream.source]),
		[['Kavinsky — Nightcall', 'camille', 'Feishin', 'navidrome']]
	);
	assert.deepEqual(mapNavidrome({}), []);
	const at = 1_800_000_000_000;
	const session = (/** @type {string} */ id, /** @type {number | undefined} */ ago) => ({
		id,
		userId: 'u1',
		displayTitle: `Livre ${id}`,
		displayAuthor: 'William Gibson',
		currentTime: 1800,
		duration: 36000,
		deviceInfo: { clientName: 'Abs Android' },
		...(ago === undefined ? {} : { updatedAt: at - ago })
	});
	const books = mapAudiobookshelf(
		{
			usersOnline: [{ id: 'u1', username: 'alex' }],
			// Signalée il y a 10 s, il y a 3 min, il y a une heure, jamais (version ancienne).
			openSessions: [
				session('a', 10_000),
				session('b', 180_000),
				session('c', 3_600_000),
				session('d', undefined)
			]
		},
		at
	);
	assert.deepEqual(
		books.map((stream) => [
			stream.title,
			stream.user,
			stream.progress,
			stream.player,
			stream.state
		]),
		[
			['William Gibson — Livre a', 'alex', 5, 'Abs Android', 'playing'],
			['William Gibson — Livre b', 'alex', 5, 'Abs Android', 'paused'],
			['William Gibson — Livre d', 'alex', 5, 'Abs Android', 'playing']
		]
	);
});

test('Beszel : la machine nommée, en pourcentages, et une machine arrêtée met la carte hors ligne', async () => {
	const { mapBeszel } = await import('#lib/providers/beszel.js');
	const records = {
		items: [
			{
				name: 'atelier',
				status: 'up',
				info: {
					cpu: 12.4,
					mp: 48.6,
					dp: 93.2,
					dt: 51,
					u: 90061,
					t: 8,
					m: 'Intel N100',
					la: [0.42, 0.3, 0.2],
					b: 1.5
				}
			},
			{ name: 'nas', status: 'down', info: {} }
		]
	};
	const node = mapBeszel(records, 'Atelier');
	assert.equal(node.name, 'ATELIER');
	assert.equal(node.cpu, 12);
	assert.equal(node.ram, 49);
	assert.equal(node.spec, 'Intel N100 · 8t');
	assert.deepEqual(
		node.metrics.map((metric) => [metric.label, metric.value, metric.warn]),
		[
			['temp', '51 °C', false],
			['disque', '93.2 %', true]
		]
	);
	assert.equal(node.pressure, 'load 0.42');
	// Beszel 0.21 et plus : `bb` en octets/s, relevé sur un vrai hub ; `b` (Mo/s) avant.
	const legacy = mapBeszel(records, 'atelier').net;
	records.items[0].info = { ...records.items[0].info, b: undefined, bb: 1.5e6 };
	assert.equal(mapBeszel(records, 'atelier').net, legacy);
	assert.notEqual(legacy, '');
	assert.equal(mapBeszel(records).name, 'ATELIER');
	assert.throws(() => mapBeszel(records, 'nas'), /nas down/);
	assert.throws(() => mapBeszel(records, 'absente'), /ne connaît pas/);
});
