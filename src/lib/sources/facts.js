import * as v from 'valibot';
import { language } from '#lib/i18n/t.js';
import { Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'facts',
	name: 'Culture (Wikipédia)',
	group: 'Outils',
	help: 'La carte CULTURE : les anecdotes « Le saviez-vous » du jour et ce qui s’est passé à la même date, par Wikipédia. Sans clé ni compte.',
	fields: [
		{
			key: 'lang',
			label: 'Langue des anecdotes',
			kind: 'select',
			placeholder: 'celle de l’interface',
			choices: [
				['fr', 'français'],
				['en', 'English']
			]
		}
	],
	schema: v.object({ lang: v.optional(v.picklist(['fr', 'en'])), severity: Severity }),
	docs: {
		'': 'Les anecdotes du jour et « ce jour-là », lues sur Wikipédia par le serveur, sans clé (carte Culture).',
		lang: 'fr ou en : la Wikipédia lue. Absent : la langue de l’interface.'
	},
	probe: (values) => ({
		url: `https://api.wikimedia.org/feed/v1/wikipedia/${values.lang === 'en' ? 'en' : 'fr'}/onthisday/selected/01/01`,
		headers: { 'User-Agent': 'Preemdesk' }
	}),
	cards: ['facts'],
	severity: 'info',
	page: false,
	site: (values) => `https://${values.lang || language()}.wikipedia.org`
};
