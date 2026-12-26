import { t } from '#lib/i18n/t.js';
import { openAddress } from '#lib/config/instances.js';
import { mapOllama } from './ollama.js';

/**
 * Lit une instance Ollama (`/api/ps` + `/api/tags`) ou Open WebUI (`/ollama/api/ps` + `/api/models`).
 * @param {import('#lib/config/instances.js').Instance} inst
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export async function readOllamaInstance(inst, json) {
	const cfg = inst.config ?? {};
	const base = String(cfg.url ?? '').replace(/\/+$/, '');
	const insecure = Boolean(cfg.insecure);
	/** @type {Record<string, string>} */
	const headers = cfg.key ? { Authorization: `Bearer ${String(cfg.key)}` } : {};
	const href = openAddress(cfg);

	let ps = await json(`${base}/api/ps`, { headers, insecure, label: inst.name }).catch(() => null);
	let tags = await json(`${base}/api/tags`, { headers, insecure, label: inst.name }).catch(
		() => null
	);

	if (!ps && !tags) {
		ps = await json(`${base}/ollama/api/ps`, { headers, insecure, label: inst.name }).catch(
			() => null
		);
		tags = await json(`${base}/api/models`, { headers, insecure, label: inst.name }).catch(
			() => null
		);
	}
	if (!ps && !tags) {
		throw new Error(t('{name} : Ollama / Open WebUI injoignable', { name: inst.name }));
	}
	return mapOllama({ ps, tags }, inst.name, { vramGb: cfg.vramGb, href });
}
