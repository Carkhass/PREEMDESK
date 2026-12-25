/**
 * IA Locale (Ollama `/api/ps` & `/api/tags`, ou Open WebUI) : modèles chargés en VRAM, taille GPU,
 * quantification, contexte et capacité VRAM configurée pour la carte IA (`ai`).
 */

const GIB = 1024 ** 3;

/**
 * Normalise un relevé Ollama (`ps`, `tags`).
 * @param {{ ps?: any, tags?: any }} raw
 * @param {string} source
 * @param {{ vramGb?: number | string | null, href?: string | null }} [opts]
 */
export function mapOllama(raw, source, { vramGb = null, href = null } = {}) {
	const psList = Array.isArray(raw?.ps?.models) ? raw.ps.models : [];
	const tagList = Array.isArray(raw?.tags?.models)
		? raw.tags.models
		: Array.isArray(raw?.tags?.data)
			? raw.tags.data
			: [];

	const running = psList.map((/** @type {any} */ m) => {
		const sizeBytes = Number(m?.size ?? 0) || 0;
		const vramBytes = Number(m?.size_vram ?? m?.size ?? 0) || 0;
		return {
			name: String(m?.name || m?.model || 'model'),
			source,
			sizeBytes,
			vramBytes,
			family: String(m?.details?.family ?? ''),
			params: String(m?.details?.parameter_size ?? ''),
			quant: String(m?.details?.quantization_level ?? ''),
			contextLength: Number(m?.context_length ?? 0) || null,
			expiresAt: m?.expires_at ? String(m.expires_at) : null
		};
	});

	const usedVramBytes = running.reduce(
		(/** @type {number} */ s, /** @type {any} */ m) => s + m.vramBytes,
		0
	);
	const capGb = Number(vramGb);
	const totalVramBytes = Number.isFinite(capGb) && capGb > 0 ? Math.round(capGb * GIB) : null;

	return {
		source,
		href,
		runningCount: running.length,
		installedCount: tagList.length,
		usedVramBytes,
		totalVramBytes,
		running
	};
}

/**
 * Fusionne plusieurs serveurs Ollama / Open WebUI pour l'onglet Local de la carte IA.
 * @param {ReturnType<typeof mapOllama>[]} items
 */
export function mergeOllama(items) {
	const valid = items.filter(Boolean);
	if (!valid.length) return null;
	const running = valid.flatMap((item) => item.running ?? []);
	const usedVramBytes = valid.reduce((s, item) => s + (item.usedVramBytes ?? 0), 0);
	const totalVramBytes = valid.every((item) => typeof item.totalVramBytes === 'number')
		? valid.reduce((s, item) => s + (item.totalVramBytes ?? 0), 0)
		: (valid.find((item) => typeof item.totalVramBytes === 'number')?.totalVramBytes ?? null);

	return {
		sources: valid.map((item) => ({
			source: item.source,
			href: item.href,
			running: item.runningCount
		})),
		runningCount: running.length,
		installedCount: valid.reduce((s, item) => s + (item.installedCount ?? 0), 0),
		usedVramBytes,
		totalVramBytes,
		running
	};
}
