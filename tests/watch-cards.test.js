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
