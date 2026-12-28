/**
 * L'adresse qu'ouvre le navigateur pour une source : `href` si elle est déclarée, sinon celle
 * qu'appelle le serveur. Elle part au navigateur : une adresse qui porte des identifiants n'en a pas.
 * @param {{ href?: string, url?: string } | undefined} config
 * @returns {string | null}
 */
export function openAddress(config) {
	const address = config?.href ?? config?.url;
	if (!address) return null;
	try {
		const { username, password } = new URL(address);
		return username || password ? null : address;
	} catch {
		return null;
	}
}
