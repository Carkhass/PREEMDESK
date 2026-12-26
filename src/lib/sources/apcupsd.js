import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'apcupsd',
	name: 'Onduleur (apcupsd)',
	group: 'Maison',
	help: "Batterie, autonomie, consommation et coupures d'un onduleur APC, par apcupsd : celui d'Unraid (Paramètres › UPS), ou le paquet apcupsd. Aucun identifiant : son serveur réseau (NETSERVER on, port 3551) doit écouter au-delà de 127.0.0.1.",
	fields: [
		{
			key: 'host',
			label: 'Serveur apcupsd',
			kind: 'text',
			required: true,
			placeholder: '192.0.2.10 ou unraid.lan:3551'
		}
	],
	// Un serveur apcupsd : `hote` ou `hote:port`, 3551 par défaut. Lire ne demande aucun identifiant.
	schema: v.object({
		host: v.pipe(
			v.string(),
			v.regex(/^(\[[^\]]+\]|[^:\s/]+)(:\d{1,5})?$/, () =>
				t('attendu un hôte, ou hôte:port, sans http://')
			)
		),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Un onduleur APC, par apcupsd (Unraid, paquet apcupsd), dans la carte Onduleur. Coupure et batterie faible : alertes critiques. Son serveur réseau (NETSERVER on) doit écouter sur une adresse que Preemdesk joint (NISIP 0.0.0.0).',
		host: 'Le serveur apcupsd : hôte, ou hôte:port (3551 par défaut), sans http://. Aucun identifiant.'
	},
	// apcupsd ne parle pas HTTP : son test est dans apcupsd.server.js.
	severity: 'warning',
	cards: ['ups', 'energy']
};
