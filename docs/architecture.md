# Architecture de Preemdesk

Comment marche ce qui est fait, et pourquoi c'est fait ainsi. Textes déplacés de `CLAUDE.md` le 12 déc. 2026, tels quels :
les « fait » et les dates disent quand une décision a été prise. Ce qui reste à faire n'est pas tenu à jour ici.

- [Widgets](#widgets)
- [Sources, réglages et secrets](#sources-réglages-et-secrets)
- [Plateau, tailles et mode édition](#plateau-tailles-et-mode-édition)
- [Cartes : roue crantée, vues, raccourcis](#cartes--roue-crantée-vues-raccourcis)
- [Vue en étiquettes (POULS)](#vue-en-étiquettes-pouls)
- [Flux et topologie](#flux-et-topologie)
- [Caméras et processus](#caméras-et-processus)
- [Navigateur intégré, accueil et kiosque](#navigateur-intégré-accueil-et-kiosque)
- [Terminal](#terminal)
- [Fonds, logos et téléphone](#fonds-logos-et-téléphone)
- [Authentification](#authentification)
- [Notifications sortantes](#notifications-sortantes)
- [Confort : import, sauvegardes, historique, thème](#confort--import-sauvegardes-historique-thème)
- [Assistant IA et boîte noire](#assistant-ia-et-boîte-noire)
- [Consommation](#consommation)
- [Audit du 15 nov. 2026](#audit-du-15-nov-2026)
- [Phases et publication](#phases-et-publication)

## Widgets

| Widget | Source |
|---|---|
| `node`, titré HYPERVISEUR (une source : CPU et RAM en anneaux, battement, oscilloscope, crêtes, niveau ou matrice, temp CPU/NVMe ou courbe de chaque disque, RAM, swap, réseau ; 2+ sources cochées ou cluster Proxmox : mode **Rack + Cluster + Focus** condensé avec bandeau de synthèse, socle par cluster Proxmox avec quorum/votes/HA/migrations en lecture seule via `PVEAuditor`, socle machines indépendantes, ordre réorganisable `options.order` et accordéon de détail au clic) | Proxmox API `/nodes/{n}/status`, `rrddata`, `/cluster/status`, `/cluster/ha/status/current`, `/cluster/resources`, `/cluster/tasks` ; températures : Node Exporter (`docs/sondes.md`) ; ou Unraid (GraphQL) ; ou toute machine Linux par Node Exporter (`node-exporter`, `src/lib/providers/node-exporter.js`) ; ou Glances (`glances.js`, API v4 ou v3), avec TOP ▸ : ses processus dans une fenêtre (`/api/machines/<source>/top`, réseau local) ; ou TrueNAS 25.04 et plus (JSON-RPC sur WebSocket `/api/current`, connexion tenue ouverte, `reporting.realtime`, `truenas-rpc.server.js`) ; ou Synology DSM 7 (`/webapi/entry.cgi` en POST, session par compte, `synology.js`) ; ou une machine de Beszel (`/api/collections/systems/records`, compte du hub, `system` la nomme ; CPU, mémoire et disque en %, température, réseau, charge, `beszel.js`) |
| `guests` (LXC/VM, CPU, RAM) | Proxmox `/cluster/resources?type=vm` ; ou Unraid : VM et conteneurs, sans CPU ni RAM par invité ; ou TrueNAS : VM et applications ; ou Synology : VM et conteneurs (Container Manager) |
| `storage` | Proxmox `/nodes/{n}/storage` ; ou Unraid : array, disques, pools, parité ; ou Node Exporter : chaque système de fichiers réel, une fois par disque ; ou TrueNAS : un volume par pool ; ou Synology : un volume par volume DSM (pool ou volume en défaut : alerte critique, `problem`) ; dessous, les disques physiques (`disks`, `disks.js`) : Proxmox `/nodes/{n}/disks/list` (SMART, usure, relu toutes les 30 min, température du NVMe par les sondes), Unraid (état, erreurs, température), Synology (état, usure), TrueNAS (température), ou Scrutiny seul (`/api/summary` : état SMART et seuils, température, toutes ses machines, `scrutiny.js`) ; disque en défaut : alerte critique ; roue crantée : vue (`barres`, `camembert`, `treemap`), volumes, disques, modèle, température, usure |
| `counters` (films, séries, albums, livres, requêtes, photos, fichiers, documents ; sur le plateau, autant de colonnes qu'il faut pour les plus grandes cases, `counterColumns` : une ligne, une colonne ou une grille selon la forme de la carte) | Radarr/Sonarr/Lidarr/ABS/Overseerr ; Immich `/api/server/statistics` (clé d'un administrateur, permission `server.statistics` seule) : photos, vidéos, place ; Nextcloud, application serverinfo (jeton `NC-Token`, ou un administrateur) : fichiers, actifs du jour, place libre ; Paperless-ngx `/api/statistics/` : documents, à trier |
| `indexers`, titré INDEXEURS (chaque indexeur de Prowlarr : en échec d'abord, puis les plus utiles, puis les désactivés ; requêtes, envois, temps de réponse sur 7 jours ; en échec depuis 10 min (`isLasting`, `lasting.js`, comme l’API Cloudflare muette) : alerte, et la tuile de Prowlarr en orange) | Prowlarr `/api/v1/indexer`, `indexerstatus` (`disabledTill`), `indexerstats` (`prowlarr.js`) |
| `certificates`, titré CERTIFICATS (chaque hôte en https : expiré, bientôt (moins de 14 j : le renouvellement a échoué), non reconnu (autorité à soi), puis les autres par échéance ; émetteur, jours restants ; expiré ou bientôt : alerte) | sans source : adresses des tuiles et des sources (`frameOrigins`), sites de Caddy lus dans ses métriques (jamais son API d'administration ; option `caddyfile` en `:ro` pour `caddyRoutes` dans la chaîne d'impact), hôtes de Nginx Proxy Manager (proxy hosts avec certificat, `/api/nginx/proxy-hosts`) et de Traefik (routeurs en TLS, `Host(...)`, `/api/http/routers`), relus toutes les 10 min (`proxies.js`, `siteOrigins`) ; une poignée de main TLS par hôte et par heure (`certificatesOf`, `frame.server.js`), échéance et émetteur (`certificates.js`) |
| `uptime`, titré DISPONIBILITÉ (chaque sonde d'Uptime Kuma : en panne, en attente, en maintenance, en ligne ; temps de réponse ; en panne : alerte, et sa tuile en orange) | Uptime Kuma `/metrics` avec une clé d'API en authentification basique (`monitor_status`, `monitor_response_time`, `monitor_cert_days_remaining`), groupes écartés (`uptimekuma.js`) ; ou Gatus `/api/v1/endpoints/statuses`, le dernier résultat de chaque sonde, dans la même forme (`gatus.js`) |
| `security`, titré SÉCURITÉ (les adresses bannies chez soi : les plus récentes d'abord, scénario, temps restant ; en tête, les scénarios qui frappent le plus ; sans alerte) | CrowdSec, son API locale `/v1/decisions` avec une clé de bouncer, en lecture seule, décisions `crowdsec` et `cscli` seules, sans la liste communautaire ; le pays n'est que dans les alertes, réservées aux machines (`crowdsec.js`) |
| `remote`, titré ACCÈS DISTANT (les appareils du réseau : en ligne d'abord, puis les derniers vus ; adresse ; une clé qui expire dans moins de 7 j : alerte, un appareil hors ligne n'alerte pas) | Tailscale, par son API en ligne (`/api/v2/tailnet/-/devices?fields=all`), ou Headscale (`/api/v1/node`), ou wg-easy (`/api/wireguard/client`, session ouverte avec le mot de passe : clients activés, en ligne si leur handshake a moins de 5 min, sans expiration de clé), dans la même forme (`remote.js`) |
| `api`, titrée API ou `options.title` (la carte générée : les champs choisis d'une API JSON quelconque, en chiffres, une case par champ à la taille que la place permet, ou en liste, une ligne par élément d'un tableau ; formats auto, nombre, octets, %, durée, date, texte) | source `kind: api` (adresse, un en-tête d'authentification et sa valeur dans `.env`), plusieurs sous leur nom ; le serveur garde la réponse et n'envoie que les champs des cartes (`pickApi`, `api.js`) ; le choix, roue crantée › CHAMPS, lit l'arbre de la réponse derrière le mot de passe admin (`/api/settings/api-fields`) et l'écrit dans `options.view`, `list`, `fields` (`cardApi`) ; une condition (`options.alert`, `apiFails`) la met EN DÉFAUT et lève une alerte à la gravité de la source, sur chaque source `api` (`apiAlerts`, lecture partagée par `apiReader`) ; modèles par service (`api-templates.js`), à l'ajout de la source et dans CHAMPS › MODÈLE |
| `frame`, titrée PAGE ou `options.title` (une page web dans la carte, en iframe : panneau Grafana, page de statut ; OUVRIR ↗ l'ouvre dans un onglet ; autant qu'on veut par desk) | sans source : `options.url`, écrite avec le titre par sa roue crantée (`cardFrame`) ; une page en http ne s'ouvre pas dans Preemdesk en https (`canFrame`), et le service doit accepter d'être intégré |
| `services` (par gestionnaire, statut + métrique courte, couleur par groupe ; à gauche, une matrice d'une case par service) | ping HTTP + API, Proxmox, Portainer ou Docker (socket, étiquettes) |
| `traffic`, titré RESSOURCES (CPU/RAM/pression I/O de 1 h à 1 an ; une machine en grand avec sa comète, ou une ligne par machine choisie : nœud, VM, LXC, Unraid, Linux) | Proxmox `rrddata` du nœud et de chaque invité ; Unraid et Node Exporter relevés chaque minute par Preemdesk, historique dans `/data/history` (`src/lib/history`) |
| `flow` (chemins par vue : accès, entrant, sortant, stockage, maison ; débits mesurés) | graphe commun + Caddy, Docker (Portainer), qBittorrent, Tautulli (`docs/flux.md`) |
| `topology` (scène isométrique : machines, fiche, ce qui tombe avec elles) | graphe commun + Proxmox, statuts (`docs/flux.md`) |
| `plex-now` (s'adapte au nombre de flux simultanés ; « LECTURE » quand plusieurs lecteurs) | Tautulli `get_activity`, Jellyfin `/Sessions` et journal d'activité ; Emby par le même lecteur (`X-Emby-Token`) ; Silo `/api/v2/admin/sessions` et `playback-history` (`silo.js`) ; sans Tautulli, Plex directement (`/status/sessions`, `plex.js`) ; la musique de Navidrome (`getNowPlaying` de Subsonic, jeton salé) et les livres audio d'Audiobookshelf (`/api/users/online`, clé d'un administrateur ; une session immobile depuis 1 min passe en pause, depuis 10 min quitte la carte, `updatedAt`), sans affiche (`listening.server.js`) |
| `cameras` (cadence par carte dans son menu « 10 S ▾ » : LIVE, 1 s à 5 min, `options.every`) | Frigate `/api/<cam>/latest.jpg`, événements ; direct : go2rtc en MSE (`/live/mse/api/ws` de Frigate, sous-flux `<cam>_sub` en vignette, principal en lightbox), relayé par le WebSocket `/api/cameras/<id>/mse` (`camera-socket.server.js`, mêmes gardes que les images) ; sans go2rtc, MJPEG `/api/<cam>` relayé par `/api/cameras/<id>/live` |
| `terminal` (journal qui défile ; déverrouillé, le shell de Preemdesk) | flux d'événements agrégés (SSE) ; pseudo-terminal par WebSocket |
| `alerts` (sourdine : une alerte par sa cloche, toutes par SOURDINE ▾, 30 min à demain 8 h ; listée en gris, ni bandeau ni notification ; dessous, la dispo des 24 dernières heures et les derniers événements ; haute (onglet de POULS), huit événements puis la dispo de chaque service, le moins disponible en tête ; HISTORIQUE ouvre le détail : une barre par 1/96 de la durée, échelle de temps, au survol la tranche sur toutes les lignes, son heure et son état, `options.history` ; BILANS, le bilan de chaque semaine, mois, trimestre, semestre ou année) | règles (ex. torrents bloqués > N jours, service down, disque > X %) ; source **Zabbix** (`zabbix.js`, `zabbix.server.js`, multi-instances via `kind: zabbix` et `zabbixReader`) : API JSON-RPC `api_jsonrpc.php` (`problem.get` + `trigger.get` pour les noms d'hôtes, `Authorization: Bearer` avec repli Zabbix 6.0 `auth`, seuil `minSeverity`, `ignoreAck`, lien direct `tr_events.php`, mesure `zabbix.problems`) ; sourdines dans `mute.json`, à côté de la config (`/api/alerts/mute`, appliquées à la lecture par `fetchWidget`) ; maintenances (`maintenance:`, `maintainAlerts`) ; dispo et journal relevés par Preemdesk (`src/lib/history/uptime*.js`, `/api/history`) |
| `network` (ICE : tunnel, cert, DNS, pare-feu, VPN) | Cloudflare API ; filtres DNS additionnés : AdGuard `/control/stats`, Pi-hole 6 `/api/stats/summary`, Technitium `/api/dashboard/stats/get` (`technitium.js`) |
| `calendar`, titré À VENIR (sorties et événements, par date) | Sonarr/Radarr/Lidarr `calendar` ; agendas iCal (`kind: ical`, adresse dans `.env`, plusieurs sous leur nom, 60 jours, répétitions simples, l'heure à côté du nom de l'agenda, `ical.js`) |
| `releases` (sorties sur 14 jours : films, séries, animés ; ou vue MOIS, du mois dernier aux deux suivants, un clic sur un jour liste ses sorties) | Sonarr/Radarr `calendar` |
| `downloads` (en cours, bloqués, derniers terminés : nombre et catégories au choix) | qBittorrent `torrents/info` filtré ; ou Transmission, Deluge, SABnzbd, NZBGet, traduits dans la forme des torrents de qBittorrent (`downloaders.js`) : même carte, même réglage, même alerte des bloqués ; Usenet : échecs rangés en erreur |
| `requests`, titré DEMANDES (celles en attente en tête, puis les plus récentes : titre, film ou série, qui, état, âge ; chaque titre ouvre sa fiche dans Seerr) | Seerr, Overseerr ou Jellyseerr (même API) : `/api/v1/request`, en attente lues à part, titres par `/movie/<id>` et `/tv/<id>` gardés en mémoire (`seerr.js`) |
| `updates`, titré MISES À JOUR (images Docker en retard, les plus lourdes d'abord : majeure, mineure, correctif, image refaite ; « Tout est à jour. » sinon) | What's Up Docker `/api/containers` ou Cup `/api/v3/json` (`updates.js`) : Preemdesk n'interroge pas les registres lui-même (quotas de Docker Hub) ; Diun n'a pas d'API |
| `containers`, titré CONTENEURS (chaque conteneur : en défaut d'abord avec sa raison, puis ceux qui tournent, les plus gourmands en tête, puis les arrêtés ; pastilles de filtre `TOUS`, `EN DÉFAUT`, `ARRÊTÉS`, `GOURMANDS`, champ de filtre et micro-barres CPU/RAM ; CPU à la manière de `docker stats`, 100 % par cœur, RAM sans le cache ; en étroit, la colonne DEPUIS s'efface) | Portainer ou Docker : la liste de Services, plus `stats?one-shot=true` par conteneur qui tourne, le CPU calculé entre deux relevés (`containerUsage`, `portainer.js`) ; `services` lit ce même relevé partagé si `options.usage` / `appearance.serviceUsage` est actif |
| `backups`, titré SAUVEGARDES (la dernière sauvegarde de chaque machine : en échec ou en retard d'abord, puis les plus vieilles, puis les invités jamais sauvegardés, sans alerte ; âge et taille ; au pied, la place du stockage et la dernière tâche ; retard au-delà de `alerts.backupDays`, 8 j par défaut, alerte simple) | Proxmox : journaux des tâches vzdump (`/nodes/{n}/tasks/{upid}/log`), lisibles par PVEAuditor quand la liste des fichiers exige `VM.Backup`, lus une fois chacun (`vzdumpLog`) ; ou Proxmox Backup Server : instantanés de chaque datastore, vérification, place (`backups.js`) |
| `notes` (Markdown, tâches à cocher, édition dans la carte) | fichiers `.md` dans `notes.dir` (coffre Obsidian possible), `/api/notes` |
| `ups` (onduleur : batterie, autonomie, conso, secteur ou batterie ; coupure = alerte critique ; courbe de conso de 1 h à 1 an, menu « 1 H ▾ », `options.range`) | NUT, port 3493, lecture seule (`docs/sondes.md`) ; ou apcupsd (onduleurs APC, Unraid), son serveur NIS port 3551, `status` traduit en variables de NUT (`apcupsd.js`) ; historique tenu par Preemdesk dans `/data/history`, relevé en fond même page fermée (`nut.server.js`) |
| `ticker` (bandeau NET//FEED : une info à la fois, « SOURCE : titre », qui glisse vers le bas ; un clic ouvre l'article) | flux RSS ou Atom (`feeds:`), lus par le serveur ; les non-lus de Miniflux ou de FreshRSS (API Google Reader), mêlés aux flux (`reader.js`) ; sans flux, l'état du homelab ; phrases maison d'un fichier (`file:`), glissées au hasard |
| `weather`, titré MÉTÉO (le temps qu'il fait ; puis les heures, puis 5 jours, selon sa largeur et la hauteur qu'il a sur le plateau ; en option sous l'horloge, `headerWeather`) | Open-Meteo, sans clé : une ville (`city`) ou des coordonnées |
| `facts`, titré CULTURE ou CE JOUR-LÀ (une anecdote et sa puce, dont la matrice vient de l'empreinte du sujet ; ou un événement et son année en grand ; en alternance, 45 s chacun ; `options.hide` : `dyk`, `today`) | Wikipédia, sans clé (`facts.js`) : la page d'accueil française par `action=parse` (elle n'a pas de flux « Le saviez-vous »), le flux `featured` en anglais, `onthisday/selected` pour les deux ; l'une peut tomber sans l'autre |
| `gallery`, titré GALERIE (image plein cadre, une minute chacune ; un texte la range à gauche, ou au-dessus en hauteur) | une source par galerie, choisie dans la roue crantée ; dès qu'une est déclarée, `wallhaven` et `nasa` se nomment aussi sans l'être (`cardInstances`, `galleryChoices`). `from` : Wallhaven, NASA APOD (`apod-basic`, l'ancienne API ne répond plus), dossier, Immich (`gallery.js`, `gallery.server.js`). Le navigateur ne reçoit que des identifiants, servis par `/api/gallery/[source]/[id]` : aucune adresse ne vient de lui. Format lu dans le contenu, 16 Mo et 8192 px au plus, 4 images gardées en mémoire, un jour dans le navigateur. La carte réduit l’image à sa taille (`createImageBitmap`, paliers de 320 px, 2560 au plus) et la dessine dans un `<canvas>` : entière, une photo 5K occupe 60 Mo de mémoire graphique et fige la page. Les six dernières images réduites restent prêtes. Wallhaven et Immich : un tirage par jour. Dossier et Immich : réseau local seulement (`screenWidget`, `galleryImage`) |
| `links`, titré LIENS (favoris par groupe : logos ou initiales en petit, noms en grand ; `options.groups`) | section `bookmarks` du YAML, sans source |
| `speed`, titré DÉBIT//LATENCE (latence, gigue et pertes de chaque cible, courbe sur 1, 6 ou 24 h selon l'âge de l'historique ; débit du dernier test, tendance sur 30 jours, bouton TESTER) | latence mesurée par Preemdesk (connexions TCP chronométrées, `latency:`, historique dans `/data/history`) ; débit : test LibreSpeed fait par Preemdesk, `speedtest:` seulement (`src/lib/providers/speedtest.server.js`), sinon Speedtest Tracker ou MySpeed (`speedsources.js`) ; INTERFACES ▾ : le trafic d'interfaces cochées (`options.interfaces` : Node Exporter `source:interface`, nœud Proxmox, Freebox), relevé dans `/data/history` (`src/lib/widgets/speed/interfaces.js`) ; alertes : coupure critique, le reste orange (`speedAlerts`) |
| `router`, titré BOX (ligne et son état, débit reçu et envoyé face à la capacité, courbe sur 10 min, appareils connectés, Wi-Fi, tunnels VPN et services système sur OPNsense, température) | Freebox OS : `/connection`, `/lan/browser/pub`, `/system`, `/wifi` ; version d'API lue sur `/api_version`, session par défi HMAC-SHA1 rouverte à l'expiration ; appairage depuis `/settings` (APPAIRER), le jeton reste au serveur, le navigateur n'a qu'une référence `pairing:` échangée à l'enregistrement (`freebox.server.js`) ; ligne coupée critique (`routerAlerts`), `router.down`/`router.up` pour FLUX ; ou OPNsense (passerelles, compteurs du WAN, table ARP, températures, services système `/core/service/search`, VPN WireGuard/OpenVPN/IPsec, alertes sur `watch` uniquement, mesures `opnsense.vpn` / `opnsense.services`), UniFi sur UniFi OS (`stat/health`, clé d'API locale) ou OpenWrt (ubus, compte rpcd), dans la même forme (`routers.js`), débit calculé entre deux relevés de compteurs sauf UniFi ; capacité de la ligne inconnue : pas de jauge |
| `switch`, titré SWITCH (façade RJ45/SFP+ vectorielle à largeur de prise bornée, ports en erreur ou surveillés tombés en tête, fiche de détail au clic, budget PoE, top trafic ; vue **Condensée** activable à toute taille dans la roue crantée `options.compact` et auto sous petite taille) | SNMP lecture seule (`net-snmp`, `snmp.server.js` + `snmp.js`, v2c et v3 USM, secrets dans `.env`, un lecteur partagé par source `snmpReader`) : `SNMPv2-MIB`, `IF-MIB`, `ifXTable` 64 bits (compteurs avec gestion du bouclage et du redémarrage), `POWER-ETHERNET-MIB` RFC 3621 en best-effort ; seuls les ports listés dans `watch` (cochables depuis la roue crantée, `switchWatch`), les erreurs actives et les défauts PoE lèvent une alerte (`switchAlerts`) ; mesures Services `snmp.up`, `snmp.rate`, `snmp.poe` |
| `lan`, titrée RÉSEAU LOCAL (le câble en circuit, de la box aux switchs SNMP et à chaque appareil, le Wi-Fi en constellations par borne ; filtres à bascules retenus dans le navigateur, fiche au clic) | box ou routeur (ses appareils ; ports de la Freebox `/switch/status/`), table d'adresses des switchs SNMP, croisés par MAC (`lanScene`) ; ni MAC ni IP au navigateur |
| `home`, titré MAISON (résumé : lumières allumées, ouvertures, mouvements, présences, liste au clic ; puis les entités de `options.entities`, lues selon leur domaine, courbe sur 24 h des capteurs chiffrés ; ENTITÉS ▾ les choisit, avec une colonne ALARME et ses seuils, celles de la carte en tête) | Home Assistant `/api/states` et `/api/history/period` (toutes les 5 min), jeton d'un utilisateur dédié non administrateur ; seules les entités nommées par une carte partent au navigateur, la liste complète seulement au menu (`/api/home/entities`, fermé de l'extérieur) ; alertes : détecteurs de danger critiques, seuils `alert:` par entité (`homeAlerts`) |
| `ai`, titrée IA (jetons de l'assistant aujourd'hui face à son plafond, jauge, puis semaine, mois et année, niveau, modèle ; plafond atteint en rouge) | l'assistant lui-même (`assistantState`, `chat.server.js`), jour par jour dans `/data/history/assistant-usage.json`, avec une source `llm` |
| `git`, titrée GIT (petite carte compacte ; dès 2 dépôts visibles en grande ou étroite : vue d'ensemble d'abord — `AUTO` : **Tuiles** `GitTilesView` de 2 à 6 dépôts, **Tableau** `GitTableView` + bandeau « À traiter » dès 7, forcée par `options.view: auto|tiles|table|detail` dans la roue crantée `cardGit`, blocs masquables propres à chaque vue ; clic/Entrée ouvre le détail dans la même carte avec retour `← TOUS LES DÉPÔTS` ancré au clic, `Échap` et retour du focus ; détail mesuré sur les vraies hauteurs DOM en `rem` sans constante px fixe, cadre Activité collé à la matrice, équilibrage de `Derniers commits` et échelle bornée ; un seul dépôt lisible en tuiles : matrice + actions à gauche, PR + commits à droite, listes et aération mesurées par colonne (`columnsOf`, `fitLists`), une seule colonne si l'une resterait vide à plus de 40 % ou sans liste, séparateurs en CSS entre blocs voisins seulement ; forme neutre `git.js`) | GitHub REST v3 sur `https://api.github.com` fixe (`github.js`, `github.server.js`) : liste `propriétaire/nom` validée strictement, jeton fin facultatif dans `.env` (`Metadata`, `Contents`, `Actions`, `Pull requests` en lecture seule ; `Administration` facultatif pour le trafic ; jamais suivi en redirection ni envoyé hors `api.github.com`), cache serveur + ETag `304` (jamais conservé sans `goodData`) + déduplication in-flight, rétention `stale` sur erreur passagère et backoff exponentiel 1→15 min (1 seul essai sur `401`), `/releases?per_page=10` (brouillons ignorés, pré-version retenue faute de stable), `/commits?per_page=15`, actions de `main` lues à part (`?branch=`) sans PR de forks et agrégées par workflow sur le dernier commit (repli sur la dernière exécution terminée si un workflow tourne encore), titres `display_title` ou commit par `sha`, activité 12 sem. en vue d'ensemble lue 1×/h étalée (`ACTIVITY_STAGGER_GAP_AUTH_MS = 4 s` par 2 avec jeton, `ACTIVITY_STAGGER_GAP_MS = 20 s` par 1 sans jeton, uniquement si une carte active l'affiche), conflits PR en vue d'ensemble et petite carte lus avec jeton via `/pulls/{n}` seul sur les 3 PR ouvertes les plus récentes/dépôt (15 min, étalé ; « conflits non vérifiés » en infobulle sans jeton ou au-delà des 3), trafic, actions toutes branches, détail PR (`/pulls/{n}`) et actions PR (`/actions/runs?head_sha=`) sur le dépôt ouvert seul (5 PR ouvertes les plus récentes par `updated_at`, relu au rythme de la carte via `mergeGitWidgetData`), `< 2 000 req/h` avec jeton pour 20 dépôts ; sans jeton `<= 48 req/h` activité comprise avec réserve `ANON_BASE_RESERVE` pour commits et `main` ; hors LAN (`screenGitData`, `zones.server.js`), dépôts privés ou inconnus absents partout, réponses identiques avec/sans dépôts privés, 0 lecture supplémentaire sur un dépôt privé, trafic/notes masqués ; aucune lecture assistant/MCP ni boîte noire ni bilan |
| `tabs` (carte à onglets choisis : charge, flux, sorties…) | les widgets qu'elle contient |

## Sources, réglages et secrets

- **Rien de secret au navigateur** — Aucune page ne renvoie `config.providers` : seulement des champs choisis, le nom et
  le service d'une source le plus souvent. Une adresse de source ne devient un lien que par `openAddress`, qui écarte
  celles à identifiants. `e2e/secrets.spec.js` le vérifie : chaque secret de chaque source du catalogue y est une valeur
  repère, cherchée dans toutes les pages et réponses GET lues dans `src/routes`, donc aussi dans une page neuve.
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
  Au retour sur l'onglet, le fichier se relit s'il a changé, même bloqué par une clé en clair ou après une lecture ratée,
  jamais par-dessus une saisie en cours.
  Toute écriture du navigateur annonce son type (`Content-Type: application/json`, corps `{}` s'il n'y a rien à dire) :
  adapter-node 6 ignore `ORIGIN` et suppose `https`, donc SvelteKit refuse en HTTP direct une requête sans type. Deviner
  le protocole d'après `Origin` affaiblirait la garde contre les autres sites ; `checkOrigin` reste la nôtre.
  Écritures de l'interface : `postEdits` envoie une écriture à la fois et ne suit que les révisions qu'elle a créées ; un
  409 oublie cette chaîne. `DELETE /api/settings/env` (NETTOYER) exige `names`, la liste affichée et confirmée.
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
- **Docker sans Portainer** — Fait : source `docker`, par le socket ou un proxy de socket en lecture seule (`createDocker`,
  même forme que Portainer) ; tuiles déclarées par les étiquettes `preemdesk.*` des conteneurs, avec l'un ou l'autre
  (`labelledServices`, `withLabelled` : le YAML l'emporte).
- **Secrets** — Fait : un seul mot de passe admin (réglages et terminal, qui le redemande), gardé en empreinte scrypt
  dans `.env` : un `.env` volé ne révèle aucun mot de passe ; l'écran de premier lancement le crée, avec un code à
  usage unique écrit au journal du conteneur (du réseau local seulement), et retire la dernière étape à la main de
  l'installation. À voir : chiffrer les clés d'API, utile seulement si la clé de chiffrement vit ailleurs (secret
  Docker). Variables `*_FILE`
  (`PREEMDESK_PASSWORD_FILE=/run/secrets/…`) pour les secrets Docker, Vault ou SOPS : fait, lues dans l'environnement du
  processus seulement, jamais dans `.env`. Déjà là : `.env` en 600, écrit d'un
  coup, jamais dans l'image ni dans git, et les deux mots de passe en variables du conteneur (docker-compose, Portainer),
  leur place recommandée, qui l'emportent sur `.env` (une variable vide ne compte pas).
- **Panneau des réglages** — Fait (maquette : artifact « Réglages Preemdesk ») : sept sujets dans un rail qui suit le
  défilement, une ligne d'aide sous chaque réglage, réglages fins repliés (logo, relais du titre), préréglages
  d'ambiance (`src/lib/theme/presets.js`, sans clé dans le YAML : ils posent des valeurs ; DÉMO retiré ; PERSONNALISÉ se
  garde dans PERSO 1 ou 2, écrites aussitôt sous `ambiances:`, `keepAmbiance`), curseurs qui affichent leur
  valeur en direct, ANNULER ; sur téléphone, une seule liste aux titres collés en haut. Les effets de l'alerte critique
  ont leur sujet, Alertes, sous Performances, avec TESTER (`?alerttest=1` le lance aussi depuis l'adresse).
- **Invités de plusieurs hyperviseurs** — Fait : une carte lit une source par service (`providersView`) ; la carte
  Invités a son mode `merge` (`CARD_SOURCES`), qui accepte plusieurs sources, deux Proxmox compris. `readWidget` lit
  alors chacune à part (`sourcesFor([nom])`, `Promise.allSettled`) et les assemble (`MERGERS`, `src/lib/providers/merge.js`) :
  chaque invité garde son hôte et l'adresse de son interface, une source injoignable est nommée (`offline`) sans
  éteindre la carte. Large, elle passe en colonnes de 23 rem au moins (`guests/columns.js`), remplies de haut en bas,
  la plus haute la moins haute possible ; un hôte coupé reprend son titre, et chacun a son socle (`cw-socle`, partagé avec Services). Une grille par lignes perdait une
  demi-ligne par groupe impair et défilait encore. La liste du titre passe en cases à cocher (`selected` du `SourcePicker`), écrites d'un coup à la fermeture du menu : la carte ne se recharge qu'une fois. Au-delà d'une source, le titre en dit le nombre (`Panel`), les noms au survol.
  La carte Stockage suit le même chemin (`mergeStorage`) ; ses socles restent entiers (`blockColumns`), et un desk
  construit tout seul la pose encore une fois par source, car elle ne doit pas défiler.
- **Desks depuis l'en-tête** — Fait : le + de la barre des desks ouvre leur menu hors du mode édition (renommer,
  réordonner, supprimer, `deskList`) ; un nouveau desk passe toujours par le mode édition.

## Plateau, tailles et mode édition

- **P3** — Mode édition : glisser-déposer, redimensionner, bibliothèque de widgets (dont `releases`
  en carte seule ou en onglet : la modularité est une des clés de l'interface ; rangée par rubrique, alphabétique, avec
  une description sous chaque nom et un champ de recherche, fait ; chaque carte dit sur quels desks elle est déjà posée, « posée : Réseau », onglets compris, fait),
  dispositions par taille d'écran ; l'UI réécrit le YAML (fait, voir Plateau).
- **Les API dans la bibliothèque** — Chaque ligne dit ce qui l'alimente (`cardFeeds`, `src/lib/widgets/edit.js`), nommé
  comme dans les réglages : la source qu'elle nomme, sinon celle qu'une carte à source unique lit d'office (la première
  de `sourceChoices`), sinon toutes celles dont la fiche liste la carte (`cards`). La recherche lit ce texte aussi. Une
  carte à source unique pas encore posée a une ligne par source libre, la première sans `sources` comme avant. VOIR SES
  CARTES, dans la fiche d'une API, ouvre `/?cards=<source>` : la page efface le paramètre avant tout (un rechargement
  ne le rejoue pas), attend la mesure du plateau, passe au premier desk sans `labels`, puis ouvre l'édition et la
  bibliothèque sur ce nom. Rien sur téléphone (la pile n'a pas de bibliothèque).
- **Desk construit d'après les API** — Sur un desk vide seulement (rien n'est jamais remplacé), OU CONSTRUIS-LE
  D'APRÈS TES API. `deskCards` (`src/lib/widgets/edit.js`) prend les cartes que la fiche de chaque source liste
  (`cards`), d'une rubrique ou de toutes, sans `NOT_AUTO`, rang par rang : la première carte de chaque fiche (`main`)
  avant les deuxièmes, et Services en tête s'il y a des tuiles. Une carte à source unique en a une par source (la
  première sans `sources`), les Invités (`merge`) réunissent les leurs, une carte multi-services n'est posée qu'une
  fois. `buildDesk` les range en colonnes de même largeur (18 à 36 cases, juste assez pour tout poser à sa taille
  d'ajout), chaque carte dans la colonne la moins chargée où elle tient à sa taille d'ajout (à leur minimum, elles
  s'entassaient), une carte principale à son minimum s'il le faut ; `fromColumns` étire les hauteurs jusqu'en bas : ni
  trou ni chevauchement. Le résultat entre dans le brouillon d'édition ; ce qui n'a pas tenu reste dans la
  bibliothèque, compté dans le message. Quand aucune carte ne tient, le desk reste vide et un message le dit ;
  l'avertissement de `fitContents` qui suit la construction s'ajoute au message au lieu de l'effacer (`buildNote`).
  Hors du plateau (pile, vue en étiquettes), un plateau invisible (`.plateau.probe`) garde la mesure de l'écran pour
  le desk qu'on crée : au-dessus de 1180 px, il occupe la zone de grille du desk, comme le vrai plateau.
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
  BAS en édition) : en bas, le bandeau passe en haut la liste des alertes s'ouvre au-dessus du
  bouton ; la pile d'un écran étroit garde l'en-tête en haut.
- **Ce qu'une modification du plateau recalcule** — Chaque case franchie recrée les emplacements (`slot`) de toutes les
  cartes. `slotCard` lit donc la clé de données à part (`{@const dataKey}`) : elle ne change pas, et une carte qui ne
  bouge pas ne refait rien. Lue dans `slot`, elle faisait passer ses données pour nouvelles, et la Topologie recalculait
  son Plan 2D (50 à 150 ms) à chaque case, pour n'importe quelle carte tirée. `e2e/plan2d.spec.js` compte les calculs.
- **Une carte en main** — Tant qu'une carte est tirée ou déplacée, le contexte `PLATEAU_GESTURE` (`held`) dit aux cartes dont
  la mise en page coûte cher de garder la leur : le Plan 2D et les tuiles Git ne se recalculent pas, tiennent leur taille et
  leurs données, et suivent leur carte par un `transform` (le plan s'étire, les tuiles ne font que rétrécir : rien n'est
  coupé). Ils se refont au lâcher, si quelque chose a changé. `followPointer` connaît toutes les fins : lâcher, lâcher hors
  de la fenêtre (un mouvement sans bouton), `pointercancel`, capture ou focus perdus, Échap pour un déplacement ;
  `stopEditing` finit aussi le geste. Un pointeur immobile ne le finit pas. Au clavier, pas de geste : chaque pas se calcule.
- **Alerte critique** — `src/lib/ui/alert-banner.js` (logique pure testée : textes, titre propre hors panne,
  correspondance incident → desk via `tileOf` et `CARD_SOURCES`) ; `AlertButton.svelte`, seul bouton pour tous les écrans ;
  `AlertTab.svelte`, le tracé, les effets, le cycle de vie et la liste. `Header.place()` pose le bouton, hors du flux, à
  gauche de la recherche (ou des desks quand la disposition réglée les colle) : un écart d'au moins la largeur réduite est
  réservé là en permanence, et la forme la plus large qui tient est choisie (`data-form` : `full`, `count`, `icon`). À
  1180 px et moins, une case fixe de 3.25rem dans la première ligne. Pas de bouton en kiosque, en édition, ni sur une vue
  en étiquettes tant que son tiroir des incidents est ouvert (`incidentsShown`). Losange sur `DeskNav.svelte` quand la panne n'est que sur un
  autre desk.
- **Rythme des cartes** — Fait : chacune a le sien (`refresh` de la carte, roue crantée, `src/lib/widgets/refresh.js`),
  jamais plus vif que sa source (2 s pour l'Hyperviseur et la BOX) ; au survol de son titre, « ↻ toutes les 5 s · relevé
  il y a 2 s », ou à côté avec `showRefresh`. `refreshRate` reste le défaut des cartes sans rythme à elles.

## Cartes : roue crantée, vues, raccourcis

- **Groupes de Services** — `serviceGroupIds` déduit les filtres des tuiles reçues à chaque relevé. Les quatre groupes
  prédéfinis gardent leur ordre, leur traduction et leur couleur. Les autres suivent dans l'ordre de leur première
  apparition. Le nom d'origine sert de clé pour distinguer deux groupes même si leur casse seule diffère.
- **Socles de Services** — Un socle par gestionnaire, côte à côte dans les deux tailles (`S` et `L`, `md` accepté comme alias YAML de `L`, choix dans la roue crantée de Services) : en S un registre aux colonnes comptées (`boardRows`), en L des tuiles de hauteur fixe de haut en bas réparties par `planTileSections` (nombre entier de colonnes par socle et `flex: var(--cols) 1 0` pour une largeur de tuile uniforme ; si elles débordent, grille `fill`). Le cadre (`.cw-socle`) est une petite carte : fond et liseré en anneau dans `::before` et `::after`, comme `cw-panel`, jamais un `clip-path` sur le socle (le glitch en pose un, et la cible tactile de ↗ en sortirait coupée). Sans groupement (`groupBy: false`), une seule section, sans nom ni cadre. Les réglages d'affichage de Services (`sourcesCacheKey` filtré) ne purgent pas le cache serveur des sources et s'appliquent instantanément côté client.
- **Ordre des services** — Ordre « custom » dans `services` : un crayon à côté de ce choix rend les tuiles déplaçables dans leur gestionnaire, sans passer par le mode édition ; VALIDER écrit dans le YAML (`serviceOrder`).
- **Éteint exprès** — `topology.switchedOff`, écrit par la topologie, les Alertes, le biomoniteur et la carte Services (bouton au
  survol d'une tuile tombée, à côté du lien et pas dedans). `switchedOff()` (`src/lib/providers/switched-off.js`) en déduit le
  reste : une tuile et une source à la même adresse (origine de l'URL) sont la même chose, l'une déclarée, l'autre suit ; un
  hôte Proxmox (`host`, `pve-garage/host`) emporte les tuiles de sa machine (nom d'hôte de l'URL, sans résoudre les noms de
  conteneur). Côté serveur, une tuile éteinte passe en `stopped` (« éteint », ou « éteint avec pve-garage ») et ses alertes se
  taisent ; côté page, `offSources` fait taire les cartes de ces sources dans la vue en étiquettes (ni panne, ni tracé du
  biomoniteur). Seule une tuile déclarée sous `service:Nom` porte `declared`, donc le bouton pour la rallumer.
- **Cartes raccourcis** — Le titre d'une carte qui lit un seul service ouvre son interface, dans un nouvel onglet (`cardLink`).
  Une carte qui réunit plusieurs services n'a pas de lien, sauf la lecture en cours, où le nom de chaque source mène à elle
  (`origins`). Chaque socle de Services mène à son gestionnaire par son titre, un bandeau cliquable d'un bord à l'autre (`.manager-open`) ; sans adresse, le titre reste simple. L'adresse est `href` de la source, sinon
  `url` (`openAddress`). À venir, avec le navigateur intégré : la lightbox.
- **Source d'une carte hors ligne** — Le nom après `//` vient des données (`data.source`), absentes quand la source ne
  répond pas. Pour une carte à source unique (mode `one`), la page passe aussi la source qu'elle lit (`sourceNameOf`, le
  même calcul que le serveur) par le contexte `CARD_SOURCE` : `Panel` l'affiche quand les données manquent, et garde son
  menu de source ouvrable, pour qu'une carte tombée puisse lire une autre source. Les cartes qui réunissent plusieurs
  sources n'ont pas de nom unique à montrer.
- **Changer de desk sans attente** — L'onglet s'affiche actif d'abord (`opening`), les cartes se montent à l'image d'après ; l'appui
  sur un onglet monte déjà son desk, caché (`mountDesk`), mais pas le survol : des cartes interrogent le serveur dès leur montage. Un desk caché l'est par `content-visibility: hidden`,
  pas `display: none` : ses cartes gardent leur taille, au lieu de se mesurer à 0 puis de se refaire en entier au retour.
  Une taille ne dit donc plus si une carte se voit : une minuterie demande `isHidden` (`src/lib/fx/hidden.js`), les
  `IntersectionObserver` voient juste, et les animations CSS sont mises en veille (`.desk.off.sleeping`) au repos, après
  le glitch (jamais pendant le trajet ni à l'arrivée).
  Sans prise en charge du navigateur, `display: none` reste. Pendant le glissement, la piste (`.track`) ne change plus de
  géométrie : le desk quitté se superpose (`.desk.leaving`, `position: absolute; inset: 0`) et les deux desks glissent
  par `transform: translateX` (100 % → 0 et 0 → -100 %, ou inversement), avec `contain: layout style` hors édition.
  L'adresse (`syncDeskUrl`) s'écrit aussi au repos après le glitch ; `rootRem` (`src/lib/fx/rem.js`) met en cache la
  taille racine jusqu'au redimensionnement ou changement d'échelle sur `<html>`, `Header.svelte` réutilise son dernier
  placement pour `alertHost`, et `measurePlateau` / `Services` ignorent les mesures redondantes.
  À l'arrivée, une fois la page fluide (`waitSmooth` : deux images de suite < 50 ms, borné à 300 ms), `glitchSections`
  (`src/lib/fx/glitch.js`) lance une animation CSS normale (sans boucle d'images ni lecture de géométrie : `Panel.svelte`
  maintient déjà `cw-glitch-tall` via son `ResizeObserver`) sur toutes les cartes et cadres intérieurs (socles de Services,
  groupes du dock, biomoniteur), décalés de 35 ms (réduit au besoin pour finir ~500 ms après l'arrivée). Les petits cadres
  et socles jouent `cw-glitch` (tranches franches sous 50 %, décalages 4 à 6 px, `drop-shadow` rouge/cyan) et les grandes
  cartes (`>= 260 px`) `cw-glitch-tall` (bandes ≤ 1/3, jamais de carte noire, décalages ≥ 6 px et `drop-shadow` rouge/cyan).
  Comme l'animation CSS suit l'horloge réelle et revient à `none` dès 60 % (126 ms), chaque pose découpée dure 21 à 32 ms
  et ne reste jamais figée en cas de ralentissement. Le réglage « Glitchs », « Animations » et `prefers-reduced-motion`
  restent respectés.
- **Recherche de l'en-tête** — Sa largeur change d'un coup et les blocs voisins se recalent dans la même image (`place`) : l'animer
  refaisait l'en-tête à chaque image, 250 ms durant. Seul le dessin se déroule (`unroll`) : une valeur, `--unroll`, va de 0
  (repliée) à 1 (ouverte), et la découpe du champ, le glissement des voisins et les fondus en sont tous des `calc()`, donc
  toujours d'accord entre eux. Des animations séparées (découpe d'un côté, glissement confié au processeur graphique de l'autre)
  pouvaient se décaler d'une image. Chaque bloc part de là où il se voyait, même au milieu d'un déroulé ; un bloc qui change de
  ligne apparaît à sa place. À la fin, `settle` retire tout.
- **Rangées de Services (taille S)** — Le moins de rangées où le plus long nom tient (`longestRem`, estimé par ses lettres, sans
  lire la page), réduit seulement si la carte n'est pas assez haute, puces comptées à la largeur réelle de chaque socle
  (`pillLines`). En panne et à l'étroit, « hors ligne » laisse sa place au nom, déjà rouge et marqué.
  La mesure d'un service se montre en entier ou pas du tout : trop longue, elle passe à une seconde ligne, cachée (CSS seul).
- **Source déjà sur le desk** — `pickerFor` donne au menu toutes les sources possibles et marque `taken` celles d'une autre
  carte (`freeSources`) : dès deux sources déclarées, le nom reste cliquable et le menu dit pourquoi l'une ne se choisit
  pas. `aria-disabled` plutôt que `disabled`, pour que le clavier l'atteigne et que la mention soit lue.
- **Notes** — Une carte, un fichier Markdown (`options.file`, `notes.md` par défaut) dans `config/notes/`, hors du YAML et hors
  git. `notes.dir` pointe ailleurs : un coffre Obsidian monté dans le conteneur, ou tout dossier de `.md`, sans rien imposer.
  Le fichier est lu à chaque relevé, écrit d'un coup ; une version plus récente n'est jamais écrasée sans le dire. L'API n'accepte
  que les fichiers nommés par une carte : le reste du coffre lui reste fermé.
- **Roue crantée des cartes** — Une roue commune (`src/lib/ui/CardGear.svelte`), à droite du titre, hors du mode
  édition : AFFICHER coche les blocs de la carte, écrits dans `options.hide` (`cardHide`, clés permises par
  `CARD_FIELDS`, `src/lib/widgets/fields.js`) ; une carte peut y ajouter ses réglages (les vues de l'Hyperviseur).
  Faites : Hyperviseur, Onduleur, BOX, Météo, Débit, Lecture, Téléchargements, Réseau, Invités, Stockage, Maison. Les alertes
  d'une carte ne se masquent pas. Sans roue : les cartes faites d'une liste (Services, Alertes, Terminal, Notes, Liens,
  Caméras, Flux, Topologie, Calendrier, Sorties, Ressources, Conteneurs, Sauvegardes, Indexeurs, Certificats, Disponibilité, Accès distant,
  bandeau, onglets), qui ont leur menu ou ne
  sont que leur liste. Les Compteurs, sans en-tête, ont la leur dans leur coin, au survol : une case par chiffre (`key` de
  `mapCounters`) et `details` ; le serveur relève tout, la carte filtre, et la roue ne propose que les cases présentes.
- **Vues de l'hyperviseur** — Mesures, CPU, RAM et « l'un sous l'autre » se règlent par carte, dans sa roue crantée à
  droite du titre (`options.metrics`, `cpu`, `ram`, `stacked`, écrits par `cardViews`) ; `metricStyle`, `cpuView`,
  `ramView` et `nodeStacked` de `appearance` restent le défaut des cartes sans les leurs, hors du panneau Affichage. Les anneaux par défaut. Lot 1 fait : battement de cœur pour le CPU (40 à 180 par minute, du vert à l'orange, seul le
  rythme dit la charge), niveau sur la dernière heure pour la RAM. Maquette : artifact « Maquettes Hyperviseur ». Lot 2
  fait : oscilloscope à rémanence et lignes de crête, sur la charge de chaque cœur (`cores` : Node Exporter, par ses
  compteurs entre deux relevés, ou Unraid ; l'API de Proxmox n'a que le total, la vue n'a alors qu'une onde ou une
  ligne). Lot 3 fait : matrice mémoire (`ramParts` : RAM des invités Proxmox, l'hôte pour le reste, cache du noyau par
  Node Exporter ; Unraid : système, cache, libre). Sans charge par cœur, la ligne unique des crêtes s'appelle « cpu ».
  Les crêtes ne repartent plus vides au chargement de la page (fait) : le serveur garde les 36 derniers relevés de
  charge de chaque machine, horodatés, 30 min au plus (`src/lib/history/loads.server.js`). Chaque lecture de la carte
  les nourrit (`withLoads`), et page fermée le relevé de fond de 30 s, dont `sample()` rend aussi `cores` ; il ne
  s'ajoute que si aucune carte n'a lu la machine depuis 20 s. Ils s'écrivent dans `core-loads.json` à l'arrêt. La
  carte les reçoit (`loadHistory`) ; `Ridges.svelte` en repart au montage ou après un trou de plus de trois pas. Chaque
  point se place d'après son écart au plus récent, qui est la lecture reçue : aucune horloge à accorder entre serveur
  et navigateur. Le pas de l'échelle (médiane des écarts) rejoint sa nouvelle valeur en 1,5 s au lieu de sauter quand
  les points du fond cèdent la place à ceux de la page ; l'étiquette de gauche dit l'âge du plus ancien point du cadre.
- **Disques de l'hyperviseur** — Fait : la case « disques » donne le remplissage de chaque disque entier, pas de ses
  partitions (`drives`, `proxmoxDiskFill` dans `disks.js`). L'API de Proxmox ne le dit pas : il se déduit de ce que
  porte chaque partition (`disks/list?include-partitions=1&skipsmart=1`). Un groupe LVM (`disks/lvm`) compte ce qu'il a
  alloué, moins le vide de ses pools fins (`disks/lvmthin`) et de la racine, supposée dans le groupe `pve` de
  l'installeur ; un pool ZFS (`disks/zfs` et son arbre), sa part occupée, au nom de ses disques (`sda3`, lien by-id,
  disque entier) ; une partition montée, le stockage dossier de la taille la plus proche (90 à 100 % de la sienne) ;
  amorçage, EFI et swap, pleins. Une partition qui ne se relie à rien (OSD Ceph, montage hors stockage) laisse le
  disque sans chiffre (« — ») plutôt qu'avec un faux. Un jeton sans Sys.Audit n'a pas la case ; la roue crantée la masque
  (`hide: [drives]`).
- **Carte générée** — Faite (carte `api`) : une source `kind: api`, une carte en chiffres ou en liste, les champs cochés
  dans l'arbre de la réponse (roue crantée › CHAMPS, mot de passe admin). Faits aussi : une condition qui la met en
  défaut et lève une alerte (CHAMPS › ALERTE), des modèles par service (Gitea ou Forgejo, Bazarr, Healthchecks,
  Syncthing, `api-templates.js`), à compléter au fil des demandes, et la carte Page (`frame`, iframe) pour le reste.
- **Carte Lecture élargie** — Faite : la carte `plex-now` est celle de la fonction « lecture en cours », pas d'un
  service : Plex (par Tautulli ou directement), Jellyfin, Emby, Silo, la musique de Navidrome, les livres
  audio d'Audiobookshelf. Reste, si on le demande : marquer chaque flux vidéo, musique ou livre.
- **Silo dans la carte Lecture** — Faite (`src/lib/providers/silo.js`), par son API native et jamais par ses ports
  compatibles Jellyfin. Silo ne relève la position que toutes les 10 à 15 s : elle est prolongée depuis
  `position_updated_at`, sauf en pause, de 60 s au plus (la borne de son client web) et jamais au-delà de la durée.
  `completed` n'est pas lu (vrai dès qu'on saute à la fin) ; un temps vu se lirait dans `played_seconds`. L'affiche est un
  chemin signé qui expire : relu dans les sessions à chaque demande, sur l'hôte de Silo seulement, sans la clé, relayé par
  `/api/plex/poster`. `/admin/users`, qui rend les e-mails, n'est jamais appelé, et seuls les champs affichés sortent. Le
  profil (`profile_name`) est joint au compte dans `user` (« compte · profil ») : il suit partout la règle du compte. La
  carte ne montre ni affiche dans l'historique, ni résolution : `catalog/items` et `source_video_height` ne sont pas lus
  (à savoir : `content_ids` se répète, une virgule rend une liste vide ; une source haute de 360 px y est dite « 480p »).
  TESTER (`silo.server.js`) lit d'abord `/api/v2/system/info` sans la clé : `/health` répond 200 avec une page web, et la
  clé ne part qu'à un vrai Silo en API 2. Limite connue : une lecture en pause dont le client est coupé reste jusqu'à 30 min,
  le temps que Silo la ferme. Silo ouvre aussi un port compatible Jellyfin (8096), que le scan réseau nomme Jellyfin.

## Vue en étiquettes (POULS)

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
  Services, sa matrice plafonnée (carrée en `S`, au plus 2:3 sur toute la largeur de sa colonne en `L`), fiche de survol, pistes, branchement, alerte qui naît) ; la scène est une grille
  calculée (`sceneLayout`, `src/lib/widgets/scene.js`) qu'elles remplissent sans trou ni défilement, rangées de même
  hauteur, carte large sur deux colonnes, dernière de rangée étirée, chaque carte au-dessus de son minimum
  (`CARD_SIZES`) ; plus de place : la plus ancienne non gardée se referme et le dit ; au-dessus de 1 180 px la vue
  épouse le desk hors du flux (dans le flux, le desk prenait sa hauteur et la page défilait) ; TRIAGE / RUBRIQUE et ◇ GARDER écrits aussitôt (`deskLabels`). Lot 2, fait : `impactChain()`
  (`src/lib/providers/impact.js`, pure et testée) : chaque maillon sous ce qui le porte (hôte Proxmox, invités, conteneurs
  sous l'invité Docker ou sous celui qui leur prête son réseau, tuiles sous leur conteneur ou leur invité, assemblés par
  `groupByManager`), une panne sans parent tombé est une racine ; la carte Services en sort `incidents`. Dans `touched`,
  un conteneur et la tuile qu'il porte (lien parent, pas le nom) ne font qu'un : la tuile reste, avec la panne de l'un ou
  de l'autre et le nom du conteneur (`container`) ; un conteneur sans tuile compte seul. Tiroir, dock et alerte lisent ce
  même nombre ; la boîte noire garde les deux maillons, chacun sa ligne. Tiroir
  d'incident en tête de la scène : la chaîne, la racine qui bat, ce qui tombe avec elle et la carte de chacun (OUVRIR,
  par le champ `cards` de la fiche de la source du même nom), OUVRIR LES CARTES TOUCHÉES, RÉDUIRE, et une pastille
  ⚠ INCIDENT en tête du dock pour le rouvrir. Fait aussi : les tuiles tombées avec la racine
  d'un incident se taisent, la racine parle pour elles dans la carte Alertes et les notifications (« gluetun tombé,
  3 services touchés », `foldIncidents`, `alerts.js`) ; SOURDINE dans le tiroir, sur cette alerte ; `depends_on` de
  Compose (étiquette `com.docker.compose.depends_on`, même projet) donne au conteneur son parent après le réseau
  prêté (un parent par maillon). Puis une dépendance non déclarée : quand plusieurs conteneurs tombés sont chacun
  racine, celui dont les variables d'environnement (lues en mémoire, seul le nom trouvé en sort) ou le journal des
  15 dernières minutes nomment un autre passe sous lui (`mentionOf`, `hiddenParents` d'`index.server.js`, gardé 5 min ;
  un indice qui boucle est oublié). Une tuile jointe par un reverse proxy (hôte d'un routeur Traefik, d'un proxy host de
  NPM : `routes` de `proxies.js`) se range sous l'amont qu'il sert, pas sous le proxy (`throughProxy` ; pas Caddy, dont
  seules les métriques sont lues). Mesuré par un banc de pannes au labo. Sur un desk en étiquettes, l'onglet ALERTE s'efface (`tabless`, ses effets restent) :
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
  plus. Il reste dans le flux une fois ouvert (sans masquer les onglets) et s'ouvre ou se replie en miroir : hors flux
  (`position: absolute` via `.opening` / `.closing`) pendant tout le glissement FLIP en `transform` et `opacity`
  (`bioBodyEl` et les blocs dessous : `.deck`, plus `.dock` sous 961 px), avec entrée dans le flux synchronisée par
  `flushSync` en fin d'ouverture (le bas de `.deck` ne remonte jamais au-dessus de sa place finale, et `.scene.bio-sliding`
  pose `overflow-y: clip` au-dessus de 1180 px pendant l'animation seule pour que `.deck` décalé en `transform` ne crée
  jamais de barre de défilement) et filtrage de
  `fallen` maintenu pendant `.closing` pour que le contenu garde exactement sa taille et sa disposition ; les maillons
  de la chaîne (`.chain`, `.knot`, `.hit`, `.mini`) portent `min-width: 0`, `max-width: 100%` et `overflow-wrap: anywhere`
  pour passer à la ligne sans jamais sortir du tiroir sur téléphone ; bascules
  rapides reprises depuis la position visuelle courante ; bascule immédiate sans animations ou `prefers-reduced-motion`.
  Au retour, 3 s ouvert et un sursaut. Tous les tracés dans un seul canvas (`Biotrace.svelte`, `frameLoop`, 30
  images par seconde, figé en mode léger) : environ 1 % d'un cœur replié, 5 % déplié sur un incident (Edge sans
  écran, build de production, démo ; Firefox et téléphone à mesurer). Le dock ne bouge pas quand elle s'ouvre (`fit`
  retire la hauteur dépliée) ; au téléphone, elle passe avant le dock. Le tracé d'alerte de
  l'en-tête (`alertEcg`) s'efface sur ce desk : un seul pouls. Il se retire (`labels.bio: false`, roue crantée de la page, AFFICHER) : la ligne
  d'état d'avant (`.bio.plain`), le tiroir d'incident dessous, et le tracé de l'en-tête revient (`pulseless`). Les
  cartes de l'accueil n'ont plus leur nom au-dessus d'elles ni AGRANDIR. Le dock se choisit dans la même roue
  (`labels.hide`, comme les onglets) : décochée, une sonde n'y revient qu'en alerte et reste comptée (`docked`). Le
  dock entier se retire de même (`labels.dock: false`, AFFICHER) : la scène prend toute la largeur (`.dockless`) ; il
  ne revient pas en alerte, le biomoniteur et son tiroir le disent déjà. Un
  réglage de carte s'écrit à sa place sur le desk qui la porte (`home`, `labelledCards` ; une carte posée l'emporte sur
  le même onglet) ; aucun ne la porte : le desk en étiquettes en reçoit une, dans ses `widgets`, par la même écriture
  (`labelCard`, `placeOf` dans la page). L'accueil se choisit aussi dans cette roue (ACCUEIL) : Services d'office (même vide, sans mock sur une instance réelle), Liens d'office s'il y a des favoris, Notes s'il n'y a pas de météo (`homeCards`, `layout.js`) ; décochée, une carte de l'accueil s'efface (`labels.hide`) ; cochée, celle que le desk n'a pas s'y pose (`labelCard`), sans passer par un autre desk. En anglais (P5) : BIOMONITOR.
  Refonte POULS (23 déc. 2026) : dock unifié en une seule carte `.cw-panel` sur 1 colonne (`minmax(17.5rem, 20.5rem)`) avec onglets `HÔTE` / `RUBRIQUE` biseautés à 45° soudés en tête et socles `.cw-socle` internes (machines seules regroupées dans `MACHINES`, puces cliquables sans préfixes redondants ; aucune alerte ni encart « À surveiller » dans le dock tant que le biomoniteur est actif) ; barre d'onglets de la scène soudée à 45° au haut de la carte active (`labels.tabs`, défaut `SERVICES` + `alerts` + `terminal`, bouton `+` et menu **SCÈNE → Onglets** proposant toutes les cartes compatibles configurées et les ajoutant via `labelCard` sans obliger à les poser sur un autre desk) ; menu déroulant cochable **SCÈNE → Accueil** (`labels.home`) incluant les cartes compactes compatibles dont `ups` (Onduleur).
  L’onglet Services de POULS reste monté sous les autres (`.home.asleep`, `content-visibility: hidden` et `inert`) dès sa première
  ouverture, colonne de droite comprise (la refaire au retour tombait en plein glitch), animations en pause ; sous 1181 px,
  `display: none`. Les autres vues, et une carte Caméras de la colonne, se démontent : caméras et terminal travailleraient cachés pour rien.
  Au changement d’onglet (`openTab`), les cartes qui arrivent glitchent une fois la page fluide (`waitSmooth`, `glitchCard`).
  `fitText` (Culture, Galerie) retient par bloc le résultat des huit derniers états calculés (boîte et taille racine) et le
  repose sans essai, car chaque essai force une mise en page. Un autre texte ou l’arrivée des polices repart à vide. `contain` sur le bloc, mesuré, n’y gagne rien.
  Une ombre portée ne se voit pas sous le fond opaque d’une carte : son contenu, transparent, porte donc aussi le
  dédoublement (`cw-glitch-split`), sauf dans Services, dont les socles ont déjà le leur.
  Deux seuils de largeur, à changer ensemble dans le CSS et le script de `LabelsView.svelte` : sous 961 px, dock et scène
  s'empilent (`wide`) ; sous 1181 px, la page défile et la grille calculée d'après la hauteur ne sert plus (`bounded`), car
  cette hauteur dépendrait des cartes qu'elle mesure. Jusqu'à 1180 px, les cartes ont donc une hauteur minimale, pas fixe.

## Flux et topologie

- **Zoom du flux** — Fait : le bouton ▸ d'une machine l'ouvre ; le reste du flux s'efface, elle glisse au bord
  (gauche en Entrant, droite en Sortant, View Transitions) et ses services se déploient sur trois colonnes
  aérées, chacun avec son débit ; une carte large garde le chemin qui y mène (`pathColumns`, une colonne pour
  11 rem) ; une machine ne s'ouvre qu'au clic (l'ouverture d'elles-mêmes des machines au bout du chemin, retirée en
  déc. 2026, ralentissait l'affichage de chaque vue) ; plusieurs machines ouvertes, chacune face à sa
  bande de services, la place partagée selon leurs besoins (`shareRoom`) (`src/lib/widgets/flow/zoom.js`, colonnes fournies à la carte ; `machineRows`,
  `src/lib/providers/zoom.js`). Caddy pour ce qui passe par lui, sinon le compteur du conteneur ; la règle qui
  rattache une tuile à son conteneur est celle de Services (`containerOfItem`).
- **Quinconce du flux** — Fait : une colonne dont les blocs ne tiennent pas dans la hauteur passe sur deux rangs
  décalés d'une demi-hauteur, la plus débordante d'abord, tant que chaque bloc garde 8 rem de large
  (`staggerColumns`, `src/lib/widgets/flow/layout.js`). La carte mesure ses blocs dans le navigateur et retient les
  colonnes par leur contenu : une autre vue n'en hérite pas, et la colonne redevient simple quand la place revient.
  Chaque bloc prend deux rangées de grille (`minmax(1rem, 1fr)`), une colonne dédoublée deux parts de largeur
  (`columnTracks`, en `cqw`). Le routeur accepte le milieu d'un écart serré (4 px, `TIGHT_LANE`) et vise, en
  traversant une colonne, la hauteur où il en sort : un lien vers le second rang passe entre deux blocs du premier.
  Au-delà de deux rangs, ce qui déborde reste coupé.
- **Vue d'ensemble du flux (TOUT)** — Fait. `overviewLayout` (`src/lib/widgets/flow/layout.js`) place chaque
  nœud selon son rôle (`ROLES`) : Internet, la maison et les appareils ; le routeur ; tunnels, proxy et VPN ; le
  reste ; le NAS. Les colonnes vides sont retirées, puis chacune s'ordonne comme dans les autres vues (`untangle`).
  - **Sens des traits.** Un lien qui irait de droite à gauche est retourné, ses deux débits échangés. Internet n'a
    donc plus de double d'arrivée : `overview` ne fait plus que réunir les liens opposés.
  - **Cadres.** Un invité de la colonne des machines va dans le cadre de son hôte (`hostOfGuest`, le premier
    Proxmox à défaut). Un proxy ou un tunnel invité reste dans sa colonne. Un lien entre deux blocs d'un même cadre
    n'est pas tracé.
  - **Troncs.** Deux liens ou plus d'une source et d'une nature vers un même cadre deviennent un tronc vers le
    cadre, avec la somme des débits et `count`. Ses `twigs` partent du bout du tronc, dans un second passage de
    `traceLinks` ; mesurés à zéro, ils sont fins et sans paquets.
  - **Grille.** Le cadre est une sous-grille (`subgrid`) de sa colonne : une rangée pour son titre, une par invité.
    En quinconce, ce sont des demi-rangées, et seul un cadre de trois invités ou plus se décale.
  - **Routeur PCB 45°.** Routage orthogonal à chanfreins 45° et couloirs espacés sans chevauchement sur l'ensemble des vues (Accès, Entrant, Sortant, Stockage, Maison, Tout), ports de sortie enroulés si un bloc concentre beaucoup de liaisons, et troncs dépliables/repliables par cadre.
  - **Secondaire.** Les liens `faint` (DNS, vidéo, messages) restent à 30 % d'opacité jusqu'au survol d'un de
    leurs blocs.

  Ce qui ne tient pas, même en quinconce, reste coupé.
- **Topologie en circuit imprimé (Arasaka Holo-Deck)** — Fait (maquettes « Topologie en circuit » puis « Arasaka Holo-Deck », déc. 2026) : chaque lien est une
  piste routée sur une grille au sol (`routeTraces`, `src/lib/widgets/topology/traces.js`, A* : coût aux coudes,
  aux croisements, aux pistes étrangères longées ou côtoyées ; les pistes d'un même bloc se rejoignent en tronc),
  à angle droit, coins coupés à 45°, une pastille à chaque bout et impulsions PCB animées. Rendu 3D ombré sur 3 faces, arêtes spéculaires, silhouettes matérielles (baies NAS, lames VM + barre RAM, anneau réseau), cadres de zones nommés au sol (`01 // BORDURE & ACCÈS`, `02 // HYPERVISEURS`, `03 // STOCKAGE & VPN`, sans légende couleur en bas), étiquettes pilules sombres avec repères et fiche `DATA` 3D inclinée enrichie (hôte, invités et connexions cliquables). Le plateau de l'hôte se traverse : un via y monte
  et la piste court entre les invités, qui ont chacun la leur (`splitOnFloor`). Calculées une fois par forme du
  graphe (20 à 45 ms jusqu'à 40 invités), elles pivotent avec la scène. Tout reste illuminé par défaut ; survoler ou verrouiller un module n'isole que ses pistes et ses voisins (le scanner automatique tourne après relâchement sans éteindre la scène ; un clic dans le vide relâche). Orbite 3D au glisser clic gauche ou clic droit (retour après `RETURN_MS`) et zoom à la molette ou par les boutons loupe `−` / `%` / `+` (`72 %`–`165 %`). L'onglet `PLAN 2D` et l'export ont leur entrée ci-dessous ; le bouton plein écran ouvre la modale avec l'animation d'ouverture/extinction de `ServiceFrame`.
- **Plan 2D par blocs** — Fait (maquette B, déc. 2026) : le réseau en haut, un bloc par hôte avec ses invités dedans, le
  stockage et le réseau local à côté ou dessous. `blueprint.js` calcule tout sans DOM, dans des unités où un nom mesure
  toujours `NAME` : une dichotomie cherche le plus petit nombre d'unités par pixel qui tient, donc le plus gros texte.
  En plein écran, l'air passe avant le texte (`airOf`) : le plus d'écart possible tant que les noms gardent 20 px dans une
  scène de 1951 px de large (2560 × 1440), en proportion ailleurs, jamais sous 17 px sans y être forcé ; des invités sur
  une seule rangée par hôte d'abord, leurs liens arrivent droit. L'écart entre deux liens parallèles (`lane`) ne cède
  qu'en dernier. Une carte garde les écarts serrés (`TIGHT`).
  La place des états et des mesures est réservée d'avance : une panne ou un chiffre ne déplace rien, seul un ajout de
  machine ou un nom changé réorganise. La carte passe par des niveaux de détail (tout, sans services
  mais avec les logos des conteneurs, noms seuls, un bloc par hôte, puis des cases sans câbles) tant que les noms resteraient sous 12 px. `focusLinks` (`lanes.js`) donne à
  chaque lien d'une machine isolée son couloir : un A* par lien, où un virage et un croisement coûtent et où longer un
  autre lien à moins de `lane` est interdit. Une seconde passe reprend chaque piste une fois les autres connues ; une
  piste enfermée passe devant et tout se retrace. Un hôte non concerné se contourne, l'en-tête d'un hôte large laisse un
  passage (`gate`). Chaque pastille se pose sur sa piste avant que la suivante ne soit tracée, qui l'évite ; sans place, la
  piste change d'accès. Les liens au repos sont des réseaux (`net`) : un point aux branchements (`jointsOf`), un contour
  sombre aux croisements ; ils disparaissent pendant l'isolation. `tests/fixtures/plan-geometry.js` contrôle tout cela.
  `docker.<tunnel>.clients.all` porte la liste entière des conteneurs, que la vue 3D abrège. `PlanDrawing.svelte` ne fait que dessiner,
  à l'écran comme à l'export ; `Blueprint2D.svelte` porte le zoom, le pincement et le clavier. Un hôte chargé ne passe
  pas en rouge : aucun seuil de CPU ni de RAM n'est réglable, une deuxième règle contredirait celles des alertes. Seules
  ses barres changent de couleur (75 et 90 %). Un socle (hôte, stockage, réseau local) a un fond opaque
  teinté à 10 % de la couleur de sa famille et un cadre de cette couleur ; ses tuiles et les équipements restent neutres
  (`PAINT`). Entièrement neutres, les socles se fondaient dans leurs tuiles. Au-delà de 10 %, le gris des libellés
  (`--color-label`) descend sous 4,5:1 avec un accent clair. Une panne teinte le bloc en rouge, avec une croix pour ne pas
  dépendre de la couleur.
- **Plan 2D : logos, conteneurs et câbles** — Fait (maquette gv-1, déc. 2026) : `logoFor` prend le logo du nom de la
  machine, sinon celui de son seul service, sinon celui de son genre (`KIND_LOGOS`). Dans
  les tuiles qui n'ont qu'un nom, il prend la place libre, à la même taille pour toutes (`growLogos`). `planContainers` (`portainer.js`)
  ne donne que le nom, l'état et l'adresse de l'hôte Docker, tirés du relevé déjà fait pour le graphe ; `placeContainers`
  les range chez la machine qui porte cette adresse (Docker sur l'hôte même : une tuile « Docker » de plus). Un nœud du
  graphe qui est aussi un conteneur (tunnel, VPN) n'est pas dessiné deux fois (`homes`). Une machine à conteneurs prend
  toute la largeur de son hôte ; sans la place des logos, elle porte la croix et le pied nomme ce qui est tombé. Le nom
  d'un logo sort au survol et au clavier (un arrêt de Tab par machine, puis les flèches), jamais dans un `<title>` que
  l'export emporterait. Un câble n'est épais (`thickness`, par paliers) que si sa vitesse est lue et si le chiffre tient
  dessus ; aujourd'hui `lineMbps`, la ligne d'une Freebox (`maxDown`), et rien d'autre. La légende d'épaisseur (`footOf`)
  ne s'affiche que si au moins un câble tracé porte cette vitesse (`hasSpeed`). Tunnel et partages montés sont en
  tirets : ce ne sont pas des câbles. Dans un hôte (`guestTile`), un nœud réseau hébergé (`CORE_KINDS`) dont le nom
  arrive tout en majuscules repasse en minuscules pour s'aligner sur ses voisins, tandis que les équipements du haut,
  les hôtes et le stockage restent en majuscules. Le compteur d'anomalies (`downCount` dans `Component.svelte`) lit
  `planModel(data).stats.down` en `3D ISO` comme en `PLAN 2D`, carte et plein écran, en dédoublonnant les conteneurs déjà
  en panne dans le graphe (`c.node`, un nœud resté en ligne laissant tout de même compter son conteneur tombé) et en
  excluant les machines éteintes ou non surveillées ; en 3D, ce bouton de compteur (cible 44 px, sans `title` redondant)
  expose les noms en panne en infobulle au survol et au clavier (`alarm-tip`) et sélectionne l'hôte Docker au clic. En carte, stockage et réseau local ont aussi une disposition en colonnes à côté des
  hôtes (`columns`), et la fiche se superpose au lieu de prendre sa colonne.
- **Export et anonymisation** — Fait (déc. 2026) : `svg-export.js` rend une feuille à part, hors écran et à taille fixe
  (2D : 2400 × 1350, élargie pour un très grand homelab ; 3D : 1600 × 1000), puis la sérialise sans attributs `data-*`,
  `aria-*` ni classes, polices embarquées (`fonts.js`) : le fichier s'ouvre seul. L'anonymisation (`mask.js`) ne fouille
  pas le dessin : elle reconstruit les données avec ce qui a le droit d'apparaître (rôles, états, mesures, types) et le
  schéma se dessine d'après elles. Un champ ajouté un jour aux données reste donc caché tant que personne ne l'y inscrit.
  Un logo se choisit d'après le nom : `icon` n'est pas transmis et un faux nom ne désigne aucun service, il ne reste que
  le logo du genre.
  `tests/fixtures/homelab.js` porte un repère unique dans chaque champ libre ; les tests exigent qu'aucun n'en sorte.
- **Fiche et titres de zone de la topologie** — Fait : le corps de la fiche (`.data-body`), sous ses boutons, se condense
  d'abord (`tight`, mesuré à chaque changement de taille ou de contenu), puis défile ; il ne prend le focus que s'il
  défile, et repart du haut sur une autre cible. `placeTitle` (`scene.js`) garde chaque titre de zone dans la scène et
  hors de la barre d'outils : à sa gauche s'il y tient, sinon au-dessus. Une zone zoomée hors du cadre emporte le sien.
- **Plusieurs Proxmox** — Fait : la détection et le graphe lisent chaque source Proxmox, pas seulement la première
  (`otherHosts`, `src/lib/providers/index.server.js`). Un autre que le premier a son hôte `source/host` et ses invités
  `source/numéro` (`otherHost`, `joinGuests`, `hostOfGuest`, `graph.js`) : deux hôtes numérotent pareil, et le premier
  garde `host` et ses numéros nus, ceux des topologies déjà écrites. Le schéma accepte ces ids dans les liens. Chaque
  hôte a son plateau dans la scène, les uns derrière les autres (`layoutScene`), chacun ses invités (`plateOf`) ; une
  piste d'un plateau à l'autre se trace et monte sur chaque socle (`splitOnFloor` prend plusieurs socles). Les
  volumes des autres hôtes se nomment `source/volume`, un nom nu désigne le premier Proxmox ; le graphe les lit sans les
  disques (`volumes`). La détection ne lit que les stockages réseau (`shares`, ceux qui ont un `server`) : un NAS par
  serveur, relié à chaque hôte qui le monte.
- **Un disque, un pourcentage** — Fait (janv. 2027) : Proxmox calcule pris / total, réserve de Linux libre ; Glances la
  compte prise (89 % contre 94 %). `volumesOf` (`index.server.js`) donne aux volumes du graphe et du Plan 2D le chiffre de
  Glances, celui de l'alerte. `glancesFill` (`glances.js`) exige la même machine, la même taille à 1 Mio près (NFS arrondit)
  et le point de montage du volume, ou celui qui contient son dossier (`local` est dans `/`) avec les mêmes octets pris à
  1 % près : sans cela, un disque de même taille que Glances ne montre pas prendrait le chiffre de `/`. Un NFS se lit aussi
  chez son serveur, par son export. `proxmox.mounts` tire les chemins de `/storage`, gardé 5 min et partagé avec la
  détection, et ne croit l'adresse de la source que si son nœud est celui qui répond (`/cluster/status`). Restent au calcul
  de Proxmox : SMB (un nom de partage, pas un chemin), LVM et ZFS (sans dossier), un Glances en conteneur qui ne voit pas
  les montages de l'hôte ou joint par un nom de domaine. Les cartes Stockage et Hyperviseur montrent chacune leur source.
- **Cluster Proxmox déclaré par plusieurs nœuds** — Fait : les Proxmox d'un même cluster se reconnaissent à
  `/cluster/status` : même nom et un nœud commun, adresse comprise (`findCluster`, `cluster.js`, la seule règle pour
  toutes les cartes et l'assistant). Un invité garde l'identité de la première source déclarée, même en panne : la
  dernière identité lue de chaque source vit dans `history/clusters.json` (`cluster.server.js`) et ne part jamais au
  navigateur. Tant qu'une source jamais lue pourrait être la première, Disponibilité ne relève rien pour ce cluster. Un
  jeton sans `Sys.Audit` (403) laisse sa source séparée. `joinGuests` pose chaque invité sur le nœud qui le porte (`on`)
  et `renameTwins` ramène à son numéro une topologie écrite avec les deux.
  - `guestsByHost` range les invités de `clusterGuests` sous la source de leur nœud, ou sous celle qui les rend s'il ne
    répond pas (Ressources, assistant).
  - Un nœud ne connaît que ses propres tâches vzdump : `proxmoxBackups` lit aussi les autres nœuds déclarés du cluster et
    `joinBackups` garde la plus récente ; la place et la dernière tâche restent celles de la source lue. Une ligne de
    Sauvegardes se distingue par sa source, son type et son numéro.
  - Dans Ressources, un invité porte l'identifiant de la première source et `twins` ses autres identifiants, qu'une carte
    a pu écrire (`offeredMachines`) ; si sa source tombe, un autre nœud le lit. Les invités d'un nœud qui ne répond pas
    ne s'y proposent pas : aucun autre nœud ne lit leurs courbes.
- **Box dans le flux** — Fait : la détection place la box entre Internet et la maison, à son nom, avec sa ligne mesurée
  (`wan`, `router.down` et `router.up`). Freebox (`createFreebox`), OPNsense, UniFi, OpenWrt, pfSense et MikroTik
  (`createRouter`, `routers.js`) y arrivent dans la même forme.
- **Appareils du réseau local** — Fait (déc. 2026), premier pas vers la scène du réseau : la Freebox
  (`/lan/browser/pub/`), OpenWrt (baux DHCP) et OPNsense (table ARP) rendent leurs appareils dans une même forme
  (`src/lib/providers/devices.js` : MAC, nom, IP, classe parmi `DEVICE_KINDS`, lien, borne, signal, en ligne). Chaque
  relevé de routeur porte sa liste (`devicesOf`) ; `routerCard` y applique les noms de `devices:` (par MAC) et n'en
  laisse à la carte BOX que le résumé. La liste, avec MAC et IP, ne part donc ni au navigateur ni à l'assistant, qui
  lit la carte BOX. La classe vient du `host_type` de Freebox OS, qui range par défaut beaucoup d'appareils en
  `workstation` : `devices:` corrige la classe. `access_point` manque à la documentation publique, restée à l'API 4,
  mais une Delta (déc. 2026) le donne pour chaque appareil en ligne : `connectivity_type` (wifi, ethernet), `type`
  (gateway, repeater) et `uid` (en texte, le même pour tous les appareils d'une borne ; `bssid` change avec la bande),
  `wifi_information.signal` en dBm, et les débits `rx_rate` / `tx_rate`. Le répéteur figure lui-même parmi les appareils
  (`freebox_wifi`). UniFi ne donne que des comptes (`stat/health`).
- **Scène du réseau local** — Fait (déc. 2026) : la carte `lan` (RÉSEAU LOCAL), maquette C « circuit et ondes ».
  Le serveur croise par MAC (`lanScene`, `src/lib/providers/lan.js`, fonctions pures) les appareils du routeur, les
  ports de la box et la table d'adresses de chaque switch SNMP. Ports de la Freebox : `/switch/status/` (lien, vitesse,
  `mac_list` par port, parfois `{}` pour une liste vide ; l'id 9999 est la cage SFP+) et `/switch/port/{id}/stats/`
  (`rx_bytes_rate` / `tx_bytes_rate`), lus seulement pour cette carte (`createFreeboxPorts`, client partagé avec la
  carte BOX). Table des switchs : Q-BRIDGE-MIB `dot1qTpFdbTable` d'abord, sinon BRIDGE-MIB `dot1dTpFdbTable`, port de
  pont traduit en `ifIndex` par `dot1dBasePortIfIndex`, adresses apprises (3) ou autres (1) seulement (`fdbPorts`) ;
  `net-snmp` `tableColumns` veut l'OID de la table, pas celui de l'entrée. La carte SWITCH ne reçoit pas cette table
  (`switchCard`). Place d'un appareil, dans l'ordre : seul sur un port de switch, avec d'autres sur un port de switch,
  seul sur un port de la box, avec d'autres (un switch non géré), câblé sans port vu (« port inconnu »), Wi-Fi sur
  l'étoile de sa borne, débranché. Le port d'un switch qui remonte vers la box est celui qui voit des adresses d'ailleurs
  (Wi-Fi, inconnues) ; le port de la box qui porte un switch, celui dont la liste recouvre le plus ce que le switch voit.
  Le switch lui-même, retrouvé à l'IP de sa source, n'est pas un appareil à placer. Débits : le Wi-Fi a les siens
  (Freebox `rx_rate` / `tx_rate`, vus de la borne : `tx` est la réception de l'appareil) ; un appareil seul sur son
  port prend le débit du port ; derrière un port partagé, le débit reste au port. Un répéteur seul de son genre (classe réseau, en Wi-Fi sur
  la box, ou câblé sans port vu : son câble passe ailleurs) devient la liaison entre deux étoiles, pas un point. Ce qui part au navigateur n'a ni MAC ni IP : chaque appareil
  porte un identifiant opaque (HMAC-SHA256 de sa MAC, clé tirée au démarrage) ; de l'extérieur, `screenWidget` retire
  aussi les noms (`anonymousScene`). Le dessin (`src/lib/widgets/lan/layout.js`) se calcule dans un repère fixe que la
  carte met à l'échelle (jusqu'à ×2) : les ports de la box en rangée sous elle et à sa gauche (`BOX_STEP`), les
  appareils dépliés pendant sous leur plot ; la box (`routerAt`, dessinée dans son repère à `ROUTER_S`) se pose au
  bout de la rangée. Le port le plus haut sur sa face tourne le plus loin d'elle, descend le moins bas et va au plot le
  plus à gauche : aucun fil n'en croise un autre. Les appareils sans port vu se rangent en colonnes (`LOOSE_W`) sous le
  dernier niveau de ces fils, pas plus hautes que la plus longue liste dépliée ; un nom passe à la ligne à la largeur de
  son plot (`wrap`, l'écart avec le voisin), et le fil d'un switch qui n'est pas le premier file par un couloir à
  droite des switchs au-dessus plutôt qu'à travers leurs appareils. Un test pose un réseau câblé chargé et vérifie
  qu'aucun nom n'en touche un autre ni un fil. Le SVG n'a pas de viewBox, et la scène fait glisser sa taille et son
  échelle : un dépliage ou une borne choisie recentre et zoome en douceur ; les étoiles s'empilent en colonne à droite, à la plus
  grande échelle (×0,7 à ×1,6) qui ne rend la scène ni plus haute que le câble, ni plus large que ne le permet la carte
  (`aspect`) ; l'étoile choisie (ou celle de l'appareil, du groupe choisi) prend toute l'échelle, les autres 0,55, et
  replient leurs classes plus tôt ; elle déplie les plots partagés sauf si cela rapetisse la scène de plus de 15 % sous ×0,8.
  Chaque fil a un nom stable (`id`) : son tracé glisse (`d` en CSS) quand la scène bouge, comme les plots (`left`,
  `top`) ; chaque étoile se pose au plus près du câble sans couvrir ce qu'il occupe, et une classe se
  replie en un point au-delà de 3, 5 ou 8 appareils selon l'échelle. La fiche (et la légende « ? ») se superpose à
  droite de la scène, qui garde toute la largeur au repos ; ouverte, `frameScene` fait glisser la scène à gauche dans la
  place restante et ne la rapetisse que si elle n'y tient pas. Plots dépliés, repliages et noms se décident sur la scène au
  repos (`rest`, sans rien de choisi) : ouvrir une fiche ne change que la position et l'échelle, sauf la taille des étoiles
  quand il y a plusieurs bornes. À plat (carte étroite), la fiche ne décale rien. Chaque arc de classe Wi-Fi reçoit son
  étiquette (`arcLabels` calculée dans `layout.js`, `KIND_NAMES` / `KIND_SHORT`, `pointer-events: none`, présente dans
  l'export anonyme compris) : placée hors du disque de l'étoile en évitant points, liens, fils, repères dBm, répéteurs,
  autres étoiles et bords de scène, à taille ajustée selon `viewScale` pour rester ≥ 11 px à l'écran, raccourcie puis
  omise plutôt que de chevaucher ; `KIND_COLORS` (`tv` en `#3d7eff`, `home` en `#809126`) garde un écart CIEDE2000 ≥ 19
  en vision normale et un contraste ≥ 4,5:1 sur le fond sombre. Les filtres Connexion (Câble, Wi-Fi) et Types
  d'appareils vivent dans le menu du bouton FILTRES (popover `cw-menu` posé par `placeMenu`, à gauche de HORS LIGNE),
  stockés sous `preemdesk.lan.filters` côté navigateur et ignorés en mode kiosque, où le bouton est retiré. Le compte des
  masqués (`countHiddenLanDevices`, `src/lib/widgets/lan/filters.js`) s'écrit dans le bouton, dont un libellé invisible
  au plus grand compte possible (`.lan-room`) réserve la largeur : rien ne bouge quand il apparaît. Sous 310 px de carte,
  EXPORT se réduit à son icône pour que la barre tienne sur une ligne. La roue (`CardGear`, à droite d'EXPORT) ne garde
  que le rythme et l'assistant ; sans rien à montrer, `CardGear` ne s'affiche pas.
  Restent : corriger la classe d'un appareil depuis
  la fiche (`devices:` par MAC, le serveur gardant la table identifiant → MAC), Omada et UniFi `stat/sta`.
- **Titre des cartes** — `data-card-title` sur la page, le reste en CSS dans `Panel.svelte`. La carte déborde de `--over`
  (.35rem) sur la gouttière, en haut et en bas, et rend ce débord en marge intérieure : le titre et l'heure sortent du trait
  sans être coupés par `overflow: hidden`, et le contenu garde sa place au pixel près. Le trait s'ouvre par un masque,
  aux largeurs mesurées du titre et de l'heure. Un titre plus long que la carte (`too-long`) reste dedans. L'heure du
  relevé, pas son âge : un âge redessinerait chaque carte chaque seconde.
- **Flux, sens des liens** — Deux points laissés en l'état (nov. 2026). Le stockage : un montage ou un partage non
  mesuré porte une particule neutre dans le sens déclaré (de Plex vers Unraid), alors qu'il lit autant qu'il écrit ;
  à reprendre avec la mesure de NFS par Node Exporter (`--collector.mountstats`), qui donnera l'aller et le retour,
  comme Caddy. La vue Sortant : les flux distants d'un lecteur (`plex.wan`) n'apparaissent que dans Accès ; un second
  lien `machine → internet` les y montrerait, à condition que le sens des paquets d'un lecteur suive l'orientation du
  lien et que Tout ne compte pas deux fois les mêmes octets.

## Caméras et processus

- **un "TOP"** pour voir les processus d'un hyperviseur/lxc/vm : fait pour toute machine Glances (TOP ▸ sur sa carte
  Hyperviseur). Restent les invités Proxmox, qui n'exposent pas leurs processus : un Glances dans l'invité.
- **Journaux en direct par conteneur** — Fait : bouton `LOGS` sur chaque ligne de la carte Conteneurs (`ContainerLogs.svelte`),
  masqué en démo et hors LAN (`screenWidget` pose `logs: false`). Lit `GET /api/containers/<source>/<name>/logs` (fermé
  hors LAN dans `CLOSED_OUTSIDE`, exige une session admin — `401` déverrouillable en place comme la boîte noire —,
  `Cache-Control: no-store`). Côté serveur, `containerLogs()` résout l'instance Docker ou Portainer par `sourcesFor([source])`
  sans jamais exposer d'identifiant ni d'environnement, met en cache `tty` (5 min, borné), masque les secrets via
  `maskSecrets()` avant de tronquer à 2 000 caractères et réutilise `createContainerReader.logs()`. Relevé incrémental
  toutes les 2 s tant que la fenêtre est ouverte, visible et non en pause, dédoublonné sur la frontière de seconde par
  `appendLiveLines()` (filtre, choix 100–1 000 lignes, pause/reprise, suivi auto, vider, copier).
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

## Navigateur intégré, accueil et kiosque

- **Navigateur intégré** — Réglage « Ouvrir les services dans la page » (`frameLinks`, actif par défaut au premier démarrage) : les liens de service s'ouvrent dans une
  fenêtre multi-onglets en iframe posée sous l'en-tête (`ServiceFrame`, jusqu'à 6 onglets simultanés, barre d'onglets biseautés, champ d'adresse, réduction animée vers un dock persistant en bas à droite, fermeture CRT-off) ; un nouvel onglet reste possible par son bouton, Ctrl ou le clic du milieu. Un navigateur
  ne signale pas une iframe refusée : `canFrame` écarte le http sous https, `frame: false` exclut un service, et le serveur vérifie le certificat de
  chaque service (`frame.server.js` : une poignée de main TLS par heure, avec les autorités de Node et `NODE_EXTRA_CA_CERTS`) :
  un certificat refusé (auto-signé, expiré, mauvais nom ; une source `insecure: true` d'emblée) envoie le service dans un
  onglet, car dans la page il lui ferait perdre son cadenas ; injoignable depuis le serveur, il reste dans la page. Le reste se règle dans
  le reverse proxy (`X-Frame-Options`, `frame-ancestors`). Connexions et cookies : seulement sur le même domaine, en https.
- **Mode kiosque** — Fait : `?kiosk=1`, et par l'adresse de chaque écran `rotate=` (desks qui tournent), `shift=1`
  (décalage contre le marquage d'un OLED), `sleep=23-7` (veille au noir), `src/lib/kiosk.js` ; les cartes y perdent
  leurs commandes (`.cw-card-action`, ↗).
- **Mode Panel LCD / Mini-écrans** — Fait : section `panels:` dans `preemdesk.yaml` (`src/lib/panels.js`), afficheur
  plein écran `/panel/<id>` (`LcdPanel.svelte`, polling `/api/widgets/<key>`, hot-reload `/api/version`) et Studio
  visuel `/panels` (accessible depuis le panneau d'apparence via `PANELS LCD →`) avec aperçu live à l'échelle exacte
  et édition directe des formats, pages, instruments, spans et styles visuels (`POST /api/config`, champ `panels`).
  Chaque tuile réutilise `cw-panel`, `cw-tag` (`TAG//SOURCE` sans espace), barres crantées ou néon (`gaugeStyle` par
  panel ou par tuile) et les vrais rendus Preemdesk (CPU `bars`/`ring`/`beat`/`scope`/`ridges`, RAM
  `bars`/`ring`/`level`/`matrix`, anneaux pour `ups`/`storage`/`network`/`services`, switch condensé) avec
  redimensionnement fluide `@container` (`cqw`/`cqh`), flèches tactiles `‹` / `›` (utilisables même en rotation auto),
  anti-marquage (`shift`) et bascule alerte critique plein écran (`alertFullscreen`).
- **Page d'accueil du navigateur** — Faits : carte LIENS, météo, recherche web dans le champ de l'en-tête
  (`webSearch`, « ?mots » pour forcer), application installable (manifeste et icônes dans `static/`). Salutation au chargement, à la place du titre (`greeting`, `greetingName`), faite ;
  sa taille se mesure dans la case du titre à toutes les largeurs (`--fit`, `Header.svelte`). `deskRoom` est la place
  laissée aux desks par les autres blocs : au-delà, ils passent à la ligne.

## Terminal

- **P4 (fait)** — Vrai terminal (fait : xterm.js ; un pseudo-terminal côté serveur, `@homebridge/node-pty-prebuilt-multiarch`,
  livré compilé pour Alpine, ARM et Windows ; WebSocket, par `server.js` autour d'adapter-node, SvelteKit n'en servant pas).
  La carte TERMINAL reste le journal qui défile, LOCKED : UNLOCK ouvre le mode admin (voir Authentification ; sans mot de
  passe, en lecture seule ou de l'extérieur, LOCKED dit pourquoi il ne s'ouvre pas) et la carte devient SHELL//PREEMDESK, pour ce navigateur seul, refermé par LOCK,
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
- **Flux du journal** — Fait : `/api/stream` s'ouvre tant qu'une carte Terminal en direct est là (`terminalLive`,
  `+page.svelte`), pas au montage de la page : un seul à la fois, inchangé par un relevé, fermé quand la carte part.
- **Terminal facultatif** — Fait : `PREEMDESK_TERMINAL=off` le retire (ni LOCKED, ni WebSocket). Une image sans
  pseudo-terminal doublerait la CI : pas la peine.

## Fonds, logos et téléphone

- **P4** — Fond rétro refait façon wallpaper synthwave (fait). Wallpaper PREEMDESK (fond « logo », fait, puis retiré avec les horizons ville et baie). Cinq fonds livrés en image (fait).
  Version mobile alignée (fait : en-tête, cibles tactiles, vues dans l'étiquette, voir `docs/design-system.md`). Passe téléphone (nov. 2026, vue par adb sur un vrai
  téléphone) : en-tête sur deux lignes (logo et boutons, puis les desks, qui passent à la ligne), cartes espacées ; ordre
  des cartes par desk (`mobile:` du desk, `MobileOrder.svelte`, sinon l'ordre commun `layouts.mobile`), réglé par le
  bouton d'édition du téléphone ou depuis le menu des desks du desktop. Panneau des réglages au téléphone : « API → » sur la ligne
  du titre, tout le panneau défile (AMBIANCE comprise), le titre et FERMER restent en haut. Au doigt, un
  premier tap active une carte : son contenu ne répond qu'ensuite, et ses textes trop longs défilent.
- **Finitions, quand le reste sera quasi terminé** — Designer de jolis boutons pour les fenêtres. Logos des services,
  refonte **Cyber Sharp** faite (16 déc. 2026, cartes Services, Flux, Topologie, Invités, Liens, et réglages) : 86 logos
  redessinés en deux tons du thème d'après `dashboard-icons` (aplat bicolore, courbes lissées et contreformes CW/CCW pour
  rester lisibles en monochrome `--logo`), traits arrondis dans `.cw-logo` (`src/routes/layout.css`), des tracés dans
  `src/lib/widgets/services/logos.js` (aucun fichier à servir), dessinés par `ServiceLogo.svelte` (dans Topologie, par
  `scene.js`, en hologramme au-dessus du seul bloc visé : couchés sur chaque cube, ils chargeaient la vue ; maquette :
  artifact « Logos sur la Topologie »), reconnus par `logoOf` au nom, sinon à l'hôte, un service avant un nom de chose
  (« NAS Synology »), `icon` les force, une puce ou le symbole de l'appelant sinon. Règle : une liste qui nomme des services,
  jamais un titre, une mesure ni une alerte.

## Authentification

- **Authentification générale** (faite) — Optionnelle : un mot de passe pour toute la page
  (`PREEMDESK_AUTH_PASSWORD_HASH` en empreinte `scrypt`, ou `PREEMDESK_AUTH_PASSWORD` en clair vérifié en défense en
  profondeur via `verifyPlain` / `scrypt` en mémoire, configurable dans `/settings` › Admin ou via `npm run hash-password` ;
  session de 30 jours prolongée à chaque visite, cookie `page` distinct de celui des réglages), l'en-tête d'un proxy
  d'authentification (`auth.header` : Cloudflare Access, Authelia, Authentik), cru seulement d'un proxy de
  `zones.proxies`, ou les deux ; `auth.zones` : l'extérieur seulement (défaut) ou tout le monde. Pas de comptes. Garde
  dans `hooks.server.js` (`pageAuth`, `src/lib/auth/page-auth.js`), écran `/login`, `/api/auth`. Le WebSocket du
  terminal ne passe pas par la garde : il exige le mode admin.
- **Impulsion ATX d'un PiKVM** (faite) — `triggerPikvmAtx` (`hardware.server.js`), `/api/hardware/atx` : mode admin et
  `PREEMDESK_ACTIONS=1`. Succès seulement sur un 2xx que le corps ne dément pas (`{ ok: false }`). Un refus du KVM sort en
  502 : un 401 voudrait dire « mode admin fermé ». Une impulsion ne se réessaie jamais. Dans la carte, le premier clic
  arme, avec l'ordre figé ; CONFIRMER prend la place du bouton cliqué et reste sourd 0,6 s (double-clic).
  Ensuite, `expectChange(type, ms)` force un vrai relevé à chaque lecture, au plus un par seconde ; la page relit à 2, 5,
  10, 20, 35 et 55 s. L'ordre n'est jamais renvoyé.
- **Réveil d'un appareil** (fait) — `src/lib/actions/wake.server.js`, `/api/actions/wake` : mode admin, réseau local, même
  origine et `PREEMDESK_ACTIONS=1`, vérifiés à chaque appel. La page désigne l'appareil par l'identifiant opaque de la
  scène (`lanId`) ; le serveur retrouve la MAC parmi `actions.wake.devices`. La liste s'écrit par cette API seule :
  `wakeDevices` n'est pas dans `EditsSchema`, donc `/api/config`, ouvert sans mot de passe, ne peut pas l'allonger. Les
  lignes `[admin]` du journal ne sortent pas du réseau local. Rien n'accuse réception d'un paquet magique : la page relit
  la liste toutes les 8 s, 4 min au plus, jusqu'au retour de l'appareil. Essais au labo (déc. 2026) depuis un conteneur :
  du réseau bridge, ni 255.255.255.255 ni l'adresse de diffusion ne sortent, et l'envoi ne rend aucune erreur ; passent
  le réseau `host`, un relais socat en réseau `host` joint à l'adresse de l'hôte, et une seconde patte macvlan. D'où `address`
  et `port`, qui couvrent les trois.
- **Mode admin** (fait) — Un seul déverrouillage pour toute l'interface
  (`src/lib/auth/admin-mode.server.js`, `/api/admin`) : un jeton en mémoire, pour ce navigateur, refermé après 15 min sans
  frappe dans le shell ni action, 8 h au plus, au redémarrage, sur un nouveau mot de passe ou `PREEMDESK_READONLY` ; réseau
  local seulement. L'ouvrir ouvre aussi la session des réglages (même mot de passe : l'assistant et les journaux suivent) ;
  LOCK ferme les deux et les shells. L'inverse est faux : se connecter aux réglages n'ouvre pas le mode admin, et quand
  il retombe de lui-même, la session des réglages garde ses 12 h. Lire l'état ne le prolonge pas : une page
  laissée ouverte se reverrouille. Côté page, un état partagé (`src/lib/ui/admin-mode.svelte.js`) et un formulaire
  (`AdminLogin.svelte`) pour les trois entrées : réglages, terminal, assistant. `PREEMDESK_TERMINAL=off` ne retire que le
  shell. `PREEMDESK_TERMINAL_PASSWORD` n'existe plus : posé, le démarrage le dit.

## Notifications sortantes

- **Notifications sortantes** (faites) — Une veille de fond (`src/lib/notify/notify.server.js`, lancée par `init`)
  relève `fetchWidget('alerts')` chaque minute, donc avec le cache et le filtre anti-clignotement de la carte, et envoie
  ce qui naît, s'aggrave ou se rétablit (`notifyChanges`) : Discord, Telegram, ntfy, Gotify, Pushover, webhook (`notifyRequest`,
  pur et testé). Données factices ou relevé tombé : rien ne part. Mémoire dans `notify-state.json`. `notify:` dans le
  YAML, `min` par destination ; essai depuis `/settings` (`/api/settings/notify`). Une alerte en sourdine se tait, même
  rétablie ; née pendant la sourdine, elle part si elle dure après (fait). Rappel (`remind`, en heures) et heures calmes
  (`quiet: 23-7`, seul le critique passe, le reste part à leur fin) par destination, faits (`planDestination`, mémoire
  par destination dans `notify-state.json`, l'adresse en empreinte). Destinations ajoutées, modifiées et retirées depuis les réglages, faites (`NotifyForm`, champs dans
  `src/lib/notify/fields.js`, écriture par `notify-file.js` avec les gardes des sources : secret dans `.env` sous
  `NOTIFY_<SERVICE>_<CHAMP>`, pas de `${…}` tapé, jeton à retaper si l'adresse change).

## Confort : import, sauvegardes, historique, thème

- **Confort** — Import depuis Homepage (fait : Réglages › Services, `services.yaml` et `bookmarks.yaml` collés ou chargés,
  plan montré avant d'écrire, clés dans `.env`, `src/lib/config/homepage.js` ; `widgets.yaml` n'a rien d'utile ici) ; schéma JSON du YAML tiré du schéma valibot,
  pour VS Code (fait : `/preemdesk.schema.json`, descriptions de key-docs) ; sauvegarde et restauration de la config (fait : `config/backups/`, 20 dernières et une par jour sur 14 jours, versions
  nommées, RESTAURER dans l'éditeur, TÉLÉCHARGER ; `backups.js`) ; historique des alertes et de
  la disponibilité, périodes de maintenance planifiées (faits : une veille toutes les 30 s, `uptime.server.js`, relève
  chaque tuile et invité Proxmox dans son historique, 3 mesures à 0 ou 1, en panne, dégradé, maintenance, sur un an ;
  `archive.js` conserve les fractions de temps de ces trois mesures sans arrondi, y compris pour la tranche en
  cours. Les autres courbes gardent l'arrondi au dixième. Pour les tuiles de Services, `uptimeItems` relève
  uniquement les états `up`, `warn` et `off`. Une panne se confirme dans la sonde elle-même (`http-ping.js`,
  `CONFIRM_MS`, 20 s sans réponse depuis le premier raté), pour que tuile, barre et alerte aient le même verdict : d'ici
  là, la tuile garde son état, marquée `doubt`, et la dispo ne note rien. Le second essai attend 8 s au lieu de 3 : lent
  n'est pas mort. Les ratés se retiennent par adresse, hors de `createPing`, pour survivre à un changement de config.
  Au démarrage, un service muet est `unknown` avant d'être `off`. Un invité Proxmox surveillé à l'arrêt compte toujours comme une panne.
  Les disques suivent la même idée : pour les alertes seules, une source de stockage muette garde sa dernière lecture
  (`lastStorage`, `index.server.js`), sauf retirée de la config ou éteinte exprès ; en mémoire, donc un redémarrage en
  pleine panne note l'alerte rétablie, puis née au retour. Glances répond 400 pour un module absent (aucun disque) et 404
  pour une lecture ratée (`storage()` échoue).
  Une tranche sans relevé reste grise. Le taux compte le temps hors panne sur le temps
  surveillé, maintenance à part ; journal des alertes dans `history/alerts.json`, un an, 5 000 au plus ;
  `maintenance:` plage ou créneau, alertes en sourdine marquées de son nom) ; `/api/health` et `/metrics` Prometheus (faits) ; thème
  personnalisé (fait : `theme: perso`, `accent`, `second`, refusé sous 4,5:1 ; `config/custom.css` ; reste : fort contraste).
- **Pages restées ouvertes après une mise à jour.** SvelteKit ne recharge pas le code du navigateur quand le serveur
  change, et Preemdesk ne navigue presque jamais (`invalidateAll`) : un onglet gardait l'ancien code et ses écritures
  (le bouton TAILLE d'avant la 0.11.0 écrivait encore `appearance.serviceSize` pour toutes les cartes). `/api/version`
  rend aussi `version` (`$app/env`, une par build) ; le relevé qui existait déjà pour la révision la compare à la
  sienne et fait `location.reload()`. Cette adresse est ouverte sans connexion : comme `/api/health`, elle ne donne
  la version qu'au réseau local et à une visite identifiée (`locals.auth.via`, session ou proxy d'authentification) ;
  un affichage extérieur anonyme ne se recharge pas seul, et il n'écrit rien. La page principale attend la fin du mode édition, du rangement des services, de
  la disposition rapide, d'un aperçu de réglage (`preview.values`) ou d'une saisie (`busyHere`) ; `/panel/<id>`
  recharge aussitôt. Plutôt que `version.pollInterval` de SvelteKit : un second relevé, et un rechargement seulement à
  la navigation suivante.

## Assistant IA et boîte noire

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
  - Fenêtre : sans courbes, elle prend la hauteur de son contenu (`.short`) ; avec, elle reste étirée.
  - Une capture par alerte et par 6 h, cinq au plus par relevé (les critiques d'abord), le reste en compteur ; panne qui revient : la première et les cinq dernières.
  - Place : 4 Ko par capture (journaux médians 1,5 Ko en gzip, 2,6 au plus, faits 2,3), 4 à 8 sur le disque ; le journal de
    dev, bavard, en donnerait ~1 850 par an, soit 7 à 15 Mo. Un an, 20 Mo au plus : les plus vieux détails partent d'abord,
    leur ligne reste.
  - Accès : BOÎTE NOIRE sur une alerte en cours (carte Alertes, onglet ALERTES de POULS), sur chaque ligne de HISTORIQUE qui a sa capture, et dans le
    tiroir d'incident. Fenêtre : chaîne, courbes avant la chute, journaux, changements, signature reconnue, retours de la
    même panne, COPIER LE DIAGNOSTIC. Faits visibles du réseau local, journaux derrière le mot de passe admin ;
    tout fermé de l'extérieur.
  - Fait aussi : 26 signatures (état du conteneur ou ligne du journal, la racine d'abord ; codes d'erreur
    bornés, « FileNotFoundError » n'est pas `ENOTFOUND`), « figé » pour un conteneur en marche juste derrière une
    tuile qui ne répond plus (la capture lui pose `answers: false`, en dernier recours), conseil d'habitude (5 retours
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
  serveur seul ; un IDENTIFY par connexion, espacées, 1 000 par jour au plus). Pour les deux, `sendParts` envoie par
  morceaux, attend une fois un 429 (60 s au plus) et s'arrête au premier refus, noté sans jeton ni contenu. Décidé avec l'utilisateur : ces ponts sortent du principe « réseau local et mot de passe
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

## Consommation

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

## Audit du 15 nov. 2026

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
  7. **i18n en amont.** Le serveur envoie des données brutes (nombres, codes d'état, horodatages), le navigateur les met en
     forme : textes et pluriels faits côté serveur (`alerts.js`), `'fr-FR'` en dur, heure du journal. Lot A fait : le journal
     et la dernière détection des caméras envoient l'heure en millisecondes (`at`, `seen`), le navigateur l'écrit dans
     son fuseau (le conteneur tourne en UTC : le journal retardait d'une heure). Lot B fait : gravités `critical | warning | info`
     dans le YAML et le code, `critique` et `alerte` acceptés et convertis (`SeverityWord`). Le POULS, les cartes, les
     panneaux LCD (`LcdPanel`) et le tiroir d'incidents suivent tous cette même source de vérité (`alerts.js` /
     `severityOf` / `impactChain`) : `critical` en rouge (`DÉGRADÉ`, défaut de `plex`, `jellyfin`, `emby`, `silo`,
     `caddy`, `traefik`, `npm`, `homeassistant`, `adguard`, `pihole`, `technitium` en plus des hôtes ; les alertes secondaires
     comme le filtrage DNS en pause, un certificat bientôt expiré ou une entité Home Assistant gardent leur gravité),
     `warning` en orange (`FONCTIONNEL`, tiroir orange, tracé irrégulier — y compris un échec `main` Git dans le
     POULS), `info` silencieux en gris (`gallery`, `facts`, `weather` par défaut) ; critiques par nature (quorum, disque,
     batterie) toujours rouges, et chaque incident prend la pire gravité de ce qu'il entraîne. Lot C fait : alertes,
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
     anglais (`critical | warning | info`), les mots français toujours acceptés.
     Messages du serveur (déc. 2026) : ils passent aussi par `t()`, au moment où ils se forment. Un module se charge avant
     `setLocale` : dans `schema.js` et les fiches de sources, le message de valibot est une fonction (`() => t('…')`) ;
     une table de textes en tête de module garde le français et se traduit à la lecture (`t(TABLE[clé])`). Le code ne compare
     pas un message à un texte français, mais à `t('…')`. `read` (`load.server.js`) prend la `locale` du fichier avant de le
     valider, pour que ses erreurs la suivent. Un test lit l'arbre syntaxique de `src/` et refuse un texte accentué hors de
     `t()` ; il ne voit pas un texte français sans accent. Restent en français, exprès : les consignes au modèle et les
     descriptions des outils MCP. `TZ` dans le `docker-compose.yml` fourni.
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
      chaque clé inchangée (`sources: [gitea]` ne devient plus `[ gitea ]`, `mergeSeq`). Le commentaire d'une valeur
      compte dans la comparaison : déplacé, il s'écrit. Une disposition ne garde que `columns` ou `plateau`, à la place de
      l'ancienne clé ; un fichier qui a les deux n'en garde qu'une, avec les commentaires des deux (`writeFormat`).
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

## Phases et publication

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
- **P5 — Publication (en ligne ; checklist restante pour v1.0.0)** :
  - **Fait** : dépôt GitHub public (`Carkhass/PREEMDESK`), licence AGPL-3.0-or-later, image Docker publique multi-arch
    `ghcr.io/carkhass/preemdesk:latest`, i18n FR/EN complet (interface, unités, `choom` bilingue, `docs/guide.en.md`,
    `docs/probes.en.md`, `docs/sources.en.md`), `README.md` (EN) + `README.fr.md` avec captures, trailers YouTube EN/FR,
    `docker run` 1 ligne, exemple Compose avec volume nommé `preemdesk_data` et liste bêta-test.
    Le `docker-compose.yml` du dépôt monte `./data` dans `/data` par défaut (`PREEMDESK_DATA` pour changer de dossier).
    Git et Docker ignorent ce dossier à la racine du dépôt pour garder les données locales hors des commits et du
    contexte de construction.
    Premier démarrage propre (`OnboardingScreen` calme en anglais/jaune/`city-bokeh`/holo 95 %, `STARTER_CONFIG` vierge sans
    `PARTLY MOCK`, `PULSE` sur `SERVICES` par défaut, guide 4 étapes `OnboardingCoach`, cookie de session aligné sur le
    protocole réel du navigateur en LAN HTTP).
