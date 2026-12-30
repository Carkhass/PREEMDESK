# Design system Preemdesk

Thème « cyberware », adapté au dashboard.

## Couleurs de base
| Token | Valeur | Usage |
|---|---|---|
| `void` | `#000000` | fond (OLED) |
| `line` | `#2a2a2a` | liserés, bordures |
| `line-soft` | `#1c1c1c` | séparateurs, pistes de barres |
| `text` | `#b4b4b4` | texte courant |
| `bright` | `#e2e2e2` | titres, valeurs |
| `label` | `#8a8a8a` | libellés mono (minimum pour le contraste) |
| `yellow` | `#fcee0a` | jaune cyberware, avertissements |
| `red` | `#ff1a1a` | danger, aberration du glitch |
| `cyan` | `#3ad6e0` | aberration du glitch, secondaire |
| `green` | `#7ad46a` | OK / up |
| `pink` | `#ff2a8a` | fin de dégradé, pression I/O |
| `violet` | `#9a6cff` | milieu du dégradé signature, groupe infra |

## Thèmes (accent / secondaire / dégradé)
| Thème | Accent | Secondaire | Dégradé (`--accFill`) |
|---|---|---|---|
| jaune | `#fcee0a` | `#3ad6e0` | uni |
| cyan | `#3ad6e0` | `#fcee0a` | uni |
| rose | `#ff2a8a` | `#3ad6e0` | uni |
| signature | `#9a6cff` | `#3ad6e0` | `#3ad6e0 → #9a6cff 55% → #ff2a8a` |
| synthwave | `#ee227d` | `#30c0b7` | `#fd8083 → #ee227d 55% → #30c0b7` |

`--accFill` sert aux étiquettes, au logo, à l'horloge (texte en dégradé via `background-clip:text`).
Couleurs de groupe des services : médias = accent, maison = secondaire, infra = `#9a6cff`, outils = `#7ad46a`.

## Fonds
- **oled** : noir pur.
- **crt** : tube cathodique : lueur de phosphore au centre (couleur du thème), grille verticale de
  phosphores RVB de 3 px, vignettage, bande claire qui descend en 7 s. Aucune ligne horizontale :
  elles relèvent des scanlines.
- **neon** : grille en perspective (SVG, 55vh, masque vers l'horizon) aux couleurs du thème
  (dégradé si le thème en a un), ligne d'horizon lumineuse, lueur dans le ciel ; ciel rose pour synthwave.
- **retro** : un wallpaper synthwave dessiné une fois sur un canvas (`theme/retro-scene.js`), sans animation : soleil
  à bandes dégressives, sol en grille, et une vallée entre deux massifs en polygones (les horizons ville et baie, et le fond
  logo, sont retirés). La scène s'élargit selon l'écran, le soleil reste au centre. Palette par thème :
  - jaune : soleil `#fcee0a → #ff8a1f → #ff2a8a`, grille `#3ad6e0`
  - cyan / signature : soleil `#3ad6e0 → #9a6cff → #ff2a8a`, grille `#3ad6e0` / `#9a6cff`
  - rose : soleil `#fcee0a → #ff8a1f → #ff2a8a`, grille `#ff2a8a`
  - synthwave : soleil `#ffd36e → #fd8083 → #ee227d`, grille `#30c0b7`
  - **P4** : animer (défilement doux de la grille, éléments latéraux).
- **custom** (« image » dans le panneau) : une image en `cover` centré, sans animation, choisie dans une grille de vignettes.
  D'abord les cinq fonds livrés (`static/wallpapers`, WebP de 2560 px et vignettes de 384 px, déclarés dans
  `NATIVE_WALLPAPERS` : circuit, métal, vague, ville floue, mégapole ; nommés sans extension dans le YAML,
  `wallpaper: circuit`), puis celles de l'utilisateur, ajoutées depuis le compartiment Ambiance ; sur téléphone, haute de `100lvh` pour ne pas se redimensionner quand la barre d'adresse se
  replie. JPEG, PNG ou WebP fixes, 16 Mo et 8192 px de côté au plus, 30 images au plus (`theme/wallpaper.js` : format lu
  dans le contenu, nom assaini). Chacune a sa vignette WebP de 384 px, faite par le navigateur à l'ajout (ou à la première
  ouverture de la grille pour une image plus ancienne), vérifiée par le serveur (256 Ko et 640 px au plus) et rangée dans
  `config/wallpapers/thumbs/`. Rangées dans `config/wallpapers/` (ou `PREEMDESK_WALLPAPERS`), servies par
  `/api/wallpapers/[name]` ; le YAML retient le nom choisi (`appearance.wallpaper`) et l'oublie si l'image est retirée.
  En production, `adapter-node` refuse les corps de plus de 512 Ko : lancer le serveur avec `BODY_SIZE_LIMIT=17M`.

## Cartes (panneaux)
- **logo** : le badge PREEMDESK en grand (`theme/brand.js`, `theme/logo-scene.js`), au-dessus d'un sol en grille où il
  se reflète, avec la devise et des repères de viseur aux coins. Badge plein, sur l'accent ou le dégradé du thème, avec ses lignes
  de balayage. Le contour décalé prend la fin du dégradé,
  ou la seconde couleur du thème. Dessiné une fois, comme le fond rétro.
- Angles coupés haut-droit et bas-gauche, **12 px** (`clip-path` sur le fond, le `::after` de `cw-panel`, jamais sur la carte : Firefox redessinerait la carte à chaque image d'une animation qu'elle contient), liseré 1 px `#2a2a2a` par
  anneau `clip-path: polygon(evenodd, …)` (`@utility cw-ring`, 12.41 px sur la diagonale). Réglable dans Ambiance : couleur (`cardEdgeColor` :
  gris, principale ou secondaire du thème) et épaisseur (`cardEdge`, 1 à 4 px, `--edge-w`, `--edge-c`) ; les
  panneaux de réglages (`cw-settings`) gardent 1 px à l'accent.
- Reflet : `linear-gradient(160deg, rgb(255 255 255 / .07), transparent 45%)`.
- Petit triangle d'accent dans le coin haut-droit.
- **holo** : `rgba(0,0,0,opacité)` net. **verre** : `rgba(14,12,26,opacité×0.8)` + `backdrop-filter: blur(14px) saturate(160%)`
  (n'a d'effet que sur fond neon/retro). Opacité réglable 30–100 % (100 : cartes opaques, sans flou) (défaut 85 : en dessous, les libellés passent sous 4.5:1 là où le soleil rétro est le plus clair).
- Étiquette de titre (« tag ») : fond `--accFill`, texte noir, mono gras .7rem, interlettrage .14em,
  coupe en diagonale à droite (`polygon(0 0,100% 0,calc(100% - .5rem) 100%,0 100%)`). **Validé.**
- Titre des cartes (`cardTitle`, Réglages › Cartes) : `classic` (cette étiquette), `placed` (deux plaques : le nom sur
  l'accent, la source en blanc sur `#242424`, soulignée d'accent), `straddle` (ces plaques, 1.3rem, à cheval sur le trait
  du haut), `engraved` (nom et `//` à l'accent, source en blanc, .9rem, dans le trait ouvert, suivi d'un repère de 1.6rem)
  et `tab` (onglet plein couleur principale + texte noir, hauteur 1.3rem, biseau exact à 45° soudé au haut de la carte,
  commandes d'action en boutons-onglets sombres emboîtés à 45°). `placed`, `engraved` et `tab` gardent exactement la
  hauteur utile de `classic` (0 px perdu) ; seul `straddle` conserve un léger retrait haut (+0.25rem). Cadre des cartes
  (`cardFrame`) : `simple` (trait seul) ou `bezel` (Double Bezel : filet interne discret + équerres 45° sur les deux
  chanfreins, épaisseur synchronisée avec `cardEdge` 1 à 4 px). Hors `classic` : « relevé 14:32:05 » dans le trait du
  bas, en `#a4a4a4`. Cartes seulement : réglages, menus et fenêtres gardent l'étiquette.
- Tuiles du flux : fond à 16 % de leur couleur (30 % au survol), angles du bas coupés, triangle blanc en haut à droite,
  excroissance de .7rem en bas à droite, à la largeur du sous-titre ; sans sous-titre ou carte trop basse, pas d'excroissance.

## Typo
- Titres / texte : **Rajdhani** 500–700. Données, libellés : **JetBrains Mono**.
- Polices importées par graisse entière (`@fontsource/…/400.css`), jamais par sous-ensemble (`latin-400.css`) : ces
  fichiers-là n'ont pas d'`unicode-range`, et `ch` retombe à 0,5 em au lieu de la largeur d'un caractère mono.
- Libellés : mono .68rem, MAJUSCULES, interlettrage .16em, `#8a8a8a`.

## Effets
- **Glitch du logo** : rafale de 0.42 s à intervalles irréguliers (réglage `logoGlitch`, 0–100, environ toutes les 4.6 s à 50), tranches `clip-path: inset()`,
  `translate`, `drop-shadow` rouge `#ff1a1a` / cyan `#3ad6e0`. Titre avec `text-shadow` 2px rouge / -2px cyan.
- **Artefacts** : traits et symboles au hasard autour du logo, à rythme irrégulier (réglage `artifacts`, 0–100).
- **Décodage** du titre au chargement puis toutes les 20 s (`decode()`, glyphes `!<>-_\/[]{}=+*^?#01ABCDEFXYZ`).
- **Glitch d'événement** (`cw-glitch` 0.42 s) sur un panneau quand un événement le concerne
  (ex. détection Frigate → panneau caméras) ; 0.21 s à l'appui sur un de ses boutons.
- pastilles d'état qui pulsent,
  curseur de terminal, bandeau NET//FEED défilant (45 s), comète qui visite tour à tour les courbes de la carte Ressources.
  Bandeau et comètes ont leur vitesse (`tickerSpeed`, `cometSpeed` : lent ×1.6, normal, rapide ×0.6 sur la durée ; `cometSpeed: off` retire les comètes).
- Scanlines : overlay optionnel de lignes horizontales, sur tous les fonds, intensité 0–100 % (défaut 0).
- Ouverture des réglages : un trait s'élargit depuis le bouton, la fenêtre se déroule, glitchs rouge/cyan
  à l'ouverture et à la fermeture (`holo-open` 0.34 s, `holo-close` 0.2 s).
- Texte trop long : fondu à droite, défilement au survol ou au focus (`cw-marquee`), rien au repos.
- Halo (`cw-halo`) : sur les éléments encadrés, à leur couleur (flux, stats ICE, caméras) ;
  par le texte sur les compteurs ; anneaux, barres crantées et graphiques à leur couleur. Jamais sur le cadre d'une carte ni sur les listes de texte.
- Alerte : toujours rouge `#ff1a1a` avec un halo marqué (`cw-alert-text`, `cw-seg-alert`). Le jaune est une
  couleur de thème, jamais un niveau d'alerte.
- Menus de réglage : toujours `CardMenu`, avec le glitch commun `cw-menu` (0.18 s à l'ouverture, 0.12 s à la fermeture).
- Séries de données : `--acc`, `--sec`, `--d3`, `--d4`, définies par thème. Le test `palette des thèmes` vérifie le
  contraste sur noir (≥ 4,5:1) et la distance OKLab entre elles et avec le rouge, l'orange et le vert d'état.
- Rouge réservé à ce qui est tombé ou critique ; orange (`--color-warn`) pour ce qui se dégrade. Réglage `effects` :
  `permanent`, ou `state` (points sains fixes, logo animé seulement pendant un incident non vu).
- Alerte critique : sur ordinateur (`>= 1181 px`), le texte s'inscrit directement dans le trait du pouls sous l'en-tête
  (`PLEX HORS LIGNE · 2 MIN`, `PLEX · CADDY HORS LIGNE`, `PLEX HORS LIGNE +4` ou titre propre d'une alerte non-panne),
  avec un espace permanent d'environ +15 px en `rem` entre l'en-tête et les cartes (0 px de décalage à l'arrivée ou au
  départ, aucun espace supplémentaire sur un desk en étiquettes POULS qui garde son biomoniteur), cible cliquable ≥ 32 px
  à la souris et ≥ 44 px en `pointer: coarse`, liste déroulante dessous (`VU`, `TOUT VU`, `ALLER`, `FERMER` à la place
  du bouton) et losange rouge sur l'onglet d'un autre desk portant la carte/tuile en panne. Une fois vue, seuls restent
  le trait rouge calme et une petite marque pour rouvrir ; à la résolution : vrais battements verts et `PLEX RÉTABLI`
  (jamais en sourdine), puis fondu. Gyrophare, intrusion, rythme lent et son restent en option. Sur mobile (`<= 1180 px`),
  puce biseautée `× 1 PLEX` (réduite à `× 1` si la place mesurée manque) à côté des réglages et feuille depuis le bas
  avec cibles 44 px partout.
- Taille de l'interface : `scale`, 80–130 % (défaut 100), multiplie la taille racine.
- Tout effet coupé si `prefers-reduced-motion` ou réglage `animations: false`.
- Mode léger (`lightMode`) : fond noir, sans glow ni glitch ni scanlines, plus aucun mouvement. Seules les pastilles d'une
  anomalie clignotent, à deux états, sauf sous `prefers-reduced-motion`.

## Grille et responsive
- En-tête : à gauche, l'identité et les desks (où je suis) ; à droite, la recherche, les boutons et l'horloge.
  En édition, ces quatre blocs se placent à la main (voir Grille). Le titre
  et le badge (ou le logo `brand`) s'y relaient : 12 s de titre, 4 s de badge par défaut (`titleSeconds`, 4–120 ;
  `badgeSeconds`, 0–30), avec la coupure de signal du logo pour passage, et le titre se décode à chaque retour (`decodeMs`, 900 ms
  à l'apparition, un peu moins aux retours ; 0 : il apparaît d'un coup). Sans
  animation (réglage, mode léger, mouvement réduit) ou à `badgeSeconds: 0`, le titre reste seul ; sans glitchs, le
  relais se fait d'un coup.
  Tout se centre sur une même hauteur, soulignée 0.75rem plus bas d'un liseré fin à l'accent. Le titre et l'horloge
  font 2.2rem ; le badge 3.5rem, la hauteur du titre et de sa ligne de version réunis (moins sur écran bas, voir Grille). La recherche se replie en `>_` et s'ouvre au clic, avec `/` ou Ctrl+K. Le trait d'alerte critique s'inscrit dans cet interstice permanent sans rien couvrir. Sous 1180 px, deux lignes : le titre et l'horloge, puis les desks, la recherche
  repliée, la puce d'alerte éventuelle et les réglages (sans déplacer le logo ni les boutons). Sous 640 px, l'horloge
  disparaît (celle du téléphone suffit) et la recherche ouverte prend une ligne entière avec les réglages.
- Desktop : le plateau, hauteur `100vh` moins en-tête et bandeau, écart `--gap` de 0.75rem (`GAP_REM`), voir Grille.
- Taille racine : 16 px (1080p) · 14 px (≤1700 px de large ou ≤1050 px de haut) ·
  19.2 px (≥2400×1200, 1440p) · 28.8 px (≥3400×1950, 4K).
- < 1180 px : le plateau si la disposition la plus proche y tient, sinon une pile qui défile, dans l'ordre de `layouts.mobile`.
- Au doigt (`hover: none`), le premier tap active une carte (son liseré passe à l'accent) sans déclencher ce qu'elle contient :
  un tap maladroit en faisant défiler n'ouvre rien. Une fois active, la carte répond, et ses textes trop longs défilent ; un tap
  ailleurs ou un changement de desk la désactive.
- Au doigt (`pointer: coarse`), onglets, commandes et desks gardent une cible de 44 px, mais leur fond ne peint qu'une
  bande centrée de `--band` (2.1rem, `background-clip: content-box`) : ils gardent la taille d'une étiquette et
  tiennent sur sa ligne. L'étiquette prend la même hauteur.
- Sous 640 px, une carte à plusieurs vues (carte à onglets, vues du flux) les range dans son étiquette : « RESSOURCES ▾ »,
  « FLUX//ACCÈS ▾ » ouvrent la liste (`ViewMenu`, la chaîne restant en `.views-wide` sur grand écran). Les filtres
  de Services restent en chaîne, sur une ligne qui défile. Panneau d'apparence en plein écran ; terminal sans
  secondes, messages repliés sous eux-mêmes ; topologie empilée (scène, bande de cibles, fiche entière à plat) ;
  schéma du flux resserré, qui défile en largeur.

## Onglets et filtres des cartes

Toujours le style **Chaîne** (`cw-chain`, `cw-chain-item`) : des étiquettes emboîtées par leurs diagonales, à la place et à la
taille de l'étiquette de titre. Dans des onglets ou un filtre à choix unique, l'élément actif prend le fond de l'étiquette, ou
sa propre couleur avec `--chain-on` (groupes de services). Un changement d'onglet, de filtre ou de desk déclenche le glitch de
la carte, puis celui de chaque cadre qu'elle contient (les socles de Services), à 35 ms d'écart. Les commandes qui ne filtrent
rien (AGRANDIR, ORDRE, durée d'un graphique) gardent le filet de `cw-card-action`.

**Filtre à bascules** : chaque élément s'allume ou s'éteint sans toucher aux autres (classes et liens d'une topologie). C'est le
style de base de ces filtres : la forme de la chaîne, sans son fond plein. Allumé, le texte passe en blanc gras sur un voile
blanc à 10 %, souligné d'un trait d'accent de 2 px (`box-shadow: inset 0 -2px 0 var(--acc)`) qui suit les biseaux, comme les
choix du panneau de réglages ; éteint, il garde le gris de l'étiquette. Un élément qui a une couleur (une classe d'appareils) la
porte dans une pastille ronde de 0,5 rem avant son libellé, atténuée à 35 % quand il est éteint ; son compte suit le libellé.
Plusieurs éléments allumés côte à côte restent ainsi lisibles, là où des fonds pleins se fondraient en une seule barre.

Dans l'en-tête d'une carte, un seul écart : 0,25 rem entre l'étiquette, chaque commande et une chaîne prise en bloc, soit 12 px
visibles entre deux biseaux. Seuls les onglets d'une même chaîne s'emboîtent. La légende, poussée à droite, garde 0,5 rem ; trop longue pour la ligne, elle passe sous l'étiquette, alignée à gauche.

## Grille

**Plateau.** La surface de l'écran se découpe en cases de 1,5 rem, écart compris : un écran plus grand en compte plus,
et aucune taille n'est imposée. Un desk peut avoir une disposition par taille d'écran (`screens`) : chaque écran prend la plus
proche de la sienne, mise à l'échelle. Sous 1180 px, le plateau s'affiche si cette disposition y tient sans passer sous les
minimums ; sinon, la pile qui défile. En kiosque (`?kiosk=1`), ni en-tête ni bandeau : le plateau prend tout l'écran. Chaque carte occupe un rectangle de cases ; en édition, on la déplace par son étiquette et on tire
ses quatre bords ou ses quatre coins, qui changent largeur et hauteur à la fois. Agrandir une carte prend d'abord les cases libres, puis pousse ses voisines, puis les rétrécit jusqu'à leur
minimum (`CARD_SIZES`), en cascade ; réduire une carte rend sa place à la voisine collée à elle. Une règle fine longe chaque bord du
plateau, graduée en cases : un trait par case, un plus long et son nombre toutes les 5, 0 au milieu (en accent). Le cadenas,
à côté du X, verrouille la place et la taille d'une carte : contour plein à l'accent, plus de bords à tirer, et ses voisines
ne la poussent ni ne la rétrécissent ; une carte déposée dessus prend la place libre la plus proche. Déposer une carte sur d'autres leur fait
de la place : elles se décalent vers la place libre, sinon rétrécissent, sinon échangent leur rectangle avec elle ; une copie
suit le pointeur, et le plateau montre où elle irait dès que le pointeur se pose 140 ms sur une case (`PREVIEW_SETTLE_MS`) : en
plein mouvement, rien ne saute. Une place impossible garde l'aperçu précédent ; Échap annule.

En édition, l'en-tête devient quatre blocs, dans cet ordre : le logo, les desks, la recherche avec les réglages, l'horloge.
Chacun se tire de gauche à droite comme une carte, encadré en pointillé ; ses bords s'aimantent à 12 px près aux bords de
l'en-tête, du plateau et de ses cartes : un bloc s'aligne sur la carte posée sous lui. Collée contre les desks (sans badge de démo entre eux), la recherche
rejoint leur chaîne : l'écart disparaît, `>_` prend le biseau d'un onglet, l'horloge ne bouge pas. Le logo emmène les desks collés à lui, l'horloge la recherche collée à elle ; tirés seuls,
les desks ou la recherche se détachent. Les autres blocs sont poussés au contact, jusqu'aux bords ; aucun n'en recouvre un
autre. Les places s'écrivent en fractions de la largeur (`layouts.header`). Sans place réglée, les desks suivent le logo, et la recherche suit
l'horloge. Pendant le réglage, seuls les desks restent cliquables : la recherche et les boutons sont inertes, et le texte ne se
sélectionne pas. Au clavier, les flèches vont d'un bord à l'autre et Suppr rend
la place automatique. L'en-tête tient sur une ligne.

L'en-tête se pose en haut ou en bas de l'écran (`layouts.header.side`, EN-TÊTE HAUT / BAS dans la barre d'édition, pour tous
les desks). En bas, la page se retourne : le bandeau passe en haut, le trait de l'en-tête au-dessus de lui, du côté des cartes,
et le texte d'alerte critique s'inscrit dans ce trait du haut avec sa liste ouverte au-dessus ; le tracé de l'alerte passe entre
les cartes et l'en-tête. La pile d'un écran étroit défile : son en-tête reste en haut.

Une étiquette joint ses deux termes par `//` sans espace, comme le logo : HYPERVISEUR//PVE-GARAGE, ICE//RÉSEAU. Chaque
caractère gagné laisse l'état de la carte (ONLINE) à droite de l'étiquette sur une carte étroite.

L'étiquette d'une carte et les commandes posées à côté d'elle ont la même hauteur, `--tag-h` (1,6 rem). Une commande qui ne
sert que de temps en temps (choix de source, DÉTECTER sur la topologie, flèche ↗ d'un socle de Services) n'apparaît qu'au survol de la carte, au clavier, ou
toujours au doigt.

Une carte s'adapte d'abord à son rectangle (anneaux du nœud, polices des compteurs, affiche de Plex), et défile seulement si son
contenu ne peut plus rétrécir. L'ancien format en colonnes (`columns`, `col`, `height`) se lit encore : il se convertit à
l'affichage (`fromColumns`) et s'écrit en plateau au premier enregistrement.

Écran bas (≥ 1181 px de large, ≤ 820 px de haut, ex. 1366×768, 1280×720) : densité serrée. Cartes à 0.7rem × 1rem de marge
intérieure et 0.5rem d'écart, anneaux du nœud à 5.6rem,
en-tête à sa taille d'avant (titre et horloge 1.75rem, badge 3rem).

## Glow

Une coche (`glow`) et, si elle est cochée, un curseur de 10 à 200 % (`glowLevel`). Un halo s'écrit `var(--no-glow, 0 0 calc(0.5rem * var(--glow)) color-mix(…, min(100%, 25% * var(--glow)), transparent))` :
`--glow` règle son rayon et sa force, `--no-glow` le retire quand la coche est décochée, filtre compris. Il suit le dessin de ce qu'il éclaire
(un arc d'anneau reçoit un `drop-shadow`, pas une `box-shadow` sur sa boîte). Restent hors réglage les ombres utiles
(carte attrapée, soulignés), le fond choisi et les effets de l'alerte critique, qui ont leurs propres interrupteurs.

## Carte Services

Un registre, pas une mosaïque de boîtes : ce qui va bien se compte, ce qui ne va pas se nomme. Maquette :
artifact « Maquettes Services » (pistes A et B réunies).

À gauche, le bilan : « 38 / 40 » en grand, une barre crantée (un cran par service, en blocs par
gestionnaire, à la couleur de son état ; non surveillé ou arrêté : cran creux), puis À VOIR : les pannes,
puis ce qui se dégrade, trois au plus (« +N autres »), chacune avec son signe (× ou !), son gestionnaire et
sa mesure. Rien à signaler : une ligne verte.

À droite, les gestionnaires (Proxmox, Portainer, autres) côte à côte, séparés d'un filet, leur titre suivi
d'un trait, du compte et de la flèche ↗. Une ligne par service : trait de groupe, nom en Rajdhani,
pointillés, mesure en mono, voyant. Devant le nom, le logo du service (`serviceLogos`,
`src/lib/widgets/services/logos.js`) : 24 × 24, deux tons (accent et secondaire), verre teinté et contour de 1,8, angles
coupés, sans halo ; 18 px, 22 px sur l'accueil de POULS et en grand ; la ligne sous 9 rem garde son nom seul. Le même
composant (`src/lib/ui/ServiceLogo.svelte`) sert dans Flux (1,35 rem, bloc d'au moins 9,5 rem), Invités, Liens et les
réglages : une liste qui nomme des services, jamais un titre, une mesure ni une alerte. Dans Topologie, les mêmes
tracés (`cw-logo`) en hologramme au-dessus du seul bloc que vise le scanner ou qu'on choisit : debout face à l'écran,
au-dessus de son nom, projeté par un faisceau, 16 à 40 px selon l'échelle de la scène ; rouge en panne, gris éteint ou
non surveillé, blanc sur le plateau éclairé de l'hôte. Un logo par bloc, couché sur les cubes ou projeté, charge la vue. Les lignes se lisent de haut en bas, puis colonne après colonne. Le
nombre de rangées est le plus petit où chaque ligne garde sa mesure ; si la carte n'est pas assez haute,
autant de rangées qu'elle en tient, sans jamais couper un nom (la carte défile alors). Le nom passe avant
la mesure : elle rétrécit d'abord, et disparaît sous 10 rem de large. Un conteneur sans lien est une ligne
mono plus discrète, sans trait de groupe, et remonte en tête s'il tombe. Une alerte teint toute la ligne
(orange ou rouge) et préfixe le nom de ! ou ×. Agrandir élargit les lignes pour que chacune montre sa
mesure, avec un graphique en fond.

Un point d'état ne bat que s'il signale une anomalie, plus vite si elle est grave.

## Zone extérieure

Vue de l'extérieur, la page reste la même, en affichage seul : un « · extérieur » à la secondaire, dans la ligne sous
le logo, le rappelle. Le mode édition, l'ajout de desk, le lien vers API ET SERVICES et LOCKED disparaissent ; la carte
Notes dit « Notes masquées hors du réseau local », les caméras gardent leur place et leurs noms sans leurs images. La
page de réglages, elle, s'ouvre sur HORS DU RÉSEAU LOCAL. `?zone=outside` montre cet aperçu depuis chez soi.

## Badge du mode admin

Le mode admin ouvert se voit de tous les desks : au bout des commandes de l'en-tête, un badge ADMIN dont le côté droit dit
LOCK ; un clic referme tout. Dessiné en SVG (`AdminBadge.svelte`), jaune et cyan sur tous les thèmes : c'est un
avertissement, il ne se fond pas dans la palette. Deux formats : compact dans l'en-tête, entier (puce, devise) dans Réglages › MODE ADMIN. Sur
téléphone, il suit les desks et le titre garde sa ligne.

## Carte Terminal

Par défaut, le journal qui défile, avec LOCKED dans l'en-tête, en gris : un état plutôt qu'une commande. LOCKED ▾ ouvre,
sous lui, le mot de passe admin et UNLOCK (le mode admin). Déverrouillée, la carte devient le shell, SHELL//PREEMDESK, avec LOCK
pour seule commande : LOCK la rend au journal. Une ligne d'aide grise ouvre la session ; sous le shell, une rangée de
boutons, un par machine connue (son nom, la commande en info-bulle), colle `ssh root@…` sans le lancer. Le shell reprend les couleurs du thème (curseur à
l'accent, sélection à la secondaire, gris des libellés pour le noir clair) sur le fond de la carte, en JetBrains Mono. Il
se connecte dès le déverrouillage, et de nouveau au rechargement de la page tant que le verrou tient. Maj+Échap rend la
main à LOCK : le Tab du shell ne retient personne. Au doigt, une barre de touches (CTRL, ÉCHAP, TAB, flèches) suit l'écran, en cibles de 44 px.
Pas de LOCKED en kiosque. Quand le shell ne peut pas s'ouvrir (pas de mot de passe admin, lecture seule, visite de
l'extérieur), LOCKED ▾ reste à sa place et ouvre, au lieu du formulaire, la raison et la marche à suivre, les variables à
l'accent.

## Boîte noire

- Fenêtre `BlackBox.svelte`, comme HISTORIQUE (liseré accent, plein écran sous 760 px), une bande réfléchissante
  d'enregistreur de vol sous la barre. Tout tient sur une seule échelle de temps : chaîne, courbes, curseur blanc,
  CHUTE en trait rouge plein, rétablissement en trait vert pointillé ; ce qui n'est pas encore arrivé est gris.
- Rouge pour la racine et les états en défaut, accent pour la signature, la ligne qu'elle cite et les conseils ;
  courbes en `--sec`, `--d3`, `--acc`, `--d4`, levées quand un relevé manque. Elles prennent la hauteur que laisse le
  journal. Un secret masqué est une puce grise « MASQUÉ ».
- Son bouton : une icône dans la carte Alertes (avec son nom au-delà de 34 rem), BOÎTE NOIRE en toutes lettres ailleurs ;
  dans HISTORIQUE, cadre orange (`--color-warn`) et bande de chantier à gauche, pour ressortir parmi les lignes ; aucun
  bouton sans capture.

## Formes et icônes

Tout ce qui se clique dans une barre a la même forme : une chaîne d'étiquettes (`cw-chain`, `cw-chain-item`),
angle droit à gauche de la première, diagonales ensuite. C'est vrai des desks, de `jack in`, des boutons de
l'en-tête, des onglets et des filtres. Une commande de carte (`cw-card-action`) a la même forme, et sa couleur
d'accent la distingue d'un filtre. Une icône dans un bouton fait toujours `var(--icon)`.

Dans les schémas, le gris dit l'état : déclaré éteint en gris, non surveillé en gris et transparent. Une catégorie de
nœud n'est donc jamais grise.

## Mode édition

**Bibliothèque.** Rangée par rubrique (`CARD_CATEGORIES` dans `types.js`), dans l'ordre alphabétique de chacune, avec un
champ de recherche. Chaque carte déclare sa rubrique et sa ligne de description dans son `meta.js` (`category`,
`description`) ; un test refuse une carte qui n'a pas les deux.

**Une carte par source.** La bibliothèque propose chaque carte une fois par desk. Une carte qui lit une seule source
(Hyperviseur, Invités, Stockage, Caméras, Téléchargements, Onduleur) revient tant qu'il reste une source qu'aucune carte
du desk n'affiche, avec sa mention « source unraid » : deux hyperviseurs côte à côte, jamais deux fois le même. Le choix de
source, dans le titre d'une carte, écarte de même celles du desk (`freeSources`). Une carte qui réunit ses sources
(Services, Compteurs, Flux…) n'a qu'une place ; la carte à onglets seule se répète. La carte Caméras se répète aussi sur une
même source Frigate, par caméras : chacune nomme les siennes (`options.cams`, menu CAMÉRAS ▾ de la carte), celle qui n'en
nomme aucune montre le reste, et une caméra n'est jamais sur deux cartes du desk. La bibliothèque en repropose une tant
qu'il y a plus de caméras que de cartes ; elle arrive vide, et se remplit par son menu. La carte Ressources réunit ses machines
dans une seule carte : une ligne de courbes par machine choisie (le nœud d'une source, une VM, un LXC, ou Unraid), par le nom de la
machine ▾ hors du mode édition (`options.machines`). Une courbe sans relevé s'interrompt, sans tomber à zéro ; la
pression i/o, qu'Unraid ne donne pas, disparaît alors de la légende. Une nouvelle carte à onglets ne reprend pas les vues déjà sur le desk.
Sur téléphone, chacune garde sa ligne dans l'ordre d'empilement (`node@unraid`).

Le desk ne change que d'échelle : il se pose en entier sous la barre, sur une table, et sa mise en page reste exactement celle
qui s'affichera. Les positions lues à l'écran se divisent donc par son échelle réelle (`sheetScale`) avant de servir à la grille
ou à un geste. Sous 1180 px, rien n'est réduit : la page passe sous la barre et défile.
