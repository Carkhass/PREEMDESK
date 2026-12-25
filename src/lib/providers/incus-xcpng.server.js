import { openAddress } from '#lib/config/instances.js';
import { mapIncus, mapXcpng } from './incus-xcpng.js';

/**
 * Construit les lecteurs `node`, `guests`, `storage` pour Incus / LXD.
 * @param {any} config
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export function createIncus(config, json) {
	const base = String(config.url ?? '').replace(/\/+$/, '');
	const insecure = config.insecure !== false;
	const headers = config.key ? { Authorization: `Bearer ${String(config.key)}` } : {};
	const name = config.sourceName ?? 'incus';
	const href = openAddress(config);

	const readAll = async () => {
		const [info, resources, instancesRes, poolsRes] = await Promise.all([
			json(`${base}/1.0`, { headers, insecure, label: name }),
			json(`${base}/1.0/resources`, { headers, insecure, label: name }).catch(() => null),
			json(`${base}/1.0/instances?recursion=1`, { headers, insecure, label: name }).catch(
				() => null
			),
			json(`${base}/1.0/storage-pools?recursion=1`, { headers, insecure, label: name }).catch(
				() => null
			)
		]);
		const pools = Array.isArray(poolsRes?.metadata) ? poolsRes.metadata : [];
		/** @type {Record<string, any>} */
		const poolStates = {};
		await Promise.all(
			pools.slice(0, 8).map(async (/** @type {any} */ p) => {
				const pName = String(p?.name ?? '');
				if (!pName) return;
				const st = await json(`${base}/1.0/storage-pools/${encodeURIComponent(pName)}/state`, {
					headers,
					insecure,
					label: name
				}).catch(() => null);
				if (st?.metadata) poolStates[pName] = st.metadata;
			})
		);
		return mapIncus(
			{
				info,
				resources,
				instances: Array.isArray(instancesRes?.metadata) ? instancesRes.metadata : [],
				pools,
				poolStates
			},
			name,
			{ href }
		);
	};

	return {
		node: async () => (await readAll()).node,
		guests: async () => (await readAll()).guests,
		storage: async () => (await readAll()).storage
	};
}

/**
 * Construit les lecteurs `node`, `guests`, `storage` pour XCP-ng / Xen Orchestra.
 * @param {any} config
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export function createXcpng(config, json) {
	const base = String(config.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(config.insecure);
	const headers = {
		Cookie: `authenticationToken=${String(config.key ?? '')}`,
		Authorization: `Bearer ${String(config.key ?? '')}`
	};
	const name = config.sourceName ?? 'xcpng';
	const href = openAddress(config);

	const readAll = async () => {
		const [hosts, vms, srs] = await Promise.all([
			json(`${base}/rest/v0/hosts?fields=*`, { headers, insecure, label: name }),
			json(`${base}/rest/v0/vms?fields=*`, { headers, insecure, label: name }).catch(() => []),
			json(`${base}/rest/v0/srs?fields=*`, { headers, insecure, label: name }).catch(() => [])
		]);
		return mapXcpng(
			{
				hosts: Array.isArray(hosts) ? hosts : [],
				vms: Array.isArray(vms) ? vms : [],
				srs: Array.isArray(srs) ? srs : []
			},
			name,
			{ href }
		);
	};

	return {
		node: async () => (await readAll()).node,
		guests: async () => (await readAll()).guests,
		storage: async () => (await readAll()).storage
	};
}
