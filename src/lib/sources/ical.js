import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { INSECURE_FIELD } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'ical',
	name: 'Agenda (iCal)',
	group: 'Outils',
	help: "Les événements d'un agenda dans la carte Calendrier, à côté des sorties. Son adresse iCal (Google : « adresse secrète au format iCal » ; Nextcloud : lien d'export) ; elle contient souvent une clé, elle va dans .env. Un agenda par source, chacune à son nom.",
	fields: [
		{
			key: 'url',
			label: 'Adresse iCal',
			kind: 'secret',
			required: true,
			env: 'ICAL_URL',
			help: 'En https:// ou webcal://.'
		},
		INSECURE_FIELD
	],
	schema: v.object({
		url: v.pipe(
			v.string(),
			v.regex(/^(https?|webcal):\/\/\S+$/i, () =>
				t('attendu une adresse en https://, http:// ou webcal://')
			)
		),
		insecure: v.optional(v.boolean(), false)
	}),
	docs: {
		'': "Un agenda au format iCal, dans la carte Calendrier : ses événements des 60 prochains jours, l'heure à côté du nom de l'agenda. Plusieurs agendas : une source chacun (perso: { kind: ical, url: … }). Répétitions simples comprises (chaque jour, semaine, mois, année).",
		url: 'L\'adresse iCal de l\'agenda, souvent secrète : dans .env (url: "${ICAL_URL}"). webcal:// est lu en https://.'
	},
	probe: (values) => ({
		url: String(values.url).replace(/^webcal:/i, 'https:'),
		insecure: values.insecure === true
	}),
	accept: (body) =>
		body.includes('BEGIN:VCALENDAR')
			? null
			: { ok: false, message: t("La réponse n'est pas un agenda iCal (BEGIN:VCALENDAR absent).") },
	cards: ['calendar'],
	// Une adresse de fichier, pas une page à ouvrir.
	page: false
};
