import { t } from '#lib/i18n/t.js';

/** Sources du journal qu'on peut afficher ou masquer. */
export const SOURCES = [
	{
		id: 'ping',
		get label() {
			return t('Services');
		}
	},
	{
		id: 'frigate',
		get label() {
			return t('Détections Frigate');
		}
	},
	{
		id: 'plex',
		get label() {
			return t('Flux Plex');
		}
	},
	{ id: 'qbittorrent', label: 'qBittorrent' },
	{
		id: 'portainer',
		get label() {
			return t('Conteneurs');
		}
	},
	{
		id: 'docker',
		get label() {
			return t('Conteneurs (Docker)');
		}
	},
	{
		id: 'réseau',
		get label() {
			return t('Réseau');
		}
	},
	{
		id: 'dns',
		get label() {
			return t('Filtrage DNS');
		}
	},
	{
		id: 'admin',
		get label() {
			return t('Mode admin');
		}
	},
	{
		id: 'terminal',
		get label() {
			return t('Sessions du terminal');
		}
	},
	{
		id: 'système',
		get label() {
			return t('Nœud et système');
		}
	}
];

const KNOWN = new Set(SOURCES.map((source) => source.id));

/**
 * Source d'une ligne, d'après son préfixe `[source]`. Le préfixe du nœud porte son nom.
 * @param {string} text
 */
export function lineSource(text) {
	const prefix = /^\[([^\]]+)\]/.exec(text)?.[1];
	return prefix && KNOWN.has(prefix) ? prefix : 'système';
}

/**
 * @template {{ text: string }} T
 * @param {T[]} lines
 * @param {string} hidden Sources masquées, séparées par des virgules.
 */
export function visibleLines(lines, hidden) {
	// « adguard » : le nom d'avant de la source « dns », gardé pour les configs qui le masquaient.
	const masked = new Set(
		hidden
			.split(',')
			.filter(Boolean)
			.map((id) => (id === 'adguard' ? 'dns' : id))
	);
	return lines.filter((line) => !masked.has(lineSource(line.text)));
}
