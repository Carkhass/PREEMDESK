/**
 * English translations for source definitions (`src/lib/sources/*.js`).
 * Common field labels/helps (`url`, `key`, `href`, `insecure`, `login`) are translated via `COMMON_FIELDS_EN`
 * unless overridden per source.
 */

/** @type {Record<string, string>} */
export const GROUPS_EN = {
	Infrastructure: 'Infrastructure',
	Médias: 'Media',
	Réseau: 'Network',
	Maison: 'Home',
	Outils: 'Tools'
};

/** @type {Record<string, string>} */
export const COMMON_LABELS_EN = {
	Adresse: 'URL',
	"Clé d'API": 'API key',
	'Clé d’API': 'API key',
	"Jeton d'API": 'API token',
	'Jeton d’API': 'API token',
	'Adresse à ouvrir': 'Link URL',
	'Accepter un certificat auto-signé': 'Accept self-signed certificate',
	Identifiants: 'Credentials',
	'Identifiants (authentification basique)': 'Credentials (basic auth)',
	'Adresse des métriques': 'Metrics URL',
	'Conteneurs à ignorer': 'Ignored containers',
	'Catégories masquées des terminés': 'Hidden completed categories',
	Jeton: 'Token',
	'Mot de passe': 'Password'
};

/** @type {Record<string, string>} */
export const COMMON_HELP_EN = {
	"Celle que suit le titre de la carte, si le navigateur n'atteint pas l'adresse ci-dessus.":
		'Opened when clicking the card title, if the browser cannot reach the URL above.',
	'Au format utilisateur!motdepasse.': 'Format: user!password.',
	'Se règle aussi depuis la carte Téléchargements.': 'Also configurable from the Downloads card.'
};

/**
 * @typedef {{
 *   name?: string,
 *   help: string,
 *   machine?: string,
 *   fields?: Record<string, { label?: string, help?: string, choices?: [string, string][] }>,
 *   docs: Record<string, string>
 * }} SourceTranslation
 * @type {Record<string, SourceTranslation>}
 */
export const SOURCES_EN = {
	proxmox: {
		help: 'Node, guests, storage and load. A read-only token is enough (PVEAuditor role).',
		machine: 'Proxmox node',
		fields: {
			node: { label: 'Node name' },
			token: {
				help: 'The token ID, an =, then its secret, both shown by Proxmox when you create it (preemdesk@pve!dash=8f3c…). The realm is pve for a user created in Proxmox, pam for a Linux account.'
			},
			sensors: {
				label: 'Probes address',
				help: 'Node Exporter on this Proxmox, ending in /metrics: the load of each core and the temperatures (http://192.0.2.10:9100/metrics).'
			},
			storages: { label: 'Displayed volumes', help: 'All if empty.' }
		},
		docs: {
			'': 'Node, guests, storage and load. A read-only token is enough (PVEAuditor role).',
			node: 'Proxmox node name to display.',
			token:
				'Token: its ID (user@realm!name), an =, then its secret, referenced via ${PVE_TOKEN} in .env. Realm pve for a user created in Proxmox, pam for a Linux account.',
			sensors:
				'Node Exporter installed on this Proxmox, ending in /metrics: the load of each core and the temperatures (see docs/probes.en.md). Omitted: the sensors source, for the first Proxmox only.',
			storages: 'Volumes displayed in the Storage card. Omitted: all.'
		}
	},
	unraid: {
		help: 'NAS and hypervisor: array, disks, VMs and containers. Unraid 7.2+; a Viewer API key is enough (Settings › Management Access › API Keys).',
		machine: 'Unraid',
		docs: {
			'': 'Unraid NAS & hypervisor (7.2+): array, disks, VMs and containers. key: a Viewer-role API key.'
		}
	},
	'node-exporter': {
		help: 'Any Linux host: CPU, RAM, disks, network and temperatures. Feeds Hypervisor, Storage and a Resources row, with history stored by Preemdesk.',
		machine: 'Linux host',
		docs: {
			'': 'A Linux host via Node Exporter (see docs/probes.en.md): Hypervisor, Storage and Resources cards.',
			url: 'Node Exporter metrics URL, ending in /metrics.'
		}
	},
	glances: {
		help: 'Any Linux, Windows or macOS host: CPU, RAM, disks, network, temperatures and processes (TOP). Feeds Hypervisor, Storage and Resources, with history stored by Preemdesk.',
		machine: 'host (Glances)',
		fields: {
			login: {
				help: 'Only if Glances requires a password (glances -w --password). Format: user!password.'
			}
		},
		docs: {
			'': 'A host via Glances (glances -w, port 61208, API v4 or v3): Hypervisor, Storage, Resources and process TOP.',
			url: 'Glances URL, without /api: http://host:61208.',
			login: 'Glances credentials if protected (user!password), via ${GLANCES_LOGIN}.',
			insecure: 'Accept a self-signed certificate.'
		}
	},
	truenas: {
		help: 'TrueNAS (SCALE, Community Edition 25.04+): pools, disks, apps and VMs, with history stored by Preemdesk. A Read-only Admin API key is enough. Use HTTPS: TrueNAS revokes keys sent in plaintext.',
		machine: 'TrueNAS',
		docs: {
			'': 'TrueNAS (25.04+) via JSON-RPC over WebSocket: pools, disks, apps and VMs. key: read-only user API key.',
			url: 'TrueNAS HTTPS URL (TrueNAS revokes keys sent over plain HTTP).',
			insecure: 'Accept TrueNAS’s self-signed certificate.'
		}
	},
	synology: {
		help: 'Synology NAS (DSM 7): volumes, disks and temperatures, containers and VMs, with history stored by Preemdesk. DSM has no API keys: use a dedicated account without 2FA. DSM restricts volume status to admins.',
		machine: 'Synology',
		fields: {
			login: { help: 'Dedicated account without 2FA. Format: user!password.' }
		},
		docs: {
			'': 'Synology NAS (DSM 7) via its web API: volumes, disks, containers and VMs. login: dedicated account without 2FA (user!password).',
			url: 'DSM URL, port 5001 for HTTPS (5000 for HTTP).',
			login: 'Preemdesk account in user!password format, via ${SYNOLOGY_LOGIN}.',
			insecure: 'Accept DSM’s self-signed certificate.'
		}
	},
	pbs: {
		help: 'Backups per host, verification status and datastore usage. A read-only token is enough (Audit role).',
		machine: 'Proxmox Backup Server',
		fields: {
			token: { help: 'Format: user@pbs!name:value.' }
		},
		docs: {
			'': 'Proxmox Backup Server (port 8007): latest backup per host, verification and datastore usage in the Backups card. A read-only token is enough (Audit role on /).',
			token: 'Token in user@pbs!name:value format, referenced via ${PBS_TOKEN} in .env.'
		}
	},
	uptimekuma: {
		help: 'Status and response time of each monitor in the Uptime card. Requires an API key (Settings › API Keys).',
		docs: {
			'': 'Uptime Kuma (port 3001): monitor status and response time from /metrics with an API key, shown in the Uptime card; down monitors raise an alert.'
		}
	},
	gatus: {
		help: 'Status and response time of each monitor in the Uptime card. No key needed unless behind basic auth.',
		fields: {
			login: { help: 'Format: user!password. Only if Gatus requires basic auth.' }
		},
		docs: {
			'': 'Gatus: latest status and response time of each endpoint from /api/v1/endpoints/statuses, shown in the Uptime card; down monitors raise an alert. login: user!password if behind basic auth.'
		}
	},
	zabbix: {
		help: 'Active problems surfaced in the Alerts card and biomonitor. Read-only API token (Users › API tokens; compatible with Zabbix 6.0 through 7.x).',
		fields: {
			key: { label: 'API token' },
			minSeverity: {
				label: 'Minimum severity',
				choices: [
					['0', 'Not classified and above'],
					['1', 'Information and above'],
					['2', 'Warning and above'],
					['3', 'Average and above'],
					['4', 'High and Disaster'],
					['5', 'Disaster only']
				],
				help: 'Zabbix problems below this severity are ignored.'
			},
			ignoreAck: {
				label: 'Ignore acknowledged problems',
				help: 'Hide problems already acknowledged in Zabbix.'
			}
		},
		docs: {
			'': 'Zabbix: reads active problems (problem.get) and host names (trigger.get) via api_jsonrpc.php (read-only). High and Disaster map to critical (unless capped by severity), Warning and Average to warning. Multiple servers supported with kind: zabbix.',
			key: 'Read-only Zabbix API token (Users › API tokens). Supports Authorization: Bearer (6.4 / 7.x) with automatic Zabbix 6.0 LTS fallback.',
			minSeverity:
				'Minimum Zabbix severity threshold (0 Not classified to 5 Disaster). Default: 2 (Warning and above).',
			ignoreAck: 'true: ignore problems already acknowledged in Zabbix. Default: false.'
		}
	},
	scrutiny: {
		help: 'SMART health and temperature for each disk in the Storage card: ideal for Linux or OpenMediaVault hosts not covered by Proxmox or Unraid. No key required.',
		docs: {
			'': 'Scrutiny (port 8080): disk SMART status, model and temperature from /api/summary, shown in the Storage card; failing disks raise a critical alert.'
		}
	},
	beszel: {
		help: 'A host monitored by Beszel in the Hypervisor card: CPU, memory, disk, temperature, network, load. One source per host by its Beszel name. Any hub account works (even non-admin).',
		fields: {
			url: { label: 'Hub URL' },
			login: { help: 'Format: user!password. Username is the account email address.' },
			system: { label: 'Host', help: 'Its name in Beszel; empty: first host.' }
		},
		docs: {
			'': 'Beszel (hub, port 8090): a monitored host in the Hypervisor card (CPU, RAM and disk %, temperature, network, load). login: email!password of a hub account.',
			system: 'Host name in Beszel; omitted: first host. One source per host.'
		}
	},
	portainer: {
		help: 'Docker containers and their throughput.',
		machine: 'Docker host',
		docs: {
			'': 'Docker containers and their throughput.',
			ignore: 'Containers to ignore (intentionally stopped).'
		}
	},
	docker: {
		help: 'Docker containers via the socket, without Portainer; service tiles declared via labels.',
		machine: 'Docker host',
		fields: {
			url: {
				label: 'Socket or proxy',
				help: 'Read-only mounted socket, or a socket proxy (http://socket-proxy:2375).'
			}
		},
		docs: {
			'': 'Docker containers without Portainer: read-only mounted socket or socket proxy. Container preemdesk.* labels add tiles to Services.',
			url: 'unix:///var/run/docker.sock (default), or a socket proxy: http://socket-proxy:2375 with CONTAINERS=1 and INFO=1.',
			ignore: 'Containers to ignore (intentionally stopped).'
		}
	},
	wud: {
		help: 'Outdated Docker images and versions in the Updates card.',
		fields: {
			login: {
				help: 'Its administrator account (WUD_AUTH_ADMIN_USER), required since What’s Up Docker 9; before, only with WUD_AUTH_BASIC. Format: user!password.'
			}
		},
		docs: {
			'': 'What’s Up Docker (port 3000): containers with newer image versions and bump kind (major, minor, patch, rebuilt) in the Updates card.',
			login:
				'user!password of its administrator account: required since What’s Up Docker 9, before only if WUD_AUTH_BASIC is set.'
		}
	},
	cup: {
		help: 'Outdated Docker images and versions in the Updates card (Cup running in server mode: cup serve).',
		docs: {
			'': 'Cup server (cup serve, port 8000): images with newer versions and bump kind (major, minor, patch, rebuilt) in the Updates card.'
		}
	},
	sensors: {
		name: 'Probes',
		help: 'Temperatures via Node Exporter.',
		docs: {
			'': 'CPU and disk temperatures via Node Exporter (see docs/sondes.md).',
			url: 'Node Exporter metrics URL, ending in /metrics.'
		}
	},
	sonarr: {
		help: 'TV series and upcoming episodes.',
		docs: { '': 'TV series, releases and calendar.' }
	},
	radarr: {
		help: 'Movies and upcoming releases.',
		docs: { '': 'Movies, releases and calendar.' }
	},
	lidarr: {
		help: 'Albums and upcoming releases.',
		docs: { '': 'Albums, releases and calendar.' }
	},
	overseerr: {
		help: 'Media requests: pending and recent in the Requests card, counts in Counters. API key: Settings › General.',
		docs: {
			'': 'Seerr, Overseerr or Jellyseerr (same API): Requests card (pending and recent, linking to each item) and request count in Counters.'
		}
	},
	audiobookshelf: {
		help: 'Audiobooks: library count, plus active listeners in Now Playing (requires an admin API key for active sessions).',
		docs: {
			'': 'Audiobooks: count in Counters; with an admin API key, active listening sessions in Now Playing (/api/users/online).'
		}
	},
	immich: {
		help: 'Photos, videos and storage used in Counters. Requires an admin API key with only the server.statistics permission.',
		docs: {
			'': 'Immich (port 2283): photos, videos and storage used in Counters. Server stats require an admin API key with only server.statistics.'
		}
	},
	nextcloud: {
		help: 'Files, active users and free space in Counters. Use the serverinfo app token (occ config:app:set serverinfo token --value …) or an admin account.',
		fields: {
			key: {
				label: 'serverinfo token',
				help: 'Created with occ config:app:set serverinfo token --value <token>. Safest option: read-only stats only.'
			},
			login: {
				label: 'Or credentials',
				help: 'Without token: admin user and app password. Format: user!password.'
			}
		},
		docs: {
			'': 'Nextcloud: files, active users today and free space in Counters, via the serverinfo app.',
			key: 'serverinfo token (NC-Token), set via occ config:app:set serverinfo token --value <token>: stats only.',
			login: 'Without token: admin user!password using an app password.'
		}
	},
	paperless: {
		help: 'Documents and inbox count in Counters. Use a user token (Profile › API Auth Token).',
		docs: {
			'': 'Paperless-ngx (port 8000): total documents and inbox items to triage in Counters. Use a user API token (Profile › API Auth Token).'
		}
	},
	prowlarr: {
		help: 'Indexers: health status, 7-day queries and grabs.',
		docs: {
			'': 'Prowlarr: each indexer, healthy or failing, with 7-day queries and grabs in the Indexers card; failing indexers raise an alert.'
		}
	},
	tautulli: {
		help: 'Active Plex streams and playback history.',
		docs: { '': 'Active Plex streams and playback history.' }
	},
	jellyfin: {
		help: 'Active streams and recently watched, combined with Plex in Now Playing. API key: Dashboard › API Keys.',
		docs: {
			'': 'Active Jellyfin streams and recently watched, combined with Plex in Now Playing. API key: Dashboard › API Keys.'
		}
	},
	emby: {
		help: 'Active streams and recently watched, combined with Plex and Jellyfin in Now Playing. API key: Settings › Advanced › API Keys.',
		docs: {
			'': 'Active Emby streams and recently watched, combined with Plex and Jellyfin in Now Playing. API key: Settings › Advanced › API Keys.'
		}
	},
	silo: {
		help: "Active streams and recently watched, combined with Plex, Jellyfin and Emby in Now Playing. Use Silo's own address, not its port for Jellyfin apps. An API key limited to the admin:monitor:read scope.",
		docs: {
			'': "Active Silo streams and recently watched, combined with Plex, Jellyfin and Emby in Now Playing. API key limited to the admin:monitor:read scope; Silo's own address (port 8090), not its port for Jellyfin apps."
		}
	},
	navidrome: {
		help: 'Currently playing music in Now Playing alongside movies and series. Any Navidrome account works (non-admin is fine).',
		docs: {
			'': 'Navidrome (port 4533): currently playing music via Subsonic API (getNowPlaying) in Now Playing. login: user!password (sent as salted token, never plaintext).'
		}
	},
	plex: {
		help: 'Active Plex streams and recently watched without Tautulli (if Tautulli is configured, it takes over).',
		fields: {
			key: {
				label: 'Plex token',
				help: 'X-Plex-Token: in Plex Web, click ⋯ on any item › Get Info › View XML; the token is at the end of the URL.'
			}
		},
		docs: {
			'': 'Active Plex streams and recently watched directly from Plex Media Server (port 32400) without Tautulli. Find X-Plex-Token via ⋯ › Get Info › View XML.'
		}
	},
	qbittorrent: {
		help: 'Active and stalled torrents.',
		docs: {
			'': 'Active and stalled torrents.',
			hideCategories:
				'Categories hidden from the completed list in Downloads (e.g. cross-seed). Configurable from the card. Omitted: all.',
			doneCount:
				'Number of recently completed items shown in Downloads (1 to 20). Configurable from the card. Default: 5.'
		}
	},
	transmission: {
		help: 'Active, stalled and completed torrents in the Downloads card.',
		fields: {
			login: { help: 'Only if Transmission requires auth. Format: user!password.' }
		},
		docs: {
			'': 'Transmission (port 9091): active, stalled and completed torrents in Downloads, plus stalled download alerts.',
			login: 'user!password, only if Transmission requires auth (rpc-authentication-required).',
			hideCategories:
				'Categories hidden from the completed list in Downloads (e.g. cross-seed). Configurable from the card. Omitted: all.',
			doneCount:
				'Number of recently completed items shown in Downloads (1 to 20). Configurable from the card. Default: 5.'
		}
	},
	deluge: {
		help: 'Active, stalled and completed torrents in Downloads. Uses the Web UI password.',
		fields: {
			key: { help: 'Deluge Web UI password (default: deluge).' }
		},
		docs: {
			'': 'Deluge Web UI (port 8112): active, stalled and completed torrents in Downloads, plus stalled download alerts.',
			key: 'Deluge Web UI password.',
			hideCategories:
				'Categories hidden from the completed list in Downloads (e.g. cross-seed). Configurable from the card. Omitted: all.',
			doneCount:
				'Number of recently completed items shown in Downloads (1 to 20). Configurable from the card. Default: 5.'
		}
	},
	sabnzbd: {
		help: 'Usenet: active, failed and completed downloads in the Downloads card. API key: Config › General.',
		docs: {
			'': 'SABnzbd (Usenet, port 8080): current download and speed, failures and recently completed items in Downloads. API key: Config › General.',
			hideCategories:
				'Categories hidden from the completed list in Downloads. Configurable from the card. Omitted: all.',
			doneCount:
				'Number of recently completed items shown in Downloads (1 to 20). Configurable from the card. Default: 5.'
		}
	},
	nzbget: {
		help: 'Usenet: active, failed and completed downloads in the Downloads card.',
		fields: {
			login: {
				help: 'Web UI credentials (ControlUsername, ControlPassword). Format: user!password.'
			}
		},
		docs: {
			'': 'NZBGet (Usenet, port 6789): current download and speed, failures and recently completed items in Downloads.',
			login: 'Web UI user!password (ControlUsername, ControlPassword).',
			hideCategories:
				'Categories hidden from the completed list in Downloads. Configurable from the card. Omitted: all.',
			doneCount:
				'Number of recently completed items shown in Downloads (1 to 20). Configurable from the card. Default: 5.'
		}
	},
	cloudflare: {
		help: 'Tunnel and route status. A read-only token is enough.',
		fields: {
			account: { label: 'Account ID' },
			tunnel: { label: 'Tunnel ID' }
		},
		docs: {
			'': 'Tunnel and route status. A read-only token is enough.',
			account: 'Cloudflare account ID, referenced in .env.',
			tunnel: 'Tunnel ID, referenced in .env.'
		}
	},
	tailscale: {
		help: 'Tailscale network devices (online/offline) and expiring keys. Uses an API key (tskey-api-…) via the Tailscale API.',
		fields: {
			tailnet: {
				label: 'Tailnet',
				help: 'Tailnet name, only if the key spans multiple tailnets; defaults to the key’s tailnet.'
			}
		},
		docs: {
			'': 'Tailscale via api.tailscale.com: devices online/offline, last seen, and alert when a key expires in under 7 days. API key created in Settings › Keys (valid up to 90 days).',
			tailnet: 'Tailnet name, only if the key sees multiple. Omitted: key default.'
		}
	},
	headscale: {
		help: 'Headscale network devices (online/offline) and expiring keys. Uses an API key (headscale apikeys create).',
		docs: {
			'': 'Headscale: devices online/offline, last seen, and alert when a key expires in under 7 days in Remote Access. Key created via headscale apikeys create.'
		}
	},
	freebox: {
		help: 'Freebox router: line status, live speed vs. subscription capacity, connected devices, Wi-Fi, temperature. One-time pairing validated on the Freebox screen.',
		fields: {
			url: { help: 'From LAN: http://mafreebox.freebox.fr, or the router’s IP address.' },
			key: {
				label: 'App token',
				help: 'Click PAIR to request a token from the box, confirm ✓ on its screen, then SAVE. In Freebox OS (Settings › Access Management › Applications), revoke all permissions: reading needs none.'
			}
		},
		docs: {
			'': 'Freebox: Router card polls line (/connection), LAN devices, Wi-Fi and hardware every 10s. key: paired app token (PAIR in settings); revoke all permissions in Freebox OS. Line down: critical alert. Measured throughput for Flow: router.down and router.up.'
		}
	},
	opnsense: {
		help: 'Line status, throughput, LAN devices, VPN tunnels (WireGuard, OpenVPN, IPsec), system services and temperature in the Router card. API key (System › Access › Users) with read-only diagnostics, gateways, services and VPN permissions.',
		fields: {
			key: { label: 'Key' },
			secret: { label: 'Secret' },
			watch: {
				label: 'Watched services or VPNs',
				help: 'Only these system services or VPN tunnels raise an alert if stopped (by name or ID).'
			}
		},
		docs: {
			'': 'OPNsense in the Router card: line (gateways), throughput (WAN interface counters), devices (ARP table), VPN tunnels (WireGuard, OpenVPN, IPsec), system services and temperature. Line down: critical alert.',
			key: 'API key created with its secret under System › Access › Users.',
			secret: 'API key secret.',
			watch:
				'System services or VPN tunnels monitored for alerts (e.g. [unbound, wireguard, wg0]). Omitted: displayed in the Router card without automatic alerts.'
		}
	},
	unifi: {
		help: 'Line status, throughput, connected devices and Wi-Fi in the Router card. Requires a UniFi OS console (UDM, UCG, Cloud Key) and a local API key (Settings › Control Plane › Integrations).',
		fields: {
			url: { label: 'Console URL' },
			site: { label: 'Site', help: 'Short site ID; defaults to default.' }
		},
		docs: {
			'': 'UniFi OS console in the Router card: line, throughput, connected devices (including Wi-Fi), gateway. Line down: critical alert. Local API key under Settings › Control Plane › Integrations.',
			site: 'Short UniFi site ID from its web UI URL. Omitted: default.'
		}
	},
	openwrt: {
		help: 'Line status, throughput, DHCP leases, Wi-Fi and router info in the Router card via ubus (uhttpd-mod-ubus and luci-mod-rpc). Uses an rpcd account: root or read-only.',
		fields: {
			login: { help: 'rpcd account (root or read-only). Format: user!password.' }
		},
		docs: {
			'': 'OpenWrt in the Router card via /ubus: WAN interface, throughput, DHCP leases, Wi-Fi, model and uptime. Line down: critical alert.',
			login: 'user!password of an rpcd account: root or read-only (/etc/config/rpcd ACLs).'
		}
	},
	snmp: {
		name: 'Switch (SNMP)',
		help: 'Read-only ports, speed, throughput, errors and PoE over SNMP (v2c or v3): Cisco, Omada switches, MikroTik and any IF-MIB device.',
		fields: {
			host: {
				label: 'Switch host',
				help: 'IP or hostname, UDP port 161 by default (without http://).'
			},
			version: {
				label: 'SNMP version',
				choices: [
					['2c', 'SNMPv2c'],
					['3', 'SNMPv3']
				]
			},
			community: {
				label: 'Read-only community',
				help: 'Read-only community string configured on the switch (often public; a dedicated string is safer).'
			},
			user: { label: 'SNMPv3 user' },
			level: {
				label: 'Security level',
				choices: [
					['authPriv', 'authPriv (authenticated & encrypted)'],
					['authNoPriv', 'authNoPriv (authenticated)'],
					['noAuthNoPriv', 'noAuthNoPriv (no keys)']
				]
			},
			authProtocol: {
				label: 'Auth protocol',
				choices: [
					['sha256', 'SHA-256'],
					['sha', 'SHA-1'],
					['sha512', 'SHA-512'],
					['sha384', 'SHA-384'],
					['sha224', 'SHA-224'],
					['md5', 'MD5']
				]
			},
			authKey: { label: 'Auth password' },
			privProtocol: {
				label: 'Privacy protocol',
				choices: [
					['aes', 'AES-128'],
					['aes256b', 'AES-256 (Blumenthal)'],
					['aes256r', 'AES-256 (Reeder)'],
					['des', 'DES']
				]
			},
			privKey: { label: 'Privacy password' },
			watch: {
				label: 'Watched ports',
				help: 'Only these ports raise an alert when down. Also configurable from the Switch card gear menu.'
			},
			allPorts: { label: 'Include virtual interfaces (VLAN, loopback, bridge…)' }
		},
		docs: {
			'': 'Read-only SNMP switch or network device (v2c or v3): ports, speed, throughput, errors (IF-MIB) and PoE (RFC 3621).',
			host: 'Switch address: host or host:port (UDP 161 by default), without http://.',
			version: 'SNMP version: 2c (default) or 3.',
			community: 'Read-only SNMPv2c community string stored in .env (${SNMP_COMMUNITY}).',
			user: 'SNMPv3 USM username.',
			level: 'SNMPv3 security level: authPriv (default), authNoPriv or noAuthNoPriv.',
			authProtocol:
				'SNMPv3 authentication algorithm: sha256 (default), sha, sha512, sha384, sha224 or md5.',
			authKey: 'SNMPv3 authentication password stored in .env (${SNMP_AUTH_KEY}).',
			privProtocol: 'SNMPv3 encryption algorithm: aes (default), aes256b, aes256r or des.',
			privKey: 'SNMPv3 encryption password stored in .env (${SNMP_PRIV_KEY}).',
			watch:
				'Critical ports that raise an alert when down (port name or alias). Empty ports never alert.',
			allPorts:
				'Include virtual interfaces (VLAN, loopback, bridge) alongside physical ports. Default: false.'
		}
	},
	adguard: {
		help: 'DNS queries and blocked requests.',
		docs: { '': 'DNS queries and blocked requests.' }
	},
	pihole: {
		help: 'DNS queries and blocked requests, combined with AdGuard in the Network card. Pi-hole 6: app password under Settings › API.',
		fields: {
			key: { label: 'App password' }
		},
		docs: {
			'': 'Pi-hole 6 DNS queries and blocks, combined with AdGuard. key: app password (Settings › API).'
		}
	},
	technitium: {
		help: '24h DNS queries and blocks, combined with AdGuard and Pi-hole in the Network card. API token: user menu › Create API Token.',
		docs: {
			'': 'Technitium DNS Server (port 5380): 24h queries, blocks and blocking status, combined with AdGuard and Pi-hole. key: API token (preferably read-only user).'
		}
	},
	caddy: {
		help: 'Throughput per service. Use its metrics endpoint, never its admin API.',
		fields: {
			caddyfile: { label: 'Caddyfile path (optional)' }
		},
		docs: {
			'': 'Throughput per service via Caddy’s metrics endpoint (with per_host), never its admin API.',
			url: 'Caddy metrics URL, ending in /metrics.',
			caddyfile:
				'Path to a read-only mounted Caddyfile (relative to the config folder) to map each host to its upstream in the impact chain.'
		}
	},
	crowdsec: {
		help: 'Banned IPs and triggering scenario in the Security card. A read-only bouncer key is enough: cscli bouncers add preemdesk.',
		fields: {
			url: { label: 'Local API URL' },
			key: { label: 'Bouncer key' }
		},
		docs: {
			'': 'CrowdSec: local API decisions (port 8080, /v1/decisions) from local scenarios and cscli (excluding community blocklist), shown in the Security card. key: read-only bouncer key (cscli bouncers add preemdesk).'
		}
	},
	npm: {
		help: 'HTTPS proxy hosts in the Certificates card. A user with “view” permission on proxy hosts is enough.',
		fields: {
			url: { label: 'Web UI URL' },
			login: { help: 'Format: user!password. Username is the account email address.' }
		},
		docs: {
			'': 'Nginx Proxy Manager (UI, port 81): active proxy hosts with certificates, checked by the Certificates card. login: email!password of a view-only user.'
		}
	},
	traefik: {
		help: 'TLS routers in the Certificates card. Uses its API (api.insecure, or api@internal behind basic auth).',
		fields: {
			url: { label: 'API URL' },
			login: { help: 'Format: user!password. Only if the API is behind basic auth.' }
		},
		docs: {
			'': 'Traefik: hosts from TLS HTTP routers (Host(...) rules) read via /api/http/routers and checked by the Certificates card. login: user!password if behind basic auth.'
		}
	},
	nut: {
		name: 'UPS (NUT)',
		help: 'Battery, runtime, power draw and outages via NUT (Synology, QNAP, TrueNAS, OPNsense, or Debian/Proxmox nut package). No credentials: just allow Preemdesk’s IP on port 3493.',
		fields: {
			host: { label: 'NUT server' },
			ups: {
				label: 'UPS name',
				help: 'Empty: all UPS units on this server. Otherwise its NUT name (run upsc -l on the NUT host).'
			}
		},
		docs: {
			'': 'UPS units via a NUT server (Synology, QNAP, TrueNAS, OPNsense, Debian/Proxmox nut package). Power loss and low battery raise critical alerts.',
			host: 'NUT server: host or host:port (default 3493), without http://. No credentials.',
			ups: 'UPS name in NUT (from upsc -l on the NUT host). Omitted: all units on the server.'
		}
	},
	apcupsd: {
		name: 'UPS (apcupsd)',
		help: 'Battery, runtime, power draw and outages for an APC UPS via apcupsd (Unraid Settings › UPS, or apcupsd package). No credentials: NETSERVER must listen beyond 127.0.0.1 on port 3551.',
		fields: {
			host: { label: 'apcupsd server' }
		},
		docs: {
			'': 'APC UPS via apcupsd (Unraid or apcupsd package) in the UPS card. Power loss and low battery raise critical alerts. Network server (NETSERVER on) must listen on a reachable address (NISIP 0.0.0.0).',
			host: 'apcupsd server: host or host:port (default 3551), without http://. No credentials.'
		}
	},
	frigate: {
		help: 'Cameras and detections.',
		fields: {
			login: {
				help: 'For Frigate’s authenticated port (8971). Format: user!password. Leave empty for internal port 5000 (no auth); prefer a viewer-role user.'
			},
			insecure: { help: 'Frigate port 8971 often serves a self-signed certificate.' },
			ptz: {
				label: 'Control cameras (PTZ)',
				help: 'Directional pad and saved presets in the expanded camera view, LAN only. On port 8971, requires a Frigate account with PTZ permission.'
			}
		},
		docs: {
			'': 'Cameras and detections. Snapshots and live feeds are proxied by Preemdesk, never exposed directly.',
			login:
				'Credentials for Frigate’s authenticated port (8971) in user!password format via ${FRIGATE_LOGIN}. Omitted: internal port 5000.',
			insecure: 'Accept Frigate port 8971’s self-signed certificate.',
			ptz: 'true: show directional pad and saved presets for ONVIF PTZ cameras in expanded view. LAN only, disabled by PREEMDESK_READONLY.'
		}
	},
	homeassistant: {
		help: 'Home at a glance: lights on, doors/windows, motion, presence, and entities selected in the Home card.',
		fields: {
			key: {
				label: 'Long-lived token',
				help: 'Created in Home Assistant under Profile › Security › Long-Lived Access Tokens. Tokens are not read-only: create it on a dedicated non-admin user.'
			}
		},
		docs: {
			'': 'Home Assistant: the Home card polls /api/states (read-only) every 30s. key: long-lived token from a dedicated non-admin user. Without options.entities, shows the summary only.'
		}
	},
	weather: {
		name: 'Weather',
		help: 'Current weather, next hours and 5-day forecast via Open-Meteo: free, no key or account needed. Just enter a city.',
		fields: {
			city: {
				label: 'City',
				help: 'City name. If ambiguous, set lat and lon in YAML instead.'
			}
		},
		docs: {
			'': 'Weather via Open-Meteo (no API key): polled server-side, nothing sent from the browser. Provide city or coordinates (lat, lon); optional name for display.',
			city: 'City name, geocoded once by Open-Meteo.',
			lat: 'Latitude in decimal degrees (45.76). Used with lon instead of city.',
			lon: 'Longitude in decimal degrees (4.84). Used with lat instead of city.',
			name: 'Display name on the card. Defaults to the matched city name.'
		}
	},
	facts: {
		name: 'Culture (Wikipedia)',
		help: 'The CULTURE card: today’s “Did you know” facts and what happened on this day, from Wikipedia. No key or account needed.',
		fields: { lang: { label: 'Language of the facts', help: 'Empty: the interface language.' } },
		docs: {
			'': 'Today’s facts and “on this day”, read from Wikipedia by the server, no key needed (Culture card).',
			lang: 'fr or en: the Wikipedia to read. Omitted: the interface language.'
		}
	},
	gallery: {
		name: 'Picture gallery',
		help: 'The GALLERY card: Wallhaven or NASA’s picture of the day (no key), a folder on the server, or photos from Immich. One source per gallery. Pictures go through Preemdesk.',
		fields: {
			from: { label: 'Origin' },
			query: {
				label: 'Search',
				help: 'What you would type on Wallhaven: synthwave, outrun, city… Safe-for-work pictures only.'
			},
			dir: {
				label: 'Folder',
				help: 'A folder of JPEG, PNG or WebP pictures the container can see, without its subfolders. A relative path starts from the config folder.'
			},
			url: { label: 'Address' },
			key: { label: 'API key', help: 'Only the asset.read and asset.view permissions.' },
			album: {
				label: 'Album',
				help: 'The identifier at the end of the album address. Empty: all photos.'
			},
			insecure: { label: 'Accept a self-signed certificate' }
		},
		docs: {
			'': 'Pictures for the Gallery card, relayed by the server. Several galleries: one source each (nasa: { kind: gallery, from: nasa }).',
			from: 'wallhaven (default), nasa (the astronomy picture of the day and its text), folder (a folder on the server) or immich. folder and immich are only shown on the local network.',
			query: 'Wallhaven: the search, cyberpunk by default. Safe-for-work pictures only.',
			dir: 'folder: the folder of pictures, gallery/ next to the config by default.',
			url: 'immich: the server address.',
			key: 'immich: an API key with asset.read and asset.view, in .env.',
			album: 'immich: the identifier of an album; omitted, all photos.',
			insecure: 'immich: accept a self-signed certificate.'
		}
	},
	miniflux: {
		help: 'Unread articles in the NET//FEED ticker. API token: Settings › API Keys.',
		docs: {
			'': 'Miniflux: unread articles scroll in the NET//FEED ticker, interleaved per feed with feeds:. API token: Settings › API Keys.'
		}
	},
	freshrss: {
		help: 'Unread articles in the NET//FEED ticker via FreshRSS’s Google Reader API (enable in Administration › Authentication, then set an API password in Profile).',
		fields: {
			login: {
				help: 'Username and API password (not login password). Format: user!password.'
			}
		},
		docs: {
			'': 'FreshRSS: unread articles scroll in the NET//FEED ticker via its Google Reader API (Administration › Authentication › allow API access).',
			login:
				'user!password using the user’s API password (Profile › API Management), not login password.'
		}
	},
	api: {
		name: 'API (custom card)',
		help: 'Any JSON API for services without a dedicated integration: the API card displays selected fields as numbers or a list. One source per URL.',
		fields: {
			url: { label: 'JSON response URL' },
			header: {
				label: 'Auth header',
				help: 'Header name if required: defaults to Authorization (or X-Api-Key, X-Auth-Token…).'
			},
			key: {
				label: 'Header value',
				help: 'Exact value expected by the service: “Bearer abc…”, “token abc…”, or the raw key.'
			}
		},
		docs: {
			'': 'Any JSON API polled server-side: an API card displays selected fields (card gear › FIELDS, behind admin password). Declare multiple instances under custom names: gitea: { kind: api, url: … }.',
			header: 'Auth header name: Authorization by default, or X-Api-Key, X-Auth-Token…',
			key: 'Auth header value, referenced via ${…} in .env: “Bearer abc…”, “token abc…” or raw key.'
		}
	},
	llm: {
		name: 'AI Model (OpenAI or Anthropic)',
		help: 'Model powering the assistant: reads Preemdesk via read-only tools and replies in-app, on Telegram or on Discord. Shared data depends on assistant.level.',
		fields: {
			url: {
				label: 'API URL',
				help: 'Base URL before /chat/completions (or /messages). Gemini: https://generativelanguage.googleapis.com/v1beta/openai; Ollama: http://ollama:11434/v1; llama.cpp: http://host:8080/v1; Anthropic: https://api.anthropic.com/v1.'
			},
			format: {
				label: 'API format',
				help: 'OpenAI: /chat/completions, supported by most providers and local models. Anthropic: /messages (Claude).',
				choices: [
					['openai', 'OpenAI'],
					['anthropic', 'Anthropic']
				]
			},
			key: { help: 'Leave empty for a local model that needs no key.' },
			model: {
				label: 'Model',
				help: 'Exact provider model name: google/gemini-2.5-flash on OpenRouter, gemini-2.5-flash on Gemini, claude-sonnet-5-5 on Anthropic, or locally preemdesk-assistant-3b (GGUF: hf.co/Carkhass/preemdesk-assistant-3b-GGUF:Q4_K_M). Must support tool calling (verified by TEST).'
			},
			effort: {
				label: 'Reasoning effort',
				help: 'Higher effort gives more reliable answers but is slower and uses more tokens. Each model supports a subset of values (verified by TEST).',
				choices: [
					['none', 'none'],
					['minimal', 'minimal'],
					['low', 'low'],
					['medium', 'medium'],
					['high', 'high'],
					['xhigh', 'very high'],
					['max', 'maximum']
				]
			}
		},
		docs: {
			'': 'Assistant LLM using OpenAI (/chat/completions: OpenRouter, OpenAI, Gemini, Mistral, Ollama, vLLM…) or Anthropic (/messages) API format. The assistant uses the first configured llm source.',
			format:
				'openai (default): /chat/completions; anthropic: /messages (Claude API, https://api.anthropic.com/v1).',
			model: 'Model identifier at the provider; must support tool calling.',
			effort:
				'Reasoning effort: none, minimal, low, medium or high for OpenAI (reasoning_effort); low, medium, high, xhigh or max for Anthropic (output_config.effort); omitted: model default. Verified by TEST.'
		}
	},
	ical: {
		name: 'Calendar (iCal)',
		help: 'Calendar events shown in the Calendar card alongside releases. Use the iCal URL (Google: “Secret address in iCal format”; Nextcloud: export link); stored in .env as it often contains a secret. One source per calendar.',
		fields: {
			url: { label: 'iCal URL', help: 'In https:// or webcal:// format.' }
		},
		docs: {
			'': 'An iCal calendar in the Calendar card: events for the next 60 days, with time next to the calendar name. Multiple calendars: one source each (personal: { kind: ical, url: … }). Supports simple recurrences (daily, weekly, monthly, yearly).',
			url: 'Calendar iCal URL, often secret: store in .env (url: "${ICAL_URL}"). webcal:// is read as https://.'
		}
	},
	'speedtest-tracker': {
		help: 'Internet speed tested periodically by Speedtest Tracker: the Speed card displays its latest results.',
		fields: {
			key: {
				help: 'Created in Speedtest Tracker under /admin/api-tokens with only the “Read Results” permission.'
			}
		},
		docs: {
			'': 'Speedtest Tracker: the SPEED card reads its last 30 successful tests (/api/v1/results) at most every 5 minutes. key: read-only API token (“Read Results”). Used when speedtest: is not set in YAML.'
		}
	},
	myspeed: {
		help: 'Internet speed tested periodically by MySpeed: the Speed card displays its latest results.',
		fields: {
			password: { help: 'Only if MySpeed requires a password to view results.' }
		},
		docs: {
			'': 'MySpeed: the SPEED card reads its last 30 successful tests (/api/speedtests) at most every 5 minutes. Used when speedtest: is not set in YAML.',
			password:
				'MySpeed password, only if required to view results; store in .env: "${MYSPEED_PASSWORD}".'
		}
	},
	shelly: {
		help: 'Shelly smart plugs and power meters (Gen1 / Gen2 / Gen3) on the local network: live watts, voltage and cumulative energy for the Energy card.',
		fields: {
			key: {
				label: 'Password (optional)',
				help: 'Only needed if the Shelly local UI is password-protected (Gen1 Basic auth).'
			}
		},
		docs: {
			'': 'Shelly plug or meter (Gen1 /status, Gen2/Gen3 /rpc/Shelly.GetStatus) for the Energy card.',
			url: 'Local Shelly device URL (http://IP).',
			key: 'Optional password on Gen1 (Basic auth, admin user).'
		}
	},
	bambulab: {
		name: 'Bambu Lab (LAN MQTT)',
		help: 'Bambu Lab 3D printer telemetry on local LAN (TLS MQTT port 8883): job progress, layers, temps and AMS spools.',
		fields: {
			host: { label: 'Printer IP address' },
			serial: { label: 'Serial number' },
			key: { label: 'LAN access code' }
		},
		docs: {
			'': 'Bambu Lab LAN MQTT (port 8883): reads print state, layers, temperatures and AMS filament trays directly.',
			host: 'Printer LAN IPv4 address.',
			serial: '15-character printer serial number shown on the LCD screen.',
			key: '8-character LAN Only access code.'
		}
	},
	moonraker: {
		name: 'Klipper (Moonraker)',
		help: '3D printer running Klipper / Mainsail / Fluidd via Moonraker API: progress, temperatures and webcam snapshot.',
		fields: {
			url: { label: 'Moonraker URL' },
			key: { label: 'API key (optional)' }
		},
		docs: {
			'': 'Moonraker (Klipper, port 7125): job state, progress, temperatures and optional webcam preview.',
			url: 'Moonraker HTTP URL (port 7125 by default, or Mainsail / Fluidd proxy).',
			key: 'Optional X-Api-Key if Preemdesk is not listed under trusted_clients.'
		}
	},
	octoprint: {
		name: 'OctoPrint',
		help: 'OctoPrint 3D printer control server: job progress, ETA, nozzle/bed temperatures and webcam.',
		fields: {
			url: { label: 'OctoPrint URL' },
			key: { label: 'API key' }
		},
		docs: {
			'': 'OctoPrint REST API: /api/job, /api/printer and optional webcam snapshot.',
			key: 'OctoPrint Application Key.'
		}
	},
	pikvm: {
		name: 'PiKVM',
		help: 'PiKVM IP-KVM: ATX power state, HDMI signal, mounted ISO image, video snapshot and admin-gated ATX actions.',
		fields: {
			url: { label: 'PiKVM URL' },
			login: { label: 'Credentials' }
		},
		docs: {
			'': 'PiKVM REST API: ATX status, HDMI streamer, MSD virtual image and console link.',
			login: 'PiKVM credentials in user!password format.',
			insecure: 'Accept PiKVM self-signed HTTPS certificate.'
		}
	},
	jetkvm: {
		name: 'JetKVM / NanoKVM',
		help: 'JetKVM or NanoKVM IP-KVM: online status, video capture and direct console opening.',
		fields: {
			url: { label: 'KVM URL' },
			key: { label: 'Access token (optional)' }
		},
		docs: {
			'': 'JetKVM / NanoKVM: device status, HDMI resolution and console access.',
			key: 'Optional Bearer token for protected NanoKVM / JetKVM instances.'
		}
	},
	backrest: {
		name: 'Backrest (Restic)',
		help: 'Restic web UI: backup plan status, latest snapshot per plan, repository size and recent errors.',
		fields: {
			url: { label: 'URL' },
			login: { label: 'Credentials' }
		},
		docs: {
			'': 'Backrest (Restic, port 9898): plans, latest snapshots, storage size and errors in the Backups card.',
			login: 'Optional HTTP Basic credentials in user!password format.'
		}
	},
	kopia: {
		name: 'Kopia Server',
		help: 'Kopia backups: age of latest snapshot per source, total size and task errors.',
		fields: {
			url: { label: 'URL' },
			login: { label: 'Credentials' }
		},
		docs: {
			'': 'Kopia Server (port 51515): tracked sources, latest snapshots and errors in the Backups card.',
			login: 'Kopia server credentials in user!password format.'
		}
	},
	borgmatic: {
		name: 'Borgmatic',
		help: 'Borgmatic backups via JSON endpoint or Prometheus exporter (`/metrics`): last backup age, dedup size and errors.',
		fields: {
			url: { label: 'Metrics or API URL' },
			key: { label: 'Bearer token (optional)' }
		},
		docs: {
			'': 'Borgmatic: reads either a Prometheus `/metrics` exporter or JSON repositories status.',
			key: 'Optional Bearer token.'
		}
	},
	duplicati: {
		name: 'Duplicati',
		help: 'Duplicati backup jobs: age of last run, destination size and reported errors.',
		fields: {
			url: { label: 'URL' },
			key: { label: 'Password or token' }
		},
		docs: {
			'': 'Duplicati (port 8200): backup jobs, last run age, size and status in the Backups card.',
			key: 'Duplicati web UI password or Bearer token.'
		}
	},
	syncthing: {
		name: 'Syncthing',
		help: 'Synchronized folders, sync percentage, online peers, conflicts and live rates in the Files // Sync & S3 card.',
		fields: {
			url: { label: 'URL' },
			key: { label: 'API key' }
		},
		docs: {
			'': 'Syncthing (port 8384): folders, sync status, conflicts and peer count.',
			key: 'Syncthing X-API-Key.'
		}
	},
	minio: {
		name: 'MinIO / Garage S3',
		help: 'S3 object storage (MinIO or Garage): node/drive health, quota usage and buckets in the Files // Sync & S3 card.',
		fields: {
			url: { label: 'S3 or Admin URL' },
			key: { label: 'Metrics / Admin Bearer token (optional)' }
		},
		docs: {
			'': 'MinIO (`/minio/v2/metrics/cluster`) or Garage Admin (`/v1/status` + `/v1/bucket?list`).',
			key: 'Optional Bearer token for protected MinIO metrics or Garage Admin API.'
		}
	},
	gitlab: {
		name: 'GitLab CI',
		help: 'Recent CI/CD pipelines, runner status and 24h failures in the Automations // CI card.',
		fields: {
			url: { label: 'GitLab URL' },
			key: { label: 'API token' }
		},
		docs: {
			'': 'GitLab CI: recent pipelines across accessible projects and runner online counts.',
			key: 'GitLab Personal Access Token with read_api scope.'
		}
	},
	github: {
		name: 'GitHub',
		help: 'Actions, Pull Requests, recent commits, commit activity and 14-day traffic for your GitHub repositories in the Git card.',
		fields: {
			repos: {
				label: 'Repositories',
				help: 'Repositories in owner/name format, comma-separated (up to 20).'
			},
			key: {
				label: 'API token',
				help: 'Optional (60 req/h without a token, 5,000 req/h with one). Read-only fine-grained PAT: Metadata, Contents, Actions, Pull requests. Optional "Administration: read" permission for 14-day traffic.'
			}
		},
		docs: {
			'': 'GitHub (api.github.com): Actions, Pull Requests, commits, activity and 14-day traffic in the Git card.',
			repos: 'List of repositories in owner/name format (1 to 20 repositories).',
			key: 'Optional read-only fine-grained PAT stored in .env (${GITHUB_TOKEN}). Without token: 60 req/h; optional "Administration: read" for 14-day traffic.'
		}
	},
	woodpecker: {
		name: 'Woodpecker CI',
		help: 'Recent Woodpecker CI pipelines and 24h failures in the Automations // CI card.',
		fields: {
			url: { label: 'Woodpecker URL' },
			key: { label: 'API token' }
		},
		docs: {
			'': 'Woodpecker CI: active repositories and latest pipeline runs.',
			key: 'Woodpecker personal Bearer token.'
		}
	},
	n8n: {
		name: 'n8n',
		help: 'Active workflows, recent executions and 24h failures in the Automations // CI card.',
		fields: {
			url: { label: 'n8n URL' },
			key: { label: 'API key' }
		},
		docs: {
			'': 'n8n (port 5678): active workflows and latest execution status.',
			key: 'n8n X-N8N-API-KEY.'
		}
	},
	ollama: {
		name: 'Ollama / Open WebUI',
		help: 'Models currently loaded in VRAM, GPU allocation, active context length and installed models in the AI card (Local tab).',
		fields: {
			url: { label: 'Ollama or Open WebUI URL' },
			key: { label: 'Bearer token (optional)' },
			vramGb: { label: 'Total GPU VRAM (GB, optional)' }
		},
		docs: {
			'': 'Ollama (:11434) or Open WebUI: models loaded in GPU memory (/api/ps) and available models (/api/tags).',
			vramGb: 'Total GPU VRAM capacity in GB to scale the usage bar.'
		}
	},
	incus: {
		name: 'Incus / LXD',
		help: 'Incus / LXD hypervisor (port 8443): host metrics, containers/VMs in Guests and storage pools in Storage.',
		fields: {
			url: { label: 'URL' },
			key: { label: 'TLS / Bearer token (optional)' }
		},
		docs: {
			'': 'Incus / LXD (/1.0): host overview, instances and storage pools.',
			key: 'Optional Bearer token when behind an authenticating proxy.'
		}
	},
	xcpng: {
		name: 'XCP-ng (Xen Orchestra)',
		help: 'XCP-ng pool via Xen Orchestra REST API: hosts, VMs and storage repositories.',
		fields: {
			url: { label: 'Xen Orchestra URL' },
			key: { label: 'XO API token' }
		},
		docs: {
			'': 'XCP-ng via Xen Orchestra (/rest/v0): pool host, VMs and storage repositories.',
			key: 'Xen Orchestra authenticationToken.'
		}
	},
	pfsense: {
		name: 'pfSense',
		help: 'pfSense router with pfSense-pkg-RESTAPI v2: WAN link state, traffic rates, gateways and ARP devices.',
		fields: {
			url: { label: 'URL' },
			key: { label: 'API key (X-API-Key)' }
		},
		docs: {
			'': 'pfSense REST API v2: gateway state, WAN byte counters and ARP table in the Box card.',
			key: 'pfSense RESTAPI v2 X-API-Key.'
		}
	},
	mikrotik: {
		name: 'MikroTik (RouterOS)',
		help: 'MikroTik RouterOS 7+ router via REST API (`/rest/`): WAN state, Rx/Tx throughput, DHCP leases and WireGuard peers.',
		fields: {
			url: { label: 'URL' },
			login: { label: 'Credentials' }
		},
		docs: {
			'': 'MikroTik RouterOS 7 (`/rest/`): WAN counters, DHCP leases and WireGuard peers in Box and LAN.',
			login: 'Read-only RouterOS credentials in user!password format.'
		}
	},
	wgeasy: {
		name: 'WireGuard (wg-easy)',
		help: 'WireGuard clients, their IP address and latest handshake, in the Remote Access card. wg-easy 13 or 14: v15, whose API changed, is not read.',
		fields: {
			url: { label: 'wg-easy URL' },
			key: { label: 'Password' }
		},
		docs: {
			'': 'wg-easy 13 or 14 (port 51821): WireGuard clients, online state (recent handshake) and IP addresses in the Remote Access card.',
			key: 'wg-easy web interface password.'
		}
	}
};
