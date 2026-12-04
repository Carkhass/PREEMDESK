import { describeSignature } from './signatures.js';

/**
 * La boîte noire : ce que Preemdesk fige d'une alerte, à sa naissance puis à son rétablissement. Tout ici est
 * pur et sert aussi au navigateur ; l'écriture est dans `blackbox.server.js`.
 *
 * @typedef {import('#lib/providers/impact.js').Link} Link
 * @typedef {{ id: string, name: string, kind: string, depth: number, root?: boolean, from: number | null, to: number | null }} Lane
 *   Un maillon de la chaîne, et quand il est tombé puis revenu.
 * @typedef {{ name: string, unit: string, max?: number, points: [number, number][] }} Trace
 * @typedef {{ t: number, kind: 'image', name: string, from: string, to: string } | { t: number, kind: 'config', sections: string[] }} Change
 * @typedef {{ id: string, key: string, t: number, end: number | null, closed: boolean, title: string, severity: string, sig: string | null, fresh: boolean, bytes: number, file: boolean, again?: number }} Entry
 *   Une ligne de l'index : `file`, sa capture est encore là ; `fresh`, l'image de la racine venait de changer.
 */

export const BEFORE_MS = 3_600_000;
/** Une panne longue ne tasse pas l'heure d'avant : la fenêtre s'arrête là. */
export const AFTER_MS = 3 * 3_600_000;
/** Après le rétablissement, le temps que ce qui dépend de la racine revienne aussi. */
export const SETTLE_MS = 120_000;
const DAY_MS = 86_400_000;
export const CHANGES_MS = 7 * DAY_MS;
/** L'image qui vient de changer : le premier suspect. */
export const FRESH_MS = DAY_MS;
/** La même panne ne se capture qu'une fois par période. */
export const QUIET_MS = 6 * 3_600_000;
export const KEEP_MS = 366 * DAY_MS;
export const KEEP_BYTES = 20 * 1024 * 1024;
const KEEP_LAST = 5;
const MAX_LANES = 14;

/**
 * Le maillon dont parle une alerte : la racine d'un incident, la tuile d'un service, celle de sa source, ou
 * le premier conteneur en panne. `null` pour une alerte sans machine (une box, un onduleur).
 * @param {{ id: string }} alert
 * @param {Link[]} chain
 * @param {string | undefined} tile Le nom de la tuile de sa source.
 */
export function subjectOf(alert, chain, tile) {
	const [, scope, named] = /^(service|incident):(.+)$/.exec(alert.id) ?? [];
	// Une tuile porte souvent le nom de son conteneur : `service:` vise la tuile, `incident:` la racine.
	if (scope === 'service')
		return chain.find((l) => l.kind === 'service' && l.name === named) ?? null;
	if (scope) return chain.find((l) => l.kind !== 'service' && l.name === named) ?? null;
	if (alert.id === 'containers') return chain.find((l) => l.kind === 'container' && l.down) ?? null;
	return (tile && chain.find((l) => l.kind === 'service' && l.name === tile)) || null;
}

/**
 * La chaîne d'une panne, de l'hôte à ce qui en dépend, la racine marquée : le plus haut maillon tombé au-dessus
 * du sujet, sinon le sujet.
 * @param {Link[]} chain
 * @param {Link} subject
 * @param {number} now
 * @returns {Lane[]}
 */
export function lanesOf(chain, subject, now) {
	const byId = new Map(chain.map((link) => [link.id, link]));
	/** @type {Link[]} */
	const path = [];
	let up = /** @type {Link | undefined} */ (subject);
	while (up && !path.includes(up)) {
		path.unshift(up);
		up = up.parent ? byId.get(up.parent) : undefined;
	}
	const root = path.find((link) => link.down) ?? subject;
	/** @type {Lane[]} */
	const lanes = [];
	/** @param {Link} link @param {number} depth */
	const add = (link, depth) => {
		const from = link.down ? now : null;
		const lane = { id: link.id, name: link.name, kind: link.kind, depth, from, to: null };
		lanes.push(link.id === root.id ? { ...lane, root: true } : lane);
	};
	path.slice(0, path.indexOf(root) + 1).forEach(add);
	// En profondeur : chaque maillon suivi de ce qu'il porte, les tombés d'abord, pour que la place ne leur manque pas.
	/** @param {Link} link @param {number} depth */
	const below = (link, depth) => {
		const children = chain
			.filter((other) => other.parent === link.id && !lanes.some((lane) => lane.id === other.id))
			.sort((a, b) => Number(!!b.down) - Number(!!a.down));
		for (const child of children) {
			add(child, depth + 1);
			below(child, depth + 1);
		}
	};
	below(root, lanes.length - 1);
	return lanes.slice(0, MAX_LANES);
}

/**
 * Les maillons suivis à chaque relevé : qui tombe, qui revient. Rend vrai si quelque chose a changé.
 * @param {Lane[]} lanes
 * @param {Link[]} chain
 * @param {number} now
 */
export function followLanes(lanes, chain, now) {
	const down = new Map(chain.map((link) => [link.id, !!link.down]));
	let changed = false;
	for (const lane of lanes) {
		const fallen = down.get(lane.id);
		if (fallen && (!lane.from || lane.to)) {
			lane.from ??= now;
			lane.to = null;
			changed = true;
		} else if (fallen === false && lane.from && !lane.to) {
			lane.to = now;
			changed = true;
		}
	}
	return changed;
}

/**
 * Les conteneurs à lire : la racine (ou celui qui porte la tuile en cause), ce qui la porte, puis deux touchés.
 * @param {Lane[]} lanes
 */
export function containersOf(lanes) {
	const at = lanes.findIndex((lane) => lane.root);
	/** @param {Lane[]} list */
	const named = (list) => list.filter((lane) => lane.kind === 'container').map((lane) => lane.name);
	return [
		...new Set([
			...named(lanes.slice(0, at + 1).reverse()),
			...named(lanes.slice(at + 1)).slice(0, 2)
		])
	];
}

/**
 * Deux relevés d'une même courbe, bout à bout.
 * @param {Trace[]} traces
 * @param {Trace[]} more
 */
export function extendTraces(traces, more) {
	return traces.map((trace) => {
		const last = trace.points.at(-1)?.[0] ?? 0;
		const next = more.find((other) => other.name === trace.name)?.points ?? [];
		return { ...trace, points: [...trace.points, ...next.filter(([t]) => t > last)] };
	});
}

/**
 * Ce qui a changé d'image entre deux relevés. Un conteneur absent garde sa dernière image connue : recréé, il se
 * compare à elle.
 * @param {Record<string, { id: string, label: string }>} known
 * @param {{ name: string, imageId?: string, label: string }[]} handles
 * @param {number} now
 * @returns {{ known: Record<string, { id: string, label: string }>, changes: Change[] }}
 */
export function imageChanges(known, handles, now) {
	const next = { ...known };
	/** @type {Change[]} */
	const changes = [];
	for (const { name, imageId, label } of handles) {
		const old = known[name];
		if (!imageId || old?.id === imageId) continue;
		if (old) {
			// La même étiquette sur une autre image (refaite) : son empreinte les distingue.
			const word = (/** @type {{ id: string, label: string }} */ image) =>
				old.label === label
					? `${label} (${image.id.replace('sha256:', '').slice(0, 7)})`
					: image.label;
			const to = word({ id: imageId, label });
			changes.push({ t: now, kind: 'image', name, from: word(old), to });
		}
		next[name] = { id: imageId, label };
	}
	return { known: next, changes };
}

/** Ce qui ne peut pas causer une panne : l'apparence et la disposition. */
const LOOKS = new Set([
	'appearance',
	'ambiances',
	'layouts',
	'screens',
	'serviceOrder',
	'bookmarks'
]);

/**
 * Les sections de la config qui ont changé.
 * @param {Record<string, any>} before
 * @param {Record<string, any>} after
 */
export const configSections = (before, after) =>
	[...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
		(key) => !LOOKS.has(key) && JSON.stringify(before[key]) !== JSON.stringify(after[key])
	);

/**
 * Les captures à effacer : plus d'un an, plus que la première et les cinq dernières d'une même panne, puis les
 * plus vieilles au-delà de la place. Leur ligne d'index reste.
 * @param {Entry[]} entries Dans l'ordre du temps.
 * @param {number} now
 * @param {number} [maxBytes]
 * @returns {Set<string>}
 */
export function dropped(entries, now, maxBytes = KEEP_BYTES) {
	const kept = entries.filter((entry) => entry.file);
	/** @type {Set<string>} */
	const drop = new Set();
	/** @type {Map<string, Entry[]>} */
	const byKey = new Map();
	for (const entry of kept) byKey.set(entry.key, [...(byKey.get(entry.key) ?? []), entry]);
	for (const list of byKey.values())
		for (const entry of list.slice(1, -KEEP_LAST)) drop.add(entry.id);
	for (const entry of kept) if (entry.t < now - KEEP_MS) drop.add(entry.id);
	let bytes = kept.reduce((sum, entry) => sum + (drop.has(entry.id) ? 0 : entry.bytes), 0);
	for (const entry of kept) {
		if (bytes <= maxBytes) break;
		if (drop.has(entry.id)) continue;
		drop.add(entry.id);
		bytes -= entry.bytes;
	}
	return drop;
}

/**
 * Les naissances d'une alerte au journal, les plus récentes d'abord, chacune avec sa durée et la signature de
 * sa capture.
 * @param {{ t: number, kind: string, id: string, durationMs?: number }[]} events
 * @param {Entry[]} entries
 * @param {string} key
 */
export function returnsOf(events, entries, key) {
	const own = events.filter((event) => event.id === key);
	return own
		.flatMap((event, i) => {
			if (event.kind !== 'open') return [];
			const end = own.slice(i + 1).find((other) => other.kind !== 'worse');
			const entry = entries.find((one) => one.key === key && one.t === event.t);
			return [
				{
					t: event.t,
					durationMs: end?.kind === 'resolved' ? (end.durationMs ?? null) : null,
					sig: entry?.sig ?? null,
					id: entry?.file ? entry.id : null,
					fresh: entry?.fresh ?? false
				}
			];
		})
		.reverse();
}

const HABIT_MIN = 5;
const HABIT_WINDOW = 30;

/**
 * L'heure à laquelle une panne revient, à l'heure de celui qui lit : au moins cinq naissances, et 70 % d'entre
 * elles dans la même demi-heure.
 * @param {number[]} times
 * @returns {{ hits: number, total: number, minute: number } | null}
 */
export function habitOf(times) {
	if (times.length < HABIT_MIN) return null;
	const minutes = times.map((t) => new Date(t).getHours() * 60 + new Date(t).getMinutes());
	let best = { hits: 0, minute: 0 };
	for (const start of minutes) {
		const inside = minutes
			.map((minute) => (minute - start + 1440) % 1440)
			.filter((gap) => gap <= HABIT_WINDOW);
		if (inside.length > best.hits) {
			const mean = inside.reduce((a, b) => a + b, 0) / inside.length;
			best = { hits: inside.length, minute: Math.round(start + mean) % 1440 };
		}
	}
	return best.hits >= HABIT_MIN && best.hits >= times.length * 0.7
		? { ...best, total: times.length }
		: null;
}

/**
 * Trois captures au moins, toutes peu après un changement d'image : combien, sinon 0.
 * @param {{ fresh: boolean, id: string | null }[]} returns
 */
export function followsUpdates(returns) {
	const known = returns.filter((one) => one.id);
	return known.length >= 3 && known.every((one) => one.fresh) ? known.length : 0;
}

/** @param {string} text */
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Ce qui nomme le réseau, remplacé : adresses IP et MAC, e-mails, domaines de la config. La même valeur garde
 * le même pseudonyme dans tout le texte.
 * @param {string} text
 * @param {string[]} hosts Les hôtes de la config.
 */
export function pseudonymize(text, hosts) {
	/** @type {Map<string, string>} */
	const names = new Map();
	/** @param {string} kind */
	const alias = (kind) => (/** @type {string} */ value) => {
		const key = `${kind} ${value.toLowerCase()}`;
		if (!names.has(key)) {
			const n = [...names.keys()].filter((known) => known.startsWith(`${kind} `)).length + 1;
			names.set(key, `${kind}-${n}`);
		}
		return /** @type {string} */ (names.get(key));
	};
	// Un domaine emporte ses sous-domaines : `example.org` couvre `nas.example.org`.
	const domains = new Set(
		hosts
			.filter((host) => host.includes('.') && !/^[\d.]+$/.test(host))
			.map((host) => host.split('.').slice(-2).join('.'))
	);
	let out = text.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, alias('EMAIL'));
	for (const domain of domains) {
		out = out.replace(
			new RegExp(`(?<![\\w-])(?:[a-z0-9-]+\\.)*${escaped(domain)}(?![\\w-])`, 'gi'),
			alias('DOMAINE')
		);
	}
	return out
		.replace(/\b(?:[0-9a-f]{2}:){5}[0-9a-f]{2}\b/gi, alias('MAC'))
		.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, alias('HÔTE'));
}

/**
 * « 40 s », « 12 min », « 2 h 04 », « 3 j ».
 * @param {number | null | undefined} ms
 */
export function spanWords(ms) {
	if (ms === null || ms === undefined) return 'en cours';
	const s = Math.round(ms / 1000);
	if (s < 60) return `${s} s`;
	if (s < 3600) return `${Math.round(s / 60)} min`;
	if (s < 172_800) {
		return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
	}
	return `${Math.round(s / 86_400)} j`;
}

/**
 * « −4 s », « +12 min » : un instant, vu de la chute.
 * @param {number} t
 * @param {number} fall
 */
export const fromFall = (t, fall) => `${t < fall ? '−' : '+'}${spanWords(Math.abs(t - fall))}`;

/**
 * Le diagnostic en texte, prêt à coller : faits, courbes résumées, changements, retours, puis les journaux
 * quand la capture les porte.
 * @param {any} box Une capture.
 * @param {ReturnType<typeof returnsOf>} returns
 */
export function reportText(box, returns) {
	const at = (/** @type {number} */ t) => fromFall(t, box.t);
	// Le conteneur tourne souvent en UTC : l'heure le dit, quel que soit celui qui la lit.
	const stamp = (/** @type {number} */ t) =>
		new Date(t).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
	const out = [
		`INCIDENT : ${box.title}${box.meta ? ` (${box.meta})` : ''}`,
		`Début : ${stamp(box.t)} · gravité : ${box.severity} · durée : ${spanWords(box.end ? box.end - box.t : null)}`
	];
	if (box.lanes.length) out.push('', 'CHAÎNE (ce qui porte quoi)');
	for (const lane of box.lanes) {
		const state = lane.from
			? `tombé à ${at(lane.from)}${lane.to ? `, revenu à ${at(lane.to)}` : ''}`
			: 'en marche';
		out.push(
			`${'  '.repeat(lane.depth)}${lane.name} (${lane.kind}) : ${state}${lane.root ? ' <- racine' : ''}`
		);
	}
	for (const { name, facts, after } of box.containers) {
		if (!facts) continue;
		out.push(
			'',
			`CONTENEUR ${name}`,
			[
				`image ${facts.label}${after && after.label !== facts.label ? `, puis ${after.label}` : ''}`,
				`état ${facts.status ?? '?'}`,
				...(facts.finishedAt && !facts.running ? [`arrêté à ${at(facts.finishedAt)}`] : []),
				`code de sortie ${facts.exit ?? '?'}`,
				`manque de mémoire : ${facts.oom ? 'oui' : 'non'}`,
				`redémarrages : ${facts.restarts ?? 0}`,
				...(facts.health ? [`santé : ${facts.health}`] : [])
			].join(' · ')
		);
	}
	const measured = box.traces.filter((/** @type {Trace} */ trace) => trace.points.length);
	if (measured.length)
		out.push('', 'MESURES (moyenne d’avant -> maximum à 10 min autour de la chute)');
	for (const { name, unit, points } of /** @type {Trace[]} */ (measured)) {
		const before = points.filter(([t]) => t < box.t - 600_000).map(([, v]) => v);
		const near = points.filter(([t]) => Math.abs(t - box.t) <= 600_000).map(([, v]) => v);
		const mean = before.length
			? Math.round(before.reduce((a, b) => a + b, 0) / before.length)
			: '?';
		out.push(`${name} : ${mean} -> ${near.length ? Math.round(Math.max(...near)) : '?'} ${unit}`);
	}
	out.push('', 'CHANGEMENTS DES 7 DERNIERS JOURS');
	if (!box.changes.length) out.push('aucun relevé');
	for (const change of /** @type {Change[]} */ (box.changes)) {
		out.push(
			`${stamp(change.t)} : ${change.kind === 'image' ? `${change.name}, image ${change.from} -> ${change.to}` : `config, sections ${change.sections.join(', ')}`}`
		);
	}
	out.push('', `MÊME ALERTE : ${returns.length} fois en un an`);
	for (const one of returns.slice(0, 8)) out.push(`${stamp(one.t)} : ${spanWords(one.durationMs)}`);
	const sig = describeSignature(box.signature);
	if (sig) {
		const line = box.signature.line ? ` (${box.signature.line})` : '';
		out.push('', `SIGNATURE RECONNUE : ${sig.name}${line}`);
	}
	for (const [name, rows] of Object.entries(box.logs ?? {})) {
		if (!rows.length) continue;
		out.push('', `JOURNAL DE ${name} (lignes semblables réunies, secrets masqués)`);
		let fell = false;
		for (const row of rows) {
			if (!fell && row.t >= box.t) {
				fell = true;
				out.push('--- chute ---');
			}
			out.push(`${at(row.t)} ${row.text}${row.n > 1 ? ` (x ${row.n})` : ''}`);
		}
	}
	return out.join('\n');
}
