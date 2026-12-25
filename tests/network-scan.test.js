import assert from 'node:assert/strict';
import test from 'node:test';
import { annotateFindings, fingerprintHttp, parseScanTargets } from '../src/lib/network/scan.js';

test('parseScanTargets : accepte RFC1918 /24, plages et IP uniques, refuse le public et > /24', () => {
	const slash24 = parseScanTargets('192.168.1.0/24');
	assert.equal(slash24.hosts.length, 254);
	assert.equal(slash24.hosts[0], '192.168.1.1');
	assert.equal(slash24.hosts.at(-1), '192.168.1.254');

	const range = parseScanTargets('10.0.0.10-12');
	assert.deepEqual(range.hosts, ['10.0.0.10', '10.0.0.11', '10.0.0.12']);

	const pub = parseScanTargets('8.8.8.8');
	assert.ok(pub.error);

	const tooBig = parseScanTargets('192.168.0.0/16');
	assert.ok(tooBig.error);
});

test('fingerprintHttp : identifie les services homelab courants', () => {
	const pve = fingerprintHttp({
		host: '192.168.1.10',
		port: 8006,
		tls: true,
		status: 200,
		body: '<title>Proxmox Virtual Environment</title>'
	});
	assert.equal(pve.kind, 'proxmox');
	assert.equal(pve.url, 'https://192.168.1.10:8006');

	const sonarr = fingerprintHttp({
		host: '192.168.1.20',
		port: 8989,
		tls: false,
		status: 200,
		body: '<title>Sonarr</title>'
	});
	assert.equal(sonarr.kind, 'sonarr');
	assert.equal(sonarr.url, 'http://192.168.1.20:8989');

	const ne = fingerprintHttp({
		host: '192.168.1.10',
		port: 9100,
		tls: false,
		status: 200,
		body: '# HELP node_cpu_seconds_total Seconds'
	});
	assert.equal(ne.kind, 'node-exporter');
	assert.equal(ne.url, 'http://192.168.1.10:9100/metrics');

	const shelly = fingerprintHttp({
		host: '192.168.1.30',
		port: 80,
		tls: false,
		status: 200,
		body: '{"sys":{"mac":"AABBCC"},"switch:0":{"apower":42.1}}'
	});
	assert.equal(shelly.kind, 'shelly');
	assert.equal(shelly.url, 'http://192.168.1.30');
});

test('annotateFindings : marque les sources et tuiles déjà présentes', () => {
	const annotated = annotateFindings(
		[
			{
				kind: 'sonarr',
				name: 'Sonarr',
				url: 'http://192.168.1.20:8989',
				host: '192.168.1.20',
				port: 8989,
				group: 'Médias',
				note: 'HTTP 200'
			},
			{
				kind: 'radarr',
				name: 'Radarr',
				url: 'http://192.168.1.20:7878',
				host: '192.168.1.20',
				port: 7878,
				group: 'Médias',
				note: 'HTTP 200'
			}
		],
		{
			services: ['Sonarr'],
			providers: { sonarr: { url: 'http://192.168.1.20:8989/' } }
		}
	);
	assert.equal(annotated[0].configured, true);
	assert.equal(annotated[0].tileExists, true);
	assert.equal(annotated[1].configured, false);
	assert.equal(annotated[1].tileExists, false);
});

test('annotateFindings : déduplique HTTP/HTTPS sur un même hôte (ex. Freebox OS)', () => {
	const deduped = annotateFindings(
		[
			fingerprintHttp({
				host: '192.168.1.254',
				port: 80,
				tls: false,
				status: 200,
				body: '<title>Freebox OS</title>'
			}),
			fingerprintHttp({
				host: '192.168.1.254',
				port: 443,
				tls: true,
				status: 200,
				body: '<title>Freebox OS</title>'
			})
		].map((item, i) => ({ ...item, host: '192.168.1.254', port: i === 0 ? 80 : 443 })),
		{
			services: [],
			providers: { freebox: { url: 'http://mafreebox.freebox.fr' } }
		}
	);
	assert.equal(deduped.length, 1);
	assert.equal(deduped[0].kind, 'freebox');
	assert.equal(deduped[0].configured, true);
	assert.equal(deduped[0].url, 'https://192.168.1.254');
});
