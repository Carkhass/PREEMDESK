/**
 * Les modèles de la carte générée : pour un service répandu, le chemin de son API, son en-tête d'authentification et
 * les champs à montrer, tout prêts. À l'ajout d'une source API, un modèle remplit l'adresse et l'en-tête ; dans la
 * roue crantée de la carte (CHAMPS), il coche les champs. Rien d'autre à écrire : la carte reste une carte `api`.
 * Essayés sur de vraies machines : Forgejo 11, Bazarr, Healthchecks, Syncthing 2.
 * @typedef {{ path: string, label?: string, format?: string }} TemplateField
 * @typedef {{
 *   id: string,
 *   name: string,
 *   path: string,
 *   header?: string,
 *   key?: string,
 *   help: string,
 *   card: { title: string, view: 'numbers' | 'list', list?: string, fields: TemplateField[],
 *     alert?: { path: string, op: string, value: string | number, message?: string } }
 * }} ApiTemplate
 */

import { t } from '#lib/i18n/t.js';

/** @type {ApiTemplate[]} */
export const API_TEMPLATES = [
	{
		id: 'gitea',
		get name() {
			return t('Gitea ou Forgejo');
		},
		path: '/api/v1/repos/search?limit=50&sort=updated',
		header: 'Authorization',
		get key() {
			return t('token <jeton>');
		},
		get help() {
			return t(
				'Les dépôts, les derniers modifiés en tête. Un jeton (Réglages › Applications) avec la lecture des dépôts seule.'
			);
		},
		card: {
			title: 'Forge',
			view: 'list',
			list: 'data',
			fields: [
				{
					path: 'full_name',
					get label() {
						return t('Dépôt');
					}
				},
				{
					path: 'open_issues_count',
					get label() {
						return t('Tickets');
					},
					format: 'number'
				},
				{ path: 'stars_count', label: '★', format: 'number' },
				{
					path: 'updated_at',
					get label() {
						return t('Modifié');
					},
					format: 'date'
				}
			]
		}
	},
	{
		id: 'bazarr',
		name: 'Bazarr',
		path: '/api/badges',
		header: 'X-API-KEY',
		get key() {
			return t('<clé>');
		},
		get help() {
			return t(
				'Ce qui manque encore de sous-titres, et les fournisseurs en panne. La clé : Settings › General › Security.'
			);
		},
		card: {
			get title() {
				return t('Sous-titres');
			},
			view: 'numbers',
			fields: [
				{
					path: 'episodes',
					get label() {
						return t('Épisodes sans');
					},
					format: 'number'
				},
				{
					path: 'movies',
					get label() {
						return t('Films sans');
					},
					format: 'number'
				},
				{
					path: 'providers',
					get label() {
						return t('Fournisseurs en panne');
					},
					format: 'number'
				}
			],
			alert: {
				path: 'providers',
				op: '>',
				value: 0,
				get message() {
					return t('Bazarr : un fournisseur de sous-titres en panne');
				}
			}
		}
	},
	{
		id: 'healthchecks',
		name: 'Healthchecks',
		path: '/api/v3/checks/',
		header: 'X-Api-Key',
		get key() {
			return t('<clé en lecture seule>');
		},
		get help() {
			return t(
				'Chaque tâche surveillée et son état (up, down, grace, paused). Une clé d’API en lecture seule, dans les réglages du projet.'
			);
		},
		card: {
			get title() {
				return t('Tâches');
			},
			view: 'list',
			list: 'checks',
			fields: [
				{
					path: 'name',
					get label() {
						return t('Tâche');
					}
				},
				{
					path: 'status',
					get label() {
						return t('État');
					}
				},
				{
					path: 'last_ping',
					get label() {
						return t('Dernier signal');
					},
					format: 'date'
				}
			]
		}
	},
	{
		id: 'syncthing',
		name: 'Syncthing',
		path: '/rest/db/completion',
		header: 'X-API-Key',
		get key() {
			return t('<clé>');
		},
		get help() {
			return t(
				'Ce qu’il reste à recevoir à cette machine, tous dossiers confondus. Pour suivre un autre appareil, ajouter ?device=<son ID> à l’adresse (Actions › Afficher l’ID). La clé : Actions › Configuration › Interface graphique.'
			);
		},
		card: {
			title: 'Syncthing',
			view: 'numbers',
			fields: [
				{
					path: 'completion',
					get label() {
						return t('Synchronisé');
					},
					format: 'percent'
				},
				{
					path: 'needBytes',
					get label() {
						return t('Reste');
					},
					format: 'bytes'
				},
				{
					path: 'needItems',
					get label() {
						return t('Fichiers');
					},
					format: 'number'
				}
			]
		}
	}
];

/** @param {string} id */
export const templateById = (id) => API_TEMPLATES.find((template) => template.id === id);

/**
 * L'adresse d'un modèle à partir de celle du service, saisie avec ou sans chemin : `https://git.example.org`
 * devient `https://git.example.org/api/v1/repos/search?…`. Sans adresse lisible, `null`.
 * @param {string} address
 * @param {ApiTemplate} template
 */
export function templateUrl(address, template) {
	try {
		const url = new URL(address);
		// Le service peut vivre sous un chemin (`/gitea`) : on le garde, sans le chemin d'un autre modèle.
		const base = url.pathname.replace(/\/+$/, '');
		const own = API_TEMPLATES.map((one) => one.path.split('?')[0].replace(/\/+$/, '')).find(
			(path) => path && base.endsWith(path)
		);
		return `${url.origin}${own ? base.slice(0, -own.length) : base}${template.path}`;
	} catch {
		return null;
	}
}
