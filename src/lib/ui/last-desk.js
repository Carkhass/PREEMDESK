const KEY = 'preemdesk:last-desk';
const DESK_ID = /^[a-z0-9][a-z0-9_-]{0,31}$/i;

/**
 * Mémorise le desk affiché (ou vide si c'est le desk d'atterrissage, ex. PULSE) afin que le retour
 * depuis `/settings` ou `/panels` ramène à la dernière vue consultée.
 * @param {string | null | undefined} deskId `null` ou vide pour le desk d'atterrissage.
 */
export function rememberDesk(deskId) {
	try {
		if (typeof sessionStorage === 'undefined') return;
		if (deskId && DESK_ID.test(deskId)) sessionStorage.setItem(KEY, deskId);
		else sessionStorage.removeItem(KEY);
	} catch {
		// Navigation privée ou stockage indisponible : sans effet.
	}
}

/**
 * Adresse de retour vers le tableau de bord (`/?desk=<id>` ou `/`).
 * Priorité : paramètre `?from=` s'il est présent, sinon le dernier desk mémorisé dans la session.
 * @param {string} [search]
 */
export function dashboardReturnHref(
	search = typeof location !== 'undefined' ? location.search : ''
) {
	const from = new URLSearchParams(search).get('from');
	if (from !== null) {
		return from && DESK_ID.test(from) ? `/?desk=${encodeURIComponent(from)}` : '/';
	}
	try {
		const saved = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(KEY) : null;
		if (saved && DESK_ID.test(saved)) return `/?desk=${encodeURIComponent(saved)}`;
	} catch {
		// Stockage indisponible : retour à la racine.
	}
	return '/';
}
