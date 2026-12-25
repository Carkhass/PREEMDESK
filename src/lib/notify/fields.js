/**
 * Les champs d'une destination de notification, dans la forme des champs d'une source : le formulaire
 * des réglages (`SourceFields`) les affiche tels quels. Un secret va dans `.env`, le reste dans le YAML.
 * `critical` (case à cocher) s'écrit `min: critical`.
 * @typedef {import('#lib/sources/common.js').SourceField} SourceField
 */
import { t } from '#lib/i18n/t.js';

/** @type {SourceField[]} */
const COMMON = [
	{
		key: 'name',
		get label() {
			return t('Nom');
		},
		kind: 'text',
		get help() {
			return t('Nom affiché dans cette liste et dans les tests (par défaut : nom du service).');
		}
	},
	{
		key: 'critical',
		get label() {
			return t('Seulement les alertes critiques');
		},
		kind: 'bool'
	},
	{
		key: 'remind',
		get label() {
			return t('Rappel, en heures');
		},
		kind: 'text',
		placeholder: '6',
		get help() {
			return t(
				'Répète une alerte toujours active toutes les N heures (1 à 168 ; laisser vide pour désactiver).'
			);
		}
	},
	{
		key: 'quiet',
		get label() {
			return t('Heures calmes');
		},
		kind: 'text',
		placeholder: '23-7',
		get help() {
			return t(
				'Plage horaire silencieuse (heure du conteneur) : seules les alertes critiques sont envoyées immédiatement ; les autres partent à la fin de la plage.'
			);
		}
	}
];

/** @type {Record<string, { name: string, fields: SourceField[] }>} */
export const NOTIFY_FORMS = {
	discord: {
		name: 'Discord',
		fields: [
			{
				key: 'url',
				get label() {
					return t('Webhook du salon');
				},
				kind: 'secret',
				required: true,
				get help() {
					return t('Paramètres du salon › Intégrations › Webhooks › Copier l’URL du webhook.');
				}
			},
			{
				key: 'bot',
				get label() {
					return t('Jeton du bot (assistant)');
				},
				kind: 'secret',
				get help() {
					return t(
						'Pour parler à l’assistant dans ce salon. Portail des développeurs de Discord › une application › Bot : Reset Token, et cocher Message Content Intent ; puis OAuth2 › bot (voir les salons, envoyer des messages) l’invite sur ton serveur.'
					);
				}
			},
			{
				key: 'assistant',
				get label() {
					return t('Parler aussi à l’assistant');
				},
				kind: 'bool',
				get help() {
					return t(
						'Avec le jeton du bot : écris dans ce salon, l’assistant IA répond uniquement au propriétaire du serveur (lecture seule, selon le niveau configuré dans assistant.level). Envoie /new pour démarrer une nouvelle conversation.'
					);
				}
			}
		]
	},
	telegram: {
		name: 'Telegram',
		fields: [
			{
				key: 'token',
				get label() {
					return t('Jeton du bot');
				},
				kind: 'secret',
				required: true,
				get help() {
					return t('Donné par BotFather à la création du bot : 123456:ABC…');
				}
			},
			{
				key: 'chat',
				get label() {
					return t('Identifiant du chat');
				},
				kind: 'text',
				required: true,
				placeholder: '123456789',
				get help() {
					return t('Le tien, ou celui d’un groupe où le bot est invité.');
				}
			},
			{
				key: 'assistant',
				get label() {
					return t('Parler aussi à l’assistant');
				},
				kind: 'bool',
				get help() {
					return t(
						'Écris au bot en privé, depuis ce chat uniquement : l’assistant IA répond en lecture seule, selon le niveau configuré dans assistant.level. Envoie /new pour démarrer une nouvelle conversation.'
					);
				}
			}
		]
	},
	ntfy: {
		name: 'ntfy',
		fields: [
			{
				key: 'url',
				get label() {
					return t('Adresse du sujet');
				},
				kind: 'url',
				required: true,
				placeholder: 'https://ntfy.sh/mon-sujet'
			},
			{
				key: 'token',
				get label() {
					return t('Jeton');
				},
				kind: 'secret',
				get help() {
					return t('Pour un sujet protégé seulement.');
				}
			}
		]
	},
	gotify: {
		name: 'Gotify',
		fields: [
			{
				key: 'url',
				get label() {
					return t('Adresse de Gotify');
				},
				kind: 'url',
				required: true,
				placeholder: 'https://gotify.example.org'
			},
			{
				key: 'token',
				get label() {
					return t('Jeton d’application');
				},
				kind: 'secret',
				required: true
			}
		]
	},
	pushover: {
		name: 'Pushover',
		fields: [
			{
				key: 'token',
				get label() {
					return t('Jeton d’application');
				},
				kind: 'secret',
				required: true,
				get help() {
					return t('Créé sur pushover.net › Your Applications › Create an Application/API Token.');
				}
			},
			{
				key: 'user',
				get label() {
					return t('Clé utilisateur');
				},
				kind: 'secret',
				required: true,
				get help() {
					return t('Ta User Key (ou Group Key) affichée sur la page d’accueil de pushover.net.');
				}
			},
			{
				key: 'device',
				get label() {
					return t('Appareil');
				},
				kind: 'text',
				placeholder: 'iphone',
				get help() {
					return t('Nom d’un appareil Pushover précis (laisser vide pour tous tes appareils).');
				}
			},
			{
				key: 'sound',
				get label() {
					return t('Son');
				},
				kind: 'text',
				placeholder: 'pushover',
				get help() {
					return t(
						'Son Pushover (pushover, siren, bike, none…). Laisser vide pour le son par défaut.'
					);
				}
			},
			{
				key: 'emergency',
				get label() {
					return t('Priorité Urgence sur alertes critiques');
				},
				kind: 'bool',
				get help() {
					return t(
						'Envoie les alertes critiques en priorité 2 (répétition toutes les 60 s pendant 1 h jusqu’à acquittement dans Pushover).'
					);
				}
			}
		]
	},
	slack: {
		name: 'Slack',
		fields: [
			{
				key: 'url',
				get label() {
					return t('Webhook entrant');
				},
				kind: 'secret',
				required: true,
				get help() {
					return t('Slack App › Incoming Webhooks › Webhook URL (stockée dans .env par sécurité).');
				}
			}
		]
	},
	matrix: {
		name: 'Matrix',
		fields: [
			{
				key: 'url',
				get label() {
					return t('Serveur Matrix');
				},
				kind: 'url',
				required: true,
				placeholder: 'https://matrix.example.org'
			},
			{
				key: 'room',
				get label() {
					return t('Salon (Room ID)');
				},
				kind: 'text',
				required: true,
				placeholder: '!abc123:matrix.org',
				get help() {
					return t('Element › Paramètres du salon › Avancé › Identifiant interne du salon.');
				}
			},
			{
				key: 'token',
				get label() {
					return t('Jeton d’accès');
				},
				kind: 'secret',
				required: true,
				get help() {
					return t('Jeton d’accès d’un compte bot invité dans ce salon.');
				}
			}
		]
	},
	apprise: {
		name: 'Apprise',
		fields: [
			{
				key: 'url',
				get label() {
					return t('Adresse d’Apprise API');
				},
				kind: 'url',
				required: true,
				placeholder: 'https://apprise.example.org/notify/homelab',
				get help() {
					return t('Adresse du conteneur apprise-api (/notify ou /notify/<clé>).');
				}
			},
			{
				key: 'urls',
				get label() {
					return t('URLs cibles (optionnel)');
				},
				kind: 'secret',
				get help() {
					return t(
						'Pour une requête sans configuration enregistrée (/notify) : ex. mailto://…, signal://… (séparées par des virgules).'
					);
				}
			},
			{
				key: 'tag',
				get label() {
					return t('Tag (optionnel)');
				},
				kind: 'text',
				placeholder: 'homelab',
				get help() {
					return t('Filtre les destinations par tag côté Apprise API.');
				}
			},
			{
				key: 'token',
				get label() {
					return t('Jeton Bearer (optionnel)');
				},
				kind: 'secret',
				get help() {
					return t('Si ton instance Apprise API est protégée par un proxy ou jeton.');
				}
			}
		]
	},
	webhook: {
		name: 'Webhook',
		fields: [
			{
				key: 'url',
				get label() {
					return t('Adresse');
				},
				kind: 'secret',
				required: true,
				get help() {
					return t(
						'Reçoit une requête POST JSON à chaque alerte (n8n, Home Assistant…). Stockée dans .env par sécurité.'
					);
				}
			}
		]
	}
};

/** Les champs d'un service de notification, les siens puis les communs. @param {string} kind */
export const notifyFields = (kind) => [...(NOTIFY_FORMS[kind]?.fields ?? []), ...COMMON];
