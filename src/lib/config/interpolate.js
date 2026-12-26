import { t } from '#lib/i18n/t.js';

const VARIABLE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/**
 * Remplace les `${NOM}` des chaînes par leur valeur d'environnement, comme Caddy.
 * L'interpolation a lieu après le YAML : un secret ne peut pas en casser la syntaxe.
 * @param {unknown} value
 * @param {Record<string, string | undefined>} env
 * @param {{ path: (string | number)[], message: string }[]} [errors] Variables absentes.
 * @param {(string | number)[]} [path]
 * @returns {any}
 */
export function interpolate(value, env, errors = [], path = []) {
	if (typeof value === 'string') {
		return value.replace(VARIABLE, (_, name) => {
			const found = env[name];
			if (found === undefined || found === '') {
				errors.push({ path, message: t("variable d'environnement {name} absente ou vide", { name }) });
				return '';
			}
			return found;
		});
	}
	if (Array.isArray(value)) {
		return value.map((item, i) => interpolate(item, env, errors, [...path, i]));
	}
	if (value && typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value).map(([key, item]) => [
				key,
				interpolate(item, env, errors, [...path, key])
			])
		);
	}
	return value;
}
