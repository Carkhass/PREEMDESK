# Journal des changements

Les versions suivent [SemVer](https://semver.org/lang/fr/) : avant 1.0, une version mineure peut changer le YAML,
toujours relu sans perte (l'ancien format se convertit au premier enregistrement).

## Non publié

- **Source Silo** (Silo Media Server) : ses flux, leurs affiches et ses derniers vus dans la carte Lecture, avec Plex,
  Jellyfin et Emby.
  - Une clé d'API limitée au droit `admin:monitor:read` suffit. Ni elle, ni les e-mails, ni les adresses des lecteurs
    n'arrivent au navigateur.
  - TESTER dit si l'adresse n'est pas un Silo, si sa version d'API n'est pas gérée, si la clé est refusée ou s'il lui
    manque le droit.
  - Débits `silo.lan` et `silo.wan` dans Flux, gravité `critical` par défaut, reconnu dans un `compose.yml` et par le
    scan réseau.
- **Carte GitHub, un seul dépôt lisible : colonnes équilibrées.** À gauche la matrice puis les actions récentes, à droite
  les pull requests ouvertes puis les derniers commits, un filet entre deux blocs. Chaque colonne se remplit pour
  elle-même, et les deux commencent à la même hauteur, les compteurs (issues, étoiles) au bord de celle de droite ; un
  dépôt avec trop peu d'actions ou de commits passe sur une seule colonne au lieu de laisser un trou.
- **Fini les fausses coupures des services.** Une panne n'est retenue qu'après 20 s sans aucune réponse, sur plusieurs
  relevés : la tuile, la barre de disponibilité et l'alerte basculent ensemble, et l'alerte compte depuis le premier
  raté. Un relevé manqué isolé ne laisse plus de barre rouge. Un service lent a jusqu'à 8 s pour répondre au second essai :
  il reste en ligne, avec son temps de réponse. L'historique déjà enregistré ne change pas.
- **Une alerte de disque ne se rétablit plus sur un relevé manqué.** Tant qu'une source de stockage ne répond pas, ses
  alertes de disque restent ouvertes, avec leur heure et leur état « vu » ; seule une vraie lecture les rétablit. La
  source muette garde sa propre alerte, et la carte Stockage ne montre pas ces valeurs retenues.
- Correctif : avec Glances pour seule source, la carte Alertes montrait les alertes de la démo.
- **Réseau local : un bouton `FILTRES` dans la barre de la carte.**
  - À gauche de `HORS LIGNE`, il ouvre un menu avec la connexion (Câble, Wi-Fi) et les types d’appareils, chacun avec sa
    pastille et son compte, plus `TOUT AFFICHER`. Cocher agit aussitôt sans fermer le menu ; Échap ou un clic dehors le
    ferme.
  - Dès qu’un appareil est masqué, le bouton s’allume et le dit (`FILTRES · 3`), sans rien déplacer autour de lui.
  - Choix gardés dans ce navigateur (`preemdesk.lan.filters`), jamais dans le YAML, et appliqués à l’export. Marche aussi
    en visite extérieure et en lecture seule ; en mode kiosque, pas de bouton et les masquages sont ignorés.
  - La roue crantée de la carte, à droite d’`EXPORT`, règle son rythme. Une roue crantée sans rien à régler ne s’affiche
    plus, sur aucune carte.
- **Glitch franc à l'arrivée et changement de desk sans changement de géométrie.**
  - La piste (`.track`) ne change plus de largeur ni de direction pendant le glissement : le desk qui part se superpose
    (`.desk.leaving`, `position: absolute; inset: 0`) et les deux desks glissent par `transform: translateX` (100 % → 0
    et 0 → -100 %, inversé dans l'autre sens), avec `contain: layout style` hors édition.
  - La mise en veille des animations du desk quitté (`.desk.off.sleeping`) et l'écriture de l'URL (`syncDeskUrl`) se font
    au repos après la fin du glitch ; `rootRem`, `Header` (cache de `placeAlert`), `measurePlateau`, `Services` (`fit`)
    et les roues crantées ne forcent plus de mise en page ni de démontage au changement de desk.
  - Le glitch démarre à l'arrivée, dès que la page est fluide (deux images < 50 ms, attente bornée à 300 ms), en
    animation CSS normale (sans boucle JS ni lecture de géométrie, `cw-glitch-tall` porté par `Panel.svelte`), sur
    toutes les cartes et leurs cadres intérieurs (socles de Services, groupes du dock), décalé de 35 ms (réduit s'il y a
    beaucoup de cadres pour finir ~500 ms après l'arrivée). Les grandes cartes (`cw-glitch-tall`) retrouvent le
    dédoublement rouge/cyan (`drop-shadow`) et des décalages ≥ 6 px avec des bandes ≤ 1/3 (jamais de carte noire).
- **POULS : retour instantané sur l’onglet Services.** Il reste monté, caché, sous les autres onglets, au lieu d’être détruit puis
  reconstruit à chaque retour. Les autres onglets se ferment toujours.
- **POULS : plus d’à-coup au retour sur Services.** La Galerie envoyait sa photo entière à la carte graphique à chaque retour. Elle
  est maintenant réduite à la taille de la carte, hors du fil d’affichage, et les six dernières restent prêtes.
- **POULS : un glitch au changement d’onglet.** Les cartes qui arrivent glitchent une fois, comme au changement de desk, avec le même
  dédoublement cyan/rouge, y compris sur le texte d’une grande carte seule (ALERTES), où le fond opaque le cachait.
- **Échelle de l’interface : les cartes se recalculent tout de suite.** Après un changement d’échelle, les mesures gardaient l’ancienne
  taille jusqu’au rechargement de la page.
- **POULS : la fiche de survol d’une sonde est à sa place.** Elle s’affichait trop bas, ou sortait de l’écran près du bord.
- **Culture et Galerie : la taille du texte n’est plus recalculée pour rien.** Revenir sur la carte ou recevoir les mêmes données
  relançait tout le calcul, qui force une mise en page à chaque essai. Seuls la boîte, l’échelle ou le texte le relancent.
- **POULS : la colonne de droite reste montée avec Services.** Météo, notes et galerie ne sont plus reconstruites pendant le glitch du retour.
- **Carte Alertes plus légère.** L'historique des dernières 24 h dessinait un élément par barre et par service (près de
  3 000), recalculés à chaque seconde et à chaque image d'un glitch. Les barres voisines du même état n'en font plus qu'un.
- **Tiroir du biomoniteur sur téléphone : bloc « EN CAUSE » entier.** Les maillons de la chaîne d'incident (`HÔTE`,
  `EN CAUSE`, `IMPACTÉS`) passent désormais à la ligne dans le cadre du tiroir (`min-width: 0`, `max-width: 100%`,
  `overflow-wrap: anywhere`), sans débordement ni texte coupé à 390 et 360 px.
- **Tiroir du biomoniteur fluide (POULS).** Ouverture et fermeture ne passent plus par une transition `grid-template-rows`
  recalculée à chaque image (22 à 26 recalculs par bascule) : glissement GPU en miroir (`transform` et `opacity`, tiroir
  hors flux pendant l'ouverture et la fermeture, entrée dans le flux synchronisée par `flushSync` en fin d'ouverture)
  synchronisé avec le contenu en dessous (`.deck`, et `.dock` sur mobile), contenu à taille constante sans jamais
  recouvrir les onglets, créer de vide en bas d'écran ni faire apparaître de barre de défilement (`overflow-y: clip` sur
  `.scene` pendant le glissement en bureau), reprise propre sur bascules rapides et bascule immédiate sans
  animations / `prefers-reduced-motion`.
- **Glitch calé sur le glissement.** Au changement de desk, le glitch part en même temps que le glissement : `glitchSections` lit
  les hauteurs d'un bloc puis décale chaque carte par `animation-delay`, cartes `cw-panel` d'abord. Services glitche au même
  moment sur POULS que sur les autres desks (100 ms de retard avant).
- **Glitch de carte sans écran noir ni frange rouge/cyan au changement de vue.** Sur les grandes cartes (`>= 260 px`,
  dont Services), `cw-glitch-tall` joue des bandes fines (15 % masqués au plus) et de brefs décalages sans `filter` sur
  toute la carte, et `goToDesk` ne glitche plus les sections imbriquées déjà dans une carte qui glitche ; les petites
  cartes restent sous 50 % avec leur allure et le glitch du logo ne change pas.
- **En-tête à la même place partout.** Il n'est plus 7 à 9 px plus haut sur les desks que sur la vue en étiquettes (POULS),
  et, réglé en bas, il y reste aussi sur la vue en étiquettes.
- **Bouton d'alerte dans l'en-tête.**
  - Il remplace l'onglet `ALERTE n` : une touche rouge à gauche de la loupe (ou des desks quand la disposition les lui
    colle), qui se réduit (nom → compteur → `! 1`) sans jamais couper un texte ni rien déplacer, à toute taille et avec
    l'en-tête en bas. Liste sous le bouton (`Entrée`/`Échap`, retour du focus, `VU`, `TOUT VU`, `ALLER`), état « vu »,
    puis `PLEX RÉTABLI` en vert (jamais en sourdine).
  - Le trait de l'en-tête garde seul son tracé ; les cartes des desks retrouvent leur place.
  - Losange rouge sur l'onglet du desk qui porte la carte ou la tuile en panne uniquement lorsqu'elle se trouve ailleurs.
  - Sur mobile / page empilée (`<= 1180 px`), le même bouton réduit à `! 1` (44 px), dans une case réservée en
    permanence, et liste en feuille depuis le bas avec cibles de 44 px.
- **POULS : alignement complet sur la gravité réglée (`critical` / `warning` / `info`).**
  - `gallery`, `facts` et `weather` ont désormais la gravité par défaut `info` (réglable dans l'onglet GRAVITÉ et
    acceptée dans leur schéma YAML) ; `plex`, `jellyfin`, `emby`, `caddy`, `traefik`, `npm`, `homeassistant`, `adguard`,
    `pihole` et `technitium` passent à `critical` par défaut (`tautulli` reste `warning`, toutes réglables dans l'onglet
    GRAVITÉ ; les alertes secondaires comme le filtrage DNS en pause, un certificat bientôt expiré ou une règle d'entité
    Home Assistant gardent leur propre gravité). Une gravité écrite dans le YAML gagne toujours.
  - Le POULS, le dock, les onglets, les cartes et les panneaux LCD suivent tous la gravité unique calculée par
    `alerts.js` : `critical` → rouge (`DÉGRADÉ`, « Alerte critique », tiroir rouge, tracé plat), `warning` → orange
    (`FONCTIONNEL`, « Avertissement », tiroir orange, tracé irrégulier — y compris un échec `main` Git avec `github` en
    `warning`, qui reste rouge dans la carte Git), `info` → silencieux (carte propre en gris, journal conservé). Les
    critiques par nature (disque/volume en défaut, quorum perdu, onduleur sur batterie) restent toujours rouges, et un
    incident prend la pire gravité de ce qu'il entraîne.
- **Vue à plusieurs dépôts et mesure DOM réelle de la carte Git (lot 5 & correctif `rem`).**
  - Dès 2 dépôts visibles (en carte grande ou étroite), affichage d’une vue d’ensemble avant le détail : `AUTO` choisit
    **Tuiles** (2 à 6 dépôts) ou **Tableau** avec bandeau « À traiter » (7 dépôts et plus, comptage strictement limité
    aux dépôts publics hors LAN) ; 1 dépôt reste en détail, petite carte inchangée.
  - Compartiment **VUE** (`AUTO / TUILES / TABLEAU / DÉTAIL`) dans la roue crantée, persisté dans `options.view`
    (`cardGit`, validé par le schéma YAML, documenté dans `key-docs` FR+EN), avec blocs masquables propres à chaque vue.
  - Clic ou `Entrée` sur un dépôt ouvre son détail dans la même carte (avec les onglets actuels) et ancre le bouton
    « ← TOUS LES DÉPÔTS » à l’endroit du clic ; `Échap` ferme le détail et rend le focus au dépôt quitté (sélection
    strictement locale au navigateur).
  - Tuiles resserrées avec matrice 12×7 bornée à cases quasi carrées (`<= ~25 %` de la tuile et `<= 7,5 rem`, total et
    semaine en cours à côté), la place libérée affichant PR ouvertes, dernières actions et derniers commits mesurés sur
    la hauteur réelle (mode compact sur tuiles basses à 6 dépôts, tuile sobre pour un dépôt illisible) ; tableau en
    `subgrid` aligné sans ellipse (version entière, lignes hautes enrichies à nombre de lignes libre), vrai bouton
    « +1 autre / +N autres » sur le bandeau (popover clavier + `Échap` + `FERMER`), mini-courbe SVG 12 semaines calibrée
    de 0 au maximum du dépôt, titres d'actions tronqués complétés par le commit de même `sha`, accord singulier/pluriel
    des issues (`0 issue` / `1 issue`) et aucun « req/h » dans l’en-tête.
  - Suppression complète des estimations en px fixes au profit de la mesure DOM synchrone en `rem` (racines 14 / 16 /
    19,2 / 28,8 px), cadre Activité toujours collé à sa matrice, rééquilibrage de `Derniers commits` entre colonnes et
    espaces insécables autour de « Administration : read ».
  - Activité 12 semaines en vue d’ensemble lue 1×/h de façon étalée (avec jeton : 2 dépôts toutes les 4 s au premier
    chargement ; sans jeton : 1 dépôt toutes les 20 s, uniquement si une carte active l’affiche) ; conflits PR en vue
    d’ensemble et petite carte lus avec jeton via `/pulls/{n}` seul sur les 3 PR ouvertes les plus récentes de chaque
    dépôt (toutes les 15 min, étalé ; « conflits non vérifiés » en infobulle sans jeton ou au-delà des 3) ; trafic,
    actions toutes branches et actions par PR (5 plus récentes) lus pour le dépôt ouvert, relu en direct au rythme de la
    carte (`< 2 000 req/h` pour 20 dépôts avec jeton, `<= 48 req/h` sans jeton avec réserve pour commits et `main`) ;
    réponses hors LAN strictement identiques avec/sans dépôts privés et zéro lecture supplémentaire sur un dépôt privé.
- **Retours d’essai réel de la carte Git (lot 4).**
  - Versions lues via `/releases?per_page=10` (même rythme, un seul appel) : brouillons toujours ignorés (dedans comme
    dehors), dernière stable retenue sinon dernière pré-version signalée `pré-version`.
  - Titre du commit ou de la PR (`display_title` nettoyé, sinon repli sur le commit connu par `sha`) affiché avec le nom
    du workflow et le `sha` discret, sans jamais couper un titre long.
  - Pied de carte sans jeton indiquant le rythme réel de Preemdesk calculé depuis `anonTtlsFor` (ex. « Sans jeton :
    relevé toutes les 15 min » pour 1 dépôt, FR + EN ; toujours neutre hors LAN).
  - État « en cours » unifié en point cyan (animé uniquement lorsque les animations sont permises) sur toutes les vues
    (petite carte, onglets, en-tête, actions, PR et commits).
  - `Dépôt` puis `Activité commits` placés en premier en haut à gauche (ordre de lecture et de tabulation aligné sur
    l’ordre visible), `Dépôt` visible en haut de l’APERÇU en mode étroit même avec un seul dépôt (avec `Activité`
    dessous dès que la hauteur le permet), remplissage dynamique par colonne selon la hauteur libre (jusqu’à 15 commits
    lus en un seul appel, agrandissement d’Activité/Trafic sur l’espace restant) et alignement en haut des lignes
    « Pages vues ».
- **Source GitHub (`github`), lecture REST v3 et filtrage extérieur.** Liste `propriétaire/nom` validée strictement sur
  `https://api.github.com` fixe, jeton fin facultatif en `.env` (jamais renvoyé ni suivi en redirection), cache serveur
  avec ETag `304`, détail des PR et trafic chargés pour le dépôt regardé seul, respect de `Retry-After` et
  `x-ratelimit-reset`, isolation des pannes par bloc (`403`, `202`, `404`, JSON invalide, taille bornée). Hors LAN,
  les dépôts privés ou de visibilité inconnue disparaissent de tous les chemins (carte, alertes, historique) et le
  trafic ne part jamais ; aucune donnée Git n’entre dans l’assistant, MCP, la boîte noire ni les bilans.
- **Correctifs ETag, workflows en cours et cibles tactiles Git.** Suppression systématique de l’ETag lors d’une
  éviction (`401`/`403`/`404`) et `If-None-Match` envoyé uniquement si `goodData` existe (y compris après `202`) ;
  repli sur la dernière exécution terminée de `main` pour un workflow encore en cours sur un nouveau commit (les
  workflows supprimés ne comptent plus) ; cible tactile `>= 44 px` rétablie sur `.small-more-btn` sous
  `@media (pointer: coarse)` et prise en compte dans `planSmallRows`.
- **Finitions d’affichage et robustesse clavier de la carte Git.** Remplissage maximal selon la hauteur réelle en
  petite carte et carte étroite 1080p avec mention `+N` dès qu’un élément est masqué ; déplacement automatique des
  derniers commits en colonne droite sous l’activité lorsque le trafic est absent (masqué, 403 ou visite extérieure) ;
  espace après le point médian des auteurs de PR ; annulation/ignorance des réponses tardives d’onglets et file
  d’attente des cases dans la roue crantée.
- **Isolation extérieure de la carte Git.** Paramètre `?repo=` limité aux dépôts configurés (et uniquement publics
  hors LAN) avant toute lecture ou création de clé de cache ; suppression de la sélection partagée serveur
  (`lastSelected`) ; réponses strictement identiques hors LAN entre un dépôt privé et un nom inconnu ; `note`,
  `rateLimited` et `rateResetAt` neutralisés hors LAN.
- **Fiabilisation des lectures GitHub.** Rétention `stale` sur erreur passagère (pas de fausse fin de panne) avec
  éviction immédiate des données privées sur `401`/`403`/`404` ; backoff exponentiel 1→15 min sur toutes les erreurs,
  un seul essai sur `401` pour toute la source et déduplication des requêtes simultanées ; actions de la branche
  principale lues à part (`?branch=`) sans PR de forks et agrégées par workflow sur le dernier commit ; état des PR
  déduit de `/actions/runs?head_sha=…` (retrait du droit inexistant `Checks`) ; rythme et budget `< 50 req/h` sans
  jeton quel que soit le nombre de dépôts (1 à 20).
- **Alertes et démo GitHub.** Échec de la dernière action de la branche principale remonté dans la carte Alertes
  (gravité réglable, une seule alerte par dépôt, disparue au retour au vert, sans doublon avec Automatisations) ;
  données de démo dans `mock.js` exposées dans `?demo=1` (sonde `POULS`, onglet `GIT` de `DESK` et mobile, sans
  ajouter de desk ni modifier `NETWORK`).
- **Carte `GIT` adaptative (petite, étroite 560–999 px, grande ≥ 1000 px).** S’adapte à sa largeur et sa hauteur
  réelles sans défilement ni texte rogné : en petite carte, les dépôts à traiter passent sur une ligne quand la hauteur
  manque puis dans `+N à voir` avec le compte exact par état ; en carte étroite, Actions et PR passent en premier et
  Activité + Trafic dans le second onglet (tient sur un écran 1080p) ; en grande carte, Activité seule passe à
  26 semaines avec des cases proportionnées, le trafic sans droit facultatif « Administration : read » se masque d’une
  phrase courte, et la roue crantée écrit `options.hide` dans le YAML en rendant le focus à la roue sur Échap.
- **Topologie, `PLAN 2D` redessiné.** Le réseau en haut, un bloc par hôte avec ses invités dedans, le stockage et le
  réseau local. Le texte prend la place disponible, sans jamais être coupé.
  - De l’air entre les blocs, et un couloir par lien : deux liens ne se longent jamais de près et se croisent à angle
    droit, l’un sous l’autre. Un point marque un vrai branchement.
  - Des équipements réseau sur plusieurs rangées restent tous reliés à la box.
  - Aucun lien ni débit ne passe sur la légende, le titre ou l’état du système.
  - Les hôtes, le stockage et le réseau local sont des socles de leur couleur, fond et cadre : ils se détachent d’un
    coup d’œil. Leurs tuiles restent neutres. Une panne prend tout le bloc en rouge, avec une croix.
  - Un logo par machine et par service, celui de son genre quand le service n’est pas connu. Il grandit dans une tuile
    qui n’a que son nom à montrer.
  - Les conteneurs Docker se montrent en logos chez l’invité ou l’hôte qui les porte. Celui en panne est rouge et nommé ;
    le nom des autres se lit au survol, ou au clavier avec les flèches.
  - L’épaisseur d’un lien dit la vitesse du câble, écrite dessus, et la légende l’explique dès qu’au moins un câble a
    une vitesse lue. Sans vitesse lue, le lien reste fin et la légende d’épaisseur ne s’affiche pas.
  - Les invités qui portent un rôle réseau (`proxy`, `dns`, `broker`) gardent leur casse d’invité dans leur hôte au lieu
    de rester en tout-majuscules ; les équipements du haut, les hôtes et le stockage restent en majuscules.
  - Le compteur d’anomalies inclut les conteneurs en panne (sans doublon avec un nœud du graphe, hors éteints et non
    surveillés) en `3D ISO` comme en `PLAN 2D`, dans la carte et en plein écran ; en 3D, le compteur nomme les éléments
    en panne au survol et au clavier.
  - Une machine isolée ne montre que ses propres liens, chacun avec son débit posé sur lui.
  - Un tunnel VPN y nomme tous ses conteneurs, sans « +1 » ; le type et l’adresse d’un invité restent ensemble.
  - La carte montre une version allégée qui suit sa taille, pannes d’abord ; le plein écran montre tout. Le plan y prend
    toute la place : la fiche d’une machine s’y pose au clic, du côté opposé, et repart avec le choix.
  - Zoom sous le pointeur à la molette ou au pincement, déplacement à la souris et au doigt, parcours au clavier.
  - Relâcher la souris hors du plan ne le laisse plus suivre le survol, et le premier appui du doigt après un glissé
    compte.
  - Une panne ou une mesure qui change ne déplace rien.
- **Topologie `3D ISO` : la scène ne suit plus le survol** après un bouton de souris relâché hors d’elle.
- **Réseau local : étiquettes sur les arcs Wi-Fi et palette mieux différenciée.** Chaque arc de couleur d’une borne
  affiche sa classe et son nombre (`ORDINATEURS · 8`), raccourcis puis retirés quand la place manque, présents aussi
  dans l’export (anonyme compris). Les classes `tv` (`#3d7eff`) et `home` (`#809126`) sont mieux séparées du mauve
  (`computer`), du rose (`phone`) et du sable (`server`).
- **Réseau local : un appui compte de nouveau** après un glissé au doigt. Le premier, dans le vide, était ignoré.
- **`EXPORT` sur la carte.** Le bouton est à côté de `3D ISO` et `PLAN 2D`, sans passer par le plein écran, et donne
  toujours le schéma complet. Les polices sont dans le fichier : un SVG ouvert seul garde son allure.
- **Anonymisation complète des exports.** Conteneurs derrière un VPN, textes écrits à la main, domaines publics, volumes,
  services, appareils, IPv6 et numéros de VM ou LXC restaient lisibles ; ils sont maintenant remplacés dans les trois
  schémas. Dans le Plan 2D, les logos des services laissent la place à ceux de leur genre.
- **Bouton actif d’un en-tête de carte.** `3D ISO`, `PLAN 2D` et tout bouton à état gardent leur accent dans les cinq
  styles de titre, survol compris, avec un trait plein en plus de la couleur. Le style `tab` ne le montrait pas du tout.
- **En-tête : plus de tremblement.** Quand le titre se décode, il garde la largeur de son texte final : les desks, les
  boutons et l’heure ne sautent plus de quelques pixels à chaque relais avec le logo.
- **Services dans `POULS`.** En tuiles `L`, la matrice du bilan prend toute la largeur de sa colonne et gagne en hauteur
  (près de 40 % avec une cinquantaine de services). En `S`, elle reste compacte.
- **Services en anglais.** Le groupe `AUTRES` s’appelle maintenant `OTHER`.
- **Ligne sous le titre.** L’espace manquait entre la version et le point médian (`V0.13.3 · PVE-01`).
- **KVM : actions ATX plus sûres.**
  - `ATX ON`, `ATX OFF` et `RESET` demandent une confirmation. L’ordre est figé au premier clic et tombe avec
    `ANNULER`, Échap, un clic ailleurs ou après 4 s.
  - Une impulsion refusée par le KVM s’affiche comme un échec, avec sa raison.
- **Config, Terminal et réglages.**
  - Un fichier qui contient `columns` et `plateau` s’enregistre sans clé en double, commentaires gardés.
  - Le journal du Terminal vit dès que la carte est ajoutée, sans recharger la page.
  - L’onglet `YAML` se rouvre dès que la dernière clé en clair est passée dans `.env`.
- **Réseau local.** Ouvrir une fiche décale la scène à gauche au lieu de masquer le radar Wi-Fi ; Échap ferme la
  fiche sans quitter l’onglet de `POULS`.
- **Tablette `POULS`, en-tête, Compose, `/login`, `/settings` et Boîte noire.**
  - `POULS` en tablette (`<= 960 px`) : dock et scène empilés, carte Services sous les onglets. De 761 à 1180 px,
    ouvrir une sonde ne fait plus planter la page, et la carte ouverte suit la rotation.
  - Mode édition : plus de doublon du bandeau de statut quand la bibliothèque est ouverte, `#edit-library` sous
    l’horloge, badge `EN PARTIE FACTICE` sur une seule ligne.
  - Salutation toujours entière, réduite à la case du titre à toutes les largeurs.
  - Languette `ALERTE` : à cheval sur la ligne d’en-tête sur desktop, sans toucher la première carte ni les onglets
    de desks ; masquée sous le plein écran `TOPOLOGIE`.
  - Import `docker-compose.yml` : `CONFIGURER →` sépare l’URL API (`host:port`) de l’URL de tuile Traefik, avant
    comme après l’import ; bouton `RÉANALYSER` et cases à cocher accentuées.
  - `/login` et `/settings` : reprise du focus après un mot de passe refusé, boutons `COPIER` sur les extraits
    MCP/Webhook, pied de formulaire flexible.
  - Boîte noire : hauteur du contenu quand la capture n’a pas de courbes.
- **Glances et anglais.** Gravité par défaut (avertissement) pour Glances, visible dans l’onglet `GRAVITÉ` ; plus
  d’espace avant les deux-points en anglais (`SYSTEM:`, `SORT:`, `RAM:`).
- **Plusieurs Proxmox.**
  - Les invités d’un même cluster n’apparaissent qu’une fois, sur le nœud qui les porte, et gardent leur historique
    si un nœud tombe.
  - Un NAS monté par un autre Proxmox montre son propre remplissage (`volume: pve-garage/nas`).
  - Ressources, Sauvegardes et l’assistant ne comptent plus deux fois les invités d’un cluster déclaré par plusieurs
    nœuds. Sauvegardes et son alerte retiennent la plus récente de tous les nœuds : un invité sauvegardé ailleurs
    n’est plus « jamais sauvegardé », et un nœud en panne est nommé. Les machines déjà choisies dans Ressources
    restent choisies.
  - La carte Sauvegardes ne plante plus quand deux sources ont une sauvegarde du même nom ; le motif d’un échec ou
    d’un nœud sans réponse se lit en entier, même dans une colonne étroite.
- **Topologie.** Une fiche trop longue se condense puis défile (souris, doigt, clavier), un nom long passe à la ligne et
  les titres de zone restent entiers.
- **`POULS` sur tablette.** Biomoniteur lisible, Stockage sans recouvrement, Services entier. Les vues restent visibles
  même sans sonde.
- **En-tête.** Les desks trop nombreux passent à la ligne au lieu de couvrir le logo.
- **KVM.** La carte suit l’état après une impulsion, notée dans le Terminal. Titre `KVM//PIKVM`.
- **Réglages.**
  - `NETTOYER` demande confirmation et ne retire de `.env` que les variables affichées.
  - Des cases cochées vite ne se perdent plus.
  - Boutons de l’import Compose et extraits à copier corrigés.
- **Assistant.** Une réponse refusée par Telegram ou Discord est notée au journal du serveur ; un effacement raté du
  journal s’affiche.
- **Test de débit.** Une erreur du serveur ne compte plus comme une mesure.
- **wg-easy.** L’aide annonce les versions réellement lues, 13 et 14.
- **Incidents.** Un conteneur et sa tuile comptent pour un seul service touché : le biomoniteur, le dock et l’alerte
  donnent le même nombre.
- **Terminal et `NET//FEED`.** Les résumés s’accordent : `1 téléchargement`, `1 conteneur actif`, `1 service en ligne`.
- **Freebox en anglais.** La bande du Wi-Fi s’écrit `2.4 GHz`.
- **Énergie.** Les nombres suivent la langue : `0,70 €/j` en français, `0.70 €/day` en anglais.
- **Tarif électrique.** La fiche de la carte Énergie montre les tarifs déjà enregistrés et n’écrit que les champs changés.
- **README et captures (FR et EN).** Mise à jour de `README.md` et `README.fr.md` (86 sources, KVM sur IP, imprimantes
  3D, sauvegardes externes, Syncthing/S3, CI/n8n, Ollama, Topologie Plan 2D et export anonymisé, Réseau
  local/Wake-on-LAN, panels LCD, webhook d’événements, Prometheus `/metrics`), nouvelles captures `desk`, `pulse` et
  `reseau`, vue `pulse-minimal` et animations GIF du mode édition (`edition`).
- **Accès en HTTP direct.** `TESTER` (Débit) et `Revérifier les services` ne sont plus refusés sans reverse proxy HTTPS.
  `RETIRER` le mot de passe de page fonctionne, avec ou sans proxy.
- **Réglages, onglet `API`.** qBittorrent, Transmission, Deluge, SABnzbd, NZBGet, SNMP, Ollama et Zabbix se testent et
  s’enregistrent de nouveau.
- **Réseau local sous Safari.** Échap ferme la fiche sans quitter l’onglet, même après un clic dans son texte.
- **`POULS` au toucher.** L’infobulle d’une sonde ne reste plus figée après un appui ou une rotation ; elle s’affiche
  toujours à la souris et au clavier.
- **Sauvegardes Proxmox vers PBS.** La taille d’un conteneur s’affiche, toutes archives additionnées, au lieu de « — ».
- **Services.** Le nom d’un service passe de nouveau avant sa mesure : il n’est plus coupé en 1920 × 1080.
- **Panels LCD.**
  - Tuile DNS en anneau : le pourcentage seul au centre, « bloquées » dessous, plus rien sur l’anneau.
  - Les courbes du CPU (oscilloscope, lignes de crête) prennent la couleur du thème du panel et suivent un changement
    de thème en direct, aussi dans l’aperçu du Studio.
  - Tuile Stockage en anneau : le détail d’un volume tient dans l’anneau, sur deux lignes au besoin.
  - Tuile Stockage en anneau : le nom de chaque volume passe sous son anneau, en entier, sur plusieurs lignes au besoin.
- **Terminal.** Le shell ouvert prend les couleurs du nouveau thème aussitôt, sans couper la session.
- **Lignes de crête du CPU.** Tracées dès le premier relevé, sur la carte et le panel, animées ou non : le panel reprend
  les relevés gardés par le serveur, et un relevé seul se montre par un point.
- **Passage d’un desk à l’autre.** Le haut des titres de cartes n’est plus coupé pendant le glissement (styles à cheval,
  gravé et onglet), mode édition compris.
- **Source d’une carte.** Son nom reste cliquable quand toutes les sources sont déjà sur le desk : le menu les montre
  toutes, et celles d’une autre carte portent « déjà sur ce desk », sans pouvoir être choisies.
- **Changement de desk plus rapide.** L’onglet répond dès le clic, et le glissement part bien plus tôt sur un desk
  chargé : les cartes déjà vues ne se refont plus à chaque retour.
- **Recherche instantanée et fluide.** Le champ de l’en-tête répond dès le clic, se déroule depuis sa loupe et s’y replie,
  sans ralentir la page. Animations coupées, il s’ouvre et se ferme d’un coup.
- **qBittorrent récent.** `TESTER` accepte de nouveau de bons identifiants (réponse sans corps, vue sur la 5.3.2).
- **Services avec beaucoup de conteneurs.** Les noms ne sont plus coupés tant que la carte a de la hauteur libre ; sinon,
  ils défilent seuls. La mesure d’un service s’affiche en entier ou pas du tout.

## 0.13.3 — 28 décembre 2026

- **Sécurité.** Des versions 0.11.0 à 0.13.2, la page `/panels` transmettait au navigateur les réglages complets des
  sources, clés et mots de passe compris. L’adresse d’une source qui contient des identifiants pouvait aussi partir dans
  un lien du tableau de bord. Seuls le nom et le type des sources partent désormais. Mets à jour, puis renouvelle les
  clés de tes sources si d’autres que toi ont pu joindre ton instance.

## 0.13.2 — 27 décembre 2026

- **Parcours premier démarrage & ergonomie (`/settings`, `POULS`, plateau, recherche).**
  - Scan réseau : `GET /api/settings/scan` via `requireSessionRead` (fini le `403` à l’ouverture), pré-remplissage de
    `host` (`apcupsd`/`nut`) et case Services décochée par défaut sur les sources sans interface HTTP (`docker`,
    `apcupsd`, `nut`), libellé `Adresse de la tuile Services` distinct, et accord singulier/pluriel (`1 hôte sondé`).
  - `/settings`, Bambu Lab & Services : case `Ajouter sa tuile dans Services` décochée par défaut sur toutes les
    sources sans interface HTTP (`bambulab`, `snmp`, etc.) avec avertissement explicite si cochée sans adresse,
    suppression du champ `Adresse à ouvrir` sur la fiche `Bambu Lab (LAN MQTT)`, SNI TLS omis sur adresse IP
    (RFC 6066), détection de fermeture prématurée de socket MQTT, remontée des messages d’erreur explicites au `TESTER`
    Bambu Lab (`bambulab.server.js`), aperçu vidéo inline dépliable à la demande dans la carte `IMPRESSION 3D` (flux
    JPEG natif port `6000` sur Bambu A1/P1 via `/api/hardware/snapshot?stream=1`, rafraîchissement Moonraker/OctoPrint,
    cadrage élargi sans bandes noires), et icône loupe + raccourci `/` dans la recherche repliée (`Header.svelte`).
  - `/settings` : grille alignée sur `ADMIN`, panneau scan élargi (`62rem`), bandeau de transition vers le tableau de
    bord après ajout des premières sources, et bouton `TESTER` + aperçu du logo dans la fiche Services (`/api/settings/services/test`).
  - `POULS`, plateau, navigateur intégré & finitions : tiroir biomoniteur en flux normal animé par grille (sans masquer les
    onglets ni les cartes), texte `.bio-say` borné sans chevaucher l’ECG, `SONDES DU DOCK` en grille `auto-fit`, hauteurs
    par défaut relevées (`storage` `16×11`, `ups` `18×15`), `OnboardingCoach` masqué avec les réglages/desks ouverts et
    décalé hors de la bibliothèque, `EditBar` sur une ligne à `1440 px`, gestion `DESKS` respectant l’ordre avec `POULS`
    protégé et numérotation `DESK 2` exacte (conservation du desk actif après `ENREGISTRER`), `AlertTab` compact sur
    desktop pour ne pas mordre sur les cartes du haut, `ServiceFrame` sans chevauchement ni latence dans le nom d’onglet,
    `.search-hits` au premier plan et champ vidé au saut sur un desk distant, `ResizeObserver` `Header` différé en rAF,
    `tag={t('STOCKAGE')}`, `tag={t('INVITÉS')}`, suppression du doublon `NOTES//NOTES`, placeholder `apcupsd` neutre, et alignement `<select>`.
  - Bibliothèque de cartes, mobile, `/panels` & `/settings` (tour 3) : masquage par défaut des cartes déjà `POSÉE`
    avec bascule `POSÉES (n)` et regroupement compact des variantes multi-sources dans `#edit-library`, message de
    plateau plein affiché dans le tiroir, libellés `DESKS` alignés sur l’ordre visible, badge `TOPOLOGIE` filtré si
    aucun nœud, `SONDES DU DOCK` compactées, `Matrix` et `services` sans débordement et leurs `ResizeObserver` en rAF,
    retour d’erreur sur `POST /api/services/recheck`, mobile `390×844` sans chevauchement (`AlertTab` non flottant en
    haut, salutation bornée, ticker et `.zen-line` sans césure), `ÉNERGIE` sans scrollbar horizontale, prévisualisation
    `/panels` avec bandeau critique non masquant et disques SMART sans partitions, `SuggestInput` ouvert au focus,
    gouttière sticky sur `YamlEditor`, et contraste recherche renforcé.
- **Alertes (`VU` / `TOUT VU`) & languette `AlertTab`.** Conservation de l’état « vu » lorsqu’une panne de service se
  replie sous un incident parent (`foldedIds` dans `alerts.js`), protection contre les réponses `poll('alerts')` tardives
  après un clic `VU` (`AbortController` / génération par clé dans `+page.svelte`), ajout d’un bouton `TOUT VU` dans le
  biomoniteur POULS (`LabelsView.svelte`), et repositionnement de `AlertTab` sous la ligne du header sur desktop
  (`>= 1181px`) pour ne plus masquer les onglets centraux de `DeskNav` (`Header.svelte` : ignore `.alert-dock[hidden]`).
- **Énergie (`ÉNERGIE`) : en-tête aligné.** Déplacement du sélecteur de plage (`24 H ▾` via `CardMenu`) et de la roue
  crantée (`CardGear`) de `aside` vers `tagAction`, alignant le titre en haut et ses commandes juste à droite.

## 0.13.1 — 26 décembre 2026

- **Correctif assistant Discord (`TypeError: t is not a function`).** Dans la passerelle Discord (`discord.server.js`),
  la déstructuration du paquet `{ op, d, s, t }` masquait l'import `t()` de traduction lors de la réception de `READY` ;
  renommée en `t: event`, et ajout d'un garde-fou AST dans `tests/i18n.test.js` interdisant tout masquage de `t()`.

## 0.13.0 — 26 décembre 2026

- **Tests E2E Playwright en CI & correctif Topologie.** Ajout d'une suite Playwright (`npm run test:e2e`, 6 parcours sur
  serveur isolé : santé, POULS/desks, Topologie 3D/2D/plein écran, recherche clavier, mode édition, `/settings`, mobile)
  exécutée avant le build Docker, et correction d'un `state_unsafe_mutation` sur le `focusout` de `TOPOLOGIE`.
- **Traduction anglaise complète (interface et serveur).** Avec `locale: en-GB`, le plan 2D de la topologie, les exports
  SVG/PNG, la bannière d'erreur de configuration, les cartes Automatisations et Fichiers & Sync et les alertes d'onduleur
  passent en anglais ; les messages du serveur aussi : réglages, tests de connexion, validation du YAML, imports, scan
  du réseau, erreurs des sources, journal du conteneur. Dates et nombres de la carte API et taux de disponibilité suivent
  la langue. Une config en erreur dès le démarrage s'explique dans sa propre `locale`. Un test AST refuse désormais tout
  texte accentué écrit hors de `t()`.
- **Lot 5 — Nouvelles cartes & intégrations homelab (validées en labo pour Backrest, Kopia, Garage S3, Syncthing & RDAP).**
  - **Imprimantes 3D (`IMPRESSION 3D`) & KVM sur IP (`KVM // IP`).** Support natif de **Bambu Lab** (TLS MQTT LAN
    port 8883 sans dépendance externe), **Klipper / Moonraker**, **OctoPrint** (avancement, couches, températures
    buse/plateau/chambre, bobines AMS, aperçu caméra proxy `/api/hardware/snapshot`) et **PiKVM / JetKVM / NanoKVM**
    (état ATX, signal HDMI + aperçu, ISO monté, ouverture console, impulsion ATX réservée au mode admin +
    `PREEMDESK_ACTIONS=1`).
  - **Sauvegardes hors Proxmox unifiées (`SAUVEGARDES`).** Ajout de **Backrest (Restic)** (format Protobuf-JSON en
    colonnes), **Kopia** (ouverture de session + jeton CSRF), **Borgmatic** (JSON ou `/metrics`) et **Duplicati** dans
    la carte `backups`, avec filtres **`TOUS`** | **`HORS PROXMOX`** | **`PROXMOX`** et pastille moteur.
  - **Stockage & Fichiers (`FICHIERS // SYNC & S3`).** Nouvelle carte `sync` pour **Syncthing** natif (dossiers,
    %, pairs en ligne, conflits/erreurs) et **MinIO / Garage S3** (nœuds/disques, quota, stats par bucket) avec
    compatibilité YAML descendante pour les anciennes sources `kind: api` nommées `syncthing`.
  - **CI / Automatisations (`AUTOMATISATIONS // CI`) & IA locale (`IA`).** Nouvelle carte `automations` (**GitLab CI**,
    **Woodpecker CI**, **n8n**) et extension de la carte `ai` avec un onglet **`LOCAL`** pour **Ollama / Open WebUI**
    (modèles chargés en VRAM, quantification, contexte et jauge GPU).
  - **Hyperviseurs & Réseau alternatifs.** Intégration native d’**Incus / LXD** et **XCP-ng / Xen Orchestra** dans
    `node`/`guests`/`storage`, **pfSense** et **MikroTik (RouterOS REST)** dans `router` (+ IP WAN), **wg-easy**
    (WireGuard) dans `remote`, et suivi RDAP d’expiration des **domaines** (`domains:`, redirections `rdap.org` suivies)
    dans `certificates`.
- **Lot 4 — Export & Topologie totale 2D (`PLAN 2D`).**
  - **Vue Plan 2D (`PLAN 2D`) en arbre horizontal & plein écran.** Bascule avec glitch rouge/cyan entre **`3D ISO`** et
    **`PLAN 2D`** (`src/lib/widgets/topology/blueprint.js` & `Blueprint2D.svelte`) : hyperviseurs alignés côte à côte
    dans un périmètre Cluster translucide, invités accrochés sous leur tronc avec bords extérieurs exposés vers de
    larges allées verticales, pistes d'isolation rendues au premier plan sans chevauchement de pilules, stockage/volumes,
    périphérie LAN (`+ LAN`), zoom (`70 %`–`320 %`) et déplacement. Bouton plein écran en bas à droite avec ouverture et
    extinction CRT alignées sur le navigateur intégré (`ServiceFrame`).
  - **Export SVG / PNG avec anonymisation.** Bouton **`EXPORTER`** réservé à la vue plein écran de `TOPOLOGIE` (`3D ISO`
    et `PLAN 2D`) et présent sur `RÉSEAU LOCAL` (`lan`), générant un SVG vectoriel autonome ou un PNG HD 2× avec option
    **Anonymiser** (IP, MAC, domaines privés et noms d'hôtes/appareils).
- **Services : tri manuel en vue `L`.** Le réordonnancement par glisser-déposer et flèches du clavier (`ORDRE : PERSO`)
  fonctionne désormais directement sur la grille de tuiles en vue **`L`** sans repasser par la vue **`S`**.
- **Lot 3 — Onboarding & Découverte.**
  - **Import `docker-compose.yml` dans `/settings`.** Analyse d'un Compose collé ou chargé (onglet `SERVICES` ›
    `IMPORTER DOCKER COMPOSE`), détection des ports publiés, étiquettes `preemdesk.*`, règles `Host(...)` Traefik et
    relais réseau `gluetun` (`network_mode: service:...`), sélection case par case des tuiles à ajouter, création des
    API sans secret requis et pré-remplissage `CONFIGURER →` dans l'onglet `API` pour celles nécessitant une clé.
  - **Scan réseau léger dans `/settings` & premier lancement.** Sonde LAN explicite à la demande (onglet `API` ›
    `SCANNER LE RÉSEAU`, protégée par session admin sur le LAN et limitée aux plages privées RFC1918 `/24` max)
    identifiant Proxmox, Home Assistant, `*arr`, Plex, Jellyfin, Portainer, Shelly, NUT, Node Exporter, Glances…, avec
    ajout en tuile ou pré-remplissage d'API en un clic. Écran de premier lancement enrichi de raccourcis directs
    (`/settings?tab=sources&open=scan` et `/settings?tab=services&open=compose`).
  - **Labels Docker `preemdesk.*` étendus.** Support complet de `preemdesk.icon`, `preemdesk.meta`,
    `preemdesk.severity` (`info`/`warning`/`critical`), `preemdesk.frame` (`true`/`false`), `preemdesk.ignore` (`true`)
    et `preemdesk.api` / `preemdesk.api.url`.
- **Lot 2 — Énergie & notifications étendues.**
  - **Carte Énergie & source Shelly.** Nouvelle carte `ÉNERGIE` (`energy`) agrégeant la puissance en direct (NUT,
    `apcupsd`, prises/compteurs **Shelly** Gen1/Gen2/Gen3, sondes Linux **RAPL** de Node Exporter et capteurs W/kW
    **Home Assistant**), la courbe historique (`1 H` / `24 H` / `7 J`) et les cumuls journaliers/mensuels persistés dans
    `/data/history/energy-totals.json`. Tarif électrique configurable dans `preemdesk.yaml` ou directement dans la roue
    crantée de la carte : entité Home Assistant prioritaire (ex. EDF Tempo / Nordpool), sinon heures creuses ou tarif
    fixe `€/kWh`.
  - **Notifications Slack, Matrix et Apprise.** Ajout des destinations `slack` (Webhook entrant), `matrix` (Client-Server
    API avec jeton et salon) et `apprise` (`apprise-api` avec tag/URLs/jeton) aux côtés de Discord, Telegram, ntfy,
    Gotify, Pushover et Webhook.
- **Lot 1 — Confort, consommation & webhook d'événements.**
  - **Conteneurs & Services (conso et filtres).** La carte `CONTENEURS` gagne des pastilles de filtre (`TOUS`,
    `EN DÉFAUT`, `ARRÊTÉS`, `GOURMANDS`), une recherche en direct et des micro-barres CPU/RAM sous les chiffres. La carte
    `SERVICES` gagne les options `Afficher conso` (`options.usage` / `appearance.serviceUsage`) et `Jauge de conso`
    (`options.usageBar` / `appearance.serviceUsageBar`, barre 2 px désactivable) dans sa roue crantée, affichant la
    consommation CPU/RAM sur les tuiles (`S` et `L`) et puces sans appel Docker supplémentaire quand Conteneurs est déjà
    relevé.
  - **Mode édition (`Ctrl+Z` / `Ctrl+Y`).** Historique Annuler / Rétablir par desk et écran en mode édition
    (`Ctrl+Z`, `Ctrl+Shift+Z` / `Ctrl+Y`, plus boutons `↺` / `↻` dans la barre d'édition) couvrant glissers,
    redimensionnements, verrous, ajouts/suppressions et onglets.
  - **Webhook d'événements entrants (`POST /api/events`).** Réception sécurisée par jeton Bearer dédié
    (`PREEMDESK_EVENTS_TOKEN_HASH`, géré dans `/settings` › Admin), poussant les événements externes (Watchtower, Restic,
    Home Assistant, scripts cron…) dans le fil en direct du `TERMINAL`, levant des alertes auto-expirables dans POULS
    (résolubles par `level: "ok"`) et déclenchant une capture Boîte Noire sur incident `critical`.
- **Durcissement des mots de passe (`scrypt` + `PREEMDESK_AUTH_PASSWORD_HASH`).** Le mot de passe de page accepte
  désormais une empreinte `scrypt` (`PREEMDESK_AUTH_PASSWORD_HASH`, configurable dans `/settings` › Admin ou via
  `npm run hash-password`), et les anciens mots de passe en clair (`PREEMDESK_PASSWORD`, `PREEMDESK_AUTH_PASSWORD`)
  sont vérifiés via un hash `scrypt` dérivé en mémoire (défense en profondeur).
- **Confort, Réglages & À propos.** Survoler un disque dans la carte Stockage affiche son infobulle complète (modèle,
  capacité/type, verdict SMART, température et usure SSD) ; la bibliothèque du mode édition range les cartes par
  rubriques déroulables (ouvertes automatiquement lors d'une recherche) ; la carte Culture adapte sa police sans couper le
  texte ; le menu Réglages gagne une section **À propos**, des boutons **Fermer** / **Se déconnecter** uniformisés et
  une barre machine mono-source plus compacte.
- **Hyperviseur multi-sources, Cluster Proxmox & PULSE animé.** La carte `HYPERVISEUR` passe en mode `merge` : une
  seule source garde la vue détaillée, tandis que 2+ sources cochées (ou un Proxmox appartenant à un cluster) affichent
  une baie rack condensée avec bandeau de synthèse (`EN LIGNE`, `CPU MOY`, `RAM MOY`, `TEMP MAX`), lames réorganisables
  (`ORDRE`, glisser-déposer ou `↑ / ↓`, `options.order`), action **Déclarer éteint** (`switchedOff`) et Focus accordéon
  au clic (RAM, load, invités, disques, réseau, `TOP ▸`, HA). Les clusters Proxmox (lecture seule `PVEAuditor`) sont
  détectés automatiquement dans leur propre socle avec quorum/votes, ressources HA et migrations en cours ; le tiroir du
  biomoniteur PULSE s'anime de manière fluide sans bloquer les alertes des hôtes déclarés éteints.
- **Cartes Culture et Galerie.** CULTURE raconte les anecdotes « Le saviez-vous » de Wikipédia et ce qui s'est passé à la même
  date, année en grand (source `facts`, sans clé, français ou anglais). GALERIE montre des images plein cadre (source
  `gallery`) : recherche Wallhaven, image du jour de la NASA avec son texte à côté, dossier du serveur ou album Immich, au choix dans sa roue
  crantée ;
  elles passent toutes par Preemdesk, et les photos personnelles restent sur le réseau local.
- **Services : les titres de socle s'ouvrent, et ça se voit.** PROXMOX, PORTAINER… deviennent un bandeau cliquable sur toute
  sa largeur, flèche toujours visible ; un socle sans adresse garde un titre simple.
- **Services : plus de tuiles empilées.** Sur un petit écran, un socle avec beaucoup de conteneurs garde ses tuiles lisibles et
  la carte défile, au lieu de les superposer. En L, les colonnes se répartissent en regardant tous
  les socles ensemble : quelques services de plus dans l'un n'écrasent plus les tuiles d'un autre.
- **Topologie 3D Holo & zoom.** Éclairage directionnel 3 faces, liseré spéculaire, ombres de flottaison,
  silhouettes matérielles (baies sur NAS, fentes + jauge RAM sur les VMs, anneau signal sur les équipements réseau),
  pistes PCB à impulsions animées et cadres de zones nommés au sol (`01 // BORDURE & ACCÈS`, `02 // HYPERVISEURS`,
  `03 // STOCKAGE & VPN`). Les étiquettes passent sur cartouches sombres anti-collision avec ancrage d'hôte à
  l'avant-gauche, la fiche `DATA` en biais s'enrichit de l'hôte, des invités et des connexions cliquables, la rotation
  3D accepte clic gauche ou clic droit glissé, et un zoom molette + boutons loupe (`−` / `+` / `%`, 72 % à 165 %) règle
  la distance.
- **PULSE : dock unifié, onglets soudés et personnalisation.** Le dock des sondes devient une carte chanfreinée fixe sur
  1 colonne étroite avec onglets `HÔTE` / `RUBRIQUE` soudés à 45° et vrais `.cw-socle` internes (machines solo regroupées
  dans `MACHINES`, puces cliquables sans doublons, aucune alerte redondante quand le biomoniteur est actif). Les onglets
  de la scène se soudent au haut de la carte active (`SERVICES` + `ALERTES` + `TERMINAL` par défaut), avec un bouton `+`
  pour ajouter/retirer librement les autres cartes (`labels.tabs`) et une liste déroulante cochable `Accueil`
  (`labels.home`) ouvrant la colonne de droite à toutes les cartes compactes configurées (Onduleur, ICE, Box, Débit, IA…).
- **Services : 2 tailles (`S` et `L`), colonnes uniformes et bascule instantanée.** Suppression de l'ancienne vue `L` au
  profit de `S` (lignes) et `L` (tuiles fixes, ex-`M` ; `md` accepté comme alias YAML), choix rangé dans la roue crantée,
  allocation de colonnes entières par socle pour des tuiles de largeur uniforme, mise à jour optimiste immédiate et
  préservation du cache serveur lors des changements d'options d'affichage des cartes.
- **Flux : vue macro PCB 45° sur toutes les vues.** Pistes orthogonales chanfreinées à 45° sans chevauchement (couloirs
  séparés et sorties débordantes en bas), hôtes repliables en cartes macro (`DÉPLIER` / `REPLIER`) à puces cliquables,
  verrouillage complet du chemin amont/aval au clic et légende-filtre cliquable.
- **Mode édition remanié & retour au dernier desk.** Barre d'édition en 3 zones avec dimensions écran en pixels et en
  cases, onglets de changement de desk intégrés à l'en-tête, confirmation `VIDER ?` en 2 clics et tiroir `BIBLIOTHÈQUE`
  ancré à droite par défaut. Quitter `/settings` ou `/panels` ramène désormais sur le dernier desk (ou PULSE) visité.
- **Cartes : Double Bezel, titre Onglet, normalisation des hauteurs et vues Stockage.** Nouveau cadre `Double Bezel`
  (`appearance.cardFrame: bezel`), titre `Onglet` biseauté à 45° (`appearance.cardTitle: tab`) avec boutons d'action en
  onglets emboîtés stables, hauteurs de cartes normalisées entre styles, et 4 modes d'affichage dans la roue crantée de
  la carte Stockage (`Barres`, `Anneau`, `Baies`, `Colonnes`).

## 0.12.0 — 23 décembre 2026

- **Réseau local (lisibilité dense & robustesse).** Les switchs SNMP chargés (`> 8` ports actifs) rangent leurs appareils
  en colonnes verticales en bus PCB sous la façade ; la fiche `DATA` s'escamote au repos et s'ouvre en tiroir superposé
  au clic ; contrôles de zoom (`−` / `+` / `1:1`, `Ctrl`+molette) et déplacement, responsive `@container` mobile/colonnes,
  dédoublonnage MAC, switchs en cascade, détection d'uplink SNMP corrigée et support de plusieurs répéteurs Wi-Fi.

- **Modèle IA local dédié (`preemdesk-assistant-3b`).** Un modèle léger de 2 Go (`Q4_K_M`, Apache 2.0, affiné sur
  `Ministral-3-3B`) spécialisé dans le diagnostic de pannes homelab FR/EN et les 17 outils de Preemdesk est publié sur
  Hugging Face (`Carkhass/preemdesk-assistant-3b-GGUF`). Il tourne sans GPU sur un mini-PC CPU (AVX2, ≥ 4 Go RAM libre)
  via `llama.cpp` ou Ollama ; réglages recommandés dans le guide.
- **Assistant IA plus léger pour les modèles locaux.** Le diagnostic automatique et l'outil `incident` envoient un
  dossier texte compact (3 à 4× moins de jetons, même format que « Copier le diagnostic »), les lectures `services` et
  `containers` sont allégées (détail sur les défauts et les plus actifs, noms seuls pour le reste) et le délai par appel
  passe à 120 s pour les serveurs CPU.
- **PULSE : accès direct à l'historique et à la boîte noire.** Un bouton HISTORIQUE dans l'en-tête du biomoniteur ouvre
  l'historique des alertes, la disponibilité et les captures passées ; dans le tiroir d'incidents, les chaînes de
  conteneurs sans service dédié retrouvent aussi leur bouton BOÎTE NOIRE.
- **Mode admin.** Un seul UNLOCK, avec le mot de passe admin, ouvre le terminal, l'assistant et Wake-on-LAN : depuis
  Réglages › MODE ADMIN, le LOCKED du terminal ou directement la bulle de l'assistant, sans passer par les réglages. Un
  badge ADMIN dans l'en-tête le rappelle, et son LOCK referme tout, comme 15 minutes sans rien faire (prolongées à
  chaque frappe, message ou action).
- **Réveiller un appareil (Wake-on-LAN).** En mode admin, RÉVEILLER dans la fiche d'un appareil éteint de la carte Réseau
  local, ou dans Réglages › MODE ADMIN où se cochent les appareils permis. Coupé par défaut : `PREEMDESK_ACTIONS=1`
  le permet. Sous Docker, il faut un relais ou le réseau de l'hôte (voir le guide).
- **Services : la taille M ne défile plus là où L tient.** Quand ses rangées débordent, elle resserre ses tuiles ;
  dans une carte très basse, en M comme en L, seul le nom reste, au lieu d'une seconde ligne coupée.
- **À savoir : `PREEMDESK_TERMINAL_PASSWORD` n'existe plus.** Le terminal s'ouvre avec le mot de passe admin ; sans mot de passe
  admin, crée-le dans `/settings`. La variable, encore posée, ne sert plus à rien et le journal de démarrage le dit.
- **Invités en colonnes.** Large, la carte Invités range ses machines en colonnes équilibrées, d'environ 17 cases au
  moins : deux dès 34 cases de large, trois dès 50. Un hyperviseur coupé en deux reprend son titre dans la colonne
  suivante. Quand la carte en réunit plusieurs, chacun a son socle, comme dans Services.
- **Stockage de plusieurs machines.** Le nom de la source, dans le titre de la carte Stockage, ouvre des cases à cocher :
  chaque machine cochée a son socle, avec ses volumes et ses disques, en colonnes quand la carte est large. Ici comme pour les Invités, le
  choix s'applique à la fermeture de la liste : la carte ne se recharge qu'une fois. Son
  titre dit alors « 4 SOURCES », avec leurs noms au survol.
- **Roue crantée sur le trait.** Avec les titres « à cheval » et « gravé », la roue crantée et les autres commandes de la
  carte prolongent le titre au lieu de s'afficher dessous : le contenu gagne la ligne qu'elles gardaient vide.
- **Titre gravé plus lisible.** Un peu plus grand, avec le // entre le nom et la source : HYPERVISEUR//PROXMOX.
- **Correctif : disposition impossible à enregistrer (400).** L'ordre des cartes sur téléphone réunit celles de tous les
  desks et le serveur le refusait au-delà de 40 : plus aucun changement de disposition ne passait. Un refus dit
  maintenant quel champ est en cause.
- **Les cœurs et les températures de chaque Proxmox.** Une source Proxmox prend l'adresse de son propre Node Exporter
  (Réglages › API, « Adresse des sondes », ou `sensors` dans le YAML) : sa carte Hyperviseur montre chaque cœur et ses
  températures. Jusqu'ici, seul le premier Proxmox en avait, par la source Sondes, qui marche toujours.
- **Quatre styles de titre pour les cartes.** Réglages › Cartes › « Titre des cartes » (`appearance.cardTitle`) :
  classique (l'étiquette pleine, inchangée et par défaut), posé (deux plaques, le nom puis la source), à cheval (ces
  plaques sur le trait du haut) ou gravé (le titre dans le trait). Hors du classique, l'heure du dernier
  relevé s'inscrit dans le trait du bas. Aucun ne prend de hauteur ; à cheval et gravé en rendent quand la carte n'a
  rien à droite de son titre.
- **Flux : des tuiles découpées.** Chaque machine a un fond teinté à sa couleur, les angles du bas coupés et une
  excroissance à la largeur de son sous-titre, à la place du rectangle.
- **Services : des socles en colonnes, mieux détachés.** En taille M, les socles se rangent côte à côte comme en S et
  en L, chacun sur sa part de largeur, ses tuiles de haut en bas ; sur un écran étroit, ils s'empilent. Dans les trois
  tailles, chaque socle devient une petite carte dans la carte (angles coupés, liseré, fond un peu plus clair) au lieu
  du simple filet qui les séparait.
- **Scène du réseau local.** Nouvelle carte RÉSEAU//LAN : chaque appareil là où il se branche. À gauche le câble en
  circuit imprimé, la box en routeur dessiné en relief sous le globe d'Internet et ses débits, et un fil par port
  jusqu'à l'appareil, les ports rangés sous elle, sa couleur disant la vitesse ; un port qui voit plusieurs appareils (un switch non géré) se déplie,
  son fil se traçant vers chaque appareil, et le reste de la scène glisse, zoome et se recentre en douceur pour lui faire place ; chaque switch
  SNMP dessiné comme sur sa carte, un fil par port d'après sa table d'adresses (BRIDGE-MIB, Q-BRIDGE-MIB). À droite le
  Wi-Fi en constellations, une par borne : plus un point est loin du centre, plus son signal est faible, et l'arc dit
  sa classe. Le débit en direct suit chaque appareil Wi-Fi de la Freebox et chaque appareil seul sur son port. Des
  filtres à bascules (câble, Wi-Fi, hors ligne, classes), retenus dans le navigateur, comptent les appareils en ligne
  (et les hors ligne quand on les affiche) ; une fiche au clic. La scène s'adapte à sa place : plots dépliés sauf s'ils sont
  trop nombreux, bornes empilées à droite et agrandies dans la place libre (un clic
  sur une borne l'agrandit et rapetisse les autres ; un clic dans le vide ou Échap désélectionne), plus de noms sur une grande carte. Les
  appareils hors ligne s'affichent en liste à gauche de la scène. Adresses MAC
  et IP restent au serveur ; de l'extérieur, les appareils n'ont pas de nom.
- **Nommer un appareil du réseau.** `devices:` dans le YAML nomme un appareil par son adresse MAC, avec sa classe si
  on veut : ce nom remplace celui de la box ou du routeur dans la liste des appareils de la carte Box. En coulisse, la
  Freebox, OpenWrt et OPNsense rendent leurs appareils dans une même forme (classe, Wi-Fi ou câble, borne, signal),
  premier pas vers une scène du réseau local ; cette liste reste au serveur.
- **Les crêtes de l'Hyperviseur ne repartent plus vides.** Au retour sur la page (onglet mis en veille par le
  navigateur, mise à jour), elles reprennent aussitôt les derniers instants de la machine. Preemdesk garde lui-même les
  derniers relevés de charge par cœur, même page fermée par son relevé de fond de 30 s (Unraid, Node Exporter, Glances,
  TrueNAS, Synology ; Proxmox et Beszel, par les pages ouvertes), et les écrit à l'arrêt du conteneur. Rien à installer
  sur les machines. Quand les points espacés du fond laissent la place à ceux de la page, l'échelle se resserre en
  douceur au lieu de sauter.
- **Notifications Pushover.** Sixième destination de notification (`kind: pushover`, `api.pushover.net/1/messages.json`),
  avec jeton d'application et clé utilisateur stockés dans `.env`, appareil et son en option, priorités adaptées à la
  gravité (basse pour les rétablissements/bilans, normale pour les avertissements et essais, haute pour les critiques — ou
  urgence `priority: 2` avec `retry`/`expire` sur option `emergency: true`) et lien cliquable vers Preemdesk.

## 0.11.1 — 20 décembre 2026

- **Une page ouverte suit les mises à jour.** Après une nouvelle image, un onglet resté ouvert se recharge seul au lieu
  de garder l'ancien code, qui pouvait écrire des réglages à l'ancienne (la taille des tuiles Services appliquée à
  toutes les cartes). Il attend la fin d'une édition, d'un aperçu ou d'une saisie ; un panel `/panel/<id>` se recharge
  tout de suite. La version du build ne va qu'au réseau local et aux visites identifiées, comme pour `/api/health`.
- **Guide (FR et EN) : un panel sur un mini-écran.** La recette pour ouvrir `/panel/<id>` au démarrage : Raspberry Pi
  OS (Chromium lancé par labwc, connexion automatique, mise en veille, trousseau), FullPageOS, DietPi, tablette Android
  ou iPad, et la session d'accès.

## 0.11.0 — 20 décembre 2026

- **Panels LCD : Preemdesk sur les petits écrans de rack.** La page `/panel/<id>` est taillée pour les mini-écrans :
  2U 7,84" `1280×400`, barre 8,8" `1920×480`, 5" et 7" `800×480` / `1024×600`, carré 4" `480×480`, portrait
  `400×1280` ou dimensions libres. Texte et jauges suivent la taille de l'écran : lisible de loin, sans vide. Chaque
  tuile se règle comme une carte du tableau : CPU en barres, anneau, battement ECG, oscilloscope ou crêtes ; RAM en
  barres, anneau, niveau ou matrice ; anneau pour l'onduleur, le stockage, le DNS et les services ; barres crantées
  ou néon. Une page fixe ou plusieurs qui tournent (glisser au doigt, flèches `‹` `›`), un en-tête de 32 px en
  option, un léger décalage contre le marquage de l'écran (`shift`) et l'alerte critique en plein écran. Le studio
  `/panels` (RÉGLAGES › `PANELS LCD →`) les compose avec un aperçu à l'échelle exacte et écrit `panels:` dans le YAML.
- **Source SNMP et carte Switch.** Les switchs Cisco, Omada, MikroTik et tout matériel qui parle `IF-MIB` se lisent
  en SNMP v2c ou v3, en lecture seule ; communauté et clés restent dans `.env`. La carte **Switch** dessine la
  façade, ports RJ45 et SFP+, de 8 à 48 ports et plus, et un clic sur un port ouvre sa fiche. Elle n'alerte que pour
  les ports surveillés (`watch`, à cocher dans sa roue crantée) et les erreurs actives, montre le budget PoE et passe
  en vue condensée à toute taille (`options.compact`). Mesures de tuile : `snmp.up`, `snmp.rate`, `snmp.poe`.
- **Source Zabbix : les problèmes en cours.** Lecture seule de l'API, de Zabbix 7 et 6.4 à 5.4 et 6.0 LTS (repli
  automatique). Les problèmes à partir d'une gravité choisie (`minSeverity`, de 0 à 5, Avertissement par défaut)
  rejoignent la carte Alertes, le biomoniteur, les notifications et les panels LCD, chacun avec son lien vers
  Zabbix ; `ignoreAck` écarte ceux déjà acquittés. Plusieurs instances possibles (`kind: zabbix`), logo et mesure de
  tuile `zabbix.problems`.
- **OPNsense : VPN et services.** La source lit aussi les tunnels WireGuard, OpenVPN et IPsec, et l'état des
  services du pare-feu. La carte BOX y gagne deux lignes, le compte et le détail au clic, masquables dans sa roue
  crantée (`vpn`, `services`), et les panels LCD en donnent le résumé. `watch` nomme les services et tunnels
  critiques : leur arrêt lève une alerte, sans fausse alerte pour un nomade déconnecté ou un service optionnel.
  Mesures de tuile : `opnsense.vpn`, `opnsense.services`.
- **Le journal d'un conteneur, en direct.** Sur le réseau local, chaque ligne de la carte Conteneurs a un bouton
  **LOGS** : son journal rafraîchi toutes les 2 s, derrière le mot de passe admin (déverrouillage sur place), secrets
  masqués. Filtre, 100 à 1 000 lignes, pause, suivi automatique, effacement et copie.
- **Chaîne d'impact : plusieurs parents, des partages et le Caddyfile.**
  - Un conteneur connaît toutes ses dépendances, plus seulement la première. Si Redis tombe derrière une app qui a
    aussi Postgres, la panne se range sous Redis, et la boîte noire le suit.
  - Des conteneurs qui tombent ensemble sans autre cause et partagent un montage (NFS, SMB, volume nommé) se rangent
    sous ce partage : une panne, une alerte.
  - Sans API d'admin, Caddy se lit dans son Caddyfile (option `caddyfile`, fichier monté en lecture seule) : chaque
    tuile retrouve le conteneur ou l'adresse que Caddy lui sert.
- **Une carte réglée dans la vue en étiquettes n'y touche que là.** La régler en fait une copie propre à cette vue,
  et le desk d'où elle vient ne change pas. Les options de la carte Services (taille S, M ou L, groupement par
  gestionnaire, conteneurs compacts, ordre) s'enregistrent par carte ; une config existante garde ses réglages
  `appearance.*`. La bibliothèque ne dit plus une carte « posée » dans une vue en étiquettes.
- **Carte Services : chaque groupe a son filtre** (merci à `bayrameker`). Les groupes personnalisés, importés de
  Homepage ou venus des étiquettes Docker ont leur bouton, en capitales comme les autres. Trop nombreux, ils passent
  à la ligne en desktop ; sur téléphone, la rangée défile. Si le groupe choisi disparaît, la carte revient à TOUS.
- **Disponibilité : les pannes brèves ne s'effacent plus** (merci à `bayrameker`). L'arrondi au dixième pouvait
  gommer une panne, une dégradation ou une maintenance courte de l'historique long (tranches de 30 min et de 6 h) et
  des bilans. Les tuiles non surveillées ou éteintes exprès ne comptent plus dans le taux.
- **Docker Compose : `./data` reste hors de Git et de l'image** (merci à `bayrameker`).
- **Guide (FR et EN)** : monter un coffre Obsidian dans le conteneur (`notes.dir`), et où se pose une carte selon
  qu'elle lit une source ou plusieurs.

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
