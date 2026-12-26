import { t } from '#lib/i18n/t.js';

/**
 * Les zones : d'où vient une visite. Du réseau local (`lan`), tout est permis ; de l'extérieur
 * (`outside`), Preemdesk n'est plus qu'un affichage : ni shell, ni réglages, ni écriture, et les
 * caméras et les notes seulement si la config le permet (`zones.outside`). Dans le doute, une visite
 * est extérieure.
 */

/**
 * Le réseau local par défaut : les plages privées et la boucle locale. Pas 100.64.0.0/10 : Tailscale
 * l'utilise, mais aussi les opérateurs (CGNAT) et d'autres VPN ; on l'ajoute soi-même à `zones.lan`.
 */
export const DEFAULT_LAN = [
	'10.0.0.0/8',
	'172.16.0.0/12',
	'192.168.0.0/16',
	'127.0.0.0/8',
	'::1/128',
	'fc00::/7',
	'fe80::/10'
];

/** Ce que l'extérieur peut voir en plus de l'affichage, s'il est nommé dans `zones.outside`. */
export const OUTSIDE_EXTRAS = /** @type {const} */ (['cameras', 'notes']);

/** @typedef {'lan' | 'outside'} Zone */

/**
 * Une adresse IPv4 en entier, ou `null`.
 * @param {string} text
 */
function ipv4(text) {
	const parts = text.split('.');
	if (parts.length !== 4) return null;
	let value = 0n;
	for (const part of parts) {
		if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return null;
		value = (value << 8n) | BigInt(part);
	}
	return value;
}

/**
 * Une adresse IPv6 en entier, ou `null`. Une IPv4 écrite en IPv6 (`::ffff:192.168.1.5`) est rendue
 * comme IPv4 par `parseAddress`.
 * @param {string} text
 */
function ipv6(text) {
	const [head, tail, ...rest] = text.split('::');
	if (rest.length) return null;
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const missing = 8 - left.length - right.length;
	if (tail === undefined ? missing !== 0 : missing < 1) return null;
	const groups = [...left, ...Array(tail === undefined ? 0 : missing).fill('0'), ...right];
	let value = 0n;
	for (const group of groups) {
		if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
		value = (value << 16n) | BigInt(parseInt(group, 16));
	}
	return value;
}

/**
 * Une adresse lue d'une requête : `192.168.1.5`, `::1`, `::ffff:192.168.1.5`, `[fd00::1]`, avec ou
 * sans zone IPv6 (`fe80::1%eth0`). `null` si elle ne ressemble à rien.
 * @param {string | null | undefined} text
 * @returns {{ version: 4 | 6, value: bigint } | null}
 */
export function parseAddress(text) {
	const clean = String(text ?? '')
		.trim()
		.replace(/^\[|\]$/g, '')
		.replace(/%.*$/, '');
	const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(clean);
	const v4 = ipv4(mapped ? mapped[1] : clean);
	if (v4 !== null) return { version: 4, value: v4 };
	const v6 = clean.includes(':') ? ipv6(clean) : null;
	return v6 === null ? null : { version: 6, value: v6 };
}

/**
 * Une plage `adresse/longueur` (une adresse seule vaut pour elle-même), ou `null`.
 * @param {string} text
 */
export function parseRange(text) {
	const [address, bits, ...rest] = String(text).trim().split('/');
	if (rest.length) return null;
	const parsed = parseAddress(address);
	if (!parsed) return null;
	const size = parsed.version === 4 ? 32 : 128;
	const length = bits === undefined ? size : Number(bits);
	if (
		!Number.isInteger(length) ||
		length < 0 ||
		length > size ||
		(bits !== undefined && !/^\d+$/.test(bits))
	)
		return null;
	const shift = BigInt(size - length);
	return { version: parsed.version, base: (parsed.value >> shift) << shift, shift };
}

/**
 * @param {{ version: 4 | 6, value: bigint }} address
 * @param {string[]} ranges
 */
export function inRanges(address, ranges) {
	return ranges.some((text) => {
		const range = parseRange(text);
		return (
			!!range &&
			range.version === address.version &&
			(address.value >> range.shift) << range.shift === range.base
		);
	});
}

/**
 * La dernière adresse d'un `X-Forwarded-For` : celle qu'a vue le proxy le plus proche (Caddy). Les
 * premières viennent du visiteur, qui peut écrire ce qu'il veut.
 * @param {string | null | undefined} header
 */
const lastForwarded = (header) =>
	String(header ?? '')
		.split(',')
		.map((part) => part.trim())
		.filter(Boolean)
		.at(-1);

/**
 * La zone d'une visite, et pourquoi.
 * - Passée par Cloudflare (tunnel ou proxy, qui ajoute `cf-connecting-ip`) : extérieure, toujours.
 * - Sinon, l'adresse du visiteur : celle que transmet un proxy (`X-Forwarded-For`, si la connexion
 *   vient de `proxies`), ou celle de la connexion. Dans `lan` : locale ; ailleurs, ou illisible :
 *   extérieure.
 * - `strict` (proxies déclarés) : une connexion d'un proxy sans `X-Forwarded-For` est extérieure.
 *   Sans lui, impossible de distinguer un proxy muet d'un voisin du réseau local.
 * @param {{
 *   peer: string | null | undefined,
 *   header: (name: string) => string | null | undefined,
 *   lan?: string[],
 *   proxies?: string[],
 *   strict?: boolean
 * }} visit
 * @returns {{ zone: Zone, reason: 'cloudflare' | 'unreadable' | 'silent-proxy' | 'lan' | 'outside-lan', address: string | null, proxied: boolean }}
 */
export function explainVisit({
	peer,
	header,
	lan = DEFAULT_LAN,
	proxies = DEFAULT_LAN,
	strict = false
}) {
	const direct = parseAddress(peer);
	const forwarded =
		direct && inRanges(direct, proxies) ? lastForwarded(header('x-forwarded-for')) : undefined;
	const address = forwarded ?? (direct ? String(peer) : null);
	const proxied = forwarded !== undefined;
	const visitor = forwarded ? parseAddress(forwarded) : direct;
	/** @param {Zone} zone @param {any} reason */
	const result = (zone, reason) => ({ zone, reason, address, proxied });
	if (header('cf-connecting-ip') || header('cf-ray')) return result('outside', 'cloudflare');
	if (!visitor) return result('outside', 'unreadable');
	if (strict && !proxied && direct && inRanges(direct, proxies))
		return result('outside', 'silent-proxy');
	return inRanges(visitor, lan) ? result('lan', 'lan') : result('outside', 'outside-lan');
}

/**
 * La zone d'une visite (voir `explainVisit`).
 * @param {Parameters<typeof explainVisit>[0]} visit
 * @returns {Zone}
 */
export const zoneOf = (visit) => explainVisit(visit).zone;

/**
 * La clé d'une adresse pour le frein des mots de passe. En IPv6, un visiteur dispose de tout son /64 :
 * c'est lui qui compte, pas chacune de ses adresses.
 * @param {ReturnType<typeof parseAddress>} address
 */
export const addressKey = (address) =>
	!address
		? 'inconnue'
		: address.version === 4
			? `4:${address.value}`
			: `6:${BigInt(address.value) >> 64n}`;

/**
 * L'adresse du visiteur : celle que transmet un proxy connu, sinon celle de la connexion, ou `null`.
 * Seul un proxy est cru sur parole (Caddy, dans son réseau Docker) ; un visiteur qui se connecte
 * directement ne choisit pas son adresse.
 * Quand `externalOnly` est vrai (aucun `zones.proxies` déclaré), une adresse transmise n'est retenue
 * que si elle est hors de `lan` : une machine du réseau local ne peut pas contourner le frein des mots
 * de passe en faisant tourner des adresses privées dans `X-Forwarded-For`, tandis que les vrais visiteurs
 * extérieurs passant par un proxy non déclaré restent comptés séparément.
 * @param {{
 *   peer: string | null | undefined,
 *   header: (name: string) => string | null | undefined,
 *   proxies?: string[],
 *   lan?: string[],
 *   externalOnly?: boolean
 * }} visit
 */
export function visitorOf({
	peer,
	header,
	proxies = DEFAULT_LAN,
	lan = DEFAULT_LAN,
	externalOnly = false
}) {
	const direct = parseAddress(peer);
	if (!direct) return null;
	const forwarded = inRanges(direct, proxies)
		? lastForwarded(header('x-forwarded-for'))
		: undefined;
	if (!forwarded) return direct;
	const parsed = parseAddress(forwarded);
	if (externalOnly) return parsed && !inRanges(parsed, lan) ? parsed : direct;
	return parsed;
}

/**
 * Ce que l'extérieur garde en plus de l'affichage, d'après `zones.outside`.
 * @param {any} zones
 * @param {typeof OUTSIDE_EXTRAS[number]} extra
 * @param {Zone} zone
 */
export const zoneAllows = (zones, extra, zone) =>
	zone === 'lan' || (Array.isArray(zones?.outside) && zones.outside.includes(extra));

/**
 * La ligne des zones écrite au démarrage : ce qui est local, et de qui `X-Forwarded-For` est cru.
 * @param {any} zones
 */
export function zonesSummary(zones) {
	const lan = zones?.lan ? zones.lan.join(', ') : t('plages privées (défaut)');
	const proxies = zones?.proxies
		? t("proxies {proxies}, une connexion d'eux sans X-Forwarded-For est extérieure", {
				proxies: zones.proxies.join(', ')
			})
		: t('proxies non déclarés : X-Forwarded-For cru de tout le réseau local');
	return t('zones : réseau local {lan} ; {proxies}', { lan, proxies });
}
