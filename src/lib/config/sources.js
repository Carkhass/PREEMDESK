/**
 * Les sources que la page de réglages sait configurer. Ce catalogue suit le schéma de la config :
 * le YAML reste la source de vérité, et un secret vit dans `.env`, sous le nom donné ici.
 *
 * @typedef {'url' | 'text' | 'secret' | 'bool' | 'list'} FieldKind
 * @typedef {{ key: string, label: string, kind: FieldKind, required?: boolean, env?: string, help?: string, placeholder?: string }} SourceField
 * @typedef {{ id: string, name: string, group: string, help: string, fields: SourceField[] }} Source
 */

/** @type {SourceField} */
const OPEN_FIELD = {
	key: 'href',
	label: 'Adresse à ouvrir',
	kind: 'url',
	help: "Celle que suit le titre de la carte, si le navigateur n'atteint pas l'adresse ci-dessus."
};

/** @type {(env: string) => SourceField[]} */
const urlAndKey = (env) => [
	{ key: 'url', label: 'Adresse', kind: 'url', required: true },
	{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env },
	OPEN_FIELD
];
const LOGIN_HELP = 'Au format utilisateur!motdepasse.';

/** @type {Source[]} */
export const SOURCES = [
	{
		id: 'proxmox',
		name: 'Proxmox',
		group: 'Infrastructure',
		help: 'Nœud, invités, stockage et charge. Un jeton en lecture seule suffit (rôle PVEAuditor).',
		fields: [
			{ key: 'url', label: 'Adresse', kind: 'url', required: true },
			{ key: 'node', label: 'Nom du nœud', kind: 'text', required: true },
			{
				key: 'token',
				label: 'Jeton',
				kind: 'secret',
				required: true,
				env: 'PVE_TOKEN',
				help: 'Au format utilisateur@pam!nom=valeur.'
			},
			{ key: 'insecure', label: 'Accepter un certificat auto-signé', kind: 'bool' },
			OPEN_FIELD,
			{ key: 'storages', label: 'Volumes à afficher', kind: 'list', help: 'Tous si vide.' }
		]
	},
	{
		id: 'unraid',
		name: 'Unraid',
		group: 'Infrastructure',
		help: 'NAS et hyperviseur : array, disques, VM et conteneurs. Unraid 7.2 et plus ; une clé au rôle Viewer suffit (Settings › Management Access › API Keys).',
		fields: [
			{ key: 'url', label: 'Adresse', kind: 'url', required: true },
			{ key: 'key', label: "Clé d'API", kind: 'secret', required: true, env: 'UNRAID_KEY' },
			{ key: 'insecure', label: 'Accepter un certificat auto-signé', kind: 'bool' },
			OPEN_FIELD
		]
	},
	{
		id: 'portainer',
		name: 'Portainer',
		group: 'Infrastructure',
		help: 'Conteneurs Docker et leurs débits.',
		fields: [
			...urlAndKey('PORTAINER_KEY'),
			{ key: 'insecure', label: 'Accepter un certificat auto-signé', kind: 'bool' },
			{ key: 'ignore', label: 'Conteneurs à ignorer', kind: 'list' }
		]
	},
	{
		id: 'sensors',
		name: 'Sondes',
		group: 'Infrastructure',
		help: 'Températures, par Node Exporter.',
		fields: [{ key: 'url', label: 'Adresse des métriques', kind: 'url', required: true }]
	},
	{
		id: 'sonarr',
		name: 'Sonarr',
		group: 'Médias',
		help: 'Séries et sorties.',
		fields: urlAndKey('SONARR_KEY')
	},
	{
		id: 'radarr',
		name: 'Radarr',
		group: 'Médias',
		help: 'Films et sorties.',
		fields: urlAndKey('RADARR_KEY')
	},
	{
		id: 'overseerr',
		name: 'Overseerr',
		group: 'Médias',
		help: 'Requêtes en attente.',
		fields: urlAndKey('OVERSEERR_KEY')
	},
	{
		id: 'audiobookshelf',
		name: 'Audiobookshelf',
		group: 'Médias',
		help: 'Livres audio.',
		fields: urlAndKey('AUDIOBOOKSHELF_KEY')
	},
	{
		id: 'tautulli',
		name: 'Tautulli',
		group: 'Médias',
		help: 'Flux Plex en cours et historique.',
		fields: urlAndKey('TAUTULLI_KEY')
	},
	{
		id: 'jellyfin',
		name: 'Jellyfin',
		group: 'Médias',
		help: "Flux en cours et derniers vus, avec ceux de Plex dans la même carte. Une clé d'API : Tableau de bord › Clés API.",
		fields: urlAndKey('JELLYFIN_KEY')
	},
	{
		id: 'qbittorrent',
		name: 'qBittorrent',
		group: 'Médias',
		help: 'Torrents, et ceux qui sont bloqués.',
		fields: [
			{
				key: 'hideCategories',
				label: 'Catégories masquées des terminés',
				kind: 'list',
				help: 'Se règle aussi depuis la carte Téléchargements.'
			},
			{ key: 'url', label: 'Adresse', kind: 'url', required: true },
			{
				key: 'login',
				label: 'Identifiants',
				kind: 'secret',
				required: true,
				env: 'QBITTORRENT_LOGIN',
				help: LOGIN_HELP
			},
			OPEN_FIELD
		]
	},
	{
		id: 'cloudflare',
		name: 'Cloudflare',
		group: 'Réseau',
		help: 'État du tunnel et de ses routes. Un jeton en lecture seule suffit.',
		fields: [
			{
				key: 'account',
				label: 'Identifiant du compte',
				kind: 'secret',
				required: true,
				env: 'CLOUDFLARE_ACCOUNTID'
			},
			{
				key: 'tunnel',
				label: 'Identifiant du tunnel',
				kind: 'secret',
				required: true,
				env: 'CLOUDFLARE_TUNNELID'
			},
			{ key: 'key', label: 'Jeton', kind: 'secret', required: true, env: 'CLOUDFLARE_KEY' }
		]
	},
	{
		id: 'adguard',
		name: 'AdGuard',
		group: 'Réseau',
		help: 'Requêtes DNS et blocages.',
		fields: [
			{ key: 'url', label: 'Adresse', kind: 'url', required: true },
			{
				key: 'login',
				label: 'Identifiants',
				kind: 'secret',
				required: true,
				env: 'ADGUARD_LOGIN',
				help: LOGIN_HELP
			},
			OPEN_FIELD
		]
	},
	{
		id: 'pihole',
		name: 'Pi-hole',
		group: 'Réseau',
		help: "Requêtes DNS et blocages, additionnés à ceux d'AdGuard dans la carte réseau. Pi-hole 6 : un mot de passe d'application, dans Réglages › API.",
		fields: [
			{ key: 'url', label: 'Adresse', kind: 'url', required: true },
			{
				key: 'key',
				label: "Mot de passe d'application",
				kind: 'secret',
				required: true,
				env: 'PIHOLE_KEY'
			},
			OPEN_FIELD
		]
	},
	{
		id: 'caddy',
		name: 'Caddy',
		group: 'Réseau',
		help: "Débits par service. Son point de métriques, jamais son API d'administration.",
		fields: [{ key: 'url', label: 'Adresse des métriques', kind: 'url', required: true }]
	},
	{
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
				placeholder: '192.168.1.10 ou nas.lan:3493'
			},
			{
				key: 'ups',
				label: 'Onduleur',
				kind: 'text',
				help: "Vide : tous les onduleurs de ce serveur. Sinon, son nom dans NUT, que donne la commande upsc -l tapée dans un terminal de la machine où NUT est installé."
			}
		]
	},
	{
		id: 'ssh',
		name: 'Terminal (SSH)',
		group: 'Terminal',
		help: "Une machine que le terminal ouvre en shell, une fois déverrouillé (PREEMDESK_TERMINAL_PASSWORD dans .env). Une clé privée rangée à côté de la config, ou un mot de passe. TESTER donne d'abord l'empreinte de la machine : compare-la avec ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub sur la machine, puis valide-la.",
		fields: [
			{
				key: 'host',
				label: 'Machine',
				kind: 'text',
				required: true,
				placeholder: '192.168.1.10 ou pve.lan:22'
			},
			{ key: 'user', label: 'Utilisateur', kind: 'text', required: true, placeholder: 'root' },
			{
				key: 'keyFile',
				label: 'Clé privée',
				kind: 'text',
				placeholder: 'ssh/id_ed25519',
				help: 'Son chemin, à côté de la config : ssh/id_ed25519 vise /data/ssh/id_ed25519 en Docker.'
			},
			{ key: 'passphrase', label: 'Phrase de passe de la clé', kind: 'secret', env: 'SSH_PASSPHRASE' },
			{
				key: 'password',
				label: 'Mot de passe',
				kind: 'secret',
				env: 'SSH_PASSWORD',
				help: 'Sans clé privée seulement.'
			},
			{
				key: 'fingerprint',
				label: 'Empreinte validée',
				kind: 'text',
				placeholder: 'SHA256:…',
				help: 'Donnée par TESTER. Sans elle, aucun shell ne s’ouvre ; si elle change, la connexion est refusée.'
			}
		]
	},
	{
		id: 'frigate',
		name: 'Frigate',
		group: 'Maison',
		help: 'Caméras et détections.',
		fields: [
			{ key: 'url', label: 'Adresse', kind: 'url', required: true },
			OPEN_FIELD
		]
	}
];

/** @param {string} id */
export const sourceById = (id) => SOURCES.find((source) => source.id === id);
