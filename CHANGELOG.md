# Journal des changements

Les versions suivent [SemVer](https://semver.org/lang/fr/) : avant 1.0, une version mineure peut changer le YAML,
toujours relu sans perte (l'ancien format se convertit au premier enregistrement).

## Non publié

- **OPNsense enrichi (VPN et services système).** La source `opnsense` lit désormais les tunnels VPN actifs/coupés
  (**WireGuard**, **OpenVPN** et **IPsec**) ainsi que l'état des services système (`/api/core/service/search`), en
  lecture seule. La carte **BOX** affiche deux nouvelles lignes interactives (compteurs + menu détaillé au clic,
  masquables dans la roue crantée via `vpn` et `services`), les panels LCD en montrent un résumé sur les tuiles hautes,
  et le champ optionnel `watch` permet de lever une alerte si un service ou tunnel critique s'arrête sans faux positif
  sur les roadwarriors ou services optionnels. Nouvelles mesures de tuile Services : `opnsense.vpn`, `opnsense.services`.

- **Source Zabbix (problèmes en cours).** Interrogation en lecture seule de l'API JSON-RPC (`api_jsonrpc.php` :
  `problem.get` + résolution des noms d'hôtes via `trigger.get`), compatible Zabbix 6.4/7.x (`Authorization: Bearer`)
  et Zabbix 5.4/6.0 LTS (repli automatique `auth`). Seuil de gravité configurable (`minSeverity`, 0 à 5, défaut
  Avertissement), option `ignoreAck`, multi-instances (`kind: zabbix`), liens directs vers `tr_events.php`, remontée
  dans la carte **Alertes**, le biomoniteur, les notifications et les panels LCD, logo Cyber Sharp et mesure de tuile
  Services `zabbix.problems`.

- **Mode Panel LCD / Mini-écrans et Studio dédié (`/panels`, `/panel/<id>`).** Affichage taillé pour les écrans de
  rack et minilabs (2U 7.84" `1280×400`, barre 8.8" `1920×480`, 5"/7" `800×480` / `1024×600`, carré 4" `480×480`,
  portrait `400×1280`, ou dimensions libres), au design natif Preemdesk (`cw-panel` à angles coupés, étiquettes
  `cw-tag` `TAG//SOURCE` sans espace, barres **crantées ou néon** par panel ou par tuile) avec mise à l'échelle fluide
  par `@container` (`cqw`/`cqh`) pour une lisibilité à distance sans espace vide. Personnalisation visuelle par tuile
  comme sur les cartes du tableau : Hyperviseur (CPU en barres, anneau, battement ECG, oscilloscope ou crêtes ; RAM en
  barres, anneau, niveau ou matrice 128 cases, empilés ou côte à côte), Onduleur / Stockage / ICE//DNS / Services en
  mode **anneau**, et Switch en mode **condensé**. Choix entre page fixe ou multi-pages (rotation automatique,
  glissement tactile et boutons `‹` / `›` sur les bords), micro-en-tête 32 px optionnelle, anti-marquage (`shift`),
  bascule **alerte critique plein écran**, et studio visuel `/panels` (accessible depuis Réglages › `PANELS LCD →`)
  avec prévisualisation live à l'échelle exacte et réécriture directe de `panels:` dans `preemdesk.yaml`.

- **Source SNMP (lecture seule) et carte Switchs.** Interrogation SNMPv2c et SNMPv3 en lecture seule (Cisco, switchs
  Omada, MikroTik et tout matériel `IF-MIB` / `ifXTable` 64 bits + PoE `POWER-ETHERNET-MIB` RFC 3621), avec communauté
  et clés v3 gardées dans `.env`. Nouvelle carte **Switch** (`switch`) avec façade RJ45/SFP+ vectorielle, proportions
  bornées quel que soit le nombre de ports (8 à 48+), alertes sur les seuls ports surveillés tombés (`watch`, cochables
  directement depuis la roue crantée de la carte) et sur les erreurs actives, fiche de détail au clic, budget PoE et
  mode **Condensée** activable à n'importe quelle taille dans la roue crantée (`options.compact`). Mesures de tuile
  Services : `snmp.up`, `snmp.rate`, `snmp.poe`.

- **Docker Compose.** Git et Docker ignorent désormais `./data`, le dossier de données par défaut du
  `docker-compose.yml` du dépôt.

- **Chaîne d'impact et diagnostics enrichis.**
  - *Multi-parents* : un conteneur connaît désormais toutes ses dépendances (`network_mode`, tous ses `depends_on` et
    toutes les mentions non déclarées `mentionsOf`) au lieu de la seule première. Si la 2e dépendance tombe (ex. Redis
    derrière une app qui a aussi Postgres sain), la panne reste regroupée sous elle, et la Boîte noire suit le parent
    tombé (`lanesOf`).
  - *Montages partagés (NFS/SMB)* : quand au moins deux conteneurs partageant un même point de montage stockage
    (`/mnt/<partage>`, `/media/…`, `/srv/…`, `/nfs/…`, `/smb/…`, `/net/…` ou volume nommé) tombent en même temps sans
    parent conteneur déjà en panne, ils sont regroupés sous une seule racine `mount` (`partage commun`).
  - *Amonts de Caddy sans API d'admin* : option `caddyfile` sur la source `caddy` (fichier monté en `:ro`, relatif au
    dossier de config) ; `caddyRoutes()` lit les blocs de site, `@matcher host` + `handle` et `reverse_proxy` en ligne
    pour relier chaque tuile à son conteneur ou IP d'amont dans la chaîne d'impact.

- **Disponibilité.** Les pannes, dégradations et maintenances brèves restent visibles dans les nouvelles tranches
  de 30 min et de 6 h. L'arrondi au dixième pouvait les effacer de l'historique et des bilans. Les tuiles non
  surveillées ou éteintes exprès ne gonflent plus le taux de disponibilité.

- **Logs en direct par conteneur.** Chaque ligne de la carte Conteneurs dispose d'un bouton `LOGS` (réseau local
  uniquement, masqué en démo) ouvrant une fenêtre de journal rafraîchie toutes les 2 s, protégée par le mot de passe
  admin (déverrouillage en place) et avec masquage des secrets. Filtre, taille (100 à 1 000 lignes), pause/reprise,
  suivi automatique, vidage et copie inclus (`GET /api/containers/<source>/<name>/logs`).
- **Réglages de cartes indépendants par desk (y compris PULSE).** Modifier une carte depuis une vue en étiquettes
  (`PULSE`) crée désormais une copie propre à cette vue (en reprenant ses options et son rythme) sans modifier le desk
  d'origine (`labelCard.from`). Les options d'affichage de la carte **Services** (taille `S`/`M`/`L`, groupement par
  gestionnaire, conteneurs compacts, ordre) s'enregistrent par carte (`cardServices`, avec repli sur `appearance.*`
  pour les configurations existantes), et la bibliothèque n'affiche plus `posée : PULSE` pour les vues en étiquettes.
- **Documentation (FR et EN).** Ajout dans `docs/guide.md` et `docs/guide.en.md` des sections expliquant comment monter
  un coffre Obsidian dans le conteneur (`notes.dir`) et la règle de placement des cartes (source unique vs multi-sources).

- **Filtres de la carte Services.** Les groupes personnalisés ont désormais leur bouton, y compris les groupes
  importés de Homepage ou définis par les étiquettes Docker. Si le groupe sélectionné disparaît, la carte revient
  à TOUS.

## 0.10.3 — 18 décembre 2026

- **Sécurité — frein de connexion et cookie terminal** (merci à `angusmaul`, GHSA-6rv8-9h68-xfxc) : sans
  `zones.proxies` déclaré, `X-Forwarded-For` n'est plus cru pour les adresses privées lors du comptage des
  essais de mot de passe (empêche le contournement depuis le LAN tout en gardant un compteur par visiteur
  externe derrière un proxy non déclaré) ; ajout d'un plafond global par point d'entrée sur fenêtre glissante
  (20 échecs / min) ; `POST /api/terminal` réutilise désormais `isHttpsRequest()` pour le drapeau `Secure` du
  cookie.
- **POULS : une seule place par incident.** Les alertes ne sont plus répétées entre le biomoniteur, son tiroir
  et le dock : tiroir ouvert, l'en-tête du biomoniteur évite de répéter les incidents déjà détaillés dessous,
  un conteneur sans sonde CPU n'ajoute plus de tracé plat redondant, et le dock ne garde que les incidents qui
  touchent une sonde (replié, un rappel compact suffit). Marquer la dernière alerte non vue replie le tiroir.
- **POULS : le dock des sondes se retire.** Dans la roue crantée de la vue (`AFFICHAGE › Dock des sondes`), la
  colonne de gauche peut être masquée (`labels.dock: false`) ; la scène prend toute la largeur. Les alertes
  restent dans le biomoniteur, son tiroir d'incident et l'onglet ALERTES.
- **POULS : menu d'options refondu.** La roue crantée reprend l'habillage du panneau de réglages (`.cw-settings`,
  interrupteurs carrés, sections `AFFICHAGE`, `SCÈNE`, `SONDES DU DOCK`, grilles segmentées `Onglets` / `Accueil`,
  sondes jumelles regroupées et bascule rapide *Alerte seule*), avec enregistrement immédiat dans le YAML.
- **POULS : basculer les options de vue ne recharge plus les services.** Les réglages `labels` (`dock`, `bio`,
  `hide`…) sont exclus de la clé de cache des sources : afficher ou masquer le dock devient instantané.
- **Carte Services : trois tailles de tuiles (S, M, L) et sa propre roue crantée.** Le bouton d'agrandissement
  cycle désormais entre `S` (registre 1 ligne, défaut), `M` (tuiles 2 rangées de hauteur fixe) et `L` (grille
  adaptative qui remplit la carte), avec titres et logos proportionnés (`appearance.serviceSize`, remplace
  `appearance.servicesXl`, toujours relu). Une roue crantée dédiée regroupe les options d'affichage de la carte.
- **Carte Services : groupement par gestionnaire et conteneurs compacts.** Le découpage en socles (Proxmox,
  Portainer, autres) est conservé dans toutes les tailles et devient désactivable (`appearance.serviceGroupBy`).
  Les conteneurs et invités sans lien (hors panne) restent dans leur socle et peuvent s'afficher en puces
  compactes (`appearance.serviceCompactPods`, actif par défaut) ou en lignes à la hauteur `S`.
- **Carte Services : matrice interactive, filtre rapide et moins de redites.** En vue POULS, la matrice garde
  une taille lisible et carrée (comme sur un desk) ; cliquer une case met en évidence son service dans la liste
  et lève les filtres si besoin. Un champ de filtre rapide est disponible dans l'en-tête, et en tri par alertes
  sans filtre, les anomalies déjà en tête de liste ne sont plus doublées dans un bloc séparé.
- **Pastilles d'état et matrice : formes distinctes et taille réglable (WCAG 1.4.1).** L'état ne repose plus
  uniquement sur la couleur : triangle et hachures pour `warn`, croix pour `off`/`down`, anneau creux pour
  `stopped`/`unknown`. La taille globale des diodes se règle dans les paramètres d'apparence (`appearance.dotSize`
  : `sm`, `md` par défaut, `lg`), et les cibles tactiles montent à 44 px sur écran tactile.

## 0.10.2 — 17 décembre 2026

- **86 logos de services refondus en style Cyber Sharp** : tracés redessinés en deux tons d'après `dashboard-icons` (courbes lissées, aplats francs, contreformes évidées lisibles même en monochrome `--logo`) et joints arrondis dans `.cw-logo`.
- **La bibliothèque dit quelles API alimentent chaque carte** (« alimentée par Proxmox · pve-garage »), et sa recherche
  les trouve : « proxmox » montre Hyperviseur, Invités, Stockage, Sauvegardes, Ressources. Une carte à source unique a
  une ligne par source, même avant d'être posée. Dans les réglages, VOIR SES CARTES ouvre le desk en édition, la
  bibliothèque filtrée sur cette API.
- **Un desk se construit d'après tes API.** Sur un desk vide, OU CONSTRUIS-LE D'APRÈS TES API pose les cartes de tes
  sources en un clic, toutes (TOUT) ou celles d'une rubrique (INFRA, RÉSEAU, MÉDIAS…) : la carte principale de chaque
  API d'abord, en colonnes qui remplissent l'écran, à ajuster puis ENREGISTRER (ANNULER le vide). Ce qui ne tient pas
  reste dans la bibliothèque.
- **Un desk créé depuis la vue en étiquettes prend la taille de l'écran** : il naissait avec une seule rangée, ou
  à la taille d'avant un redimensionnement.
- **Une carte hors ligne garde le nom de sa source** (« DISPONIBILITÉ//GATUS »), et son menu de source reste ouvert :
  deux cartes tombées côte à côte se distinguent, et l'une peut passer à une autre source.
- **Ressources : une machine éteinte se décoche.** Une machine cochée dont la source ne répond plus quittait la liste
  à cocher, et restait sur la carte ; elle y reste, « hors ligne ».
- **Hyperviseur : le remplissage de chaque disque.** Une case « disques » donne, pour chaque disque entier de l'hôte
  Proxmox, la part occupée (« nvme0n1 69 % ») : ce que portent ses partitions, LVM, ZFS ou stockage dossier. Un disque
  qu'on ne sait pas relier reste sans chiffre. La roue crantée la masque (remplissage des disques).
- **Crêtes : sans détail par cœur, la ligne du total s'appelle « cpu »**, plus « c0 », qui faisait croire à un seul
  cœur. Le détail par cœur vient de Node Exporter (`sensors`) ; l'API de Proxmox n'a que le total.
- **Éteint exprès, partout.** Une tuile déclarée éteinte passe en gris dans la carte Services, au lieu de rester rouge ;
  elle quitte À VOIR, le décompte des pannes et le biomoniteur. Elle se déclare éteinte (et se rallume) au survol, dans la
  grille comme dans À VOIR. Une tuile et une source à la même adresse s'éteignent ensemble, et un hôte Proxmox éteint
  emporte les tuiles de sa machine.
- **Biomoniteur : une machine lue par deux cartes ne fait plus qu'un tracé** (Proxmox et Glances du même hôte). Deux
  tracés du même nom empêchaient le biomoniteur de se déplier.
- **Chaîne d'impact : les dépendances cachées.** Un conteneur qui en appelle un autre par son nom, sans `depends_on`,
  passe sous lui quand les deux tombent : ses variables d'environnement ou son journal le nomment. Une panne, une alerte.
- **Une tuile derrière un reverse proxy dépend de ce qu'il sert.** Avec Traefik ou Nginx Proxy Manager en source, une
  tuile jointe par son nom d'hôte se range sous l'amont du proxy : son arrêt ne donne plus deux alertes.
- **Signature DNS sous Alpine et Go** : « Try again », « Name does not resolve » et « server misbehaving » sont reconnus.
- **Signature « erreur d'entrée-sortie »** (EIO) : un partage NFS dont le serveur ne répond plus, ou un disque qui lâche.
- **Signatures « fichier attendu introuvable » et « service figé ».** Un dataset ou un partage pas monté au
  démarrage (dossier vide) est reconnu ; un conteneur qui tourne derrière une tuile muette, sans un mot dans son
  journal, est dit figé (montage NFS « hard »). « FileNotFoundError » ne passe plus pour une panne DNS.

## 0.10.1 — 15 décembre 2026

- **DÉTECTER voit tous les Proxmox** : topologie et flux lisent chaque source Proxmox, plus seulement la première.
  Chaque hôte a son plateau dans la topologie, ses invités dessus ; ceux d'un second portent le nom de sa source
  (`pve-garage/205`), deux hôtes pouvant numéroter pareil. Les topologies déjà écrites ne changent pas.
- **Flux : plus d'ouverture automatique des machines.** Une machine (Docker, Frigate…) ne déploie ses services
  qu'au clic sur ▸ : chaque changement de vue s'affiche sans à-coup.
- **Flux : une colonne trop haute passe en quinconce.** Ses blocs se rangent sur deux rangs décalés quand la carte a
  la largeur, au lieu d'être coupés en haut et en bas ; les liens du second rang passent entre ceux du premier.
- **Flux, une vue TOUT lisible.** Des colonnes fixes et titrées : ORIGINES, RÉSEAU, ENTRÉE, MACHINES, STOCKAGE.
  Chaque hôte est un cadre qui contient ses invités, sans trait entre eux. Plusieurs liens d'une même source vers un
  cadre font un seul tronc « ×N », qui se ramifie à son entrée. Le DNS, la vidéo et les messages restent pâles
  jusqu'au survol d'un de leurs blocs. Internet n'apparaît plus en double : un trait qui y revient est retourné.
- **Topologie, deux plateaux** : les pistes d'un plateau ne passent plus devant les invités d'un autre, et tourner la
  scène à la souris ne sélectionne plus les noms des blocs.
- **Service hors ligne, un visage** : dans la carte Services, un visage aux yeux en croix, à franges rouge et cyan
  comme le logo, remplace « xP » ; noir dans la case rouge d'À VOIR, blanc devant le nom.
- **Certificat expiré : une alerte simple**, plus critique : l'accès en https gêne, mais rien ne casse ni ne se perd.
- **Compteurs à la forme de la carte** : sur le plateau, les cases se rangent en ligne, en colonne ou en grille,
  celle qui leur donne le plus de place, et leurs chiffres grandissent avec elles ; la dernière ligne s'étire au lieu
  de laisser un trou.

## 0.10.0 — 15 décembre 2026

- **Compteurs à la carte** : une roue crantée, dans le coin de la carte (elle n'a pas de titre), masque des cases
  (films, documents…) ou les détails sous les chiffres, pour cette carte seule (`options.hide`). Elle ne propose que
  les cases que la carte a.
- **Lecture, documents, fichiers, essayés en vrai** (Emby, Nextcloud, Paperless-ngx, Miniflux, FreshRSS, Navidrome,
  Audiobookshelf ; modèles Forgejo, Bazarr, Syncthing) : l'aide du modèle Syncthing dit ce qu'il mesure, ce qu'il reste
  à recevoir à la machine interrogée, et comment suivre un autre appareil (`?device=`).
- **Réseau et proxy, essayés en vrai** (Technitium, Nginx Proxy Manager, Traefik, CrowdSec, Headscale) :
  - Technitium : l'heure en cours compte, par les minutes de `LastHour` ; sa case horaire reste vide jusqu'à la fin
    de l'heure, et la carte Réseau restait à 0 tout au long de la première ;
  - Certificats : chaque colonne s'arrête à son texte le plus long ; à court de place, hôte et émetteur perdent leur
    vide avant de défiler.
- **Surveillance, essayée en vrai** (Uptime Kuma, Gatus, What's Up Docker, Cup, Beszel, Healthchecks) :
  - Beszel 0.21 et plus : le débit réseau revient dans la carte Hyperviseur (`bb`, en octets/s, à la place de `b`) ;
  - What's Up Docker 9 exige son compte administrateur : la fiche le dit, le champ reste facultatif pour les
    versions d'avant.
- **Étiquettes plus courtes, sans espaces** : MAJ (Mises à jour), SORTIES (À venir), VPN (Accès distant). En
  anglais : UPDATES, UPCOMING, VPN.
- **Carte MAJ** : les versions prennent toute leur largeur tant que les noms gardent dix caractères, au lieu de
  défiler à côté d'une colonne de noms à moitié vide.
- **Téléchargements, essayés en vrai** (Transmission, Deluge, SABnzbd, NZBGet) :
  - une carte qui nomme sa source la lit enfin. Avant, les cartes Téléchargements et Mises à jour lisaient toujours
    le premier client déclaré (qBittorrent d'abord, ou What's Up Docker), quelle que soit la source choisie ;
  - le bandeau et le journal nomment le vrai client (« transmission · 3 téléchargements · 1 en cours »), plus
    toujours qBittorrent ;
  - SABnzbd : sa catégorie par défaut, `*`, ne s'affiche plus comme une catégorie.
- **Colonnes de chiffres à la bonne largeur** : les polices étaient chargées par sous-ensemble, sans `unicode-range`,
  et l'unité `ch` ne valait que 0,5 em. Une durée de six caractères (« 12 min ») débordait et ouvrait une barre de
  défilement ; les colonnes de 13 cartes retrouvent la largeur prévue.
- **Image Docker : `latest` est désormais la dernière version publiée**, pour amd64 et arm64, et non plus le dernier push.
  La branche principale passe sur `edge` (amd64) : qui veut chaque changement aussitôt remplace `:latest` par `:edge`.
- **Jeton Proxmox expliqué** : le champ Jeton et le guide disent comment le composer (`ID du jeton=secret`, royaume
  `pve` ou `pam`), où donner le rôle PVEAuditor, et la case du certificat auto-signé.
- **Supprimer un desk en mode édition demande confirmation** : le ✕ devient « OUI ? », un second clic retire le desk.
- **Flux, zoom d'une machine** : un service posé sur la machine elle-même (Glances sur l'hôte Proxmox, Plex dans son
  LXC) n'est plus étiqueté « conteneur » mais « non mesuré ».
- **Une carte Invités pour plusieurs hyperviseurs** : le nom de la source, dans son titre, ouvre des cases à cocher.
  Chaque hyperviseur coché, deux Proxmox compris, rejoint la liste, ses invités sous son nom, après un trait ; un hyperviseur
  injoignable est marqué HORS LIGNE sans cacher les autres.
- **Étiquettes sans espaces** : HYPERVISEUR//PVE-GARAGE, ICE//RÉSEAU, comme le logo. Sur une carte étroite, l'état
  (ONLINE) reste à droite de l'étiquette au lieu de passer dessous.

## 0.9.9 — 11 décembre 2026

- **Onglet `SERVICES` toujours affiché par défaut dans `PULSE`** : même si aucun service HTTP ni Docker n'est encore
  configuré et même si la carte Services n'a été posée sur aucun autre desk, `PULSE` s'ouvre sur `SERVICES` avec un
  état vide propre (données réelles, jamais de services factices ni de `PARTLY MOCK`).

## 0.9.8 — 11 décembre 2026

- **Premier démarrage 100 % vierge (zéro donnée inventée)** : `preemdesk.yaml` créé au premier lancement contient
  uniquement `0 PULSE` et un `1 DESK` vide (zéro carte factice, zéro favori d'exemple, pas de desk `NETWORK`). La démo
  complète reste accessible à la demande via **EXPLORE INTERACTIVE DEMO** (`/?demo=1`) sans modifier le fichier.
- **Disparition du badge `PARTLY MOCK` et du faux hôte `NODE-01`** dès qu'une première source est branchée : les cartes
  internes (`node`, `alerts`, `ticker`) ne sont plus interrogées en mock quand aucune source correspondante n'est
  configurée.
- **État vide de `1 DESK` + parcours guidé en 4 infobulles** (`OnboardingCoach`, bilingue FR/EN, fermable et mémorisé
  en `localStorage`) pour accompagner l'utilisateur après sa première API : ouvrir `1 DESK` → activer le mode édition →
  ouvrir la bibliothèque → enregistrer dans `preemdesk.yaml`.

## 0.9.7 — 11 décembre 2026

- **Correction de la boucle de connexion sur `/settings` en LAN HTTP** : le cookie de session (`preemdesk_session` /
  `preemdesk_auth`) suit désormais le protocole réel du navigateur (`X-Forwarded-Proto` de confiance, puis `Origin` /
  `Referer`) au lieu du seul `ORIGIN` — accéder à Preemdesk en `http://192.168.x.x:3000` alors que `ORIGIN` est en
  `https://…` ne pose plus l'attribut `Secure` (qui faisait jeter le cookie par le navigateur).
- Message explicite sur `/settings` si un navigateur refuse quand même le cookie de session après connexion ou premier
  lancement, au lieu d'un rechargement silencieux sur `ACCESS`.

## 0.9.6 — 11 décembre 2026

- Diagnostic clair des erreurs de droits sur `/data` (`EACCES` pour UID 1000) directement dans `/settings` et sur
  l'écran d'accueil, avec nouvelle tentative automatique de création de `preemdesk.yaml` dès que `/data` devient
  inscriptible (sans redémarrer le conteneur).
- Exemples Docker Compose des README passés sur un volume Docker nommé (`preemdesk_data:/data`) pour fonctionner du
  premier coup dans Portainer / Dockge sans `chown` manuel.

## 0.9.5 — 11 décembre 2026

- Nouvel écran d'accueil calme au premier démarrage (`OnboardingScreen`), tant qu'aucune source ni aucun service n'est
  configuré : 3 étapes claires, accès direct à `/settings`, bouton **EXPLORE INTERACTIVE DEMO** (et **EXIT DEMO** dans
  le bandeau pour revenir à l'accueil) — zéro alerte rouge au premier boot.
- Configuration par défaut au premier démarrage mise à jour : langue **anglais (`en-GB`)**, thème **jaune**, fond
  `city-bokeh`, cartes **holo** (opacité 95 %, bordure secondaire), navigateur interne multi-onglets activé
  (`frameLinks: true`), desks `PULSE` et `NETWORK`.

## 0.9.4 — 10 décembre 2026

- Blindage i18n anglais complet sur toute la surface utilisateur : météo (10 conditions), réseau/DNS (Cloudflare,
  AdGuard/Pi-hole/Technitium), stockage/RAID/SMART et matrices RAM (Node Exporter, Glances, Proxmox, Synology, TrueNAS,
  Unraid, Beszel, Scrutiny), tuiles Services, calendrier/médias, Home Assistant, Seerr, zoom Flux, sourdines d'alertes,
  modèles API, diagnostic copié de la Boîte noire et bilans périodiques.

## 0.9.3 — 10 décembre 2026

- Traduction anglaise complétée (issue #1) : unités d'octets (`B/KB/MB/GB/TB`), débits (`KB/s`, `MB/s`, `GB/s`) et
  durées (`8d 00h`) adaptées à la langue active, libellés hôtes (Node Exporter, Glances, Proxmox, Beszel, Synology,
  TrueNAS), notes d'historique de trafic (`measured since …`) et résumés `NET//FEED`.

## 0.9.2 — 9 décembre 2026

- Animation d'extinction CRT-off restaurée lors de la fermeture complète du navigateur intégré (clic sur FERMER ou sur le
  dernier onglet), tout en conservant le glissement vers le dock pour RÉDUIRE.
- Pack de phrases cyberpunk/homelab `choom.txt` désormais intégré en FR et EN (suivant automatiquement la langue active
  lorsqu'aucun fichier perso `choom.txt` n'est présent dans `config/`).

## 0.9.1 — 9 décembre 2026

- Navigateur intégré multi-onglets (jusqu'à 6 services ouverts simultanément), réductible dans un dock persistant en bas
  à droite (visible sur tous les desks et en vue POULS) avec animation de repli/dépli, et 3 vues démo interactives
  intégrées (Proxmox, AdGuard Home, Portainer).
- Carte **Lecture** (`plex-now`) réagencée en blocs par flux (service + `%`, utilisateur · mode, titre complet sans
  défilement horizontal, barre d'avancement et affiche agrandie).
- En-tête réordonné de gauche à droite : recherche, assistant IA, mode édition, réglages.

## 0.9.0 — 9 décembre 2026

Première bêta ouverte avant la 1.0 : interface bilingue FR/EN, durcissement sécurité, assistant IA personnalisable et
captures à jour.

- Traduction complète FR/EN de l'interface (en-tête, desks, réglages, widgets, aide YAML, fiches de sources, alertes,
  journal, notifications, dates et nombres), sélectionnable dans le panneau des réglages (Langue).
- Personnalité de l'assistant IA (`normal`, `netrunner`, `custom`), réglable depuis la roue crantée du chat et appliquée
  aux conversations (web, Discord, Telegram) ainsi qu'au diagnostic automatique.
- L'assistant tient un journal : une ligne par conversation (sujet, services, ce qu'il a proposé), qu'il relit en
  ouvrant la suivante. ≡ JOURNAL, au pied du chat, affiche le journal et permet de l'effacer.
- Sous le shell, MONTRER À L'ASSISTANT devient MONTRER À L'IA, comme ENVOYER À L'IA.
- Le modèle de l'assistant peut parler le format d'Anthropic (`format: anthropic`, l'API de Claude), à côté de
  celui d'OpenAI.
- Le chat prend les boutons des cartes ; le trait en haut des bulles est retiré.
- Une conversation sur une capture de la boîte noire suit sa panne : sa ligne du journal dit si elle s'est rétablie,
  puis si elle est revenue, et l'assistant le relit à la conversation suivante.
- Une carte IA : les jetons que l'assistant a dépensés aujourd'hui face à son plafond, cette semaine, ce mois et
  cette année, et son modèle. Le plafond du jour tient au redémarrage, et le jour finit à minuit à l'heure du serveur
  (il finissait à minuit UTC).
- Les bilans : la dispo, les pannes, le réseau et le courant, les sauvegardes et le stockage, par semaine, mois,
  trimestre, semestre ou année, au choix dans le panneau des réglages (Alertes › Bilans, mensuel par défaut). À 9 h,
  le lundi ou le 1er, ils partent aux notifications, commentés par l'assistant s'il a un modèle ; HISTORIQUE › BILANS
  les relit, et montre la période en cours.
- L'assistant change de visage : son portrait en trame de points rouges, traversé de filets cyan, qu'une onde de scan
  balaie quand il lit et qui rougit sur un échec ; figé en mode léger et sous le mouvement réduit.
- Le diagnostic IA automatique, à cocher (Alertes › Diagnostic IA) : une panne critique qui dure 10 minutes reçoit un
  diagnostic du modèle de l'assistant, une fois, 3 par jour au plus, gardé dans la boîte noire et envoyé aux
  notifications.
- Déclarer un nœud ou service éteint directement depuis la carte Alertes et le tiroir d'incident du Biomoniteur :
  l'invité Proxmox correspondant cesse aussi d'enregistrer des pannes dans l'historique de disponibilité.
- Titre du tableau et pseudo Netrunner (`appearance.netrunner`) modifiables directement depuis Réglages › En-tête et
  bandeau ; bandeau discret de premier lancement sur le réseau local tant qu'aucun mot de passe admin n'est défini.
- Sécurité & fiabilité : contrôle `auth.edit: admin` optionnel pour verrouiller l'édition sur réseau local partagé,
  vérification des proxies de confiance pour `X-Forwarded-Host`/`X-Forwarded-Proto`, garde anti-symlink sur les notes,
  fallback d'écriture pour les bind mounts Docker, nettoyage des variables `.env` inutilisées dans Réglages › ADMIN, et
  documentation open-source (`README.md` en anglais, `README.fr.md`, `SECURITY.md`, `CONTRIBUTING.md`, templates d'issues).
- Sons d'interface tactiles optionnels (`appearance.uiSound`, désactivés par défaut) : micro-sons HUD Web Audio
  (changement de desk, onglets, mode édition, sélection de nœuds et réponses IA), sans aucun fichier audio externe.
- Correctifs visuels, performance & UX : redimensionnement fluide en mode édition (dédoublonnage par case + mesure différée
  au relâchement), vignette d'en-tête sans coupure jusqu'aux bords de la fenêtre, Topologie/Flux gardés en démo tant qu'aucune
  source réseau n'est configurée, bouton Boîte noire unifié, jauges crantées régulières dans le socle POULS, et liens de la
  carte Liens ouverts en nouvel onglet (jamais bloqués par `X-Frame-Options` dans la lightbox).

## 0.8.0 — 5 décembre 2026

De 0.2 à 0.8 d'un coup : le numéro dit désormais la distance à la 1.0, qui sera la publication. La 0.9 viendra
avec les bêta-testeurs, sur les sources qui n'ont pas encore tourné sur une vraie machine.

- Boîte noire : chaque alerte simple ou critique fige la chaîne, l'heure de mesures d'avant, l'état et les journaux des
  conteneurs, et ce qui a changé ; signatures de pannes reconnues sans IA, retours de la même panne, COPIER LE
  DIAGNOSTIC. Depuis la carte Alertes, HISTORIQUE et le tiroir d'incident.
- Topologie en 4K : les noms gardent leur taille de lecture.
- POULS : la carte Alertes en onglet, avec sa sourdine, HISTORIQUE et la boîte noire ; haute, elle se remplit de la
  dispo de chaque service. Le pouls du biomoniteur ne repart plus de zéro quand une valeur change. La fenêtre de la
  boîte noire tient sur un écran 1080p ou 1440p sans défiler ; dans HISTORIQUE, son bouton a un cadre de chantier.
- Services : le nom de chaque service est centré sur son logo (il montait d'un pixel ou deux).
- Assistant IA, le socle : 17 lectures en lecture seule (état, services, dispo, machines, conteneurs et leurs
  journaux, boîte noire, changements, notes de version des images lues sur GitHub…), chacune à son niveau (FAITS,
  JOURNAUX, TOUT), masquées avant de sortir (secrets de `.env`, pseudonymes pour les adresses et les domaines).
  Aperçu sur `/api/assistant`, du réseau local avec la session admin. Le chat viendra dessus.
- POULS : Liens à l'accueil d'office s'il y a des favoris, Notes s'il n'y a pas de météo ; la roue crantée de la page
  (ACCUEIL) retire une carte de l'accueil ou en pose une autre, sans la poser d'abord sur un autre desk.
- « ✓ ajouté » passe sous le nom dans le catalogue des API, où il débordait.
- Une carte qui plante n'emporte plus la page (« 500 Internal Error ») : elle seule le dit, avec RÉESSAYER, et
  l'erreur part au journal du conteneur. La Météo plantait ainsi quand elle s'affichait avant ses données, juste après
  un redémarrage.
- Assistant IA dans Preemdesk : un modèle au format OpenAI (OpenRouter, Gemini, Ollama…) ajouté comme une source,
  un chat en bulle sous son bouton de l'en-tête, avec la bouille de l'assistant, ou par ENVOYER À L'IA (boîte noire, tiroir d'incident, ligne d'alerte,
  roue crantée d'une carte), et la même conversation par le bot Telegram des
  notifications, ou par un bot Discord dans le salon des notifications (le propriétaire du serveur seul). MONTRER À L'ASSISTANT lui envoie le texte choisi dans le shell. Lecture seule, à son niveau (`assistant.level`), plafond de jetons par jour (`assistant.budget`), effort de
  réflexion du modèle au choix (`effort` de la source).
- Serveur MCP sur `/mcp` : son agent IA (Claude Code, Gemini CLI, tout agent MCP en HTTP qui tourne chez soi) lit Preemdesk par ces lectures, en lecture seule,
  avec un jeton dédié créé dans Réglages › ADMIN, au niveau de `assistant.mcp.level` ; réseau local seulement.
- Correctif : dans la boîte noire, un conteneur jamais arrêté n'a plus une heure d'arrêt en l'an 1.
- POULS : plus que deux socles, HÔTE (défaut) et RUBRIQUE ; ce qui demande l'attention passe en tête dans les deux.
  TRIAGE, qui ne s'en distinguait qu'au calme, est retiré (`group: triage` se lit comme `host`).
- Vue en étiquettes : le tiroir d'incident montre chaque panne à sa racine (l'hôte, l'invité, le conteneur ou celui qui
  lui prête son réseau) et ce qui tombe avec elle, chaque carte touchée à un clic, et une SOURDINE.
- Une panne, une alerte : les services tombés avec elle se taisent, la carte Alertes et les notifications disent
  « gluetun tombé, 3 services touchés ». Le `depends_on` de Docker Compose compte comme lien.
- Vue en étiquettes : deux étiquettes du même titre (deux hyperviseurs) disent leur source ; les actions du tiroir
  passent à droite de la chaîne ; TOUT FERMER vide la scène ; les Compteurs ne figurent plus parmi les cartes d'un incident. La carte des sorties
  s'appelle désormais Calendrier.
- Vue en étiquettes : socles par HÔTE, une machine par socle ; ce desk ne s'édite pas ; dans ZEN, la carte Services prend des colonnes larges et des lignes plus hautes.
- Vue en étiquettes, scène vide : « SYSTÈME : NOMINAL », FONCTIONNEL (alertes de faible priorité) ou DÉGRADÉ (critique), et dessous les cartes en alerte par leur nom, par gravité (« 26 cartes, rien à signaler » sinon). Le bouton d'édition y est grisé, plus retiré : la chaîne des outils reste soudée aux desks.
- Vue en étiquettes : la scène vide passe en veille après 45 s sans geste ; au téléphone, une carte s'ouvre sous son étiquette ; une source qu'aucune carte ne lit y reçoit la sienne.
- Une carte que le serveur rend encore en chargement après une écriture du YAML garde ses données : Services ne se vide plus un instant quand on change de socles.
- Services agrandi : la courbe de latence passe en bande sous le texte des tuiles.
- Vue en étiquettes : un desk `labels: {}` montre les cartes de tous les autres desks en étiquettes rangées en socles,
  et ouvre celle qu'on clique à côté ; rien ne défile, les étiquettes se resserrent quand la place manque.
- Docker et Portainer : tout conteneur qui prête son réseau (`network_mode: service:x`, `--network container:x`)
  est reconnu, plus seulement gluetun ; ses clients s'y rattachent (zoom du flux, ports publiés), sans devenir une sortie VPN.
- Réglages : une ambiance personnalisée se garde dans PERSO 1 ou PERSO 2 (`ambiances:`), un bouton de plus à côté de
  CALME, STANDARD et KIOSQUE ; le préréglage DÉMO est retiré.
- Démo : le desk Réseau montre sa topologie et son flux, au lieu de « Rien à dessiner ».
- Flux : une machine qui s'ouvre d'elle-même sans service connu reste fermée, au lieu d'afficher « RIEN ICI ».
- Comètes de la carte Ressources : « aucune » dans Ambiance (`cometSpeed: off`) les retire.
- Firefox : de 74 % à 42 % d'un cœur sur un desk réel. Les coins coupés sont tracés sur le fond des cartes et non plus
  sur la carte entière, et la comète de Ressources n'est plus faite de 12 billes : un bout de la courbe s'allume et
  glisse derrière une bille, en épousant chaque virage.
- Lecture : un livre audio en pause sur Audiobookshelf passe en pause sur la carte, puis la quitte au bout de 10 min.
- Caméras : chronologie des 24 dernières heures dans la lightbox, alertes et enregistrements de Frigate, un clic pour revoir.
- Notifications : destinations ajoutées, modifiées et retirées depuis les réglages, webhooks et jetons dans `.env`.
- Alertes, journal et notifications en anglais avec `locale: en-GB` (le français reste le défaut ; l’interface suivra).
- Hyperviseur en trait (battement, niveau, oscilloscope, crêtes, matrice) : plus de défilement à certaines hauteurs, entre deux formes qui tenaient.
- Hyperviseur : ses animations ne tournent plus hors de l’écran, ni à chaque image quand elles sont figées (téléphone : 15 % → 6 % du processeur de l’onglet, carte sous le bord).
- Téléphone : en-tête sur deux lignes, cartes espacées, et l'ordre des cartes de chaque desk, réglé au téléphone ou depuis le menu des desks.
- Agendas iCal dans la carte Calendrier (À VENIR), avec l'heure de chaque événement.
- Lecture en cours : la musique de Navidrome et les livres audio d'Audiobookshelf.
- Source Beszel : une machine qu'il surveille, dans la carte Hyperviseur.
- Écriture du YAML : les cartes non modifiées et les clés inchangées gardent leur texte (`[x]` ne devient plus `[ x ]`).
- Carte Page : une page web dans une carte (panneau Grafana, page de statut), son adresse dans sa roue crantée.
- Carte Sécurité : les adresses bannies par CrowdSec, leur scénario et le temps qui leur reste.
- Sources Scrutiny (disques de la carte Stockage, alerte d'un disque en défaut) et Gatus (carte Disponibilité).
- Bibliothèque : chaque carte dit sur quels desks elle est déjà posée ; à l'ajout d'une API, les services déjà ajoutés
  sont cochés et la liste est alphabétique.
- Sources Nginx Proxy Manager et Traefik : leurs hôtes en https rejoignent la carte Certificats.
- Carte générée : une condition la met en défaut et lève une alerte (CHAMPS › ALERTE) ; modèles Gitea ou Forgejo,
  Bazarr, Healthchecks et Syncthing, à l'ajout de la source et dans CHAMPS › MODÈLE.
- Historique de disponibilité : échelle de temps, durée d'une barre, et au survol l'heure et l'état de chaque
  barre (sur TOUT, ce qui était en panne) ; les taux ne collent plus au journal, rien n'est coupé.
- Passe sur les cartes : le mode édition mesure correctement l'Onduleur et la Box rétrécis, les Caméras ne défilent
  plus ; Invités, Calendrier, Alertes et Journal passent à la ligne au lieu de couper leur texte.
- Carte générée (API) : n'importe quelle API JSON, en chiffres ou en liste, les champs choisis dans l'arbre de la réponse.
- Carte Box : OPNsense, UniFi (UniFi OS) et OpenWrt, en plus de la Freebox.
- Sources Nextcloud et Paperless-ngx (compteurs), apcupsd (carte Onduleur), Miniflux et FreshRSS (bandeau).
- Carte Certificats : chaque hôte en https, son émetteur et ses jours restants, sans rien à configurer (sites de Caddy
  compris, par ses métriques) ; alerte avant l'expiration.
- Carte Disponibilité : les sondes d'Uptime Kuma, leur état et leur temps de réponse ; alerte d'une sonde en panne.
- Carte Accès distant : les appareils de Tailscale ou de Headscale ; alerte d'une clé qui expire.
- Carte Indexeurs : chaque indexeur de Prowlarr, son état, ses requêtes et ses envois ; alerte d'un indexeur en échec.
- Source Immich : photos, vidéos et place dans les compteurs.
- Carte Stockage : les disques physiques sous les volumes (SMART, usure des SSD, température), alerte critique pour
  un disque en défaut ; roue crantée pour choisir ce qu'elle montre.
- Carte Sauvegardes : la dernière sauvegarde de chaque machine, son âge, sa taille, les échecs et la place du
  stockage, par Proxmox (journaux vzdump, jeton en lecture seule) ou Proxmox Backup Server ; alerte au-delà de
  `alerts.backupDays` jours.
- Carte Conteneurs : chaque conteneur de Portainer ou de Docker, son état, son CPU et sa RAM ; ceux en défaut
  d'abord, puis les plus gourmands.
- Sources TrueNAS (25.04 et plus, par son API JSON-RPC sur WebSocket) et Synology DSM 7 : cartes Hyperviseur,
  Invités et Stockage, ligne de Ressources avec historique, alerte critique d'un pool ou d'un volume en défaut.
  Écrites sans machine pour les essayer : retours bienvenus.
- Alerte de température du processeur : elle attend que la chaleur tienne (85 °C pendant 2 min) et ne se rétablit
  que sous 75 °C, réglables (`alerts.cpuTemp`, `cpuTempMinutes`, `cpuTempClear`) ; la carte Hyperviseur montre la
  moyenne sur 5 min de chaque température.
- Carte Mises à jour : les images Docker en retard, d'après What's Up Docker ou Cup, les plus lourdes d'abord.
- Source Technitium DNS : ses requêtes et blocages additionnés à ceux d'AdGuard et de Pi-hole dans la carte réseau.
- Carte Téléchargements : Transmission, Deluge, SABnzbd et NZBGet, avec le même réglage des terminés et la
  même alerte des téléchargements bloqués que qBittorrent.
- Carte Demandes : les demandes de Seerr (Overseerr, Jellyseerr), celles en attente en tête, chacune ouvre sa
  fiche.
- Source Plex, sans Tautulli : flux en cours, derniers vus, affiches et débits dans la carte de lecture.
- Réglages › API : le champ Adresse de chaque service montre son adresse habituelle, et son port par défaut dessous.
- Source Emby : ses flux et ses derniers vus dans la carte de lecture, avec Plex et Jellyfin.
- Carte Ressources : la comète saute les trous de l'historique au lieu de traverser le vide ; Glances : la mesure
  faussée d'après un silence (tous les cœurs à 100 %) n'est plus relevée ; un relevé de fond qui tombe, puis reprend,
  l'écrit au journal.
- Source Glances (Linux, Windows, macOS ; API v4 ou v3) : cartes Hyperviseur, Stockage et Ressources, interfaces de
  la carte Débit, alertes de disques, et le TOP des processus dans une fenêtre.
- Correctif : avec deux cartes Ressources (ou Calendrier) sur la page, le menu de durée de la seconde ouvrait celui de
  la première.
- Caméras : le vrai direct par go2rtc (14 à 16 images/s au lieu de 3), relayé par Preemdesk ; un clic agrandit une
  caméra en lightbox, flux principal, dernières détections et lien vers Frigate. Sans go2rtc, le MJPEG comme avant.
  Les détections y sont cliquables (instantané, clip) ; « Piloter les caméras » dans la fiche Frigate ajoute une croix
  PTZ et les positions enregistrées.
- Carte Débit : bloc INTERFACES, le trafic des interfaces cochées (Node Exporter, nœud Proxmox, Freebox), avec
  son historique.
- Source Node Exporter : toute machine Linux devient une carte Hyperviseur, une carte Stockage et une ligne de
  Ressources, avec un historique tenu par Preemdesk. Elle lit aussi la santé des disques (RAID, ZFS, lecture
  seule : alerte critique), l'attente disque (PSI), le débit des disques et la consommation du processeur.
- Import depuis Homepage (Réglages › Services) : services, favoris, et les sources de leurs cartes, clés dans `.env`.
- Panneau Réglages refait : sujets dans un rail, une ligne d'aide sous chaque réglage, préréglages d'ambiance (Calme,
  Standard, Démo, Kiosque), réglages fins repliés, ANNULER, vue téléphone sur une colonne. Les effets de l'alerte
  critique ont leur sujet, Alertes, avec TESTER.
- L'aperçu du panneau Réglages reste dans l'onglet, plus dans l'adresse : un favori ne fige plus un réglage que le
  YAML change ensuite. L'adresse garde les paramètres d'un écran, et l'apparence de qui ne peut pas enregistrer.
- Licence : AGPL-3.0-or-later.
- Un seul mot de passe admin pour les réglages et le terminal (qui le redemande à chaque déverrouillage), gardé en
  empreinte dans `.env` ; au premier lancement, `/settings` le fait créer avec un code écrit dans le journal du
  conteneur. Réglages › ADMIN le change. `PREEMDESK_PASSWORD` en clair marche toujours ;
  `PREEMDESK_TERMINAL_PASSWORD`, encore posé, garde la main sur le terminal.
- Historique : la disponibilité de chaque service et invité Proxmox, relevée toutes les 30 s et gardée un an, et le
  journal des alertes ; un résumé sous la carte Alertes, le détail dans HISTORIQUE (24 h, 7 j, 30 j, 1 an).
- Maintenances (`maintenance:`) : une plage ou un créneau de la semaine ; les services concernés ne comptent pas dans
  la dispo, leurs alertes se taisent.
- Flux : les noms trop longs d'un bloc défilent au survol. Topologie : les appareils (caméras) se posent sous la box.
- Topologie : les liens deviennent des pistes de circuit imprimé (routées autour des blocs, troncs, vias sur le
  plateau) ; survoler un module n'allume que ses pistes. Elle tourne quand on la glisse à la souris (plus au survol) et
  reprend son angle ensuite ; un clic dans le vide de la carte relâche le module choisi.
- Flux : plusieurs machines s'ouvrent à la fois ; une carte assez large déploie seule celles du bout du chemin.
- Flux : une machine s'ouvre sur ses services et leurs débits (Caddy, ou le compteur de chaque conteneur).
- Rythme par carte, dans sa roue crantée (jusqu'à 2 s pour l'Hyperviseur et la Box), dit au survol du titre ou à côté
  (`showRefresh`).
- Topologie et flux : la box entre Internet et la maison, sa ligne mesurée (lien `wan`).
- Correctif : les matrices (RAM, Services) ne changent plus de hauteur au survol.
- Docker sans Portainer : source `docker`, par le socket ou un proxy de socket ; tuiles déclarées par les
  étiquettes `preemdesk.*` des conteneurs (avec Portainer aussi).
- Hyperviseur : l'oscilloscope glisse d'une charge à l'autre, les crêtes défilent d'un pas régulier même quand un
  relevé arrive en retard.
- `PREEMDESK_TERMINAL=off` retire le shell ; secrets lus dans des fichiers (`NOM_FILE`, secrets Docker).
- `/api/health` pour le HEALTHCHECK de l'image et les sondes de disponibilité.
- Écran dédié : desks qui tournent (`rotate=`), décalage contre le marquage (`shift=1`), veille la nuit (`sleep=`).
- Les desks se renomment, se réordonnent et se suppriment depuis le + de leur barre.
- Recherche web depuis le champ de l'en-tête (`webSearch`) ; Preemdesk s'installe comme une application (PWA).
- Schéma JSON du YAML pour les éditeurs (`/preemdesk.schema.json`) ; mesures pour Prometheus (`/metrics`).
- Correctif : au premier affichage sur un écran large, la pile du rendu serveur ne se montre plus.
- Salutation au chargement, à la place du titre (`greeting`, `greetingName`) ; en kiosque, les cartes perdent leurs
  commandes ; l'activité de Tautulli n'est plus relue pour chaque affiche.
- Aucun menu ne sort plus de l'écran : sous son bouton, au-dessus près du bas, réduit s'il ne tient nulle part.
- Notifications : rappel d'une alerte qui dure (`remind`) et heures calmes (`quiet`), par destination.
- Sauvegardes du YAML dans `config/backups/` (20 dernières, une par jour sur 14 jours, et des versions nommées) ;
  RÉGLAGES › YAML les restaure dans l'éditeur ou les télécharge.
- Thème perso (`theme: perso`, `accent`, `second`), refusé trop sombre ; `config/custom.css` chargé après les styles.

## 0.2.0 — 17 novembre 2026

Première version numérotée : tout ce qui a été construit depuis le 3 novembre.

- Plateau en cases, mode édition, dispositions par taille d'écran, en-tête en haut ou en bas.
- Sources Proxmox, Unraid, *arr, Tautulli, Jellyfin, Frigate, qBittorrent, AdGuard, Pi-hole, Cloudflare, Caddy,
  Portainer, NUT, Node Exporter, Open-Meteo ; plusieurs sources du même service.
- Cartes : hyperviseur et ses vues, invités, stockage, services en matrice, ressources, flux, topologie, lecture en
  cours, caméras, terminal et shell, alertes, réseau, calendrier, sorties, téléchargements, notes, onduleur, météo,
  liens, onglets.
- Réglages des sources et du YAML depuis l'interface, zones (réseau local ou extérieur), authentification de la page,
  notifications sortantes (Discord, Telegram, ntfy, Gotify, webhook).
- Image Docker amd64 et arm64.

## 0.1.0

Version de départ, jamais publiée.
