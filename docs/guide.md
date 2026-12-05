# Guide de Preemdesk

> Brouillon de la notice, qui grandit avec le projet. Avant la publication (P5), il passera en français et en
> anglais, avec des captures. Chaque fonction pratique visible par l'utilisateur rejoint la liste ci-dessous, dans son thème.

## Fonctions pratiques

Ce que Preemdesk fait sans qu'on y pense, ou qu'on gagne à connaître.

### Prendre en main et configurer

- **Premier lancement.** Sans mot de passe, `/settings` le fait créer, avec le code du journal du conteneur ; un
  seul mot de passe admin pour les réglages et le terminal, gardé en empreinte. Réglages › ADMIN le change.
- **Un fichier de config, rechargé à chaud.** `preemdesk.yaml` reste la source de vérité ; ce qu'on règle dans l'interface
  s'y écrit en gardant ses commentaires.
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
  si tu veux tes favoris) ; ANALYSER montre ce qui viendra, IMPORTER l'écrit. Les cartes de Homepage qui ont une source
  ici (Sonarr, Radarr, Proxmox, qBittorrent, AdGuard, Pi-hole 6, Tautulli, Plex, Jellyfin, Emby, Transmission, Deluge, SABnzbd, NZBGet, Technitium, What's Up Docker, Portainer, Frigate, Cloudflare…)
  deviennent des API, leurs clés dans `.env`. Une clé rangée dans les variables de Homepage (`{{HOMEPAGE_VAR_…}}`) ne
  vient pas : la liste « à faire à la main » le dit. Rien de ce qui existe déjà n'est remplacé.
- **TESTER une source** avant de l'enregistrer, depuis Réglages › API.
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
  `preemdesk.ping` (une adresse, ou `false`), `preemdesk.mono` et `preemdesk.metric`. Une tuile du YAML du même nom
  l'emporte.
- **Ce qu'on arrête exprès ne sonne pas.** `ignore` sur une source Portainer ou Docker écarte les conteneurs qu'on
  arrête volontairement ; `storages` sur une source Proxmox ne garde que les volumes voulus. Dans la topologie, la fiche
  d'une machine la déclare éteinte (grise au lieu de rouge) ou l'arrête de surveiller, sans ouvrir le YAML.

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
  Le serveur vérifie d'abord le certificat de chaque service : auto-signé, expiré ou au mauvais nom, il s'ouvre dans un
  onglet, car dans la page il lui ferait perdre son cadenas. Une autorité de certification à soi : `NODE_EXTRA_CA_CERTS`.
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
- **Réglages d'apparence dans l'adresse :** `?theme=cyan&background=crt` (les noms des clés d'`appearance`) donne
  à un écran son apparence, sans toucher au YAML ; un favori la garde. Les options choisies sur une carte
  (ORDRE et AGRANDIR de Services, durée de Ressources, sources du Terminal) s'écrivent dans le YAML et restent sur
  tout appareil ; de l'extérieur ou en lecture seule, elles ne vivent que dans l'adresse.

### Disposer les cartes

- **Un desk en étiquettes.** Un desk déclaré `labels: {}` ne place aucune carte : il montre celles de tous les autres
  desks, chacune à sa place. Une installation neuve en a un, POULS. Il se tient à part dans l'en-tête, en tête,
  sous le numéro 0, et c'est lui qui s'ouvre à l'arrivée ; les touches 0 à 9 mènent au desk de ce numéro. Les sondes (Hyperviseur, Stockage, Onduleur, Certificats…) vont au dock, à gauche, une
  ligne chacune avec sa valeur en clair (« 6/7 OK », « 66 % ») et une petite jauge quand c'est une part ; l'activité
  (lecture, téléchargements, demandes) n'y paraît que quand quelque chose est en cours. Une sonde en alerte devient un
  bandeau en tête, « À SURVEILLER » ; le survol d'une sonde montre sa fiche. Les vues (Ressources, Calendrier,
  Topologie, Flux…) deviennent des onglets au-dessus de la scène, à droite, sous le BIOMONITEUR, qui dit tout d'un
  mot : NOMINAL, FONCTIONNEL ou DÉGRADÉ, et ce qui cloche. Son pouls bat au rythme du CPU de la machine la plus chargée
  (40 à 180 par minute), irrégulier et orange pour une alerte simple, plat et rouge quand quelque chose est tombé ; à
  côté, les sondes saines et la température la plus haute. ▾ le déplie : un tracé par machine (celles des cartes
  Hyperviseur, six au plus), et un de plus, à plat, pour un service tombé. Le premier onglet est l'accueil : Services, avec Météo,
  Notes et Liens à côté ; Liens y est d'office s'il y a des favoris, Notes s'il n'y a pas de météo, et la roue
  crantée de la page (ACCUEIL) en retire une ou en pose une autre, sans passer par un autre desk. Un clic sur une sonde l'ouvre dans l'onglet ◆ CARTES ;
  les cartes ouvertes s'y partagent la place, sans trou ni défilement, et quand il n'y en a plus, la plus ancienne non
  gardée se referme. Échap (ou ✕ ÉCHAP) les ferme toutes et revient à l'accueil. Rien ne défile dans le dock : quand la
  place manque, il s'élargit, puis ses bandeaux passent sur deux colonnes. Ce qui demande l'attention passe en tête (À SURVEILLER) ; HÔTE
  (la machine qui porte chaque carte, avec son genre, « LXC · DOCKER » ; les autres sous leur rubrique) ou RUBRIQUE range le reste ; ◇ GARDER
  sur une carte ouverte la rouvre au chargement. La roue crantée, au bout des onglets, coche les vues à garder en onglet
  (la barre tient alors sur une ligne), les sondes à garder au dock (décochée, une sonde n'y revient qu'en alerte, et
  reste comptée) et le biomoniteur : sans lui, une ligne dit l'état (SYSTÈME : NOMINAL, et ce qui
  cloche), sans pouls ni chiffres, et une panne y ouvre toujours son tiroir. Une source qu'aucune carte ne lit y a quand même la sienne.
  Un réglage de carte fait ici (machines de Ressources, roue crantée…) vaut pour la même carte sur son desk ; une carte
  qui n'est que dans une carte à onglets, ou ajoutée d'office, le garde pour ce desk. Au téléphone, une carte s'ouvre sous son étiquette. Une panne ouvre le biomoniteur
  sur le tiroir d'incident : ce qui porte la machine en cause (hôte, invité), elle, puis ce qui tombe avec elle,
  chacun avec sa carte à ouvrir ; une panne sous une autre ne fait pas un second incident, et dans le dock, les sondes
  qu'elle touche se rangent sous elle. ▴ le replie, ▾ (ou l'incident dans le dock) le rouvre ; la panne finie, il reste ouvert 3 s, le temps de voir le cœur repartir.
  SOURDINE le fait taire, VU arrête les effets de l'alerte. Le tracé d'alerte de l'en-tête s'efface ici : le biomoniteur porte le seul pouls (retiré, le tracé revient).
  Sur ce desk, l'onglet ALERTE s'efface : le tiroir reçoit aussi les incidents critiques sans chaîne (onduleur,
  disque, box, Preemdesk qui ne répond plus). Les services qui tombent avec une panne ne font
  qu'une alerte et une notification, à son nom : « gluetun tombé, 3 services touchés ». Un conteneur qui prête son
  réseau (`network_mode: service:…`) ou dont un autre a besoin (`depends_on` de Compose) est reconnu sans rien
  déclarer.
- **Bibliothèque des cartes.** En mode édition, BIBLIOTHÈQUE range les cartes par rubrique (infra, réseau, médias,
  maison, outils), par ordre alphabétique, avec une ligne de description sous chaque nom. Le champ du haut filtre en
  tapant, par nom, description ou rubrique, sans se soucier des accents. Sous une carte déjà posée ailleurs, un point
  vert dit où : « posée : Desk, Réseau » (dans une carte à onglets aussi) ; ce qui manque se repère d'un coup d'œil.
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
- **Une carte par source.** Deux hyperviseurs, deux cartes : le nom de la source, dans le titre, ouvre le choix.
- **Des cartes qui ne défilent pas.** En mode édition, une carte au contenu fixe (hyperviseur, compteurs, onduleur,
  réseau, stockage) ne descend pas sous la hauteur où tout tient, et grandit d'elle-même si elle déborde. « Cartes plus
  petites que leur contenu », dans Affichage, rend la main : la carte descend au minimum de son type et défile.
- **Ce que montre une carte.** Hyperviseur, Onduleur, BOX, Météo, Débit, Lecture, Téléchargements, Réseau, Invités,
  Stockage et Maison ont une roue crantée à droite de leur titre, visible au survol : AFFICHER y coche les blocs de la carte (la
  courbe de l'onduleur, le Wi-Fi de la box…). Pour cette carte seule, écrit dans le YAML (`options.hide`) ; une carte
  allégée descend plus bas en mode édition. Les alertes restent.
- **Rythme de chaque carte.** Le survol de son titre dit à quel rythme elle se relève et l'âge de son dernier relevé ;
  « Rythme à côté des titres » (Réglages) le met à côté du titre. La roue crantée d'une carte lui en donne un
  autre, de 2 s (Hyperviseur, BOX) à 1 h, jamais plus vif que ce que sa source sait donner. « Rafraîchissement »
  sur éco espace toutes les autres d'un coup (trois fois moins souvent), pour une petite machine.

### Apparence

- **Préréglages d'ambiance.** En tête du panneau Réglages : CALME, STANDARD, KIOSQUE règlent d'un clic le
  mouvement, les effets et la salutation, sans toucher aux couleurs, au fond ni aux cartes. Un réglage changé ensuite
  affiche PERSONNALISÉ, et GARDER DANS PERSO 1 ou PERSO 2 en fait un bouton de plus, écrit aussitôt dans le YAML
  (`ambiances:`, à renommer là) ; REMPLACER l'écrase. Le rail de gauche saute d'un sujet à l'autre ; ANNULER oublie l'aperçu, ENREGISTRER l'écrit.
  L'aperçu reste dans l'onglet : un rechargement l'oublie, un favori ne le garde pas.
- **Une ambiance à soi.** Le panneau Réglages règle sans YAML : cinq thèmes (jaune, cyan, rose, signature, synthwave)
  et le perso ; le fond (noir, CRT, néon, rétro, image) ; des cartes en verre ou holographiques, leur opacité, la
  couleur et l'épaisseur de leur trait ; les lignes de balayage, le halo, des jauges crantées ou néon ; le relais du
  titre et du badge dans l'en-tête. « Taille de l'interface » (80 à 130 %) agrandit tout d'un coup, pour un écran vu
  de loin.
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
  Une barre vaut 1/96 de la durée (15 min sur 24 h, 1 h 45 sur 7 j), à son pire état ; une échelle de temps reste
  en haut. Survoler une barre trace sa tranche sur toutes les lignes et donne son heure et son état ; sur la ligne
  TOUT, ce qui était en panne ou dégradé à ce moment-là.
  `options: { history: false }` retire le résumé de la carte.
- **Boîte noire.** À chaque alerte simple ou critique qui naît, Preemdesk fige ce qu'il sait, page fermée aussi : la
  chaîne (hôte, invité, conteneur, services), l'heure de mesures d'avant, l'état du conteneur (code de sortie, manque de
  mémoire, redémarrages, image), la fin des journaux de la racine et de ses voisins, les images et sections de config
  changées dans les 7 jours ; puis la suite au rétablissement. BOÎTE NOIRE l'ouvre : sur une alerte de la carte Alertes
  (aussi en onglet de POULS), sur une ligne de HISTORIQUE, dans le tiroir d'incident. Glisser sur les tracés fait suivre le journal, survoler une
  ligne déplace le curseur. Une vingtaine de pannes courantes se reconnaissent sans IA (disque plein, port pris,
  identifiants refusés, DNS, certificat…), avec quoi vérifier ; la même panne dit ses retours, et l'heure à laquelle
  elle revient quand elle en a une. COPIER LE DIAGNOSTIC met le tout en texte dans le presse-papiers, prêt à coller
  ailleurs : rien n'est envoyé.
  Les faits et les tracés se lisent du réseau local, les journaux demandent le mot de passe admin, l'extérieur ne voit
  rien. Les journaux demandent Portainer ou Docker : ceux d'un LXC ou d'une VM ne se lisent pas par l'API de Proxmox. Les
  valeurs de `.env` et ce qui ressemble à un secret sont masqués avant l'écriture ; le texte copié remplace aussi les
  adresses IP, les e-mails et les domaines de la config par des pseudonymes. Aucun masquage n'est parfait : le relire
  avant de le coller chez un tiers. Une capture par alerte et par 6 h, un an et 20 Mo au plus, dans
  `history/incidents/`.
- **L'assistant IA, sans rien installer.** Réglages › API › + AJOUTER UNE API › Modèle IA (format OpenAI) :
  l'adresse de l'API (OpenRouter `https://openrouter.ai/api/v1`, Gemini
  `https://generativelanguage.googleapis.com/v1beta/openai`, Ollama `http://ollama:11434/v1`…), la clé (gardée dans
  `.env`), le modèle ; TESTER vérifie qu'il sait appeler des outils. Le bouton bulle de l'en-tête ouvre le chat, sur
  tous les desks, du réseau local avec le mot de passe admin. ENVOYER À L'IA l'ouvre sur une nouvelle conversation : dans la
  boîte noire et le tiroir d'incident sur cette panne, la bulle d'une ligne de la carte Alertes sur cette alerte, la
  roue crantée d'une carte qu'il sait lire sur ce qu'elle montre. Dans le shell, MONTRER À L'ASSISTANT lui envoie le
  texte choisi (sélection à la souris, double-clic pour un mot), à la suite de la conversation, masqué comme une question.
  Il lit Preemdesk (état, services, conteneurs, boîte noire…) sans rien pouvoir changer ; une commande qu'il propose
  commence par `# Guide de Preemdesk

> Brouillon de la notice, qui grandit avec le projet. Avant la publication (P5), il passera en français et en
> anglais, avec des captures. Chaque fonction pratique visible par l'utilisateur rejoint la liste ci-dessous, dans son thème.

## Fonctions pratiques

Ce que Preemdesk fait sans qu'on y pense, ou qu'on gagne à connaître.

### Prendre en main et configurer

- **Premier lancement.** Sans mot de passe, `/settings` le fait créer, avec le code du journal du conteneur ; un
  seul mot de passe admin pour les réglages et le terminal, gardé en empreinte. Réglages › ADMIN le change.
- **Un fichier de config, rechargé à chaud.** `preemdesk.yaml` reste la source de vérité ; ce qu'on règle dans l'interface
  s'y écrit en gardant ses commentaires.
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
  si tu veux tes favoris) ; ANALYSER montre ce qui viendra, IMPORTER l'écrit. Les cartes de Homepage qui ont une source
  ici (Sonarr, Radarr, Proxmox, qBittorrent, AdGuard, Pi-hole 6, Tautulli, Plex, Jellyfin, Emby, Transmission, Deluge, SABnzbd, NZBGet, Technitium, What's Up Docker, Portainer, Frigate, Cloudflare…)
  deviennent des API, leurs clés dans `.env`. Une clé rangée dans les variables de Homepage (`{{HOMEPAGE_VAR_…}}`) ne
  vient pas : la liste « à faire à la main » le dit. Rien de ce qui existe déjà n'est remplacé.
- **TESTER une source** avant de l'enregistrer, depuis Réglages › API.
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
  `preemdesk.ping` (une adresse, ou `false`), `preemdesk.mono` et `preemdesk.metric`. Une tuile du YAML du même nom
  l'emporte.
- **Ce qu'on arrête exprès ne sonne pas.** `ignore` sur une source Portainer ou Docker écarte les conteneurs qu'on
  arrête volontairement ; `storages` sur une source Proxmox ne garde que les volumes voulus. Dans la topologie, la fiche
  d'une machine la déclare éteinte (grise au lieu de rouge) ou l'arrête de surveiller, sans ouvrir le YAML.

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
  Le serveur vérifie d'abord le certificat de chaque service : auto-signé, expiré ou au mauvais nom, il s'ouvre dans un
  onglet, car dans la page il lui ferait perdre son cadenas. Une autorité de certification à soi : `NODE_EXTRA_CA_CERTS`.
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
- **Réglages d'apparence dans l'adresse :** `?theme=cyan&background=crt` (les noms des clés d'`appearance`) donne
  à un écran son apparence, sans toucher au YAML ; un favori la garde. Les options choisies sur une carte
  (ORDRE et AGRANDIR de Services, durée de Ressources, sources du Terminal) s'écrivent dans le YAML et restent sur
  tout appareil ; de l'extérieur ou en lecture seule, elles ne vivent que dans l'adresse.

### Disposer les cartes

- **Un desk en étiquettes.** Un desk déclaré `labels: {}` ne place aucune carte : il montre celles de tous les autres
  desks, chacune à sa place. Une installation neuve en a un, POULS. Il se tient à part dans l'en-tête, en tête,
  sous le numéro 0, et c'est lui qui s'ouvre à l'arrivée ; les touches 0 à 9 mènent au desk de ce numéro. Les sondes (Hyperviseur, Stockage, Onduleur, Certificats…) vont au dock, à gauche, une
  ligne chacune avec sa valeur en clair (« 6/7 OK », « 66 % ») et une petite jauge quand c'est une part ; l'activité
  (lecture, téléchargements, demandes) n'y paraît que quand quelque chose est en cours. Une sonde en alerte devient un
  bandeau en tête, « À SURVEILLER » ; le survol d'une sonde montre sa fiche. Les vues (Ressources, Calendrier,
  Topologie, Flux…) deviennent des onglets au-dessus de la scène, à droite, sous le BIOMONITEUR, qui dit tout d'un
  mot : NOMINAL, FONCTIONNEL ou DÉGRADÉ, et ce qui cloche. Son pouls bat au rythme du CPU de la machine la plus chargée
  (40 à 180 par minute), irrégulier et orange pour une alerte simple, plat et rouge quand quelque chose est tombé ; à
  côté, les sondes saines et la température la plus haute. ▾ le déplie : un tracé par machine (celles des cartes
  Hyperviseur, six au plus), et un de plus, à plat, pour un service tombé. Le premier onglet est l'accueil : Services, avec Météo,
  Notes et Liens à côté ; Liens y est d'office s'il y a des favoris, Notes s'il n'y a pas de météo, et la roue
  crantée de la page (ACCUEIL) en retire une ou en pose une autre, sans passer par un autre desk. Un clic sur une sonde l'ouvre dans l'onglet ◆ CARTES ;
  les cartes ouvertes s'y partagent la place, sans trou ni défilement, et quand il n'y en a plus, la plus ancienne non
  gardée se referme. Échap (ou ✕ ÉCHAP) les ferme toutes et revient à l'accueil. Rien ne défile dans le dock : quand la
  place manque, il s'élargit, puis ses bandeaux passent sur deux colonnes. Ce qui demande l'attention passe en tête (À SURVEILLER) ; HÔTE
  (la machine qui porte chaque carte, avec son genre, « LXC · DOCKER » ; les autres sous leur rubrique) ou RUBRIQUE range le reste ; ◇ GARDER
  sur une carte ouverte la rouvre au chargement. La roue crantée, au bout des onglets, coche les vues à garder en onglet
  (la barre tient alors sur une ligne), les sondes à garder au dock (décochée, une sonde n'y revient qu'en alerte, et
  reste comptée) et le biomoniteur : sans lui, une ligne dit l'état (SYSTÈME : NOMINAL, et ce qui
  cloche), sans pouls ni chiffres, et une panne y ouvre toujours son tiroir. Une source qu'aucune carte ne lit y a quand même la sienne.
  Un réglage de carte fait ici (machines de Ressources, roue crantée…) vaut pour la même carte sur son desk ; une carte
  qui n'est que dans une carte à onglets, ou ajoutée d'office, le garde pour ce desk. Au téléphone, une carte s'ouvre sous son étiquette. Une panne ouvre le biomoniteur
  sur le tiroir d'incident : ce qui porte la machine en cause (hôte, invité), elle, puis ce qui tombe avec elle,
  chacun avec sa carte à ouvrir ; une panne sous une autre ne fait pas un second incident, et dans le dock, les sondes
  qu'elle touche se rangent sous elle. ▴ le replie, ▾ (ou l'incident dans le dock) le rouvre ; la panne finie, il reste ouvert 3 s, le temps de voir le cœur repartir.
  SOURDINE le fait taire, VU arrête les effets de l'alerte. Le tracé d'alerte de l'en-tête s'efface ici : le biomoniteur porte le seul pouls (retiré, le tracé revient).
  Sur ce desk, l'onglet ALERTE s'efface : le tiroir reçoit aussi les incidents critiques sans chaîne (onduleur,
  disque, box, Preemdesk qui ne répond plus). Les services qui tombent avec une panne ne font
  qu'une alerte et une notification, à son nom : « gluetun tombé, 3 services touchés ». Un conteneur qui prête son
  réseau (`network_mode: service:…`) ou dont un autre a besoin (`depends_on` de Compose) est reconnu sans rien
  déclarer.
- **Bibliothèque des cartes.** En mode édition, BIBLIOTHÈQUE range les cartes par rubrique (infra, réseau, médias,
  maison, outils), par ordre alphabétique, avec une ligne de description sous chaque nom. Le champ du haut filtre en
  tapant, par nom, description ou rubrique, sans se soucier des accents. Sous une carte déjà posée ailleurs, un point
  vert dit où : « posée : Desk, Réseau » (dans une carte à onglets aussi) ; ce qui manque se repère d'un coup d'œil.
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
- **Une carte par source.** Deux hyperviseurs, deux cartes : le nom de la source, dans le titre, ouvre le choix.
- **Des cartes qui ne défilent pas.** En mode édition, une carte au contenu fixe (hyperviseur, compteurs, onduleur,
  réseau, stockage) ne descend pas sous la hauteur où tout tient, et grandit d'elle-même si elle déborde. « Cartes plus
  petites que leur contenu », dans Affichage, rend la main : la carte descend au minimum de son type et défile.
- **Ce que montre une carte.** Hyperviseur, Onduleur, BOX, Météo, Débit, Lecture, Téléchargements, Réseau, Invités,
  Stockage et Maison ont une roue crantée à droite de leur titre, visible au survol : AFFICHER y coche les blocs de la carte (la
  courbe de l'onduleur, le Wi-Fi de la box…). Pour cette carte seule, écrit dans le YAML (`options.hide`) ; une carte
  allégée descend plus bas en mode édition. Les alertes restent.
- **Rythme de chaque carte.** Le survol de son titre dit à quel rythme elle se relève et l'âge de son dernier relevé ;
  « Rythme à côté des titres » (Réglages) le met à côté du titre. La roue crantée d'une carte lui en donne un
  autre, de 2 s (Hyperviseur, BOX) à 1 h, jamais plus vif que ce que sa source sait donner. « Rafraîchissement »
  sur éco espace toutes les autres d'un coup (trois fois moins souvent), pour une petite machine.

### Apparence

- **Préréglages d'ambiance.** En tête du panneau Réglages : CALME, STANDARD, KIOSQUE règlent d'un clic le
  mouvement, les effets et la salutation, sans toucher aux couleurs, au fond ni aux cartes. Un réglage changé ensuite
  affiche PERSONNALISÉ, et GARDER DANS PERSO 1 ou PERSO 2 en fait un bouton de plus, écrit aussitôt dans le YAML
  (`ambiances:`, à renommer là) ; REMPLACER l'écrase. Le rail de gauche saute d'un sujet à l'autre ; ANNULER oublie l'aperçu, ENREGISTRER l'écrit.
  L'aperçu reste dans l'onglet : un rechargement l'oublie, un favori ne le garde pas.
- **Une ambiance à soi.** Le panneau Réglages règle sans YAML : cinq thèmes (jaune, cyan, rose, signature, synthwave)
  et le perso ; le fond (noir, CRT, néon, rétro, image) ; des cartes en verre ou holographiques, leur opacité, la
  couleur et l'épaisseur de leur trait ; les lignes de balayage, le halo, des jauges crantées ou néon ; le relais du
  titre et du badge dans l'en-tête. « Taille de l'interface » (80 à 130 %) agrandit tout d'un coup, pour un écran vu
  de loin.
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
  Une barre vaut 1/96 de la durée (15 min sur 24 h, 1 h 45 sur 7 j), à son pire état ; une échelle de temps reste
  en haut. Survoler une barre trace sa tranche sur toutes les lignes et donne son heure et son état ; sur la ligne
  TOUT, ce qui était en panne ou dégradé à ce moment-là.
  `options: { history: false }` retire le résumé de la carte.
- **Boîte noire.** À chaque alerte simple ou critique qui naît, Preemdesk fige ce qu'il sait, page fermée aussi : la
  chaîne (hôte, invité, conteneur, services), l'heure de mesures d'avant, l'état du conteneur (code de sortie, manque de
  mémoire, redémarrages, image), la fin des journaux de la racine et de ses voisins, les images et sections de config
  changées dans les 7 jours ; puis la suite au rétablissement. BOÎTE NOIRE l'ouvre : sur une alerte de la carte Alertes
  (aussi en onglet de POULS), sur une ligne de HISTORIQUE, dans le tiroir d'incident. Glisser sur les tracés fait suivre le journal, survoler une
  ligne déplace le curseur. Une vingtaine de pannes courantes se reconnaissent sans IA (disque plein, port pris,
  identifiants refusés, DNS, certificat…), avec quoi vérifier ; la même panne dit ses retours, et l'heure à laquelle
  elle revient quand elle en a une. COPIER LE DIAGNOSTIC met le tout en texte dans le presse-papiers, prêt à coller
  ailleurs : rien n'est envoyé.
  Les faits et les tracés se lisent du réseau local, les journaux demandent le mot de passe admin, l'extérieur ne voit
  rien. Les journaux demandent Portainer ou Docker : ceux d'un LXC ou d'une VM ne se lisent pas par l'API de Proxmox. Les
  valeurs de `.env` et ce qui ressemble à un secret sont masqués avant l'écriture ; le texte copié remplace aussi les
  adresses IP, les e-mails et les domaines de la config par des pseudonymes. Aucun masquage n'est parfait : le relire
  avant de le coller chez un tiers. Une capture par alerte et par 6 h, un an et 20 Mo au plus, dans
  `history/incidents/`.
, se lance à la main dans le shell, et s'affiche en rouge quand elle détruit, exécute un script
  téléchargé ou lit `.env`. `assistant.level` dit ce qui part (comme pour le MCP), `assistant.budget` le plafond du
  jour en jetons (200 000). « Effort de réflexion », sur la source du modèle : plus haut, des réponses plus sûres mais
  plus lentes et plus chères ; TESTER dit si le modèle accepte la valeur choisie. Par Telegram : cocher « Parler aussi à l'assistant » sur la destination Telegram des
  notifications, puis écrire au bot en privé, depuis ce chat ; `/new` recommence. Par Discord : un bot à soi (portail
  des développeurs : Bot › Reset Token, cocher Message Content Intent, puis OAuth2 › bot pour l'inviter sur son
  serveur), son jeton et la même case sur la destination Discord ; on écrit dans le salon du webhook, et seul le
  propriétaire du serveur a une réponse. Rien n'entre chez soi : Preemdesk va lire les messages du bot. Les applications web des fournisseurs ne servent pas : il faut une clé d'API (Gemini en
  a une gratuite, distincte de l'abonnement).
- **Brancher son agent IA (MCP).** Réglages › ADMIN › ASSISTANT // MCP › CRÉER UN JETON donne l'adresse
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
- **Effets de l'alerte critique** (tracé ECG, bords rouges, gyrophare, son…) : panneau Réglages, sujet Alertes.
  TESTER y déclenche un incident fictif sur le tableau, avec les effets en aperçu ; VU l'arrête. `?alerttest=1` dans
  l'adresse le lance aussi, par exemple sur un écran mural. Sur un desk en étiquettes, le test ouvre aussi le tiroir
  d'incident (sur trois vraies tuiles) et fait tomber l'étiquette Services.
- **Notifications.** Les alertes partent vers Discord, Telegram, ntfy, Gotify ou un webhook, même sans page ouverte ;
  RÉGLAGES › API ET SERVICES envoie un essai (voir [Notifications](#notifications)). Par destination, `remind: 6`
  rappelle toutes les 6 h une alerte qui dure, et `quiet: 23-7` ne laisse passer la nuit que le critique : le reste
  part au réveil, d'un seul message.
- **Notifications sans YAML.** Réglages › API ET SERVICES › NOTIFICATIONS ajoute, modifie ou retire une destination
  (Discord, Telegram, ntfy, Gotify, webhook) ; son webhook ou son jeton va dans `.env`. Voir Notifications.
- **Alertes en anglais.** `locale: en-GB` dans le YAML : les alertes, le journal et les notifications sortantes passent
  en anglais, aussitôt le fichier relu. L'interface reste en français pour l'instant.

### Services

- **Matrice des services.** À gauche de la carte Services, une case par service, une teinte de vert par gestionnaire ;
  une panne passe au rouge, une alerte à l'orange. Survoler une case nomme le service, son gestionnaire et son état.
- **Logos des services.** Devant chaque nom de la carte Services, le logo du service, redessiné aux deux couleurs du
  thème ; rouge hors ligne, orange en alerte. Rien à régler : il est reconnu au nom de la tuile (« Sonarr 4K »,
  « pve2 »), sinon à son adresse (`sonarr.example.org`) ; un service inconnu montre une puce. `icon: sonarr` sur la
  tuile le force (la liste s'affiche dans l'éditeur YAML). Les mêmes dans Flux (un symbole pour Internet, la maison, une
  machine, un VPN…), en hologramme au-dessus du bloc visé dans Topologie, dans Invités, Liens (des initiales pour un site inconnu) et les réglages. Réglages › Cartes › LOGOS DES
  SERVICES les retire partout.
- **Services en grand :** AGRANDIR, sur la carte Services, élargit chaque ligne pour qu'elle montre sa mesure, avec un
  graphique en fond ; RÉDUIRE revient au registre compact.
- **Revérifier les services :** ↻, dans la carte Services, relance tout de suite le test de chaque service, après une
  correction, sans attendre le prochain relevé ; la carte Alertes suit. Du réseau local seulement.
- **Ce qui est surveillé :** un service est testé par son `ping`, sinon par son `href` ; `ping: false` le garde
  dans la carte sans le surveiller (un serveur de jeu qu'on allume de temps en temps).
- **Service hors ligne :** « xP », yeux en croix et langue tirée ; « ! » pour un service en alerte.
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
- **Disques :** sous ses volumes, la carte Stockage liste les disques physiques que sa source connaît : verdict SMART
  et usure des SSD (Proxmox, avec le jeton en lecture seule), état et erreurs (Unraid), état et usure (Synology),
  température (Unraid, Synology, TrueNAS ; Proxmox par les sondes, pour un NVMe seul), ou ceux de toutes les machines
  que suit Scrutiny, avec ses seuils SMART. Un disque en défaut lève une
  alerte critique. Sa roue crantée masque les volumes, les disques, le modèle, la température ou l'usure.
- **Sauvegardes :** la source Proxmox suffit, sans droit de plus : la carte lit les journaux des sauvegardes vzdump
  (la dernière de chaque invité, son âge et sa taille, les échecs). Une machine sans sauvegarde depuis plus de
  `alerts.backupDays` jours (8 par défaut) passe en retard et lève une alerte simple ; un invité jamais sauvegardé
  reste en gris, sans alerte. Proxmox Backup Server, en source, ajoute la vérification de chaque instantané.
- **Conteneurs :** chaque conteneur de Portainer ou de Docker, ceux en défaut en tête avec leur raison, puis les plus
  gourmands ; le CPU se lit comme `docker stats` (100 % par cœur occupé) et s'affiche au deuxième relevé ; survoler une
  ligne donne la RAM face à sa limite.
- **Mises à jour :** les images Docker en retard d'après What's Up Docker ou Cup, les plus lourdes d'abord (majeure,
  mineure, correctif). Preemdesk n'interroge pas les registres lui-même : pas de quota Docker Hub entamé.
- **Historique de l'onduleur.** Sa consommation est gardée par Preemdesk, relevée en fond même page fermée, jusqu'à
  un an : « 1 H ▾ », à côté du titre de la carte, choisit la durée de la courbe (1 h, 6 h, 24 h, 7 j, 30 j, 1 an).
- **Onduleur APC :** sans NUT, apcupsd (celui d'Unraid) alimente la même carte Onduleur, son historique et ses alertes.

### Réseau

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
- **Box.** Une source `freebox` et sa carte BOX : la ligne (fibre ou ADSL, en service ou coupée), le débit reçu et
  envoyé en direct face à la capacité de l'abonnement, avec ses dix dernières minutes, les appareils connectés (liste
  au clic), le Wi-Fi par bande, la température de la box. Dans les réglages, APPAIRER demande l'accès à la box : on
  le valide d'un ✓ sur l'écran de la Freebox, puis ENREGISTRER ; le jeton va dans `.env` sans passer par le
  navigateur. Retire ensuite tous ses droits à l'app dans Freebox OS (Paramètres › Gestion des accès ›
  Applications) : lire n'en demande aucun. Ligne coupée : alerte critique. Pour la carte FLUX, `router.down` et
  `router.up` donnent le débit réel du lien Internet.
- **Routeur :** sans Freebox, la carte BOX lit OPNsense, UniFi (console UniFi OS) ou OpenWrt : la ligne, son débit, les
  appareils, le Wi-Fi ; une coupure lève une alerte critique. Le débit s'affiche au deuxième relevé (UniFi : tout de suite).
- **Réseau :** le tunnel Cloudflare, le certificat et les filtres DNS d'un coup d'œil ; AdGuard, Pi-hole et
  Technitium s'additionnent dans les mêmes chiffres.
- **Certificats :** sans rien à configurer, chaque hôte en https que Preemdesk connaît (tuiles, sources, sites de
  Caddy d'après ses métriques, hôtes de Nginx Proxy Manager et de Traefik s'ils sont des sources), son émetteur et les jours qui lui restent. Sous 14 jours, le renouvellement automatique
  a échoué : alerte ; expiré : alerte critique. « non reconnu » : une autorité à soi ou un auto-signé, sans alerte.
- **Disponibilité :** chaque sonde d'Uptime Kuma (clé d'API, Settings › API Keys) ou de Gatus, son état et son temps
  de réponse ; une sonde en panne lève une alerte et passe la tuile de sa source en orange.
- **Sécurité :** les adresses que CrowdSec bannit chez toi, les plus récentes d'abord, avec leur scénario et le temps
  qui leur reste, et en tête les scénarios qui frappent le plus. Une clé de bouncer suffit, en lecture seule.
- **Accès distant :** les appareils de Tailscale ou de Headscale, en ligne d'abord, puis les derniers vus. Une clé qui
  expire dans moins de 7 jours lève une alerte : l'appareil sortirait du réseau sans prévenir.
- **Topologie lisible.** Les liens sont des pistes de circuit imprimé, routées autour des blocs. Survoler un
  module (ou le verrouiller d'un clic) n'allume que ses pistes et ses voisins ; un clic dans le vide relâche. Glisser
  sur la scène (à la souris) la fait tourner et pencher, puis elle reprend son angle quelques secondes après.
  En mode édition, DÉTECTER propose d'ajouter au graphe ce que les sources connaissent et que le YAML ne décrit pas.
- **Zoom du flux.** Dans FLUX, le bouton ▸ d'une machine (au survol) déploie ses services et leur débit :
  par Caddy pour ce qui est exposé, sinon le trafic de chaque conteneur. ◂ ou Échap le referme. Sur une
  carte large, le chemin jusqu'à la machine reste affiché ; assez large pour tout montrer, elle déploie d'elle-même
  les machines au bout du chemin (en Accès : HAOS, Plex, Docker… ensemble), et laisse fermée celle qu'on referme.
  Plusieurs machines s'ouvrent à la fois, chacune face à ses services ; les fermées restent à leur place. Un clic dans le vide
  relâche le bloc choisi.

### Médias

- **Lecture en cours, tous lecteurs confondus :** Plex (par Tautulli ou directement), Jellyfin, Emby, la musique de
  Navidrome et les livres audio d'Audiobookshelf dans la même carte ; le nom de chaque source y mène à elle. Un flux
  prend la grande affiche, plusieurs passent en lignes, puis « +N » ; sans lecture, la carte montre les derniers
  flux et ce qui arrive.
- **Téléchargements :** qBittorrent, Transmission, Deluge, SABnzbd ou NZBGet dans la même carte : en cours, bloqués,
  derniers terminés. Un torrent bloqué depuis plus de `alerts.stalledTorrentDays` jours lève une alerte. Depuis la
  carte, on choisit combien de terminés elle montre et les catégories qu'elle écarte (celle de cross-seed, par exemple).
- **Indexeurs :** chaque indexeur de Prowlarr, ceux en échec en tête (le survol dit quand Prowlarr réessaie), puis
  ceux qui ont le plus servi sur 7 jours. Un indexeur en échec depuis dix minutes lève une alerte et passe la tuile
  de Prowlarr en orange ; un échec isolé, non.
- **À venir :** les sorties de Sonarr, Radarr et Lidarr jour par jour, et tes agendas iCal (Google, Nextcloud…) :
  une source `ical` par agenda, son adresse secrète dans `.env`.
- **Sorties au mois.** La carte SORTIES passe de 14 J à MOIS par le menu à côté de son étiquette (choix gardé par le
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
- **Liens.** Des favoris rangés par groupe (`bookmarks`) dans une carte LIENS : en petit, le logo d'un service
  reconnu, sinon des initiales ; les noms en grand. La recherche de l'en-tête les trouve, et Entrée ouvre le premier service, ou à défaut le premier lien.
- **Fil d'actualité.** Le bandeau NET//FEED lit les flux RSS ou Atom de `feeds:` (le nom de chacun devant ses titres),
  une info à la fois ; le survol la garde, un clic ouvre l'article. Le réglage « Rythme du bandeau » règle le temps de
  chaque info. Sans flux, il montre l'état du homelab. Un fichier de phrases maison (`{ name: CHOOM, file: choom.txt }`,
  une phrase par ligne, à côté de la config) en glisse une au hasard toutes les cinq infos (`every`) ; une ligne
  `[SYS//NET] texte` s'affiche sous ce nom. Pendant une alerte critique, les phrases se taisent.
- **Lecteur de flux :** Miniflux ou FreshRSS ajoutent leurs non-lus au bandeau NET//FEED, avec les flux de `feeds:`.
- **Notes en Markdown**, éditées dans la carte, dans un dossier à soi (un coffre Obsidian, par exemple : `notes.dir`).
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
- **Terminal :** le journal en direct devient, après UNLOCK et son mot de passe à lui, le shell de Preemdesk ; tes
  machines connues y sont à un clic, la commande collée sans être lancée. Fermé, son LOCKED dit pourquoi : pas de mot
  de passe, lecture seule, ou visite de l'extérieur (voir [Le terminal](#le-terminal)). Maj+Échap sort du shell vers
  LOCK (Tab reste au shell) ; au doigt, une barre de touches (CTRL, ÉCHAP, TAB, flèches) suit l'écran. Le menu
  SOURCES de la carte retire du journal les sources trop bavardes (ping, Frigate…).

## Installer avec Docker

L'image ne contient rien de propre à une installation. Tout vit dans le dossier monté en `/data` :

| Dans `/data` | Ce que c'est |
|---|---|
| `preemdesk.yaml` | La config. Absente, Preemdesk écrit la démo au premier lancement ; chaque clé est décrite dans `config/preemdesk.example.yaml` |
| `.env` | Les secrets : clés d'API, mots de passe |
| `notes/` | Les notes de la carte Notes (ou un autre dossier, `notes.dir`) |
| `wallpapers/` | Les fonds ajoutés depuis les réglages |
| `history/` | L'historique que Preemdesk garde lui-même, et les captures de la boîte noire (`incidents/`) |
| `home/` | Le dossier personnel du shell du terminal : clés SSH, `known_hosts`, historique |

Le dossier doit être inscriptible par l'utilisateur 1000 du conteneur : `chown -R 1000:1000 data`.

L'image existe sous trois noms : `latest`, le dernier état de la branche principale ; `0.2.3`, une version précise ;
`0.2`, la dernière correction de cette version. `latest` suit tout ; `0.2` ne prend que les corrections. Les versions
existent pour amd64 et arm64 (Raspberry Pi 4 et 5, en 64 bits), `latest` pour amd64 seulement : sur un Pi, prendre
une version. Ce qui change d'une version à l'autre est dans `CHANGELOG.md`.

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
| `PREEMDESK_PASSWORD` | Mot de passe admin en clair (réglages et terminal), qui l'emporte sur l'empreinte. Sans lui, le premier lancement le crée dans `/settings`. |
| `PREEMDESK_PASSWORD_HASH` | Son empreinte, écrite dans `.env` par le premier lancement ou Réglages › ADMIN ; pas à taper à la main. |
| `PREEMDESK_TERMINAL_PASSWORD` | Ancien mot de passe à part du terminal. Posé, le terminal le demande à la place du mot de passe admin (le journal de démarrage le rappelle) ; à retirer. |
| `PREEMDESK_AUTH_PASSWORD` | Mot de passe de la page entière, à part de celui de l'admin (voir [Accès à la page](#accès-à-la-page)). Sans lui, la page reste ouverte. |
| `PREEMDESK_READONLY=1` | Coupe toute écriture depuis l'interface, et le terminal. |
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
  - { kind: discord, url: "${DISCORD_WEBHOOK}" }
  - { kind: telegram, token: "${TELEGRAM_TOKEN}", chat: "123456789", min: critical }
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

- **Un mot de passe** (`PREEMDESK_AUTH_PASSWORD`, variable du conteneur) : un écran ACCÈS le demande, puis la session
  dure 30 jours, prolongée à chaque visite. Cinq erreurs, et l'adresse attend une minute, doublée à chaque nouvel échec.
  RÉGLAGES › SE DÉCONNECTER ferme la session de ce navigateur. Il n'y a pas de comptes : c'est une porte.
- **Un proxy d'authentification** devant Preemdesk (Cloudflare Access, Authelia, Authentik…), qui transmet la personne
  connectée dans un en-tête : `auth.header` le nomme. Preemdesk ne le croit que venu d'un proxy déclaré dans
  `zones.proxies` (l'adresse de Caddy) : n'importe qui peut écrire cet en-tête lui-même, et le journal signale une
  adresse qui essaie. RÉGLAGES affiche alors « connecté : » et son nom.

`auth.zones` dit qui doit s'identifier : `outside` (par défaut), les visites de l'extérieur seulement, et les écrans de la
maison restent libres ; `all`, tout le monde. S'identifier ne change pas ce que permet chaque zone : de l'extérieur, une
fois entré, on voit l'affichage, sans terminal, réglages ni écriture.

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
  proxies: [172.16.0.0/12]   # les proxys dont l'en-tête X-Forwarded-For est cru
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
Derrière un proxy, déclare-le dans `proxies` : une connexion de lui sans `X-Forwarded-For` devient extérieure.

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

## Le terminal

Par défaut, la carte Terminal est un journal qui défile : ce qui se passe dans le homelab, en direct. Son bouton
LOCKED ouvre UNLOCK : avec le mot de passe admin, redemandé à chaque fois, la carte devient un shell, pour
ce navigateur seul. LOCK le referme, comme 15 minutes sans rien taper. Le journal note chaque déverrouillage, chaque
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
