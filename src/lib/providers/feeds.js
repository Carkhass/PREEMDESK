import { t } from '#lib/i18n/t.js';

/**
 * Les flux d'actualité du bandeau NET//FEED : RSS 2.0, Atom et RSS 1.0 (RDF), lus par le serveur. Le navigateur ne
 * reçoit que des titres en texte brut et des liens http(s) : jamais de HTML venu d'un site tiers.
 */

/** Un flux est relu au plus tous les quart d'heure ; une lecture ratée garde les titres d'avant. */
export const FEED_TTL_MS = 15 * 60 * 1000;
/** Les titres gardés par flux, les plus récents. */
export const FEED_MAX_ITEMS = 10;
/** Au-delà, un titre est coupé : le bandeau n'est pas fait pour un article entier. */
const MAX_TITLE = 300;
const MAX_REDIRECTS = 3;

/** @typedef {{ title: string, href: string | null, at: number | null }} FeedItem */

/** @type {Record<string, string>} */
const NAMED = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	hellip: '…',
	laquo: '«',
	raquo: '»',
	rsquo: '’',
	lsquo: '‘',
	rdquo: '”',
	ldquo: '“',
	ndash: '–',
	mdash: '—'
};

// shortcut: seules les entités courantes ont un nom ; une autre (&eacute;) reste telle quelle. Les flux en UTF-8,
// l'immense majorité, n'en ont pas besoin : à étendre si un flux réel en montre.
/** @param {string} text */
const decode = (text) =>
	text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, code) => {
		if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? whole;
		const point =
			code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
		return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
	});

/**
 * Le texte d'un élément : sans CDATA, sans balises (un titre en HTML échappé en porte parfois), espaces réduits.
 * @param {string} raw
 * @param {number} [max] Au-delà, le texte est coupé.
 */
export function textOf(raw, max = MAX_TITLE) {
	const unwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
	// Deux passes : un titre échappé (&lt;b&gt;) ne redevient balise qu'après la première.
	const plain = decode(decode(unwrapped.replace(/<[^>]*>/g, '')).replace(/<[^>]*>/g, ''));
	const text = plain.replace(/\s+/g, ' ').trim();
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * @param {string} block
 * @param {string} tag
 */
const inner = (block, tag) =>
	block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'i'))?.[1] ?? null;

/**
 * Une adresse sûre à ouvrir : http(s) seulement, relative au flux si besoin.
 * @param {string | null | undefined} raw
 * @param {string} base
 */
function safeLink(raw, base) {
	if (!raw) return null;
	try {
		const url = new URL(decode(raw.trim()), base);
		// Un lien relatif hérite des identifiants de l'adresse du flux : ils restent au serveur.
		url.username = url.password = '';
		return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
	} catch {
		return null;
	}
}

/**
 * Le lien d'un article : `<link>adresse</link>` en RSS, `<link rel="alternate" href>` en Atom.
 * @param {string} block
 * @param {string} base
 */
function linkOf(block, base) {
	const text = inner(block, 'link');
	if (text && text.trim()) return safeLink(textOf(text), base);
	const links = [...block.matchAll(/<link\b([^>]*)\/?>/gi)].map(([, attrs]) => ({
		rel: attrs.match(/\brel\s*=\s*["']([^"']*)["']/i)?.[1] ?? 'alternate',
		href: attrs.match(/\bhref\s*=\s*["']([^"']*)["']/i)?.[1]
	}));
	return safeLink((links.find((link) => link.rel === 'alternate') ?? links[0])?.href, base);
}

/**
 * Les articles d'un flux, dans l'ordre du fichier, et son titre.
 * @param {string} xml
 * @param {string} [base] L'adresse du flux, pour les liens relatifs.
 * @returns {{ title: string, items: FeedItem[] }}
 */
export function parseFeed(xml, base = 'https://invalid/') {
	const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map(([block]) => block);
	// Le titre du flux est celui d'avant le premier article.
	const first = xml.search(/<(item|entry)\b/i);
	const head = first < 0 ? xml : xml.slice(0, first);
	const items = blocks
		.map((block) => {
			const date =
				inner(block, 'pubDate') ??
				inner(block, 'published') ??
				inner(block, 'updated') ??
				inner(block, 'dc:date');
			const at = date ? Date.parse(textOf(date)) : NaN;
			return {
				title: textOf(inner(block, 'title') ?? ''),
				href: linkOf(block, base),
				at: Number.isFinite(at) ? at : null
			};
		})
		.filter((item) => item.title);
	return { title: textOf(inner(head, 'title') ?? ''), items };
}

/** Les phrases d'un fichier gardées au plus, et leur longueur : un bandeau, pas un roman. */
const MAX_PHRASES = 1000;

/**
 * Les phrases d'un fichier maison : une par ligne ; les lignes vides et celles qui commencent par # sont ignorées.
 * @param {string} text
 */
export const parsePhrases = (text) =>
	text
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith('#'))
		.map((line) => (line.length > MAX_TITLE ? `${line.slice(0, MAX_TITLE - 1)}…` : line))
		.slice(0, MAX_PHRASES);

/**
 * Les flux mêlés : le plus récent de chacun, puis le suivant, et ainsi de suite. Un flux bavard ne cache pas les autres.
 * @param {{ name: string, items: FeedItem[] }[]} feeds
 * @param {number} [perFeed]
 */
export function mixFeeds(feeds, perFeed = FEED_MAX_ITEMS) {
	const sorted = feeds.map((feed) => ({
		name: feed.name,
		items: [...feed.items].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, perFeed)
	}));
	/** @type {(FeedItem & { source: string })[]} */
	const mixed = [];
	const longest = Math.max(0, ...sorted.map((feed) => feed.items.length));
	for (let i = 0; i < longest; i++) {
		for (const feed of sorted)
			if (feed.items[i]) mixed.push({ ...feed.items[i], source: feed.name });
	}
	return mixed;
}

/**
 * La lecture des flux déclarés, chacun gardé un quart d'heure.
 * @param {{ name?: string, url: string }[]} feeds
 * @param {typeof import('./http.server.js').request} request
 */
export function createFeeds(feeds, request) {
	/** @type {Map<string, { at: number, title: string, items: FeedItem[] }>} */
	const cache = new Map();

	/** @param {string} url */
	async function fetchText(url) {
		let target = url;
		for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
			const response = await request(target, {
				timeoutMs: 6000,
				headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }
			});
			const location = response.headers.location;
			if (response.status >= 300 && response.status < 400 && location) {
				target = new URL(location, target).href;
				continue;
			}
			if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
			return { body: response.body, url: target };
		}
		throw new Error(t('trop de redirections'));
	}

	/** @param {{ name?: string, url: string }} feed */
	async function read(feed) {
		const hit = cache.get(feed.url);
		if (hit && Date.now() - hit.at < FEED_TTL_MS) return hit;
		try {
			const { body, url } = await fetchText(feed.url);
			const parsed = parseFeed(body, url);
			const entry = { at: Date.now(), ...parsed };
			cache.set(feed.url, entry);
			return entry;
		} catch {
			// Le flux d'avant, s'il y en a un ; sinon rien. Réessayé à la lecture suivante.
			return hit ?? null;
		}
	}

	return async () => {
		const entries = await Promise.all(feeds.map(read));
		return mixFeeds(
			feeds.flatMap((feed, i) => {
				const entry = entries[i];
				if (!entry) return [];
				const name = (feed.name ?? entry.title) || new URL(feed.url).hostname;
				return [{ name, items: entry.items }];
			})
		);
	};
}
