import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'nut',
	name: 'Onduleur (NUT)',
	group: 'Maison',
	help: "Batterie, autonomie, consommation et coupures, par NUT : le serveur d'onduleurs de Synology, QNAP, TrueNAS, OPNsense, ou le paquet nut de Debian et Proxmox. Aucun identifiant : autorise seulement l'adresse de Preemdesk sur le port 3493.",
	fields: [
		{
			key: 'host',
			label: 'Serveur NUT',
			kind: 'text',
			required: true,
			placeholder: '192.0.2.10 ou nas.lan:3493'
		},
		{
			key: 'ups',
			label: 'Onduleur',
			kind: 'text',
			help: 'Vide : tous les onduleurs de ce serveur. Sinon, son nom dans NUT, que donne la commande upsc -l tapée dans un terminal de la machine où NUT est installé.'
		}
	],
	// Un serveur NUT : `hote` ou `hote:port`, 3493 par défaut. Lire ne demande aucun identifiant.
	schema: v.object({
		host: v.pipe(
			v.string(),
			v.regex(/^(\[[^\]]+\]|[^:\s/]+)(:\d{1,5})?$/, () =>
				t('attendu un hôte, ou hôte:port, sans http://')
			)
		),
		ups: v.optional(v.pipe(v.string(), v.nonEmpty())),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Onduleurs, par un serveur NUT (Synology, QNAP, TrueNAS, OPNsense, paquet nut de Debian ou Proxmox). Coupure et batterie faible : alertes critiques.',
		host: 'Le serveur NUT : hôte, ou hôte:port (3493 par défaut), sans http://. Aucun identifiant.',
		ups: 'Le nom de l’onduleur dans NUT, que donne upsc -l tapé sur la machine où NUT est installé. Absent : tous ceux du serveur.'
	},
	// NUT ne parle pas HTTP : son test est dans nut.server.js.
	severity: 'warning',
	cards: ['ups', 'energy']
};
