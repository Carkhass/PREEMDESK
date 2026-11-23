import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	createSynology,
	mapSynologyGuests,
	mapSynologyNode,
	mapSynologyStorage,
	synologyError
} from '#lib/providers/synology.js';

const GIB = 1024 ** 3;
/** Un DSM 7 tel que son API web le décrit (champs de sa documentation, non vérifiés sur une machine). */
const DATA = {
	info: {
		model: 'DS920+',
		ram: 8192,
		version_string: 'DSM 7.2.2-72806',
		uptime: 86400 + 3600 * 5,
		temperature: 44,
		temperature_warn: false
	},
	use: {
		cpu: { user_load: 7, system_load: 3, other_load: 1 },
		memory: {
			total_real: 8 * 1024 * 1024,
			avail_real: 2 * 1024 * 1024,
			cached: 3 * 1024 * 1024,
			buffer: 0,
			real_usage: 37
		},
		network: [
			{ device: 'total', rx: 4096, tx: 2048 },
			{ device: 'eth0', rx: 4096, tx: 2048 }
		]
	},
	storage: {
		disks: [
			{ id: 'sata1', name: 'Drive 1', temp: 38 },
			{ id: 'sata2', name: 'Drive 2', temp: 51 }
		],
		volumes: [
			{
				id: 'volume_1',
				display_name: 'Volume 1',
				status: 'normal',
				size: { total: String(8 * GIB), used: String(2 * GIB) }
			},
			{
				id: 'volume_2',
				display_name: 'Volume 2',
				status: 'degraded',
				size: { total: String(4 * GIB), used: String(3.6 * GIB) }
			}
		]
	},
	containers: [
		{ name: 'jellyfin', status: 'running' },
		{ name: 'immich', status: 'stopped' }
	],
	vms: [{ guest_name: 'debian', status: 'running' }]
};

test('Synology : la carte Hyperviseur', () => {
	const node = mapSynologyNode(DATA);
	assert.equal(node.name, 'DS920+');
	assert.equal(node.spec, 'DSM 7.2.2-72806 · 8 Go');
	assert.equal(node.uptime, '1j 05h');
	assert.equal(node.cpu, 11);
	assert.equal(node.ram, 37);
	assert.equal(node.ramDetail, '3/8 G');
	assert.equal(node.metrics[0].label, 'temp');
	assert.equal(node.metrics[0].warn, false);
	assert.deepEqual(
		node.disks.map((/** @type {any} */ disk) => [disk.label, disk.warn]),
		[
			['Drive 1', false],
			['Drive 2', true]
		]
	);
	assert.equal(node.net, '↓ 4.0 Ko/s · ↑ 2.0 Ko/s');
	assert.equal(node.pressure, '2 volumes · 1 en défaut');
});

test('Synology : un volume dégradé porte son problème, pour l’alerte critique', () => {
	const storage = mapSynologyStorage(DATA);
	assert.equal(storage.note, '2 disques · 1 volume en défaut');
	assert.equal(storage.volumes[0].name, 'Volume 1');
	assert.equal(storage.volumes[0].pct, 25);
	assert.equal(storage.volumes[1].problem, 'degraded');
	assert.equal(storage.volumes[1].alert, true);
});

test('Synology : les VM puis les conteneurs', () => {
	const { guests } = mapSynologyGuests(DATA, 'https://nas');
	assert.deepEqual(
		guests.map((guest) => [guest.kind, guest.name, guest.status]),
		[
			['VM', 'debian', 'running'],
			['Docker', 'jellyfin', 'running'],
			['Docker', 'immich', 'stopped']
		]
	);
});

test('Synology : sans réponse, rien ne casse', () => {
	const node = mapSynologyNode({});
	assert.equal(node.cpu, 0);
	assert.equal(node.uptime, '—');
	assert.equal(mapSynologyStorage({}).volumes.length, 0);
});

test('Synology : les refus de DSM, dits clairement', () => {
	assert.equal(synologyError(400), 'Synology : identifiants refusés');
	assert.match(synologyError(403), /double authentification/);
});

test('Synology : une session, rouverte quand DSM l’a fermée ; rien dans l’adresse', async () => {
	/** @type {{ url: string, form: URLSearchParams }[]} */
	const sent = [];
	let logins = 0;
	let expired = true;
	const json = async (/** @type {string} */ url, /** @type {any} */ options) => {
		const form = new URLSearchParams(options.body);
		sent.push({ url, form });
		const api = form.get('api');
		if (api === 'SYNO.API.Auth') {
			logins += 1;
			return form.get('passwd') === 'secret'
				? { success: true, data: { sid: `sid${logins}` } }
				: { success: false, error: { code: 400 } };
		}
		if (api === 'SYNO.Core.System.Utilization') {
			// La première session a expiré entre-temps (code 119).
			if (expired) {
				expired = false;
				return { success: false, error: { code: 119 } };
			}
			return { success: true, data: DATA.use };
		}
		return { success: false, error: { code: 102 } };
	};
	const synology = createSynology(
		{ url: 'https://nas-test-1:5001', login: 'preemdesk!secret' },
		json
	);
	assert.deepEqual(await synology.sample(), { cpu: 11, ram: 37 });
	assert.equal(logins, 2);
	assert.equal(sent.at(-1)?.form.get('_sid'), 'sid2');
	assert.ok(sent.every(({ url }) => url === 'https://nas-test-1:5001/webapi/entry.cgi'));
	const refused = createSynology({ url: 'https://nas-test-2:5001', login: 'preemdesk!faux' }, json);
	await assert.rejects(refused.sample(), /identifiants refusés/);
});
