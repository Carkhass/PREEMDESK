/**
 * Traduit les erreurs du YAML et de la validation en phrases qu'on comprend sans connaître valibot.
 * Aucune ne recopie la valeur fautive : après interpolation, elle pourrait contenir un secret.
 * Ce qui vient du schéma (noms de clés, choix possibles, bornes) peut, lui, s'afficher.
 */
import { t } from '#lib/i18n/t.js';

/** Codes d'erreur de la lib `yaml`, en clair. @type {Record<string, () => string>} */
const YAML_CODES = {
	BAD_INDENT: () => t('indentation incorrecte : aligne la clé sur ses voisines'),
	TAB_AS_INDENT: () => t('tabulation dans l’indentation : indente avec des espaces'),
	MISSING_CHAR: () => t('guillemet, crochet ou accolade non refermé'),
	DUPLICATE_KEY: () => t('clé en double : chaque clé ne peut apparaître qu’une fois au même niveau'),
	BLOCK_AS_IMPLICIT_KEY: () => t('deux-points de trop : mets la valeur entre guillemets'),
	MULTILINE_IMPLICIT_KEY: () =>
		t('clé sur plusieurs lignes : un deux-points manque peut-être à la ligne précédente'),
	UNEXPECTED_TOKEN: () => t('caractère inattendu à cet endroit'),
	BAD_SCALAR_START: () =>
		t('valeur qui commence par un caractère réservé : mets-la entre guillemets'),
	BAD_DQ_ESCAPE: () =>
		t('échappement invalide entre guillemets doubles : utilise des guillemets simples'),
	BLOCK_IN_FLOW: () =>
		t('liste ou objet sur plusieurs lignes à l’intérieur de crochets ou d’accolades'),
	MULTIPLE_DOCS: () => t('plusieurs documents dans le fichier : retire les lignes « --- » en trop'),
	BAD_ALIAS: () => t('alias inconnu : l’ancre « & » correspondante manque'),
	KEY_OVER_1024_CHARS: () => t('clé trop longue')
};

/**
 * @param {{ code: string }} error Erreur de la lib `yaml`.
 */
export function explainYamlError(error) {
	return YAML_CODES[error.code]?.() ?? t('syntaxe YAML invalide ({code})', { code: error.code });
}

/** Retire les enveloppes `optional` et consorts pour atteindre le schéma utile. @param {any} schema */
function unwrap(schema) {
	let current = schema;
	while (current?.wrapped && /optional|nullable|nullish/.test(current.type)) current = current.wrapped;
	return current;
}

/**
 * Le schéma qui s'applique à un chemin de la config, s'il se laisse suivre.
 * @param {any} schema
 * @param {(string | number)[]} path
 */
export function schemaAt(schema, path) {
	let current = unwrap(schema);
	for (const key of path) {
		if (!current) return undefined;
		// Un objet à clés libres (`providers`) : les clés connues, sinon le schéma du reste.
		if (current.entries) current = current.entries[key] ?? current.rest;
		else if (current.type === 'array') current = current.item;
		else if (current.type === 'record') current = current.value;
		else return undefined;
		current = unwrap(current);
	}
	return current;
}

/**
 * Distance d'édition, pour retrouver la clé ou le choix qu'une faute de frappe a déformé.
 * @param {string} a
 * @param {string} b
 */
export function editDistance(a, b) {
	let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i += 1) {
		const row = [i];
		for (let j = 1; j <= b.length; j += 1) {
			const cost = a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1;
			row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + cost);
		}
		previous = row;
	}
	return previous[b.length];
}

/**
 * Le candidat le plus proche, s'il l'est assez pour être une faute de frappe.
 * @param {string} typed
 * @param {string[]} candidates
 */
export function closest(typed, candidates) {
	let best = '';
	let bestDistance = Infinity;
	for (const candidate of candidates) {
		const distance = editDistance(typed, candidate);
		if (distance < bestDistance) [best, bestDistance] = [candidate, distance];
	}
	return bestDistance <= Math.max(1, Math.floor(typed.length / 3)) ? best : '';
}

/** Nature d'une valeur, sans la valeur. @param {unknown} input */
function kindOf(input) {
	if (input === undefined || input === null) return t('rien');
	if (Array.isArray(input)) return t('une liste');
	if (typeof input === 'string') return t('du texte');
	if (typeof input === 'number') return t('un nombre');
	if (typeof input === 'boolean') return t('true ou false');
	return t('un objet');
}

/** @type {Record<string, () => string>} */
const TYPES = {
	string: () => t('du texte'),
	number: () => t('un nombre'),
	boolean: () => t('true ou false'),
	array: () => t('une liste'),
	object: () => t('un objet'),
	strict_object: () => t('un objet'),
	loose_object: () => t('un objet'),
	record: () => t('un objet')
};

/**
 * Le candidat proche d'une faute de frappe, en fin de phrase.
 * @param {string} typed
 * @param {string[]} candidates
 */
function suggestion(typed, candidates) {
	const near = closest(typed, candidates);
	return near ? t('. Voulais-tu dire « {near} » ?', { near }) : '';
}

/**
 * Une erreur de validation en clair.
 * @param {any} issue Erreur de valibot.
 * @param {any} root Schéma de toute la config.
 * @param {(string | number)[]} path
 */
export function explainIssue(issue, root, path) {
	const { type, requirement, input } = issue;
	const key = String(path.at(-1) ?? '');
	// Un message écrit à la main dans le schéma est déjà en clair.
	const custom = typeof issue.message === 'string' && !/^Invalid /.test(issue.message);

	if (type === 'strict_object' && issue.expected === 'never') {
		const parent = schemaAt(root, path.slice(0, -1));
		return `${t('clé inconnue')}${suggestion(key, Object.keys(parent?.entries ?? {}))}`;
	}
	if (/object$/.test(type) && input === undefined) return t('clé obligatoire manquante');
	if (type === 'picklist') {
		const options = schemaAt(root, path)?.options ?? [];
		const near = typeof input === 'string' ? suggestion(input, options) : '';
		return `${t('choix inconnu : attendu {options}', { options: options.join(', ') })}${near}`;
	}
	if (type === 'literal') return t('attendu {expected}', { expected: issue.expected });
	// Une source sous un nom libre : son `kind` manque ou ne désigne aucun service connu.
	if (type === 'variant') {
		const kinds = (schemaAt(root, path.slice(0, -1))?.options ?? [])
			.map((/** @type {any} */ option) => option.entries?.kind?.literal)
			.filter(Boolean);
		return t('service inconnu : précise kind, parmi {kinds}', { kinds: kinds.join(', ') });
	}
	if (custom) return issue.message;
	if (type in TYPES)
		return t('attendu {expected}, trouvé {found}', {
			expected: TYPES[type](),
			found: kindOf(input)
		});

	/** @param {number} n */
	const counted = (n) =>
		typeof input === 'string'
			? t({ one: '{n} caractère', other: '{n} caractères' }, { n })
			: Array.isArray(input)
				? t({ one: '{n} élément', other: '{n} éléments' }, { n })
				: String(n);
	// Deux bornes dans le schéma : on les donne ensemble.
	const bounds = (schemaAt(root, path)?.pipe ?? []).filter(
		(/** @type {any} */ step) => step.type === 'min_value' || step.type === 'max_value'
	);
	if ((type === 'min_value' || type === 'max_value') && bounds.length === 2) {
		/** @type {number[]} */
		const limits = bounds.map((/** @type {any} */ step) => step.requirement);
		const [low, high] = limits.sort((a, b) => a - b);
		return t('hors limites : attendu entre {low} et {high}', { low, high });
	}
	switch (type) {
		case 'min_value':
			return t('trop petit : au moins {n}', { n: requirement });
		case 'max_value':
			return t('trop grand : au plus {n}', { n: requirement });
		case 'integer':
			return t('attendu un nombre entier');
		case 'url':
			return t('attendu une adresse complète, comme https://hote:port');
		case 'non_empty':
			return t('ne peut pas être vide');
		case 'min_length':
			return t('trop court : au moins {count}', { count: counted(requirement) });
		case 'max_length':
			return t('trop long : au plus {count}', { count: counted(requirement) });
		case 'regex':
			return t('format invalide');
		default:
			return t('valeur invalide');
	}
}
