/**
 * Traduit les erreurs du YAML et de la validation en phrases qu'on comprend sans connaître valibot.
 * Aucune ne recopie la valeur fautive : après interpolation, elle pourrait contenir un secret.
 * Ce qui vient du schéma (noms de clés, choix possibles, bornes) peut, lui, s'afficher.
 */

/** Codes d'erreur de la lib `yaml`, en clair. @type {Record<string, string>} */
const YAML_CODES = {
	BAD_INDENT: 'indentation incorrecte : aligner la clé sur ses voisines',
	TAB_AS_INDENT: "tabulation dans l'indentation : indenter avec des espaces",
	MISSING_CHAR: 'guillemet, crochet ou accolade non refermé',
	DUPLICATE_KEY: "clé en double : chaque clé ne peut apparaître qu'une fois au même niveau",
	BLOCK_AS_IMPLICIT_KEY: 'deux-points de trop : mettre la valeur entre guillemets',
	MULTILINE_IMPLICIT_KEY: 'clé sur plusieurs lignes : un deux-points manque peut-être à la ligne précédente',
	UNEXPECTED_TOKEN: 'caractère inattendu à cet endroit',
	BAD_SCALAR_START: 'valeur qui commence par un caractère réservé : la mettre entre guillemets',
	BAD_DQ_ESCAPE: 'échappement invalide entre guillemets doubles : utiliser des guillemets simples',
	BLOCK_IN_FLOW: "liste ou objet sur plusieurs lignes à l'intérieur de crochets ou d'accolades",
	MULTIPLE_DOCS: 'plusieurs documents dans le fichier : retirer les lignes « --- » en trop',
	BAD_ALIAS: "alias inconnu : l'ancre « & » correspondante manque",
	KEY_OVER_1024_CHARS: 'clé trop longue'
};

/**
 * @param {{ code: string }} error Erreur de la lib `yaml`.
 */
export function explainYamlError(error) {
	return YAML_CODES[error.code] ?? `syntaxe YAML invalide (${error.code})`;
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
	if (input === undefined || input === null) return 'rien';
	if (Array.isArray(input)) return 'une liste';
	if (typeof input === 'string') return 'du texte';
	if (typeof input === 'number') return 'un nombre';
	if (typeof input === 'boolean') return 'true ou false';
	return 'un objet';
}

/** @type {Record<string, string>} */
const TYPES = {
	string: 'du texte',
	number: 'un nombre',
	boolean: 'true ou false',
	array: 'une liste',
	object: 'un objet',
	strict_object: 'un objet',
	loose_object: 'un objet',
	record: 'un objet'
};

/**
 * Le candidat proche d'une faute de frappe, en fin de phrase.
 * @param {string} typed
 * @param {string[]} candidates
 */
function suggestion(typed, candidates) {
	const near = closest(typed, candidates);
	return near ? `. Vouliez-vous dire « ${near} » ?` : '';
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
		return `clé inconnue${suggestion(key, Object.keys(parent?.entries ?? {}))}`;
	}
	if (/object$/.test(type) && input === undefined) return 'clé obligatoire manquante';
	if (type === 'picklist') {
		const options = schemaAt(root, path)?.options ?? [];
		const near = typeof input === 'string' ? suggestion(input, options) : '';
		return `choix inconnu : attendu ${options.join(', ')}${near}`;
	}
	if (type === 'literal') return `attendu ${issue.expected}`;
	// Une source sous un nom libre : son `kind` manque ou ne désigne aucun service connu.
	if (type === 'variant') {
		const kinds = (schemaAt(root, path.slice(0, -1))?.options ?? [])
			.map((/** @type {any} */ option) => option.entries?.kind?.literal)
			.filter(Boolean);
		return `service inconnu : préciser kind, parmi ${kinds.join(', ')}`;
	}
	if (custom) return issue.message;
	if (type in TYPES) return `attendu ${TYPES[type]}, trouvé ${kindOf(input)}`;

	const unit =
		typeof input === 'string' ? 'caractère' : Array.isArray(input) ? 'élément' : '';
	/** @param {number} n */
	const counted = (n) => `${n} ${unit}${n > 1 ? 's' : ''}`;
	// Deux bornes dans le schéma : on les donne ensemble.
	const bounds = (schemaAt(root, path)?.pipe ?? []).filter(
		(/** @type {any} */ step) => step.type === 'min_value' || step.type === 'max_value'
	);
	if ((type === 'min_value' || type === 'max_value') && bounds.length === 2) {
		/** @type {number[]} */
		const limits = bounds.map((/** @type {any} */ step) => step.requirement);
		const [low, high] = limits.sort((a, b) => a - b);
		return `hors limites : attendu entre ${low} et ${high}`;
	}
	switch (type) {
		case 'min_value':
			return `trop petit : au moins ${requirement}`;
		case 'max_value':
			return `trop grand : au plus ${requirement}`;
		case 'integer':
			return 'attendu un nombre entier';
		case 'url':
			return 'attendu une adresse complète, comme https://hote:port';
		case 'non_empty':
			return 'ne peut pas être vide';
		case 'min_length':
			return `trop court : au moins ${counted(requirement)}`;
		case 'max_length':
			return `trop long : au plus ${counted(requirement)}`;
		case 'regex':
			return 'format invalide';
		default:
			return 'valeur invalide';
	}
}
