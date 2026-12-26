import { t } from '#lib/i18n/t.js';

/**
 * Les images Docker en retard, d'après l'outil qui les surveille : What's Up Docker (`/api/containers`) ou
 * Cup (`/api/v3/json`). Preemdesk n'interroge pas les registres lui-même : leurs quotas (Docker Hub) le
 * lui interdiraient, et ces outils le font déjà. Diun n'a pas d'API à lire.
 *
 * Une mise à jour : `{ name, image, current, latest, kind }`, `kind` valant `major`, `minor`, `patch`
 * (écart de version), `digest` (même étiquette, image refaite) ou `other`.
 */

/** Les plus lourdes d'abord. */
const ORDER = ['major', 'minor', 'patch', 'other', 'digest'];

/** @param {unknown} kind */
const kindOf = (kind) =>
	['major', 'minor', 'patch', 'digest'].includes(String(kind)) ? String(kind) : 'other';

/**
 * @typedef {{ name: string, image: string, current: string, latest: string, kind: string }} Update
 * @typedef {{ watched: number, updates: Update[] }} Updates
 */

/** @param {Update[]} updates */
const sorted = (updates) =>
	updates.sort(
		(a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.name.localeCompare(b.name)
	);

/**
 * What's Up Docker : un conteneur par entrée, `updateAvailable` et l'écart dans `updateKind`.
 * @param {any} containers Réponse de `/api/containers`.
 * @returns {Updates}
 */
export function mapWud(containers) {
	const list = Array.isArray(containers) ? containers : [];
	const updates = list
		.filter((container) => container?.updateAvailable)
		.map((container) => {
			const kind = container.updateKind ?? {};
			const digest = kind.kind === 'digest';
			return {
				name: String(container.displayName ?? container.name ?? '—'),
				image: String(container.image?.name ?? ''),
				current: digest
					? String(container.image?.tag?.value ?? '')
					: String(kind.localValue ?? container.image?.tag?.value ?? ''),
				latest: digest
					? t('image refaite')
					: String(kind.remoteValue ?? container.result?.tag ?? ''),
				kind: digest ? 'digest' : kindOf(kind.semverDiff)
			};
		});
	return { watched: list.length, updates: sorted(updates) };
}

/**
 * Cup : une image par entrée (pas de conteneur), `result.has_update` et l'écart dans `result.info`.
 * @param {any} answer
 * @returns {Updates}
 */
export function mapCup(answer) {
	const images = Array.isArray(answer?.images) ? answer.images : [];
	const updates = images
		.filter((/** @type {any} */ image) => image?.result?.has_update)
		.map((/** @type {any} */ image) => {
			const info = image.result.info ?? {};
			const reference = String(image.reference ?? '');
			const repository = String(image.parts?.repository ?? reference.split(':')[0]);
			const digest = info.type === 'digest';
			return {
				name: repository.split('/').at(-1) ?? repository,
				image: repository,
				current: String(info.current_version ?? image.parts?.tag ?? reference.split(':')[1] ?? ''),
				latest: digest ? t('image refaite') : String(info.new_version ?? info.new_tag ?? ''),
				kind: digest ? 'digest' : kindOf(info.version_update_type)
			};
		});
	return {
		watched: Number(answer?.metrics?.monitored_images) || images.length,
		updates: sorted(updates)
	};
}

/**
 * @param {'wud' | 'cup'} kind
 * @param {{ url: string, login?: string, insecure?: boolean }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {Record<string, string>} headers L'authentification, s'il y en a une.
 * @returns {() => Promise<Updates>}
 */
export function createUpdates(kind, config, json, headers = {}) {
	const base = config.url.replace(/\/+$/, '');
	return kind === 'wud'
		? async () =>
				mapWud(
					await json(`${base}/api/containers`, {
						headers,
						insecure: config.insecure,
						label: "What's Up Docker"
					})
				)
		: async () =>
				mapCup(
					await json(`${base}/api/v3/json`, { headers, insecure: config.insecure, label: 'Cup' })
				);
}
