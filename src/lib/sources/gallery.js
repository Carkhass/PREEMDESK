import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, Secret, Severity } from './common.js';

const Text = v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(200));
/** @param {string} from */
const when = (from) => (/** @type {Record<string, any>} */ form) => form.from === from;

/** Son test est dans `gallery.server.js` : un dossier ne répond pas en HTTP. @type {import('./common.js').Source} */
export default {
	id: 'gallery',
	name: 'Galerie d’images',
	group: 'Outils',
	help: 'La carte GALERIE : Wallhaven ou l’image du jour de la NASA (sans clé), un dossier du serveur, ou des photos d’Immich. Une source par galerie. Les images passent par Preemdesk.',
	fields: [
		{
			key: 'from',
			label: 'Origine',
			kind: 'select',
			placeholder: 'Wallhaven',
			choices: [
				['wallhaven', 'Wallhaven'],
				['nasa', 'NASA, image du jour'],
				['folder', 'Dossier local'],
				['immich', 'Immich']
			]
		},
		{
			key: 'query',
			label: 'Recherche',
			kind: 'text',
			placeholder: 'cyberpunk',
			help: 'Ce qu’on taperait sur Wallhaven : synthwave, outrun, city… Images tout public seulement.',
			when: (form) => !form.from || form.from === 'wallhaven'
		},
		{
			key: 'dir',
			label: 'Dossier',
			kind: 'text',
			placeholder: 'gallery',
			help: 'Un dossier d’images JPEG, PNG ou WebP vu par le conteneur, sans ses sous-dossiers. Un chemin relatif part du dossier de la config.',
			when: when('folder')
		},
		{ key: 'url', label: 'Adresse', kind: 'url', when: when('immich') },
		{
			key: 'key',
			label: "Clé d'API",
			kind: 'secret',
			env: 'IMMICH_GALLERY_KEY',
			help: 'Droits asset.read et asset.view seulement.',
			when: when('immich')
		},
		{
			key: 'album',
			label: 'Album',
			kind: 'text',
			help: 'L’identifiant à la fin de l’adresse de l’album. Vide : toutes les photos.',
			when: when('immich')
		},
		{
			key: 'insecure',
			label: 'Accepter un certificat auto-signé',
			kind: 'bool',
			when: when('immich')
		}
	],
	schema: v.pipe(
		v.object({
			from: v.optional(v.picklist(['wallhaven', 'nasa', 'folder', 'immich'])),
			query: v.optional(Text),
			dir: v.optional(Text),
			url: v.optional(Http),
			key: v.optional(Secret),
			album: v.optional(
				v.pipe(
					v.string(),
					v.uuid(() => t('attendu l’identifiant d’un album Immich'))
				)
			),
			insecure: v.optional(v.boolean()),
			severity: Severity
		}),
		v.check(
			(value) => value.from !== 'immich' || (!!value.url && !!value.key),
			() => t('une galerie Immich demande url et key')
		)
	),
	docs: {
		'': 'Les images de la carte Galerie, relayées par le serveur. Plusieurs galeries : une source chacune (nasa: { kind: gallery, from: nasa }).',
		from: 'wallhaven (défaut), nasa (l’image astronomique du jour et son texte), folder (un dossier du serveur) ou immich. folder et immich ne se montrent que sur le réseau local.',
		query: 'Wallhaven : la recherche, cyberpunk par défaut. Images tout public seulement.',
		dir: 'folder : le dossier des images, gallery/ à côté de la config par défaut.',
		url: 'immich : l’adresse du serveur.',
		key: 'immich : une clé d’API aux droits asset.read et asset.view, dans .env.',
		album: 'immich : l’identifiant d’un album ; absent, toutes les photos.',
		insecure: 'immich : accepter un certificat auto-signé.'
	},
	cards: ['gallery'],
	severity: 'info',
	page: false,
	site: (values) => {
		if (values.from === 'folder') return null;
		if (values.from === 'immich') return values.url;
		return values.from === 'nasa' ? 'https://science.nasa.gov/apod/' : 'https://wallhaven.cc';
	}
};
