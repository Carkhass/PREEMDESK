import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	boxPorts,
	mapRouter,
	pushRates,
	RATE_POINTS,
	routerAlerts
} from '#lib/providers/freebox.js';
import { setLocale } from '#lib/i18n/t.js';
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

test('Freebox : les bandes du Wi-Fi suivent la langue, changée après le chargement', () => {
	const bands = () =>
		mapRouter({
			connection: {},
			wifi: {
				config: {},
				aps: ['2d4g', '5g', '6g', '60g'].map((band) => ({ config: { band } }))
			}
		}).wifi?.bands.map((band) => band.name);
	try {
		setLocale('en-GB');
		assert.deepEqual(bands(), ['2.4 GHz', '5 GHz', '6 GHz', '60 GHz']);
		setLocale('fr-FR');
		assert.deepEqual(bands(), ['2,4 GHz', '5 GHz', '6 GHz', '60 GHz']);
	} finally {
		setLocale('fr-FR');
	}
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

test('Freebox : les ports de la box, leurs adresses et leur débit vu de l’appareil', () => {
	// La forme vue sur une Delta : vitesse en texte, liste vide parfois en objet, le SFP+ en 9999.
	const ports = boxPorts(
		[
			{
				id: 1,
				link: 'up',
				speed: '1000',
				mac_list: [
					{ mac: 'AA:BB:CC:DD:EE:01', hostname: 'pc' },
					{ mac: 'aa:bb:cc:dd:ee:02', hostname: 'nas' },
					{ mac: 'pas une mac' }
				]
			},
			{ id: 2, link: 'up', speed: '1000', mac_list: [{ mac: 'aa:bb:cc:dd:ee:03' }] },
			{ id: 5, link: 'down', speed: '10', mac_list: {} },
			{ id: 9999, link: 'down', speed: '10000' },
			null
		],
		{ 1: { rx_bytes_rate: 415178, tx_bytes_rate: 374682 } }
	);
	assert.deepEqual(ports[0], {
		id: 1,
		label: 'LAN 1',
		sfp: false,
		linked: true,
		speed: 1000,
		macs: ['aa:bb:cc:dd:ee:01', 'aa:bb:cc:dd:ee:02'],
		down: 374682,
		up: 415178
	});
	// Un débit qui n'a pas répondu manque ; un port débranché n'a ni vitesse ni débit.
	assert.deepEqual([ports[1].down, ports[1].up, ports[1].macs.length], [null, null, 1]);
	assert.deepEqual([ports[2].linked, ports[2].speed, ports[2].macs], [false, 0, []]);
	assert.deepEqual([ports[3].label, ports[3].sfp], ['SFP+', true]);
	assert.equal(ports.length, 4);
});
