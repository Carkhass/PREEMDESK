/**
 * Les champs d'une destination de notification, dans la forme des champs d'une source : le formulaire
 * des réglages (`SourceFields`) les affiche tels quels. Un secret va dans `.env`, le reste dans le YAML.
 * `critical` (case à cocher) s'écrit `min: critical`.
 * @typedef {import('#lib/sources/common.js').SourceField} SourceField
 */

/** @type {SourceField[]} */
const COMMON = [
	{
		key: 'name',
		label: 'Nom',
		kind: 'text',
		help: 'Le nom dans cette liste et dans les messages d’essai ; vide, celui du service.'
	},
	{ key: 'critical', label: 'Seulement les alertes critiques', kind: 'bool' },
	{
		key: 'remind',
		label: 'Rappel, en heures',
		kind: 'text',
		placeholder: '6',
		help: 'Renvoie une alerte qui dure, toutes les N heures (1 à 168) ; vide : jamais.'
	},
	{
		key: 'quiet',
		label: 'Heures calmes',
		kind: 'text',
		placeholder: '23-7',
		help: 'Pendant ces heures (celles du conteneur), seul le critique part ; le reste part à leur fin.'
	}
];

/** @type {Record<string, { name: string, fields: SourceField[] }>} */
export const NOTIFY_FORMS = {
	discord: {
		name: 'Discord',
		fields: [
			{
				key: 'url',
				label: 'Webhook du salon',
				kind: 'secret',
				required: true,
				help: 'Paramètres du salon › Intégrations › Webhooks › Copier l’URL du webhook.'
			},
			{
				key: 'bot',
				label: 'Jeton du bot (assistant)',
				kind: 'secret',
				help: 'Pour parler à l’assistant dans ce salon. Portail des développeurs de Discord › une application › Bot : Reset Token, et cocher Message Content Intent ; puis OAuth2 › bot (voir les salons, envoyer des messages) l’invite sur ton serveur.'
			},
			{
				key: 'assistant',
				label: 'Parler aussi à l’assistant',
				kind: 'bool',
				help: 'Avec le jeton du bot : écris dans ce salon, l’assistant IA répond au propriétaire du serveur seulement, en lecture seule, à son niveau. /new recommence.'
			}
		]
	},
	telegram: {
		name: 'Telegram',
		fields: [
			{
				key: 'token',
				label: 'Jeton du bot',
				kind: 'secret',
				required: true,
				help: 'Donné par BotFather à la création du bot : 123456:ABC…'
			},
			{
				key: 'chat',
				label: 'Identifiant du chat',
				kind: 'text',
				required: true,
				placeholder: '123456789',
				help: 'Le tien, ou celui d’un groupe où le bot est invité.'
			},
			{
				key: 'assistant',
				label: 'Parler aussi à l’assistant',
				kind: 'bool',
				help: 'Écris au bot en privé, depuis ce chat seulement : l’assistant IA répond, en lecture seule, à son niveau. /new recommence.'
			}
		]
	},
	ntfy: {
		name: 'ntfy',
		fields: [
			{
				key: 'url',
				label: 'Adresse du sujet',
				kind: 'url',
				required: true,
				placeholder: 'https://ntfy.sh/mon-sujet'
			},
			{ key: 'token', label: 'Jeton', kind: 'secret', help: 'Pour un sujet protégé seulement.' }
		]
	},
	gotify: {
		name: 'Gotify',
		fields: [
			{
				key: 'url',
				label: 'Adresse de Gotify',
				kind: 'url',
				required: true,
				placeholder: 'https://gotify.example.org'
			},
			{ key: 'token', label: 'Jeton d’application', kind: 'secret', required: true }
		]
	},
	webhook: {
		name: 'Webhook',
		fields: [
			{
				key: 'url',
				label: 'Adresse',
				kind: 'secret',
				required: true,
				help: 'Un POST JSON par envoi (n8n, Home Assistant…). Gardée dans .env : elle porte souvent un secret.'
			}
		]
	}
};

/** Les champs d'un service de notification, les siens puis les communs. @param {string} kind */
export const notifyFields = (kind) => [...(NOTIFY_FORMS[kind]?.fields ?? []), ...COMMON];
