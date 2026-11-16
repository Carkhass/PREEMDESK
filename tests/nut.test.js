import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { buildAlerts } from '#lib/providers/alerts.js';
import {
	mapUps,
	parseNutAddress,
	parseUpsList,
	parseUpsVars,
	runtimeLabel,
	upsAlerts,
	upsState
} from '#lib/providers/nut.js';
import { readNut } from '#lib/providers/nut.server.js';

const VARS = {
	'device.mfr': 'EATON',
	'device.model': '5E 850i',
	'ups.status': 'OL CHRG',
	'ups.load': '20',
	'ups.realpower.nominal': '480',
	'battery.charge': '87',
	'battery.runtime': '1530',
	'input.voltage': '231.0'
};

test('NUT : adresse, liste et variables', () => {
	assert.deepEqual(parseNutAddress('192.168.1.7'), { host: '192.168.1.7', port: 3493 });
	assert.deepEqual(parseNutAddress(' nas.lan:3500 '), { host: 'nas.lan', port: 3500 });
	assert.deepEqual(parseNutAddress('[fd00::1]:3493'), { host: 'fd00::1', port: 3493 });
	assert.equal(parseNutAddress('http://nas.lan'), null);
	assert.equal(parseNutAddress('nas.lan:99999'), null);
	assert.deepEqual(parseUpsList('BEGIN LIST UPS\nUPS eaton "Eaton \\"5E\\""\nEND LIST UPS\n'), [
		{ name: 'eaton', description: 'Eaton "5E"' }
	]);
	assert.deepEqual(
		parseUpsVars(
			'BEGIN LIST VAR eaton\nVAR eaton battery.charge "100"\nVAR eaton ups.status "OL"\n'
		),
		{ 'battery.charge': '100', 'ups.status': 'OL' }
	);
});

test('NUT : état, puissance et autonomie', () => {
	assert.equal(upsState('OL CHRG').state, 'line');
	assert.equal(upsState('OL CHRG').charging, true);
	assert.equal(upsState('OB DISCHRG').state, 'battery');
	// Batterie faible passe avant « sur batterie » : c'est là que les machines s'éteignent.
	assert.equal(upsState('OB LB').state, 'low');
	assert.equal(upsState('OL RB').replace, true);
	assert.equal(upsState('').state, 'unknown');

	const ups = mapUps('eaton', VARS);
	assert.equal(ups.model, 'EATON 5E 850i');
	// Un modèle qui contient déjà son fabricant ne le répète pas.
	assert.equal(
		mapUps('x', { 'device.mfr': 'EATON', 'device.model': 'Eaton 3S 850' }).model,
		'Eaton 3S 850'
	);
	assert.equal(ups.trendUnit, 'W');
	assert.equal(mapUps('x', { 'ups.load': '20' }).trendUnit, '%');
	// Pas de puissance mesurée : déduite de la charge et de la puissance nominale, et signalée.
	assert.equal(ups.power, 96);
	assert.equal(ups.estimated, true);
	assert.equal(mapUps('x', { ...VARS, 'ups.realpower': '101' }).power, 101);
	assert.equal(mapUps('x', { ...VARS, 'ups.realpower': '101' }).estimated, false);
	// Ni mesure ni puissance nominale : rien d'inventé.
	assert.equal(mapUps('x', { 'ups.load': '20' }).power, null);
	assert.equal(mapUps('x', { 'battery.charge': 'n/a' }).charge, null);
	assert.equal(runtimeLabel(1530), '25 min');
	assert.equal(runtimeLabel(3900), '1 h 05');
	assert.equal(runtimeLabel(null), '—');
});

test('NUT : une coupure est critique, une batterie usée suit la gravité de la source', () => {
	const onLine = mapUps('eaton', VARS);
	assert.deepEqual(upsAlerts([onLine], 'warning'), []);
	const cut = upsAlerts([mapUps('eaton', { ...VARS, 'ups.status': 'OB DISCHRG' })], 'info');
	assert.equal(cut.length, 1);
	assert.equal(cut[0].severity, 'critical');
	assert.match(cut[0].title, /sur batterie/);
	assert.match(cut[0].meta, /batterie 87 % · autonomie 25 min/);
	const low = upsAlerts([mapUps('eaton', { ...VARS, 'ups.status': 'OB LB' })], 'warning');
	assert.match(low[0].title, /batterie faible/);
	const worn = upsAlerts([mapUps('eaton', { ...VARS, 'ups.status': 'OL RB' })], 'warning');
	assert.deepEqual(
		worn.map((alert) => alert.severity),
		['warning']
	);
	// Passées par buildAlerts : la batterie à remplacer en « info » disparaît, la coupure reste.
	const built = buildAlerts(
		{ ups: [mapUps('eaton', { ...VARS, 'ups.status': 'OB RB' })] },
		{ providers: { nut: { severity: 'info' } } }
	);
	assert.deepEqual(
		built.map((alert) => alert.id),
		['ups:eaton:power']
	);
});

test('NUT : lit un serveur, sans jamais rien lui commander', async () => {
	/** @type {string[]} */
	const received = [];
	const server = net.createServer((socket) => {
		socket.setEncoding('utf8');
		socket.on('data', (chunk) => {
			for (const line of String(chunk).split('\n').filter(Boolean)) {
				received.push(line);
				if (line === 'LIST UPS') {
					socket.write('BEGIN LIST UPS\nUPS eaton "Eaton"\nUPS spare "Autre"\nEND LIST UPS\n');
				} else if (line.startsWith('LIST VAR ')) {
					const name = line.slice(9);
					if (name === 'nope') socket.write('ERR UNKNOWN-UPS\n');
					else {
						// Envoyée en deux morceaux : la réponse n'arrive pas toujours d'un bloc.
						socket.write(`BEGIN LIST VAR ${name}\nVAR ${name} battery.charge "100"\n`);
						setTimeout(
							() => socket.write(`VAR ${name} ups.status "OL"\nEND LIST VAR ${name}\n`),
							20
						);
					}
				}
			}
		});
	});
	await new Promise((done) => server.listen(0, '127.0.0.1', () => done(null)));
	const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
	try {
		const all = await readNut(`127.0.0.1:${port}`);
		assert.deepEqual(
			all.map((ups) => [ups.name, ups.vars['ups.status']]),
			[
				['eaton', 'OL'],
				['spare', 'OL']
			]
		);
		const one = await readNut(`127.0.0.1:${port}`, 'eaton');
		assert.equal(one.length, 1);
		await assert.rejects(readNut(`127.0.0.1:${port}`, 'nope'), { code: 'UNKNOWN-UPS' });
		// Que des lectures, et une déconnexion propre.
		assert.ok(received.every((line) => /^(LIST (UPS|VAR \S+)|LOGOUT)$/.test(line)));
	} finally {
		server.close();
	}
});
