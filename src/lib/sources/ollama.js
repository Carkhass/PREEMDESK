import * as v from 'valibot';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'ollama',
	address: 'http://192.0.2.46:11434',
	name: 'Ollama / Open WebUI',
	group: 'Outils',
	help: 'Modèles chargés en VRAM, taille GPU, contexte actif et modèles installés dans la carte IA (onglet Local).',
	fields: [
		{
			key: 'url',
			label: 'Adresse Ollama ou Open WebUI',
			kind: 'url',
			required: true,
			placeholder: 'http://192.168.1.46:11434'
		},
		{
			key: 'key',
			label: 'Jeton Bearer (optionnel)',
			kind: 'secret',
			env: 'OLLAMA_TOKEN',
			help: 'Requis uniquement pour Open WebUI ou un proxy authentifié.'
		},
		{
			key: 'vramGb',
			label: 'VRAM totale du GPU (Go, optionnel)',
			kind: 'text',
			placeholder: '24',
			help: 'Permet de calculer le pourcentage VRAM occupé par les modèles chargés.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: v.optional(Secret),
		vramGb: v.optional(v.union([v.string(), v.number()])),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http)
	}),
	docs: {
		'': 'Ollama (:11434) ou Open WebUI : modèles chargés en mémoire GPU (/api/ps) et modèles disponibles (/api/tags).',
		vramGb: 'Capacité VRAM totale du GPU en Go pour calibrer la jauge.'
	},
	machine: 'Ollama',
	cards: ['ai']
};
