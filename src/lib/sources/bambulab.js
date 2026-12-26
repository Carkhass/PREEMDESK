import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'bambulab',
	name: 'Bambu Lab (LAN MQTT)',
	group: 'Maison',
	help: 'Imprimante Bambu Lab en mode LAN (A1, P1P, P1S, X1C…) sur le port TLS 8883 : progression, couches, buse/plateau, temps restant et bobines AMS.',
	page: false,
	fields: [
		{
			key: 'host',
			label: 'Adresse IP de l’imprimante',
			kind: 'text',
			required: true,
			placeholder: '192.168.1.80'
		},
		{
			key: 'serial',
			label: 'Numéro de série',
			kind: 'text',
			required: true,
			placeholder: '01P00A3B1200123',
			help: 'Visible sur l’écran de l’imprimante (Réseau › LAN Only) ou dans Bambu Studio.'
		},
		{
			key: 'key',
			label: 'Code d’accès LAN',
			kind: 'secret',
			required: true,
			env: 'BAMBULAB_ACCESS_CODE',
			help: 'Les 8 caractères affichés sous Paramètres › Réseau › LAN Only Mode.'
		},
		OPEN_FIELD
	],
	schema: v.object({
		host: v.pipe(
			v.string(),
			v.regex(/^(\[[^\]]+\]|[^:\s/]+)(:\d{1,5})?$/, () =>
				t('attendu une IP ou hôte[:8883], sans http://')
			)
		),
		serial: v.pipe(v.string(), v.trim(), v.minLength(6), v.maxLength(32)),
		key: Secret,
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Imprimante 3D Bambu Lab lue localement par MQTT sur TLS (port 8883, utilisateur bblp) pour la carte Impression 3D.',
		host: 'IP locale de l’imprimante (ou hôte:port, 8883 par défaut), sans http://.',
		serial: 'Numéro de série complet de l’imprimante (sujet MQTT device/<serial>/report).',
		key: 'Code d’accès LAN à 8 caractères (${BAMBULAB_ACCESS_CODE}).'
	},
	severity: 'warning',
	cards: ['printer3d']
};
