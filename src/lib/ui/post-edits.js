import { t } from '#lib/i18n/t.js';

/** Nos écritures : la révision que chacune a remplacée, et celle qu'elle a donnée. @type {Map<number, number>} */
const written = new Map();
/** @type {Promise<unknown>} */
let queue = Promise.resolve();

/**
 * Envoie des modifications du YAML au serveur, une écriture après l'autre. Il refuse si le fichier a changé depuis
 * la révision lue par la page, sauf si seules nos écritures précédentes l'ont changé.
 * @param {number} revision
 * @param {Record<string, unknown>} edits
 * @param {typeof fetch} [request]
 * @returns {Promise<string | null>} Le message d'erreur, ou rien si c'est écrit.
 */
export function postEdits(revision, edits, request = fetch) {
	const turn = queue.then(() => send(revision, edits, request));
	queue = turn.catch(() => {});
	return turn;
}

/** @param {number} revision @param {Record<string, unknown>} edits @param {typeof fetch} request */
async function send(revision, edits, request) {
	for (let next; (next = written.get(revision));) revision = next;
	const response = await request('/api/config', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ revision, ...edits })
	}).catch(() => null);
	if (!response) return t('Serveur injoignable : rien n’a été écrit.');
	if (response.ok) {
		const next = (await response.json().catch(() => null))?.revision;
		if (next > revision) written.set(revision, next);
		return null;
	}
	if (response.status === 409) {
		// Changé ailleurs, ou serveur redémarré, qui recompte depuis 1 : nos révisions ne mènent plus à la sienne.
		written.clear();
		const refused = await response.json().catch(() => null);
		return (
			refused?.message ??
			t('Le fichier a changé entre-temps : recharge la page pour repartir de sa version.')
		);
	}
	if (response.status === 422) return t('Le fichier obtenu serait invalide : rien n’a été écrit.');
	const { message } = (await response.json().catch(() => null)) ?? {};
	return t('Écriture refusée ({status}) : {message}rien n’a été écrit.', {
		status: response.status,
		message: message ? `${message}, ` : ''
	});
}
