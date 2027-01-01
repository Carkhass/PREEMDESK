# PREEMDESK

> *a preem dashboard for your homelab, choom.*

🌐 **[preemdesk.com/fr](https://preemdesk.com/fr/)** · 🇫🇷 **Français** · 🇬🇧 [Read in English](README.md)

Un tableau de bord pour ton homelab ou ton serveur à la maison, au style cyberpunk et synthwave assumé : beau à garder à
l'écran, branché sur l'état réel de tes services auto-hébergés, et modulaire de bout en bout. Toute la configuration
tient dans un fichier YAML, que l'interface sait aussi écrire pour toi en conservant tes commentaires.

![Le desk principal](docs/captures/desk-fr.png)

## Pourquoi Preemdesk

Pas une grille de liens de plus. Cinq idées dans un seul conteneur :

- **Une identité visuelle** : cinq thèmes + couleur personnalisée, fonds OLED/CRT/rétro ou image personnalisée, cartes
  en verre ou holographiques, sound design HUD optionnel (Web Audio) et un mode léger qui coupe le mouvement sur une
  petite machine sans couper les données.
- **Une observabilité causale** : courbes, débits mesurés sur les chemins du réseau, journal en direct, caméras, lecture
  en cours, **corrélation de pannes** (*« gluetun tombé, 3 services touchés »*) et **Boîte noire** automatique qui fige
  les mesures d'avant la panne, les codes de sortie, les logs masqués et les changements des 7 derniers jours.
- **Des alertes utiles, disponibilité et bilans** : torrent bloqué, disque qui chauffe, certificat dont le
  renouvellement a échoué, clé VPN ou domaine qui expire, pool RAID/ZFS dégradé. Une panne ne déclenche qu'une seule
  alerte, pas dix ; les notifications partent vers Discord, Telegram, ntfy, Gotify, Pushover, Slack, Matrix, Apprise ou
  un webhook, même page fermée, avec historique de disponibilité sur 1 an, bilans périodiques, webhook d'événements
  entrants (`POST /api/events`) et mesures Prometheus (`/metrics`).
- **Une édition visuelle, un seul YAML** : tu poses, déplaces, redimensionnes et verrouilles les cartes par desk et par
  taille d'écran, ou tu utilises le desk **POULS** avec son biomoniteur — complet ou réduit au seul biomoniteur et à la
  carte Services. Le YAML reste la seule source de vérité, réécrit en gardant tes commentaires, et les secrets restent
  dans `.env`.
- **Assistant IA & serveur MCP respectueux de ta vie privée (optionnel)** : diagnostic en lecture seule avec
  pseudonymisation réversible (`HÔTE-1`, `DOMAINE-1`, secrets de `.env` masqués), plafond quotidien de jetons, chat
  intégré, bots Telegram/Discord sortants, serveur MCP HTTP local (`/mcp`) pour Claude Code, Gemini CLI, VS Code ou
  Cursor, et un modèle local dédié de 2 Go (`preemdesk-assistant-3b`) exploitable sur simple CPU.

![Vue POULS avec Biomoniteur en direct et corrélation d'incident](docs/captures/pulse-fr.png)
▶ **[Voir le trailer officiel sur YouTube](https://youtu.be/-5SK21BocEE)** — biomoniteur POULS, topologie PCB, éditeur visuel, navigateur multi-onglets et Boîte noire en action.

Envie d'aller à l'essentiel ? Retire le dock, les onglets et la colonne d'accueil pour ne garder que le **Biomoniteur**
et tes **Services** :

![Vue POULS sans fioritures : Biomoniteur et Services uniquement](docs/captures/pulse-minimal-fr.png)

## Ce qu'il sait faire

La liste complète (plus de 100 fonctions rangées par thème) est dans
[docs/guide.md](docs/guide.md#fonctions-pratiques). Ce que tu peux en faire :

**Prendre en main et découvrir.** Crée ton mot de passe admin au premier lancement avec le code du journal du
conteneur, ajoute et teste tes API depuis `/settings` (clés dans `.env`), **importe un `docker-compose.yml`** (avec
étiquettes Traefik et `preemdesk.*`) ou Homepage (`services.yaml` et `bookmarks.yaml`), ou lance un **scan réseau** à la
demande. Chaque écriture du YAML est sauvegardée, et l'éditeur intégré complète et documente chaque clé (avec schéma
JSON pour VS Code).

**Au quotidien.** Navigue entre desks au clavier ou au doigt, cherche services, favoris ou web (`/`, `Ctrl+K`), ouvre tes
services dans un navigateur intégré multi-onglets persistant, passe en mode kiosque (`?kiosk=1` : rotation, veille
nocturne, décalage OLED) ou compose des **panels LCD de rack** (`/panels` → `/panel/<id>`). Interface complète en
français et en anglais, installable en PWA.

Clique sur l'icône grille en haut à droite pour entrer en **mode édition** : glisse une carte pour la déplacer (ses
voisines se décalent), tire un bord ou un coin pour la redimensionner, verrouille ou retire des cartes, ou ajoutes-en
depuis la Bibliothèque avant d'enregistrer dans `preemdesk.yaml` :

![Mode édition visuel sur plateau : déplacement et redimensionnement de cartes](docs/captures/edition-fr.gif)

**Machines, stockage et matériel.** Surveille hyperviseurs et NAS (clusters Proxmox, Incus/LXD, XCP-ng, Unraid, TrueNAS,
sondes Linux…) avec vues CPU par cœur, matrice RAM, état SMART et historique sur 1 an ; consulte les journaux Docker en
direct et les mises à jour d'images ; regroupe sauvegardes Proxmox et externes (Backrest, Kopia, Borgmatic, Duplicati) ;
suis Syncthing et MinIO/Garage S3 ; pilote tes **KVM sur IP** (PiKVM, JetKVM, NanoKVM) avec **actions ATX confirmées** ;
suis tes **imprimantes 3D** (Bambu Lab, Klipper, OctoPrint) ; et mesure onduleur, puissance **Énergie** et coût
électrique.

**Réseau et topologie.** Mesure latence, gigue, pertes et débit LibreSpeed sans rien installer ; surveille routeurs
(Freebox, OPNsense, pfSense, MikroTik, UniFi…), switchs SNMP, bannissements CrowdSec, accès
Tailscale/Headscale/WireGuard (`wg-easy` v13–v14), certificats HTTPS et échéance **RDAP des domaines**. Explore le
schéma **Flux** PCB avec débits mesurés, la **Topologie** 3D Holo et **Plan 2D**, et la scène **Réseau local** (ports
câblés, constellations Wi-Fi, **Wake-on-LAN** et **export SVG/PNG avec anonymisation**).

![Topologie 3D et Flux animé](docs/captures/reseau-fr.png)

**Médias, maison et outils.** Lecture en cours unifiée (Plex, Jellyfin, Emby, Silo, Navidrome, Audiobookshelf) ; calendriers
*arr, téléchargements et demandes Seerr ; caméras Frigate en direct (go2rtc MSE, frise 24 h, PTZ) ; résumé Home
Assistant avec seuils par entité ; pipelines CI et automatisations (GitLab CI, Woodpecker, n8n) ; suivi VRAM Ollama /
Open WebUI ; carte API JSON générique, pages web intégrées, notes Markdown (coffre Obsidian), favoris, météo et bandeau
RSS/Miniflux/FreshRSS.

## Essayer la démo (10 secondes, sans laisser de trace)

```sh
docker run --rm -p 3000:3000 -e ORIGIN=http://localhost:3000 ghcr.io/carkhass/preemdesk:latest
```

Ouvre `http://localhost:3000` et clique sur **EXPLORE INTERACTIVE DEMO** (ou va directement sur
`http://localhost:3000/?demo=1`) : une disposition complète sur des données simulées, rien à configurer. `Ctrl+C`
arrête et supprime le conteneur. La démo n'est proposée que tant qu'aucune source ni aucun service n'est configuré.

## Installer

Avec Docker. L'image ne contient rien de propre à ton homelab : config, secrets, notes et historique vivent dans `/data`.

```sh
docker run -d --name preemdesk -p 3000:3000 -v preemdesk_data:/data -e ORIGIN=http://localhost:3000 ghcr.io/carkhass/preemdesk:latest
```

Ou en **Docker Compose** (Portainer, Dockge, pile Compose) :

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
      # Ou un bind-mount hôte (UID 1000 : mkdir -p data && sudo chown -R 1000:1000 data) :
      # - ./data:/data

volumes:
  preemdesk_data:
```

Ouvre `http://localhost:3000`, récupère le code à usage unique dans `docker logs preemdesk`, crée ton mot de passe admin
dans `/settings` et ajoute ta première API. Derrière un reverse proxy, `ORIGIN` prend l'adresse publique. Le fichier
[docker-compose.yml](docker-compose.yml), le [guide](docs/guide.md#installer-avec-docker) et
[docs/sondes.md](docs/sondes.md) détaillent réseau Docker, socket proxy, secrets et sondes.

Chaque version est publiée pour amd64 et arm64 (Raspberry Pi 4 et 5, en 64 bits) : `0.14` suit la dernière version
`0.14.x`, `latest` est la dernière version, et `edge` suit chaque push sur `main` (amd64) et peut casser. Pour être
prévenu des nouvelles versions : **Watch › Custom › Releases** sur GitHub.

## Sources prises en charge (86)

Toutes configurables depuis **Réglages › API** :

| Domaine | Sources |
|---|---|
| Infrastructure | Proxmox, Proxmox Backup Server, Unraid, TrueNAS, Synology DSM, Incus / LXD, XCP-ng (Xen Orchestra), Node Exporter, Sondes (Node Exporter), Glances, Beszel, Portainer, Docker, What's Up Docker, Cup, Scrutiny, Uptime Kuma, Gatus, Zabbix, PiKVM, JetKVM / NanoKVM, Backrest (Restic), Kopia, Borgmatic, Duplicati, Syncthing, MinIO / Garage S3 |
| Médias | Plex, Tautulli, Jellyfin, Emby, Silo, Navidrome, Audiobookshelf, Sonarr, Radarr, Lidarr, Prowlarr, Seerr (Overseerr, Jellyseerr), qBittorrent, Transmission, Deluge, SABnzbd, NZBGet, Immich, Nextcloud, Paperless-ngx |
| Réseau | Cloudflare, Tailscale, Headscale, WireGuard (`wg-easy` v13–v14), Freebox, OPNsense, pfSense, MikroTik (RouterOS), UniFi, OpenWrt, SNMP (switchs), AdGuard Home, Pi-hole, Technitium DNS, Caddy, Nginx Proxy Manager, Traefik, CrowdSec, Speedtest Tracker, MySpeed |
| Maison | Home Assistant, Frigate, NUT, apcupsd, Shelly, Open-Meteo, Bambu Lab, Klipper (Moonraker), OctoPrint |
| Outils | GitLab CI, Woodpecker CI, n8n, Ollama / Open WebUI, anecdotes de Wikipédia, galeries d'images (Wallhaven, NASA, dossier, Immich), Miniflux, FreshRSS, agendas iCal, toute API JSON, modèles IA (OpenAI / Anthropic) |

Plusieurs instances du même service se distinguent par leur nom (`pve-garage: { kind: proxmox, … }`). Écrire une
nouvelle source : [docs/sources.md](docs/sources.md).

### Bêta-test — Sources à tester en conditions réelles

Ces intégrations ont été codées d'après leurs docs API et tests unitaires, sans essai confirmé sur matériel réel. Tes
retours sont les bienvenus via le
[formulaire de retour API bêta](https://github.com/Carkhass/PREEMDESK/issues/new?template=beta_service_report.yml) :

- **Infrastructure** : Proxmox Backup Server (PBS), TrueNAS, Synology DSM, Incus / LXD, XCP-ng (Xen Orchestra), Beszel,
  Docker (socket direct / socket proxy), What's Up Docker (WUD), Cup, Scrutiny, Uptime Kuma, Gatus, Zabbix, PiKVM,
  JetKVM / NanoKVM, Borgmatic, Duplicati, MinIO (Garage S3 testé en labo)
- **Médias** : Jellyfin, Emby, Navidrome, Transmission, Deluge, SABnzbd, NZBGet, Immich, Nextcloud, Paperless-ngx
- **Réseau** : Tailscale, Headscale, WireGuard (`wg-easy` v13–v14), OPNsense (ligne, VPN et services), pfSense, MikroTik
  (RouterOS), UniFi OS, OpenWrt, SNMP (Cisco, Omada, MikroTik), Nginx Proxy Manager, Traefik, CrowdSec, Speedtest
  Tracker, MySpeed
- **Maison** : apcupsd (onduleur), Shelly, Bambu Lab, Klipper (Moonraker), OctoPrint
- **Outils** : GitLab CI, Woodpecker CI, n8n, Ollama / Open WebUI, Miniflux, FreshRSS, agendas iCal, API Anthropic
  directe (`format: anthropic`)

## Sécurité

- **Aucune clé d'API ne part au navigateur.** Toutes les API sont appelées par le serveur ; les jetons en lecture seule
  sont recommandés.
- **Deux zones.** Du réseau local, tout est permis ; de l'extérieur, Preemdesk n'est qu'un affichage : ni réglages, ni
  terminal, ni écriture, ni caméras. Dans le doute, une visite est extérieure
  ([Zones](docs/guide.md#zones--réseau-local-et-extérieur)).
- **Deux verrous distincts.** L'accès à la page (`PREEMDESK_AUTH_PASSWORD` / `PREEMDESK_AUTH_PASSWORD_HASH` ou en-tête
  Cloudflare Access / Authelia / Authentik) est séparé du mot de passe admin (réglages, terminal, journaux, IA). Sur un
  réseau partagé, `auth.edit: admin` verrouille aussi l'édition du plateau, des notes et des sourdines.
- **Actions admin et terminal.** Le terminal demande le mot de passe admin à chaque déverrouillage, se referme seul et
  `PREEMDESK_TERMINAL=off` le retire ([Le terminal](docs/guide.md#le-terminal)). Les actions matérielles (Wake-on-LAN,
  impulsions ATX sur KVM confirmées en deux clics) restent coupées sans `PREEMDESK_ACTIONS=1`.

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
