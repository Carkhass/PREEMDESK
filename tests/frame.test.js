import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { frameOrigins } from '#lib/frame.js';
import { probeCertificate, untrustedOrigins } from '#lib/frame.server.js';

/** Chaque test part sans verdict gardé. */
const forgetCertificates = () => /** @type {any} */ (globalThis).__preemdeskCertificates?.clear();

/**
 * Une fausse connexion TLS, qui répond comme un service le ferait.
 * @param {Record<string, 'valid' | 'self-signed' | 'refused' | 'silent'>} services par hôte
 * @param {string[]} [calls] chaque hôte contacté, dans l'ordre
 */
function fakeConnect(services, calls = []) {
	return (/** @type {any} */ options) => {
		calls.push(
			`${options.host}:${options.port}${options.servername ? ` (${options.servername})` : ''}`
		);
		const socket = /** @type {any} */ (new EventEmitter());
		socket.destroyed = false;
		socket.destroy = () => (socket.destroyed = true);
		socket.setTimeout = (/** @type {number} */ _ms, /** @type {() => void} */ onTimeout) => {
			if (services[options.host] === 'silent') setImmediate(onTimeout);
		};
		setImmediate(() => {
			const behaviour = services[options.host];
			if (behaviour === 'valid') {
				socket.authorized = true;
				socket.emit('secureConnect');
			} else if (behaviour === 'self-signed') {
				socket.authorized = false;
				socket.authorizationError = 'DEPTH_ZERO_SELF_SIGNED_CERT';
				socket.emit('secureConnect');
			} else if (behaviour === 'refused') {
				socket.emit(
					'error',
					Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })
				);
			}
		});
		return socket;
	};
}

test('fenêtre : les origines à vérifier, celles que la page peut ouvrir', () => {
	const config = {
		services: [
			{
				items: [
					{ name: 'A', href: 'https://a.example.org/app' },
					{ name: 'B', href: 'http://10.0.0.5:8080' },
					{ name: 'C', href: 'invalide' }
				]
			}
		],
		providers: {
			portainer: { url: 'https://10.0.0.20:9443', key: 'x' },
			proxmox: { url: 'https://10.0.0.10:8006', href: 'https://pve.example.org' },
			doublon: { url: 'https://a.example.org' }
		}
	};
	assert.deepEqual(frameOrigins(config), [
		'https://a.example.org',
		'https://10.0.0.20:9443',
		'https://pve.example.org'
	]);
	assert.deepEqual(frameOrigins({}), []);
});

test('fenêtre : une poignée de main TLS rend un verdict', async () => {
	const calls = /** @type {string[]} */ ([]);
	const connect = /** @type {any} */ (
		fakeConnect(
			{
				'ok.example.org': 'valid',
				'10.0.0.20': 'self-signed',
				'off.example.org': 'refused',
				'lent.example.org': 'silent'
			},
			calls
		)
	);
	assert.deepEqual(await probeCertificate('https://ok.example.org', connect), { verdict: 'valid' });
	assert.deepEqual(await probeCertificate('https://10.0.0.20:9443', connect), {
		verdict: 'invalid',
		reason: 'DEPTH_ZERO_SELF_SIGNED_CERT'
	});
	assert.deepEqual(await probeCertificate('https://off.example.org', connect), {
		verdict: 'unknown',
		reason: 'ECONNREFUSED'
	});
	assert.equal((await probeCertificate('https://lent.example.org', connect)).verdict, 'unknown');
	// Le nom pour un hôte, pas pour une IP ; le port 443 par défaut.
	assert.deepEqual(calls.slice(0, 2), ['ok.example.org:443 (ok.example.org)', '10.0.0.20:9443']);
});

test('fenêtre : seuls les certificats refusés écartent un service, et le verdict tient une heure', async () => {
	forgetCertificates();
	const calls = /** @type {string[]} */ ([]);
	const connect = /** @type {any} */ (
		fakeConnect(
			{ 'ok.example.org': 'valid', '10.0.0.20': 'self-signed', 'off.example.org': 'refused' },
			calls
		)
	);
	let now = 1_000_000;
	const clock = () => now;
	const origins = [
		'https://ok.example.org',
		'https://10.0.0.20:9443',
		'https://off.example.org',
		'http://10.0.0.5:8080'
	];
	const info = console.info;
	console.info = () => {};
	try {
		// Injoignable n'est pas refusé : le service reste dans la page, comme avant.
		assert.deepEqual(await untrustedOrigins(origins, { connect, clock }), [
			'https://10.0.0.20:9443'
		]);
		assert.equal(calls.length, 3, 'le http ne se sonde pas');
		await untrustedOrigins(origins, { connect, clock });
		assert.equal(calls.length, 3, 'un verdict récent se garde');
		now += 6 * 60 * 1000;
		await untrustedOrigins(origins, { connect, clock });
		assert.equal(calls.length, 4, 'un service injoignable se ressonde plus tôt');
		now += 60 * 60 * 1000;
		assert.deepEqual(await untrustedOrigins(origins, { connect, clock }), [
			'https://10.0.0.20:9443'
		]);
		assert.equal(calls.length, 7);
	} finally {
		console.info = info;
	}
});

test('fenêtre : la page n’attend pas un service trop lent', async () => {
	forgetCertificates();
	const connect = /** @type {any} */ (
		() => {
			const socket = /** @type {any} */ (new EventEmitter());
			socket.destroy = () => {};
			socket.setTimeout = () => {};
			return socket;
		}
	);
	const started = Date.now();
	assert.deepEqual(await untrustedOrigins(['https://lent.example.org'], { connect, wait: 50 }), []);
	assert.ok(Date.now() - started < 1000);
	forgetCertificates();
});
