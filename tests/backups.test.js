import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	backupsAlert,
	createPbs,
	lastTask,
	mapBackups,
	pbsSnapshot,
	vzdumpLog
} from '#lib/providers/backups.js';

const NOW = Date.UTC(2026, 10, 23, 12);
const DAY = 86_400_000;
const at = (/** @type {number} */ days) => (NOW - days * DAY) / 1000;

test('Sauvegardes : la dernière par machine, en retard d’abord, les machines sans sauvegarde en dernier', () => {
	const older = vzdumpLog(
		[
			{ t: "INFO: starting new backup job: vzdump --mode snapshot --storage 'nas'" },
			{ t: 'INFO: Starting Backup of VM 101 (lxc)' },
			{ t: 'INFO: archive file size: 8.55GB' },
			{ t: 'INFO: Finished Backup of VM 101 (00:04:14)' },
			{ t: 'INFO: Starting Backup of VM 108 (qemu)' },
			{ t: 'INFO: Finished Backup of VM 108 (00:09:00)' }
		],
		NOW - 20 * DAY
	);
	assert.equal(older.storage, 'nas');
	assert.equal(older.snapshots[0].size, Math.round(8.55 * 1024 ** 3));
	const recent = vzdumpLog(
		[
			{ t: 'INFO: Starting Backup of VM 101 (lxc)' },
			{ t: 'INFO: Finished Backup of VM 101 (00:04:14)' },
			{ t: 'INFO: Starting Backup of VM 102 (lxc)' },
			{ t: 'ERROR: Backup of VM 102 failed - no space left on device' }
		],
		NOW - 2 * DAY
	);
	const snapshots = [...older.snapshots, ...recent.snapshots];
	const card = mapBackups(snapshots, {
		now: NOW,
		guests: [
			{ id: '101', kind: 'ct', name: 'adguard' },
			{ id: '102', kind: 'ct', name: 'docker' },
			{ id: '108', kind: 'vm', name: 'win11' },
			{ id: '109', kind: 'ct', name: 'sandbox' }
		]
	});
	assert.deepEqual(
		card.items.map((item) => [item.name, item.state]),
		[
			['docker', 'failed'],
			['win11', 'late'],
			['adguard', 'ok'],
			['sandbox', 'none']
		]
	);
	assert.equal(card.items[2].count, 2);
	assert.equal(card.items[0].reason, 'no space left on device');
	assert.equal(card.items[2].ageMs, 2 * DAY);
	assert.deepEqual([card.total, card.late, card.failed], [3, 1, 1]);
	const alert = backupsAlert({ ...card, source: 'proxmox' });
	assert.equal(alert?.title, '2 sauvegardes en retard ou en échec');
	assert.match(alert?.meta ?? '', /docker, win11/);
});

test('Sauvegardes : la dernière tâche finie dit OK, avertissements compris, ou son erreur', () => {
	assert.equal(lastTask([], NOW), null);
	const tasks = [
		{ starttime: at(8), endtime: at(8), status: 'OK' },
		{ starttime: at(1), endtime: at(1), status: 'job errors' },
		{ starttime: at(0) }
	];
	assert.deepEqual(lastTask(tasks, NOW), { ageMs: DAY, ok: false, status: 'job errors' });
	assert.equal(lastTask([{ endtime: at(1), status: 'WARNINGS: 1' }], NOW)?.ok, true);
	const card = mapBackups([], { now: NOW, task: lastTask(tasks, NOW) });
	assert.equal(backupsAlert(card)?.title, 'Dernière sauvegarde en échec');
	assert.equal(backupsAlert(mapBackups([], { now: NOW })), null);
});

test('Proxmox Backup Server : datastores, instantanés nommés par leur commentaire, place additionnée', async () => {
	// createPbs lit l’heure réelle : ses instantanés se datent d’elle, pas de NOW.
	const ago = (/** @type {number} */ days) => (Date.now() - days * DAY) / 1000;
	/** @type {Record<string, any>} */
	const answers = {
		'/admin/datastore': [{ store: 'main' }],
		'/status/datastore-usage': [{ store: 'main', used: 400, total: 1000 }],
		'/nodes/localhost/tasks?typefilter=backup&limit=20': [{ endtime: ago(1), status: 'OK' }],
		'/admin/datastore/main/snapshots': [
			{
				'backup-type': 'vm',
				'backup-id': '103',
				'backup-time': ago(1),
				size: 50,
				comment: 'homeassistant'
			},
			{ 'backup-type': 'host', 'backup-id': 'nas', 'backup-time': ago(30), size: 10 }
		]
	};
	/** @type {string[]} */
	const seen = [];
	const read = createPbs(
		{ url: 'https://192.0.2.10:8007/', token: 'a@pbs!b:c' },
		async (url, options) => {
			seen.push(options.headers.Authorization);
			return { data: answers[url.replace('https://192.0.2.10:8007/api2/json', '')] };
		}
	);
	const card = await read();
	assert.deepEqual(
		card.items.map((item) => [item.name, item.state]),
		[
			['host nas', 'late'],
			['homeassistant', 'ok']
		]
	);
	assert.deepEqual(card.store, { used: 400, total: 1000 });
	assert.equal(card.task?.ok, true);
	assert.equal(seen[0], 'PBSAPIToken=a@pbs!b:c');
	assert.equal(pbsSnapshot({ 'backup-id': 7 }).kind, 'host');
});

test('Sauvegardes : vers PBS, la taille est la somme des archives', () => {
	const { snapshots } = vzdumpLog(
		[
			{ t: 'INFO: Starting Backup of VM 101 (lxc)' },
			{
				t: 'INFO: root.pxar: had to backup 0 B of 19.586 MiB (compressed 0 B) in 0.74 s (average 0 B/s)'
			},
			{ t: 'INFO: Finished Backup of VM 101 (00:00:02)' },
			{ t: 'INFO: Starting Backup of VM 102 (lxc)' },
			{ t: 'INFO: root.mpxar: had to backup 512 B of 512 B (compressed 90 B) in 0.10 s' },
			{ t: 'INFO: root.ppxar: had to backup 1.5 MiB of 2 GiB (compressed 1 MiB) in 9.10 s' },
			{ t: 'INFO: Finished Backup of VM 102 (00:00:12)' },
			{ t: 'INFO: Starting Backup of VM 103 (lxc)' },
			{ t: 'INFO: root.pxar: had to backup ? of ? in 1 s' },
			{ t: 'INFO: Finished Backup of VM 103 (00:00:02)' }
		],
		NOW
	);
	assert.deepEqual(
		snapshots.map((snapshot) => snapshot.size),
		[Math.round(19.586 * 1024 ** 2), 512 + 2 * 1024 ** 3, null]
	);
});
