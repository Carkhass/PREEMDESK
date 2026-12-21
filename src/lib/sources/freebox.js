import { KeyedService, OPEN_FIELD } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'freebox',
	name: 'Freebox',
	group: 'Réseau',
	help: 'La box : état de la ligne, débit en direct face à la capacité de l’abonnement, appareils connectés, Wi-Fi, température. Un appairage une fois, à valider sur l’écran de la Freebox.',
	fields: [
		{
			key: 'url',
			label: 'Adresse',
			kind: 'url',
			required: true,
			placeholder: 'http://mafreebox.freebox.fr',
			help: 'Depuis le réseau local : http://mafreebox.freebox.fr, ou l’adresse IP de la box.'
		},
		{
			key: 'key',
			label: 'Jeton de l’app',
			kind: 'secret',
			required: true,
			env: 'FREEBOX_TOKEN',
			help: 'APPAIRER le demande à la box : valide d’un ✓ sur son écran, puis ENREGISTRER. Ensuite, dans Freebox OS (Paramètres › Gestion des accès › Applications), retire à Preemdesk tous les droits : lire n’en demande aucun.'
		},
		OPEN_FIELD
	],
	schema: KeyedService,
	docs: {
		'': 'Freebox : la carte Box lit la ligne (/connection), les appareils du réseau local, le Wi-Fi et la box, toutes les 10 s. key : le jeton d’une app appairée sur la box (APPAIRER, dans les réglages) ; lire ne demande aucun droit, retire-les tous à l’app dans Freebox OS. Ligne coupée : alerte critique. Débit mesuré pour la carte FLUX : router.down et router.up.'
	},
	// La box ne se prouve qu'en ouvrant une session : son test est dans freebox.server.js.
	severity: 'warning',
	cards: ['router', 'lan']
};
