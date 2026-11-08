/**
 * Un lien de service peut-il s'ouvrir dans la page ? Un navigateur ne dit pas à une page si une iframe
 * a été refusée : on écarte ce qui est certain, et le reste garde un bouton pour ouvrir un onglet.
 * @param {string} href
 * @param {string} pageProtocol `http:` ou `https:`
 * @param {string[]} refused Les origines des services marqués `frame: false`.
 */
export function canFrame(href, pageProtocol, refused = []) {
	let url;
	try {
		url = new URL(href);
	} catch {
		return false;
	}
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
	// Une page en https ne peut pas contenir une page en http : le navigateur la bloquerait.
	if (pageProtocol === 'https:' && url.protocol === 'http:') return false;
	return !refused.includes(url.origin);
}

/**
 * L'adresse tapée dans le champ de la fenêtre, complète ; `null` si ce n'est pas une adresse web.
 * @param {string} text
 * @returns {string | null}
 */
export function normalizeAddress(text) {
	const value = text.trim();
	if (!value || /\s/.test(value)) return null;
	const scheme = /^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^/]+:\d+(\/|$)/.test(value);
	try {
		const url = new URL(scheme ? value : `https://${value}`);
		return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
	} catch {
		return null;
	}
}

/**
 * Les origines des services qui ne s'ouvrent pas dans la page.
 * @param {any} config
 * @returns {string[]}
 */
export function refusedOrigins(config) {
	return (config.services ?? [])
		.flatMap((/** @type {any} */ group) => group.items ?? [])
		.filter((/** @type {any} */ item) => item.frame === false)
		.flatMap((/** @type {any} */ item) => {
			try {
				return [new URL(item.href).origin];
			} catch {
				return [];
			}
		});
}
