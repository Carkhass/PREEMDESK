import { textOf } from './feeds.js';

/**
 * La carte CULTURE : les anecdotes « Le saviez-vous » du jour et les événements de ce jour-là, tels que Wikipédia les
 * publie. Sans clé. Le navigateur ne reçoit que du texte brut et des liens vers Wikipédia.
 */

/** Wikipédia refuse une requête qui ne dit pas qui elle est. */
const HEADERS = { 'User-Agent': 'Preemdesk' };
const MAX_TEXT = 420;
/** Autant d'années qu'en porte la rangée du bas. */
const MAX_YEARS = 8;

/** @typedef {{ kind: 'dyk' | 'today', title: string, href: string | null, text: string, year?: number }} Fact */

/** Un lien vers Wikipédia, et rien d'autre. @param {string | undefined} raw @param {string} lang */
function wikiLink(raw, lang) {
	try {
		const url = new URL(raw ?? '', `https://${lang}.wikipedia.org/`);
		return raw && url.protocol === 'https:' && url.hostname.endsWith('.wikipedia.org')
			? url.href
			: null;
	} catch {
		return null;
	}
}

/** Le texte, sans les images ni les renvois à elles : la carte n'en montre pas. @param {string} html */
const plain = (html) =>
	textOf(
		html
			.replace(/<(style|figure)\b[\s\S]*?<\/\1>/gi, '')
			.replace(/\s*\((?:[^()<]|<[^>]*>)*\b(?:photo|illustration|image|pictured)\b[^()]*\)/gi, ''),
		MAX_TEXT
	);

/**
 * Une anecdote : son sujet est l'article en gras.
 * @param {string} html @param {string} lang
 * @returns {Fact}
 */
function anecdote(html, lang) {
	const bold = html.match(/<b\b[^>]*>[\s\S]*?<\/b>/i)?.[0] ?? '';
	const link = bold.match(/<a\b[^>]*>/i)?.[0] ?? html.match(/<a\b[^>]*>/i)?.[0] ?? '';
	const attr = (/** @type {string} */ name) =>
		link.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'))?.[1];
	return {
		kind: 'dyk',
		title: textOf(attr('title') ?? ''),
		href: wikiLink(textOf(attr('href') ?? ''), lang),
		text: plain(html)
	};
}

/**
 * Les anecdotes de la page d'accueil de Wikipédia en français, qui n'en a pas de flux.
 * @param {string} html
 */
export function frenchFacts(html) {
	const start = html.search(/<h2\b[^>]*id="Le_saviez-vous/i);
	if (start < 0) return [];
	const list = html.slice(start).match(/<ul\b[^>]*>([\s\S]*?)<\/ul>/i)?.[1] ?? '';
	return [...list.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
		.map(([, item]) => anecdote(item, 'fr'))
		.filter((fact) => fact.text);
}

/** Celles du flux anglais, « ... that … ? ». @param {any} body */
export const englishFacts = (body) =>
	/** @type {any[]} */ (body?.dyk ?? [])
		.map((item) => anecdote(String(item.html ?? item.text ?? ''), 'en'))
		.filter((fact) => fact.text);

/** Les événements de ce jour, du plus ancien au plus récent. @param {any} body @param {string} lang */
export const dayFacts = (body, lang) =>
	/** @type {any[]} */ (body?.selected ?? [])
		.filter((item) => item.year > 0 && item.text)
		.slice(0, MAX_YEARS)
		.map(
			(item) =>
				/** @type {Fact} */ ({
					kind: 'today',
					year: item.year,
					title: textOf(item.pages?.[0]?.titles?.normalized ?? ''),
					href: wikiLink(item.pages?.[0]?.content_urls?.desktop?.page, lang),
					text: plain(String(item.text)).replace(/^\p{Ll}/u, (first) => first.toUpperCase())
				})
		)
		.sort((a, b) => /** @type {number} */ (a.year) - /** @type {number} */ (b.year));

/**
 * @param {{ lang?: string }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 * @param {() => string} language La langue de l'interface, à défaut d'une langue choisie.
 */
export function createFacts(config, json, language) {
	return async () => {
		const lang = config.lang ?? language();
		const now = new Date();
		const [month, day] = [now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0'));
		const feed = `https://api.wikimedia.org/feed/v1/wikipedia/${lang}`;
		const read = (/** @type {string} */ url) =>
			json(url, { headers: HEADERS, label: 'Wikipédia', timeoutMs: 8000 });
		// L'une peut manquer sans emporter l'autre.
		const [facts, today] = await Promise.allSettled([
			lang === 'fr'
				? read(
						`https://fr.wikipedia.org/w/api.php?${new URLSearchParams({
							action: 'parse',
							page: 'Wikipédia:Accueil principal',
							prop: 'text',
							format: 'json',
							formatversion: '2'
						})}`
					).then((body) => frenchFacts(String(body?.parse?.text ?? '')))
				: read(`${feed}/featured/${now.getFullYear()}/${month}/${day}`).then(englishFacts),
			read(`${feed}/onthisday/selected/${month}/${day}`).then((body) => dayFacts(body, lang))
		]);
		if (facts.status === 'rejected' && today.status === 'rejected') throw facts.reason;
		return {
			lang,
			items: [
				...(facts.status === 'fulfilled' ? facts.value : []),
				...(today.status === 'fulfilled' ? today.value : [])
			]
		};
	};
}
