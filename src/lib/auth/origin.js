/**
 * La requête vient-elle de cette page ? Un autre site ne doit pas pouvoir agir depuis le navigateur
 * d'un visiteur. Une origine illisible (`Origin: null`, d'un document sans origine) est refusée.
 * @param {string | null | undefined} origin En-tête `Origin`.
 * @param {string | null | undefined} host Hôte demandé (`X-Forwarded-Host`, sinon `Host`).
 */
export function sameOrigin(origin, host) {
	if (!origin || !host) return false;
	try {
		return new URL(origin).host === host;
	} catch {
		return false;
	}
}
