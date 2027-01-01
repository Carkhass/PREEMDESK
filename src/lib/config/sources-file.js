import { t } from '#lib/i18n/t.js';
import { parseEnv } from 'node:util';
import { isMap, isSeq, parseDocument } from 'yaml';
import { interpolate } from './interpolate.js';
import { keepFormat } from './keep-format.js';
import { providerInstances } from './instances.js';
import { sourceById, SOURCES } from './sources.js';

/**
 * Lit et réécrit les sources et les services, sans toucher au disque. Une valeur secrète ne sort
 * jamais d'ici : l'interface apprend seulement si elle est définie.
 *
 * @typedef {{ set: boolean, env: string | null, locked: boolean }} SecretState
 * @typedef {{ field: string, message: string }} FieldError
 */

const REFERENCE = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/;
const HAS_REFERENCE = /\$\{/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
/** Les variables de Preemdesk lui-même ne s'écrivent pas depuis l'interface. */
const RESERVED_ENV = /^PREEMDESK_/;

const TAUGHT_MESSAGE = "cette valeur ne peut pas contenir de référence ${…} : à régler dans le YAML";

/** @param {unknown} value */
const isBlank = (value) => value === undefined || value === null || value === '';

/**
 * Variable de `.env` d'un secret. Sous le nom de son service, celle du catalogue (`PVE_TOKEN`) ; sous un
 * nom libre, une variable à son nom (`pve-garage` → `PVE_GARAGE_TOKEN`) : deux sources ne se la
 * disputent jamais.
 * @param {import('./sources.js').SourceField} field
 * @param {string} name
 * @param {string} kind
 */
export function envNameFor(field, name, kind) {
	if (name === kind && field.env) return field.env;
	return `${name.toUpperCase().replace(/-/g, '_')}_${field.key.toUpperCase()}`;
}

/**
 * L'état des sources, tel que l'interface a le droit de le voir : celles du fichier, sous leur nom,
 * puis chaque service du catalogue qui n'a pas encore de source à son nom.
 * @param {string} text
 * @param {Record<string, string | undefined>} fileEnv
 * @param {Record<string, string | undefined>} processEnv
 */
export function describeSources(text, fileEnv, processEnv) {
	const raw = parseDocument(text).toJS() ?? {};
	/** @param {string} name @param {string} kind @param {Record<string, any> | undefined} stored */
	const describe = (name, kind, stored) => {
		const source = /** @type {import('./sources.js').Source} */ (sourceById(kind));
		/** @type {Record<string, unknown>} */
		const values = {};
		/** @type {Record<string, SecretState>} */
		const secrets = {};
		for (const field of source.fields) {
			const value = stored?.[field.key];
			if (field.kind === 'secret') {
				const env = REFERENCE.exec(String(value ?? ''))?.[1] ?? null;
				const target = env ?? envNameFor(field, name, kind);
				secrets[field.key] = {
					set: env ? !isBlank(processEnv[env] ?? fileEnv[env]) : !isBlank(value),
					env: target,
					locked: !isBlank(processEnv[target])
				};
			} else {
				values[field.key] = field.kind === 'list' ? (value ?? []) : (value ?? '');
			}
		}
		return { id: name, kind, configured: Boolean(stored), values, secrets };
	};
	const declared = providerInstances(raw.providers).filter(({ kind }) => sourceById(kind));
	const named = new Set(declared.map(({ name }) => name));
	return [
		...declared.map(({ name, kind, config }) => describe(name, kind, config)),
		...SOURCES.filter((source) => !named.has(source.id)).map((source) =>
			describe(source.id, source.id, undefined)
		)
	];
}

/** @param {unknown} url */
function originOf(url) {
	try {
		return new URL(String(url)).origin;
	} catch {
		return '';
	}
}

/**
 * Prépare l'écriture d'une source. Deux gardes empêchent une session ouverte de récupérer une clé
 * qu'elle ne peut pas lire : une référence `${…}` n'entre pas par l'interface, et une clé enregistrée
 * ne part pas vers une nouvelle adresse sans être ressaisie.
 * @param {string} text
 * @param {string} id
 * @param {Record<string, unknown>} typed Les secrets laissés vides restent inchangés.
 * @param {Record<string, string | undefined>} fileEnv
 * @param {Record<string, string | undefined>} processEnv
 * @returns {{ text: string, env: Record<string, string>, errors: FieldError[] }}
 */
export function planSourceEdit(text, id, typed, fileEnv, processEnv, kind = id) {
	const source = sourceById(kind);
	if (!source) return { text, env: {}, errors: [{ field: 'id', message: t('source inconnue') }] };
	const doc = parseDocument(text);
	const raw = doc.toJS() ?? {};
	const existing = raw.providers?.[id];
	const stored = /** @type {Record<string, unknown>} */ (existing ?? {});
	if (existing && (existing.kind ?? id) !== kind) {
		return { text, env: {}, errors: [{ field: 'id', message: t('{id} est déjà une autre source', { id }) }] };
	}
	const mergedEnv = { ...fileEnv, ...processEnv };
	/** @type {FieldError[]} */
	const errors = [];
	/** @type {Record<string, string>} */
	const env = {};
	const path = ['providers', id];
	// La section d'abord : une source sans rien à régler s'écrit `facts: {}`, et un champ vide se retire de quelque part.
	if (!isMap(doc.get('providers', true))) doc.set('providers', doc.createNode({}));
	if (!isMap(doc.getIn(path, true))) doc.setIn(path, doc.createNode({}));
	// Une source sous un nom libre dit de quel service elle est.
	if (id !== kind) doc.setIn([...path, 'kind'], kind);
	/** Les variables déjà citées ailleurs dans le fichier : une nouvelle source ne les reprend pas. */
	const taken = new Set(
		[...JSON.stringify({ ...raw, providers: { ...raw.providers, [id]: undefined } }).matchAll(
			/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g
		)].map((match) => match[1])
	);

	const url = source.fields.some((field) => field.key === 'url');
	const before = originOf(interpolate(stored.url, mergedEnv));
	const after = originOf(typed.url);
	const host = source.fields.some((field) => field.key === 'host');
	const beforeHost = String(interpolate(stored.host, mergedEnv) ?? '').trim();
	const afterHost = String(typed.host ?? '').trim();
	const moved = Boolean(
		(url && before && after && before !== after) ||
			(host && beforeHost && afterHost && beforeHost !== afterHost)
	);

	for (const field of source.fields) {
		const value = typed[field.key];
		if (field.kind === 'secret') {
			const current = stored[field.key];
			const name = REFERENCE.exec(String(current ?? ''))?.[1] ?? envNameFor(field, id, kind);
			if (isBlank(value)) {
				// Une clé imposée par l'environnement du serveur (docker-compose) ne se saisit pas : la source
				// la référence, et c'est tout.
				if (!isBlank(processEnv[name]) && !REFERENCE.test(String(current ?? ''))) {
					if (taken.has(name)) {
						errors.push({
							field: field.key,
							message: t('{name} sert déjà à une autre source : choisis un autre nom', { name })
						});
					} else doc.setIn([...path, field.key], `\${${name}}`);
					continue;
				}
				if (isBlank(current) && field.required) {
					errors.push({ field: field.key, message: t('à renseigner') });
				} else if (moved) {
					errors.push({ field: field.key, message: t("l'adresse a changé : ressaisis cette valeur") });
				}
				continue;
			}
			if (typeof value !== 'string' || CONTROL.test(value)) {
				errors.push({ field: field.key, message: t('caractères non autorisés') });
			} else if (RESERVED_ENV.test(name)) {
				errors.push({ field: field.key, message: t("{name} ne s'écrit pas depuis l'interface", { name }) });
			} else if (taken.has(name) && !REFERENCE.test(String(current ?? ''))) {
				errors.push({
					field: field.key,
					message: t('{name} sert déjà à une autre source : choisis un autre nom', { name })
				});
			} else if (!isBlank(processEnv[name])) {
				errors.push({
					field: field.key,
					message: t("{name} est imposée par l'environnement du serveur", { name })
				});
			} else {
				env[name] = value;
				doc.setIn([...path, field.key], `\${${name}}`);
			}
			continue;
		}
		if (field.kind === 'bool') {
			if (value === true) doc.setIn([...path, field.key], true);
			else doc.deleteIn([...path, field.key]);
			continue;
		}
		if (field.kind === 'list') {
			const items = Array.isArray(value)
				? value.map((item) => String(item).trim()).filter(Boolean)
				: [];
			if (items.some((item) => HAS_REFERENCE.test(item) || CONTROL.test(item))) {
				errors.push({ field: field.key, message: t(TAUGHT_MESSAGE) });
			} else if (items.length) {
				doc.setIn([...path, field.key], doc.createNode(items, { flow: true }));
			} else if (field.required) {
				errors.push({ field: field.key, message: t('à renseigner') });
			} else {
				doc.deleteIn([...path, field.key]);
			}
			continue;
		}
		const textValue = typeof value === 'string' ? value.trim() : '';
		if (isBlank(textValue)) {
			if (field.required) errors.push({ field: field.key, message: t('à renseigner') });
			else doc.deleteIn([...path, field.key]);
			continue;
		}
		if (HAS_REFERENCE.test(textValue) && textValue !== stored[field.key]) {
			errors.push({ field: field.key, message: t(TAUGHT_MESSAGE) });
		} else if (CONTROL.test(textValue)) {
			errors.push({ field: field.key, message: t('caractères non autorisés') });
		} else if (textValue !== stored[field.key]) {
			doc.setIn([...path, field.key], textValue);
		}
	}
	return { text: errors.length ? text : keepFormat(text, parseDocument(text), doc), env, errors };
}

/**
 * Valeurs réelles à essayer : celles du formulaire, et pour le reste celles déjà enregistrées.
 * @param {string} text
 * @param {string} id
 * @param {Record<string, unknown>} typed
 * @param {Record<string, string | undefined>} env
 * @param {string} [kind]
 * @param {Record<string, string | undefined>} [imposed] L'environnement du serveur : une clé qu'il impose
 *   sert à une source pas encore enregistrée, comme `planSourceEdit` l'y référencera.
 * @returns {{ values: Record<string, unknown>, errors: FieldError[] }}
 */
export function resolveForTest(text, id, typed, env, kind = id, imposed = {}) {
	const source = sourceById(kind);
	if (!source) return { values: {}, errors: [{ field: 'id', message: t('source inconnue') }] };
	const stored = parseDocument(text).toJS()?.providers?.[id] ?? {};
	const resolved = interpolate(stored, env);
	const moved =
		originOf(resolved.url) && originOf(typed.url) && originOf(resolved.url) !== originOf(typed.url);
	/** @type {Record<string, unknown>} */
	const values = {};
	/** @type {FieldError[]} */
	const errors = [];
	for (const field of source.fields) {
		const value = typed[field.key];
		if (field.kind === 'secret') {
			if (isBlank(value)) {
				if (moved) {
					errors.push({ field: field.key, message: t("l'adresse a changé : ressaisis cette valeur") });
				}
				values[field.key] =
					resolved[field.key] ??
					(stored[field.key] === undefined ? imposed[envNameFor(field, id, kind)] : undefined);
			} else values[field.key] = value;
			if (isBlank(values[field.key]) && field.required) {
				errors.push({ field: field.key, message: t('à renseigner') });
			}
			continue;
		}
		if (field.kind === 'list') {
			const items = Array.isArray(value)
				? value.map((item) => String(item).trim()).filter(Boolean)
				: [];
			values[field.key] = items;
			if (field.required && !items.length) {
				errors.push({ field: field.key, message: t('à renseigner') });
			}
			continue;
		}
		if (typeof value === 'string' && HAS_REFERENCE.test(value)) {
			if (value === stored[field.key]) values[field.key] = resolved[field.key];
			else errors.push({ field: field.key, message: t(TAUGHT_MESSAGE) });
			continue;
		}
		values[field.key] = value;
		if (field.required && isBlank(value)) {
			errors.push({ field: field.key, message: t('à renseigner') });
		}
	}
	return { values, errors };
}

/**
 * @param {string} text
 * @param {string} id
 */
export function removeSource(text, id) {
	const doc = parseDocument(text);
	doc.deleteIn(['providers', id]);
	return keepFormat(text, parseDocument(text), doc);
}

/** @param {string} value */
function quoteEnv(value) {
	if (/^[\w@%+=:,./!-]*$/.test(value)) return value;
	const quote = ["'", '"', '`'].find((candidate) => !value.includes(candidate));
	return quote ? `${quote}${value}${quote}` : null;
}

/**
 * Change des variables de `.env` en gardant le reste du fichier : commentaires, ordre, autres clés.
 * Le résultat est relu : une valeur qui ne s'y retrouverait pas à l'identique est refusée.
 * @param {string} envText
 * @param {Record<string, string>} values
 * @returns {{ text: string, errors: string[] }}
 */
export function setEnvValues(envText, values) {
	const eol = envText.includes('\r\n') ? '\r\n' : '\n';
	const lines = envText.length ? envText.split(/\r?\n/) : [];
	/** @type {string[]} */
	const errors = [];
	for (const [name, value] of Object.entries(values)) {
		const quoted = quoteEnv(value);
		if (quoted === null) {
			errors.push(name);
			continue;
		}
		const at = lines.findIndex((line) => new RegExp(`^\\s*(export\\s+)?${name}\\s*=`).test(line));
		if (at >= 0) lines[at] = `${name}=${quoted}`;
		else {
			if (lines.length && lines.at(-1) === '') lines.pop();
			lines.push(`${name}=${quoted}`, '');
		}
	}
	const text = lines.join(eol);
	const read = parseEnv(text);
	for (const [name, value] of Object.entries(values)) {
		if (read[name] !== value && !errors.includes(name)) errors.push(name);
	}
	return { text, errors };
}

/**
 * Variables définies dans `.env` qui ne sont plus nommées (`${VAR}`) dans le YAML.
 * Les variables propres à Preemdesk (`PREEMDESK_*`) ne sont jamais considérées comme inutilisées.
 * @param {string} envText
 * @param {string} yamlText
 * @returns {string[]}
 */
export function findUnusedEnvKeys(envText, yamlText) {
	if (!envText.trim()) return [];
	const defined = Object.keys(parseEnv(envText));
	const used = new Set([...yamlText.matchAll(/\$\{(\w+)\}/g)].map(([, name]) => name));
	return defined.filter((name) => !name.startsWith('PREEMDESK_') && !used.has(name)).sort();
}

/**
 * Retire des variables de `.env` en gardant le reste du fichier : commentaires, ordre, autres clés.
 * @param {string} envText
 * @param {string[]} keys
 * @returns {{ text: string, removed: string[] }}
 */
export function removeEnvKeys(envText, keys) {
	if (!keys.length || !envText.length) return { text: envText, removed: [] };
	const targets = new Set(keys);
	const eol = envText.includes('\r\n') ? '\r\n' : '\n';
	const lines = envText.split(/\r?\n/);
	/** @type {string[]} */
	const removed = [];
	const kept = lines.filter((line) => {
		const match = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/.exec(line);
		if (match && targets.has(match[1])) {
			if (!removed.includes(match[1])) removed.push(match[1]);
			return false;
		}
		return true;
	});
	return { text: kept.join(eol), removed };
}

/**
 * Les services tels qu'ils sont écrits, références comprises : aucun n'est un secret à masquer.
 * @param {string} text
 * @returns {{ group: string, items: Record<string, any>[] }[]}
 */
export function describeServices(text) {
	const raw = parseDocument(text).toJS() ?? {};
	return (raw.services ?? []).map((/** @type {any} */ group) => ({
		group: String(group.group),
		items: (group.items ?? []).map((/** @type {any} */ item) => ({ ...item }))
	}));
}

/**
 * Ajoute des favoris à la section `bookmarks` : un groupe du même nom s'allonge, les autres s'ajoutent.
 * @param {string} text
 * @param {{ group: string, items: { name: string, href: string, abbr?: string }[] }[]} groups
 */
export function applyBookmarks(text, groups) {
	const doc = parseDocument(text);
	/** @type {{ group: string, items: any[] }[]} */
	const next = /** @type {any} */ (doc.toJS() ?? {}).bookmarks ?? [];
	for (const { group, items } of groups) {
		const same = next.find((entry) => entry.group === group);
		if (same) same.items = [...same.items, ...items];
		else next.push({ group, items });
	}
	const node = /** @type {any} */ (doc.createNode(next));
	for (const entry of node.items) {
		for (const item of entry.get('items', true).items) item.flow = true;
	}
	doc.set('bookmarks', node);
	return keepFormat(text, parseDocument(text), doc);
}

/** Champs que la page gère ; `severity` reste au panneau de gravité. */
const SERVICE_FIELDS = [
	'name',
	'mono',
	'icon',
	'href',
	'meta',
	'ping',
	'frame',
	'metric',
	'container',
	'guest'
];

/**
 * Réécrit la section `services`. Les nœuds existants sont réutilisés, avec leurs commentaires, leur
 * gravité et leur style. Un service renommé garde sa place dans l'ordre manuel et dans la topologie.
 * @param {string} text
 * @param {{ group: string, items: (Record<string, any> & { was?: string })[] }[]} groups
 * @returns {{ text: string, errors: FieldError[] }}
 */
export function applyServices(text, groups) {
	const doc = parseDocument(text);
	const before = describeServices(text).flatMap((group) => group.items);
	const known = new Map(before.map((item) => [String(item.name), item]));
	/** @type {FieldError[]} */
	const errors = [];

	const names = groups.flatMap((group) => group.items.map((item) => String(item.name).trim()));
	const duplicate = names.find((name, i) => names.indexOf(name) !== i);
	if (duplicate) errors.push({ field: 'name', message: t("deux services s'appellent {duplicate}", { duplicate }) });

	for (const item of groups.flatMap((group) => group.items)) {
		const previous = known.get(String(item.was ?? item.name));
		for (const field of SERVICE_FIELDS) {
			const value = item[field];
			if (typeof value !== 'string') continue;
			if (CONTROL.test(value)) {
				errors.push({ field, message: t('caractères non autorisés') });
			} else if (HAS_REFERENCE.test(value) && value !== previous?.[field]) {
				errors.push({ field, message: t(TAUGHT_MESSAGE) });
			}
		}
	}
	if (errors.length) return { text, errors };

	/** @type {Map<string, any>} */
	const nodes = new Map();
	const section = doc.get('services', true);
	/** @type {Map<string, any>} */
	const groupNodes = new Map();
	if (isSeq(section)) {
		for (const groupNode of section.items) {
			if (!isMap(groupNode)) continue;
			groupNodes.set(String(groupNode.get('group')), groupNode);
			const items = groupNode.get('items', true);
			if (!isSeq(items)) continue;
			for (const item of items.items) {
				if (isMap(item)) nodes.set(String(item.get('name')), item);
			}
		}
	}

	const nextGroups = groups
		.filter((group) => group.items.length)
		.map((group) => {
			const groupNode = /** @type {any} */ (
				groupNodes.get(group.group) ?? doc.createNode({ group: group.group, items: [] })
			);
			const items = group.items.map((item) => {
				const node = /** @type {any} */ (
					nodes.get(String(item.was ?? item.name)) ??
						doc.createNode({ name: item.name }, { flow: true })
				);
				for (const field of SERVICE_FIELDS) {
					const value = item[field];
					if (value === undefined || value === null || value === '') node.delete(field);
					else if (node.get(field) !== value) node.set(field, value);
				}
				return node;
			});
			const seq = groupNode.get('items', true);
			if (isSeq(seq)) /** @type {any} */ (seq).items = items;
			else {
				const created = /** @type {any} */ (doc.createNode([]));
				created.items = items;
				groupNode.set('items', created);
			}
			return groupNode;
		});
	if (isSeq(section)) /** @type {any} */ (section).items = nextGroups;
	else {
		const created = /** @type {any} */ (doc.createNode([]));
		created.items = nextGroups;
		doc.set('services', created);
	}

	const renames = new Map(
		groups
			.flatMap((group) => group.items)
			.filter((item) => item.was && item.was !== item.name)
			.map((item) => [String(item.was), String(item.name)])
	);
	const kept = new Set(names);
	const order = doc.get('serviceOrder', true);
	if (isSeq(order)) {
		const next = /** @type {any[]} */ (order.toJSON())
			.map((name) => renames.get(String(name)) ?? String(name))
			.filter((name) => kept.has(name));
		if (next.length) doc.set('serviceOrder', doc.createNode(next, { flow: true }));
		else doc.delete('serviceOrder');
	}
	const topologyNodes = doc.getIn(['topology', 'nodes'], true);
	if (isSeq(topologyNodes)) {
		for (const node of topologyNodes.items) {
			if (!isMap(node)) continue;
			const status = String(node.get('status') ?? '');
			const target = status.startsWith('service:') && renames.get(status.slice('service:'.length));
			if (target) node.set('status', `service:${target}`);
		}
	}
	return { text: keepFormat(text, parseDocument(text), doc), errors: [] };
}
