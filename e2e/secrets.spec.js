import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import { NOTIFY_FORMS } from '../src/lib/notify/fields.js';
import { PANEL_TILE_TYPES } from '../src/lib/panels.js';
import { SOURCES } from '../src/lib/sources/index.js';
import { WIDGET_TYPES } from '../src/lib/widgets/types.js';

/**
 * Aucune page, aucune réponse GET ne porte un secret de la config. Chaque secret est ici une valeur repère unique ;
 * les routes se lisent dans `src/routes` : une page neuve est testée d'office, et un paramètre inconnu fait échouer.
 */
test.skip(!!process.env.E2E_BASE_URL, 'demande ses propres serveurs');

const PORT = Number(process.env.E2E_PORT || '4174') + 3000;
const FAKE = `127.0.0.1:${PORT + 2}`;
/** Une valeur plausible pour chaque paramètre de route ; les cartes et les lectures de l'assistant passent toutes. */
const PARAMS = /** @type {Record<string, string[]>} */ ({
	'/panel/[id]': ['rack', 'rack?demo=1', 'rack-2u?demo=1'],
	'/demo/[service]': ['sonarr'],
	'/api/blackbox/[id]': ['exemple'],
	'/api/containers/[source]/[name]/logs': ['env-docker/exemple/logs'],
	'/api/cameras/[id]': ['exemple'],
	'/api/cameras/[id]/clip': ['exemple/clip?start=1&end=9'],
	'/api/cameras/[id]/events/[event]/[kind]': ['exemple/events/1/snapshot'],
	'/api/cameras/[id]/live': ['exemple/live'],
	'/api/cameras/[id]/ptz': ['exemple/ptz'],
	'/api/cameras/[id]/timeline': ['exemple/timeline'],
	'/api/gallery/[source]/[id]': ['env-gallery/exemple'],
	'/api/machines/[source]/top': ['env-glances/top'],
	'/api/plex/poster/[id]': ['exemple'],
	'/api/wallpapers/[name]': ['exemple.png'],
	'/api/wallpapers/[name]/thumb': ['exemple.png/thumb']
});
/** Ce qu'une route sans paramètre demande pour répondre. */
const QUERIES = /** @type {Record<string, string[]>} */ ({
	'/': ['', '?demo=1', '?kiosk=1'],
	'/panels': ['', '?demo=1'],
	'/api/hardware/snapshot': ['?kind=kvm&source=env-pikvm', '?kind=kvm&source=adresse-pikvm'],
	'/api/flow/zoom': ['?ip=127.0.0.1'],
	'/api/home/entities': ['env', 'clair', 'adresse'].map((way) => `?sources=${way}-homeassistant`),
	'/api/report': ['', '?current=weekly', '?current=monthly'],
	'/api/settings/api-fields': ['?source=env-api', '?source=clair-api', '?source=adresse-api'],
	'/api/settings/backups': ['', '?file=current']
});
/** Les réponses normales autres que 200, pour une visite locale avec session admin. */
const EXPECTED = /** @type {Record<string, number[]>} */ ({
	// Le banc d'essai n'existe qu'en développement ; sans mot de passe de page, /login renvoie à l'accueil.
	'/dev/cards': [404],
	'/login': [303],
	'/mcp': [405],
	// Son propre jeton, jamais celui d'une session.
	'/api/events': [401],
	// Les faux services n'ont rien à donner, et un fichier qui porte une clé en clair ne sort pas.
	'/api/hardware/snapshot': [404],
	'/api/home/entities': [502],
	'/api/settings/api-fields': [200, 404, 502],
	'/api/settings/backups': [404]
});

/**
 * Les visites sans le mot de passe de page, là où il est exigé partout (`auth.zones: all`), et les seules routes qui
 * leur répondent : la liste est écrite ici exprès, pour qu'une porte ouverte par erreur se voie.
 */
const LOCKED_OUT = {
	'locale, sans mot de passe de page': {},
	'extérieure, sans mot de passe de page': { 'x-forwarded-for': '203.0.113.7' }
};
const OPEN = [
	'/api/health',
	'/api/version',
	'/custom.css',
	'/login',
	'/mcp',
	'/preemdesk.schema.json'
];

/** @type {Map<string, string>} Le nom de chaque secret, et son repère. */
const markers = new Map();
/**
 * Écrits en clair dans une adresse du YAML : la session admin les relit dans le champ de cette adresse, comme dans
 * l'éditeur du fichier. Elle seule, et sur /settings seulement.
 */
const typedInAddress = new Set();
/** @param {string} name @param {string} [value] */
function secret(name, value = `Rp${randomBytes(9).toString('hex')}`) {
	markers.set(name, value);
	return value;
}

/**
 * Où un repère apparaît : tel quel (l'encodage d'une adresse ou du HTML ne touche pas ses lettres et chiffres), ou
 * en base64, quel que soit ce qui le précède (« login:motdepasse »).
 * @param {string} text
 */
function leaksIn(text) {
	const found = [];
	for (const [name, value] of markers) {
		const encoded = [0, 1, 2].map((shift) =>
			Buffer.from('x'.repeat(shift) + value)
				.toString('base64')
				.replace(/=+$/, '')
				.slice(shift ? 4 : 0, -4)
		);
		if (text.includes(value) || encoded.some((one) => text.includes(one))) found.push(name);
	}
	return found;
}

/** Une valeur valable pour un champ qui n'est pas un secret. */
const TEXT = /** @type {Record<string, string>} */ ({
	host: '127.0.0.1',
	chat: '1',
	room: '!exemple:example.org',
	dir: 'photos'
});

/**
 * La config d'un serveur : chaque source du catalogue, une fois par façon d'écrire son secret.
 * @param {string} locale
 * @param {('env' | 'clair' | 'adresse')[]} ways
 */
function build(locale, ways) {
	markers.clear();
	/** @type {Record<string, string>} */
	const env = {
		PREEMDESK_PASSWORD: secret(`${locale} mot de passe admin`),
		PREEMDESK_EVENTS_TOKEN_HASH: secret(
			`${locale} empreinte du webhook`,
			createHash('sha256').update(randomBytes(9)).digest('hex')
		),
		PREEMDESK_MCP_TOKEN_HASH: secret(
			`${locale} empreinte du MCP`,
			createHash('sha256').update(randomBytes(9)).digest('hex')
		),
		OUBLIEE: secret(`${locale} variable sans usage`)
	};
	/** @param {string} name @param {boolean} plain @param {(value: string) => string} [shape] */
	const write = (name, plain, shape = (value) => value) => {
		const value = shape(secret(`${locale} ${name}`));
		if (plain) return value;
		const key = name.toUpperCase().replace(/[^A-Z0-9]/g, '_');
		env[key] = value;
		return `\${${key}}`;
	};
	/** Une adresse à identifiants. @param {string} name @param {string} path */
	const signed = (name, path, scheme = 'http://') => {
		if (locale === 'fr-FR') typedInAddress.add(`${locale} ${name}`);
		return `${scheme}nom:${write(name, locale === 'fr-FR')}@${FAKE}/${path}`;
	};
	/** @param {string} name @param {any[]} fields @param {string} way */
	const fill = (name, fields, way) => {
		/** @type {Record<string, any>} */
		const out = {};
		// TrueNAS refuse une adresse sans https.
		const scheme = name.endsWith('truenas') ? 'https://' : 'http://';
		for (const { key, kind, required } of fields) {
			const id = `${name}.${key}`;
			if (kind === 'secret') {
				const shape = (/** @type {string} */ value) =>
					/^url/.test(key)
						? `http://${FAKE}/${value}`
						: key === 'login'
							? `nom:${value}`
							: name.includes('telegram')
								? `123:${value}`
								: value;
				out[key] = write(id, way === 'clair', shape);
			} else if (kind === 'url') {
				out[key] = way === 'adresse' ? signed(id, name, scheme) : `${scheme}${FAKE}/${way}/${name}`;
			} else if (kind === 'text' && (required || key === 'dir')) out[key] = TEXT[key] ?? 'exemple';
		}
		return out;
	};
	/** @type {Record<string, any>} */
	const providers = {};
	for (const way of ways) {
		for (const { id, fields } of SOURCES) {
			// Une adresse à identifiants, pour les seules sources qui ont une adresse.
			if (way === 'adresse' && !fields.some((field) => field.kind === 'url')) continue;
			providers[`${way}-${id}`] = { kind: id, ...fill(`${way}-${id}`, fields, way) };
		}
	}
	const notify = Object.entries(NOTIFY_FORMS).map(([kind, { fields }], i) => ({
		kind,
		...fill(`notif-${kind}`, fields, ways.includes('clair') && i % 2 ? 'clair' : 'env')
	}));
	const config = {
		title: 'ESSAI',
		locale,
		providers,
		notify,
		feeds: [{ name: 'Exemple', url: signed('flux', 'flux') }],
		...(locale === 'en-GB' && { auth: { zones: 'all' } }),
		assistant: { level: 'all', mcp: { level: 'all' } },
		services: [
			{
				group: 'Test',
				items: [
					{
						name: 'Exemple',
						href: `http://${FAKE}/exemple`,
						ping: signed('ping', 'ping')
					}
				]
			}
		],
		panels: [
			{
				id: 'rack',
				name: 'Rack',
				pages: [0, 24].map((from) => ({
					name: `Page ${from}`,
					tiles: PANEL_TILE_TYPES.slice(from, from + 24).map((type) => ({ type }))
				}))
			}
		],
		layouts: {
			desktop: { columns: ['1fr'], widgets: WIDGET_TYPES.map((type) => ({ type, col: 1 })) },
			desks: [{ id: 'vue', name: 'VUE', labels: {} }]
		}
	};
	return { config, env };
}

/** Aucune requête ne quitte la machine : les faux jetons ne partent vers aucun vrai service. */
// 0.0.0.0 passe aussi : Node 22 résout cette adresse d'écoute locale pour ouvrir un port UDP (SNMP).
const OFFLINE = `import dns from 'node:dns';
const { lookup } = dns;
dns.lookup = (host, ...rest) =>
	/^(localhost|127\\.|0\\.0\\.0\\.0$)/.test(host) ? lookup(host, ...rest) : rest.at(-1)(new Error('hors réseau'));`;

/** @type {(() => unknown)[]} */
const cleanups = [];

/** Rend le chemin de la config. @param {number} port @param {{ config: any, env: Record<string, string> }} setup */
async function start(port, { config, env }) {
	const dir = mkdtempSync(join(tmpdir(), 'preemdesk-secrets-'));
	const file = (/** @type {string} */ name) => join(dir, name);
	writeFileSync(file('preemdesk.yaml'), stringify(config));
	writeFileSync(
		file('.env'),
		Object.entries(env)
			.map(([key, value]) => `${key}=${value}\n`)
			.join('')
	);
	writeFileSync(file('custom.css'), 'body {}');
	const inherited = Object.fromEntries(
		Object.entries(process.env).filter(([key]) => !key.startsWith('PREEMDESK_'))
	);
	const child = spawn(
		process.execPath,
		['--import', `data:text/javascript,${encodeURIComponent(OFFLINE)}`, 'server.js'],
		{
			stdio: ['ignore', 'pipe', 'pipe'],
			env: {
				...inherited,
				HOST: '127.0.0.1',
				PORT: String(port),
				ORIGIN: `http://127.0.0.1:${port}`,
				PREEMDESK_CONFIG: file('preemdesk.yaml'),
				PREEMDESK_ENV: file('.env'),
				PREEMDESK_ACTIONS: '1'
			}
		}
	);
	let log = '';
	for (const out of [child.stdout, child.stderr]) out.on('data', (chunk) => (log += chunk));
	child.on(
		'exit',
		(code, signal) => signal || console.log(`serveur arrêté (${code})\n${log.slice(-3000)}`)
	);
	cleanups.push(async () => {
		const gone = new Promise((resolve) => child.once('exit', resolve));
		child.kill('SIGKILL');
		if (child.exitCode === null) await gone;
		rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
	});
	await expect
		.poll(async () => (await fetch(`http://127.0.0.1:${port}/api/health`).catch(() => null))?.ok, {
			timeout: 25_000
		})
		.toBe(true);
	const health = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
	// Une config refusée laisserait la démo répondre à sa place : le test ne prouverait rien.
	expect(health.config.errors, `la config factice doit être valide\n${log}`).toBe(0);
	return file('preemdesk.yaml');
}

/** Les routes de `src/routes`, d'après leurs fichiers. */
function routes() {
	const files = /** @type {string[]} */ (readdirSync('src/routes', { recursive: true })).map(
		(file) => file.replaceAll('\\', '/')
	);
	const of = (/** @type {string} */ name) =>
		files
			.filter((file) => file === name || file.endsWith(`/${name}`))
			.map((file) => ({ file, route: `/${file.slice(0, -name.length)}`.replace(/(.)\/$/, '$1') }));
	return {
		pages: of('+page.svelte').map(({ route }) => route),
		api: of('+server.js')
			.filter(({ file }) => /export\b.*\bGET\b/.test(readFileSync(`src/routes/${file}`, 'utf8')))
			.map(({ route }) => route)
	};
}

/** @param {string} route @param {string[]} dynamic Les adresses des cartes et des lectures de l'assistant. */
function addresses(route, dynamic) {
	if (!route.includes('[')) return (QUERIES[route] ?? ['']).map((query) => route + query);
	const base = route.slice(0, route.indexOf('['));
	const values =
		PARAMS[route]?.map((value) => base + value) ?? dynamic.filter((url) => url.startsWith(base));
	expect(values.length, `${route} : donne une valeur à son paramètre dans PARAMS`).toBeGreaterThan(
		0
	);
	return values;
}

/** Une réponse, en-têtes compris ; un flux sans fin se lit une seconde. @param {string} url @param {Record<string, string>} headers */
async function read(url, headers) {
	const stop = new AbortController();
	const ask = () => fetch(url, { headers, redirect: 'manual', signal: stop.signal });
	// Une fois de plus si le serveur a fermé une connexion inactive au moment où elle resservait.
	const response = await ask().catch(ask);
	let body = '';
	if (response.headers.get('content-type')?.startsWith('text/event-stream')) {
		const timer = setTimeout(() => stop.abort(), 1000);
		const decoder = new TextDecoder();
		try {
			for await (const chunk of /** @type {any} */ (response.body)) body += decoder.decode(chunk);
		} catch {}
		clearTimeout(timer);
	} else body = Buffer.from(await response.arrayBuffer()).toString('latin1');
	return {
		status: response.status,
		type: response.headers.get('content-type') ?? '',
		text: `${JSON.stringify([...response.headers])}\n${body}`
	};
}

/** Ouvre une session et rend ses cookies. @param {string} origin @param {string} path @param {string} password */
async function signIn(origin, path, password, cookie = '') {
	const response = await fetch(origin + path, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin, cookie },
		body: JSON.stringify({ password })
	});
	expect(response.status, path).toBe(200);
	return [cookie, ...response.headers.getSetCookie().map((one) => one.split(';')[0])]
		.filter(Boolean)
		.join('; ');
}

test.beforeAll(async () => {
	const fake = createServer((req, res) => {
		// Selon la façon, le service répond vide ou refuse : deux chemins où une clé pourrait revenir.
		res.statusCode = req.url?.startsWith('/clair/') ? 401 : 200;
		res.setHeader('content-type', 'application/json');
		res.end(req.url === '/flux' ? '<item><title>Billet</title><link>/billet</link></item>' : '{}');
	});
	await new Promise((resolve) => fake.listen(PORT + 2, '127.0.0.1', () => resolve(null)));
	cleanups.push(() => fake.close());
});
test.afterAll(async () => {
	await Promise.all(cleanups.map((clean) => clean()));
});

for (const [at, locale, ways] of /** @type {const} */ ([
	// Des clés en clair : l'éditeur YAML refuse alors d'ouvrir le fichier.
	[0, 'fr-FR', ['env', 'clair', 'adresse']],
	// Tout en `${VAR}` : l'éditeur s'ouvre et montre les noms, jamais les valeurs. Et un mot de passe de page.
	[1, 'en-GB', ['env', 'adresse']]
]))
	test(`aucun secret ne part au navigateur, sur aucune route (${locale})`, async () => {
		test.setTimeout(120_000);
		const setup = build(locale, [...ways]);
		const locked = locale === 'en-GB';
		const pagePassword = secret(`${locale} mot de passe de page`);
		if (locked) setup.env.PREEMDESK_AUTH_PASSWORD = pagePassword;
		await start(PORT + at, setup);
		const origin = `http://127.0.0.1:${PORT + at}`;
		const access = locked ? await signIn(origin, '/api/auth', pagePassword) : '';
		const admin = await signIn(origin, '/api/admin', setup.env.PREEMDESK_PASSWORD, access);

		const visits = /** @type {Record<string, Record<string, string>>} */ ({
			'locale, session admin': { cookie: admin },
			'locale, sans session': { cookie: access },
			extérieure: { cookie: admin, 'x-forwarded-for': '203.0.113.7' },
			...(locked && LOCKED_OUT)
		});
		// Ce que ces visites sont vraiment, avant de s'y fier.
		const zone = async (/** @type {string} */ name) =>
			(await read(`${origin}/api/topology`, visits[name])).status;
		expect(await zone('locale, sans session')).toBe(200);
		expect(await zone('extérieure')).toBe(403);
		if (locked) {
			// La version ne se dit qu'à une visite locale : celle-ci est donc bien extérieure.
			const health = async (/** @type {Record<string, string>} */ headers) =>
				(await read(`${origin}/api/health`, headers)).text.includes('"version"');
			expect(await health(LOCKED_OUT['locale, sans mot de passe de page'])).toBe(true);
			expect(await health(LOCKED_OUT['extérieure, sans mot de passe de page'])).toBe(false);
		}

		const { pages, api } = routes();
		expect(pages).toContain('/panels');
		const { reads } = await (
			await fetch(`${origin}/api/assistant?level=all`, { headers: { cookie: admin } })
		).json();
		const sourced = WIDGET_TYPES.flatMap((type) =>
			SOURCES.filter((source) => source.cards?.includes(type)).flatMap(({ id }) =>
				ways
					.filter((way) => setup.config.providers[`${way}-${id}`])
					.map((way) => `${type}@${way}-${id}`)
			)
		);
		const dynamic = [
			...[...WIDGET_TYPES, ...sourced].map((key) => `/api/widgets/${key}`),
			...reads.flatMap((/** @type {{ name: string }} */ { name }) =>
				name === 'card'
					? WIDGET_TYPES.map((type) => `/api/assistant/card?level=all&type=${type}`)
					: [`/api/assistant/${name}?level=all&name=exemple`]
			)
		];

		/** @type {{ route: string, url: string, page: boolean }[]} */
		const targets = [
			...pages.flatMap((route) =>
				addresses(route, dynamic).flatMap((url) => {
					const [path, query] = url.split('?');
					const data = `${path === '/' ? '' : path}/__data.json${query ? `?${query}` : ''}`;
					return [url, data].map((one) => ({ route, url: one, page: true }));
				})
			),
			...api.flatMap((route) =>
				addresses(route, dynamic).map((url) => ({ route, url, page: false }))
			)
		];
		/** @type {string[]} */
		const problems = [];
		for (const [visit, headers] of Object.entries(visits)) {
			const queue = [...targets];
			const closed = visit in LOCKED_OUT;
			/** @type {Set<string>} */
			const answered = new Set();
			await Promise.all(
				Array.from({ length: 12 }, async () => {
					for (let next; (next = queue.shift());) {
						const { route, url, page } = next;
						const { status, text } = await read(origin + url, headers);
						const names = leaksIn(text).filter(
							(name) =>
								!(
									route === '/settings' &&
									visit === 'locale, session admin' &&
									typedInAddress.has(name)
								)
						);
						if (names.length) problems.push(`${url} (visite ${visit}) : ${names.join(', ')}`);
						// Une porte fermée : 401 pour l'API, sinon un renvoi vers /login, dit en JSON par `__data.json`.
						if (status !== 401 && !text.includes('/login?to=')) answered.add(route);
						// Une redirection de `__data.json` répond 200 ; une page, ou une route sans paramètre, doit répondre.
						const strict = !closed && (page || visit === 'locale, session admin');
						const data = url.includes('__data.json');
						const allowed =
							route === '/login' && locked ? [303] : [200, ...(EXPECTED[route] ?? [])];
						if (strict && (page || !route.includes('[')) && !data && !allowed.includes(status))
							problems.push(`${url} (visite ${visit}) : réponse ${status}`);
						else if (status === 500) problems.push(`${url} (visite ${visit}) : réponse 500`);
					}
				})
			);
			// /api/events demande son propre jeton : 401 aussi, et rien de plus à y lire.
			if (closed) expect([...answered].sort(), `routes ouvertes (visite ${visit})`).toEqual(OPEN);
		}
		console.log(
			`${locale} : ${pages.length} pages, ${api.length} routes GET, ${targets.length} adresses, ` +
				`${Object.keys(visits).length} visites, ${markers.size} repères`
		);
		expect(problems.sort()).toEqual([]);

		const yaml = await read(`${origin}/api/settings/yaml`, { cookie: admin });
		if (locked) expect(yaml.text).toContain('${ENV_SONARR_KEY}');
		else expect(JSON.parse(yaml.text.slice(yaml.text.indexOf('\n'))).text).toBe('');
	});

test('studio des panels : panel de départ, ajout, choix de la source, enregistrement', async ({
	page
}) => {
	const kvm = (/** @type {string} */ name) => ({
		kind: 'pikvm',
		url: `http://${FAKE}/${name}`,
		login: 'exemple:exemple'
	});
	const file = await start(PORT + 3, {
		config: {
			title: 'ESSAI',
			locale: 'fr-FR',
			providers: {
				nas: { kind: 'unraid', url: `http://${FAKE}/nas`, key: 'exemple' },
				nut: { host: '127.0.0.1' },
				'kvm-a': kvm('kvm-a'),
				'kvm-b': kvm('kvm-b')
			},
			services: [],
			layouts: { desktop: { columns: ['1fr'], widgets: [] } }
		},
		env: { PREEMDESK_PASSWORD: 'exemple-admin' }
	});
	await page.goto(`http://127.0.0.1:${PORT + 3}/panels`);
	// Les panels, puis le bouton qui en ajoute un.
	const chain = page.getByRole('tablist', { name: 'Panels configurés' }).getByRole('button');
	await expect(chain).toHaveCount(2);
	await chain.last().click();
	await expect(chain).toHaveCount(3);
	const instrument = page.getByRole('combobox', { name: 'Instrument', exact: true });
	// Le panel de départ suit les sources déclarées : la machine d'abord.
	await expect(instrument).toHaveValue('node');
	await instrument.selectOption('kvm');
	await page.getByRole('combobox', { name: 'Source', exact: true }).selectOption('kvm-b');
	await page.getByRole('button', { name: /ENREGISTRER/ }).click();
	await expect(page.getByText('Enregistré dans preemdesk.yaml.')).toBeVisible();
	const { panels } = parse(readFileSync(file, 'utf8'));
	const types = panels.map((/** @type {any} */ panel) =>
		panel.pages[0].tiles.map((/** @type {any} */ tile) => tile.type)
	);
	expect(types[0]).toEqual(['node', 'services', 'ups', 'storage', 'clock']);
	expect(types[1]).toEqual(['kvm', 'services', 'ups', 'storage', 'clock']);
	expect(panels[1].pages[0].tiles[0].sources).toEqual(['kvm-b']);
});
