import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	mapBackrest,
	mapBorgmatic,
	mapDuplicati,
	mapKopia,
	mergeBackupCards
} from '#lib/providers/backups-ext.js';
import { mapBackups } from '#lib/providers/backups.js';
import { mapGarage, mapMinio, mapSyncthing, mergeSync, syncAlerts } from '#lib/providers/sync.js';

const NOW = Date.UTC(2026, 6, 15, 12, 0, 0);

test('sauvegardes hors Proxmox : Backrest, Kopia, Borgmatic, Duplicati + unification Proxmox', () => {
	const backrest = mapBackrest(
		{
			planSummaries: [
				{
					id: 'appdata-b2',
					protectedBytes: String(12 * 1024 ** 3),
					recentBackups: {
						timestampMs: [String(NOW - 2 * 3600_000)],
						status: ['STATUS_SUCCESS'],
						bytesAdded: ['525875']
					}
				}
			]
		},
		'backrest',
		{ maxDays: 8, now: NOW }
	);
	assert.equal(backrest.items[0].engine, 'BACKREST');
	assert.equal(backrest.items[0].state, 'ok');
	assert.equal(backrest.items[0].size, 12 * 1024 ** 3);

	const kopia = mapKopia(
		{
			sources: [
				{
					source: { host: 'nas', path: '/volume1/photos' },
					lastSnapshot: {
						startTime: new Date(NOW - 10 * 86_400_000).toISOString(),
						stats: { totalSize: 50 * 1024 ** 3 }
					}
				}
			]
		},
		'kopia',
		{ maxDays: 8, now: NOW }
	);
	assert.equal(kopia.items[0].engine, 'KOPIA');
	assert.equal(kopia.items[0].state, 'late');

	const borgMetrics = `
# HELP borgmatic_last_backup_timestamp_seconds Timestamp
borgmatic_last_backup_timestamp_seconds{repository="/mnt/borg/srv"} ${Math.floor((NOW - 3600_000) / 1000)}
borg_repository_deduplicated_compressed_size_bytes{repository="/mnt/borg/srv"} 8589934592
borgmatic_errors_total{repository="/mnt/borg/srv"} 1
`;
	const borg = mapBorgmatic(borgMetrics, 'borgmatic', { maxDays: 8, now: NOW });
	assert.equal(borg.items[0].name, 'srv');
	assert.equal(borg.items[0].state, 'failed');

	const dup = mapDuplicati(
		[
			{
				Backup: {
					ID: '1',
					Name: 'Documents Nextcloud',
					Metadata: {
						LastBackupDate: new Date(NOW - 5 * 3600_000).toISOString(),
						TargetFilesSize: 4096,
						LastErrorCount: 0
					}
				}
			}
		],
		'duplicati',
		{ maxDays: 8, now: NOW }
	);
	assert.equal(dup.items[0].engine, 'DUPLICATI');
	assert.equal(dup.items[0].state, 'ok');

	const pve = mapBackups(
		[{ id: '100', kind: 'vm', name: 'haos', at: NOW - 3600_000, size: 1024 }],
		{ maxDays: 8, now: NOW }
	);

	const unified = mergeBackupCards([pve, backrest, kopia, borg, dup]);
	assert.equal(unified.total, 5);
	assert.equal(unified.failed, 1);
	assert.equal(unified.late, 1);
	assert.ok(unified.items.some((/** @type {any} */ i) => i.group === 'proxmox'));
	assert.ok(unified.items.some((/** @type {any} */ i) => i.group === 'external'));
});

test('sync : Syncthing, MinIO Prometheus, Garage S3, fusion et alertes', () => {
	const st = mapSyncthing(
		{
			myId: 'SELF',
			foldersRaw: [
				{ id: 'docs', label: 'Docs', path: '/data/docs', paused: false },
				{ id: 'broken', label: 'Photos', path: '/data/photos', paused: false }
			],
			statuses: {
				docs: { state: 'idle', globalBytes: 2048, inSyncBytes: 2048, needTotalItems: 0, errors: 0 },
				broken: {
					state: 'error',
					globalBytes: 4096,
					inSyncBytes: 2048,
					needTotalItems: 3,
					errors: 2
				}
			},
			connections: {
				connections: {
					PEER1: { connected: true, inBytesTotal: 1000, outBytesTotal: 500 },
					PEER2: { connected: false, inBytesTotal: 0, outBytesTotal: 0 }
				}
			}
		},
		'syncthing'
	);
	assert.equal(st.onlinePeers, 1);
	assert.equal(st.totalPeers, 2);
	assert.equal(st.folders[0].pct, 100);
	assert.equal(st.folders[1].state, 'error');

	const minioProm = `
minio_cluster_capacity_usable_total_bytes 1000000000000
minio_cluster_capacity_usable_free_bytes 50000000000
minio_cluster_drive_online_total 3
minio_cluster_drive_offline_total 1
minio_cluster_usage_bucket_total 2
minio_bucket_usage_total_bytes{bucket="backups"} 800000000000
`;
	const minio = mapMinio(minioProm, 'minio-main', { healthy: true });
	assert.equal(minio.online, false);
	assert.equal(minio.buckets[0].name, 'backups');

	const garage = mapGarage(
		{ nodes: [{ isUp: true, dataPartition: { total: 5000 } }] },
		[{ globalAliases: ['media'], bytes: 1200, objects: 42 }],
		'garage-s3'
	);
	assert.equal(garage.engine, 'GARAGE');
	assert.equal(garage.buckets[0].name, 'media');

	const merged = mergeSync([st, minio, garage]);
	assert.equal(merged.errorCount, 2);
	const alerts = syncAlerts(merged);
	assert.ok(alerts.some((a) => a.id.startsWith('sync:folder:')));
	assert.ok(alerts.some((a) => a.id === 'sync:s3:down:minio-main'));
});
