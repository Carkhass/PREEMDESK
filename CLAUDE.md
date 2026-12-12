# Preemdesk

> **PREEMDESK** — *a preem dashboard for your homelab, choom.*

Tableau de bord pour homelab au style **cyberpunk / synthwave**, pensé pour être à la fois
**beau** (« eye candy » assumé), **utile** (infos réelles, en direct) et **modulaire**.
Né pour remplacer Homepage sur mon homelab, avec l'objectif d'être
**publié en open source** un jour : tout ce qui est propre à ce homelab vit dans la config,
jamais dans le code.

Décisions issues d'une session de conception avec Claude (nov. 2026). La maquette validée
est dans `docs/maquette/` : c'est la **référence visuelle**, pas du code à copier tel quel.

## Principes (non négociables)

1. **Config = un fichier YAML**, source de vérité unique (`config/preemdesk.yaml`), rechargé
   à chaud. Secrets dans `.env`, référencés par `${NOM_VAR}` dans le YAML (comme Caddy).
   L'UI de réglages (phase 3) **réécrit ce même YAML** en préservant les commentaires
   (lib `yaml`, API `Document`). Jamais deux sources de config.
2. **Aucune clé d'API ne part au navigateur.** Toutes les API (Proxmox, *arr, Plex…) sont
   appelées côté serveur ; le client ne reçoit que des données prêtes à afficher.
3. **Modulaire** : tout bloc est un *widget* (composant + provider serveur) déclaré dans un
   registre. La disposition est un plateau de cases décrit dans la config, **par desk et par taille d'écran**.
4. **Pas de défilement en desktop** : la page tient sur un écran (1080p, 1440p, 4K), sans taille minimale imposée ;
   en dessous de ~1180 px, sans disposition à la taille de l'écran, les cartes s'empilent et la page défile (mobile).
5. **Animations soignées mais sobres en CPU** (CSS d'abord, rAF ensuite, pas de lib lourde),
   et `prefers-reduced-motion` + réglage « animations » toujours respectés.
6. **Accessible** : vraies balises (`<a>`, `<button>`, `<label>`), cibles ≥ 44 px,
   contraste ≥ 4.5:1 (le gris des libellés est `#8a8a8a`, pas plus sombre).
7. **Générique** : rien de codé en dur propre à un homelab (IP, noms, URL) → config.

## Stack

- **SvelteKit + Svelte 5 (runes)**, `adapter-node`.
- **Tailwind v4** (`@import 'tailwindcss'`, `@theme`, `@utility`).
- **JavaScript + JSDoc** (pas de TypeScript), Prettier, tests `node:test`.
- Validation de config : `valibot` (ou `zod`) avec messages d'erreur clairs (ligne/clé).
- Temps réel : endpoints serveur + **SSE** (`/api/stream`) pour terminal/flux/alertes ;
  polling par widget (intervalle configurable) avec cache serveur. Le shell du terminal passe par un **WebSocket**, que
  SvelteKit ne sert pas : `server.js` (production) et un plugin de `vite.config.js` (dev) le confient à `src/lib/terminal`.
- Déploiement : image Docker (`node:22-alpine`, `node server.js`), `docker-compose.yml`, derrière Caddy. Le YAML, `.env`, les
  notes, les fonds, l'historique et le dossier personnel du shell (`home/`) vivent dans le volume `/data`, jamais dans l'image (`.dockerignore`).

## Arborescence visée

```
src/
  lib/
    config/        # chargement YAML, interpolation ${ENV}, schéma, hot-reload (load.server.js)
    providers/     # 1 module par source : proxmox.js, arr.js, plex.js, tautulli.js,
                   # adguard.js, frigate.js, qbittorrent.js, cloudflare.js, http-ping.js
    sources/       # 1 fiche par source : champs, schéma, docs, gravité, test, cartes, mesures ; index.js les réunit,
                   # <nom>.server.js pour ce qui ne tourne que côté serveur (test de NUT)
    widgets/       # 1 dossier par widget : Component.svelte + meta.js (taille, options)
    widgets/registry.js
    theme/         # thèmes, fonds (oled/crt/neon/retro), tokens
    fx/            # glitch, decode, marquee, recherche
    history/       # historique tenu par Preemdesk (Unraid), relevé en fond, gardé dans /data/history ; bilans (report*.js)
    blackbox/      # boîte noire : captures des alertes, journaux masqués, signatures de pannes
    assistant/     # assistant IA : lectures sûres (reads.server.js), masque (mask.js), niveaux, MCP (mcp*.js),
                   # chat avec le modèle (chat*.js), son journal (journal*.js), ponts Telegram et Discord (telegram.server.js, discord.server.js)
    terminal/      # shell local : protocole, verrou (UNLOCK), pseudo-terminal, machines connues, WebSocket
    zones.js       # d'où vient une visite : réseau local (tout) ou extérieur (un affichage)
    ui/            # cadre commun, en-tête, panneau de réglages
  routes/
    +page.svelte   # grille de widgets
    api/widgets/[id]/+server.js   # données d'un widget (serveur → client)
    api/version/+server.js        # révision de la config (hot-reload côté navigateur)
    api/health/+server.js         # état de santé (HEALTHCHECK, Uptime Kuma), ouvert sans mot de passe
    api/blackbox/                 # captures de la boîte noire : faits du réseau local, journaux avec une session
    api/assistant/                # lectures de l'assistant, masquées, à leur niveau : réseau local et session admin
    mcp/+server.js                # ces lectures en MCP (mcp.server.js) : jeton dédié (`api/settings/mcp`), réseau local
    metrics/+server.js            # mesures pour Prometheus, du réseau local seulement
    preemdesk.schema.json/        # schéma JSON du YAML pour les éditeurs (src/lib/config/json-schema.js)
    api/stream/+server.js         # SSE
    settings/+page.svelte         # sources, services et fichier YAML entier, derrière le mot de passe admin (empreinte dans `.env`, ou PREEMDESK_PASSWORD, variable du conteneur, ou `.env`)
    api/config/+server.js         # écriture du YAML : disposition, source d'une carte, apparence, ordre des services, nœuds non surveillés ou éteints, gravités, ajouts à la topologie, rien d'autre
    api/settings/                 # session, sources (YAML + `.env`), test de connexion, services, YAML entier : tout exige une session
    api/topology/+server.js       # ce que la détection propose d'ajouter à la topologie
    api/notes/+server.js          # écriture d'une note : seuls les fichiers nommés par une carte
    api/terminal/+server.js       # verrou du terminal : état, UNLOCK (mot de passe du terminal), LOCK
  hooks.server.js                 # au démarrage : relevé de fond, WebSocket ; à chaque requête : sa zone et sa garde
server.js                         # production : le serveur d'adapter-node, plus le WebSocket du terminal
config/preemdesk.example.yaml     # exemple commenté ; sans preemdesk.yaml, le premier lancement écrit une base vierge (PULSE + DESK vide), démo complète sur ?demo=1
docs/
```

## Contrat d'un widget

- `meta.js` : `type`, `title`, `category` et `description` (sa rubrique et sa ligne dans la bibliothèque), `family` (sa place dans la vue en étiquettes : `probe`, sonde du dock ; `live`, activité, au dock quand elle a quelque chose en cours ; `view`, onglet de la scène ; `home`, accueil ; `none`, nulle part), tailles min/par défaut (cases de grille), options et défauts.
- `provider` serveur : `async fetch(options, ctx) → data` ; erreurs → état `offline`
  affiché proprement (jamais de `NaN`, cf. widget Proxmox cassé de Homepage).
- Le composant reçoit `data`, `status` (`ok|warn|down|loading`) et le thème courant.
- Chaque widget est indépendant : on peut l'afficher, le masquer ou le remplacer.
- **Sources** : une source est déclarée sous `providers.<nom>` ; `kind` dit son service et vaut son nom par défaut,
  ce qui permet plusieurs sources du même service (`pve-garage: { kind: proxmox, … }`). Une carte lit la première
  source de chaque service, ou celles qu'elle nomme avec `sources: [...]` ; elle reçoit ses données sous sa clé
  `type@sources` (`src/lib/config/instances.js`). Une carte à source unique montre sa source dans son titre
  (« STORAGE // UNRAID ») ; hors du mode édition, ce nom ouvre la liste des sources compatibles et écrit le choix. Plusieurs cartes du même type peuvent ainsi lire des sources
  différentes. Une carte réunit aussi plusieurs services pour la même fonction, chacun par un adaptateur qui rend
  une forme commune : Plex (Tautulli) et Jellyfin dans la lecture en cours (`mergeNowPlaying`).
- **Adresses** : une source ou un ping se joint par IP et port, par son reverse proxy, ou par nom de conteneur sur le
  réseau Docker de Preemdesk, ports fermés (`http://sonarr:8989`). L'hôte Docker se retrouve alors par son nom parmi
  les invités de Proxmox (`src/lib/providers/places.js`) : rangement sous Portainer, débit `caddy.target`, détection,
  bouton SSH. Rien ne suppose qu'un port soit publié.

## Widgets v1 (tous vus dans la maquette)

| Widget | Source |
|---|---|
| `node`, titré HYPERVISEUR (CPU et RAM en anneaux, battement, oscilloscope, crêtes, niveau ou matrice, au choix dans Affichage, temp CPU/NVMe ou courbe de chaque disque, RAM, swap, réseau) | Proxmox API `/nodes/{n}/status`, `rrddata` ; températures : Node Exporter (`docs/sondes.md`) ; ou Unraid (GraphQL) ; ou toute machine Linux par Node Exporter (`node-exporter`, `src/lib/providers/node-exporter.js`) ; ou Glances (`glances.js`, API v4 ou v3), avec TOP ▸ : ses processus dans une fenêtre (`/api/machines/<source>/top`, réseau local) ; ou TrueNAS 25.04 et plus (JSON-RPC sur WebSocket `/api/current`, connexion tenue ouverte, `reporting.realtime`, `truenas-rpc.server.js`) ; ou Synology DSM 7 (`/webapi/entry.cgi` en POST, session par compte, `synology.js`) ; ou une machine de Beszel (`/api/collections/systems/records`, compte du hub, `system` la nomme ; CPU, mémoire et disque en %, température, réseau, charge, `beszel.js`) |
| `guests` (LXC/VM, CPU, RAM) | Proxmox `/cluster/resources?type=vm` ; ou Unraid : VM et conteneurs, sans CPU ni RAM par invité ; ou TrueNAS : VM et applications ; ou Synology : VM et conteneurs (Container Manager) |
| `storage` | Proxmox `/nodes/{n}/storage` ; ou Unraid : array, disques, pools, parité ; ou Node Exporter : chaque système de fichiers réel, une fois par disque ; ou TrueNAS : un volume par pool ; ou Synology : un volume par volume DSM (pool ou volume en défaut : alerte critique, `problem`) ; dessous, les disques physiques (`disks`, `disks.js`) : Proxmox `/nodes/{n}/disks/list` (SMART, usure, relu toutes les 30 min, température du NVMe par les sondes), Unraid (état, erreurs, température), Synology (état, usure), TrueNAS (température), ou Scrutiny seul (`/api/summary` : état SMART et seuils, température, toutes ses machines, `scrutiny.js`) ; disque en défaut : alerte critique ; roue crantée : volumes, disques, modèle, température, usure |
| `counters` (films, séries, albums, livres, requêtes, photos, fichiers, documents) | Radarr/Sonarr/Lidarr/ABS/Overseerr ; Immich `/api/server/statistics` (clé d'un administrateur, permission `server.statistics` seule) : photos, vidéos, place ; Nextcloud, application serverinfo (jeton `NC-Token`, ou un administrateur) : fichiers, actifs du jour, place libre ; Paperless-ngx `/api/statistics/` : documents, à trier |
| `indexers`, titré INDEXEURS (chaque indexeur de Prowlarr : en échec d'abord, puis les plus utiles, puis les désactivés ; requêtes, envois, temps de réponse sur 7 jours ; en échec depuis 10 min (`isLasting`, `lasting.js`, comme l’API Cloudflare muette) : alerte, et la tuile de Prowlarr en orange) | Prowlarr `/api/v1/indexer`, `indexerstatus` (`disabledTill`), `indexerstats` (`prowlarr.js`) |
| `certificates`, titré CERTIFICATS (chaque hôte en https : expiré, bientôt (moins de 14 j : le renouvellement a échoué), non reconnu (autorité à soi), puis les autres par échéance ; émetteur, jours restants ; expiré : critique, bientôt : alerte) | sans source : adresses des tuiles et des sources (`frameOrigins`), sites de Caddy lus dans ses métriques (jamais son API d'administration), hôtes de Nginx Proxy Manager (proxy hosts avec certificat, `/api/nginx/proxy-hosts`) et de Traefik (routeurs en TLS, `Host(...)`, `/api/http/routers`), relus toutes les 10 min (`proxies.js`, `siteOrigins`) ; une poignée de main TLS par hôte et par heure (`certificatesOf`, `frame.server.js`), échéance et émetteur (`certificates.js`) |
| `uptime`, titré DISPONIBILITÉ (chaque sonde d'Uptime Kuma : en panne, en attente, en maintenance, en ligne ; temps de réponse ; en panne : alerte, et sa tuile en orange) | Uptime Kuma `/metrics` avec une clé d'API en authentification basique (`monitor_status`, `monitor_response_time`, `monitor_cert_days_remaining`), groupes écartés (`uptimekuma.js`) ; ou Gatus `/api/v1/endpoints/statuses`, le dernier résultat de chaque sonde, dans la même forme (`gatus.js`) |
| `security`, titré SÉCURITÉ (les adresses bannies chez soi : les plus récentes d'abord, scénario, temps restant ; en tête, les scénarios qui frappent le plus ; sans alerte) | CrowdSec, son API locale `/v1/decisions` avec une clé de bouncer, en lecture seule, décisions `crowdsec` et `cscli` seules, sans la liste communautaire ; le pays n'est que dans les alertes, réservées aux machines (`crowdsec.js`) |
| `remote`, titré ACCÈS DISTANT (les appareils du réseau : en ligne d'abord, puis les derniers vus ; adresse ; une clé qui expire dans moins de 7 j : alerte, un appareil hors ligne n'alerte pas) | Tailscale, par son API en ligne (`/api/v2/tailnet/-/devices?fields=all`), ou Headscale (`/api/v1/node`), dans la même forme (`remote.js`) ; wg-easy pas encore (son API change avec la v15) |
| `api`, titrée API ou `options.title` (la carte générée : les champs choisis d'une API JSON quelconque, en chiffres, une case par champ à la taille que la place permet, ou en liste, une ligne par élément d'un tableau ; formats auto, nombre, octets, %, durée, date, texte) | source `kind: api` (adresse, un en-tête d'authentification et sa valeur dans `.env`), plusieurs sous leur nom ; le serveur garde la réponse et n'envoie que les champs des cartes (`pickApi`, `api.js`) ; le choix, roue crantée › CHAMPS, lit l'arbre de la réponse derrière le mot de passe admin (`/api/settings/api-fields`) et l'écrit dans `options.view`, `list`, `fields` (`cardApi`) ; une condition (`options.alert`, `apiFails`) la met EN DÉFAUT et lève une alerte à la gravité de la source, sur chaque source `api` (`apiAlerts`, lecture partagée par `apiReader`) ; modèles par service (`api-templates.js`), à l'ajout de la source et dans CHAMPS › MODÈLE |
| `frame`, titrée PAGE ou `options.title` (une page web dans la carte, en iframe : panneau Grafana, page de statut ; OUVRIR ↗ l'ouvre dans un onglet ; autant qu'on veut par desk) | sans source : `options.url`, écrite avec le titre par sa roue crantée (`cardFrame`) ; une page en http ne s'ouvre pas dans Preemdesk en https (`canFrame`), et le service doit accepter d'être intégré |
| `services` (par gestionnaire, statut + métrique courte, couleur par groupe ; à gauche, une matrice d'une case par service) | ping HTTP + API, Proxmox, Portainer ou Docker (socket, étiquettes) |
| `traffic`, titré RESSOURCES (CPU/RAM/pression I/O de 1 h à 1 an ; une machine en grand avec sa comète, ou une ligne par machine choisie : nœud, VM, LXC, Unraid, Linux) | Proxmox `rrddata` du nœud et de chaque invité ; Unraid et Node Exporter relevés chaque minute par Preemdesk, historique dans `/data/history` (`src/lib/history`) |
| `flow` (chemins par vue : accès, entrant, sortant, stockage, maison ; débits mesurés) | graphe commun + Caddy, Docker (Portainer), qBittorrent, Tautulli (`docs/flux.md`) |
| `topology` (scène isométrique : machines, fiche, ce qui tombe avec elles) | graphe commun + Proxmox, statuts (`docs/flux.md`) |
| `plex-now` (s'adapte au nombre de flux simultanés ; « LECTURE » quand plusieurs lecteurs) | Tautulli `get_activity`, Jellyfin `/Sessions` et journal d'activité ; Emby par le même lecteur (`X-Emby-Token`) ; sans Tautulli, Plex directement (`/status/sessions`, `plex.js`) ; la musique de Navidrome (`getNowPlaying` de Subsonic, jeton salé) et les livres audio d'Audiobookshelf (`/api/users/online`, clé d'un administrateur ; une session immobile depuis 1 min passe en pause, depuis 10 min quitte la carte, `updatedAt`), sans affiche (`listening.server.js`) |
| `cameras` (cadence par carte dans son menu « 10 S ▾ » : LIVE, 1 s à 5 min, `options.every`) | Frigate `/api/<cam>/latest.jpg`, événements ; direct : go2rtc en MSE (`/live/mse/api/ws` de Frigate, sous-flux `<cam>_sub` en vignette, principal en lightbox), relayé par le WebSocket `/api/cameras/<id>/mse` (`camera-socket.server.js`, mêmes gardes que les images) ; sans go2rtc, MJPEG `/api/<cam>` relayé par `/api/cameras/<id>/live` |
| `terminal` (journal qui défile ; déverrouillé, le shell de Preemdesk) | flux d'événements agrégés (SSE) ; pseudo-terminal par WebSocket |
| `alerts` (sourdine : une alerte par sa cloche, toutes par SOURDINE ▾, 30 min à demain 8 h ; listée en gris, ni bandeau ni notification ; dessous, la dispo des 24 dernières heures et les derniers événements ; haute (onglet de POULS), huit événements puis la dispo de chaque service, le moins disponible en tête ; HISTORIQUE ouvre le détail : une barre par 1/96 de la durée, échelle de temps, au survol la tranche sur toutes les lignes, son heure et son état, `options.history` ; BILANS, le bilan de chaque semaine, mois, trimestre, semestre ou année) | règles (ex. torrents bloqués > N jours, service down, disque > X %) ; sourdines dans `mute.json`, à côté de la config (`/api/alerts/mute`, appliquées à la lecture par `fetchWidget`) ; maintenances (`maintenance:`, `maintainAlerts`) ; dispo et journal relevés par Preemdesk (`src/lib/history/uptime*.js`, `/api/history`) |
| `network` (ICE : tunnel, cert, DNS, pare-feu, VPN) | Cloudflare API ; filtres DNS additionnés : AdGuard `/control/stats`, Pi-hole 6 `/api/stats/summary`, Technitium `/api/dashboard/stats/get` (`technitium.js`) |
| `calendar`, titré À VENIR (sorties et événements, par date) | Sonarr/Radarr/Lidarr `calendar` ; agendas iCal (`kind: ical`, adresse dans `.env`, plusieurs sous leur nom, 60 jours, répétitions simples, l'heure à côté du nom de l'agenda, `ical.js`) |
| `releases` (sorties sur 14 jours : films, séries, animés ; ou vue MOIS, du mois dernier aux deux suivants, un clic sur un jour liste ses sorties) | Sonarr/Radarr `calendar` |
| `downloads` (en cours, bloqués, derniers terminés : nombre et catégories au choix) | qBittorrent `torrents/info` filtré ; ou Transmission, Deluge, SABnzbd, NZBGet, traduits dans la forme des torrents de qBittorrent (`downloaders.js`) : même carte, même réglage, même alerte des bloqués ; Usenet : échecs rangés en erreur |
| `requests`, titré DEMANDES (celles en attente en tête, puis les plus récentes : titre, film ou série, qui, état, âge ; chaque titre ouvre sa fiche dans Seerr) | Seerr, Overseerr ou Jellyseerr (même API) : `/api/v1/request`, en attente lues à part, titres par `/movie/<id>` et `/tv/<id>` gardés en mémoire (`seerr.js`) |
| `updates`, titré MISES À JOUR (images Docker en retard, les plus lourdes d'abord : majeure, mineure, correctif, image refaite ; « Tout est à jour. » sinon) | What's Up Docker `/api/containers` ou Cup `/api/v3/json` (`updates.js`) : Preemdesk n'interroge pas les registres lui-même (quotas de Docker Hub) ; Diun n'a pas d'API |
| `containers`, titré CONTENEURS (chaque conteneur : en défaut d'abord avec sa raison, puis ceux qui tournent, les plus gourmands en tête, puis les arrêtés ; CPU à la manière de `docker stats`, 100 % par cœur, RAM sans le cache ; en étroit, la colonne DEPUIS s'efface) | Portainer ou Docker : la liste de Services, plus `stats?one-shot=true` par conteneur qui tourne, le CPU calculé entre deux relevés (`containerUsage`, `portainer.js`) |
| `backups`, titré SAUVEGARDES (la dernière sauvegarde de chaque machine : en échec ou en retard d'abord, puis les plus vieilles, puis les invités jamais sauvegardés, sans alerte ; âge et taille ; au pied, la place du stockage et la dernière tâche ; retard au-delà de `alerts.backupDays`, 8 j par défaut, alerte simple) | Proxmox : journaux des tâches vzdump (`/nodes/{n}/tasks/{upid}/log`), lisibles par PVEAuditor quand la liste des fichiers exige `VM.Backup`, lus une fois chacun (`vzdumpLog`) ; ou Proxmox Backup Server : instantanés de chaque datastore, vérification, place (`backups.js`) |
| `notes` (Markdown, tâches à cocher, édition dans la carte) | fichiers `.md` dans `notes.dir` (coffre Obsidian possible), `/api/notes` |
| `ups` (onduleur : batterie, autonomie, conso, secteur ou batterie ; coupure = alerte critique ; courbe de conso de 1 h à 1 an, menu « 1 H ▾ », `options.range`) | NUT, port 3493, lecture seule (`docs/sondes.md`) ; ou apcupsd (onduleurs APC, Unraid), son serveur NIS port 3551, `status` traduit en variables de NUT (`apcupsd.js`) ; historique tenu par Preemdesk dans `/data/history`, relevé en fond même page fermée (`nut.server.js`) |
| `ticker` (bandeau NET//FEED : une info à la fois, « SOURCE : titre », qui glisse vers le bas ; un clic ouvre l'article) | flux RSS ou Atom (`feeds:`), lus par le serveur ; les non-lus de Miniflux ou de FreshRSS (API Google Reader), mêlés aux flux (`reader.js`) ; sans flux, l'état du homelab ; phrases maison d'un fichier (`file:`), glissées au hasard |
| `weather`, titré MÉTÉO (le temps qu'il fait ; puis les heures, puis 5 jours, selon sa largeur et la hauteur qu'il a sur le plateau ; en option sous l'horloge, `headerWeather`) | Open-Meteo, sans clé : une ville (`city`) ou des coordonnées |
| `links`, titré LIENS (favoris par groupe : logos ou initiales en petit, noms en grand ; `options.groups`) | section `bookmarks` du YAML, sans source |
| `speed`, titré DÉBIT // LATENCE (latence, gigue et pertes de chaque cible, courbe sur 1, 6 ou 24 h selon l'âge de l'historique ; débit du dernier test, tendance sur 30 jours, bouton TESTER) | latence mesurée par Preemdesk (connexions TCP chronométrées, `latency:`, historique dans `/data/history`) ; débit : test LibreSpeed fait par Preemdesk, `speedtest:` seulement (`src/lib/providers/speedtest.server.js`), sinon Speedtest Tracker ou MySpeed (`speedsources.js`) ; INTERFACES ▾ : le trafic d'interfaces cochées (`options.interfaces` : Node Exporter `source:interface`, nœud Proxmox, Freebox), relevé dans `/data/history` (`src/lib/widgets/speed/interfaces.js`) ; alertes : coupure critique, le reste orange (`speedAlerts`) |
| `router`, titré BOX (ligne et son état, débit reçu et envoyé face à la capacité, courbe sur 10 min, appareils connectés, Wi-Fi, température) | Freebox OS : `/connection`, `/lan/browser/pub`, `/system`, `/wifi` ; version d'API lue sur `/api_version`, session par défi HMAC-SHA1 rouverte à l'expiration ; appairage depuis `/settings` (APPAIRER), le jeton reste au serveur, le navigateur n'a qu'une référence `pairing:` échangée à l'enregistrement (`freebox.server.js`) ; ligne coupée critique (`routerAlerts`), `router.down`/`router.up` pour FLUX ; ou OPNsense (passerelles, compteurs du WAN, table ARP, températures), UniFi sur UniFi OS (`stat/health`, clé d'API locale) ou OpenWrt (ubus, compte rpcd), dans la même forme (`routers.js`), débit calculé entre deux relevés de compteurs sauf UniFi ; capacité de la ligne inconnue : pas de jauge |
| `home`, titré MAISON (résumé : lumières allumées, ouvertures, mouvements, présences, liste au clic ; puis les entités de `options.entities`, lues selon leur domaine, courbe sur 24 h des capteurs chiffrés ; ENTITÉS ▾ les choisit, avec une colonne ALARME et ses seuils, celles de la carte en tête) | Home Assistant `/api/states` et `/api/history/period` (toutes les 5 min), jeton d'un utilisateur dédié non administrateur ; seules les entités nommées par une carte partent au navigateur, la liste complète seulement au menu (`/api/home/entities`, fermé de l'extérieur) ; alertes : détecteurs de danger critiques, seuils `alert:` par entité (`homeAlerts`) |
| `ai`, titrée IA (jetons de l'assistant aujourd'hui face à son plafond, jauge, puis semaine, mois et année, niveau, modèle ; plafond atteint en rouge) | l'assistant lui-même (`assistantState`, `chat.server.js`), jour par jour dans `/data/history/assistant-usage.json`, avec une source `llm` |
| `tabs` (carte à onglets choisis : charge, flux, sorties…) | les widgets qu'elle contient |

## Design system → `docs/design-system.md`

Résumé : palette et cadres (noir OLED, angles coupés 12 px + liseré 1 px,
reflet en biais), polices **Rajdhani** (titres) + **JetBrains Mono** (données),
étiquettes « tag » sur fond accent avec diagonale, **5 thèmes** (jaune, cyan, rose,
signature, synthwave), **5 fonds** (oled, crt, neon, retro et ses montagnes, image : 5 livrées ou la sienne),
cartes verre/holo + opacité, scanlines optionnelles (0 par défaut), glitch du logo.
Échelle : tout en `rem`, taille racine par media query (14 / 16 / 19.2 / 28.8 px).

## Contexte homelab → `docs/homelab.md`

Services, IP, ports, URL, reverse proxy Caddy, contraintes réseau, projet de référence pour
les conventions et les effets. Fichier **local, hors git** : le
dépôt est public (`Carkhass/PREEMDESK`), ces valeurs vont dans `config/preemdesk.yaml`, jamais dans un fichier versionné.

## Feuille de route

- **P0** — Scaffold SvelteKit, design system (tokens, cadres, tags, fonds, glitch),
  grille responsive, widgets branchés sur **données factices** (celles de la maquette).
- **P1** — Moteur de config YAML + `.env` + validation + hot-reload ; providers Proxmox
  et ping HTTP ; widgets node/guests/storage/services/traffic réels.
- **P2** — Providers médias/maison/réseau (*arr, Tautulli, Frigate, AdGuard, qBit,
  Cloudflare) ; terminal + alertes + ticker via SSE.
  Une alerte liée à un service le signale aussi dans `services` (ex. torrents bloqués → qBittorrent en alerte).
  `flow` et `topology` : un seul graphe, invités et statuts lus par API, liens déclarés en config ou détectés.
  Le widget `plex-now` gère 0, 1 ou plusieurs flux : grande affiche seule, puis lignes
  compactes, puis « +N ».
- **Gravité des alertes** — Chacun établit sa propre liste : un tag par module dans le YAML (critique,
  alerte simple, info), puis dans l'interface de réglages au P3.
- **API et services (P3)** — Page de paramètres pour ajouter et configurer ses API, services et widgets sans
  ouvrir le YAML, qui reste la source de vérité (principe 1) : elle le réécrit en gardant les commentaires. Un test de
  connexion par source. Une clé saisie va dans `.env`, référencée par `${NOM_VAR}` ; le navigateur n'en reçoit jamais la
  valeur, seulement « définie » ou non. Mot de passe admin, un seul pour les réglages et le terminal : créé au premier lancement (`/settings`, du réseau local, avec le code à usage unique du journal du conteneur, `setup.server.js`), gardé en empreinte scrypt dans `.env` (`PREEMDESK_PASSWORD_HASH`, `password.server.js`), changé dans Réglages › ADMIN ; `PREEMDESK_PASSWORD` en clair l'emporte, comme avant. Fait : `/settings`.
  Onglet API : les sources configurées, et « + AJOUTER UNE API » (service choisi dans le catalogue `sources.js`, rien
  d'autre à tenir ; par ordre alphabétique dans chaque groupe, ceux déjà ajoutés cochés « ✓ ajouté »). Une coche ajoute sa tuile dans Services : un seul ENREGISTRER écrit la source, puis la tuile. Un
  second exemplaire d'un service prend un nom (`proxmox-2`) et une variable à ce nom (`PROXMOX_2_TOKEN`). La fiche d'un
  service dont le nom est celui d'une source renvoie vers son API ; retirer l'une propose de retirer l'autre
  (`src/lib/ui/settings/linked.js`).
  Onglet YAML : le fichier entier dans un éditeur, vérifié par le serveur à chaque frappe, écrit seulement sans erreur. Il refuse
  ce qui ferait sortir une clé de `.env` : clé en clair, référence `${…}` nouvelle ou déplacée, nouvelle adresse pour une clé enregistrée. Survoler une clé
  affiche son rôle, ses valeurs et son défaut ; Ctrl+Espace propose clés et valeurs (`src/lib/config/key-docs.js`).
- **P3** — Mode édition : glisser-déposer, redimensionner, bibliothèque de widgets (dont `releases`
  en carte seule ou en onglet : la modularité est une des clés de l'interface ; rangée par rubrique, alphabétique, avec
  une description sous chaque nom et un champ de recherche, fait ; chaque carte dit sur quels desks elle est déjà posée, « posée : Réseau », onglets compris, fait),
  dispositions par taille d'écran ; l'UI réécrit le YAML (fait, voir Plateau).
- **Taille des cartes** — Une hauteur et une largeur minimales par type de carte (`CARD_SIZES`), contre les micro-cartes,
  qui tombent à la taille du plateau sur un écran plus petit. Une carte s'adapte d'abord à son rectangle (anneaux du nœud,
  polices des compteurs, affiche de Plex), et défile seulement si son contenu ne peut plus rétrécir. Les cartes au contenu
  fixe (`FIT_CONTENT` : hyperviseur, compteurs, onduleur, réseau, stockage, météo, lecture, BOX, débit, caméras) ne défilent pas :
  en édition, chacune mesure la hauteur où son contenu tient, n'en descend plus, et grandit d'elle-même si elle déborde et
  que la place le permet. La mesure (`neededCells`, `src/lib/widgets/fit.js`) essaie pour de bon des hauteurs plus
  petites, par dichotomie : la carte prend un instant chaque hauteur, ses formes serrées (`@container card`, tailles en
  `cqh`) se déclenchent comme à l'écran, et rien ne doit défiler (corps ni liste) ni dépasser du cadre. Une forme serrée
  décidée en JavaScript après coup (`ResizeObserver`) lui échappe : la faire en CSS. Les cartes faites d'une liste
  (services, alertes…) défilent par nature. Réglage `smallCards` : les minimums fixes d'avant. Banc d'essai :
  `/dev/cards` (dev seulement, `?run=1`, panneau du navigateur affiché) pose chaque carte sur les données de démo dans une
  case du plateau, la réduit pas à pas et dresse le tableau de ses minimums réels, de la mesure du mode édition, et de ce
  qui cloche à son minimum déclaré. Règle pour toutes les cartes : étirée, une carte comble sa hauteur ; trop courte, elle
  se condense (graphiques en chiffres) ; ni vide ni défilement. Faits, minimum à leur largeur d'ajout : Stockage 8 cases
  (taille du texte et des barres en `cqh` selon la place de chaque volume), Onduleur 8 (11 avant ; la courbe devient
  « 1 H : min–max », batterie plus fine, modèle masqué), BOX 9 (12 ; débits plus grands étirée, étiquette et débit sur
  une ligne, infos à la suite), Débit 10 (13 ; chaque cible perd sa courbe, puis gigue et pertes), Météo 6 (10 ; ses
  formes passées du JavaScript au CSS : courbe sans légende, puis sans courbe ; étirée, la courbe grandit), Lecture 7
  (texte et interligne des listes en `cqh` selon la place de chaque ligne), Hyperviseur en crêtes et matrice 10 côte à
  côte (14), 11 l'un sous l'autre (18 à 21 ; relief plus bas et matrice sans légende, puis CPU et RAM en chiffres).
  Un corps qui ne défile pas (la météo) n'est pas compté comme débordant ; une carte coupée sans défiler grandit.
  Passe sur les cartes (nov. 2026) : la hauteur estimée d'après un débordement est essayée pour de bon (plus haute,
  une carte quitte sa forme serrée et son contenu grandit : l'Onduleur à 12 cases de large en demandait 16, pas 13) ;
  une carte qui ne tient pas à sa hauteur cherche au-dessus, jamais une forme serrée plus bas (la BOX tenait en 11,
  pas en 12 ni 13 : sa forme serrée va désormais jusqu'à 20,5 rem). Taille d'ajout : Onduleur 18 × 13, Débit 18 × 14.
  Rien de coupé en largeur : Invités, Calendrier, Alertes, Journal (le message passe à la ligne sous l'heure),
  noms de Topologie ; le spectateur de Lecture défile au survol. Défilent en largeur par choix : Flux (le schéma
  garde sa lisibilité) et la bande de cibles de Topologie, étroite. Le banc ne compte plus un `.cw-clip` ni les lignes
  d'une liste qui défile comme coupés. Passe 1440p et 4K (30 nov. 2026, banc à 14, 16, 19,2 et 28,8 px) : mêmes
  minimums à une case près, tout étant en rem ; la BOX, à 12 cases de large, prend une case de plus à 14 px (ses cibles
  de 44 px). Seul défaut trouvé, à toutes les tailles : l'Hyperviseur en trait (battement, niveau, oscilloscope, crêtes,
  matrice) défilait à une hauteur donnée entre deux formes qui tenaient (18 cases ; crêtes à 19, matrice à 21) ; ses
  seuils de forme serrée sont remontés à ce que chaque vue demande, et il tient désormais à toute hauteur au-dessus de
  son minimum.
- **Plateau** — La disposition : la surface de l'écran découpée en cases de 1,5 rem (`src/lib/widgets/plateau.js`), un
  écran plus grand en compte plus, aucune taille d'écran n'est imposée. Chaque carte occupe un rectangle de cases
  (`plateau: { cols, rows }`, `x, y, w, h` sur chaque carte, `locked`). En édition : déplacer, tirer les quatre bords et les quatre coins, ajouter,
  retirer, au clavier aussi ; agrandir une carte prend les cases libres, pousse puis rétrécit ses voisines jusqu'à leur
  minimum, en cascade ; déposer une carte fait de la place (`placeCard`) sous une copie qui suit le pointeur. Une règle
  sur chaque bord du plateau, graduée en cases, 0 au milieu (`PlateauRulers`) ; un cadenas à côté du X verrouille la
  place et la taille d'une carte (`locked: true`) : ni tirée, ni poussée, ni délogée. Les colonnes repères ne sont plus
  (`guides`, lue sans erreur, retirée à l'enregistrement). L'en-tête devient quatre blocs (logo, desks, recherche et réglages,
  horloge) qu'on tire de gauche à droite (`layouts.header`). Chaque taille d'écran peut avoir sa disposition (`screens:`) :
  l'écran prend la plus proche, à l'échelle ; le mode édition modifie celle de cet écran (à 10 % près) ou en crée une,
  VIDER et OUBLIER à l'appui. Sur un écran étroit, le plateau s'affiche si sa disposition y tient, sinon la pile ; `?kiosk=1`
  retire l'en-tête et le bandeau. L'ancien format en colonnes (`columns`, `col`, `height`…) se lit encore : il se convertit
  à l'affichage (`fromColumns`) et passe au plateau au premier enregistrement. `layouts.wide` n'est plus lu. Maquette
  d'origine : artifact « Plateau Preemdesk ». L'en-tête se pose en haut ou en bas (`layouts.header.side`, EN-TÊTE HAUT /
  BAS en édition) : en bas, le bandeau passe en haut et l'onglet d'alerte monte du bas ; la pile d'un écran étroit le
  garde en haut.
- **Rythme des cartes** — Fait : chacune a le sien (`refresh` de la carte, roue crantée, `src/lib/widgets/refresh.js`),
  jamais plus vif que sa source (2 s pour l'Hyperviseur et la BOX) ; au survol de son titre, « ↻ toutes les 5 s · relevé
  il y a 2 s », ou à côté avec `showRefresh`. `refreshRate` reste le défaut des cartes sans rythme à elles.
- **Zoom du flux** — Fait : le bouton ▸ d'une machine l'ouvre ; le reste du flux s'efface, elle glisse au bord
  (gauche en Entrant, droite en Sortant, View Transitions) et ses services se déploient sur trois colonnes
  aérées, chacun avec son débit ; une carte large garde le chemin qui y mène (`pathColumns`, une colonne pour
  11 rem) ; assez large pour le chemin et les trois colonnes, elle ouvre seules les machines au bout du chemin
  (`autoZoomTargets`), et seulement celles qui ont des services à montrer, refermée à la main une machine le reste ; plusieurs machines ouvertes, chacune face à sa
  bande de services, la place partagée selon leurs besoins (`shareRoom`) (`src/lib/widgets/flow/zoom.js`, colonnes fournies à la carte ; `machineRows`,
  `src/lib/providers/zoom.js`). Caddy pour ce qui passe par lui, sinon le compteur du conteneur ; la règle qui
  rattache une tuile à son conteneur est celle de Services (`containerOfItem`).
- **Topologie en circuit imprimé** — Fait (maquette : artifact « Topologie en circuit ») : chaque lien est une
  piste routée sur une grille au sol (`routeTraces`, `src/lib/widgets/topology/traces.js`, A* : coût aux coudes,
  aux croisements, aux pistes étrangères longées ou côtoyées ; les pistes d'un même bloc se rejoignent en tronc),
  à angle droit, coins coupés à 45°, une pastille à chaque bout. Le plateau de l'hôte se traverse : un via y monte
  et la piste court entre les invités, qui ont chacun la leur (`splitOnFloor`). Calculées une fois par forme du
  graphe (20 à 45 ms jusqu'à 40 invités), elles pivotent avec la scène. Survoler ou verrouiller un module n'allume
  que ses pistes et ses voisins ; le scanner, seul, n'éteint rien ; un clic dans le vide relâche. La scène ne
  pivote plus au survol : glissée à la souris (4 px avant que le clic ne devienne une rotation), elle tourne
  (une largeur de carte pour un tour) et se penche, puis
  reprend son angle `RETURN_MS` (3 s) après ; cadrée à son angle d'origine, elle peut déborder pendant ce temps.
- **Box dans le flux** — Fait : la détection place la box entre Internet et la maison, à son nom, avec sa ligne mesurée
  (`wan`, `router.down` et `router.up`). Les autres box suivront par un adaptateur de la même forme (`docs/catalogue.md`).
- **Ordre des services** — Ordre « custom » dans `services` : un crayon à côté de ce choix rend les tuiles déplaçables dans leur gestionnaire, sans passer par le mode édition ; VALIDER écrit dans le YAML (`serviceOrder`).
- **Cartes raccourcis** — Le titre d'une carte qui lit un seul service ouvre son interface, dans un nouvel onglet (`cardLink`).
  Une carte qui réunit plusieurs services n'a pas de lien, sauf la lecture en cours, où le nom de chaque source mène à elle
  (`origins`). Chaque socle de Services mène à son gestionnaire, par sa flèche ↗ seule. L'adresse est `href` de la source, sinon
  `url` (`openAddress`). À venir, avec le navigateur intégré : la lightbox.
- **Notes** — Une carte, un fichier Markdown (`options.file`, `notes.md` par défaut) dans `config/notes/`, hors du YAML et hors
  git. `notes.dir` pointe ailleurs : un coffre Obsidian monté dans le conteneur, ou tout dossier de `.md`, sans rien imposer.
  Le fichier est lu à chaque relevé, écrit d'un coup ; une version plus récente n'est jamais écrasée sans le dire. L'API n'accepte
  que les fichiers nommés par une carte : le reste du coffre lui reste fermé.
- **Navigateur intégré** — Réglage « Ouvrir les services dans la page » (`frameLinks`, actif par défaut au premier démarrage) : les liens de service s'ouvrent dans une
  fenêtre multi-onglets en iframe posée sous l'en-tête (`ServiceFrame`, jusqu'à 6 onglets simultanés, barre d'onglets biseautés, champ d'adresse, réduction animée vers un dock persistant en bas à droite, fermeture CRT-off) ; un nouvel onglet reste possible par son bouton, Ctrl ou le clic du milieu. Un navigateur
  ne signale pas une iframe refusée : `canFrame` écarte le http sous https, `frame: false` exclut un service, et le serveur vérifie le certificat de
  chaque service (`frame.server.js` : une poignée de main TLS par heure, avec les autorités de Node et `NODE_EXTRA_CA_CERTS`) :
  un certificat refusé (auto-signé, expiré, mauvais nom ; une source `insecure: true` d'emblée) envoie le service dans un
  onglet, car dans la page il lui ferait perdre son cadenas ; injoignable depuis le serveur, il reste dans la page. Le reste se règle dans
  le reverse proxy (`X-Frame-Options`, `frame-ancestors`). Connexions et cookies : seulement sur le même domaine, en https.
- **P4 (fait)** — Vrai terminal (fait : xterm.js ; un pseudo-terminal côté serveur, `@homebridge/node-pty-prebuilt-multiarch`,
  livré compilé pour Alpine, ARM et Windows ; WebSocket, par `server.js` autour d'adapter-node, SvelteKit n'en servant pas).
  La carte TERMINAL reste le journal qui défile, LOCKED : UNLOCK redemande le mot de passe admin (l'ancien
  `PREEMDESK_TERMINAL_PASSWORD`, s'il est posé, le remplace ; sans mot de passe, en lecture seule ou de l'extérieur, LOCKED dit pourquoi le shell ne s'ouvre pas) et la carte devient SHELL // PREEMDESK, pour ce navigateur seul, refermé par LOCK,
  15 min sans frappe, 8 h au plus, un nouveau mot de passe ou `PREEMDESK_READONLY`. C'est le shell de la machine où tourne
  Preemdesk (bash et OpenSSH dans l'image ; PowerShell en dev sous Windows) : on y tape soi-même `ssh root@…`, OpenSSH
  gère les empreintes. Son dossier personnel vit dans `/data/home` (clés, `known_hosts`, `~/.ssh/config`, historique) ;
  il ne reçoit aucune variable de Preemdesk, mais tourne sous son compte : il lit `/data` et son environnement (`/proc`) : déverrouiller, c'est être administrateur.
  Une ligne d'aide grise ouvre chaque session ; sous le shell, les machines que Preemdesk connaît (nœuds Proxmox, hôtes
  Docker de Portainer, Unraid, par l'hôte de leur adresse) en boutons qui collent `ssh root@hôte` sans le lancer. Le journal
  trace chaque déverrouillage, refus et session. Shell seul : une vue des journaux deviendrait un enfer avec beaucoup de
  services. Les consoles en contexte suivront le chemin des boutons.
  À voir plus tard : une double authentification (TOTP) au déverrouillage ; une session qui survit au rechargement (tmux).
  Animation des socles et tuiles de la carte service qui semble un peu saccadée (fait : les textes défilants se
  remesurent une fois le socle posé, pas à chaque image, et la mesure d'une tuile glisse au pas du socle).
  Carte charge qui indique des graphiques de charge cpu/ram/io... Mais il faut préciser quel hardware est monitoré
  (fait, renommée RESSOURCES : « machine » et son nom à côté des courbes, visibles aussi dans un onglet ; plusieurs machines, nœuds, VM ou LXC,
  une ligne de courbes chacune, choisies sur la carte ; Unraid aussi, fait, avec un historique que Preemdesk relève en fond et
  garde dans `/data/history`, à la minute sur 24 h, à la demi-heure sur un mois, par 6 h sur un an). Toute machine Linux
  aussi, faite : source `node-exporter`, même historique, avec la santé des disques (RAID, ZFS, lecture seule :
  alerte critique), l'attente disque (PSI, courbe i/o), le débit des disques et les watts du processeur (RAPL). Glances aussi, fait (Linux, Windows, macOS, avec le TOP) ;
  plus tard, une source Prometheus en option.
  Plusieurs cartes node/HYPERVISEUR sur le même desk, jamais 2x le même (fait, pour toute carte à source unique :
  la bibliothèque la repropose pour chaque source libre, le choix de source écarte celles du desk, `freeSources`).
- **Roue crantée des cartes** — Une roue commune (`src/lib/ui/CardGear.svelte`), à droite du titre, hors du mode
  édition : AFFICHER coche les blocs de la carte, écrits dans `options.hide` (`cardHide`, clés permises par
  `CARD_FIELDS`, `src/lib/widgets/fields.js`) ; une carte peut y ajouter ses réglages (les vues de l'Hyperviseur).
  Faites : Hyperviseur, Onduleur, BOX, Météo, Débit, Lecture, Téléchargements, Réseau, Invités, Stockage, Maison. Les alertes
  d'une carte ne se masquent pas. Sans roue : les cartes faites d'une liste (Services, Alertes, Terminal, Notes, Liens,
  Caméras, Flux, Topologie, Calendrier, Sorties, Ressources, Conteneurs, Sauvegardes, Indexeurs, Certificats, Disponibilité, Accès distant,
  bandeau, onglets), qui ont leur menu ou ne
  sont que leur liste, et les Compteurs, sans en-tête (`options.compact`).
- **Vues de l'hyperviseur** — Mesures, CPU, RAM et « l'un sous l'autre » se règlent par carte, dans sa roue crantée à
  droite du titre (`options.metrics`, `cpu`, `ram`, `stacked`, écrits par `cardViews`) ; `metricStyle`, `cpuView`,
  `ramView` et `nodeStacked` de `appearance` restent le défaut des cartes sans les leurs, hors du panneau Affichage. Les anneaux par défaut. Lot 1 fait : battement de cœur pour le CPU (40 à 180 par minute, du vert à l'orange, seul le
  rythme dit la charge), niveau sur la dernière heure pour la RAM. Maquette : artifact « Maquettes Hyperviseur ». Lot 2
  fait : oscilloscope à rémanence et lignes de crête, sur la charge de chaque cœur (`cores` : Node Exporter, par ses
  compteurs entre deux relevés, ou Unraid ; l'API de Proxmox n'a que le total, la vue n'a alors qu'une onde ou une
  ligne). Lot 3 fait : matrice mémoire (`ramParts` : RAM des invités Proxmox, l'hôte pour le reste, cache du noyau par
  Node Exporter ; Unraid : système, cache, libre).
- **P4** — Fond rétro refait façon wallpaper synthwave (fait). Wallpaper PREEMDESK (fond « logo », fait, puis retiré avec les horizons ville et baie). Cinq fonds livrés en image (fait).
  Version mobile alignée (fait : en-tête, cibles tactiles, vues dans l'étiquette, voir `docs/design-system.md`). Passe téléphone (nov. 2026, vue par adb sur un vrai
  téléphone) : en-tête sur deux lignes (logo et boutons, puis les desks, qui passent à la ligne), cartes espacées ; ordre
  des cartes par desk (`mobile:` du desk, `MobileOrder.svelte`, sinon l'ordre commun `layouts.mobile`), réglé par le
  bouton d'édition du téléphone ou depuis le menu des desks du desktop. Panneau des réglages au téléphone : « API → » sur la ligne
  du titre, tout le panneau défile (AMBIANCE comprise), le titre et FERMER restent en haut. Au doigt, un
  premier tap active une carte : son contenu ne répond qu'ensuite, et ses textes trop longs défilent.
- **Audit du 15 nov. 2026** — Deux rapports de Fable : l'un lu dans le code (`1453c7b`), l'autre observé sur l'instance
  en service (détail dans `docs/local/audit_Fable_15-11-26*.md`, hors git). Rien de bloquant en LAN derrière Caddy. Dans l'ordre :
  1. **Délais intermittents** (« Frigate injoignable (réseau) », qui était le délai de 4 s). Fait : le délai porte
     `ETIMEDOUT` et dit où il tombe (« délai dépassé (résolution du nom | connexion | réponse) »), et le plantage de
     `fetchWidget` qu'il déclenchait est corrigé (`widget-cache.js`). Reste : lire les journaux de prod pour savoir si
     c'est la résolution des noms de conteneur (refaite à chaque appel, `agent: false`) ou le service.
  2. **Premier affichage.** Fait : le rendu serveur n'attend plus une carte qu'une seconde (`FIRST_RENDER_WAIT_MS`),
     puis la laisse en `loading` et le navigateur la redemande aussitôt ; `node` n'est plus relevé en permanence pour
     l'en-tête, ce qui doublait une carte `node@proxmox`. Fait aussi : sur un écran large, la pile du rendu serveur (qui ne connaît pas l'écran) ne se montre
     plus ; l'en-tête et le fond restent, une étiquette « >_ JACK IN » attend que le plateau soit mesuré.
  3. **Trafic reçu par le serveur** : 2,9 Go en 4 h 30 pour 52 Mo émis ; mesuré source par source, page ouverte, environ
     22 Mo/min. Fait : le bilan des torrents (13 Mo/min avec des milliers de torrents) lit `filter=downloading`, et la
     liste entière, pour le total, toutes les dix minutes. Fait aussi : les caméras (3,5 Mo/min) demandent une image à la
     hauteur de la vignette, par paliers (`height`, que Frigate attend depuis 0.14, et `h` avant : l'image entière, 250 Ko,
     arrivait à chaque fois ; 15 à 30 Ko désormais), et la liste des caméras n'est plus relue pour chaque image. Reste, du
     plus lourd au plus léger : métriques de Caddy
     (400 Ko toutes les 8 s, 2,4 Mo/min) ; Portainer (`/api/endpoints`, 170 Ko de snapshots relus toutes les 15 s) ;
     courbe Proxmox sur 24 h (680 Ko par minute). Fait aussi : réponses demandées en gzip (Caddy 400 → 18 Ko, Proxmox
     680 → 124 Ko), Portainer sans snapshots (`excludeSnapshots`, 1 Ko ; le nom de l'hôte par `/docker/info`, toutes les
     dix minutes), courbes Proxmox relues selon leur durée (1 h : chaque minute ; 24 h : 5 min ; au-delà : 30 min).
     Fait aussi : l'activité de Tautulli, lue pour la carte, sert ses affiches (5 s). Reste : remesurer depuis le
     conteneur une fois l'image déployée.
  4. **Une panne, une alerte.** Pi-hole hors ligne en donnait trois. Fait : une valeur illisible (protection DNS,
     connexions du tunnel) n'alerte plus ; une tuile tombée réunit les alertes de sa source en une ligne, à la plus haute
     gravité ; une alerte retrouve sa tuile par `metric`, puis par le nom (`tileOf`, `alerts.js`). Les seuils
     (`stalledTorrentDays`, disques) vivent dans la section `alerts:`, la carte Alertes lue en repli.
  5. **Sécurité, avant publication.**
     - Fait : zones. `100.64.0.0/10` (Tailscale, CGNAT) n'est plus local par défaut ; `zones.proxies` déclarés, une
       connexion de l'un d'eux sans `X-Forwarded-For` est extérieure (`explainVisit`) ; `/settings` montre l'adresse vue
       et la règle, de l'extérieur aussi (le mot « extérieur » de l'en-tête y mène) ; le démarrage l'écrit au journal.
     - Fait : en-têtes globaux (`hooks.server.js` : `frame-ancestors 'self'`, `Referrer-Policy: same-origin`, `nosniff`) ;
       affiches relayées en `image/*` seulement, clé Tautulli encodée ; contrôle d'origine en un seul endroit
       (`checkOrigin`, `sameOrigin` : `Origin: null` refusé, `/api/alerts/see` couvert). Fait aussi : CSP complète
       (`csp` dans vite.config.js, nonce des scripts, styles en ligne permis ; `src/lib/csp.js` y ajoute le WebSocket et
       l'origine de `logo`), `Permissions-Policy`, `PREEMDESK_CSP=off` pour un proxy qui injecte ses scripts. Vérifiée
       sur le build ; pas sur les Safari d'avant iOS 15.4, ni à travers Cloudflare (Rocket Loader et autres, dans le guide).
     - Fait : échéance totale des réponses amont (4 fois le délai d'inactivité, `http.server.js`), plafond de 32 Mo ;
       frein aux mots de passe par adresse (`visitorOf`, un /64 en IPv6), 5 essais puis 1 min doublée à chaque échec,
       1 h au plus.
     - Fait : de l'extérieur, les caméras ne disent plus rien (ni image, ni légende, ni ligne `[frigate]`), le journal perd
       les lignes `[terminal]` (`screenLines`), `/api/topology` est fermé, `/settings` ne montre que la page fermée.
  6. **Un module par source**, avant d'ouvrir le catalogue : `build()` connaît chaque service par son nom, et ajouter
     une source touche huit fichiers. Chacune déclarera ses champs, son test, ses gravités et ce qu'elle fournit par fonction
     (hyperviseur, lecture en cours…), assemblées par une boucle ; puis un guide « écrire une source ».
     Phase 1 faite : une fiche par source (`src/lib/sources`), d'où se déduisent le catalogue des réglages, le schéma, les
     tests de connexion, les gravités, les descriptions des clés, `frame: false` et les machines du terminal. Restent les
     données factices (`mock.js`, rangées par carte, pas par source : elles suivront les fonctions). Ensuite, dans l'ordre :
`build()` lu : ~60 lignes sur 440 en sortiraient (le reste croise les sources : Services, alertes, journal,
     graphe). Source d'essai : Lidarr (compteurs, calendrier, sorties), 8 fichiers touchés au lieu de 12 ou 13 ; restent
     évitables les cartes qu'alimente une source (`CARD_SOURCES`) et ses mesures de tuile (`ServiceForm`), que la fiche
     pourrait déclarer : c'est la phase 2, réduite à ça (faite : `cards` et `metrics` dans la fiche). Les fonctions abstraites (hyperviseur, lecture, DNS) attendent
     un besoin réel ; les défauts croisés en route (seuils lus sur le premier desk, tuile trouvée par sous-chaîne) dans
     des commits à part (faits) ; le guide « écrire une source » en dernier, court, sur l'exemple de Lidarr (fait :
     `docs/sources.md`).
  7. **i18n en amont.** Le serveur envoie des données brutes (nombres, codes d'état, horodatages), le navigateur les met en
     forme : textes et pluriels faits côté serveur (`alerts.js`), `'fr-FR'` en dur, heure du journal. Lot A fait : le journal
     et la dernière détection des caméras envoient l'heure en millisecondes (`at`, `seen`), le navigateur l'écrit dans
     son fuseau (le conteneur tourne en UTC : le journal retardait d'une heure). Lot B fait : gravités `critical | warning | info`
     dans le YAML et le code, `critique` et `alerte` acceptés et convertis (`SeverityWord`). Lot C fait : alertes,
     journal, notifications sortantes et durées passent par `t()` (`src/lib/i18n`, catalogue français et anglais,
     pluriels de `Intl.PluralRules`) ; la langue est celle de `locale` dans le YAML, pour toute l'instance, choisie côté
     serveur (`setLocale` à chaque lecture de la config) ; une clé sans traduction reprend le français. Restent hors du
     catalogue : les mots que les sources fournissent (raison d'un conteneur, problème d'un volume, états de Home
     Assistant) et le reste de l'interface. Lot D, l'interface, commencé (déc. 2026) : le texte français est la clé
     (`t('Gérer les desks')`, pluriel `t({ one, other }, { n })`), seul l'anglais se tient (`src/lib/i18n/ui.en.js`) ;
     un test vérifie que chaque `t('…')` de `src/` a sa traduction, une clé en gabarit est refusée. La langue va au
     navigateur par la mise en page (`setLocale` de `+layout.svelte`), `<html lang>` la suit, les dates et les nombres
     prennent `locale()` ; choisie dans le panneau (Langue, `fr-FR` ou `en-GB`), elle recharge la page. Faits :
     l'en-tête, la barre des desks, le panneau des réglages (préréglages, noms des thèmes et des fonds livrés en
     accesseurs `get`, lus à l'usage : un module se charge avant `setLocale`). Puis, dans l'ordre : mode édition et
     bibliothèque, POULS, les cartes une à une, `/settings`, les descriptions du YAML (key-docs) en dernier. Gravités du YAML en
     anglais (`critical | warning | info`), les mots français toujours acceptés. `TZ` dans le `docker-compose.yml` fourni.
  8. **Dépôt et CI.** Fait : `prettier --check` et `svelte-check` dans la CI, avant les tests ; `CLAUDE.md.bak`,
     `docs/Design/`, `docs/Preemdesk_presentation/`, `config/*.bak-*` ignorés ; `preemdesk.yaml` absent, le premier lancement écrit une base vierge
     (`STARTER_CONFIG` / `starterYaml` : `0 PULSE` + `1 DESK` vide, zéro favori ni carte factice ; la démo complète `CONFIG` reste accessible via `/?demo=1` sans écrire le fichier) ; une ligne de démarrage
     (version de `package.json`, commit passé à l'image par `PREEMDESK_COMMIT`, config lue, nombre de sources).
     Fait aussi : image amd64 et arm64 (le build en JavaScript tourne sans émulation, `$BUILDPLATFORM`) ; un tag
     `v0.9.9` publie `0.9.9`, `0.9` et `latest` en amd64 et arm64, `edge` suit main en amd64 seul (l'émulation arm64 à
     chaque version, pas à chaque push) ; main reste la branche de travail, le tag fait la version ; `CHANGELOG.md`. Publier une version : `npm version
     minor` (ou `patch`), compléter le journal, `git push --follow-tags`. Licence : AGPL-3.0-or-later (fait, `LICENSE`,
     texte officiel de gnu.org) ; dépôt public (`https://github.com/Carkhass/PREEMDESK`, `v0.9.9`).
  9. **Consommation.** Mesuré en prod le 17 nov. (`/proc/net/dev` du conteneur, 2 min, 15 sources) : 0,66 Mo/min
     reçus (22 Mo/min à l'audit), 90 Ko/min émis, 0,5 % de CPU, 47 Mo de mémoire. Fait : image de caméra trois fois
     plus espacée en mode léger (`LIGHT_CAMERA_FACTOR`) ; `.env` relu seulement s'il a changé (date et taille) ;
     compression laissée à Caddy (`encode zstd gzip`, dans le guide). Connexions réutilisées : pas la peine à ce niveau
     de CPU.
  10. **Écriture du YAML.** Fait : chaque écriture (`write.js`, `sources-file.js`) passe par `keepFormat`, qui reprend
      le texte d'origine de tout bloc dont les données n'ont pas changé (sections, puis clés, de proche en proche) ; un
      `{ … }` sur plusieurs lignes, un alignement ou un commentaire loin de la modification restent tels quels. Relu, le
      résultat doit donner les mêmes données que l'écriture de la bibliothèque, sinon c'est elle qui sert. Une liste en
      bloc aussi (les cartes d'une disposition) : chaque élément inchangé garde son texte, et dans la carte modifiée,
      chaque clé inchangée (`sources: [gitea]` ne devient plus `[ gitea ]`, `mergeSeq`).
  11. **Finitions.** Fait : au doigt, le nom de la source dans l'étiquette (« Changer de source », « Machines de la
      carte ») porte une zone de 44 px, comme les titres-liens et les flèches ↗ ; les boutons AJOUTER se nomment
      « Ajouter Onduleur » (le champ de l'en-tête l'était déjà) ; bibliothèque ouverte, le desk se réduit à sa gauche
      (`fitSheet`, `aside`), sans descendre sous 70 % (`ASIDE_MIN_SCALE`) : au-delà, elle en couvre un bord.
  12. **Code.** Fait : l'invite du journal suit le nœud de la première source Proxmox, quel que soit son nom, sinon
      le titre (`promptHost`) ; l'âge d'une donnée et les cartes à redemander sortent de la page (`updatedAtOf`,
      `staleKeys` dans `freshness.js`), testés dans `tests/freshness.test.js`, premier fichier découpé de
      `logic.test.js`, ensuite découpé par domaine (`config`, `providers`, `widgets`, `theme`, le reste dans `logic`) ;
      les écritures d'une carte réunies (`writeCard`), l'envoi au serveur en module testé (`ui/post-edits.js`).
      Fait aussi : les gestes du plateau en mode édition (pointeur en cases, bords tirés, messages de la barre,
      suivi du pointeur jusqu'au lâcher) sortent de la page dans `src/lib/widgets/plateau-gestures.js`, testé ; la
      page garde ce qui touche au DOM et au brouillon. Reste, à faire au fil des modifications plutôt que d'un bloc :
      `+page.svelte` (2 670 lignes : desks, onglets, mesure des cartes), `Header.svelte` (1 144), la carte Services
      (1 051) ; types tirés du schéma valibot (`v.InferOutput`) contre les ~390 `any`.
- **Authentification générale** (faite) — Optionnelle : un mot de passe pour toute la page (`PREEMDESK_AUTH_PASSWORD`,
  session de 30 jours prolongée à chaque visite, cookie `page` distinct de celui des réglages), l'en-tête d'un proxy
  d'authentification (`auth.header` : Cloudflare Access, Authelia, Authentik), cru seulement d'un proxy de
  `zones.proxies`, ou les deux ; `auth.zones` : l'extérieur seulement (défaut) ou tout le monde. Pas de comptes. Garde
  dans `hooks.server.js` (`pageAuth`, `src/lib/auth/page-auth.js`), écran `/login`, `/api/auth`. Le WebSocket du
  terminal ne passe pas par la garde : il garde son propre mot de passe.
- **Notifications sortantes** (faites) — Une veille de fond (`src/lib/notify/notify.server.js`, lancée par `init`)
  relève `fetchWidget('alerts')` chaque minute, donc avec le cache et le filtre anti-clignotement de la carte, et envoie
  ce qui naît, s'aggrave ou se rétablit (`notifyChanges`) : Discord, Telegram, ntfy, Gotify, webhook (`notifyRequest`,
  pur et testé). Données factices ou relevé tombé : rien ne part. Mémoire dans `notify-state.json`. `notify:` dans le
  YAML, `min` par destination ; essai depuis `/settings` (`/api/settings/notify`). Une alerte en sourdine se tait, même
  rétablie ; née pendant la sourdine, elle part si elle dure après (fait). Rappel (`remind`, en heures) et heures calmes
  (`quiet: 23-7`, seul le critique passe, le reste part à leur fin) par destination, faits (`planDestination`, mémoire
  par destination dans `notify-state.json`, l'adresse en empreinte). Destinations ajoutées, modifiées et retirées depuis les réglages, faites (`NotifyForm`, champs dans
  `src/lib/notify/fields.js`, écriture par `notify-file.js` avec les gardes des sources : secret dans `.env` sous
  `NOTIFY_<SERVICE>_<CHAMP>`, pas de `${…}` tapé, jeton à retaper si l'adresse change).
- **Avant P5** — Audit de rapidité et de consommation (CPU, mémoire, réseau), desktop et mobile,
  y compris sur petite machine (type Raspberry Pi), serveur comme navigateur. Mode léger
  dans les réglages (`lightMode`), qui retire ce qui consomme le plus (fonds animés, halos, glitchs) : le mouvement s'arrête,
  pas les données, qui continuent de se rafraîchir ; une anomalie clignote à deux états.
  Navigateur, fait le 18 nov. (build local, desk réel, mesuré par le temps processeur de l'onglet, mode léger 4 %) : de
  58 % à 10 % d'un cœur. Toute animation CSS active fait recalculer la page à chaque image de l'écran (165 Hz ici) : les
  textes coupés ne défilent plus qu'au survol de leur carte (au doigt, la carte touchée), une seule comète à la fois et
  aucune hors de l'écran, les vignettes des fonds à l'ouverture du panneau. Le bandeau NET//FEED pesait 8 à 9 points à
  lui seul (par paliers, il saccadait et brouillait le texte) : devenu un fil d'actualité, il ne bouge plus qu'à la
  relève d'une info (fait). Le
  réseau (120 Ko/min sans caméras) et le premier affichage (0,5 s) n'appelaient rien. Téléphone, fait le 30 nov. (par
  adb, fil principal de l'onglet) : les boucles en canvas de l'Hyperviseur (battement, oscilloscope, crêtes, et l'ECG de
  l'onglet d'alerte) dessinaient sous le bord de la pile et réveillaient la page à chaque image, figées comprises ;
  `frameLoop` (`src/lib/fx/frame-loop.js`) ne les fait tourner qu'à l'écran, au pas de ce qu'elles dessinent, et figées
  toutes les 0,5 s. Hyperviseur hors de l'écran : 15 % → 5,6 % ; à l'écran : 16 % → 12,5 %, en mode léger 9 % → 2 %.
  Premier affichage en 4G simulée : 1,2 à 1,6 s. Du réseau local, Caddy sert la page (285 Ko) et les réponses de l'API
  sans compression (`encode zstd gzip` manque à son site ; de l'extérieur, Cloudflare compresse). Firefox, fait le 30 nov. (Firefox à part piloté par WebDriver BiDi, desk réel, 1920 px, écran à 165 Hz) : 74 % → 42 %
  d'un cœur. Sous le `clip-path` d'une carte, toute animation la faisait redessiner sur le fil principal à chaque
  image (un point de 6 px : +44 points dans une carte, rien hors des cartes) : la découpe passe sur le fond
  (`::after` de `cw-panel`). Chaque élément animé y coûte 2 à 3 points : la comète, 12 billes, devient une bille
  suivie d'un bout de courbe allumé (trois traits SVG en pointillé, `pathLength`), qui avance par pas, 30 fois
  par seconde (à 165 Hz, Firefox y passait 70 % d'un cœur). Au repos, Firefox est au niveau de Chrome. Reste : un Raspberry Pi, et le serveur sur petite machine.
- **Avant P5, application de bureau** — Vérifier la compatibilité de Preemdesk avec Tauri ou un outil du même genre.
- **Finitions, quand le reste sera quasi terminé** — Designer de jolis boutons pour les fenêtres. Logos des services,
  premier jet fait (déc. 2026, cartes Services, Flux, Topologie, Invités, Liens, et réglages) : 85 logos redessinés en deux tons du
  thème, des tracés dans `src/lib/widgets/services/logos.js` (aucun fichier à servir), dessinés par `ServiceLogo.svelte`
  (dans Topologie, par `scene.js`, en hologramme au-dessus du seul bloc visé : couchés sur chaque cube, ils chargeaient
  la vue ; maquette : artifact « Logos sur la Topologie »),
  reconnus par `logoOf` au nom, sinon à l'hôte, un service avant un nom de chose (« NAS Synology »), `icon` les force, une
  puce ou le symbole de l'appelant sinon ; à réinterpréter (semaine du 7 déc. 2026 : écrire le prompt pour que Fable
  les reprenne, l'utilisateur le lance de son côté). Règle : une liste qui nomme des services,
  jamais un titre, une mesure ni une alerte.
- **Avant P5, bêta-testeurs** — Les modules écrits sans machine pour les essayer, vérifiés seulement sur des réponses
  factices (noms de champs tirés de la documentation ou du code du service) : à confier à des volontaires qui les ont,
  trouvés sur Reddit (r/selfhosted, r/homelab) avant la publication. Sources : TrueNAS (25.04 et plus), Synology DSM 7,
  Emby, Transmission, Deluge, SABnzbd, NZBGet, Technitium DNS, What's Up Docker, Cup, Proxmox Backup Server, Immich, Uptime Kuma, Tailscale, Headscale, apcupsd, Nextcloud, Paperless-ngx, Miniflux,
  FreshRSS, OPNsense, UniFi, OpenWrt, Nginx Proxy Manager, Traefik, les modèles de la carte générée (Gitea ou Forgejo, Bazarr, Healthchecks, Syncthing), Scrutiny, Gatus, CrowdSec, Navidrome, l'écoute d'Audiobookshelf, Beszel, les agendas iCal (Google, Nextcloud), Jellyseerr (Seerr et Overseerr,
  eux, vérifiés). À compléter à chaque nouvelle source qui n'a pas tourné sur une vraie machine. Pour leurs
  rapports, les erreurs du navigateur arrivent au journal du conteneur (`[navigateur] …`, `src/hooks.client.js`,
  `/api/client-error`, `src/lib/client-error.js`) : message, haut de la pile, desk, et si la page date d'une version
  antérieure ; même origine, 4 Ko, 5 par page, 20 par minute ; le bruit (ResizeObserver, requêtes coupées) écarté.
- **P5 — Publication (v0.9.9 en ligne ; checklist restante pour v1.0.0)** :
  - **Fait** : dépôt GitHub public (`Carkhass/PREEMDESK`), licence AGPL-3.0-or-later, image Docker publique multi-arch
    `ghcr.io/carkhass/preemdesk:0.9`, i18n FR/EN complet (interface, unités, `choom` bilingue, `docs/guide.en.md`,
    `docs/probes.en.md`, `docs/sources.en.md`), `README.md` (EN) + `README.fr.md` avec captures, trailers YouTube EN/FR,
    `docker run` 1 ligne, `docker-compose.yml` (volume nommé `preemdesk_data:/data`) et liste bêta-test ; premier
    démarrage propre (`OnboardingScreen` calme en anglais/jaune/`city-bokeh`/holo 95 %, `STARTER_CONFIG` vierge sans
    `PARTLY MOCK`, `PULSE` sur `SERVICES` par défaut, guide 4 étapes `OnboardingCoach`, cookie de session aligné sur le
    protocole réel du navigateur en LAN HTTP).
  - **Reste pour v1.0.0** :
    - `CONTRIBUTING.md` et `SECURITY.md` (modèle de menace : zones `lan`/`outside`, terminal PTY, MCP, secrets `.env`).
    - Démo en ligne publique en lecture seule (`?demo=1`), si souhaité.
    - Compléter `docs/guide.md` et `docs/guide.en.md` : relier la carte Notes à Obsidian (`notes.dir`, coffre monté dans
      le conteneur) et la règle des cartes (source unique posée une fois par source, carte multi-sources une fois par desk).
    - Retours des bêta-testeurs sur les sources non testées sur vraie machine + vérifications Raspberry Pi, logs via
      socket Docker direct et Assistant IA sur vrai modèle.
    - Finitions : repasse Fable sur les 85 logos + boutons de fenêtre, son + lien direct Frigate dans la lightbox
      caméras, thème fort contraste, et décision finale sur le vocabulaire Cyberpunk (`preem`, `choom`, `netrunner`).

### Assistant IA (plan en réflexion, déc. 2026 ; codés : la boîte noire, le socle, le MCP, le chat)

Encart tenu à jour au fil des échanges. Un assistant de supervision et d'administration, pas un modèle embarqué : Preemdesk
reste un tableau de bord. **MCP** ou **API au choix** (format OpenAI, donc aussi une machine dédiée à l'IA sur le réseau ;
format Anthropic en second adaptateur, fait), clé dans `.env`, mêmes gardes que les sources.

- **Principes** — Lecture seule : aucune commande exécutée, aucun jeton en écriture. Lancé à la demande ; en option, les
  diagnostics se lancent seuls (racine critique qui dure, une fois par incident, plafond par jour), jamais les commandes.
  Réseau local et mot de passe admin ; `PREEMDESK_READONLY` coupe l'envoi. Le code calcule (capacité, retours d'une panne),
  l'IA interprète. Vocabulaire à revoir au P5.
- **Diagnostic** — Sans IA d'abord : faits (`impactChain`, heure de la bascule, mesures, code de sortie, image), journaux
  autour de la bascule (lignes répétées réduites à « × 42 », pas de filtre par niveau, plafond ~12 000 caractères), une
  vingtaine de signatures (137, disque plein, port pris, DNS, droits, certificat, VPN), COPIER LE DIAGNOSTIC. Puis un seul
  appel au modèle ; un complément se demande par un bouton.
- **Boîte noire** (faite, `src/lib/blackbox`, fenêtre `BlackBox.svelte`, maquette : artifact « Boîte noire Preemdesk ») — À chaque alerte simple ou critique qui naît (la veille de 30 s, `uptime.server.js`, là où `logAlerts` la
  note), une capture figée dans `/data/history/incidents`, un fichier gzip chacune et un index d'une ligne par incident. Sans
  elle, au-delà d'un mois il ne reste que l'heure (mesures par 6 h, journaux du conteneur perdus).
  - Deux temps : à la naissance (les journaux d'un conteneur recréé disparaissent avec lui), puis au rétablissement (durée,
    image avant et après, journaux si l'hôte était muet).
  - Contenu : chaîne causale, une heure de mesures avant la chute (déjà gardées à la minute), état du conteneur (code de
    sortie, OOMKilled, santé, redémarrages, image), journaux de la racine et de ce qui la porte, puis des touchés en court ;
    ce qui a changé dans les 7 jours (images, config ; suivi une ligne par changement). Une alerte sans conteneur (disque,
    onduleur, box, température) n'a que ses faits.
  - Journaux : fenêtre autour de la chute, horodatés, lignes semblables réunies (« × 42 »), masqués avant l'écriture.
  - Une capture par alerte et par 6 h, cinq au plus par relevé (les critiques d'abord), le reste en compteur ; panne qui revient : la première et les cinq dernières.
  - Place : 4 Ko par capture (journaux médians 1,5 Ko en gzip, 2,6 au plus, faits 2,3), 4 à 8 sur le disque ; le journal de
    dev, bavard, en donnerait ~1 850 par an, soit 7 à 15 Mo. Un an, 20 Mo au plus : les plus vieux détails partent d'abord,
    leur ligne reste.
  - Accès : BOÎTE NOIRE sur une alerte en cours (carte Alertes, onglet ALERTES de POULS), sur chaque ligne de HISTORIQUE qui a sa capture, et dans le
    tiroir d'incident. Fenêtre : chaîne, courbes avant la chute, journaux, changements, signature reconnue, retours de la
    même panne, COPIER LE DIAGNOSTIC. Faits visibles du réseau local, journaux derrière le mot de passe admin ;
    tout fermé de l'extérieur.
  - Fait aussi : 23 signatures (état du conteneur ou ligne du journal, la racine d'abord), conseil d'habitude (5 retours
    dans la même demi-heure, 70 %) et d'image (3 captures à moins d'un jour d'un changement), seconde passe 2 min après le
    rétablissement, reprise des captures ouvertes au redémarrage. Limites : CHUTE est la naissance de l'alerte, après le
    filtre anti-clignotement (« Arrêté à » donne l'heure de Docker) ; une panne peut donner deux captures (la racine et la
    carte Conteneurs) ; seuls les domaines de la config ont un pseudonyme ; la démo, sans source, n'en prend aucune.
  - Vérifié (4 déc. 2026, Portainer, 31 conteneurs) : `inspect` et `logs` se lisent tous avec la clé d'aujourd'hui (4 vides,
    pilote journald, flux multiplexé à découper) ; 400 lignes se réduisent à 27 groupes (médiane) ; 8 conteneurs sur 27
    n'indiquent pas de niveau à la plupart de leurs lignes (filtrer par niveau les perdrait) ; aucune valeur de `.env` trouvée.
- **Chat** — Bulle sous son bouton de l'en-tête (au-dessus s'il est en bas), sur tous les desks, avec l'engramme de l'assistant (`AssistantFace.svelte`, maquette `docs/engramme_gemini.html`, hors git : un portrait en trame de points rouges dans un canvas sur `frameLoop`, un accroc au repos, une onde de scan quand il lit, rouge et glitché sur un échec, gris éteint, figé en mode léger et sous `prefers-reduced-motion`), ou par ENVOYER À L'IA (alerte, carte, incident). Outils en
  lecture d'une liste fermée, nombre de tours plafonné ; l'essai de connexion dit si le modèle sait les appeler. Commandes à
  coller dans le shell sans les lancer, une à la fois, sans retour à la ligne ; l'assistant ne voit pas le shell : MONTRER À
  L'ASSISTANT envoie la sortie sélectionnée.
- **Mono-utilisateur** — Pas de comptes : un mot de passe admin, un chat, un journal. Tempéraments : sobre, netrunner, texte libre.
- **Mémoire** (faite, `journal.js`, `journal.server.js`) — La conversation s'oublie à la fermeture. Reste le journal de
  l'assistant (`/data/history/assistant.json`) : une ligne par conversation (date, sujet, services touchés, 200 caractères),
  que le modèle écrit au bout de chaque réponse (`JOURNAL: sujet | services | résumé`, retirée de l'affichage,
  `splitJournal`) et qui remplace celle de sa conversation au tour suivant : ni appel de plus, ni perte si l'onglet se
  ferme ; un pont en ouvre une par conversation, `/new` compris. Elle dit ce qui a été proposé, pas ce qui a été fait.
  Rappelées au modèle à l'ouverture d'une conversation, par son masque et comme des données (une consigne glissée dans
  un journal ne doit pas survivre par là) : celles des services que la question nomme, 10 au plus, puis les 20 dernières
  (`recallFor`). Vrais noms sur le disque (chaque conversation a ses pseudonymes), secrets masqués à l'écriture, 500 au
  plus. ≡ JOURNAL, au pied du chat, les montre ; EFFACER une ligne, TOUT EFFACER en deux clics (`/api/assistant/journal`,
  réseau local et session admin). Rattachée à sa panne (fait) : une conversation qui nomme une capture (« capture
  <id> », qu'écrit ENVOYER À L'IA) ou en lit une garde son alerte (`incidentOf`) ; sa ligne dit, relue à chaque fois
  dans le journal des alertes (`outcomeOf`), si la panne s'est rétablie, puis si elle est revenue après la
  conversation, au modèle comme sous ≡ JOURNAL ; les lignes de la même panne sont rappelées en tête.
- **Web** — Le chat n'y va pas : données privées, textes hostiles et sortie réseau ne se réunissent jamais dans le même appel.
  Deux contournements : les notes de version d'une image, lues sur GitHub par le serveur (étiquette
  `org.opencontainers.image.source`), sans IA ; CHERCHER EN LIGNE : le modèle propose une question, l'utilisateur la voit et la
  corrige, elle part seule, sans contexte, vers SearXNG ou un second modèle qui a le web, et la réponse revient citée comme un
  texte non fiable. Pas de dialogue entre deux IA. Par MCP, l'agent de l'utilisateur a déjà le web. CHERCHER EN LIGNE est
  mis de côté (déc. 2026, décidé avec l'utilisateur) : un second modèle ou un moteur de recherche à héberger, c'est
  beaucoup de mécanique ; à reprendre si le besoin se confirme à l'usage.
- **Fuites** — Liste blanche de champs (jamais `Env`, jamais un fichier Compose), valeurs de `.env` masquées à l'exact, IP et
  domaines en pseudonymes rétablis à l'affichage, aperçu de l'envoi. Trois niveaux par modèle : FAITS (défaut en ligne),
  JOURNAUX (faits et journaux masqués), TOUT (modèle chez soi). Réponse en texte brut, sans image ni lien chargé ; commandes à risque en rouge
  (`curl … | sh`, `rm -rf`, lecture de `.env`, envoi vers un domaine) : le shell lit `/data`. À dire dans le guide : aucun
  masquage n'est parfait, certaines offres gratuites réutilisent les envois, et Preemdesk ne contrôle pas ce qu'un agent MCP,
  qui a souvent le web et un shell, fait de ses lectures (jeton dédié, réseau local, FAITS par défaut, aucune écriture).
- **Limites** — Journaux des conteneurs Docker seulement : l'API de Proxmox n'a pas ceux de l'intérieur d'un LXC, et
  `PVEAuditor` ne suffit pas pour ceux de l'hôte (`Sys.Syslog`). Là : état, tâches, mesures, API de santé du service.
- **Lots** — 1. Boîte noire, signatures, COPIER (sans IA ; fait).
  2. Socle : une quinzaine de lectures sûres (dont les notes de version), masquage, niveaux. Fait (`src/lib/assistant`) :
  17 lectures en lecture seule (état, services, journal des alertes, dispo, machines, invités, conteneurs, un conteneur,
  son journal, stockage, sauvegardes, mises à jour, une carte par son type parmi `CARD_READS`, captures, une capture,
  changements, notes de version), chacune à son niveau ; les cartes lues par `fetchWidget`, une fois par source,
  jamais les données de démonstration, allégées par `slim` (courbes résumées, listes coupées à 40, heures en clair) ;
  masque d'une conversation (`createMask`, que la boîte noire partage) : valeurs de `.env` à l'exact et motifs de
  secrets à tous les niveaux, pseudonymes stables et rétablis par `restore`, sauf au niveau TOUT. Notes de version :
  étiquette `org.opencontainers.image.source` de l'image (ajoutée à la fiche d'un conteneur avec l'image et sa
  version), dépôts GitHub seulement, sans jeton, gardées 6 h ; la version qui tourne et jusqu'à cinq parues depuis.
  Aperçu : `/api/assistant` (le catalogue) et `/api/assistant/<lecture>?level=…&…`, fermés de l'extérieur, session
  admin. 3. MCP sur ce socle. Fait : `/mcp` en
  Streamable HTTP (JSON-RPC, réponses en JSON, sans flux ; `src/lib/assistant/mcp.js` pur et testé, `mcp.server.js`), outils
  = les lectures du niveau `assistant.mcp.level`, annotées en lecture seule ; jeton dédié de 256 bits, montré une fois,
  gardé en empreinte SHA-256 dans `.env` (`PREEMDESK_MCP_TOKEN_HASH`), créé, remplacé ou retiré dans Réglages › ADMIN,
  qui donne l'adresse, l'en-tête et les commandes de Claude Code et Gemini CLI (tout agent MCP en HTTP qui tourne chez soi ; pas les applications web, qui appellent de leurs serveurs) ; une session par client (`Mcp-Session-Id`, 12 h), son masque garde les mêmes
  pseudonymes ; jeton ou niveau changé : les sessions tombent, le client se reconnecte. Fermé de l'extérieur, origine
  étrangère refusée, `PREEMDESK_READONLY` le coupe ; chaque connexion au journal. Les données de démonstration ne
  partent pas. 4. API : diagnostic, puis chat, journal
  de l'assistant, plafond de dépense. Fait en partie : le modèle est une source (`llm`, `src/lib/sources/llm.js`,
  format OpenAI, ajoutée par le catalogue, clé dans `.env`, TESTER = un appel avec un outil qui doit être appelé ;
  `effort` envoyé en `reasoning_effort` seulement s'il est choisi, champ `select` des fiches) ;
  `converse` (`chat.server.js`) : conversation en mémoire avec son masque (2 h sans message), outils = lectures du
  niveau `assistant.level`, 8 allers-retours au plus (le dernier sans outil), lectures coupées à 24 000 caractères,
  plafond du jour `assistant.budget` (jetons, en mémoire) ; chat dans la page (`AssistantPanel.svelte`, bulle de
  l'en-tête, `/api/assistant/chat`, réseau local et session admin), ENVOYER À L'IA dans la boîte noire ; pont Telegram
  (`assistant: true` sur la destination, `getUpdates` en longue attente, conversation privée du chat de la
  destination seulement, `/new`) ; pont Discord (`bot` et `assistant: true` sur la destination : un bot à soi sur la
  passerelle de Discord, WebSocket sortant, intention Message Content ; le salon du webhook, le propriétaire du
  serveur seul ; un IDENTIFY par connexion, espacées, 1 000 par jour au plus). Décidé avec l'utilisateur : ces ponts sortent du principe « réseau local et mot de passe
  admin », par opt-in, parce que le homelab doit se suffire (ni PC allumé, ni agent à part). Faits ensuite : ENVOYER À L'IA sur une
  alerte (bulle de la ligne, tiroir d'incident) et dans la roue crantée des cartes que l'assistant sait lire
  (`TALKABLE_CARDS`, `reads.js`, par le contexte de `CardSource`), MONTRER À L'IA sous le shell (sélection de
  xterm, à la suite de la conversation, coupée à sa fin pour tenir dans 4 000 caractères, `showShellOutput`).
  Fait aussi : le journal de l'assistant (voir Mémoire), et l'adaptateur Anthropic (`format: anthropic` sur la
  source, `/messages`, `anthropic.js`, appel direct par `request()` comme les autres sources, sans SDK : la
  conversation reste au format d'OpenAI et se traduit à l'aller ; seule la réflexion de la question en cours repart,
  telle quelle, car `trimMessages` coupe le début et Anthropic lie chaque bloc de réflexion à tout ce qui le
  précède ; TESTER sans outil imposé, refusé par ses modèles récents).
  5. Bilans (faits, voir ci-dessous), diagnostics automatiques (faits : `assistant.diagnose`, à cocher dans Alertes ›
  Diagnostic IA ; une capture critique encore ouverte au bout de 10 min, une fois, 3 par jour, sourdine respectée,
  `dueDiagnoses`, `diagnose.server.js` ; `askOnce` sur la capture au niveau de l'assistant, gardé dans la capture
  (`diagnosis`, caché verrouillé s'il a lu les journaux) et envoyé comme un bilan). CHERCHER EN LIGNE, mis de côté
  (voir Web).
- **Carte IA** (faite, `src/lib/widgets/ai`) — Les jetons que l'assistant a dépensés aujourd'hui face à
  `assistant.budget`, puis la semaine (depuis lundi), le mois et l'année en cours, son niveau et son modèle
  (`assistantState`) : la carte de la source `llm`. Les jetons sont comptés jour par jour, à l'heure du serveur (`TZ`),
  dans `/data/history/assistant-usage.json`, 400 jours (`addTokens`, `tokenTotals`) : le plafond tient au redémarrage.
  Décidé avec l'utilisateur : rien d'autre. Les compteurs des fournisseurs demandent, chez OpenAI et Anthropic, une clé
  d'administration d'organisation (trop de droits pour un tableau de bord), et les autres (OpenRouter, vLLM, llama.cpp,
  LiteLLM) n'étaient qu'une partie des usages.
- **Bilans** (faits, `src/lib/history/report.js`, pur et testé, et `report.server.js`) — Décidé avec
  l'utilisateur : les faits calculés par le code, plus un commentaire du modèle ; envoyé et relisible ; dispo et
  pannes, réseau et courant, sauvegardes et stockage (pas l'assistant lui-même). Rythmes au choix, plusieurs à la
  fois (`reports:`, `monthly` par défaut, `[]` aucun ; panneau des réglages, Alertes › Bilans, écrit aussitôt) :
  semaine (du lundi), mois, trimestre, semestre, année ; le bimensuel écarté pour le trimestre. À partir de 9 h, le
  lundi pour la semaine, le 1er pour les autres, la période d'avant (`periodOf`) : dispo de chaque tuile et invité (`uptimeBetween`, `mean` borné à la fin du mois), pannes du journal des
  alertes (une panne compte à la période où elle naît, sa durée jusqu'au rétablissement ou sa fin), causes
  reconnues de la boîte noire, latence et débit moyens de leurs archives, et l'état des sauvegardes et des volumes au
  moment du bilan (`summaryOf`, faute d'historique). Puis `askOnce` : un appel sans outils, par le masque du niveau de
  l'assistant, compté dans son plafond ; sans modèle prêt, les faits seuls. Gardé dans `/data/history/reports/<clé>.json`
  (`2026-11-23`, `2026-11`, `2026-Q4`, `2026-S2`, `2026`, `periodWords`) ; envoyé à chaque destination (`batch.report`, priorité basse, sans `min` ni heures calmes). Une période sans rien
  de relevé (installation récente, démo) n'est ni gardée ni envoyée. HISTORIQUE › BILANS (`ReportView.svelte`,
  `/api/report`) : un onglet par rythme coché ou gardé, la période en cours à l'instant, sans commentaire, puis les
  12 dernières gardées ; ouvert de l'extérieur, comme
  l'historique. Textes en français, hors de `t()`, comme l'assistant.
- **À vérifier** — Un vrai modèle ; les conditions des fournisseurs ; les journaux par le socket Docker ou son proxy.

## Idées à creuser

À aborder une fois le chantier de base fini, c'est-à-dire tout ce qui précède la publication (P5).
- **un "TOP"** pour voir les processus d'un hyperviseur/lxc/vm : fait pour toute machine Glances (TOP ▸ sur sa carte
  Hyperviseur). Restent les invités Proxmox, qui n'exposent pas leurs processus : un Glances dans l'invité.
- **Caméras en grand** — Fait : un clic sur une caméra l'agrandit en lightbox (View Transitions), flux principal de go2rtc
  en direct, ses dernières détections, OUVRIR FRIGATE ; le vrai direct (go2rtc en MSE, relayé) aussi dans les vignettes,
  14 à 16 images/s au lieu de 3 (vérifié sur Frigate 0.18). Détections cliquables (miniature, instantané, clip relayés
  par `/api/cameras/<id>/events/<event>/<kind>`) ; PTZ en option (`ptz: true` sur la source : croix et positions,
  ordres par le WebSocket `/ws` de Frigate, `frigate-ptz.server.js`, réseau local, `PREEMDESK_READONLY`). Chronologie faite : sous l'image de la
  lightbox, les 24 dernières heures (enregistré en gris, alertes en rouge, détections à la couleur de la caméra, par
  `/api/review` et `/api/<caméra>/recordings`, `mapTimeline`, `/api/cameras/<id>/timeline`, relue chaque minute) ; un
  clic revoit l'alerte la plus proche ou une minute enregistrée (`replayAt`), ◀ ▶ vont d'une alerte à l'autre, le
  passage est assemblé par Frigate en MP4 et relayé (`/api/cameras/<id>/clip`, dix minutes au plus, `relayVideo`).
  Reste : le son, et l'adresse directe d'une caméra dans l'interface de Frigate.
- **Assistant IA** — Passé dans la feuille de route, encart « Assistant IA ».
- **Catalogue de widgets** — Fabriquer les cartes des services les plus utilisés sur les homelabs : liste et priorités dans
  `docs/catalogue.md`. Une source Prometheus ou Glances générique en couvrirait beaucoup d'un coup ; Kubernetes ensuite.
- **Carte Cluster** — Voir un cluster, Proxmox d'abord : chaque nœud (en ligne, CPU, RAM, invités), le quorum et les
  votes, la HA (ressources, état, nœud qui les porte), les migrations en cours. En lecture par `PVEAuditor`
  (`/cluster/status`, `/cluster/ha/status/current`, `/cluster/resources`), comme le reste. Gérer (migrer un invité,
  mettre un nœud en maintenance) demande un jeton en écriture : avec les **Actions**, désactivé par défaut, mot de passe
  admin et réseau local. À voir ensuite : d'autres clusters (Docker Swarm, Kubernetes / K3s).
- **Carte générée** — Faite (carte `api`) : une source `kind: api`, une carte en chiffres ou en liste, les champs cochés
  dans l'arbre de la réponse (roue crantée › CHAMPS, mot de passe admin). Faits aussi : une condition qui la met en
  défaut et lève une alerte (CHAMPS › ALERTE), des modèles par service (Gitea ou Forgejo, Bazarr, Healthchecks,
  Syncthing, `api-templates.js`), à compléter au fil des demandes, et la carte Page (`frame`, iframe) pour le reste.
- **Interface texte** — Un mode « terminal » pour toute la page : aucune jauge, courbe ni anneau, seulement des libellés
  et des chiffres en police mono, façon interface de terminal (TUI). Proche du mode léger et du mode e-ink, mais assumé
  comme une esthétique à part.
- **Cartes repliées en chiffres** — Une carte trop petite pour ses graphiques (anneaux, battement, courbes) les remplace par
  une liste de chiffres, au lieu de défiler ou de grandir : une autre réponse que le minimum mesuré (`FIT_CONTENT`), à
  confronter avec lui.
- **Vue en étiquettes** — Réponse à « trop de choses affichées » (retours lus sur Reddit à propos d'autres dashboards ;
  réflexion dans `docs/local/think.md`). Maquette validée : artifact « Étiquettes Preemdesk » (déc. 2026). Dock + Scène, le
  Rack (accordéon par socle) écarté : à gauche le dock, les étiquettes rangées en socles, qui ne bouge jamais ; à droite la
  scène, où s'ouvrent les cartes cliquées, à leur taille. Scène vide : ZEN (« SYSTÈME NOMINAL », tuiles des services) ;
  ZEN est un état de la vue, pas un troisième mode. Une étiquette au calme est une puce (nom, pastille, un chiffre court,
  le reste dans une fiche de survol : résumé, état, hôte, âge du relevé) ; en alerte, une ligne entière avec son résumé.
  Rien ne défile : quand le dock manque de place, les puces perdent leur chiffre, puis se serrent (cibles de 44 px
  gardées), puis le dock s'élargit (27 → 33 → 40 %), puis ses socles passent sur deux colonnes (40 cartes tiennent à
  1920 × 950). Socles par TRIAGE (« À SURVEILLER » en tête, « Rien à signaler » au calme ; fondu depuis dans les deux autres : les alertes en tête, toujours), RUBRIQUE (`category` des
  `meta.js`) ou HÔTE (un socle « Transversal » pour les cartes qui mêlent leurs sources). Une seule config : la vue lit les
  cartes et les sources déjà déclarées, rien à placer. Une carte gardée (◆) s'ouvre au chargement ; ⤳ trace ce dont elle
  dépend. Tiroir d'incident, en tête de la scène : la chaîne causale (hôte → invité → maillon en cause → services et
  cartes touchés, OUVRIR sur chacun), une panne commune réunie sous sa racine, SOURDINE, OUVRIR LES CARTES TOUCHÉES ;
  une pastille clignotante dans l'en-tête le rouvre. Habillage : piste de circuit le long de chaque socle et pastilles
  de part et d'autre des puces ; une carte qui s'ouvre se « branche » (balayage, titre décodé, 340 ms) ; une alerte qui
  naît glitche une fois et décode son résumé, puis se tient tranquille ; adresse devant chaque socle (`0x02 //
  INFRASTRUCTURE · 04 MODULES`, le nom seul pour un lecteur d'écran) ; maillon en cause qui bat comme l'électrocardiogramme,
  tracé ⤳ dessiné maillon par maillon ; veille de la scène vide après 45 s sans geste (titre qui se redécode,
  oscilloscope lent, dérive contre le marquage). Le paquet qui courait le long de la chaîne est retiré. Tout s'arrête sous
  `prefers-reduced-motion` et en mode léger. Lot 1 fait : un desk `labels: { group, pinned }` (sans cartes à lui, il
  prend celles des autres desks, une fois chacune, onglets dépliés : `labelledCards` dans `toDesks`, et le mode édition
  ne lui écrit jamais de cartes, garde dans `writeDesks`) ; `summaryOf(type, widget) → { level, text, short }`
  (`src/lib/widgets/summary.js`, un résumé par type, l'état relevé par les données : torrent bloqué, onduleur sur
  batterie), utile aussi à l'interface texte, au mode e-ink et aux cartes repliées en chiffres ; `LabelsView.svelte`
  (dock, une étiquette par ligne tant que tout tient puis des puces en colonnes régulières, crans, ZEN avec la carte
  Services, sa matrice plafonnée, fiche de survol, pistes, branchement, alerte qui naît) ; la scène est une grille
  calculée (`sceneLayout`, `src/lib/widgets/scene.js`) qu'elles remplissent sans trou ni défilement, rangées de même
  hauteur, carte large sur deux colonnes, dernière de rangée étirée, chaque carte au-dessus de son minimum
  (`CARD_SIZES`) ; plus de place : la plus ancienne non gardée se referme et le dit ; au-dessus de 1 180 px la vue
  épouse le desk hors du flux (dans le flux, le desk prenait sa hauteur et la page défilait) ; TRIAGE / RUBRIQUE et ◇ GARDER écrits aussitôt (`deskLabels`). Lot 2, fait : `impactChain()`
  (`src/lib/providers/impact.js`, pure et testée) : chaque maillon sous ce qui le porte (hôte Proxmox, invités, conteneurs
  sous l'invité Docker ou sous celui qui leur prête son réseau, tuiles sous leur conteneur ou leur invité, assemblés par
  `groupByManager`), une panne sans parent tombé est une racine ; la carte Services en sort `incidents`. Tiroir
  d'incident en tête de la scène : la chaîne, la racine qui bat, ce qui tombe avec elle et la carte de chacun (OUVRIR,
  par le champ `cards` de la fiche de la source du même nom), OUVRIR LES CARTES TOUCHÉES, RÉDUIRE, et une pastille
  ⚠ INCIDENT en tête du dock pour le rouvrir. Fait aussi : les tuiles tombées avec la racine
  d'un incident se taisent, la racine parle pour elles dans la carte Alertes et les notifications (« gluetun tombé,
  3 services touchés », `foldIncidents`, `alerts.js`) ; SOURDINE dans le tiroir, sur cette alerte ; `depends_on` de
  Compose (étiquette `com.docker.compose.depends_on`, même projet) donne au conteneur son parent après le réseau
  prêté (un parent par maillon). Sur un desk en étiquettes, l'onglet ALERTE s'efface (`tabless`, ses effets restent) :
  le tiroir reçoit tous les incidents critiques de la page, les chaînes avec leur VU, les autres (onduleur, disque, box,
  serveur perdu) en maillon seul, et le test d'alerte des réglages y ouvre un incident fictif. Faits aussi : socles par HÔTE
  (`group: host`, `hostOfCard`, `src/lib/widgets/host.js`) : la machine qui porte la tuile de la source de chaque carte
  (l'invité ou l'hôte, `hosts` de la carte Services, tiré de la chaîne d'`impactChain`), sinon la source elle-même si
  c'est une machine (fiche qui fournit `node`), sinon AILLEURS ; TRANSVERSAL pour les cartes sans source unique ;
  un desk en étiquettes a son bouton d'édition grisé, gardé pour la chaîne des outils (ses cartes se posent sur les autres desks), et pas de
  bibliothèque ni VIDER / OUBLIER quand on y passe en édition ; ZEN donne à Services des colonnes larges (`airy`) ;
  TOUT FERMER vide la scène. Faits aussi : veille de la scène vide après 45 s sans geste (`SLEEP_MS` : titre en grand qui
  se décode une fois puis glitche de loin en loin, avec les éclats du logo à leur rythme (`artifacts`), ses alertes, oscilloscope lent, dérive pas à pas contre le marquage ; jamais avec une carte ouverte ou le
  tiroir, ni en mode léger, sans animations ou au téléphone) ; au téléphone, une carte ouverte s'affiche sous son
  étiquette, dans son socle (`openCard`, `inline`) ; une carte pour chaque source qu'aucune carte ne lit
  (`unshownCards`, `toDesks(layouts, instances)` : la première carte de sa fiche, sur cette source ; pas la carte
  générée, vide sans ses champs).
  Lot 3, fait (maquette « Zen / Épurée », déc. 2026), qui remplace puces, crans, AILLEURS, TRANSVERSAL et TOUT FERMER :
  trois familles (`family` des `meta.js` ; la carte générée est une sonde avec `options.alert`, une vue sinon). Les
  sondes au dock, en socles d'une colonne, une ligne chacune avec sa valeur en clair (« 6/7 OK », « 66 % ») et une
  jauge segmentée quand c'est une part (`ratio`, `tone`, `bars` de `summaryOf`) ; l'activité (lecture, téléchargements,
  demandes) n'y paraît qu'en cours (`idle`) ; une sonde en alerte est un bandeau pleine largeur, en tête (À SURVEILLER,
  EN COURS), un incident réunit sous sa racine les sondes qu'il touche ; le reste sous NOMINAL, par machine. Au-dessus
  de la scène, une ligne d'état (NOMINAL, FONCTIONNEL, DÉGRADÉ, et ce qui cloche), puis les onglets : l'accueil
  (Services, avec Météo, Notes et Liens à côté), une vue par onglet, et ◆ CARTES pour les sondes ouvertes ;
  Échap les ferme et revient à l'accueil. Socles par HÔTE : la machine avec son genre (`machines` de `groupByManager`,
  « LXC · DOCKER », « PVE »), sinon la rubrique (« RÉSEAU & ACCÈS », « MAISON & MÉDIAS »). Le dock ne défile pas : il
  s'élargit (28, 33, 40 %), puis ses bandeaux passent sur deux colonnes, puis perdent leur cause (`STEPS`). Le
  résumé de Services compte désormais les tuiles et les points des gestionnaires, comme la carte. Faits ensuite :
  Compteurs hors de la vue (`family: 'none'`, un onglet sans intérêt) ; Alertes en onglet (`family: 'view'` : sourdine,
  HISTORIQUE et boîte noire, qu'aucune alerte simple n'ouvrait sur ce desk) ; la roue crantée de la page, au bout de la barre, coche
  les vues à montrer (`labels.hide`, écrit aussitôt, gardé pour la visite en lecture seule) ; la veille de la scène
  vide est retirée : elle remplaçait l'accueil par un écran presque vide (contre le marquage d'un OLED, `shift=1` du
  mode kiosque). La première boîte du dock et la barre d'onglets (ou le tiroir) partent à la même hauteur : le plus haut des
  deux descend (`--pad-dock`, `--pad-scene`, mesurés par `fit`), sauf si le dock ne tient plus ainsi ; les attaches
  des socles sur le bus sont des vias (anneau, cœur allumé, bout de piste), orange pour À SURVEILLER ; ROUVRIR l'incident est passé
  au bout de la barre d'onglets, d'où il ne fait plus grandir la ligne d'état. Le YAML du premier lancement
  (`CONFIG`, `starterYaml`) et l'exemple ont un desk en étiquettes, nommé POULS (on y prend le pouls du homelab ;
  ZEN ne disait pas la fonction). Onglet 0 : l'en-tête le met en tête, détaché des desks, et l'ouvre à l'arrivée ;
  les touches 0 à 9 mènent au desk de ce numéro, flèches et glissement suivent cet ordre ; le menu des desks le
  garde en tête, fixe (`deskOrder`, `deskNumbers`, `landingDesk`, `src/lib/widgets/desk-order.js`). Le YAML ne
  change pas : c'est le desk qui porte `labels:`. Biomoniteur, fait (maquette : artifact « Biomoniteur POULS », sans ses vis) : une
  plaque à la place de la ligne d'état, dont elle garde les mots, avec un pouls permanent et trois signes, chacun
  une vraie mesure (`src/lib/widgets/biomonitor.js`, pur et testé : rythme du CPU le plus chargé, sondes saines,
  température la plus haute ; sans mesure, le signe se tait). Dépliée : un tracé par source de carte Hyperviseur, six au
  plus, les plus mal en point d'abord, puis dans l'ordre des machines (deux rythmes qui se croisent ne les permutent pas) ; ce qui tombe sans être une machine y a son tracé plat, et l'hôte qui le porte
  bat irrégulier. Le tiroir d'incident s'y loge (`bioOpen`) : ouvert seul, replié par ▴ ; RÉDUIRE et ROUVRIR ne sont
  plus. Au retour, 3 s ouvert et un sursaut. Tous les tracés dans un seul canvas (`Biotrace.svelte`, `frameLoop`, 30
  images par seconde, figé en mode léger) : environ 1 % d'un cœur replié, 5 % déplié sur un incident (Edge sans
  écran, build de production, démo ; Firefox et téléphone à mesurer). Le dock ne bouge pas quand elle s'ouvre (`fit`
  retire la hauteur dépliée) ; au téléphone, elle passe avant le dock. Le tracé d'alerte de
  l'en-tête (`alertEcg`) s'efface sur ce desk : un seul pouls. Il se retire (`labels.bio: false`, roue crantée de la page, AFFICHER) : la ligne
  d'état d'avant (`.bio.plain`), le tiroir d'incident dessous, et le tracé de l'en-tête revient (`pulseless`). Les
  cartes de l'accueil n'ont plus leur nom au-dessus d'elles ni AGRANDIR. Le dock se choisit dans la même roue
  (`labels.hide`, comme les onglets) : décochée, une sonde n'y revient qu'en alerte et reste comptée (`docked`). Un
  réglage de carte s'écrit à sa place sur le desk qui la porte (`home`, `labelledCards` ; une carte posée l'emporte sur
  le même onglet) ; aucun ne la porte : le desk en étiquettes en reçoit une, dans ses `widgets`, par la même écriture
  (`labelCard`, `placeOf` dans la page). L'accueil se choisit aussi dans cette roue (ACCUEIL) : Services d'office (même vide, sans mock sur une instance réelle), Liens d'office s'il y a des favoris, Notes s'il n'y a pas de météo (`homeCards`, `layout.js`) ; décochée, une carte de l'accueil s'efface (`labels.hide`) ; cochée, celle que le desk n'a pas s'y pose (`labelCard`), sans passer par un autre desk. En anglais (P5) : BIOMONITOR.
- **Mode e-ink** — Pour liseuse ou écran à encre : noir et blanc franc, sans dégradé ni transparence ni animation,
  rafraîchissement lent et complet de la page. À valider sur un vrai écran.
- **En-tête latéral** — L'en-tête à gauche ou à droite de l'écran (`side: left | right`) : les quatre blocs empilés en
  colonne, qu'on tire de haut en bas, et le plateau qui gagne la hauteur perdue. À voir : l'onglet d'alerte et le bandeau
  de ce côté-là, et une largeur qui laisse lire l'horloge et les desks.
- **Panneau des réglages** — Fait (maquette : artifact « Réglages Preemdesk ») : sept sujets dans un rail qui suit le
  défilement, une ligne d'aide sous chaque réglage, réglages fins repliés (logo, relais du titre), préréglages
  d'ambiance (`src/lib/theme/presets.js`, sans clé dans le YAML : ils posent des valeurs ; DÉMO retiré ; PERSONNALISÉ se
  garde dans PERSO 1 ou 2, écrites aussitôt sous `ambiances:`, `keepAmbiance`), curseurs qui affichent leur
  valeur en direct, ANNULER ; sur téléphone, une seule liste aux titres collés en haut. Les effets de l'alerte critique
  ont leur sujet, Alertes, sous Performances, avec TESTER (`?alerttest=1` le lance aussi depuis l'adresse).
- **Desks depuis l'en-tête** — Fait : le + de la barre des desks ouvre leur menu hors du mode édition (renommer,
  réordonner, supprimer, `deskList`) ; un nouveau desk passe toujours par le mode édition.
- **Mode kiosque** — Fait : `?kiosk=1`, et par l'adresse de chaque écran `rotate=` (desks qui tournent), `shift=1`
  (décalage contre le marquage d'un OLED), `sleep=23-7` (veille au noir), `src/lib/kiosk.js` ; les cartes y perdent
  leurs commandes (`.cw-card-action`, ↗).
- **Topologie // réseau** — Une seconde scène, comme la topologie, pour tous les appareils du réseau local : téléphones,
  télés, prises, consoles, rangés par type et par point d'accès. D'abord par ce que les sources savent déjà, sans scan :
  appareils de la box (Freebox `/lan/browser`, déjà lu par la carte BOX), clients de Pi-hole et AdGuard, baux DHCP,
  UniFi ou OpenWrt plus tard. Un scan actif (ARP, mDNS) demanderait au conteneur des droits réseau (`NET_RAW`, réseau
  de l'hôte) : en option seulement. À voir : nommer un appareil (son adresse MAC dans le YAML), signaler un inconnu.
- **Docker sans Portainer** — Fait : source `docker`, par le socket ou un proxy de socket en lecture seule (`createDocker`,
  même forme que Portainer) ; tuiles déclarées par les étiquettes `preemdesk.*` des conteneurs, avec l'un ou l'autre
  (`labelledServices`, `withLabelled` : le YAML l'emporte).
- **Flux, sens des liens** — Deux points laissés en l'état (nov. 2026). Le stockage : un montage ou un partage non
  mesuré porte une particule neutre dans le sens déclaré (de Plex vers Unraid), alors qu'il lit autant qu'il écrit ;
  à reprendre avec la mesure de NFS par Node Exporter (`--collector.mountstats`), qui donnera l'aller et le retour,
  comme Caddy. La vue Sortant : les flux distants d'un lecteur (`plex.wan`) n'apparaissent que dans Accès ; un second
  lien `machine → internet` les y montrerait, à condition que le sens des paquets d'un lecteur suive l'orientation du
  lien et que Tout ne compte pas deux fois les mêmes octets.
- **Carte Lecture élargie** — Faite : la carte `plex-now` est celle de la fonction « lecture en cours », pas d'un
  service : Plex (par Tautulli ou directement), Jellyfin, Emby, la musique de Navidrome, les livres audio
  d'Audiobookshelf. Reste, si on le demande : marquer chaque flux vidéo, musique ou livre.
- **Page d'accueil du navigateur** — Faits : carte LIENS, météo, recherche web dans le champ de l'en-tête
  (`webSearch`, « ?mots » pour forcer), application installable (manifeste et icônes dans `static/`). Salutation au chargement, à la place du titre (`greeting`, `greetingName`), faite.
- **Confort** — Import depuis Homepage (fait : Réglages › Services, `services.yaml` et `bookmarks.yaml` collés ou chargés,
  plan montré avant d'écrire, clés dans `.env`, `src/lib/config/homepage.js` ; `widgets.yaml` n'a rien d'utile ici) ; schéma JSON du YAML tiré du schéma valibot,
  pour VS Code (fait : `/preemdesk.schema.json`, descriptions de key-docs) ; sauvegarde et restauration de la config (fait : `config/backups/`, 20 dernières et une par jour sur 14 jours, versions
  nommées, RESTAURER dans l'éditeur, TÉLÉCHARGER ; `backups.js`) ; historique des alertes et de
  la disponibilité, périodes de maintenance planifiées (faits : une veille toutes les 30 s, `uptime.server.js`, relève
  chaque tuile et invité Proxmox dans son historique, 3 mesures à 0 ou 1, en panne, dégradé, maintenance, sur un an ;
  une tranche sans relevé est grise, Preemdesk ne regardait pas ; le taux compte le temps hors panne sur le temps
  surveillé, maintenance à part ; journal des alertes dans `history/alerts.json`, un an, 5 000 au plus ;
  `maintenance:` plage ou créneau, alertes en sourdine marquées de son nom) ; `/api/health` et `/metrics` Prometheus (faits) ; thème
  personnalisé (fait : `theme: perso`, `accent`, `second`, refusé sous 4,5:1 ; `config/custom.css` ; reste : fort contraste).
- **Actions** — Démarrer ou arrêter un conteneur, Wake-on-LAN : désactivées par défaut et derrière un mot de passe, car
  elles demandent des jetons en écriture, contre la règle des jetons en lecture seule.
- **Terminal facultatif** — Fait : `PREEMDESK_TERMINAL=off` le retire (ni LOCKED, ni WebSocket). Une image sans
  pseudo-terminal doublerait la CI : pas la peine.
- **Secrets** — Fait : un seul mot de passe admin (réglages et terminal, qui le redemande), gardé en empreinte scrypt
  dans `.env` : un `.env` volé ne révèle aucun mot de passe ; l'écran de premier lancement le crée, avec un code à
  usage unique écrit au journal du conteneur (du réseau local seulement), et retire la dernière étape à la main de
  l'installation. À voir : chiffrer les clés d'API, utile seulement si la clé de chiffrement vit ailleurs (secret
  Docker). Variables `*_FILE`
  (`PREEMDESK_PASSWORD_FILE=/run/secrets/…`) pour les secrets Docker, Vault ou SOPS : fait, lues dans l'environnement du
  processus seulement, jamais dans `.env`. Déjà là : `.env` en 600, écrit d'un
  coup, jamais dans l'image ni dans git, et les deux mots de passe en variables du conteneur (docker-compose, Portainer),
  leur place recommandée, qui l'emportent sur `.env` (une variable vide ne compte pas).
- **Autres installations que Docker** — Proposer d'autres façons d'installer Preemdesk : en Node seul avec un service
  systemd, un script d'installation en conteneur LXC pour Proxmox (à la manière des scripts communautaires), un modèle
  pour les applications d'Unraid, des magasins comme CasaOS ou Umbrel ; et l'application de bureau (Tauri) déjà prévue.
  À chaque fois, la config, `.env` et `/data` restent au même endroit, documentés pareil.
- **Police du logo** — Une police complète dans le style du logo. Tout au fond du tiroir : à reprendre quand la
  génération de polices saura tenir un dessin régulier.
- **Pistes communautaires v1.0 (boîte à idées, déc. 2026)** :
  - **Auto-découverte avancée par labels Docker & réseau** : les labels `preemdesk.*` pour les tuiles Services existent déjà (`withLabelled`) ; piste à étendre vers la détection des API/sources et un couplage avec l'assistant IA.
  - **Logs live par conteneur** : bouton `LOGS` directement sur chaque ligne de la carte Conteneurs (en plus de la Boîte noire), protégé par le mot de passe admin.
  - **Actions rapides optionnelles (opt-in, admin + LAN uniquement)** : redémarrer/démarrer/arrêter un conteneur Docker/Portainer ou une VM/LXC Proxmox depuis sa carte ou un tiroir d'alerte (avec confirmation).
  - **Recherche d'icônes intégrée** (`dashboard-icons` / `selfh.st/icons`) pour éviter les icônes génériques sur les services rares.
  - **Nouvelles intégrations demandées sur `r/selfhosted`** :
    - Infra / DevOps : Komodo, Dockge, Coolify, Kubernetes / K3s, pfSense, MikroTik, wg-easy / WireGuard.
    - Apps self-hosted : Bazarr (natif), Gitea / Forgejo (natif), Kavita / Komga, Mealie, RomM, Actual Budget, Karakeep.
    - Monitoring : Prometheus / VictoriaMetrics (requêtes PromQL custom).
  - **OIDC / OAuth2 natif** (Authelia, Authentik, Pocket ID, Keycloak) en complément de `auth.header`.
  - **Desks par profil (Famille vs Admin)** : desk épuré pour les proches, Infra / Réseau / Terminal réservés à l'admin.
  - **Import / Export d'ambiances & thèmes** : partager facilement un preset visuel entre utilisateurs.
  - **Expérience mobile dédiée** : barre de navigation en bas sur smartphone, cartes repliables.
  - **Wizard de premier démarrage** : proposer automatiquement les services détectés sur le réseau Docker/LAN pour monter un premier desk en 3 clics.
  - **Autres langues (DE, ES, etc.)** : ouvrir aux contributions communautaires sur la base du catalogue i18n vérifié par test.

## Conventions

- Commentaires et textes d'UI en **français**, identifiants en anglais. Un texte d'interface passe par `t('…')`, en
  français, avec sa traduction dans `src/lib/i18n/ui.en.js` dans le même commit (un test le vérifie) ; jamais `fr-FR`
  en dur : `locale()`.
- Petits commits clairs ; ne jamais committer `config/preemdesk.yaml` ni `.env`.
- Une nouvelle option de réglage rejoint le compartiment de son sujet dans le panneau, ou en ouvre un adapté.
- Tests `node:test` pour la logique pure (config, règles d'alertes, formatage).
- Chaque réglage ajouté, retiré, renommé ou changé (valeurs, bornes, défaut, effet) met à jour, dans le même commit, sa
  description dans `src/lib/config/key-docs.js` et son commentaire dans `config/preemdesk.example.yaml`. Deux tests signalent
  une clé sans description et une description sans clé ; le reste (texte périmé, options de carte hors schéma) se vérifie à la main.
- Chaque fonction pratique visible par l'utilisateur (un raccourci, un paramètre d'adresse, un comportement qu'on gagne
  à connaître) rejoint, dans le même commit, la liste « Fonctions pratiques » de `docs/guide.md`, dans son thème.
- Tokens d'API **en lecture seule** quand le service le permet (Proxmox : rôle `PVEAuditor`).
- Exposition : LAN uniquement par défaut (via Caddy) ; si exposé, derrière Cloudflare Access. Les **zones**
  (`src/lib/zones.js`, `zones:` dans le YAML) séparent les visites : du réseau local, tout ; de l'extérieur (passée par
  Cloudflare, ou d'une adresse hors du réseau local), un affichage seulement, sans terminal, réglages, écriture, images
  des caméras ni notes (sauf `zones.outside`). Dans le doute, une visite est extérieure ; `?zone=outside` en montre
  l'aperçu, `?zone=lan` revient. Du réseau local, seuls les réglages des sources et le terminal demandent un mot de
  passe (chacun le sien) : on y voit les caméras et on modifie la disposition (`PREEMDESK_READONLY=1` coupe l'écriture
  et le terminal).
