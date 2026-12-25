import { t } from '#lib/i18n/t.js';

/**
 * Normalisation Syncthing + MinIO / Garage S3 pour la carte `sync` (`FICHIERS // SYNC & S3`)
 * et génération des alertes POULS.
 */

/**
 * @param {{
 *   foldersRaw?: any[],
 *   stats?: Record<string, any>,
 *   statuses?: Record<string, any>,
 *   connections?: any,
 *   myId?: string
 * }} raw
 * @param {string} source
 * @param {{ href?: string | null }} [opts]
 */
export function mapSyncthing(raw, source, { href = null } = {}) {
	const conns = raw?.connections?.connections ?? {};
	const peerIds = Object.keys(conns).filter((id) => id !== raw?.myId);
	const onlinePeers = peerIds.filter((id) => Boolean(conns[id]?.connected)).length;
	const totalRx = peerIds.reduce((s, id) => s + (Number(conns[id]?.inBytesTotal) || 0), 0);
	const totalTx = peerIds.reduce((s, id) => s + (Number(conns[id]?.outBytesTotal) || 0), 0);

	const cfgFolders = Array.isArray(raw?.foldersRaw) ? raw.foldersRaw : [];
	const folders = cfgFolders.map((f) => {
		const id = String(f.id ?? '');
		const label = String(f.label || id);
		const st = raw?.statuses?.[id] ?? {};
		const stat = raw?.stats?.[id] ?? {};
		const globalBytes = Number(st.globalBytes ?? stat.globalBytes ?? 0);
		const inSyncBytes = Number(st.inSyncBytes ?? globalBytes);
		const needBytes = Number(st.needBytes ?? 0);
		const needItems = Number(st.needTotalItems ?? st.needFiles ?? 0);
		const errors = Number(st.errors ?? st.pullErrors ?? 0);
		const paused = Boolean(f.paused);
		const pct = paused
			? null
			: globalBytes > 0
				? Math.max(0, Math.min(100, Math.round((inSyncBytes / globalBytes) * 100)))
				: needItems === 0
					? 100
					: 0;
		const stateRaw = String(st.state ?? (paused ? 'paused' : 'idle'));
		const state = paused
			? 'paused'
			: errors > 0 || stateRaw === 'error'
				? 'error'
				: needItems > 0 || stateRaw === 'syncing'
					? 'syncing'
					: 'idle';

		return {
			id,
			name: label,
			source,
			path: String(f.path ?? ''),
			state,
			pct,
			globalBytes,
			needBytes,
			needItems,
			errors,
			lastScan: st.stateChanged ?? stat.lastScan ?? null
		};
	});

	return {
		kind: /** @type {'syncthing'} */ ('syncthing'),
		source,
		href,
		online: true,
		onlinePeers,
		totalPeers: peerIds.length,
		totalRx,
		totalTx,
		folders
	};
}

/**
 * MinIO (`/minio/v2/metrics/cluster` texte Prometheus + `/minio/health/cluster`).
 * @param {string} metricsText
 * @param {string} source
 * @param {{ href?: string | null, healthy?: boolean }} [opts]
 */
export function mapMinio(metricsText, source, { href = null, healthy = true } = {}) {
	let usedBytes = 0;
	let freeBytes = 0;
	let totalBytes = 0;
	let drivesOnline = 0;
	let drivesOffline = 0;
	let bucketsCount = 0;
	/** @type {Map<string, { name: string, bytes: number, objects: number }>} */
	const bucketMap = new Map();

	for (const line of String(metricsText ?? '').split(/\r?\n/)) {
		if (!line || line.startsWith('#')) continue;
		const m =
			/^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{([^}]*)\})?\s+([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i.exec(
				line.trim()
			);
		if (!m) continue;
		const [, name, labelsRaw = '', valStr] = m;
		const val = Number(valStr);
		if (!Number.isFinite(val)) continue;
		if (name === 'minio_cluster_capacity_usable_total_bytes') totalBytes = val;
		else if (name === 'minio_cluster_capacity_usable_free_bytes') freeBytes = val;
		else if (name === 'minio_cluster_usage_total_bytes') usedBytes = val;
		else if (name === 'minio_cluster_drive_online_total') drivesOnline = val;
		else if (name === 'minio_cluster_drive_offline_total') drivesOffline = val;
		else if (name === 'minio_cluster_usage_bucket_total') bucketsCount = val;
		else if (
			name === 'minio_bucket_usage_total_bytes' ||
			name === 'minio_bucket_usage_object_total'
		) {
			const b = /bucket="([^"]+)"/.exec(labelsRaw)?.[1];
			if (!b) continue;
			const cur = bucketMap.get(b) ?? { name: b, bytes: 0, objects: 0 };
			if (name === 'minio_bucket_usage_total_bytes') cur.bytes = val;
			else cur.objects = val;
			bucketMap.set(b, cur);
		}
	}
	if (!usedBytes && totalBytes > 0 && freeBytes >= 0) {
		usedBytes = Math.max(0, totalBytes - freeBytes);
	}
	const buckets = [...bucketMap.values()].sort((a, b) => b.bytes - a.bytes);
	return {
		kind: /** @type {'s3'} */ ('s3'),
		engine: 'MINIO',
		source,
		href,
		online: healthy && drivesOffline === 0,
		usedBytes,
		totalBytes,
		drivesOnline,
		drivesOffline,
		bucketsCount: bucketsCount || buckets.length,
		buckets: buckets.slice(0, 8)
	};
}

/**
 * Garage S3 (`/v1/status` + `/v1/bucket?list`).
 * @param {any} statusData
 * @param {any} bucketsData
 * @param {string} source
 * @param {{ href?: string | null }} [opts]
 */
export function mapGarage(statusData, bucketsData, source, { href = null } = {}) {
	const nodes = Array.isArray(statusData?.nodes) ? statusData.nodes : [];
	const onlineNodes = nodes.filter((/** @type {any} */ n) => n?.isUp !== false).length;
	const offlineNodes = Math.max(0, nodes.length - onlineNodes);
	const list = Array.isArray(bucketsData) ? bucketsData : [];
	const buckets = list.map((/** @type {any} */ b) => ({
		name: String(b?.globalAliases?.[0] ?? b?.id ?? 'bucket').slice(0, 32),
		bytes: Number(b?.bytes ?? 0),
		objects: Number(b?.objects ?? 0)
	}));
	const usedBytes = buckets.reduce(
		(/** @type {number} */ s, /** @type {any} */ b) => s + b.bytes,
		0
	);
	const totalBytes = nodes.reduce(
		(/** @type {number} */ s, /** @type {any} */ n) =>
			s + (Number(n?.role?.capacity ?? n?.dataPartition?.total ?? 0) || 0),
		0
	);
	return {
		kind: /** @type {'s3'} */ ('s3'),
		engine: 'GARAGE',
		source,
		href,
		online: offlineNodes === 0,
		usedBytes,
		totalBytes,
		drivesOnline: onlineNodes,
		drivesOffline: offlineNodes,
		bucketsCount: buckets.length,
		buckets: buckets.sort((a, b) => b.bytes - a.bytes).slice(0, 8)
	};
}

/**
 * Fusionne plusieurs relevés Syncthing et S3 pour la carte `sync`.
 * @param {any[]} entries
 * @param {string} [sourceName]
 */
export function mergeSync(entries, sourceName) {
	const syncthing = entries.filter((e) => e?.kind === 'syncthing');
	const s3 = entries.filter((e) => e?.kind === 's3');
	const folders = syncthing.flatMap((s) => s.folders ?? []);
	return {
		source:
			sourceName ??
			entries
				.map((e) => e?.source)
				.filter(Boolean)
				.join(' + '),
		syncthing,
		s3,
		folders,
		syncingCount: folders.filter((f) => f.state === 'syncing').length,
		errorCount:
			folders.filter((f) => f.state === 'error').length + s3.filter((c) => !c.online).length
	};
}

/**
 * Alertes POULS pour Syncthing (conflits/erreurs) et S3 (disque/nœud hors ligne ou >90%).
 * @param {ReturnType<typeof mergeSync> | null | undefined} card
 */
export function syncAlerts(card) {
	if (!card) return [];
	/** @type {any[]} */
	const alerts = [];
	for (const folder of card.folders ?? []) {
		if (folder.state === 'error' || folder.errors > 0) {
			alerts.push({
				id: `sync:folder:${folder.source}:${folder.id}`,
				title: t('{name} : erreur de synchro', { name: folder.name }),
				meta: `${folder.source} · ${folder.errors || 1} ${t('erreur(s)')}`,
				severity: 'warning',
				warn: true
			});
		}
	}
	for (const cluster of card.s3 ?? []) {
		if (!cluster.online || cluster.drivesOffline > 0) {
			alerts.push({
				id: `sync:s3:down:${cluster.source}`,
				title: t('{name} : stockage S3 dégradé', { name: cluster.source }),
				meta: `${cluster.engine} · ${cluster.drivesOffline} ${t('hors ligne')}`,
				severity: 'critical'
			});
		} else if (cluster.totalBytes > 0 && cluster.usedBytes / cluster.totalBytes >= 0.9) {
			const pct = Math.round((cluster.usedBytes / cluster.totalBytes) * 100);
			alerts.push({
				id: `sync:s3:full:${cluster.source}`,
				title: t('{name} : S3 plein à {pct} %', { name: cluster.source, pct }),
				meta: cluster.engine,
				severity: pct >= 97 ? 'critical' : 'warning',
				warn: pct < 97
			});
		}
	}
	return alerts;
}
