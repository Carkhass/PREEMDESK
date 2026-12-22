/**
 * Envoie des modifications du YAML au serveur. Il refuse si le fichier a changé depuis la révision
 * lue par la page.
 * @param {number} revision
 * @param {Record<string, unknown>} edits
 * @param {typeof fetch} [request]
 * @returns {Promise<string | null>} Le message d'erreur, ou rien si c'est écrit.
 */
export async function postEdits(revision, edits, request = fetch) {
	const response = await request('/api/config', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ revision, ...edits })
	}).catch(() => null);
	if (!response) return 'Serveur injoignable : rien n’a été écrit.';
	if (response.ok) return null;
	if (response.status === 409) {
		const refused = await response.json().catch(() => null);
		return (
			refused?.message ??
			'Le fichier a changé entre-temps : recharge la page pour repartir de sa version.'
		);
	}
	if (response.status === 422) return 'Le fichier obtenu serait invalide : rien n’a été écrit.';
	const { message } = (await response.json().catch(() => null)) ?? {};
	return `Écriture refusée (${response.status}) : ${message ? `${message}, ` : ''}rien n’a été écrit.`;
}
