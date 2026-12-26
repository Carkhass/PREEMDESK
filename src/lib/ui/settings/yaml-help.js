import { t } from '#lib/i18n/t.js';
import { EditorState } from '@codemirror/state';
import { hoverTooltip } from '@codemirror/view';
import { describeKey, keysAt } from '#lib/config/key-docs.js';
import { locate, pathAt } from '#lib/config/yaml-path.js';

/**
 * Aide de l'éditeur YAML : la description d'une clé au survol, et les clés ou valeurs possibles à
 * la frappe (Ctrl+Espace pour les demander). Chargé avec l'éditeur, jamais sur le tableau de bord.
 */

/**
 * @param {HTMLElement} parent
 * @param {string} tag
 * @param {string} text
 * @param {string} [className]
 */
function add(parent, tag, text, className) {
	const node = document.createElement(tag);
	node.textContent = text;
	if (className) node.className = className;
	parent.append(node);
	return node;
}

/**
 * Les faits d'une clé : nature, bornes, défaut, valeurs permises.
 * @param {NonNullable<ReturnType<typeof describeKey>>} info
 */
function facts(info) {
	const list = [];
	if (info.kind) list.push(info.kind);
	if (info.range)
		list.push(t('de {range} à {range2}', { range: info.range[0], range2: info.range[1] }));
	if (info.fallback !== null) list.push(t('défaut : {fallback}', { fallback: info.fallback }));
	return list.join(' · ');
}

/** @param {string[]} path */
function describe(path) {
	const info = describeKey(path);
	if (!info) return null;
	// Un élément de liste sans texte propre : celui de la liste.
	if (!info.text && path.at(-1) === '*') info.text = describeKey(path.slice(0, -1))?.text;
	return info;
}

const hover = hoverTooltip((view, pos) => {
	const spot = pathAt(view.state.doc.toString(), pos);
	const info = spot && describe(spot.path);
	if (!spot || !info) return null;
	return {
		pos: spot.from,
		end: spot.to,
		above: true,
		create() {
			const dom = document.createElement('div');
			dom.className = 'cm-keydoc';
			add(dom, 'p', info.path, 'cm-keydoc-path');
			if (info.text) add(dom, 'p', info.text, 'cm-keydoc-text');
			const line = facts(info);
			if (line) add(dom, 'p', line, 'cm-keydoc-facts');
			if (info.choices.length > 2) add(dom, 'p', info.choices.join(' | '), 'cm-keydoc-choices');
			return { dom };
		}
	};
});

/** @param {import('@codemirror/autocomplete').CompletionContext} context */
function complete(context) {
	const spot = locate(context.state.doc.toString(), context.pos);
	if (spot.slot === 'none') return null;
	if (!spot.partial && !context.explicit) return null;

	if (spot.slot === 'key') {
		const keys = keysAt(spot.container);
		if (keys.length) {
			return {
				from: spot.from,
				validFor: /^[\w$-]*$/,
				options: keys.map(({ key, text }) => ({
					label: key,
					type: 'property',
					info: text,
					apply: `${key}: `
				}))
			};
		}
		// Une liste de valeurs écrite en blocs : `- node`.
		const choices = describeKey(spot.container)?.choices ?? [];
		return choices.length
			? {
					from: spot.from,
					validFor: /^[\w-]*$/,
					options: choices.map((label) => ({ label, type: 'enum' }))
				}
			: null;
	}

	const choices = spot.key ? (describeKey([...spot.container, spot.key])?.choices ?? []) : [];
	if (!choices.length) return null;
	return {
		from: spot.from,
		validFor: /^[\w-]*$/,
		options: choices.map((label) => ({ label, type: 'enum' }))
	};
}

export const yamlHelp = [hover, EditorState.languageData.of(() => [{ autocomplete: complete }])];
