# Catalogue de cartes

Liste des cartes de la bibliothèque (mode édition, P3) : celles qui existent, celles à ouvrir à d'autres services, et celles
à fabriquer. Brainstorm de nov. 2026, à reprendre au fil des besoins.

## Méthode

- **Une carte par fonction, pas par service.** « Lecture en cours » sert à Plex comme à Jellyfin, « filtrage DNS » à AdGuard
  comme à Pi-hole. Chaque carte a plusieurs sources, choisies dans la config : un nouveau service demande une source, pas
  une carte (principe 7, rien de propre à un homelab).
- **Chaque source** : appelée côté serveur, jeton en lecture seule quand le service le permet, test de connexion dans les
  réglages, état `offline` propre en cas d'erreur.
- **Chaque carte de service** est aussi un raccourci : son titre ouvre le service (voir « Cartes raccourcis » dans CLAUDE.md).

Priorités : **★★★** présent dans la plupart des homelabs, **★★** courant, **★** de niche ou coûteux.

## Existantes

`node`, `guests`, `storage`, `counters`, `services`, `traffic`, `flow`, `topology`, `plex-now`, `cameras`, `terminal`,
`alerts`, `network`, `calendar`, `releases`, `downloads`, `notes`, `ups`, `ticker`, `tabs`, `weather`, `links`, `speed`,
`home`, `indexers`, `certificates`, `uptime`, `remote`, `api`, `requests`, `updates`, `containers`, `backups`, `frame`, `security`.

## À ouvrir à d'autres sources

| Carte | Sources actuelles | Sources à ajouter | Priorité |
|---|---|---|---|
| `plex-now` → lecture en cours | Tautulli, Plex direct, Jellyfin, Emby | fait : Navidrome, écoutes d'Audiobookshelf | ★★ |
| `node`, `guests`, `storage` → hyperviseur et NAS | Proxmox, Unraid, Node Exporter, Glances, TrueNAS, Synology DSM | fait : Beszel (Hyperviseur), Scrutiny (disques dans Stockage) | ★★ |
| `network` → filtrage DNS | AdGuard, Pi-hole, Technitium | — | ★★★ |
| `downloads` → téléchargements | qBittorrent, Transmission, Deluge, SABnzbd, NZBGet | — | ★★★ |
| `counters`, `calendar`, `releases` | Radarr, Sonarr, Lidarr, Audiobookshelf, Seerr (et Jellyseerr) | fait : agendas iCal dans `calendar` (CalDAV : par le lien iCal du service ; Readarr : abandonné par ses auteurs) | ★★ |
| `uptime` → disponibilité | Uptime Kuma, Gatus | — | ★★ |
| `cameras` | Frigate | Blue Iris, Scrypted, sur demande | ★ |
| `ups` → onduleur | NUT, apcupsd (Unraid, onduleurs APC) | — | ★★ |

## À fabriquer

### Infra et supervision

| Carte | Contenu | Sources | Priorité |
|---|---|---|---|
| Disponibilité | fait (`uptime`) : état et temps de réponse de chaque sonde, alerte (l'historique haut/bas est tenu par Preemdesk, carte Alertes) | Uptime Kuma | ★★★ |
| Conteneurs | fait (`containers`) : liste, état, CPU et RAM, ceux en défaut d'abord | Portainer, API Docker (Dockge : par son Docker) | ★★★ |
| Mises à jour | fait (`updates`) : images en retard, versions, écart (majeure, mineure, correctif, refaite) | What's Up Docker, Cup (Diun n'a pas d'API à lire) | ★★★ |
| Sauvegardes | fait (`backups`) : dernière sauvegarde par machine, âge, taille, échecs, place ; alerte au-delà de `alerts.backupDays` | Proxmox (vzdump), Proxmox Backup Server ; restent Backrest (Restic), puis Kopia et Duplicati, sur demande | ★★ |
| Santé des disques | fait dans `storage` : SMART, usure, températures, alerte critique (Proxmox, Unraid, Synology, TrueNAS). Restent, pour plus tard : plusieurs sources dans une carte, Scrutiny (Linux nu, attributs SMART et leur évolution) | Scrutiny | ★★ |

### Réseau et accès

| Carte | Contenu | Sources | Priorité |
|---|---|---|---|
| Débit Internet | fait (`speed`) : latence mesurée par Preemdesk, test LibreSpeed fait par Preemdesk, ou Speedtest Tracker et MySpeed ; alertes | Speedtest Tracker, MySpeed | ★ |
| Accès distant | fait (`remote`) : appareils, en ligne, vus quand, clés qui expirent (alerte) | Tailscale, Headscale ; wg-easy sur demande | ★★ |
| Reverse proxy | fait (`certificates`) : chaque hôte en https, émetteur, échéance, alerte ; sans source, par une poignée de main TLS, les sites de Caddy lus dans ses métriques, les hôtes de Nginx Proxy Manager et de Traefik lus dans leur API | Caddy (métriques), Nginx Proxy Manager, Traefik | ★★ |
| Box et routeur | fait (`router`, carte BOX) : Freebox, OPNsense, UniFi (UniFi OS), OpenWrt ; ligne, débit, appareils, Wi-Fi, alerte de coupure. Restent Livebox (API maison peu documentée) et pfSense (pas d'API sans paquet), pour des bêta-testeurs qui les ont | Freebox OS, OPNsense, UniFi, OpenWrt, Livebox, pfSense | ★★ |
| Sécurité | fait (`security`) : adresses bannies chez soi, scénario, temps restant (le pays est réservé aux machines de CrowdSec) ; restent les connexions refusées | CrowdSec ; Authentik, Authelia sur demande | ★★ |

### Médias

| Carte | Contenu | Sources | Priorité |
|---|---|---|---|
| Demandes | fait (`requests`) : en attente en tête, puis les récentes, chacune ouvre sa fiche | Seerr, Overseerr, Jellyseerr | ★★★ |
| Photos | fait, dans `counters` : photos, vidéos, place | Immich | ★★ |
| Indexeurs | fait (`indexers`) : état de chaque indexeur, requêtes, envois, réponse ; alerte | Prowlarr | ★★ |
| Sous-titres | fait par un modèle de la carte générée (`/api/badges`) : épisodes et films sans sous-titres, fournisseurs en panne (alerte) | Bazarr | ★ |

### Maison

| Carte | Contenu | Sources | Priorité |
|---|---|---|---|
| Home Assistant | fait (`home`) : résumé de la maison, entités choisies depuis la carte, courbes sur 24 h, alertes (détecteurs, seuils réglés depuis la carte), lecture seule | Home Assistant | ★★★ |

### Documents et outils

| Carte | Contenu | Sources | Priorité |
|---|---|---|---|
| Nextcloud | fait, dans `counters` : fichiers, actifs du jour, place libre | Nextcloud | ★★ |
| Paperless | fait, dans `counters` : documents, à trier | Paperless-ngx | ★★ |
| Forge Git | fait par un modèle de la carte générée (`/api/v1/repos/search`) | Gitea, Forgejo | ★ |

### Génériques

| Carte | Contenu | Sources | Priorité |
|---|---|---|---|
| Météo | fait (`weather`) : conditions et prévisions | Open-Meteo (sans clé) | ★★★ |
| Liens | fait (`links`) : favoris par groupe, pour ce qui n'a pas d'API | config | ★★ |
| Flux RSS | fait, dans `ticker` : flux bruts (`feeds:`), non-lus de Miniflux ou FreshRSS | Miniflux, FreshRSS, flux brut | ★★ |
| Carte générée | fait (`api`) : n'importe quelle API JSON, en chiffres ou en liste, champs cochés dans l'arbre de la réponse (roue crantée › CHAMPS) ; condition d'alerte (CHAMPS › ALERTE) ; modèles Gitea ou Forgejo, Bazarr, Healthchecks, Syncthing | source `kind: api` | ★ |
| Page intégrée | fait (`frame`) : une page dans une carte (iframe), panneau Grafana, page de statut, tout ce qui n'a pas d'API | une adresse | ★★ |

## Ordre proposé

Faits : les quatre cartes ★★★ ouvertes à d'autres sources, Disponibilité, Conteneurs, Mises à jour, Météo. Tri de nov. 2026 :

1. Faits : Page intégrée (iframe), Scrutiny dans Stockage, Gatus dans Disponibilité, Sécurité par CrowdSec.
2. Faits aussi : agendas iCal dans Calendrier, Navidrome et Audiobookshelf dans la lecture en cours, Beszel dans Hyperviseur.
3. Le reste sur demande. Écartés : Zigbee2MQTT (Home Assistant le lit déjà, la carte Maison aussi), Netdata (Glances
   et Node Exporter couvrent les machines), activité d'une forge, occupation du réseau local, Kavita et Komga (des
   bibliothèques : leurs compteurs passent par la carte générée).
