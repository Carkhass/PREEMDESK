import { t } from '#lib/i18n/t.js';
import { parseDocument } from 'yaml';
import { interpolate } from './interpolate.js';
import { keepFormat } from './keep-format.js';
import { NOTIFY_FORMS, notifyFields } from '#lib/notify/fields.js';
import { destinationLabel } from '#lib/notify/notify.js';

/**
 * Lit et réécrit les destinations des notifications (`notify:`), sans toucher au disque. Comme pour les
 * sources : un secret ne sort jamais d'ici, une référence `${…}` n'entre pas par l'interface, et un
 * jeton enregistré ne part pas vers une nouvelle adresse sans être ressaisi.
 * @typedef {import('./sources-file.js').SecretState} SecretState
 * @typedef {import('./sources-file.js').FieldError} FieldError
 */

const REFERENCE = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/;
const HAS_REFERENCE = /\$\{/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const RESERVED_ENV = /^PREEMDESK_/;
/** @param {unknown} value */
const isBlank = (value) => value === undefined || value === null || value === '';

/** @param {unknown} url */
function originOf(url) {
	try {
		return new URL(String(url)).origin;
	} catch {
		return '';
	}
}

/** @param {string} text */
const listOf = (text) => {
	const raw = parseDocument(text).toJS() ?? {};
	return Array.isArray(raw.notify) ? raw.notify : [];
};

/**
 * Les destinations telles que l'interface a le droit de les voir : leurs valeurs ordinaires, et pour
 * chaque secret s'il est défini et sous quelle variable.
 * @param {string} text
 * @param {Record<string, string | undefined>} fileEnv
 * @param {Record<string, string | undefined>} processEnv
 */
export function describeNotify(text, fileEnv, processEnv) {
	return listOf(text).map((/** @type {Record<string, any>} */ stored, /** @type {number} */ index) => {
		const kind = String(stored?.kind ?? '');
		/** @type {Record<string, unknown>} */
		const values = {};
		/** @type {Record<string, SecretState>} */
		const secrets = {};
		for (const field of notifyFields(kind)) {
			const value = stored[field.key];
			if (field.kind === 'secret') {
				const env = REFERENCE.exec(String(value ?? ''))?.[1] ?? null;
				secrets[field.key] = {
					set: env ? !isBlank(processEnv[env] ?? fileEnv[env]) : !isBlank(value),
					env,
					locked: Boolean(env && !isBlank(processEnv[env]))
				};
			} else if (field.key === 'critical') values.critical = stored.min === 'critical';
			else if (field.kind === 'bool') values[field.key] = stored[field.key] === true;
			else values[field.key] = value === undefined ? '' : String(value);
		}
		return {
			index,
			kind,
			known: kind in NOTIFY_FORMS,
			label: destinationLabel(/** @type {any} */ (stored), index),
			min: stored.min === 'critical' ? 'critical' : 'warning',
			values,
			secrets
		};
	});
}

/**
 * Prépare l'écriture d'une destination : `index` la remplace, `null` en ajoute une à la fin.
 * @param {string} text
 * @param {number | null} index
 * @param {string} kind
 * @param {Record<string, unknown>} typed Les secrets laissés vides restent inchangés.
 * @param {Record<string, string | undefined>} fileEnv
 * @param {Record<string, string | undefined>} processEnv
 * @returns {{ text: string, env: Record<string, string>, errors: FieldError[] }}
 */
export function planNotifyEdit(text, index, kind, typed, fileEnv, processEnv) {
	const fail = (/** @type {string} */ field, /** @type {string} */ message) => ({
		text,
		env: {},
		errors: [{ field, message }]
	});
	if (!(kind in NOTIFY_FORMS)) return fail('kind', t('service de notification inconnu'));
	const list = listOf(text);
	if (index !== null && !list[index]) return fail('index', t('destination introuvable'));
	const stored = /** @type {Record<string, unknown>} */ (index === null ? {} : list[index]);
	if (index !== null && stored.kind !== kind) return fail('kind', t('le service ne change pas'));

	const doc = parseDocument(text);
	const at = index ?? list.length;
	if (index === null) {
		const entry = doc.createNode({ kind });
		if (doc.hasIn(['notify'])) doc.addIn(['notify'], entry);
		else doc.setIn(['notify'], doc.createNode([entry]));
	}
	const path = ['notify', at];
	const mergedEnv = { ...fileEnv, ...processEnv };
	/** Les variables citées ailleurs dans le fichier : une nouvelle destination ne les reprend pas. */
	const taken = new Set(
		[
			...JSON.stringify(list.filter((/** @type {unknown} */ _, /** @type {number} */ i) => i !== index)).matchAll(
				/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g
			),
			...JSON.stringify({ ...(doc.toJS() ?? {}), notify: undefined }).matchAll(
				/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g
			)
		].map((match) => match[1])
	);
	/** Un nom libre de `.env` pour un secret neuf : NOTIFY_DISCORD_URL, puis NOTIFY_DISCORD_2_URL… */
	const freshName = (/** @type {string} */ key) => {
		for (let n = 1; ; n++) {
			const name = `NOTIFY_${kind.toUpperCase()}${n > 1 ? `_${n}` : ''}_${key.toUpperCase()}`;
			if (!taken.has(name) && isBlank(mergedEnv[name])) return name;
		}
	};
	// Un jeton déjà enregistré ne part pas vers une autre adresse sans être retapé (ntfy, Gotify).
	const plainUrl = NOTIFY_FORMS[kind].fields.some((f) => f.key === 'url' && f.kind !== 'secret');
	const moved =
		plainUrl &&
		Boolean(originOf(interpolate(stored.url, mergedEnv))) &&
		originOf(interpolate(stored.url, mergedEnv)) !== originOf(typed.url);

	/** @type {FieldError[]} */
	const errors = [];
	/** @type {Record<string, string>} */
	const env = {};
	for (const field of notifyFields(kind)) {
		const value = typed[field.key];
		if (field.kind === 'secret') {
			const current = stored[field.key];
			if (isBlank(value)) {
				if (isBlank(current)) {
					if (field.required) errors.push({ field: field.key, message: t('à renseigner') });
				} else if (moved) {
					errors.push({ field: field.key, message: t("l'adresse a changé : ressaisis cette valeur") });
				}
				continue;
			}
			const name = REFERENCE.exec(String(current ?? ''))?.[1] ?? freshName(field.key);
			if (typeof value !== 'string' || CONTROL.test(value)) {
				errors.push({ field: field.key, message: t('caractères non autorisés') });
			} else if (HAS_REFERENCE.test(value)) {
				errors.push({ field: field.key, message: t('une référence ${…} se règle dans le YAML') });
			} else if (RESERVED_ENV.test(name)) {
				errors.push({ field: field.key, message: t("{name} ne s'écrit pas depuis l'interface", { name }) });
			} else if (!isBlank(processEnv[name])) {
				errors.push({ field: field.key, message: t("{name} est imposée par l'environnement du serveur", { name }) });
			} else {
				env[name] = value.trim();
				doc.setIn([...path, field.key], `\${${name}}`);
			}
			continue;
		}
		if (field.key === 'critical') {
			if (value === true) doc.setIn([...path, 'min'], 'critical');
			else doc.deleteIn([...path, 'min']);
			continue;
		}
		if (field.kind === 'bool') {
			if (value === true) doc.setIn([...path, field.key], true);
			else doc.deleteIn([...path, field.key]);
			continue;
		}
		const textValue = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
		if (isBlank(textValue)) {
			if (field.required) errors.push({ field: field.key, message: t('à renseigner') });
			else doc.deleteIn([...path, field.key]);
			continue;
		}
		if (HAS_REFERENCE.test(textValue) && textValue !== stored[field.key]) {
			errors.push({ field: field.key, message: t('une référence ${…} se règle dans le YAML') });
		} else if (CONTROL.test(textValue)) {
			errors.push({ field: field.key, message: t('caractères non autorisés') });
		} else if (field.key === 'remind') {
			const hours = Number(textValue);
			if (!Number.isInteger(hours) || hours < 1 || hours > 168) {
				errors.push({ field: 'remind', message: t('un nombre d’heures, de 1 à 168') });
			} else doc.setIn([...path, 'remind'], hours);
		} else if (textValue !== String(stored[field.key] ?? '')) {
			doc.setIn([...path, field.key], textValue);
		}
	}
	return { text: errors.length ? text : keepFormat(text, parseDocument(text), doc), env, errors };
}

/**
 * Retire une destination. Ses variables restent dans `.env`.
 * @param {string} text
 * @param {number} index
 */
export function removeNotify(text, index) {
	const doc = parseDocument(text);
	if (!doc.hasIn(['notify', index])) return text;
	doc.deleteIn(['notify', index]);
	if (!listOf(String(doc)).length) doc.deleteIn(['notify']);
	return keepFormat(text, parseDocument(text), doc);
}
