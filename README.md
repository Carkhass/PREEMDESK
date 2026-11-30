# PREEMDESK

> *a preem dashboard for your homelab, choom.*

Un tableau de bord pour homelab, au style cyberpunk et synthwave assumé : beau à garder à l'écran, branché sur
l'état réel de tes machines, et modulaire de bout en bout. Toute la configuration tient dans un fichier YAML, que
l'interface sait aussi écrire pour toi.

> 🚧 Brouillon : le projet n'est pas encore publié. Le README passera en anglais et en français à la publication.

![Le desk principal sur la démo](docs/captures/desk.png)

## Pourquoi Preemdesk

Pas une grille de liens de plus. Quatre choses réunies :

- **Une identité visuelle** : cinq thèmes, des fonds animés ou en image, des cartes en verre ou holographiques. Un
  mode léger coupe tout le mouvement pour une petite machine, sans couper les données.
- **Une vue vivante** : courbes, débits mesurés sur les chemins du réseau, journal en direct, caméras, lecture en
  cours. Rien n'est un simple voyant quand la source en sait plus.
- **Des alertes utiles** : un torrent bloqué, un disque qui chauffe, une clé qui expire, un certificat dont le
  renouvellement a échoué. Une panne donne une alerte, pas dix ; elles partent vers Discord, Telegram, ntfy, Gotify ou
  un webhook, même page fermée.
- **Une édition visuelle** : on pose, déplace et redimensionne les cartes sur un plateau, une disposition par desk et
  par taille d'écran. Le YAML reste la seule source de vérité, réécrit en gardant tes commentaires.

## Ce qu'il sait faire

La liste complète, une centaine de fonctions rangées par thème, est dans
[docs/guide.md](docs/guide.md#fonctions-pratiques). Les points forts :

**Prendre en main.** Au premier lancement, la démo s'affiche et `/settings` fait créer le mot de passe admin. Les API
et les services s'ajoutent depuis les réglages, testés avant d'être enregistrés, leurs clés rangées dans `.env`. Un
import depuis Homepage reprend `services.yaml` et `bookmarks.yaml`. Chaque écriture du YAML est sauvegardée, et
l'éditeur intégré complète les clés et explique chacune.

**Au quotidien.** Plusieurs desks, aux flèches ou d'un glissement du doigt ; une recherche (`/`) qui ouvre un service
ou part sur le web ; les services ouverts dans la page, sans quitter le tableau ; un mode kiosque pour un écran mural,
avec rotation des desks, veille la nuit et décalage anti-marquage. Installable comme une application.

**Machines et stockage.** Proxmox, Unraid, TrueNAS, Synology, toute machine Linux par Node Exporter, Glances (avec la
liste des processus) ou Beszel. CPU en anneau, en battement de cœur ou en oscilloscope par cœur ; disques et état
SMART ; historique d'un an que Preemdesk tient lui-même quand la source n'en garde pas ; conteneurs, sauvegardes,
images Docker en retard, onduleur.

**Réseau.** Latence, gigue et pertes mesurées sans rien installer, test de débit à la demande ; la box ou le routeur
(Freebox, OPNsense, UniFi, OpenWrt) ; certificats de chaque hôte en https ; Uptime Kuma ou Gatus ; CrowdSec ;
Tailscale ou Headscale. Les chemins des données en schéma animé, et une topologie en circuit imprimé qui dit ce qui
tombe avec une machine.

![Topologie et flux](docs/captures/reseau.png)

**Médias et maison.** La lecture en cours de Plex, Jellyfin, Emby, Navidrome et Audiobookshelf dans une seule carte ;
les *arr, les téléchargements, les demandes de Seerr ; les caméras de Frigate en direct, avec la chronologie des
dernières 24 h ; Home Assistant résumé en une carte, avec des seuils d'alerte par entité.

**Le reste.** Une carte pour n'importe quelle API JSON, une page web dans une carte (un panneau Grafana), des notes en
Markdown (un coffre Obsidian convient), des favoris, la météo, un fil d'actualité RSS.

## Installer

Avec Docker. L'image ne contient rien de propre à ton homelab : la config, les secrets, les notes et l'historique
vivent dans le dossier monté en `/data`.

```sh
mkdir -p data && sudo chown -R 1000:1000 data
docker run -d --name preemdesk -p 3000:3000 -v "$PWD/data:/data" -e ORIGIN=http://localhost:3000 ghcr.io/OWNER/preemdesk:0.2
```

Puis ouvre `http://localhost:3000` : la démo s'affiche. Le journal du conteneur (`docker logs preemdesk`) donne le
code qui permet de créer le mot de passe admin dans `/settings`, d'où tu ajoutes tes sources.

Derrière un reverse proxy, `ORIGIN` prend l'adresse publique (`https://desk.example.org`). Le fichier
[docker-compose.yml](docker-compose.yml) commenté et le [guide](docs/guide.md#installer-avec-docker) détaillent le
reste : joindre les services par leur nom de conteneur, Docker sans Portainer, secrets, sondes de température
([docs/sondes.md](docs/sondes.md)).

Les images existent pour amd64 et arm64 (Raspberry Pi 4 et 5, en 64 bits) à chaque version ; `latest` suit la branche
principale, en amd64 seulement.

## Sources prises en charge

Soixante, chacune ajoutée depuis Réglages › API :

| Domaine | Sources |
|---|---|
| Infrastructure | Proxmox, Proxmox Backup Server, Unraid, TrueNAS, Synology DSM, Node Exporter, Glances, Beszel, Portainer, Docker, What's Up Docker, Cup, Scrutiny, Uptime Kuma, Gatus |
| Médias | Plex, Tautulli, Jellyfin, Emby, Navidrome, Audiobookshelf, Sonarr, Radarr, Lidarr, Prowlarr, Seerr (Overseerr, Jellyseerr), qBittorrent, Transmission, Deluge, SABnzbd, NZBGet, Immich, Nextcloud, Paperless-ngx |
| Réseau | Cloudflare, Tailscale, Headscale, Freebox, OPNsense, UniFi, OpenWrt, AdGuard Home, Pi-hole, Technitium DNS, Caddy, Nginx Proxy Manager, Traefik, CrowdSec, Speedtest Tracker, MySpeed |
| Maison | Home Assistant, Frigate, NUT, apcupsd, Open-Meteo |
| Outils | Miniflux, FreshRSS, agendas iCal, toute API JSON |

Une source est déclarée sous `providers:` dans le YAML ; plusieurs du même service se distinguent par leur nom
(`pve-garage: { kind: proxmox, … }`). Écrire une nouvelle source : [docs/sources.md](docs/sources.md).

## Sécurité

- **Aucune clé d'API ne part au navigateur.** Toutes les API sont appelées par le serveur ; les jetons en lecture
  seule sont recommandés partout où le service le permet.
- **Deux zones.** Du réseau local, tout est permis ; de l'extérieur, Preemdesk n'est qu'un affichage : ni réglages, ni
  terminal, ni écriture, ni caméras. Dans le doute, une visite est extérieure
  ([Zones](docs/guide.md#zones--réseau-local-et-extérieur)).
- **Un mot de passe pour la page**, ou l'en-tête d'un proxy d'authentification (Cloudflare Access, Authelia,
  Authentik), pour l'extérieur ou pour tous.
- **Le terminal** est un vrai shell, sur la machine qui fait tourner Preemdesk : il demande le mot de passe admin à
  chaque déverrouillage, se referme seul, et `PREEMDESK_TERMINAL=off` le retire
  ([Le terminal](docs/guide.md#le-terminal)).

Exposé hors du réseau local, Preemdesk reste derrière une authentification : les zones ne remplacent pas un mot de
passe.

## Développer

SvelteKit et Svelte 5, Tailwind v4, JavaScript avec JSDoc, tests `node:test`.

```sh
npm install
npm run dev
npm test
```

Les décisions de conception sont dans [CLAUDE.md](CLAUDE.md), le design system dans
[docs/design-system.md](docs/design-system.md), les changements de chaque version dans [CHANGELOG.md](CHANGELOG.md).

## Licence

[AGPL-3.0-or-later](LICENSE).
