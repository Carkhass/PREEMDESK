import { handleCameraUpgrade } from '#lib/providers/camera-socket.server.js';
import { redirect } from '@sveltejs/kit';
import { existsSync } from 'node:fs';
import { openWithoutAuth, pageAuth, returnPath } from '#lib/auth/page-auth.js';
import { hasSession } from '#lib/auth/guard.server.js';
import {
	PAGE_COOKIE,
	pageCookieOptions,
	pageSessionAging,
	signSession,
	verifySession
} from '#lib/auth/session.server.js';
import {
	CONFIG_PATH,
	createConfigIfMissing,
	getConfig,
	isCspOff,
	hasOldTerminalPassword,
	readAuthPassword
} from '#lib/config/load.server.js';
import { FRAME_ONLY, completeCsp } from '#lib/csp.js';
import { frameOrigins } from '#lib/frame.js';
import { untrustedOrigins } from '#lib/frame.server.js';
import { startNotify } from '#lib/notify/notify.server.js';
import { startUptime } from '#lib/history/uptime.server.js';
import { startReports } from '#lib/history/report.server.js';
import { startDiagnoses } from '#lib/assistant/diagnose.server.js';
import { startDiscord } from '#lib/assistant/discord.server.js';
import { startTelegram } from '#lib/assistant/telegram.server.js';
import { announceSetup } from '#lib/auth/setup.server.js';
import { startHistory } from '#lib/providers/index.server.js';
import { startSpeedtest } from '#lib/providers/speedtest.server.js';
import { handleUpgrade } from '#lib/terminal/socket.server.js';
import {
	PREVIEW_COOKIE,
	allowedIn,
	isTrustedProxy,
	markProxyTrust,
	visitZone,
	visitorKey
} from '#lib/zones.server.js';
import { zonesSummary } from '#lib/zones.js';
import { version } from '#lib/version.server.js';
import { language, t } from '#lib/i18n/t.js';

/**
 * Au démarrage du serveur : une ligne dit quelle version tourne, sur quelle config, et un premier
 * lancement écrit la config de démo. Le relevé de fond des historiques commence tout de suite, sans
 * attendre qu'un navigateur ouvre le tableau de bord, et les certificats des services se vérifient déjà, pour
 * la première page. Une config illisible ne doit pas empêcher le démarrage.
 *
 * Le terminal parle par WebSocket, que SvelteKit ne sert pas : le serveur HTTP (`server.js`, ou le
 * plugin de `vite.config.js` en développement) trouve sa porte d'entrée sur `globalThis`.
 * @type {import('@sveltejs/kit/hooks').ServerInit}
 */
export async function init() {
	// Le terminal, puis le vrai direct des caméras : chacun dit si la demande est la sienne.
	/** @type {any} */ (globalThis).__preemdeskUpgrade = (
		/** @type {import('node:http').IncomingMessage} */ request,
		/** @type {import('node:stream').Duplex} */ socket,
		/** @type {Buffer} */ head
	) => handleUpgrade(request, socket, head) || handleCameraUpgrade(request, socket, head);
	const created = createConfigIfMissing();
	try {
		const { config, errors } = getConfig();
		const file = existsSync(CONFIG_PATH)
			? `${CONFIG_PATH}${created ? t(' (créée : démo)') : ''}`
			: t('absente, démo en mémoire');
		const problems = errors.length ? t(', {length} erreur(s)', { length: errors.length }) : '';
		console.log(
			`[preemdesk] ${version()} (${process.env.PREEMDESK_COMMIT?.slice(0, 7) || t('commit inconnu')}), ` +
				`config ${file}${problems}, ${Object.keys(config.providers ?? {}).length} source(s)`
		);
	} catch {
		// Une config illisible le dit déjà elle-même.
	}
	try {
		startHistory();
		startNotify();
		// L'assistant par le bot Telegram des notifications, si une destination le permet.
		startTelegram();
		startDiscord();
		// Dispo des tuiles et invités, journal des alertes : relevés même page fermée.
		startUptime();
		// Le bilan du mois, le 1er à 9 h.
		startReports();
		// Une panne critique qui dure : un diagnostic du modèle, si assistant.diagnose.
		startDiagnoses();
		// Sans mot de passe admin : le code du premier lancement, au journal du conteneur.
		announceSetup();
		if (hasOldTerminalPassword()) {
			console.warn(
				t(
					'[preemdesk] PREEMDESK_TERMINAL_PASSWORD ne sert plus : le terminal s’ouvre avec le mot de passe admin. Retire cette variable.'
				)
			);
		}
		// Le test de débit ne part que si `speedtest:` est dans le YAML, relu à chaque vérification.
		startSpeedtest(() => getConfig().config.speedtest);
	} catch (error) {
		console.error(
			`[preemdesk] historique : ${error instanceof Error ? error.message : String(error)}`
		);
	}
	try {
		console.log(`[preemdesk] ${zonesSummary(getConfig().config.zones)}`);
	} catch {
		// Une config illisible le dit déjà elle-même.
	}
	try {
		untrustedOrigins(frameOrigins(getConfig().config)).catch(() => {});
	} catch {
		// La page refera la vérification.
	}
}

/** Une adresse qui envoie l'en-tête du proxy sans en être un : dit une fois par adresse. */
const spoofers = new Set();
/** @param {string | null} peer */
function warnSpoofed(peer) {
	const key = peer ?? '?';
	if (spoofers.has(key) || spoofers.size > 100) return;
	spoofers.add(key);
	console.warn(
		t(
			"[preemdesk] auth : en-tête d'identité reçu de {key}, qui n'est pas un proxy déclaré (zones.proxies) : ignoré",
			{ key }
		)
	);
}

/** Fermés à l'extérieur, quoi qu'il arrive : les clés d'API et le shell. */
const CLOSED_OUTSIDE = [
	/^\/api\/settings(\/|$)/,
	/^\/api\/terminal(\/|$)/,
	/^\/api\/admin(\/|$)/,
	/^\/api\/actions(\/|$)/,
	/^\/api\/topology(\/|$)/,
	// Le zoom de Flux : la liste des conteneurs d'une machine, comme la détection de la topologie.
	/^\/api\/flow(\/|$)/,
	/^\/api\/home(\/|$)/,
	// La boîte noire : des noms de machines, l'état des conteneurs et leurs journaux.
	/^\/api\/blackbox(\/|$)/,
	// Journaux en direct des conteneurs : réseau local et session admin uniquement.
	/^\/api\/containers(\/|$)/,
	// L'assistant : ce que Preemdesk sait du réseau, et les journaux des conteneurs.
	/^\/api\/assistant(\/|$)/,
	/^\/mcp$/,
	/^\/metrics$/
];
const READING = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Écritures du tableau de bord réservées à la session admin lorsque `auth.edit: admin`. */
const ADMIN_EDIT_ROUTES = [
	/^\/api\/config(\/|$)/,
	/^\/api\/notes(\/|$)/,
	/^\/api\/alerts\/mute(\/|$)/,
	/^\/api\/wallpapers(\/|$)/,
	/^\/api\/cameras\/[^/]+\/ptz(\/|$)/
];

/**
 * Chaque requête reçoit sa zone (`event.locals.zone`). De l'extérieur, Preemdesk n'est qu'un
 * affichage : les réglages et le terminal sont fermés, rien ne s'écrit, et les images des caméras ne
 * partent que si `zones.outside` les nomme. La page de réglages le dit elle-même.
 * @type {import('@sveltejs/kit/hooks').Handle}
 */
async function route({ event, resolve }) {
	const preview = event.url.searchParams.get('zone');
	if (preview === 'outside') {
		event.cookies.set(PREVIEW_COOKIE, 'outside', { path: '/', httpOnly: true, sameSite: 'strict' });
	} else if (preview === 'lan') {
		event.cookies.delete(PREVIEW_COOKIE, { path: '/' });
	}
	let peer = null;
	try {
		peer = event.getClientAddress();
	} catch {
		peer = null;
	}
	markProxyTrust(event.request, isTrustedProxy(peer));
	const previewing =
		preview === 'outside' || (preview !== 'lan' && event.cookies.get(PREVIEW_COOKIE) === 'outside');
	event.locals.visitor = visitorKey({
		peer,
		header: (name) => event.request.headers.get(name)
	});
	event.locals.visit = visitZone({
		peer,
		header: (name) => event.request.headers.get(name),
		preview: previewing ? 'outside' : null
	});
	event.locals.zone = event.locals.visit.zone;

	const { pathname } = event.url;
	const password = readAuthPassword();
	const cookie = event.cookies.get(PAGE_COOKIE);
	const session = verifySession(cookie, password, Date.now(), 'page');
	const auth = pageAuth(getConfig().config, {
		zone: event.locals.zone,
		peer,
		header: (name) => event.request.headers.get(name),
		password: !!password,
		session
	});
	event.locals.auth = auth;
	if (auth.spoofed) warnSpoofed(peer);
	if (!auth.ok && !openWithoutAuth(pathname)) {
		if (pathname.startsWith('/api/')) {
			return new Response(JSON.stringify({ ok: false, message: t('Identification requise.') }), {
				status: 401,
				headers: { 'Content-Type': 'application/json' }
			});
		}
		// `redirect` et non une réponse faite main : SvelteKit y joint les cookies posés plus haut (l'aperçu
		// `?zone=outside`, sans lequel /login jugerait la visite locale et renverrait ici, en boucle), et
		// répond à une navigation de la page (`__data.json`) d'une redirection qu'elle sait suivre.
		const to = returnPath(`${pathname.replace(/\/__data\.json$/, '') || '/'}${event.url.search}`);
		redirect(303, `/login?to=${encodeURIComponent(to)}`);
	}
	// Une session d'accès se prolonge à chaque visite, au plus une fois par jour.
	if (session && password && pageSessionAging(cookie)) {
		event.cookies.set(
			PAGE_COOKIE,
			signSession(password, Date.now(), 'page'),
			pageCookieOptions(event.url, event.request)
		);
	}

	if (event.locals.zone === 'outside') {
		const refuse = (/** @type {string} */ message) =>
			new Response(JSON.stringify({ ok: false, message }), {
				status: 403,
				headers: { 'Content-Type': 'application/json' }
			});
		if (CLOSED_OUTSIDE.some((path) => path.test(pathname))) {
			return refuse(t('Fermé hors du réseau local.'));
		}
		// La connexion est une écriture, et c'est de l'extérieur qu'elle sert le plus ; /api/events garde son jeton Bearer.
		if (
			!READING.has(event.request.method) &&
			pathname !== '/api/auth' &&
			pathname !== '/api/events'
		) {
			return refuse(t('Lecture seule hors du réseau local.'));
		}
		if (pathname.startsWith('/api/cameras/') && !allowedIn('cameras', 'outside')) {
			return refuse(t('Caméras masquées hors du réseau local.'));
		}
	} else if (
		!READING.has(event.request.method) &&
		getConfig().config.auth?.edit === 'admin' &&
		ADMIN_EDIT_ROUTES.some((path) => path.test(pathname)) &&
		!hasSession(event.cookies)
	) {
		return new Response(
			JSON.stringify({ ok: false, message: t('Session admin requise pour modifier le tableau.') }),
			{ status: 401, headers: { 'Content-Type': 'application/json' } }
		);
	}
	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%preemdesk.lang%', language())
	});
}

/**
 * En-têtes communs à toutes les réponses : la page ne dit pas aux services ouverts d'où l'on vient, un
 * fichier garde le type annoncé, et ni caméra, ni micro, ni position ne sont demandés à son nom (services
 * du navigateur intégré compris). HSTS reste l'affaire du reverse proxy.
 */
const SECURITY_HEADERS = {
	'Referrer-Policy': 'same-origin',
	'X-Content-Type-Options': 'nosniff',
	'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
};

/** @type {import('@sveltejs/kit/hooks').Handle} */
export async function handle(input) {
	const response = await route(input);
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		if (!response.headers.has(name)) response.headers.set(name, value);
	}
	// La CSP complète vient de SvelteKit, sur les pages seulement ; le reste garde son cadre.
	const policy = response.headers.get('Content-Security-Policy');
	if (!policy || isCspOff()) {
		response.headers.set('Content-Security-Policy', FRAME_ONLY);
	} else {
		response.headers.set(
			'Content-Security-Policy',
			completeCsp(policy, {
				host: input.event.request.headers.get('host') ?? input.event.url.host,
				logo: getConfig().config.logo
			})
		);
	}
	return response;
}
