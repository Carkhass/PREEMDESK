import { openAddress } from '#lib/config/instances.js';
import { request } from './http.server.js';
import { mapGarage, mapMinio, mapSyncthing } from './sync.js';

/**
 * Lit une source Syncthing ou S3 (MinIO / Garage) pour la carte `sync`.
 * @param {import('#lib/config/instances.js').Instance} inst
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export async function readSyncInstance(inst, json) {
	const cfg = inst.config ?? {};
	const base = String(cfg.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(cfg.insecure);
	const href = openAddress(cfg);

	if (inst.kind === 'syncthing') {
		const headers = { 'X-API-Key': String(cfg.key ?? '') };
		const [status, foldersRaw, stats, connections] = await Promise.all([
			json(`${base}/rest/system/status`, { headers, insecure, label: inst.name }),
			json(`${base}/rest/config/folders`, { headers, insecure, label: inst.name }),
			json(`${base}/rest/stats/folder`, { headers, insecure, label: inst.name }).catch(() => ({})),
			json(`${base}/rest/system/connections`, { headers, insecure, label: inst.name }).catch(
				() => ({})
			)
		]);
		const list = Array.isArray(foldersRaw) ? foldersRaw : [];
		/** @type {Record<string, any>} */
		const statuses = {};
		// Cap à 12 dossiers en parallèle pour garder une latence minimale.
		await Promise.all(
			list.slice(0, 12).map(async (f) => {
				const id = String(f?.id ?? '');
				if (!id || f?.paused) return;
				const st = await json(`${base}/rest/db/status?folder=${encodeURIComponent(id)}`, {
					headers,
					insecure,
					label: inst.name
				}).catch(() => null);
				if (st) statuses[id] = st;
			})
		);
		return mapSyncthing(
			{
				foldersRaw: list,
				stats: stats ?? {},
				statuses,
				connections: connections ?? {},
				myId: String(status?.myID ?? '')
			},
			inst.name,
			{ href }
		);
	}

	// MinIO ou Garage S3
	/** @type {Record<string, string>} */
	const headers = cfg.key ? { Authorization: `Bearer ${String(cfg.key)}` } : {};
	const minioRes = await request(`${base}/minio/v2/metrics/cluster`, {
		headers,
		insecure,
		timeoutMs: 4500
	}).catch(() => null);
	if (minioRes && minioRes.status >= 200 && minioRes.status < 300) {
		const healthRes = await request(`${base}/minio/health/cluster`, {
			headers,
			insecure,
			timeoutMs: 3000
		}).catch(() => null);
		const healthy = !healthRes || (healthRes.status >= 200 && healthRes.status < 300);
		return mapMinio(minioRes.body, inst.name, { href, healthy });
	}

	const healthOnly = await request(`${base}/minio/health/cluster`, {
		headers,
		insecure,
		timeoutMs: 3000
	}).catch(() => null);
	if (healthOnly && healthOnly.status >= 200 && healthOnly.status < 300) {
		return mapMinio('', inst.name, { href, healthy: true });
	}

	const garageStatus = await json(`${base}/v1/status`, {
		headers,
		insecure,
		label: inst.name
	});
	const garageList = await json(`${base}/v1/bucket?list`, {
		headers,
		insecure,
		label: inst.name
	}).catch(() => []);
	const bucketSummary = Array.isArray(garageList) ? garageList.slice(0, 8) : [];
	const garageBuckets = await Promise.all(
		bucketSummary.map((b) =>
			b?.id
				? json(`${base}/v1/bucket?id=${encodeURIComponent(String(b.id))}`, {
						headers,
						insecure,
						label: inst.name
					}).catch(() => b)
				: b
		)
	);
	return mapGarage(garageStatus, garageBuckets, inst.name, { href });
}
