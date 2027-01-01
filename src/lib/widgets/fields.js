import { t } from '#lib/i18n/t.js';

/**
 * Ce qu'une carte peut masquer, depuis sa roue crantée : la clé écrite dans `options.hide`, et son nom
 * dans le menu. Le serveur refuse toute autre clé. Les alertes d'une carte (batterie à remplacer,
 * surcharge…) ne se masquent pas.
 * @type {Record<string, [key: string, label: string][]>}
 */
export const CARD_FIELDS = {
	get node() {
		return /** @type {[string, string][]} */ ([
			['spec', t('caractéristiques de la machine')],
			['metrics', t('températures, swap, disques')],
			['drives', t('remplissage des disques')],
			['foot', t('réseau et charge')]
		]);
	},
	get ups() {
		return /** @type {[string, string][]} */ ([
			['model', t('modèle')],
			['battery', t('batterie dessinée')],
			['readout', t('conso, tensions, température')],
			['trend', t('courbe de conso')]
		]);
	},
	get energy() {
		return /** @type {[string, string][]} */ ([
			['curve', t('courbe de consommation')],
			['sources', t('détail par source')],
			['projection', t('estimation mensuelle')]
		]);
	},
	get router() {
		return /** @type {[string, string][]} */ ([
			['rates', t('débits')],
			['devices', t('appareils connectés')],
			['wifi', 'Wi-Fi'],
			['vpn', 'VPN'],
			['services', t('services du routeur')],
			['box', t('modèle, température, allumée depuis')]
		]);
	},
	get weather() {
		return /** @type {[string, string][]} */ ([
			['details', t('ressenti, vent, humidité, pluie')],
			['hours', t('prochaines heures')],
			['days', t('5 jours')]
		]);
	},
	get facts() {
		return /** @type {[string, string][]} */ ([
			['dyk', t('le saviez-vous')],
			['today', t('ce jour-là')]
		]);
	},
	get speed() {
		return /** @type {[string, string][]} */ ([
			['test', t('débit du dernier test')],
			['interfaces', t('interfaces')],
			['meta', t('gigue et pertes')],
			['curves', t('courbes de latence')]
		]);
	},
	get 'plex-now'() {
		return /** @type {[string, string][]} */ ([
			['recent', t('derniers flux, sans lecture')],
			['upcoming', t('à venir, sans lecture')]
		]);
	},
	get downloads() {
		return /** @type {[string, string][]} */ ([
			['active', t('en cours')],
			['stalled', t('bloqués')],
			['done', t('derniers terminés')]
		]);
	},
	get network() {
		return /** @type {[string, string][]} */ ([
			['checks', t('tunnel, certificat, DNS…')],
			['stats', t('statistiques des filtres DNS')]
		]);
	},
	get guests() {
		return /** @type {[string, string][]} */ ([['gauges', t('CPU et RAM de chaque invité')]]);
	},
	get storage() {
		return /** @type {[string, string][]} */ ([
			['volumes', t('volumes')],
			['disks', t('disques')],
			['model', t('modèle des disques')],
			['temp', t('température des disques')],
			['wear', t('usure des SSD')]
		]);
	},
	get counters() {
		return /** @type {[string, string][]} */ ([
			['movies', `${t('films')} · Radarr`],
			['series', `${t('séries')} · Sonarr`],
			['albums', `${t('albums')} · Lidarr`],
			['books', `${t('livres audio')} · Audiobookshelf`],
			['photos', `${t('photos')} · Immich`],
			['files', `${t('fichiers')} · Nextcloud`],
			['documents', `${t('documents')} · Paperless`],
			['requests', `${t('requêtes')} · Seerr`],
			['details', t('détails sous les chiffres')]
		]);
	},
	get home() {
		return /** @type {[string, string][]} */ ([
			['summary', t('résumé (lumières, ouvertures…)')],
			['curves', t('courbes des capteurs')]
		]);
	},
	get switch() {
		return /** @type {[string, string][]} */ ([
			['meta', t('modèle, version et uptime')],
			['poe', t('budget PoE')],
			['inspector', t('fiche du port sélectionné')],
			['top', t('ports les plus actifs')]
		]);
	},
	get git() {
		return /** @type {[string, string][]} */ ([
			['activity', t('Activité commits')],
			['traffic', t('Trafic (14 jours)')],
			['banner', t('Bandeau d’actions en haut')],
			['version', t('Version et âge')],
			['commit', t('Dernier commit')],
			['prs', t('PR / conflits / à relire')],
			['issues', t('Colonne Issues')]
		]);
	}
};

/**
 * Les clés masquées d'une carte, celles qu'elle connaît seulement.
 * @param {string} type
 * @param {unknown} hide `options.hide`, tel que lu dans le YAML.
 */
export function hiddenOf(type, hide) {
	const known = new Set((CARD_FIELDS[type] ?? []).map(([key]) => key));
	return new Set(Array.isArray(hide) ? hide.filter((key) => known.has(key)) : []);
}
