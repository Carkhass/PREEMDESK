import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapRouter, pushRates, RATE_POINTS, routerAlerts } from '#lib/providers/freebox.js';
import { redeemPairing, sessionPassword } from '#lib/providers/freebox.server.js';

test('Freebox : la ligne, ses débits en octets, les appareils, le Wi-Fi et la box', () => {
	const router = mapRouter({
		connection: {
			state: 'up',
			media: 'ftth',
			rate_down: 1_250_000,
			rate_up: 50_000,
			bandwidth_down: 8_000_000_000,
			bandwidth_up: 700_000_000
		},
		hosts: [
			{ primary_name: 'NAS', active: true, access_point: { connectivity_type: 'ethernet' } },
			{
				primary_name: 'Téléphone',
				active: false,
				reachable: true,
				access_point: { connectivity_type: 'wifi' }
			},
			{ primary_name: 'Vieux PC', active: false, reachable: false }
		],
		system: { board_name: 'fbxgw7r', uptime_val: 3600, temp_cpum: 61, temp_sw: 48, fan_rpm: 1700 },
		wifi: {
			config: { enabled: true },
			aps: [
				{ name: '2.4G', config: { band: '2d4g' }, status: { state: 'active' } },
				{ name: '5G', config: { band: '5g' }, status: { state: 'disabled' } }
			]
		}
	});
	assert.equal(router.state, 'up');
	assert.equal(router.maxDown, 1_000_000_000);
	const { list, ...devices } = router.devices ?? {};
	assert.deepEqual(devices, { online: 2, known: 3, wifi: 1, names: ['NAS', 'Téléphone'] });
	assert.equal(list?.length, 3);
	assert.deepEqual(router.wifi?.bands, [
		{ name: '2,4 GHz', active: true },
		{ name: '5 GHz', active: false }
	]);
	assert.deepEqual(router.box, { model: 'fbxgw7r', uptime: 3600, temp: 61, fan: 1700 });
	// Les box récentes listent leurs capteurs ; sans appareils ni Wi-Fi lus, la carte s'en passe.
	const recent = mapRouter({
		connection: { state: 'down' },
		system: { sensors: [{ id: 'temp_cpu0', value: 70 }], fans: [{ id: 'fan0', value: 2100 }] }
	});
	assert.equal(recent.box?.temp, 70);
	assert.equal(recent.devices, null);
	assert.equal(recent.down, null);
});

test('Freebox : ligne coupée critique, reconnexion en avertissement', () => {
	assert.deepEqual(routerAlerts({ state: 'up' }), []);
	assert.equal(routerAlerts({ state: 'down' }, 'Freebox')[0].severity, 'critical');
	assert.match(
		routerAlerts({ state: 'down' }, 'Freebox')[0].title,
		/Freebox : connexion Internet coupée/
	);
	assert.equal(routerAlerts({ state: 'going_up' })[0].severity, 'warning');
	assert.deepEqual(routerAlerts(null), []);
});

test('Freebox : courbes bornées, mot de passe de session, référence d’appairage', () => {
	let history = {
		down: /** @type {(number | null)[]} */ ([]),
		up: /** @type {(number | null)[]} */ ([])
	};
	for (let i = 0; i < RATE_POINTS + 5; i++) history = pushRates(history, i, null);
	assert.equal(history.down.length, RATE_POINTS);
	assert.equal(history.down.at(-1), RATE_POINTS + 4);
	assert.equal(
		sessionPassword('jeton', 'defi'),
		createHmac('sha1', 'jeton').update('defi').digest('hex')
	);
	assert.match(sessionPassword('jeton', 'defi'), /^[0-9a-f]{40}$/);
	// Une valeur ordinaire passe ; une référence inconnue ne devient jamais un jeton.
	assert.equal(redeemPairing('un-jeton-saisi', 'http://box'), 'un-jeton-saisi');
	assert.equal(redeemPairing(`pairing:${'a'.repeat(32)}`, 'http://box'), '');
});
