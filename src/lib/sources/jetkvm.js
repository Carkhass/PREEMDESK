import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'jetkvm',
	address: 'http://192.0.2.31',
	name: 'JetKVM / NanoKVM',
	group: 'Infrastructure',
	help: 'KVM sur IP JetKVM ou NanoKVM : signal vidéo HDMI, alimentation ATX, ISO virtuel et ouverture directe de la console.',
	fields: [
		{ key: 'url', label: 'Adresse du KVM', kind: 'url', required: true },
		{
			key: 'key',
			label: 'Jeton / Mot de passe (optionnel)',
			kind: 'secret',
			env: 'JETKVM_TOKEN',
			help: 'Laisser vide si aucune authentification locale n’est activée.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: v.optional(Secret),
		insecure: v.optional(v.boolean()),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'KVM sur IP JetKVM / NanoKVM pour la carte KVM // IP.',
		key: 'Jeton Bearer ou mot de passe éventuel.'
	},
	severity: 'warning',
	cards: ['kvm']
};
