# Guide de Preemdesk

Notice pratique des fonctionnalités de Preemdesk, classées par thème. Version anglaise dans [guide.en.md](guide.en.md).

## Fonctions pratiques

Ce que Preemdesk fait sans qu'on y pense, ou qu'on gagne à connaître.

### Prendre en main et configurer

- **Premier lancement.** Sans mot de passe, `/settings` t'invite à le créer avec le code du journal du conteneur ; un
  seul mot de passe admin pour les réglages et le terminal, stocké sous forme d'empreinte (hash). Réglages › ADMIN le
  change.
- **Démo.** Sur une installation vierge, EXPLORER LA DÉMO INTERACTIVE (ou `/?demo=1`) ouvre une disposition complète sur
  des données simulées, sans toucher à `preemdesk.yaml` ; QUITTER LA DÉMO revient à l'accueil. Dès qu'une source ou un
  service est configuré, elle n'est plus proposée.
- **Un fichier de config, rechargé à chaud.** `preemdesk.yaml` reste la source de vérité ; ce qu'on règle dans l'interface
  s'y écrit en gardant ses commentaires.
- **Une page ouverte suit les mises à jour.** Après une nouvelle image, un onglet resté ouvert se recharge seul dans
  les secondes qui suivent, pour ne pas garder l'ancien code ; il attend la fin d'une édition, d'un aperçu de réglage
  ou d'une saisie. Un panel `/panel/<id>` se recharge tout de suite.
- **Éditeur YAML guidé.** Dans Réglages › YAML, survoler une clé donne son rôle, ses valeurs et son défaut ; Ctrl+Espace
  propose clés et valeurs ; rien n'est écrit tant qu'il reste une erreur. Si le fichier change ailleurs pendant
  qu'on l'édite, l'éditeur le dit au lieu de l'écraser : RECHARGER reprend la version du disque.
- **Le YAML dans VS Code.** Avec l'extension YAML de Red Hat, une ligne en tête du fichier,
  `# yaml-language-server: $schema=http://<preemdesk>/preemdesk.schema.json`, donne la complétion des clés et des
  valeurs, les fautes soulignées et la description de chaque clé au survol, comme l'onglet YAML des réglages.
- **Sauvegardes du YAML.** Avant chaque écriture, la version en place est gardée dans `config/backups/` : les 20
  dernières, plus une par jour sur 14 jours. RÉGLAGES › YAML les liste : RESTAURER charge une version dans l'éditeur
  (rien ne s'écrit avant ENREGISTRER), TÉLÉCHARGER l'enregistre sur ton appareil, et SAUVEGARDER garde la version en
  place sous un nom (« avant refonte du desk Réseau »), jusqu'à ce que tu la supprimes. `.env` n'est jamais sauvegardé.
- **Venir de Homepage :** Réglages › Services › IMPORTER DEPUIS HOMEPAGE. Colle `services.yaml` (et `bookmarks.yaml`
  si tu veux tes favoris) ; ANALYSER montre ce qui sera importé, IMPORTER l'écrit. Les cartes de Homepage qui ont une
  source ici (Sonarr, Radarr, Proxmox, qBittorrent, AdGuard, Pi-hole 6, Tautulli, Plex, Jellyfin, Emby, Transmission,
  Deluge, SABnzbd, NZBGet, Technitium, What's Up Docker, Portainer, Frigate, Cloudflare…) deviennent des API, leurs clés
  dans `.env`. Une clé rangée dans les variables de Homepage (`{{HOMEPAGE_VAR_…}}`) n'est pas importée : la liste
  « à faire à la main » le signale. Rien de ce qui existe déjà n'est remplacé.
- **TESTER une source** avant de l'enregistrer, depuis Réglages › API.
- **Le jeton de Proxmox.** Datacenter › Permissions › API Tokens › Add : Proxmox montre une fois l'ID du jeton
  (`preemdesk@pve!dash`) et son secret. Le champ Jeton les réunit, séparés par un `=` :
  `preemdesk@pve!dash=8f3c…`. Le royaume est `pve` pour un utilisateur créé dans Proxmox, `pam` pour un compte Linux.
  Donne le rôle PVEAuditor sur `/` à l'utilisateur, et au jeton aussi si « Privilege Separation » est cochée. Proxmox
  a un certificat auto-signé : coche « Accepter un certificat auto-signé ».
- **Services déjà ajoutés.** Dans Réglages › API, + AJOUTER UNE API montre les services et leur logo, par
  groupe et par ordre alphabétique ; ceux qui ont déjà une source portent « ✓ ajouté ». Quelques lettres dans le champ
  n'en gardent que les noms qui les contiennent, et Entrée prend le premier.
- **Services sans YAML.** Réglages › Services › + AJOUTER UN SERVICE pose une tuile : nom, groupe (existant ou
  nouveau), adresse à ouvrir, et sa surveillance (à cette adresse, à une autre, ou aucune). À l'ajout d'une API, une
  coche crée sa tuile du même coup, et un seul ENREGISTRER écrit les deux.
- **Une API et sa tuile se retirent ensemble.** Retirer une API dont la tuile est dans Services (ou l'inverse) propose
  API ET TUILE, API SEULE ou GARDER. Elles vont ensemble par le nom que l'ajout donne à la tuile : « Pi-hole » pour
  `pihole`, « Proxmox 2 » pour `proxmox-2`.
- **Des services aux ports fermés.** Une source ou un ping se joint par IP et port, par l'adresse de son reverse proxy,
  ou par le nom de son conteneur quand Preemdesk partage son réseau Docker (`http://sonarr:8989`). Preemdesk
  retrouve alors l'hôte Docker par son nom chez Proxmox, et range ces services sous Portainer comme les autres
  (voir [Joindre les services par leur nom](#joindre-les-services-par-leur-nom)).
- **Docker sans Portainer.** Une source `docker` lit le socket (monté en lecture seule) ou un proxy de socket : les
  mêmes conteneurs, alertes et débits qu'avec Portainer, rangés sous DOCKER. Un conteneur peut déclarer sa tuile par
  ses étiquettes, sans toucher au YAML (avec Portainer aussi) : `preemdesk.name` et `preemdesk.href`, plus `preemdesk.group`,
  `preemdesk.ping` (une adresse, ou `false`), `preemdesk.mono`, `preemdesk.metric`, `preemdesk.icon`, `preemdesk.meta`,
  `preemdesk.severity` (`info` / `warning` / `critical`), `preemdesk.frame` (`true` / `false`), `preemdesk.ignore` (`true`),
  et `preemdesk.api` / `preemdesk.api.url` pour la découverte. Une tuile du YAML du même nom l'emporte.
- **Ce qu'on arrête exprès ne sonne pas.** `ignore` sur une source Portainer ou Docker écarte les conteneurs qu'on
  arrête volontairement ; `storages` sur une source Proxmox ne garde que les volumes voulus. Dans la topologie, la fiche
  d'une machine la déclare éteinte (grise au lieu de rouge) ou cesse de la surveiller, sans ouvrir le YAML. Dans la
  carte Services, une tuile tombée se déclare éteinte au survol, dans la grille comme dans À VOIR, et se rallume de même.
  Une tuile et une source à la même adresse s'éteignent ensemble ; un hôte Proxmox éteint emporte les tuiles de sa machine.

### Naviguer au quotidien

- **Desks**, qu'on parcourt aux flèches du clavier ou d'un glissement du doigt, ou par leur numéro (touches 0 à 9 ;
  0, la vue en étiquettes). Le + de leur barre ouvre leur menu :
  renommer, monter, descendre, supprimer (deux clics, à la même place), écrit tout de suite, sans passer par le mode
  édition ; + NOUVEAU DESK l'ouvre, pour y poser des cartes.
- **Un desk par adresse.** L'adresse suit le desk affiché (`?desk=reseau`) : un favori ou un écran l'ouvre directement.
- **Recherche** dans l'en-tête, `/` ou Ctrl+K pour y aller : tout ce qui ne la mentionne pas s'estompe. Entrée ouvre
  le premier service ou lien qui répond ; sinon, avec un moteur choisi (Affichage, « Recherche web »), la recherche part
  sur le web. Un `?` en tête (`?prix ssd`) y va d'emblée. Échap vide le champ, un second le replie.
- **Au clavier.** ← et → changent de desk, ou d'onglet dans une carte à onglets. En mode édition, une carte choisie se
  déplace aux flèches ; Maj + flèches tire ses bords droit et bas, Alt + Maj + flèches ses bords gauche et haut ; L la
  verrouille, Suppr la retire. Un bloc de l'en-tête passe d'un repère au suivant aux flèches, Suppr lui rend sa place
  automatique. Échap annule une carte en cours de dépôt. Dans une note, Ctrl+Entrée enregistre.
- **Au doigt, un premier toucher choisit la carte** (son liseré s'allume) sans rien ouvrir : un toucher maladroit en
  faisant défiler la page reste sans effet. La carte répond ensuite ; un toucher ailleurs la relâche.
- **Ordre des cartes sur téléphone, par desk.** Sur la pile du téléphone, le bouton d'édition ouvre la liste des cartes
  du desk : ↑ et ↓, ENREGISTRER. Depuis le desktop, l'icône de téléphone de chaque desk, dans le menu du +, ouvre la même
  liste pour le préparer. La disposition du desktop ne bouge pas ; ORDRE COMMUN rend au desk l'ordre partagé
  (`layouts.mobile`).
- **Textes coupés.** Un nom trop long pour sa place se termine en fondu ; il défile quand on survole sa carte (ou
  qu'on y arrive au clavier), avec une pause à chaque bout. Au doigt, c'est la carte touchée qui défile.
- **Le titre ouvre le service.** Le titre d'une carte qui lit un seul service ouvre son interface dans un nouvel onglet.
- **Navigateur intégré.** Réglage « Ouvrir les services dans la page » : ils s'ouvrent dans une fenêtre sous l'en-tête.
  Le serveur vérifie d'abord le certificat de chaque service : auto-signé, expiré ou avec un nom de domaine invalide, il
  s'ouvre dans un onglet, car dans la page il lui ferait perdre son cadenas. Une autorité de certification à soi :
  `NODE_EXTRA_CA_CERTS`.
  Un lien en http (source sans `href` public) s'ouvre aussi dans un onglet ; le reste se règle dans le reverse proxy
  (voir [Ouvrir les services dans la page](#ouvrir-les-services-dans-la-page)).
- **Salutation.** À chaque chargement, « BONSOIR, CHOOM » (BONJOUR, BON APRÈM, NUIT BLANCHE… selon l'heure) prend
  la place du titre quelques secondes, seule dans l'en-tête ; `greetingName` y met ton nom. Affichage > Salutation au
  chargement la coupe.
- **Installable.** Le navigateur propose « Installer Preemdesk » (Chrome, Edge ; « Sur l'écran d'accueil » sur iOS) :
  il s'ouvre alors dans sa propre fenêtre, sans barre d'adresse, avec son icône.
- **Écran dédié :** `?kiosk=1` retire l'en-tête, le bandeau et les commandes des cartes (roues, menus ▾, ↗). S'y ajoutent, au choix : `rotate=60` passe au desk
  suivant toutes les 60 s (10 s au moins ; pas tant qu'on touche l'écran depuis moins longtemps, ni en mode édition) ;
  `shift=1` décale la page de quelques pixels toutes les deux minutes, contre le marquage d'un OLED ; `sleep=23-7` (ou
  `23:30-6:45`) passe l'écran au noir pendant ces heures, et un toucher le rallume 5 min. Exemple :
  `/?kiosk=1&desk=reseau&rotate=60&shift=1&sleep=23-7`.
- **Panels LCD / mini-écrans (`/panels` et `/panel/<id>`) :** pour les écrans de rack 2U (`1280×400`), barres 8.8"
  (`1920×480`), mini-tactiles (`800×480`) ou carrés (`480×480`). Ouvre **Réglages › `PANELS LCD →`** (`/panels`) pour
  choisir le format, prévisualiser à l'échelle exacte en direct, personnaliser chaque tuile (barres crantées ou néon,
  anneaux, oscilloscope/battement/crêtes CPU, matrice/niveau RAM, switch condensé), composer une page fixe ou
  plusieurs pages (rotation auto + flèches `‹` / `›` + alerte critique plein écran), puis ouvre `/panel/<id>` en plein
  écran sur le mini-écran (voir « Un panel sur un mini-écran »).
- **Réglages d'apparence dans l'adresse :** `?theme=cyan&background=crt` (les noms des clés d'`appearance`) donne
  à un écran son apparence, sans toucher au YAML ; un favori la garde. Les options choisies sur une carte
  (ORDRE et AGRANDIR de Services, durée de Ressources, sources du Terminal) s'écrivent dans le YAML et restent sur
  tout appareil ; de l'extérieur ou en lecture seule, elles ne vivent que dans l'adresse.

### Disposer les cartes

- **Un desk en étiquettes.** Un desk déclaré `labels: {}` ne place aucune carte : il regroupe celles de tous les autres
  desks, chacune à sa place. Une installation neuve en crée un (`POULS`), placé en tête de l'en-tête sous le numéro 0
  (touches 0 à 9 pour changer de desk) :
  - *Dock de sondes (à gauche)* : un panneau unifié sur une seule colonne avec onglets `HÔTE` / `RUBRIQUE` soudés en
    tête et socles internes (machines seules regroupées dans `MACHINES`). Chaque sonde (Hyperviseur, Stockage,
    Onduleur, Certificats…) s'affiche avec sa valeur (« 6/7 OK », « 66 % ») et sa jauge ; l'activité (lecture,
    téléchargements, demandes) n'apparaît qu'en cours. Quand le biomoniteur est actif, le dock ne répète pas les
    alertes ; s'il est masqué, ce qui demande l'attention remonte en tête.
  - *Scène, onglets et accueil (à droite)* : les vues (Alertes, Terminal, Topologie, Flux, Calendrier, Réseau local…)
    se soudent en onglets sur le haut de la carte active (`SERVICES` + `ALERTES` + `TERMINAL` par défaut). Le bouton
    **`+`** (et **SCÈNE → Onglets** dans la roue crantée) permet d'ajouter directement n'importe quelle carte compatible
    dont la source est configurée, sans avoir à la poser sur un autre desk. Le premier onglet est l'accueil (Services +
    colonne de droite personnalisable via **SCÈNE → Accueil** : Notes, Liens, Météo, Onduleur, Débit, Calendrier, IA…).
    Cliquer sur une sonde l'ouvre dans `◆ CARTES` (◇ GARDER l'épingle au chargement) ; Échap ferme tout et revient à
    l'accueil.
  - *Biomoniteur et tiroir d'incident* : au-dessus des onglets, le biomoniteur résume l'état (NOMINAL, FONCTIONNEL ou
    DÉGRADÉ) avec un pouls calé sur le CPU de la machine la plus chargée (40 à 180/min ; orange si avertissement, plat
    et rouge en panne). `▾` déplie en tiroir fluide un tracé par machine (6 max.) sans faire bouger la scène dessous, et
    `HISTORIQUE` ouvre directement l'historique et la boîte noire. En cas de panne, il ouvre le tiroir d'incident avec la
    chaîne de dépendance (hôte → invité → services impactés), regroupe les sondes touchées en une seule alerte
    (« gluetun tombé, 3 services touchés », en reconnaissant `network_mode: service:…`, tous les `depends_on`, plusieurs
    conteneurs nommés dans les variables ou le journal d'un autre, les montages de stockage partagés quand au moins deux
    conteneurs tombent ensemble, et l'amont d'une tuile derrière Traefik, NPM ou un `Caddyfile` monté en lecture seule),
    et reste ouvert 3 s au rétablissement. SOURDINE le fait taire, VU coupe les effets. La roue crantée des onglets
    permet de masquer le biomoniteur, le dock, ou certaines sondes.
- **Bibliothèque des cartes & mode édition.** À l'ouverture du mode édition (desktop), la barre du haut intègre les
  onglets des desks, la résolution écran en pixels et en cases, et ouvre le tiroir BIBLIOTHÈQUE à droite par défaut.
  Les cartes y sont classées en **rubriques déroulables** (repliées par défaut avec compteur, ouvertes automatiquement
  dès qu'on tape dans la recherche) : infra, réseau, médias, maison, outils, par ordre alphabétique, avec description
  et API qui l'alimentent (« alimentée par Proxmox · pve-garage »). Le champ du haut filtre en tapant, sans se soucier
  des accents. Sous une carte déjà posée ailleurs, un point vert dit où : « posée : Desk, Réseau » (dans une carte à
  onglets aussi). Quitter `/settings` ou `/panels` ramène au dernier desk (ou POULS) visité.
- **Les cartes d'une API.** Dans les réglages, la fiche d'une API enregistrée a VOIR SES CARTES : le tableau de bord
  s'ouvre en mode édition, sur le premier desk à cartes, la bibliothèque filtrée sur cette API. L'adresse
  `/?cards=<nom de la source>` fait de même.
- **Construire un desk d'après ses API.** Sur un desk vide, OU CONSTRUIS-LE D'APRÈS TES API propose TOUT et chaque
  rubrique qui a des cartes à poser (INFRA, RÉSEAU, MÉDIAS…). Un clic passe en mode édition et pose les cartes des API
  déclarées : la carte principale de chacune d'abord (Hyperviseur pour Proxmox, Réseau pour AdGuard…), puis les
  suivantes tant qu'il reste de la place, en colonnes qui remplissent l'écran, et Services s'il y a des tuiles. Rien
  n'est écrit avant ENREGISTRER ; ANNULER vide le desk. Ce qui n'a pas tenu reste dans la bibliothèque.
- **Règles et cadenas du mode édition.** Une règle sur chaque bord du plateau compte les cases depuis le milieu (0) :
  de quoi aligner ou centrer des cartes. Le cadenas, à côté du X d'une carte (ou L sur sa poignée), fige sa place et sa
  taille : on ne la déplace plus, et agrandir ou déposer une voisine ne la pousse pas.
- **Une disposition par taille d'écran.** Le mode édition règle celle de l'écran en cours ; un autre écran prend la plus
  proche, à l'échelle.
- **En-tête aligné sur les cartes.** En mode édition, le logo, les desks, la recherche et l'horloge se tirent de
  gauche à droite ; le bord gauche d'un bloc s'aimante au bord gauche des cartes, son bord droit à leur bord droit :
  la barre des desks se cale pile sur la carte en dessous. Collée contre les desks, la recherche et ses boutons
  rejoignent leur chaîne : `>_` prend un biseau et s'emboîte sous le `+`.
- **En-tête en haut ou en bas.** En mode édition, EN-TÊTE HAUT / BAS le pose d'un bord ou de l'autre, pour tous les
  desks ; en bas, le bandeau NET//FEED passe en haut.
- **Carte à onglets.** Plusieurs cartes dans la place d'une seule (charge, flux, sorties…) : + ONGLETS les choisit en
  mode édition, et le navigateur se souvient de l'onglet ouvert.
- **Une carte par source.** Deux hyperviseurs, deux cartes : le nom de la source, dans le titre, ouvre le choix. Hors
  ligne aussi : la carte tombée garde le nom de sa source, et peut passer à une autre. Une source qu'une autre carte
  du desk montre reste dans la liste, « déjà sur ce desk », sans pouvoir être choisie.
- **Combien de fois poser une carte (règle des cartes).** Une carte à **source unique** (Conteneurs, Onduleur, Météo,
  Box, Maison, API…) se pose **une fois par source et par desk** : sans `sources:`, elle lit la première source
  déclarée, et la bibliothèque propose une ligne distincte pour chaque source qui n'est pas encore sur le desk. Une
  carte **multi-sources** (Compteurs, Réseau, Calendrier, Sorties, Lecture, Débit, Services, Alertes, Flux…) se pose
  **une fois par desk** et réunit ses sources automatiquement. Quatre cas particuliers : **Hyperviseur**, **Invités** et
  **Stockage** réunissent plusieurs sources dans la même carte (à cocher dans leur titre) ; **Caméras** reste proposée
  tant qu'il y a plus de caméras que de cartes (chacune choisit les siennes dans son menu `CAMÉRAS`) ; **Onglets** et
  **Page** se posent autant de fois qu'on veut. Rien n'empêche de reposer une carte sur un autre desk (la bibliothèque
  signale où elle est déjà), et la vue **POULS** n'affiche chaque carte qu'une fois.
- **Hyperviseur multi-sources & Cluster Proxmox (Rack + Focus).** Dans le titre de la carte Hyperviseur, coche 2
  sources ou plus (Proxmox, Unraid, Glances, Node Exporter, TrueNAS, Synology, Beszel…) : la carte bascule en baie
  rack condensée avec bandeau de synthèse (`EN LIGNE`, `CPU MOY`, `RAM MOY`, `TEMP MAX`), barres crantées CPU/RAM,
  température et Focus accordéon au clic (RAM en Go, load, invités, disques, réseau, `TOP ▸`, HA). Le bouton **`ORDRE`**
  permet de réorganiser les lames par glisser-déposer ou `↑ / ↓` (`options.order`), et une machine hors ligne peut être
  déclarée éteinte (`Déclarer éteint` / `Rallumer`, en gris sans alerte). Dès qu'un Proxmox appartient à un cluster,
  les nœuds du cluster (lus en lecture seule via `PVEAuditor`) se regroupent automatiquement dans leur propre socle avec
  quorum/votes, ressources HA et migrations en cours, séparé des machines indépendantes.
- **Les invités de plusieurs hyperviseurs.** Dans le titre de la carte Invités, le nom de la source ouvre des cases à
  cocher : chaque hyperviseur coché rejoint la liste, ses invités sous son nom. Un hyperviseur injoignable y est marqué
  HORS LIGNE, les autres restent affichés. La carte se recharge une seule fois, à la fermeture de la liste.
- **Le stockage de plusieurs machines.** De même dans la carte Stockage : chaque source cochée (Proxmox, Unraid, NAS…) a
  son socle, avec ses volumes et ses disques, et les socles se rangent côte à côte quand la carte est large.
- **Des cartes qui ne défilent pas.** En mode édition, une carte au contenu fixe (hyperviseur, compteurs, onduleur,
  réseau, stockage) ne descend pas sous la hauteur où tout tient, et grandit d'elle-même si elle déborde. « Cartes plus
  petites que leur contenu », dans Affichage, rend la main : la carte descend au minimum de son type et défile.
- **Ce que montre une carte.** Hyperviseur, Onduleur, Box, Météo, Débit, Lecture, Téléchargements, Réseau, Invités,
  Stockage et Maison ont une roue crantée à droite de leur titre, visible au survol : AFFICHER y coche les blocs de la carte (la
  courbe de l'onduleur, le Wi-Fi de la box…). Compteurs, sans titre, l'a dans son coin : une case par chiffre (films,
  documents…) et les détails dessous. Pour cette carte seule, écrit dans le YAML (`options.hide`) ; une carte
  allégée descend plus bas en mode édition. Les alertes restent.
- **Rythme de chaque carte.** Le survol de son titre dit à quelle fréquence elle est relevée et l'âge de son dernier
  relevé ; « Rythme à côté des titres » (Réglages) l'affiche à côté du titre. La roue crantée d'une carte lui en donne
  un autre, de 2 s (Hyperviseur, Box) à 1 h, jamais plus fréquent que ce que la source supporte. « Rafraîchissement »
  sur éco espace toutes les autres d'un coup (trois fois moins souvent), pour une petite machine.

### Apparence

- **Langue.** Dans le panneau des réglages, Langue : FRANÇAIS ou ENGLISH, écrit aussitôt dans le YAML (`locale`) et la
  page se recharge. L'interface complète, les alertes, le journal, les notifications, les dates et les nombres suivent.
- **Préréglages d'ambiance.** En tête du panneau Réglages : CALME, STANDARD, KIOSQUE règlent d'un clic le
  mouvement, les effets et la salutation, sans toucher aux couleurs, au fond ni aux cartes. Un réglage changé ensuite
  affiche PERSONNALISÉ, et GARDER DANS PERSO 1 ou PERSO 2 en fait un bouton de plus, écrit aussitôt dans le YAML
  (`ambiances:`, à renommer là) ; REMPLACER l'écrase. Le rail de gauche saute d'un sujet à l'autre ; ANNULER oublie l'aperçu, ENREGISTRER l'écrit.
  L'aperçu reste dans l'onglet : un rechargement l'oublie, un favori ne le garde pas.
- **Une ambiance à soi.** Le panneau Réglages règle sans YAML : cinq thèmes (jaune, cyan, rose, signature, synthwave)
  et le perso ; le fond (noir, CRT, néon, rétro, image) ; des cartes en verre ou holographiques, deux cadres (`simple`
  ou `bezel` Double Bezel), cinq styles de titres de cartes (`classic`, `placed`, `straddle`, `engraved` et `tab`
  Onglet 45°), leur opacité, la couleur et l'épaisseur de leur trait ; les lignes de balayage, le halo, des jauges
  crantées ou néon ; le relais du titre et du badge dans l'en-tête. « Taille de l'interface » (80 à 130 %) agrandit
  tout d'un coup, pour un écran vu de loin. En bas du panneau, la section **À propos** donne la version, l'état de
  l'instance, un bouton `COPIER LES INFOS` (prêt pour un rapport de bug) et les liens utiles.
- **Thème perso.** Affichage › Thème › perso : ta couleur d'accent, et sa secondaire si tu veux la choisir (sinon,
  celle de la maison qui s'en distingue le plus). Une couleur trop sombre pour se lire sur les cartes est refusée.
- **Tes propres styles.** Un fichier `config/custom.css` (dans `/data` en Docker) est chargé après ceux de Preemdesk,
  et rechargé à chaud quand il change. Les variables utiles : `--acc` et `--sec` (couleurs du thème), `--font-display`
  et `--font-mono` (polices), `--color-label` (gris des libellés).
- **Fonds en image :** Fond « image » ouvre des vignettes : cinq fonds livrés avec Preemdesk, puis les tiens, ajoutés
  par le bouton + (`?background=custom&wallpaper=circuit` pour en essayer un).
- **Effets seulement quand ça compte.** Réglage « Logo animé » sur « sur incident » : le logo reste calme et les
  voyants sains fixes tant qu'aucun incident n'attend d'être vu.
- **Mode léger** (réglage « Mode léger ») : le mouvement s'arrête, pas les données ; les images des caméras
  arrivent trois fois moins souvent.

### Alertes et notifications

- **Gravité des alertes** réglable par service : `critical`, `warning` ou `info` dans le YAML (`critique` et `alerte`
  restent acceptés), montrées en français dans l'interface.
- **Une panne, une alerte.** Un service tombé réunit les alertes de sa source en une seule ligne, à la plus haute
  gravité, au lieu d'en lever une par mesure devenue illisible.
- **Sourdine des alertes.** La cloche d'une alerte, ou SOURDINE ▾ pour toutes : 30 min, 1 h, 4 h ou jusqu'à demain
  8 h, sans bandeau ni notification (voir Notifications).
- **Maintenances.** `maintenance:` dans le YAML, une plage (`from`, `to`) ou un créneau de la semaine (`days`,
  `hours`) : les services nommés (tous, sans liste) ne comptent pas dans la dispo, leurs alertes se taisent en gris.
- **Historique et disponibilité.** Sous les alertes, la dispo des dernières 24 h et les derniers événements ;
  HISTORIQUE ouvre le détail : chaque service et invité Proxmox, le pire d'abord, sur 24 h, 7 j, 30 j ou 1 an, et le
  journal des alertes. Relevé par Preemdesk toutes les 30 s, page fermée aussi, gardé un an dans `history/`.
  Les services non surveillés ou éteints exprès ne fournissent aucun relevé de disponibilité. Une panne compte après
  20 s sans réponse, confirmée par un second relevé : un raté isolé ou un service lent ne font pas de barre rouge. Les
  pannes brèves mais confirmées restent visibles même sur les longues durées.
  Une barre vaut 1/96 de la durée (15 min sur 24 h, 1 h 45 sur 7 j), à son pire état ; une échelle de temps reste
  en haut. Survoler une barre trace sa tranche sur toutes les lignes et donne son heure et son état ; sur la ligne
  TOUT, ce qui était en panne ou dégradé à ce moment-là.
  `options: { history: false }` retire le résumé de la carte.
- **Bilans.** HISTORIQUE › BILANS : la période en cours jusqu'à maintenant, puis chaque période passée, un onglet
  par rythme. Les rythmes se cochent dans le panneau des réglages, Alertes › Bilans : semaine, mois (par défaut),
  trimestre, semestre, année, plusieurs à la fois ; aucun coché, aucun envoi. La dispo et les moins disponibles, les
  pannes (les plus longues d'abord, combien de fois, causes reconnues par la boîte noire), le réseau et le courant
  (coupures de la box, onduleur sur batterie, latence, débit des tests), l'état des sauvegardes et des volumes. À 9 h,
  le lundi pour la semaine, le 1er pour les autres, le bilan de la période écoulée est envoyé à chaque destination des
  notifications, commenté en quelques lignes par l'assistant s'il a un modèle (un appel, compté dans son plafond).
  Gardé dans `history/reports/`.
- **Diagnostic IA automatique.** Coché dans le panneau des réglages (Alertes › Diagnostic IA, `assistant.diagnose`,
  la ligne n'est là qu'avec un modèle) : une panne critique encore là au bout de 10 minutes, la racine seule, reçoit
  un diagnostic du modèle de l'assistant, une fois par panne, 3 par jour au plus, sans commande. Il apparaît dans la
  BOÎTE NOIRE et part aux notifications ; une alerte en sourdine n'en a pas. Fait avec les journaux (niveau
  JOURNAUX), il reste derrière le mot de passe admin, comme eux.
- **Boîte noire.** À chaque alerte qui naît, Preemdesk fige ce qu'il sait, même page fermée :
  - *Contenu de la capture* : la chaîne (hôte, invité, conteneur, services), l'heure de mesures précédente, l'état du
    conteneur (code de sortie, manque de mémoire, redémarrages, image), la fin des journaux de la racine et de ses
    voisins, ainsi que les images et sections de config modifiées dans les 7 jours ; puis la suite au rétablissement.
  - *Diagnostic* : accessible depuis BOÎTE NOIRE (carte Alertes, HISTORIQUE, tiroir d'incident). Glisser sur les tracés
    synchronise le journal. Une vingtaine de pannes courantes sont reconnues sans IA (disque plein, port pris,
    identifiants refusés, DNS, certificat…) avec les vérifications à faire ; les récurrences et heures habituelles sont
    signalées. COPIER LE DIAGNOSTIC prépare un résumé anonymisé dans le presse-papiers sans rien envoyer.
  - *Confidentialité et rétention* : les faits et tracés se lisent sur le réseau local, les journaux demandent le mot de
    passe admin (et Portainer/Docker), l'extérieur ne voit rien. Les valeurs de `.env` et secrets sont masqués avant
    écriture, et les IP/domaines/e-mails sont remplacés par des pseudonymes à la copie (à relire avant partage). Une
    capture par alerte et par 6 h, conservée jusqu'à 1 an et 20 Mo max. dans `history/incidents/`.
- **L'assistant IA, sans rien installer.** Ajoute un modèle dans Réglages › API › + AJOUTER UNE API › Modèle IA (OpenAI
  ou Anthropic) :
  - *Fournisseurs* : OpenRouter (`https://openrouter.ai/api/v1`), Gemini
    (`https://generativelanguage.googleapis.com/v1beta/openai`), Ollama (`http://ollama:11434/v1`), `llama.cpp`
    (`http://hote:8080/v1`) ou Anthropic (`https://api.anthropic.com/v1`, format Anthropic). Clé dans `.env`, bouton
    TESTER pour vérifier l'appel d'outils et l'effort de réflexion. Les abonnements web (ChatGPT, Claude…) ne suffisent
    pas : il faut une clé d'API (Gemini en propose une gratuite).
  - *Modèle local dédié (`preemdesk-assistant-3b`, sans GPU)* : un modèle bilingue FR/EN de 2 Go (`Q4_K_M`, Apache 2.0,
    affiné sur `Ministral-3-3B` pour la boîte noire et les 17 outils de Preemdesk) est disponible sur
    [Hugging Face (`Carkhass/preemdesk-assistant-3b-GGUF`)](https://huggingface.co/Carkhass/preemdesk-assistant-3b-GGUF).
    Il tourne sur un mini-PC CPU (AVX2, ≥ 4 Go RAM libre, ~15–25 s par diagnostic sur un Core i5-10500T) :
    - avec **Ollama** : `ollama run hf.co/Carkhass/preemdesk-assistant-3b-GGUF:Q4_K_M` ;
    - avec **`llama.cpp`** (recommandé sur petite RAM, en bornant `--cache-ram` car le défaut de 8 Go sature les LXC
      4–6 Go) : `llama-server -hf Carkhass/preemdesk-assistant-3b-GGUF:Q4_K_M --alias preemdesk-assistant-3b --host 0.0.0.0 --port 8080 --api-key-file /etc/llama-server/api.key --threads 4 --ctx-size 8192 --parallel 1 --cache-type-k q8_0 --cache-type-v q8_0 --cache-ram 256 --temp 0.15 --flash-attn on`
      (un `docker-compose.yml` et un `Modelfile` sont fournis dans le dépôt Hugging Face) ;
    - dans Preemdesk : Réglages › API › Modèle IA (`http://hote:8080/v1`, modèle `preemdesk-assistant-3b`, niveau `TOUT`).
  - *Dans Preemdesk* : le bouton bulle de l'en-tête ouvre le chat (réseau local + mot de passe admin). ENVOYER À L'IA
    lance une conversation ciblée depuis la boîte noire, une alerte ou la roue crantée d'une carte ; dans le shell,
    MONTRER À L'IA envoie le texte sélectionné (masqué). L'assistant est en lecture seule : ses commandes commencent par
    `$`, se lancent à la main et passent en rouge si elles sont destructrices ou lisent `.env`. `assistant.level` règle
    les données partagées et `assistant.budget` le plafond quotidien (200 000 jetons).
  - *Via Telegram ou Discord* : coche « Parler aussi à l'assistant » sur ta destination de notification (en privé sur
    Telegram ; avec un bot dédié + Message Content Intent sur Discord, réservé au propriétaire du serveur). `/new`
    démarre une nouvelle conversation. Aucun port n'a besoin d'être ouvert : Preemdesk interroge lui-même les messages
    du bot.
- **L'assistant se souvient.** Chaque conversation laisse une ligne dans son journal (`history/assistant.json`) : le
  sujet, les services touchés, ce qu'il a trouvé et proposé. Il les relit en ouvrant la suivante, celles des services
  que tu nommes d'abord. ≡ JOURNAL, au pied du chat, les montre ; EFFACER retire une ligne, TOUT EFFACER le journal
  entier (un second clic confirme). Une ligne dit ce qu'il a proposé, jamais ce qui a été fait. Une conversation
  ouverte par ENVOYER À L'IA sur une capture de la boîte noire suit sa panne : sa ligne dit si la panne a été résolue,
  et si elle s'est reproduite depuis, et l'assistant le relit la fois suivante.
- **Ce que l'assistant a dépensé.** La carte IA (bibliothèque, rubrique Outils) montre ses jetons du jour face à
  `assistant.budget` (orange à 80 %, rouge au plafond, où il se tait jusqu'à minuit), puis ceux de la semaine, du
  mois et de l'année, son niveau et son modèle. Le compte tient au redémarrage (`history/assistant-usage.json`).
- **Brancher son agent IA (MCP).** Réglages › ADMIN › ASSISTANT//MCP › CRÉER UN JETON donne l'adresse
  (`https://…/mcp`) et l'en-tête (`Authorization: Bearer …`) : tout agent qui tourne chez soi et parle MCP en HTTP
  (« Streamable HTTP ») avec un en-tête s'y branche. En ligne de commande :
  `claude mcp add --transport http preemdesk https://…/mcp --header "Authorization: Bearer …"` (Claude Code), la même
  avec `gemini` (Gemini CLI, qui marche avec un abonnement Google AI) ; le panneau les donne toutes prêtes. Dans un
  fichier de config (VS Code, Cursor, LM Studio…), l'adresse sous `url` (`httpUrl` pour Gemini CLI) et l'en-tête sous
  `headers`. Les applications web (Gemini, claude.ai, ChatGPT) appellent depuis leurs serveurs : le MCP ne leur répond
  pas, il est fermé hors du réseau local. Le jeton n'est montré qu'une fois ; REMPLACER en fait un autre, RETIRER ferme le
  MCP. L'agent lit l'état, les services, les machines, les conteneurs, la boîte noire, les notes de version des images,
  sans rien pouvoir changer. `assistant.mcp.level` dit ce qui part : `facts` (défaut), `logs` (journaux des
  conteneurs aussi), `all` (sans pseudonymes, pour un modèle chez soi) ; les secrets de `.env` sont masqués à tous les
  niveaux. `PREEMDESK_READONLY` le coupe. Preemdesk ne contrôle pas ce que l'agent fait ensuite de ses lectures.
- **Bouton d'alerte & effets** (tracé ECG, bords rouges, gyrophare, son…) : une panne critique fait apparaître un
  bouton rouge dans l'en-tête, à gauche de la loupe (`! 1 PLEX`, `! 5 PANNES`, `→2` si la panne est sur un autre desk, dont
  l'onglet porte un losange). Il ouvre la liste (`VU`, `TOUT VU`, `ALLER`) et la referme au même endroit ; `Échap` aussi.
  Rien ne bouge à son arrivée. Sur mobile, il est réduit à `! 1` et ouvre une feuille depuis le bas. Panneau Réglages,
  sujet Alertes : TESTER déclenche un incident fictif avec les effets en aperçu ; VU l'arrête. `?alerttest=1` dans
  l'adresse le lance aussi, par exemple sur un écran mural. Sur un desk en étiquettes (POULS), le tiroir des incidents
  les montre déjà : le bouton n'apparaît que s'il est replié.
- **Notifications.** Les alertes partent vers Discord, Telegram, ntfy, Gotify ou un webhook, même sans page ouverte ;
  RÉGLAGES › API ET SERVICES envoie un essai (voir [Notifications](#notifications)). Par destination, `remind: 6`
  rappelle toutes les 6 h une alerte qui dure, et `quiet: 23-7` ne laisse passer la nuit que le critique : le reste
  part au réveil, d'un seul message.
- **Notifications sans YAML.** Réglages › API ET SERVICES › NOTIFICATIONS ajoute, modifie ou retire une destination
  (Discord, Telegram, ntfy, Gotify, webhook) ; son webhook ou son jeton va dans `.env`. Voir Notifications.
- **Zabbix.** Une ou plusieurs sources `kind: zabbix` (API JSON-RPC `api_jsonrpc.php`, jeton API Bearer ou repli
  Zabbix 6.0) remontent les problèmes actifs dans la carte Alertes (filtrables par gravité minimale, maintenances et
  acquittements) avec lien direct vers `tr_events.php`, et alimentent la mesure `zabbix.problems` sur les tuiles Services.
- **Interface et alertes en anglais.** `locale: en-GB` dans le YAML (ou dans Réglages › Langue) : toute l'interface,
  les alertes, le journal et les notifications sortantes passent en anglais.

### Services

- **Filtrer par groupe.** En haut de la carte Services, choisis un groupe pour voir ses tuiles. Les groupes que
  tu as nommés ou importés ont aussi leur bouton. Sur téléphone, fais défiler la rangée. Clique à nouveau
  sur le groupe ou sur **TOUS** pour retirer le filtre.
- **Matrice des services.** À gauche de la carte Services, une case par service, une teinte de vert par gestionnaire ;
  une panne passe au rouge, une alerte à l'orange. Survoler une case nomme le service, son gestionnaire et son état.
- **Logos des services.** Devant chaque nom de la carte Services, le logo du service, redessiné aux deux couleurs du
  thème ; rouge hors ligne, orange en alerte. Rien à régler : il est reconnu au nom de la tuile (« Sonarr 4K »,
  « pve2 »), sinon à son adresse (`sonarr.example.org`) ; un service inconnu montre une puce. `icon: sonarr` sur la
  tuile le force (la liste s'affiche dans l'éditeur YAML). Les mêmes dans Flux (un symbole pour Internet, la maison, une
  machine, un VPN…), en hologramme au-dessus du bloc visé dans Topologie, dans Invités, Liens (des initiales pour un site inconnu) et les réglages. Réglages › Cartes › LOGOS DES
  SERVICES les retire partout.
- **Tailles de Services (`S` et `L`) et socles cliquables :** la roue crantée de la carte Services choisit entre
  **`S`** (registre compact en lignes) et **`L`** (tuiles uniformes par socle), ainsi que le groupement par
  gestionnaire et les conteneurs compacts. Le bandeau de titre de chaque socle (`PROXMOX`, `PORTAINER`…) est cliquable
  sur toute sa largeur pour ouvrir le gestionnaire.
- **Revérifier les services :** ↻, dans la carte Services, relance tout de suite le test de chaque service, après une
  correction, sans attendre le prochain relevé ; la carte Alertes suit. Du réseau local seulement.
- **Ce qui est surveillé :** un service est testé par son `ping`, sinon par son `href` ; `ping: false` le garde
  dans la carte sans le surveiller (un serveur de jeu qu'on allume de temps en temps).
- **Service hors ligne :** un visage aux yeux en croix, à franges rouge et cyan ; « ! » pour un service en alerte.
- **Ordre des services à la main :** le crayon, à côté de l'ordre « custom » de la carte Services.

### Machines, stockage et conteneurs

- **Vues de l'hyperviseur.** La roue crantée, à droite du titre de la carte, règle cette carte seule : les mesures (barres
  ou graphiques), le CPU (anneau, battement de cœur, oscilloscope ou lignes de crête), la RAM (anneau, niveau sur la
  dernière heure ou matrice), et les deux l'un sous l'autre. L'oscilloscope et les crêtes
  montrent chaque cœur avec Node Exporter (`docs/sondes.md`), Unraid (vérifié sur 7.4), Glances ou TrueNAS, le total seul
  sinon. La matrice détaille la RAM avec Node Exporter (cache du noyau), Unraid (vérifié sur 7.4), TrueNAS (cache ZFS) ou
  Synology ; sinon, « utilisée » et
  « libre ». Une version d'Unraid qui ne connaîtrait pas ces champs les refuse : Preemdesk le voit au premier refus et
  s'en passe, la carte reste affichée. Dans la matrice, survoler une case nomme son propriétaire : un invité, l'hôte, le
  cache du noyau ou le libre. « L'un sous l'autre » les pose chacun sur toute la largeur.
  Une carte peut garder ses vues dans le YAML (`options.cpu`, `options.ram`, `options.stacked`).
- **Une pointe de chaleur ou une vraie chauffe :** sur la carte Hyperviseur, chaque température dit aussi sa moyenne
  sur 5 min (« 54 °C · 5 min 56 °C »). L'alerte du processeur attend 2 min au-dessus de 85 °C et ne se rétablit que
  sous 75 °C (`alerts.cpuTemp`, `cpuTempMinutes`, `cpuTempClear`).
- **Les processus d'une machine (TOP) :** avec une source Glances, TOP ▸ à côté du nom de la machine sur sa carte
  Hyperviseur ouvre ses processus, triés par CPU ou par RAM, rafraîchis toutes les 3 s.
- **Une machine Linux de plus :** Node Exporter sur la machine, puis Réglages › API › Node Exporter. Elle devient
  une carte Hyperviseur, une carte Stockage et une ligne de Ressources, avec un historique jusqu'à un an
  (`docs/sondes.md`). En prime, sans rien régler : une grappe RAID dégradée, un pool ZFS en défaut ou un disque passé
  en lecture seule lève une alerte critique, et l'Hyperviseur montre l'attente disque, le débit des disques et les
  watts du processeur. Sans Node Exporter, la carte Hyperviseur lit aussi Glances (Windows et macOS compris), TrueNAS,
  Synology DSM ou une machine de Beszel.
- **Ressources :** plusieurs machines sur une carte, choisies depuis son titre ; pour Unraid, TrueNAS, Synology, Node
  Exporter et Glances, qui n'en gardent pas, Preemdesk tient lui-même un historique d'un an. Ambiance › Comètes règle
  la vitesse du trait qui parcourt les courbes, ou le retire (« aucune »).
- **Stockage, vues et disques SMART :** la roue crantée de la carte Stockage propose quatre vues (**Barres**,
  **Anneau**, **Baies**, **Colonnes**) et permet de masquer les volumes, les disques, le modèle, la température ou
  l'usure. Sous les volumes, elle liste les disques physiques (Proxmox en lecture seule, Unraid, Synology, TrueNAS ou
  Scrutiny) : un disque en défaut lève une alerte critique. Survoler un volume ou un disque affiche son infobulle
  complète avec les infos **SMART** (modèle, capacité/type, verdict SMART, température et usure SSD), même si le
  tableau des disques est masqué.
- **Sauvegardes :** la source Proxmox suffit, sans droit de plus : la carte lit les journaux des sauvegardes vzdump
  (la dernière de chaque invité, son âge et sa taille, les échecs). Une machine sans sauvegarde depuis plus de
  `alerts.backupDays` jours (8 par défaut) passe en retard et lève une alerte simple ; un invité jamais sauvegardé
  reste en gris, sans alerte. Proxmox Backup Server, en source, ajoute la vérification de chaque instantané.
- **Conteneurs :** chaque conteneur de Portainer ou de Docker, ceux en défaut en tête avec leur raison, puis les plus
  gourmands ; le CPU se lit comme `docker stats` (100 % par cœur occupé) et s'affiche au deuxième relevé ; survoler une
  ligne donne la RAM face à sa limite. Sur le réseau local, le bouton **LOGS** de chaque ligne ouvre son journal en
  direct (rafraîchi toutes les 2 s, filtre, pause, suivi, copie, secrets masqués), protégé par la session admin.
- **Mises à jour :** les images Docker en retard d'après What's Up Docker ou Cup, les plus lourdes d'abord (majeure,
  mineure, correctif). Preemdesk n'interroge pas les registres lui-même : pas de quota Docker Hub entamé.
- **Historique de l'onduleur.** Sa consommation est gardée par Preemdesk, relevée en fond même page fermée, jusqu'à
  un an : « 1 H ▾ », à côté du titre de la carte, choisit la durée de la courbe (1 h, 6 h, 24 h, 7 j, 30 j, 1 an).
- **Onduleur APC :** sans NUT, apcupsd (celui d'Unraid) alimente la même carte Onduleur, son historique et ses alertes.

### Réseau

- **Réveiller un appareil.** En mode admin, RÉVEILLER dans la fiche d'un appareil éteint (carte Réseau local) ou dans
  Réglages › MODE ADMIN lui envoie un paquet Wake-on-LAN et attend son retour. Seuls les appareils cochés, et avec
  `PREEMDESK_ACTIONS=1` (voir [Réveiller un appareil](#réveiller-un-appareil)).
- **Débit et latence.** La carte DÉBIT mesure la latence sans rien installer : deux fois par minute, Preemdesk ouvre
  une connexion vers chaque cible de `latency:` (1.1.1.1 par défaut) et garde latence, gigue et pertes. Avec
  `speedtest:`, il fait aussi un test de débit LibreSpeed (une fois par jour par défaut ; rien n'est envoyé à
  librespeed.org), et TESTER en lance un tout de suite. Le test consomme du débit : près d'1 Go sur une fibre. Qui
  a déjà Speedtest Tracker ou MySpeed le déclare comme source : la carte lit ses tests. Une cible injoignable fait
  une alerte critique ; latence au-delà de 100 ms, 5 % de pertes ou plus, débit sous la moitié de l'habitude ou test
  raté, une alerte orange.
- **Le trafic d'une interface :** INTERFACES ▾ sur la carte Débit coche une interface d'une machine Node Exporter,
  la sortie d'un nœud Proxmox ou la ligne de la Freebox. Chacune a sa ligne : reçu, envoyé, et la courbe des
  dernières heures, relevée par Preemdesk même page fermée.
- **Box.** Une source `freebox` et sa carte Box : la ligne (fibre ou ADSL, en service ou coupée), le débit reçu et
  envoyé en direct face à la capacité de l'abonnement, avec ses dix dernières minutes, les appareils connectés (liste
  au clic), le Wi-Fi par bande, la température de la box. Dans les réglages, APPAIRER demande l'accès à la box : on
  le valide d'un ✓ sur l'écran de la Freebox, puis ENREGISTRER ; le jeton va dans `.env` sans passer par le
  navigateur. Retire ensuite tous ses droits à l'app dans Freebox OS (Paramètres › Gestion des accès ›
  Applications) : lire n'en demande aucun. Ligne coupée : alerte critique. Pour la carte FLUX, `router.down` et
  `router.up` donnent le débit réel du lien Internet.
- **Routeur :** sans Freebox, la carte Box lit OPNsense, pfSense (RESTAPI v2), MikroTik (RouterOS 7+ `/rest/`), UniFi (console UniFi OS) ou OpenWrt : la ligne, son IP WAN, son débit, les
  appareils, le Wi-Fi ; une coupure lève une alerte critique. Le débit s'affiche au deuxième relevé (UniFi : tout de suite).
- **Nommer un appareil.** `devices:` dans le YAML nomme un appareil par son adresse MAC, entre guillemets
  (`'aa:bb:cc:dd:ee:01': Télé du salon`) : ce nom remplace celui de la box ou du routeur dans la liste des appareils de
  la carte Box. Sans UniFi, qui ne donne que des comptes.
- **Réseau local.** La carte RÉSEAU LOCAL dessine chaque appareil là où il se branche : un fil par port de la box ou
  d'un switch SNMP, sa couleur disant la vitesse, et une étoile par borne Wi-Fi, où un point s'éloigne du centre quand
  son signal faiblit. Le bouton FILTRES, à gauche de HORS LIGNE, coche la
  connexion (Câble, Wi-Fi) et les types d'appareils à montrer, avec TOUT AFFICHER — choix enregistrés dans ce navigateur,
  jamais dans le YAML, et appliqués aussi à l'export. Dès qu'un appareil est masqué, le bouton s'allume et donne leur
  nombre (« FILTRES · 3 ») ; en mode kiosque, ces masquages sont ignorés. Un clic ouvre la fiche : état, port ou borne, signal, débit. Une classe trop
  nombreuse pour la place se replie en un point chiffré, que DÉPLIER ouvre. Plusieurs appareils derrière un même port
  (un switch non géré) se rangent sous un plot chiffré, qui garde le débit du port : déplié quand la place le permet, un clic
  le replie ou le déplie. Le bouton HORS LIGNE ajoute à gauche la liste des appareils hors ligne, chacun ouvrant sa fiche.
  Un clic sur une borne Wi-Fi l'agrandit, pour mieux en voir les appareils ; un clic dans le vide (ou Échap) désélectionne. Les comptes des
  filtres sont ceux des appareils en ligne, sauf quand le hors ligne est affiché.
- **Réseau :** le tunnel Cloudflare, le certificat et les filtres DNS d'un coup d'œil ; AdGuard, Pi-hole et
  Technitium s'additionnent dans les mêmes chiffres.
- **Certificats & Domaines :** sans rien à configurer, chaque hôte en https que Preemdesk connaît (tuiles, sources, sites de
  Caddy d'après ses métriques, hôtes de Nginx Proxy Manager et de Traefik s'ils sont des sources), son émetteur et les jours qui lui restent, plus l'échéance RDAP des noms de domaine listés sous `domains:`. Sous 14 jours (30 jours pour un domaine), le renouvellement
  est à surveiller : alerte ; expiré : alerte critique. « non reconnu » : une autorité à soi ou un auto-signé, sans alerte.
- **Disponibilité :** chaque sonde d'Uptime Kuma (clé d'API, Settings › API Keys) ou de Gatus, son état et son temps
  de réponse ; une sonde en panne lève une alerte et passe la tuile de sa source en orange.
- **Sécurité :** les adresses que CrowdSec bannit chez toi, les plus récentes d'abord, avec leur scénario et le temps
  qui leur reste, et en tête les scénarios qui frappent le plus. Une clé de bouncer suffit, en lecture seule.
- **Accès distant :** les appareils de Tailscale, Headscale ou WireGuard (`wgeasy` : wg-easy 13 ou 14,
  pas la v15, dont l'API a changé), en ligne d'abord, puis les derniers vus. Une clé qui
  expire dans moins de 7 jours lève une alerte : l'appareil sortirait du réseau sans prévenir.
- **Hyperviseurs & Stockage étendus :** outre Proxmox/Unraid/TrueNAS/Synology/Node Exporter/Glances/Beszel, Preemdesk prend en charge **Incus / LXD** et **XCP-ng (Xen Orchestra)** dans Hyperviseur/Invités/Stockage, les sauvegardes hors Proxmox (**Backrest/Restic**, **Kopia**, **Borgmatic**, **Duplicati**) unifiées dans **Sauvegardes**, la carte **Fichiers & Sync** (**Syncthing**, **MinIO / Garage S3**), la carte **Automatisations & CI** (**GitLab CI**, **Woodpecker CI**, **n8n**), l'onglet **Local** d'**IA** (**Ollama / Open WebUI**), **KVM // IP** (**PiKVM**, **JetKVM / NanoKVM**, avec actions ATX en mode admin + `PREEMDESK_ACTIONS=1`, chacune confirmée par un second bouton) et **Impression 3D** (**Bambu Lab** via MQTT TLS 8883, **Klipper / Moonraker**, **OctoPrint**).
- **Topologie 3D lisible, Plan 2D & Export.** Les liens sont des pistes de circuit imprimé animées, routées autour des blocs avec zones
  nommées au sol et cartouches d'étiquettes sombres. Tout reste illuminé par défaut ; survoler un module (ou le
  verrouiller d'un clic) isole ses pistes et ses voisins, et sa fiche `DATA` en biais liste hôte, invités et connexions
  cliquables ; un clic dans le vide relâche. Glisser au clic gauche ou au clic droit fait pivoter la scène en 3D, et la
  molette ou les boutons loupe (`−` / `%` / `+`, 72 % à 165 %) règlent le zoom. L'onglet **`PLAN 2D`** met
  tout à plat : le réseau en haut, un bloc par hôte avec ses invités dedans, le stockage et le réseau local (`+ LAN`).
  La carte n'en montre que ce qui s'y lit, pannes d'abord ; le bouton plein écran, en bas à droite, donne le plan
  complet. Les conteneurs Docker y sont des logos chez leur machine : leur nom sort au survol, ou au clavier avec Tab puis
  les flèches. Un lien épais porte la vitesse de son câble ; fin, elle n'a pas été lue. Survoler une machine ne laisse que ses liens, chacun dans son couloir avec
  son débit ; un clic la garde isolée et ouvre sa fiche. Au repos, un point marque un branchement, un croisement sans point n'en est pas un. Molette,
  pincement ou `−` / `+` zooment sous le pointeur, glisser déplace, le bouton `%` revient à la taille d'origine ; au
  clavier, Tab, Entrée, puis Échap pour relâcher et fermer.
- **Exporter un schéma.** Le bouton **`EXPORT`**, à côté des onglets `3D ISO` et `PLAN 2D` et sur la carte Réseau local,
  donne le schéma complet, même depuis une petite carte zoomée, en SVG autonome ou en PNG 2×. **Anonymiser** remplace
  les noms, adresses, numéros de VM, volumes, services et textes écrits à la main, et garde les rôles, les états et les
  mesures ; un même objet garde son faux nom d'un export à l'autre tant que la page reste ouverte.
- **Détecter la topologie.** En mode édition, DÉTECTER propose
  d'ajouter au graphe ce que les sources connaissent et que le YAML ne décrit pas. Chaque Proxmox déclaré a son
  plateau, ses invités dessus ; ceux d'un second portent le nom de sa source (`pve-garage/205`).
- **Flux PCB 45° et zoom.** Toutes les vues de FLUX (*Accès, Entrant, Sortant, Stockage, Maison, Tout*) routent les
  échanges en pistes orthogonales à 45° avec hôtes repliables en cartes macro (`DÉPLIER` / `REPLIER`) et verrouillage
  du chemin amont/aval au clic. Le bouton ▸ d'une machine (au survol) déploie ses services et leur débit : par Caddy
  pour ce qui est exposé, sinon le trafic de chaque conteneur. ◂ ou Échap le referme. Sur une carte large, le chemin
  jusqu'à la machine reste affiché. Plusieurs machines s'ouvrent à la fois, chacune face à ses services ; un clic dans
  le vide relâche le bloc choisi.

### Médias

- **Lecture en cours, tous lecteurs confondus :** Plex (par Tautulli ou directement), Jellyfin, Emby, Silo, la musique
  de Navidrome et les livres audio d'Audiobookshelf dans la même carte ; le nom de chaque source y mène à elle. Un flux
  prend la grande affiche, plusieurs passent en lignes, puis « +N » ; sans lecture, la carte montre les derniers
  flux et ce qui arrive.
- **Brancher Silo :** son adresse à lui (`http://<hôte>:8090`, ou `http://silo:8080` par nom de conteneur), pas celle de
  son port pour les applis Jellyfin, et une clé d'API limitée au droit `admin:monitor:read`. Une lecture en pause dont
  l'appareil s'est coupé peut rester affichée jusqu'à 30 min : c'est Silo qui la garde ouverte.
- **Téléchargements :** qBittorrent, Transmission, Deluge, SABnzbd ou NZBGet dans la même carte : en cours, bloqués,
  derniers terminés. Un torrent bloqué depuis plus de `alerts.stalledTorrentDays` jours lève une alerte. Depuis la
  carte, on choisit combien de terminés elle montre et les catégories qu'elle écarte (celle de cross-seed, par exemple).
- **Indexeurs :** chaque indexeur de Prowlarr, ceux en échec en tête (le survol dit quand Prowlarr réessaie), puis
  ceux qui ont le plus servi sur 7 jours. Un indexeur en échec depuis dix minutes lève une alerte et passe la tuile
  de Prowlarr en orange ; un échec isolé, non.
- **À venir :** les sorties de Sonarr, Radarr et Lidarr jour par jour, et tes agendas iCal (Google, Nextcloud…) :
  une source `ical` par agenda, son adresse secrète dans `.env`.
- **Calendrier au mois.** La carte Calendrier passe de 14 J à MOIS par le menu à côté de son étiquette (choix gardé par le
  navigateur) : un calendrier avec un point par sortie, de la couleur de son genre ; un clic sur un jour liste ses
  sorties dessous. ‹ et › vont du mois dernier aux deux mois suivants.
- **Ouvrir une demande :** sur la carte Demandes, un titre ouvre sa fiche dans Seerr (approuver, refuser, voir l'avancée).
- **Photos :** Immich ajoute sa case aux compteurs (photos, vidéos, place). Ses statistiques sont réservées aux
  administrateurs : une clé d'API d'un administrateur, avec la seule permission `server.statistics`.
- **Nextcloud et Paperless :** leurs cases dans les compteurs (fichiers, actifs du jour, place libre ; documents et ceux
  à trier). Pour Nextcloud, le jeton de serverinfo suffit, sans compte administrateur.

### Caméras

- **Caméras en direct :** le menu « 10 S ▾ » de la carte Caméras règle sa cadence : LIVE (le flux de Frigate, relayé par
  Preemdesk tant que la carte est à l'écran), puis une image toutes les 1, 5, 10 ou 30 s, 1 ou 5 min. Avec go2rtc dans
  Frigate (section `go2rtc.streams`), LIVE est le vrai flux de la caméra, à sa cadence ; nommer un sous-flux
  `<caméra>_sub` le réserve aux vignettes. Sans go2rtc, le MJPEG de Frigate, plus saccadé.
- **Caméra en grand :** un clic sur une caméra l'agrandit, avec son flux principal en direct, ses dernières détections et
  OUVRIR FRIGATE. Échap ou un clic à côté la referme. Un clic sur une détection montre son instantané en grand ;
  ▶ CLIP rejoue la séquence, ← DIRECT revient au direct.
- **Revoir les dernières 24 h d'une caméra :** sous l'image agrandie, une frise : en gris ce que Frigate a enregistré,
  en rouge ses alertes, dans la couleur de la caméra ses détections. Un clic revoit l'alerte la plus proche (avec 5 s
  avant et après) ou une minute de l'enregistrement ; ◀ et ▶ passent d'une alerte à l'autre, ← DIRECT revient au
  direct. Le survol donne l'heure et ce qui a été vu. Une alerte toute récente peut ne pas être encore enregistrée.
- **Plusieurs cartes Caméras sur un même Frigate :** CAMÉRAS ▾ choisit les caméras de chaque carte ; une carte qui n'en
  nomme aucune montre le reste, et une caméra n'est jamais deux fois sur un desk.
- **Piloter une caméra (PTZ) :** cocher « Piloter les caméras » dans la fiche Frigate (Réglages › API). Une caméra qui a le
  PTZ dans Frigate (ONVIF) montre alors une croix dans sa lightbox (garder appuyé tourne, lâcher arrête) et ses positions
  enregistrées en boutons. Du réseau local seulement ; sur le port 8971, le compte Frigate doit avoir le droit de piloter.
- **Frigate protégé par un mot de passe :** sa source accepte des identifiants (`utilisateur!motdepasse`, rôle viewer
  de préférence) pour son port authentifié, 8971, et « certificat auto-signé » s'il le faut ; Preemdesk ouvre une
  session et la rouvre quand elle expire. Sans identifiants, le port interne 5000 reste lu sans connexion.

### Maison, infos et outils

- **Maison.** Une source `homeassistant` et sa carte MAISON : sans rien régler, le résumé de toute la maison (lumières
  allumées, portes et fenêtres ouvertes, capteurs de mouvement actifs, présents) ; un clic sur une ligne en donne la
  liste. ENTITÉS ▾, à côté du titre, choisit les entités à suivre (recherche, une case par entité) et l'écrit dans
  `options.entities` ; chacune est lue selon son type, avec la courbe de ses 24 dernières heures pour un capteur
  chiffré. Alertes : un détecteur de fumée, de gaz, de monoxyde ou de fuite choisi qui se déclenche est critique ; un
  seuil par entité dans le YAML (`alert: { above: 28 }`, `{ below: 15 }`, `{ open: 30 }` pour une porte ouverte
  depuis 30 min), orange par défaut ou `severity: critical`. ENTITÉS ▾ règle ces seuils depuis la carte : à côté
  de la case de chaque entité, une case ALARME, ses seuils dessous ; la même case coupe l'alerte d'un détecteur
  (`alert: false`), et cocher l'alarme d'une entité l'ajoute à la carte. Celles de la carte sont en tête du menu,
  sous SUR LA CARTE : leurs alarmes se règlent sans les chercher. Un seul VALIDER écrit le tout. En lecture seule : crée le jeton sur un utilisateur Home
  Assistant dédié, non administrateur.
- **Météo.** Une source `weather` (une ville, sans clé : Open-Meteo) et sa carte MÉTÉO, qui montre le temps qu'il fait,
  puis les prochaines heures, puis 5 jours, selon la place qu'on lui donne. Le réglage « Météo sous l'horloge » la met
  à côté de la date.
- **Culture.** Une source `facts` (sans clé) et sa carte CULTURE : les anecdotes « Le saviez-vous » de Wikipédia, et ce qui
  s'est passé à la même date, une année à la fois. Survoler la carte la retient ; SUIVANT ou une année en choisit une
  autre. Sa roue crantée garde l'un des deux genres.
- **Galerie.** Une source `gallery` et sa carte GALERIE, une image par minute : une recherche Wallhaven, l'image
  astronomique du jour de la NASA, un dossier d'images du serveur, ou un album Immich. Une image qui a un texte
  s'affiche à côté de lui, si la carte a la place. La roue crantée de la carte (ou le nom dans son titre) change
  de galerie : Wallhaven et la NASA y sont toujours, les autres sont tes sources (`photos: { kind: gallery, from: folder }`). Tes photos (dossier, Immich) ne se montrent que sur le réseau local.
- **Liens.** Des favoris rangés par groupe (`bookmarks`) dans une carte LIENS : en petit, le logo d'un service
  reconnu, sinon des initiales ; les noms en grand. La recherche de l'en-tête les trouve, et Entrée ouvre le premier service, ou à défaut le premier lien.
- **Fil d'actualité.** Le bandeau NET//FEED lit les flux RSS ou Atom de `feeds:` (le nom de chacun devant ses titres),
  une info à la fois ; le survol la garde, un clic ouvre l'article. Le réglage « Rythme du bandeau » règle le temps de
  chaque info. Sans flux, il montre l'état du homelab. Un fichier de phrases maison (`{ name: CHOOM, file: choom.txt }`,
  une phrase par ligne, à côté de la config) en glisse une au hasard toutes les cinq infos (`every`) ; une ligne
  `[SYS//NET] texte` s'affiche sous ce nom. Pendant une alerte critique, les phrases se taisent.
- **Lecteur de flux :** Miniflux ou FreshRSS ajoutent leurs non-lus au bandeau NET//FEED, avec les flux de `feeds:`.
- **Notes en Markdown**, éditées dans la carte, dans un dossier à soi (un coffre Obsidian, par exemple : `notes.dir`,
  voir [Monter un coffre Obsidian](#monter-un-coffre-obsidian)).
  Une note modifiée ailleurs entre-temps n'est jamais écrasée sans le dire.
- **Carte Page.** Une page web dans une carte (un panneau Grafana en « d-solo », une page de statut) : sa roue crantée
  prend l'adresse et un titre ; OUVRIR ↗ l'ouvre dans un onglet. Autant de cartes Page qu'on veut par desk. Le service
  doit accepter d'être intégré (`X-Frame-Options`, `frame-ancestors`), et une page en http ne s'ouvre pas dans
  Preemdesk en https.
- **Carte générée :** pour un service sans carte, une source `kind: api` (son adresse JSON, son en-tête d'authentification)
  et une carte API. Sa roue crantée, CHAMPS, montre l'arbre de la réponse (mot de passe admin) : on coche les champs,
  on les renomme, on choisit leur format, en chiffres ou en liste d'un tableau. Seuls ces champs partent au navigateur.
  ALERTE, dans la même fenêtre : un champ, une comparaison, une valeur (`providers > 0`) ; remplie, la carte passe
  EN DÉFAUT, le champ en orange, une alerte part à la gravité de la source et marque sa tuile. Des modèles (Gitea ou
  Forgejo, Bazarr, Healthchecks, Syncthing) : à l'ajout de la source, ils remplissent l'adresse et l'en-tête ; dans
  CHAMPS › MODÈLE, ils cochent les champs et l'alerte.
- **GitHub (carte GIT).** Source `github` sur `api.github.com` avec la liste de tes dépôts (`propriétaire/nom`) et un
  jeton fin en lecture seule facultatif dans `.env` (`GITHUB_TOKEN`) : droits `Metadata`, `Contents`, `Actions` et
  `Pull requests` (plus `Administration : read` facultatif pour le trafic 14 jours ; sans lui, le trafic se masque
  discrètement). Dès 2 dépôts affichés, la carte grande ou étroite s'ouvre en vue d'ensemble (`AUTO` : **Tuiles** de 2
  à 6 dépôts, **Tableau** avec bandeau « À traiter » à partir de 7 ; choix `AUTO / TUILES / TABLEAU / DÉTAIL` dans la
  roue crantée, écrit dans `options.view`, avec blocs masquables propres à chaque vue). Cliquer ou valider au clavier sur
  un dépôt ouvre son détail dans la même carte, avec le retour « ← TOUS LES DÉPÔTS » à l'endroit du clic (`Échap` ferme
  et rend le focus au dépôt quitté). En détail, la carte place le dépôt et son activité en haut à gauche, mesure les
  vraies hauteurs des lignes en `rem`, affiche la dernière version stable (ou la dernière pré-version signalée
  « pré-version », jamais les brouillons) ainsi que le titre du commit ou de la PR sur chaque action. L'activité 12
  semaines est étalée 1×/h (2 dépôts toutes les 4 s au premier chargement avec jeton) ; avec jeton, les conflits des 3
  PR ouvertes les plus récentes de chaque dépôt sont vérifiés toutes les 15 min dès la vue d'ensemble (infobulle
  « conflits non vérifiés » sans jeton ou au-delà des 3) ; trafic, détail des 5 PR les plus récentes et actions par PR
  ne sont lus que pour le dépôt ouvert, relu au rythme de la carte. Sans jeton (60 req/h), le budget reste plafonné à
  48 req/h activité comprise (l'activité cède la place si le budget manque, jamais les commits ni l'état de `main`). Depuis l'extérieur (`zone=outside`), les dépôts
  privés (ou de visibilité inconnue) n'existent pas, ne déclenchent aucune lecture supplémentaire et le trafic ne part
  jamais.

### Sécurité et accès

- **Aucune clé au navigateur.** Toutes les API sont appelées par le serveur ; la page de réglages dit seulement si une clé
  est définie, jamais sa valeur.
- **Accès à la page.** Un mot de passe pour toute la page, l'en-tête d'un proxy d'authentification (Cloudflare Access,
  Authelia), ou les deux ; l'extérieur seulement, ou tout le monde (voir [Accès à la page](#accès-à-la-page)). Après
  la connexion, on revient sur la page demandée, desk compris.
- **Zones : réseau local et extérieur.** Une seule installation, deux visages : tout depuis chez soi, un simple
  affichage depuis l'extérieur (voir [Zones](#zones--réseau-local-et-extérieur)). `?zone=outside` montre la page comme
  l'extérieur la voit, `?zone=lan` revient. Le mot « extérieur » de l'en-tête mène à `/settings`, qui dit pourquoi :
  l'adresse vue et la règle appliquée.
- **Mode admin :** un seul UNLOCK, avec le mot de passe admin, ouvre le terminal et l'assistant, depuis Réglages › MODE
  ADMIN, le LOCKED du terminal ou la bulle de l'assistant. Le badge ADMIN de l'en-tête le rappelle ; un clic dessus
  (LOCK) referme tout, comme 15 minutes sans rien faire.
- **Terminal :** le journal en direct devient, après UNLOCK et le mot de passe admin, le shell de Preemdesk ; tes
  machines connues y sont à un clic, la commande collée sans être lancée. Fermé, son LOCKED dit pourquoi : pas de mot
  de passe, lecture seule, ou visite de l'extérieur (voir [Le terminal](#le-terminal)). Maj+Échap sort du shell vers
  LOCK (Tab reste au shell) ; au doigt, une barre de touches (CTRL, ÉCHAP, TAB, flèches) suit l'écran. Le menu
  SOURCES de la carte retire du journal les sources trop bavardes (ping, Frigate…).

## Installer avec Docker

L'image ne contient rien de propre à une installation. Tout vit dans le dossier monté en `/data` :

| Dans `/data` | Ce que c'est |
|---|---|
| `preemdesk.yaml` | La config. Absente, Preemdesk en écrit une vierge au premier lancement (**PULSE** et un **DESK** vide, sans données d'exemple) ; chaque clé est décrite dans `config/preemdesk.example.yaml` |
| `.env` | Les secrets : clés d'API, mots de passe |
| `notes/` | Les notes de la carte Notes (ou un autre dossier, `notes.dir`) |
| `wallpapers/` | Les fonds ajoutés depuis les réglages |
| `history/` | L'historique que Preemdesk garde lui-même, et les captures de la boîte noire (`incidents/`) |
| `home/` | Le dossier personnel du shell du terminal : clés SSH, `known_hosts`, historique |

Le dossier doit être inscriptible par l'utilisateur 1000 du conteneur : `chown -R 1000:1000 data`.

L'image existe sous quatre noms : `0.9.0`, une version précise ; `0.9`, la dernière correction de cette version ;
`latest`, la dernière version publiée ; `edge`, le dernier état de la branche principale, à chaque push, qui peut casser.
Les versions existent pour amd64 et arm64 (Raspberry Pi 4 et 5, en 64 bits), `edge` pour amd64 seulement. Une
préversion (`0.10.0-beta.1`) ne déplace ni `0.10` ni `latest` : ne la prend que qui la demande. Ce qui change d'une
version à l'autre est dans `CHANGELOG.md`.

Au démarrage, le journal du conteneur dit la version et le commit qui tournent, la config lue et son nombre de
sources : la première ligne à regarder après une mise à jour.

Les erreurs du navigateur y arrivent aussi, en `[navigateur] …` : le message, le haut de la pile, le desk, et
« page d'une version antérieure » quand l'onglet date d'avant une mise à jour (Ctrl+Maj+R la répare). Ni adresse
complète, ni données des cartes. Pour signaler un problème, `docker logs` suffit.

Derrière Caddy, `encode zstd gzip` dans le bloc du site compresse les pages et les données envoyées au navigateur :
utile de l'extérieur, sur une connexion mobile. Preemdesk ne compresse pas lui-même.

### Joindre les services par leur nom

Derrière un reverse proxy, les conteneurs n'ont pas besoin de publier leurs ports. Branche Preemdesk sur leur réseau
Docker (`networks:` dans le compose) et donne à chaque source le nom de son conteneur et son port interne :
`url: http://sonarr:8989`, `ping: http://seerr:5055`. Un service qui passe par un tunnel VPN se joint par le nom du
tunnel (`http://gluetun:9696`).

- Le navigateur, lui, ne connaît pas ces noms : garde un `href` public par source (`href: https://sonarr.example.org`)
  pour ses liens.

### Monter un coffre Obsidian

Preemdesk n'a besoin ni d'un conteneur Obsidian ni d'API : la carte Notes lit et écrit directement des fichiers
Markdown ordinaires (`.md`). Monte le dossier de ton coffre dans le conteneur (ou en `:ro` pour la lecture seule) :

```yaml
services:
  preemdesk:
    volumes:
      - ./data:/data
      - /chemin/vers/ton/coffre:/data/obsidian
```

Puis indique ce dossier dans `preemdesk.yaml` (un chemin relatif part du dossier de `preemdesk.yaml` ; par défaut,
`notes/`). Chaque carte Notes choisit ensuite son fichier (par défaut `notes.md`, sous-dossiers acceptés) :

```yaml
notes:
  dir: /data/obsidian
```

Exemple pour pointer vers `Projets/Homelab.md` dans une carte Notes : règle `file: Projets/Homelab.md` dans ses
options.

- **Droits :** le conteneur tourne sous l'utilisateur `node` (UID/GID `1000`). Pour modifier tes notes depuis Preemdesk,
  ce compte doit avoir le droit d'écriture sur le dossier monté.
- **Synchro :** si ton coffre vit sur un autre poste ou sur téléphone, synchronise ce dossier côté serveur avec
  Syncthing, Git, Nextcloud ou Obsidian Sync.
- **Périmètre :** seuls les fichiers `.md` nommés par une carte Notes (plus `notes.md`) sont lus ou écrits ; le reste du
  coffre reste intact, et les liens symboliques qui sortent du dossier sont refusés. Une note est limitée à
  200 000 caractères.
- **Compatibilité et sécurité :** l'en-tête YAML (`---`) est masqué à l'affichage, les liens `[[Page]]` et
  `[[Page|alias]]` sont rendus lisiblement, et les cases `- [ ]` se cochent directement. L'enregistrement passe par un
  fichier temporaire caché (`.nom.tmp`) ignoré par Obsidian et les outils de synchro ; si le fichier a changé entre-temps
  dans Obsidian, Preemdesk signale le conflit avant d'écraser.
- Joint ainsi, Portainer ne dit plus l'IP de l'hôte Docker. Preemdesk la retrouve par le nom de l'hôte, que Docker
  donne, parmi les invités de Proxmox : un LXC ou une VM porte par défaut le nom de son invité. Sans Proxmox, les
  services restent rangés sous Portainer, mais le bouton SSH de l'hôte Docker disparaît.
- Les adresses par IP et port publié marchent toujours, et les deux façons peuvent se mêler.

### Ouvrir les services dans la page

Le navigateur intégré et la carte Page affichent un service dans une iframe : le service doit accepter d'être intégré
par l'adresse de Preemdesk. Avec Caddy, un snippet commun, importé dans le `reverse_proxy` de chaque service :

```
(iframe) {
	# L'en-tête du service, s'il en envoie un, refuserait l'intégration.
	header_down -X-Frame-Options
	header_down Content-Security-Policy "frame-ancestors 'self' https://preemdesk.example.org"
}

sonarr.example.org {
	reverse_proxy sonarr:8989 {
		import iframe
		# Sonarr, Radarr, Lidarr, Prowlarr redirigent vers leur page de connexion en http : bloqué dans une
		# page en https, l'iframe resterait noire.
		header_down Location ^http:// https://
	}
}
```

- `frame-ancestors` nomme l'adresse exacte où l'on ouvre Preemdesk : ouvert sous un autre nom, ou par son IP, les
  services refusent (« … a refusé de se connecter »).
- Un service qui envoie sa propre `Content-Security-Policy` complète (Calibre-Web) la perd ici : y recopier ses autres
  règles, ou laisser ce service dans un onglet (`frame: false` sur sa tuile).
- Certains services refusent d'eux-mêmes : Home Assistant demande `use_x_frame_options: false` dans la section `http:`
  de sa configuration. qBittorrent s'ouvre toujours dans un onglet : son interface reste vide dans une iframe.
- Une page en http ne s'ouvre pas dans Preemdesk servi en https : chaque source garde un `href` en https.

### Docker sans Portainer

La source `docker` lit les conteneurs par le socket de Docker. Deux façons de le donner :

- **Un proxy de socket**, recommandé : il ne laisse passer que la lecture qu'on lui permet.

  ```yaml
  socket-proxy:
    image: tecnativa/docker-socket-proxy
    environment: { CONTAINERS: 1, INFO: 1 }
    volumes: ['/var/run/docker.sock:/var/run/docker.sock:ro']
  ```

  puis `docker: { url: http://socket-proxy:2375 }`, sur le même réseau que Preemdesk.
- **Le socket lui-même**, monté en lecture seule (`/var/run/docker.sock:/var/run/docker.sock:ro`), avec `group_add`
  au groupe du socket (`stat -c %g /var/run/docker.sock` sur l'hôte), puis `docker: {}`. Attention : `:ro` empêche
  d'effacer le fichier, pas d'envoyer des ordres à Docker. Qui lit le socket commande Docker, donc l'hôte.

Les étiquettes d'un conteneur lui donnent sa tuile :

```yaml
labels:
  preemdesk.name: Sonarr
  preemdesk.href: https://sonarr.example.org
  preemdesk.group: Médias
  preemdesk.icon: sonarr
  preemdesk.meta: Séries TV
  preemdesk.severity: warning
  preemdesk.frame: "true"
  preemdesk.api: sonarr
  preemdesk.api.url: http://sonarr:8989
```

### Secrets : variables du conteneur et `.env`

Les clés d'API vivent dans `data/.env`, et Preemdesk les y écrit lui-même : quand on enregistre une clé dans
Réglages › API, il crée le fichier s'il manque, lisible par son seul propriétaire. Rien à importer.

**Le mot de passe admin.** Un seul, pour les réglages et le terminal (qui le redemande à chaque déverrouillage). Rien
à poser avant le premier lancement : le journal du conteneur (`docker logs preemdesk`, ou les journaux de la pile
dans Portainer) donne une ligne « premier lancement … code ABCD-EFGH ». On ouvre `/settings` depuis le réseau local,
on recopie le code, on choisit le mot de passe : Preemdesk n'en garde que l'empreinte (scrypt), dans `.env`
(`PREEMDESK_PASSWORD_HASH`). Un `.env` volé ne le révèle pas. Le code change à chaque démarrage et ne sert qu'une
fois. Réglages › ADMIN le change ensuite, en redonnant l'actuel ; les autres sessions et le terminal se referment.

Comme avant, il peut aussi se poser en clair, en variable du conteneur : dans `docker-compose.yml`, ou dans les
variables d'environnement de la pile Portainer, puis on redéploie. Il l'emporte alors sur l'empreinte, et ne se
change plus que là.

```yaml
environment:
  PREEMDESK_PASSWORD: ${PREEMDESK_PASSWORD:-}
  PREEMDESK_AUTH_PASSWORD: ${PREEMDESK_AUTH_PASSWORD:-}
```

Hors Docker (en dev, en Node seul), une ligne dans `.env` fait la même chose : `PREEMDESK_PASSWORD=…`. Une variable
du conteneur l'emporte sur `.env`, et une clé passée ainsi ne se change plus depuis les réglages ; vide, elle ne compte
pas.

| Variable | Rôle |
|---|---|
| `PREEMDESK_PASSWORD` | Mot de passe admin en clair (réglages et terminal), qui l'emporte sur l'empreinte (vérifié en mémoire via `scrypt`). Sans lui, le premier lancement le crée dans `/settings`. |
| `PREEMDESK_PASSWORD_HASH` | Empreinte `scrypt` du mot de passe admin, écrite dans `.env` par le premier lancement ou Réglages › ADMIN (générable aussi via `npm run hash-password`). |
| `PREEMDESK_AUTH_PASSWORD_HASH` | Empreinte `scrypt` du mot de passe de page, écrite dans `.env` par Réglages › ADMIN ou générée via `npm run hash-password` (sans `$`, compatible Docker Compose et `*_FILE`). |
| `PREEMDESK_AUTH_PASSWORD` | Mot de passe de page en clair (l'emporte sur `_HASH`, vérifié en mémoire via `scrypt`). Sans l'un ni l'autre, la page reste ouverte (voir [Accès à la page](#accès-à-la-page)). |
| `PREEMDESK_READONLY=1` | Coupe toute écriture depuis l'interface, et le terminal. |
| `PREEMDESK_ACTIONS=1` | Permet les actions du mode admin (voir [Réveiller un appareil](#réveiller-un-appareil)). Sans elle, aucune. |
| `PREEMDESK_TERMINAL=off` | Retire le shell : la carte Terminal n'est plus qu'un journal, sans LOCKED. Pour qui ne veut pas d'un shell qui donne les clés SSH de `/data/home`. |
| `NOM_FILE=/run/secrets/nom` | Lit `NOM` dans un fichier (secrets Docker, Vault, SOPS), sans le saut de ligne final : `PREEMDESK_PASSWORD_FILE`, ou n'importe quelle clé référencée dans le YAML. Variable du conteneur seulement, jamais dans `.env` ; `NOM` posé l'emporte ; lu au démarrage. |
| `NODE_EXTRA_CA_CERTS=/data/ca.pem` | Une autorité de certification à soi : le serveur la reconnaît alors, comme ton navigateur, et ses services s'ouvrent dans la page. |
| `PREEMDESK_CSP=off` | Retire la CSP des pages, si ton proxy y injecte des scripts qu'elle bloque (voir [CSP](#csp--ce-que-la-page-peut-charger)). |
| `TZ=Europe/Paris` | Le fuseau des journaux du conteneur (`docker logs`). La page n'en dépend pas : elle affiche chaque heure dans le fuseau du navigateur. |

`/api/health` répond `{ status, uptime, config }` : `ok`, ou `degraded` quand le YAML a des erreurs (la dernière
version valide reste en service). Le HEALTHCHECK de l'image l'interroge, un Uptime Kuma aussi ; il reste ouvert sans
mot de passe, et ne donne la version et le commit qu'au réseau local.

`/metrics` donne à un Prometheus ce que Preemdesk sait, du réseau local seulement : `preemdesk_service_up` et
`preemdesk_service_latency_seconds` par service (étiquettes `name`, `group`), `preemdesk_alerts` par gravité (hors
sourdine), `preemdesk_alerts_muted`, `preemdesk_config_errors`. Il lit le cache des cartes : un relevé fréquent
n'interroge pas plus les services. En démo, seules les lignes de Preemdesk.

```yaml
# prometheus.yml
scrape_configs:
  - job_name: preemdesk
    static_configs:
      - targets: ['preemdesk:3000']
```

## Un panel sur un mini-écran

Un panel (`/panel/<id>`) s'affiche dans n'importe quel navigateur en plein écran. Il relit ses données tout seul, suit
les changements du YAML et fait tourner ses pages : il suffit d'un appareil qui ouvre son adresse au démarrage. Règle
d'abord, dans `/panels`, la taille du panel sur celle de l'écran.

### Raspberry Pi OS

Le [tutoriel kiosque de Raspberry Pi](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/)
lance Chromium à l'ouverture du bureau, depuis `~/.config/labwc/autostart` (Raspberry Pi OS avec bureau ; Chromium
demande un Pi 3 ou plus récent, avec 1 Go de RAM). Une seule ligne, avec l'adresse de ton panel :

```sh
chromium http://preemdesk.example.org/panel/rack --kiosk --noerrdialogs --disable-infobars --no-first-run --enable-features=OverlayScrollbar --start-maximized &
```

- **Connexion automatique :** ce fichier n'est lu qu'une fois le bureau ouvert. `sudo raspi-config` › System Options ›
  Boot / Auto Login › Desktop Autologin, puis redémarre.
- **Mise en veille :** `sudo raspi-config` › Display Options › Screen Blanking › No. Sous labwc, ce réglage ne suffirait
  pas toujours : vérifie que l'écran reste allumé après une heure sans y toucher.
- **Trousseau :** si Chromium demande au démarrage le mot de passe d'un trousseau (« keyring »), l'écran reste bloqué
  sans clavier. Ajouter `--password-store=basic` à la ligne l'évite le plus souvent.
- **Anciens guides :** ceux qui passent par `wayfire.ini` ou l'autostart de LXDE ne marchent plus, Raspberry Pi OS
  lance maintenant labwc.
- **Écran en portrait :** certains écrans larges démarrent en portrait (le 7,9" de Waveshare, `400×1280`) ; fais-les
  pivoter dans les réglages d'affichage du Pi, ou pose un panel `400×1280`.

### FullPageOS et DietPi

- **[FullPageOS](https://github.com/guysoft/FullPageOS)** est une image pour Raspberry Pi (Pi 2 ou plus récent) qui
  n'affiche qu'une page web en plein écran. Flashe-la avec Raspberry Pi Imager, puis écris l'adresse du panel dans
  `fullpageos.txt`, sur la partition de démarrage (`/boot/firmware/` sur les versions récentes). Change le mot de passe
  par défaut de l'utilisateur `pi`.
- **DietPi :** choisis Chromium dans `dietpi-autostart`, puis l'adresse dans `dietpi-config` ou dans `/boot/dietpi.txt`
  (`SOFTWARE_CHROMIUM_AUTOSTART_URL`).

### Tablette

- **Android :** une appli de kiosque ouvre l'adresse en plein écran et empêche d'en sortir. Fully Kiosk Browser est la
  plus répandue ; la piloter depuis Home Assistant demande sa licence Fully Plus.
- **iPad :** l'accès guidé (Réglages › Accessibilité › Accès guidé, avec un code) verrouille l'iPad sur Safari ouvert
  sur le panel ; un triple clic sur le bouton latéral (ou principal) le lance. La barre d'adresse reste visible.

### Accès

Du réseau local, un panel s'ouvre sans mot de passe. Avec `auth.zones: all` (voir « Accès à la page »), connecte-toi une
fois avec un clavier : la session dure 30 jours et un écran qui reste allumé la prolonge tout seul.

## Notifications

Une veille de fond relève les alertes toutes les minutes, page ouverte ou non, et envoie ce qui a changé : une alerte
qui naît, qui s'aggrave (d'alerte à critique) ou qui se rétablit (« rétabli après 12 min »). Elle reprend les règles de
la carte Alertes : gravités, une panne une alerte, et un service qui clignote ne part qu'une fois confirmé. Plusieurs
changements à la fois partent dans un seul message. Ce qui est parti est retenu dans `notify-state.json`, à côté de la
config : un redémarrage ne renvoie pas les alertes en cours.

**Depuis les réglages.** Réglages › API ET SERVICES › NOTIFICATIONS : + AJOUTER UNE DESTINATION, le service, puis
ses champs ; MODIFIER pour une destination existante. Le webhook ou le jeton part dans `.env` (`NOTIFY_DISCORD_URL`…)
et n'en revient jamais : laissé vide, il reste tel qu'enregistré. ENVOYER UN ESSAI vérifie qu'elle arrive.

**Sourdine.** Pendant une maintenance, la carte Alertes coupe le bruit : la cloche d'une ligne met cette alerte en
sourdine, SOURDINE ▾ dans son titre les coupe toutes, pour 30 min, 1 h, 4 h ou jusqu'à demain 8 h. Une alerte en
sourdine reste listée, en gris, avec l'heure de fin ; elle ne monte plus en bandeau et ne part plus en notification,
même quand elle se rétablit. Née pendant la sourdine et toujours là à la fin, elle part alors. RÉACTIVER (ou TOUT
RÉACTIVER) lève la sourdine plus tôt. Les sourdines tiennent dans `mute.json`, à côté de la config : elles survivent à
un redémarrage, et s'arrêtent d'elles-mêmes. Du réseau local seulement, et pas avec `PREEMDESK_READONLY`.

```yaml
notify:
  - { kind: discord, url: "${NOTIFY_DISCORD_URL}" }
  - { kind: telegram, token: "${NOTIFY_TELEGRAM_TOKEN}", chat: "123456789", min: critical }
```

| `kind` | Ce qu'il faut |
|---|---|
| `discord` | `url` : le webhook d'un salon (paramètres du salon › Intégrations › Webhooks). Chaque alerte en carte colorée. |
| `telegram` | `token` : celui d'un bot (@BotFather) ; `chat` : l'identifiant de la conversation. |
| `ntfy` | `url` : le sujet (`https://ntfy.sh/mon-sujet`, ou ton serveur) ; `token` facultatif. |
| `gotify` | `url` : le serveur ; `token` : celui de l'application. |
| `webhook` | `url` : un POST JSON (`opened`, `resolved`, `text`), pour n8n ou Home Assistant. |

`min: critical` ne garde que les alertes critiques (par défaut : toutes). `remind: 6` renvoie toutes les 6 heures une
alerte qui dure, avec sa durée (« en cours depuis 12 h ») ; une alerte en sourdine n'est jamais rappelée.
`quiet: 23-7` (ou `22:30-6:45`, à l'heure du conteneur : `TZ`) pose des heures calmes : seul le critique part ; à leur
fin, un seul message dit ce qui dure encore et ce qui s'est rétabli entre-temps. Les adresses de webhook et les jetons sont
des secrets : dans `.env`, référencés par `${…}`, chacun dans une variable propre aux notifications (l'éditeur YAML
refuse d'y envoyer la clé d'une source ou un mot de passe de Preemdesk). RÉGLAGES › API ET SERVICES liste les destinations, sans leur adresse,
avec un bouton ENVOYER UN ESSAI ; le journal (TERMINAL) note chaque envoi et chaque échec. Les messages passent par le
service choisi : ils ne contiennent que des noms, des valeurs et des liens, jamais de clé.

## Accès à la page

Preemdesk peut demander qu'on s'identifie avant d'afficher quoi que ce soit : pages, données, flux, images. Deux
moyens, seuls ou ensemble. Sans aucun, la page reste ouverte, comme avant.

- **Un mot de passe** : réglable directement dans Réglages › ADMIN (`MOT DE PASSE DE PAGE`, stocké en empreinte
  `scrypt` sous `PREEMDESK_AUTH_PASSWORD_HASH` dans `.env`), ou en variable du conteneur (`PREEMDESK_AUTH_PASSWORD_HASH`
  générée par `npm run hash-password`, ou `PREEMDESK_AUTH_PASSWORD` en clair). Un écran ACCÈS le demande, puis la
  session dure 30 jours, prolongée à chaque visite. Cinq erreurs, et l'adresse attend une minute, doublée à chaque
  nouvel échec. RÉGLAGES › SE DÉCONNECTER ferme la session de ce navigateur. Il n'y a pas de comptes : c'est une porte.
- **Un proxy d'authentification** devant Preemdesk (Cloudflare Access, Authelia, Authentik…), qui transmet la personne
  connectée dans un en-tête : `auth.header` le nomme. Preemdesk n'accepte cet en-tête que s'il provient d'un proxy
  déclaré dans `zones.proxies` (l'adresse de Caddy) : n'importe qui peut écrire cet en-tête lui-même, et le journal
  signale une adresse qui essaie. RÉGLAGES affiche alors « connecté : » et son nom.

`auth.zones` dit qui doit s'identifier : `outside` (par défaut), les visites de l'extérieur seulement, et les écrans de la
maison restent libres ; `all`, tout le monde. S'identifier ne change pas ce que permet chaque zone : de l'extérieur, une
fois entré, on voit l'affichage, sans terminal, réglages ni écriture.

`auth.edit` contrôle qui peut modifier le tableau depuis le réseau local (plateau, apparence, notes, sourdine des
alertes, fonds d'écran, PTZ) : `lan` par défaut (tout le réseau local), ou `admin` pour exiger la session admin déjà
ouverte via `/settings` (utile sur un réseau familial ou partagé).

```yaml
auth:
  zones: outside
  header: Cf-Access-Authenticated-User-Email   # Cloudflare Access
zones:
  proxies: [10.0.0.5]                         # Caddy, dans son réseau Docker
```

**Avec Cloudflare Access**, derrière un tunnel Cloudflare : dans Zero Trust, une application Self-hosted sur l'adresse
publique de Preemdesk, avec une règle (ton e-mail, par exemple). Cloudflare demande la connexion avant même d'atteindre
ton réseau, puis transmet l'e-mail dans `Cf-Access-Authenticated-User-Email`. Le réseau local, qui ne passe pas par le
tunnel, reste libre avec `zones: outside`.

## Zones : réseau local et extérieur

Preemdesk regarde d'où vient chaque visite.

- **Du réseau local**, tout est là : terminal, réglages, mode édition, caméras, notes.
- **De l'extérieur**, Preemdesk n'est qu'un affichage : ni terminal, ni réglages, ni écriture, ni images des caméras, ni
  notes. C'est le serveur qui refuse, pas seulement la page. L'en-tête le rappelle : « · extérieur ».

Une visite est extérieure si elle passe par Cloudflare (tunnel ou proxy), ou si elle vient d'une adresse hors du réseau
local. Derrière un reverse proxy comme Caddy, c'est l'adresse qu'il a vue qui compte. Dans le doute, une visite est
extérieure.

Rien à configurer dans le cas courant : le réseau local, ce sont les plages privées et la boucle locale. Pour aller plus
loin :

```yaml
zones:
  lan: [192.168.1.0/24]      # remplace le défaut : restreindre le réseau local, pour laisser dehors un réseau d'invités
  proxies: [172.16.0.0/12]   # les proxys dont l'en-tête X-Forwarded-For est accepté
  outside: [cameras]         # ce que l'extérieur peut voir en plus : cameras, notes
```

**Tailscale.** Sa plage, `100.64.0.0/10`, sert aussi aux opérateurs et à d'autres VPN : elle n'est pas locale par
défaut. Une visite par l'adresse `100.x` d'une machine est donc extérieure ; par un routeur de sous-réseau Tailscale, elle
arrive en général avec l'adresse locale du routeur, déjà locale. Pour rendre ton tailnet local, garde le défaut et ajoute
sa plage :

```yaml
zones:
  lan: [10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 127.0.0.0/8, "::1/128", "fc00::/7", "fe80::/10", 100.64.0.0/10]
```

**Docker Desktop, Docker rootless.** Tous les visiteurs y semblent venir d'une passerelle locale, extérieurs compris.
Derrière un proxy, déclare-le dans `proxies` : une connexion provenant de ce proxy sans `X-Forwarded-For` devient
extérieure.

**Vérifier.** La page de réglages (`/settings`, ou le mot « extérieur » de l'en-tête) montre l'adresse vue et la zone
jugée, de l'extérieur aussi ; au démarrage, le journal du conteneur écrit le réseau local et les proxies retenus.

De l'extérieur, la carte Caméras garde ses noms mais ni image ni légende, et le journal perd les lignes des caméras et du
terminal (déverrouillages, refus).

Les zones ne remplacent pas une authentification : un Preemdesk exposé sur Internet reste derrière Cloudflare Access ou
un équivalent.

## CSP : ce que la page peut charger

Preemdesk envoie avec chaque page une **Content Security Policy** (CSP) : la liste de ce que le navigateur a le droit
d'exécuter et de charger. Ici : les scripts de Preemdesk seuls, des connexions vers lui seul (API, journal en direct,
WebSocket du terminal), des images de lui seul (plus l'adresse de `logo`), des iframes vers n'importe quelle adresse
http(s) pour le navigateur intégré. Un script glissé dans la page, par un bug ou par un intermédiaire, ne s'exécute pas,
et ne peut rien envoyer ailleurs. Rien à régler dans le cas courant.

**La reconnaître.** Une partie de la page manque ou ne réagit plus, alors que le serveur répond. La console du
navigateur (F12, onglet Console) affiche une ligne rouge du genre « Refused to execute inline script because it violates
the following Content Security Policy directive… » ou « Refused to load the image… ». Elle nomme la directive refusée
(`script-src`, `img-src`, `connect-src`…) et, souvent, l'adresse bloquée. La CSP réellement reçue se lit dans l'onglet
Réseau : la page, puis son en-tête de réponse `Content-Security-Policy`.

**Les causes, et quoi faire :**

| Ce qui arrive | Pourquoi | Quoi faire |
|---|---|---|
| Un script refusé (`script-src`), venu de `cloudflare` ou `cdn-cgi` | Cloudflare réécrit la page : Rocket Loader, masquage des adresses e-mail, Web Analytics injecté automatiquement, détections JavaScript anti-robots | Couper ces fonctions pour le domaine de Preemdesk, ou les exclure de son seul hôte par une règle de configuration. |
| Un script refusé, venu d'un autre intermédiaire | Un proxy qui injecte du code (`sub_filter` de Nginx, extension de Traefik ou de Caddy, antivirus ou proxy d'entreprise qui inspecte le HTTPS) | Le désactiver pour l'hôte de Preemdesk. |
| L'image de `logo` absente (`img-src`) | Son adresse est illisible, ou passe par une redirection vers un autre site | Mettre le fichier dans `static/` et écrire `logo: /mon-logo.svg`, ou donner l'adresse finale de l'image. |
| Le terminal ne se connecte pas (`connect-src`) | Le proxy change le nom d'hôte entre le navigateur et Preemdesk | Faire transmettre l'en-tête `Host` d'origine (c'est le cas par défaut avec Caddy). |
| Des lignes de refus sans rien de cassé | Une extension du navigateur (bloqueur de pubs, gestionnaire de mots de passe) | Rien : la page n'est pas touchée. |

**En dernier recours**, `PREEMDESK_CSP=off` en variable du conteneur (docker-compose, pile Portainer), puis redéployer :
les pages partent sans CSP. Seule reste l'interdiction de les afficher dans le cadre d'un autre site. Preemdesk marche
comme avant, sans la protection contre un script injecté : à réserver au proxy qu'on ne peut pas régler.

HSTS (forcer le HTTPS) se règle dans le reverse proxy, pas dans Preemdesk. Les Safari d'avant iOS 15.4 n'ont pas été
testés ; le WebSocket du terminal y est nommé en clair pour eux.

## Réveiller un appareil

1. Active le Wake-on-LAN sur l'appareil (BIOS et système). Il doit être câblé.
2. Donne à Preemdesk la variable `PREEMDESK_ACTIONS=1`, et redémarre-le.
3. Dans Réglages › MODE ADMIN, coche les appareils à pouvoir réveiller. Ils viennent de la box ou du routeur ; sans l'un
   ni l'autre, écris leurs adresses MAC dans `actions.wake.devices`.

RÉVEILLER demande confirmation, puis attend l'appareil quatre minutes. Chaque réveil passe dans le journal.

**Sous Docker**, le paquet est une diffusion, et le réseau par défaut d'un conteneur ne la laisse pas sortir : il
semble parti, mais rien n'arrive. Un petit relais sur le réseau de l'hôte suffit, sans rien changer à Preemdesk :

```yaml
  wol-relay:
    image: alpine/socat
    network_mode: host
    restart: unless-stopped
    command: -T 2 UDP4-RECVFROM:9009,reuseaddr,fork UDP4-DATAGRAM:192.168.1.255:9,broadcast
```

```yaml
actions:
  wake:
    address: 192.168.1.20   # l'hôte Docker
    port: 9009
```

`192.168.1.255` est l'adresse de diffusion de ton réseau. Le relais écoute sur tout le réseau local, mais ne sait faire
que cela : envoyer un paquet de réveil, ce que chacun y peut déjà. Preemdesk lancé en `network_mode: host`, ou hors de Docker, n'en a pas besoin.

## Le terminal

Par défaut, la carte Terminal est un journal qui défile : ce qui se passe dans le homelab, en direct. Son bouton
LOCKED ouvre UNLOCK : avec le mot de passe admin, redemandé à chaque fois, le mode admin s'ouvre et la carte devient un
shell, pour ce navigateur seul. LOCK le referme, comme 15 minutes sans rien taper. Le journal note chaque déverrouillage, chaque
refus et chaque session. Le terminal n'existe que depuis le réseau local ; quand il ne peut pas s'ouvrir, LOCKED dit
pourquoi : pas de mot de passe, `PREEMDESK_READONLY`, ou une visite de l'extérieur.

C'est le shell de Preemdesk lui-même (de son conteneur, en Docker). On y joint ses machines comme partout :

```bash
ssh root@192.168.1.10
```

Sous le shell, les machines que Preemdesk connaît déjà (nœuds Proxmox, hôte Docker de Portainer, Unraid) ont chacune un
bouton : un clic colle la commande sans la lancer, on corrige le compte si besoin, puis Entrée. Pour ne plus taper de
mot de passe, une clé, une fois, depuis ce shell :

```bash
ssh-keygen -t ed25519
ssh-copy-id root@192.168.1.10
```

Clés, `known_hosts`, `~/.ssh/config` (pour des alias comme `ssh pve`) et historique vivent dans `data/home/` : ils
survivent aux mises à jour. Le shell ne reçoit aucune variable de Preemdesk, mais il tourne sous le même compte : il
peut lire son dossier de données, `.env` compris, et ses variables (par `/proc`). Déverrouiller le terminal, c'est en
être l'administrateur. Un mot de passe long, donc, et jamais d'exposition
sans authentification devant.
