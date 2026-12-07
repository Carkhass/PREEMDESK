import { maskSecrets } from '#lib/blackbox/logs.js';

/** @param {string} text */
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Un pseudonyme : son genre et son numéro (`HÔTE-2`). */
const ALIAS = /\b(?:EMAIL|DOMAINE|MAC|HÔTE)-\d+\b/g;

/**
 * Suffixes multi-segments courants en homelab (DNS dynamiques, ccTLD) : pour `monlab.duckdns.org`,
 * le domaine propre de l'utilisateur a 3 segments, pas 2 (sinon on masquerait tout `duckdns.org`).
 */
const MULTI_PART_SUFFIXES = new Set([
	'duckdns.org',
	'synology.me',
	'freeboxos.fr',
	'myfritz.net',
	'ts.net',
	'dedyn.io',
	'nip.io',
	'sslip.io',
	'hopto.org',
	'ddns.net',
	'no-ip.org',
	'no-ip.biz',
	'mooo.com',
	'home.arpa',
	'co.uk',
	'org.uk',
	'ac.uk',
	'com.au',
	'net.au',
	'org.au',
	'co.nz',
	'co.jp'
]);

/** @param {string} host */
function registrableDomain(host) {
	const parts = host.toLowerCase().split('.');
	if (parts.length < 2) return host;
	const tail2 = parts.slice(-2).join('.');
	if (parts.length >= 3 && MULTI_PART_SUFFIXES.has(tail2)) {
		return parts.slice(-3).join('.');
	}
	return tail2;
}

/**
 * Le masque d'une conversation avec l'assistant, et de la boîte noire. Les valeurs de `.env` partent à l'exact,
 * puis ce qui ressemble à un secret ; ce qui nomme le réseau (adresses IP et MAC, e-mails, domaines de la config)
 * devient un pseudonyme, le même d'un bout à l'autre de la conversation, rétabli à l'affichage (`restore`).
 * `pseudonyms: false` (niveau TOUT, un modèle chez soi) garde les noms ; les secrets partent toujours.
 * @param {{ hosts?: string[], secrets?: string[], pseudonyms?: boolean }} [options]
 */
export function createMask({ hosts = [], secrets = [], pseudonyms = true } = {}) {
	/** @type {Map<string, string>} */
	const aliases = new Map();
	/** @type {Map<string, string>} */
	const originals = new Map();
	/** @type {Record<string, number>} */
	const counts = {};
	/** @param {string} kind */
	const alias = (kind) => (/** @type {string} */ value) => {
		const key = `${kind} ${value.toLowerCase()}`;
		let name = aliases.get(key);
		if (!name) {
			counts[kind] = (counts[kind] ?? 0) + 1;
			name = `${kind}-${counts[kind]}`;
			aliases.set(key, name);
			originals.set(name, value);
		}
		return name;
	};
	// Un domaine emporte ses sous-domaines : `example.org` couvre `nas.example.org`,
	// et `monlab.duckdns.org` couvre `nas.monlab.duckdns.org` sans masquer tout `duckdns.org`.
	const domains = [
		...new Set(
			hosts.filter((host) => host.includes('.') && !/^[\d.]+$/.test(host)).map(registrableDomain)
		)
	].map((domain) => new RegExp(`(?<![\\w-])(?:[a-z0-9-]+\\.)*${escaped(domain)}(?![\\w-])`, 'gi'));

	/** Les pseudonymes seuls. @param {string} text */
	function network(text) {
		let out = text.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, alias('EMAIL'));
		for (const domain of domains) out = out.replace(domain, alias('DOMAINE'));
		return out
			.replace(/\b(?:[0-9a-f]{2}:){5}[0-9a-f]{2}\b/gi, alias('MAC'))
			.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, alias('HÔTE'));
	}

	/** @param {string} text */
	function text(text) {
		const clean = maskSecrets(text, secrets);
		return pseudonyms ? network(clean) : clean;
	}

	/**
	 * Toute une donnée, chaînes et clés comprises (une table indexée par adresse).
	 * @param {unknown} data
	 * @returns {any}
	 */
	function value(data) {
		if (typeof data === 'string') return text(data);
		if (Array.isArray(data)) return data.map(value);
		if (data && typeof data === 'object')
			return Object.fromEntries(Object.entries(data).map(([key, one]) => [text(key), value(one)]));
		return data;
	}

	return {
		text,
		value,
		network,
		/** Les vrais noms, pour l'affichage. @param {string} shown */
		restore: (shown) => shown.replace(ALIAS, (name) => originals.get(name) ?? name)
	};
}
