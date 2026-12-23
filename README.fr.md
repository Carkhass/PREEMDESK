# PREEMDESK

> *a preem dashboard for your homelab, choom.*

🌐 **[preemdesk.com/fr](https://preemdesk.com/fr/)** · 🇫🇷 **Français** · 🇬🇧 [Read in English](README.md)

Un tableau de bord pour homelab, au style cyberpunk et synthwave assumé : beau à garder à l'écran, branché sur
l'état réel de tes machines, et modulaire de bout en bout. Toute la configuration tient dans un fichier YAML, que
l'interface sait aussi écrire pour toi en conservant tes commentaires.

![Le desk principal sur la démo](docs/captures/desk-fr.png)

## Pourquoi Preemdesk

Pas une grille de liens de plus. Cinq idées réunies dans un seul conteneur :

- **Une identité visuelle** : cinq thèmes + couleur personnalisée, fonds OLED/CRT/rétro ou image personnalisée, cartes
  en verre ou holographiques, et un sound design HUD optionnel (Web Audio). Un mode léger coupe tout le mouvement pour
  une petite machine, sans couper les données.
- **Une observabilité causale** : courbes, débits mesurés sur les chemins du réseau, journal en direct, caméras, lecture
  en cours, **corrélation de pannes** (*« gluetun tombé, 3 services touchés »*) et **Boîte noire** automatique qui fige
  les mesures d'avant la panne, les codes de sortie, les logs masqués et les changements des 7 derniers jours.
- **Des alertes utiles et des bilans** : un torrent bloqué, un disque qui chauffe, une clé qui expire, un certificat
  dont le renouvellement a échoué. Une panne ne déclenche qu'une seule alerte, pas dix ; les notifications partent vers
  Discord, Telegram, ntfy, Gotify ou un webhook, même page fermée, accompagnées de bilans périodiques.
- **Une édition visuelle, un seul YAML** : tu poses, déplaces, redimensionnes et verrouilles les cartes sur un plateau
  (une disposition par desk et par taille d'écran), ou tu utilises le desk **POULS** en étiquettes avec son biomoniteur.
  Le YAML reste la seule source de vérité, réécrit en gardant tes commentaires, et les secrets restent dans `.env`.
- **Assistant IA & serveur MCP respectueux de ta vie privée (optionnel)** : diagnostic en lecture seule avec
  pseudonymisation réversible (`HÔTE-1`, `DOMAINE-1`, secrets de `.env` masqués), plafond quotidien de jetons, chat
  intégré, bots Telegram/Discord sortants (aucun port ouvert), et serveur MCP HTTP local (`/mcp`) pour Claude Code,
  Gemini CLI, VS Code ou Cursor.

![Vue POULS avec Biomoniteur en direct](docs/captures/pulse-fr.png)
▶ **[Voir le trailer officiel sur YouTube](https://youtu.be/-5SK21BocEE)** — biomoniteur POULS, topologie PCB, éditeur visuel, navigateur multi-onglets et Boîte noire en action.

## Ce qu'il sait faire

La liste complète, une centaine de fonctions rangées par thème, est dans
[docs/guide.md](docs/guide.md#fonctions-pratiques). Les points forts :

**Prendre en main.** Au premier lancement, un écran d'accueil épuré (aucune donnée inventée) te mène à `/settings`, où
tu crées ton mot de passe admin avec le code à usage unique du journal du conteneur. Tu ajoutes tes API et services
depuis les réglages : ils sont testés avant l'enregistrement et leurs clés sont stockées dans `.env`. Le tableau de bord
n'affiche ensuite que ce que tu as configuré : **POULS** se remplit avec tes sources, et un **DESK 1** vide t'accompagne
pas à pas pour poser ta première carte. Un import depuis Homepage reprend `services.yaml` et `bookmarks.yaml`. Chaque écriture du YAML est
sauvegardée, et l'éditeur intégré complète et explique chaque clé (avec schéma JSON pour VS Code).

**Au quotidien.** Navigue entre plusieurs desks aux flèches ou d'un glissement du doigt ; lance une recherche (`/`)
pour ouvrir un service ou chercher sur le web ; ouvre tes services dans un navigateur intégré multi-onglets persistant,
réductible dans un dock en bas à droite sans perdre ta session ; active le mode kiosque sur un écran mural (rotation des
desks, veille nocturne et décalage anti-marquage). Interface complète en **français et en anglais** (`locale: fr-FR` ou
`en-GB`). Installable comme une application (PWA).

**Machines et stockage.** Proxmox, Unraid, TrueNAS, Synology, toute machine Linux par Node Exporter, Glances (avec la
liste des processus) ou Beszel. CPU en anneau, en battement de cœur ou en oscilloscope par cœur ; disques et état
SMART ; historique d'un an enregistré par Preemdesk lorsque la source n'en conserve pas ; conteneurs, sauvegardes,
mises à jour d'images Docker, onduleur.

**Réseau.** Latence, gigue et pertes mesurées sans rien installer, test de débit à la demande ; la box ou le routeur
(Freebox, OPNsense, UniFi, OpenWrt) ; certificats de chaque hôte en https ; Uptime Kuma ou Gatus ; CrowdSec ;
Tailscale ou Headscale. Les chemins des données en schéma animé, et une topologie en circuit imprimé qui dit ce qui
tombe avec une machine.

![Topologie et flux](docs/captures/reseau-fr.png)

**Médias et maison.** La lecture en cours de Plex, Jellyfin, Emby, Navidrome et Audiobookshelf dans une seule carte ;
les *arr, les téléchargements, les demandes de Seerr ; les caméras de Frigate en direct, avec la chronologie des
dernières 24 h ; Home Assistant résumé en une carte, avec des seuils d'alerte par entité.

**Le reste.** Une carte pour n'importe quelle API JSON, une page web dans une carte (un panneau Grafana), des notes en
Markdown (compatible avec un coffre Obsidian), des favoris, la météo, un fil d'actualité RSS.

## Essayer la démo (10 secondes, sans laisser de trace)

```sh
docker run --rm -p 3000:3000 -e ORIGIN=http://localhost:3000 ghcr.io/carkhass/preemdesk:latest
```

Ouvre `http://localhost:3000` et clique sur **EXPLORE INTERACTIVE DEMO** (ou va directement sur
`http://localhost:3000/?demo=1`) : une disposition complète sur des données simulées, rien à configurer. `Ctrl+C`
arrête et supprime le conteneur. La démo n'est proposée que tant qu'aucune source
ni aucun service n'est configuré.

## Installer

Avec Docker. L'image ne contient rien de propre à ton homelab : la config, les secrets, les notes et l'historique
vivent dans le volume monté en `/data`.

```sh
docker run -d --name preemdesk -p 3000:3000 -v preemdesk_data:/data -e ORIGIN=http://localhost:3000 ghcr.io/carkhass/preemdesk:latest
```

Ou en **Docker Compose** (Portainer, Dockge, pile Compose), avec un volume nommé aussi :

```yaml
services:
  preemdesk:
    image: ghcr.io/carkhass/preemdesk:latest
    container_name: preemdesk
    restart: unless-stopped
    ports:
      - '3000:3000'
    environment:
      ORIGIN: http://localhost:3000 # ou https://desk.example.org derrière un reverse proxy
      # TZ: Europe/Paris
      # PREEMDESK_AUTH_PASSWORD: '' # mot de passe de page optionnel si exposé hors LAN
    volumes:
      - preemdesk_data:/data
      # Ou un bind-mount hôte (nécessite les droits UID 1000 : mkdir -p data && sudo chown -R 1000:1000 data) :
      # - ./data:/data

volumes:
  preemdesk_data:
```

Puis ouvre `http://localhost:3000` : l'écran d'accueil te guide. Le journal du conteneur (`docker logs preemdesk`)
donne le code à usage unique qui permet de créer le mot de passe admin dans `/settings`, d'où tu ajoutes ta première
API. La démo interactive reste à un clic tant qu'aucune source ni aucun service n'est enregistré.

Derrière un reverse proxy, `ORIGIN` prend l'adresse publique (`https://desk.example.org`). Le fichier
[docker-compose.yml](docker-compose.yml) commenté et le [guide](docs/guide.md#installer-avec-docker) détaillent le
reste : joindre les services par leur nom de conteneur, Docker sans Portainer, secrets, sondes de température
([docs/sondes.md](docs/sondes.md)).

Chaque version est publiée pour amd64 et arm64 (Raspberry Pi 4 et 5, en 64 bits) : `0.12` suit la dernière version
`0.12.x`, `latest` est la dernière version. `edge` suit chaque push sur la branche principale, en amd64 seulement, et peut casser.
Pour être prévenu d'une nouvelle version : **Watch › Custom › Releases** sur GitHub.

## Sources prises en charge

Soixante, chacune ajoutée depuis Réglages › API :

| Domaine | Sources |
|---|---|
| Infrastructure | Proxmox, Proxmox Backup Server, Unraid, TrueNAS, Synology DSM, Node Exporter, Glances, Beszel, Portainer, Docker, What's Up Docker, Cup, Scrutiny, Uptime Kuma, Gatus, Zabbix |
| Médias | Plex, Tautulli, Jellyfin, Emby, Navidrome, Audiobookshelf, Sonarr, Radarr, Lidarr, Prowlarr, Seerr (Overseerr, Jellyseerr), qBittorrent, Transmission, Deluge, SABnzbd, NZBGet, Immich, Nextcloud, Paperless-ngx |
| Réseau | Cloudflare, Tailscale, Headscale, Freebox, OPNsense, UniFi, OpenWrt, SNMP (switchs), AdGuard Home, Pi-hole, Technitium DNS, Caddy, Nginx Proxy Manager, Traefik, CrowdSec, Speedtest Tracker, MySpeed |
| Maison | Home Assistant, Frigate, NUT, apcupsd, Open-Meteo |
| Outils | anecdotes de Wikipédia, galeries d'images (Wallhaven, NASA, dossier, Immich), Miniflux, FreshRSS, agendas iCal, toute API JSON, modèles IA (OpenAI / Anthropic) |

Une source est déclarée sous `providers:` dans le YAML ; plusieurs du même service se distinguent par leur nom
(`pve-garage: { kind: proxmox, … }`). Écrire une nouvelle source : [docs/sources.md](docs/sources.md).

### Bêta-test — Sources à tester en conditions réelles

Les intégrations suivantes ont été codées d'après leurs docs API et tests unitaires, mais n'ont pas encore tourné sur
une vraie machine. Si tu en utilises une, n'hésite pas à faire un retour via le
[formulaire de retour API bêta](https://github.com/Carkhass/PREEMDESK/issues/new?template=beta_service_report.yml) :

- **Infrastructure** : Proxmox Backup Server (PBS), TrueNAS, Synology DSM, Beszel, Docker (socket direct / socket
  proxy), What's Up Docker (WUD), Cup, Scrutiny, Uptime Kuma, Gatus, Zabbix
- **Médias** : Jellyfin, Emby, Navidrome, Transmission, Deluge, SABnzbd, NZBGet, Immich, Nextcloud, Paperless-ngx
- **Réseau** : Tailscale, Headscale, OPNsense (ligne, VPN et services), UniFi OS, OpenWrt, SNMP (Cisco, Omada, MikroTik),
  Nginx Proxy Manager, Traefik, CrowdSec, Speedtest Tracker, MySpeed
- **Maison** : apcupsd (onduleur)
- **Outils** : Miniflux, FreshRSS, agendas iCal, API Anthropic directe (`format: anthropic`)

## Sécurité

- **Aucune clé d'API ne part au navigateur.** Toutes les API sont appelées par le serveur ; les jetons en lecture
  seule sont recommandés partout où le service le permet.
- **Deux zones.** Du réseau local, tout est permis ; de l'extérieur, Preemdesk n'est qu'un affichage : ni réglages, ni
  terminal, ni écriture, ni caméras. Dans le doute, une visite est extérieure
  ([Zones](docs/guide.md#zones--réseau-local-et-extérieur)).
- **Deux verrous distincts.** L'accès à la page (`PREEMDESK_AUTH_PASSWORD` ou en-tête d'un proxy comme Cloudflare
  Access / Authelia / Authentik) reste séparé du mot de passe admin (réglages, terminal, journaux, IA). Sur un réseau
  partagé, `auth.edit: admin` réserve aussi l'édition du plateau, des notes et des sourdines à la session admin.
- **Le terminal** est un vrai shell, sur la machine qui fait tourner Preemdesk : il demande le mot de passe admin à
  chaque déverrouillage, se referme seul, et `PREEMDESK_TERMINAL=off` le retire
  ([Le terminal](docs/guide.md#le-terminal)).

S'il est exposé hors du réseau local, Preemdesk doit rester protégé par une authentification : les zones ne remplacent
pas un mot de passe. Voir [SECURITY.md](SECURITY.md) pour signaler une vulnérabilité.

## Développer et contribuer

SvelteKit et Svelte 5, Tailwind v4, JavaScript avec JSDoc, tests `node:test`.

```sh
npm install
npm run dev
npm test
```

Voir [CONTRIBUTING.md](CONTRIBUTING.md), [docs/design-system.md](docs/design-system.md) et [CHANGELOG.md](CHANGELOG.md).

## Licence

[AGPL-3.0-or-later](LICENSE).
