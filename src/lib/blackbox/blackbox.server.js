import { t } from '#lib/i18n/t.js';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { configHosts, getConfig, secretValues } from '#lib/config/load.server.js';
import { HISTORY_DIR } from '#lib/history/recorder.server.js';
import { blackboxSources } from '#lib/providers/index.server.js';
import {
	CHANGES_MS,
	FRESH_MS,
	KEEP_MS,
	QUIET_MS,
	SETTLE_MS,
	configSections,
	containersOf,
	dropped,
	extendTraces,
	followLanes,
	imageChanges,
	lanesOf,
	pseudonymize,
	reportText,
	returnsOf,
	subjectOf
} from './blackbox.js';
import { OTHER_CHARS, ROOT_CHARS, groupLines, maskSecrets, mergeRows } from './logs.js';
import { signatureOf } from './signatures.js';

/**
 * La boîte noire, côté serveur : la veille (`uptime.server.js`) lui passe ce qui naît et ce qui se rétablit. Une
 * capture par fichier, compressée, dans `/data/history/incidents`, et un index d'une ligne chacune. Rien de ce
 * qui vient d'un journal n'est écrit avant d'être masqué.
 *
 * @typedef {import('./blackbox.js').Entry} Entry
 * @typedef {import('./blackbox.js').Change} Change
 */

const DIR = join(HISTORY_DIR, 'incidents');
const INDEX_PATH = join(DIR, 'index.json');
const CHANGES_PATH = join(HISTORY_DIR, 'changes.json');
/** Un réseau qui tombe fait naître dix alertes d'un coup : les premières, critiques devant, suffisent. */
const MAX_BIRTHS = 5;
const MAX_CHANGES = 2000;
const BEFORE_S = 3600;
/** Le journal relu au rétablissement : sa fin, pas des heures d'une même erreur. */
const TAIL_S = 600;

/**
 * Sur `globalThis` : le rechargement à chaud de Vite ne perd pas les captures en cours.
 * @type {{ __preemdeskBlackbox?: { index: Entry[] | null, open: Map<string, any>, changes: { images: Record<string, { id: string, label: string }>, events: Change[] } | null, config: Record<string, any> | null, warned: boolean } }}
 */
const holder = /** @type {any} */ (globalThis);

function store() {
	holder.__preemdeskBlackbox ??= {
		index: null,
		open: new Map(),
		changes: null,
		config: null,
		warned: false
	};
	return holder.__preemdeskBlackbox;
}

/** @param {string} path @param {string | Buffer} content */
function writeWhole(path, content) {
	try {
		mkdirSync(DIR, { recursive: true });
		writeFileSync(`${path}.tmp`, content, { mode: 0o600 });
		renameSync(`${path}.tmp`, path);
		return true;
	} catch (error) {
		const state = store();
		// Une fois suffit : le disque plein ne remplit pas aussi le journal.
		if (!state.warned)
			console.error(
				t('[preemdesk] boîte noire non écrite ({error})', {
					error: error instanceof Error ? error.message : error
				})
			);
		state.warned = true;
		return false;
	}
}

/** @param {string} id */
const fileOf = (id) => join(DIR, `${id}.json.gz`);

/** @returns {Entry[]} */
function index() {
	const state = store();
	if (!state.index) {
		try {
			const saved = JSON.parse(readFileSync(INDEX_PATH, 'utf8'));
			state.index = Array.isArray(saved) ? saved.filter((one) => typeof one?.id === 'string') : [];
		} catch {
			state.index = [];
		}
	}
	return /** @type {Entry[]} */ (state.index);
}

/** @param {string} id Un identifiant de l'index : jamais un chemin. */
function readBox(id) {
	try {
		return JSON.parse(gunzipSync(readFileSync(fileOf(id))).toString('utf8'));
	} catch {
		return null;
	}
}

/**
 * Écrit une capture et sa ligne d'index, puis efface ce qui dépasse.
 * @param {any} box
 * @param {number} now
 */
function save(box, now) {
	const bytes = gzipSync(JSON.stringify(box));
	const file = writeWhole(fileOf(box.id), bytes);
	const state = store();
	const root = box.lanes.find((/** @type {any} */ lane) => lane.root)?.name;
	/** @type {Entry} */
	const entry = {
		id: box.id,
		key: box.key,
		t: box.t,
		end: box.end,
		closed: box.closed,
		title: box.title,
		severity: box.severity,
		sig: box.signature?.id ?? null,
		fresh: box.changes.some(
			(/** @type {Change} */ change) =>
				change.kind === 'image' && change.name === root && change.t > box.t - FRESH_MS
		),
		bytes: bytes.length,
		file
	};
	const entries = index().filter((one) => one.t > now - KEEP_MS);
	const at = entries.findIndex((one) => one.id === box.id);
	if (at < 0) entries.push(entry);
	else entries[at] = { ...entries[at], ...entry };
	for (const id of dropped(entries, now)) {
		const old = entries.find((one) => one.id === id);
		if (!old || state.open.has(id)) continue;
		old.file = false;
		rmSync(fileOf(id), { force: true });
	}
	// Une ligne plus vieille qu'un an quitte l'index avec son fichier.
	for (const old of index()) {
		if (old.t <= now - KEEP_MS && old.file) rmSync(fileOf(old.id), { force: true });
	}
	state.index = entries;
	writeWhole(INDEX_PATH, JSON.stringify(entries));
}

function changes() {
	const state = store();
	if (!state.changes) {
		try {
			const saved = JSON.parse(readFileSync(CHANGES_PATH, 'utf8'));
			state.changes = {
				images: saved?.images ?? {},
				events: Array.isArray(saved?.events) ? saved.events : []
			};
		} catch {
			state.changes = { images: {}, events: [] };
		}
	}
	return /** @type {{ images: Record<string, { id: string, label: string }>, events: Change[] }} */ (
		state.changes
	);
}

/**
 * Note les images et les sections de config qui ont changé depuis le dernier relevé. Le premier relevé d'un
 * conteneur, ou d'une config, ne fait que l'apprendre.
 * @param {{ name: string, imageId?: string, label: string }[]} handles
 * @param {number} now
 */
function noteChanges(handles, now) {
	const state = store();
	const kept = changes();
	const { known, changes: found } = imageChanges(kept.images, handles, now);
	const { config } = getConfig();
	if (state.config && state.config !== config) {
		const sections = configSections(state.config, config);
		if (sections.length) found.push({ t: now, kind: 'config', sections });
	}
	state.config = config;
	const learned = Object.keys(known).length !== Object.keys(kept.images).length;
	if (!found.length && !learned) return;
	state.changes = {
		images: known,
		events: [...kept.events, ...found]
			.filter((event) => event.t > now - KEEP_MS)
			.slice(-MAX_CHANGES)
	};
	writeWhole(CHANGES_PATH, JSON.stringify(state.changes));
}

/**
 * Le journal et l'état de chaque conteneur d'une capture. Un hôte muet ne rend rien : `late`, ils seront lus au
 * rétablissement.
 * @param {any} sources
 * @param {string[]} names
 * @param {number} fall
 * @param {number} since En secondes.
 */
async function readContainers(sources, names, fall, since) {
	const secrets = secretValues();
	return Promise.all(
		names.map(async (name, i) => {
			const handle = sources.handles.find((/** @type {any} */ one) => one.name === name);
			if (!handle || !sources.reader) return { name, facts: null, rows: null };
			try {
				const facts = await sources.reader.inspect(handle);
				const lines = await sources.reader.logs(handle, { since, tty: facts.tty });
				const clean = lines.map((/** @type {import('./logs.js').Line} */ line) => ({
					...line,
					text: maskSecrets(line.text, secrets)
				}));
				return {
					name,
					facts: { ...facts, label: handle.label },
					rows: groupLines(clean, fall, i ? OTHER_CHARS : ROOT_CHARS)
				};
			} catch {
				return { name, facts: null, rows: null };
			}
		})
	);
}

/**
 * La première passe : ce qu'on sait à la naissance.
 * @param {any} alert
 * @param {any} sources
 * @param {number} now
 */
async function capture(alert, sources, now) {
	const subject = subjectOf(alert, sources.chain, sources.tileOf(alert));
	const lanes = subject ? lanesOf(sources.chain, subject, now) : [];
	const [containers, traces] = await Promise.all([
		readContainers(sources, containersOf(lanes), now, Math.floor(now / 1000) - BEFORE_S),
		sources.curves(alert.id, lanes)
	]);
	// Une tuile qui ne répond plus devant son conteneur : s'il tourne encore, il est figé.
	const at = lanes.findIndex((lane) => lane.root);
	const silent =
		lanes[at]?.kind === 'service' && lanes[at - 1]?.kind === 'container'
			? lanes[at - 1].name
			: null;
	const box = {
		version: 1,
		id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
		key: alert.id,
		t: now,
		end: null,
		closed: false,
		title: alert.title,
		meta: alert.meta ?? '',
		severity: alert.severity,
		lanes,
		traces,
		containers: containers.map(({ name, facts }) => ({ name, facts })),
		logs: Object.fromEntries(
			containers.filter(({ rows }) => rows).map(({ name, rows }) => [name, rows])
		),
		late: containers.length > 0 && containers.every(({ rows }) => !rows),
		readAt: now,
		changes: changes().events.filter((event) => event.t > now - CHANGES_MS),
		signature: signatureOf(
			containers.map(({ name, facts, rows }) => ({
				name,
				facts: facts && name === silent ? { ...facts, answers: false } : facts,
				rows: rows ?? []
			})),
			now
		)
	};
	store().open.set(box.id, box);
	save(box, now);
}

/**
 * La seconde passe, une fois la panne finie : la suite des courbes et des journaux, l'état d'après.
 * @param {any} box
 * @param {any} sources
 * @param {number} now
 */
async function finish(box, sources, now) {
	const names = box.containers.map((/** @type {any} */ one) => one.name);
	const since = box.late
		? Math.floor(box.t / 1000) - BEFORE_S
		: Math.max(Math.floor(box.readAt / 1000), Math.floor(box.end / 1000) - TAIL_S);
	const [containers, traces] = await Promise.all([
		readContainers(sources, names, box.t, since),
		sources.curves(box.key, box.lanes)
	]);
	box.traces = extendTraces(box.traces, traces);
	for (const { name, facts, rows } of containers) {
		const one = box.containers.find((/** @type {any} */ other) => other.name === name);
		if (facts) one.after = facts;
		one.facts ??= facts;
		if (!rows) continue;
		const known = box.logs[name] ?? [];
		const fresh = box.logs[name] ? rows.filter((row) => row.t > box.readAt) : rows;
		box.logs[name] = mergeRows(known, fresh, box.t);
	}
	box.signature ??= signatureOf(
		box.containers.map((/** @type {any} */ one) => ({
			name: one.name,
			// L'état d'après dirait « il tourne » : seul le journal parle encore.
			facts: null,
			rows: box.logs[one.name] ?? []
		})),
		box.t
	);
	box.closed = true;
	store().open.delete(box.id);
	save(box, now);
}

/**
 * Un relevé de la veille : note ce qui a changé, capture ce qui naît, suit ce qui est en cours, referme ce qui
 * s'est rétabli. Jamais d'erreur vers la veille : la dispo et le journal passent avant.
 * @param {{ alerts: any[], born: string[], active: Set<string>, now: number }} state
 *   `born` : les alertes nées à ce relevé ; `active` : celles que le journal tient pour ouvertes.
 */
export async function watchIncidents({ alerts, born, active, now }) {
	const sources = await blackboxSources();
	const state = store();
	noteChanges(sources.handles, now);
	// Après un redémarrage, les captures restées ouvertes se reprennent.
	for (const entry of index()) {
		if (entry.closed || state.open.has(entry.id)) continue;
		const box = entry.file ? readBox(entry.id) : null;
		if (box) state.open.set(entry.id, box);
		else entry.closed = true;
	}
	for (const box of state.open.values()) {
		const followed = followLanes(box.lanes, sources.chain, now);
		if (active.has(box.key)) {
			// Revenue avant d'être refermée : c'est la même panne.
			const again = box.end !== null;
			box.end = null;
			if (followed || again) save(box, now);
		} else if (!box.end) {
			box.end = now;
			save(box, now);
		} else if (now - box.end >= SETTLE_MS) await finish(box, sources, now);
	}
	const births = born
		.filter((id) => !id.startsWith('git:'))
		.map((id) => alerts.find((alert) => alert.id === id))
		.filter(Boolean)
		.sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical'));
	let taken = 0;
	for (const alert of births) {
		const last = index().findLast((entry) => entry.key === alert.id);
		if (last && last.t > now - QUIET_MS) {
			last.again = (last.again ?? 0) + 1;
			writeWhole(INDEX_PATH, JSON.stringify(index()));
			continue;
		}
		if (taken++ < MAX_BIRTHS) await capture(alert, sources, now);
	}
}

/**
 * La capture de chaque alerte récente, pour son bouton : encore ouverte, ou de moins de 6 h (revenue entre-temps,
 * elle n'en a pas d'autre). Une vieille panne se retrouve dans l'historique.
 * @param {number} [now]
 */
export function latestBoxes(now = Date.now()) {
	/** @type {Record<string, string>} */
	const latest = {};
	for (const entry of index()) {
		if (entry.file && (!entry.end || entry.t > now - QUIET_MS)) latest[entry.key] = entry.id;
	}
	return latest;
}

/**
 * La panne d'une capture, pour la rattacher à une conversation de l'assistant.
 * @param {string} id
 * @returns {import('#lib/assistant/journal.js').Incident | null}
 */
export function incidentOf(id) {
	const entry = index().find((one) => one.id === id);
	return entry ? { box: entry.id, key: entry.key, t: entry.t } : null;
}

/** L'index, pour le diagnostic automatique (`assistant/diagnose.server.js`). */
export const incidentIndex = () => index();

/**
 * Le diagnostic automatique d'une capture : `diag` à l'index dès l'appel (une fois par panne, même s'il échoue),
 * puis son texte ou la raison de son échec dans la capture.
 * @param {string} id
 * @param {number} now
 * @param {{ at: number, level: string, text?: string, problem?: string }} [diagnosis]
 */
export function noteDiagnosis(id, now, diagnosis) {
	const entry = index().find((one) => one.id === id);
	if (!entry) return;
	entry.diag ??= now;
	if (!diagnosis) {
		writeWhole(INDEX_PATH, JSON.stringify(index()));
		return;
	}
	const box = store().open.get(id) ?? readBox(id);
	if (!box) return;
	box.diagnosis = diagnosis;
	save(box, now);
}

const DAY_MS = 86_400_000;

/**
 * Les captures des derniers jours, les plus récentes d'abord, une ligne chacune (l'assistant). `kept` : son
 * détail est encore là.
 * @param {number} days
 * @param {number} [now]
 */
export const listBoxes = (days, now = Date.now()) =>
	index()
		.filter((entry) => entry.t > now - days * DAY_MS)
		.sort((a, b) => b.t - a.t)
		.map(({ id, key, t, end, title, severity, sig, again, file }) => ({
			id,
			alert: key,
			t,
			end,
			title,
			severity,
			signature: sig,
			again: again ?? 0,
			kept: file
		}));

/**
 * Ce qui a changé ces derniers jours : les images des conteneurs, les sections de la config.
 * @param {number} days
 * @param {number} [now]
 */
export const recentChanges = (days, now = Date.now()) =>
	changes().events.filter((event) => event.t > now - days * DAY_MS);

/** @param {string} key @param {number} t */
export const boxAt = (key, t) =>
	index().find((entry) => entry.file && entry.key === key && entry.t === t)?.id;

/**
 * Une capture pour le navigateur. Verrouillée, rien de ce que disent les journaux n'y est : ni leurs lignes, ni
 * celle que cite la signature, ni l'alerte qui en vient.
 * @param {string} id
 * @param {{ t: number, kind: string, id: string, durationMs?: number }[]} events Le journal des alertes.
 * @param {boolean} locked
 */
export function openBox(id, events, locked) {
	const entry = index().find((one) => one.id === id && one.file);
	// En cours, la mémoire est plus fraîche que le fichier.
	const box = entry && (store().open.get(id) ?? readBox(id));
	if (!entry || !box) return null;
	const returns = returnsOf(events, index(), box.key);
	const names = Object.keys(box.logs);
	const shown = locked
		? {
				...box,
				logs: Object.fromEntries(names.map((name) => [name, []])),
				signature: box.signature && { id: box.signature.id, container: box.signature.container },
				// Fait avec les journaux, il peut les citer.
				diagnosis: box.diagnosis?.level === 'facts' ? box.diagnosis : undefined
			}
		: box;
	return {
		...shown,
		locked,
		again: entry.again ?? 0,
		bytes: entry.bytes,
		returns,
		report: pseudonymize(reportText(shown, returns), configHosts())
	};
}
