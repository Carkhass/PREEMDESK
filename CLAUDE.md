# Preemdesk

> **PREEMDESK** — *a preem dashboard for your homelab, choom.*

Tableau de bord pour homelab au style **cyberpunk / synthwave**, pensé pour être à la fois
**beau** (« eye candy » assumé), **utile** (infos réelles, en direct) et **modulaire**.
Né pour remplacer Homepage, **publié en open source** (v0.13.0) : tout ce qui est propre à ce homelab vit dans la config,
jamais dans le code.

## Où est quoi

Ce fichier ne contient que les règles. Le reste se lit au besoin :

- `docs/architecture.md` : comment marche ce qui est fait et pourquoi, par sujet (widgets et leurs sources, plateau,
  étiquettes, flux, terminal, assistant…). **Lire la section du sujet avant d'y toucher.**
- `docs/local/ROADMAP.md` : ce qui reste à faire, et rien d'autre. Local, hors git.
- `CHANGELOG.md` : ce qui a été fait, version par version.
- `docs/sources.md` : écrire une source. `docs/flux.md`, `docs/sondes.md`, `docs/design-system.md` : leurs sujets.

Un sujet terminé quitte la roadmap aussitôt ; dans le même commit que le code, son résumé va au changelog et ses choix
techniques dans `docs/architecture.md`. Ni historique ni « reste à faire » dans ce fichier.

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

## Arborescence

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
    actions/       # ce que le mode admin peut faire : réveiller un appareil (wake.server.js)
    terminal/      # shell local : protocole, pseudo-terminal, machines connues, WebSocket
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
    api/admin/+server.js          # mode admin de ce navigateur : état, UNLOCK (mot de passe admin), LOCK
    api/actions/wake/+server.js   # réveil d'un appareil : liste, autoriser, réveiller ; mode admin et PREEMDESK_ACTIONS=1
    api/terminal/+server.js       # le terminal : retiré ou non, ouvert ou non, machines connues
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
  (« STORAGE//UNRAID ») ; hors du mode édition, ce nom ouvre la liste des sources compatibles et écrit le choix. Plusieurs cartes du même type peuvent ainsi lire des sources
  différentes. Une carte réunit aussi plusieurs services pour la même fonction, chacun par un adaptateur qui rend
  une forme commune : Plex (Tautulli) et Jellyfin dans la lecture en cours (`mergeNowPlaying`).
- **Adresses** : une source ou un ping se joint par IP et port, par son reverse proxy, ou par nom de conteneur sur le
  réseau Docker de Preemdesk, ports fermés (`http://sonarr:8989`). L'hôte Docker se retrouve alors par son nom parmi
  les invités de Proxmox (`src/lib/providers/places.js`) : rangement sous Portainer, débit `caddy.target`, détection,
  bouton SSH. Rien ne suppose qu'un port soit publié.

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
  l'aperçu, `?zone=lan` revient. Du réseau local, seuls les réglages des sources et le mode admin (terminal, assistant) demandent
  le mot de passe admin : on y voit les caméras et on modifie la disposition (`PREEMDESK_READONLY=1` coupe l'écriture
  et le terminal).
