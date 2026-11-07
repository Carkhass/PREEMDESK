/**
 * Passage entre les valeurs enregistrées d'une source et celles d'un formulaire : une liste s'y écrit
 * séparée par des virgules, un secret part toujours vide.
 * @typedef {import('#lib/config/sources.js').Source} Source
 */

/**
 * @param {Source} source
 * @param {{ values: Record<string, any> } | undefined} stored
 * @returns {Record<string, any>}
 */
export function formValues(source, stored) {
	return Object.fromEntries(
		source.fields.map((field) => {
			if (field.kind === 'secret') return [field.key, ''];
			const value = stored?.values[field.key];
			if (field.kind === 'list') return [field.key, (value ?? []).join(', ')];
			if (field.kind === 'bool') return [field.key, value === true];
			return [field.key, value ?? ''];
		})
	);
}

/**
 * @param {Source} source
 * @param {Record<string, any>} form
 * @returns {Record<string, unknown>}
 */
export function sourceValues(source, form) {
	return Object.fromEntries(
		source.fields.map((field) => [
			field.key,
			field.kind === 'list'
				? String(form[field.key] ?? '')
						.split(',')
						.map((item) => item.trim())
						.filter(Boolean)
				: form[field.key]
		])
	);
}
