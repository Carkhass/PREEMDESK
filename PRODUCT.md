# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

SvelteKit + Svelte 5 (runes), `adapter-node`, Tailwind v4, JavaScript + JSDoc. Image Docker
derrière un reverse proxy. Décidé dans `CLAUDE.md`, qui fait foi ; projet pas encore scaffoldé.

## Users

**Utilisateur principal : l'auteur du projet**, qui administre son propre homelab (Proxmox,
NAS, conteneurs, médias, domotique) et veut remplacer Homepage. Quand son usage et un besoin
générique s'opposent, son usage l'emporte.

**Public secondaire : les self-hosters**, une fois le projet publié en open source (P5). Ils
ne doivent jamais avoir à modifier le code pour l'adapter à leur homelab, mais ils ne dictent
pas les priorités.

## Product Purpose

Montrer d'un coup d'œil l'état réel d'un homelab, signaler ce qui demande une action et donner
accès aux services, dans une interface qu'on a plaisir à regarder. Le produit réussit quand il
remplace Homepage au quotidien et qu'il inspire assez confiance pour ne plus aller vérifier
ailleurs que tout va bien.

## Positioning

Pas une grille de liens de plus. Preemdesk combine quatre choses, et c'est leur réunion qui fait
sa raison d'être :

- une **identité visuelle** cyberpunk assumée, qui donne envie de le garder à l'écran ;
- une **vue vivante** : flux réseau, terminal, événements en direct plutôt que de simples statuts ;
- des **alertes utiles**, qui signalent ce qui demande une action (torrent bloqué, service tombé,
  disque plein) ;
- une **édition visuelle** (P3) dont le YAML reste l'unique source de configuration.

Aucune comparaison chiffrée avec Homepage, Dashy ou d'autres n'a été établie : ne pas en inventer.

## Operating Context

Quatre situations d'usage réelles, sans hiérarchie établie entre elles :

- **Onglet de bureau** : coup d'œil et lancement rapide d'un service, de 1080p à 4K.
- **Écran permanent** : mode kiosque (P4), lu à distance et sans interaction.
- **Mobile** : vérification rapide, surtout quand quelque chose ne va pas.
- **Vitrine** : montrer le setup, en captures ou en partage.

Le dashboard tourne sur le réseau local par défaut, derrière un reverse proxy. S'il est exposé,
c'est derrière une couche d'accès de type Cloudflare Access.

## Capabilities and Constraints

- Widgets v1, sources et feuille de route (P0 à P5) : voir `CLAUDE.md`.
- Configuration par un seul fichier YAML rechargé à chaud ; secrets dans `.env`. L'UI de réglages
  réécrit ce même YAML, en préservant les commentaires.
- Aucune clé d'API n'atteint le navigateur ; tokens en lecture seule quand le service le permet.
- Une source indisponible s'affiche proprement comme hors ligne, jamais avec une valeur cassée
  (`NaN`).
- Desktop sans défilement ; les colonnes s'empilent sous ~1180 px.
- Rien de propre à un homelab dans le code ou dans un fichier versionné. Le dépôt est public :
  les données réelles restent dans `config/preemdesk.yaml` et `docs/homelab.md`, hors git.

**Non décidé :** licence, nom et canal de distribution de l'image Docker publique, public visé
par la version anglaise.

## Brand Commitments

- Nom : **PREEMDESK**. Accroche : *a preem dashboard for your homelab, choom.*
- Univers cyberpunk / synthwave assumé, « eye candy » revendiqué.
- Référence visuelle validée : `docs/maquette/` et `docs/design-system.md`.
- Interface et commentaires en français ; i18n FR/EN prévue en P5.

## Evidence on Hand

- Maquettes validées : `docs/maquette/Main.dc.html` (desktop, v0.4) et `Mobile.dc.html` (v0.2, pas
  encore alignée). Leurs données sont factices.
- Pas encore de code, de capture du produit réel, d'utilisateur externe, de témoignage ni de mesure
  de performance : ne pas en inventer.

## Product Principles

1. **Le vrai d'abord.** Une donnée affichée est réelle et à jour, ou clairement signalée comme
   indisponible. La beauté ne masque jamais l'état du système.
2. **L'attention va à ce qui demande une action.** Un homelab sain reste calme ; un problème se voit
   sans chercher.
3. **Mon homelab guide, le code reste générique.** Les priorités viennent de l'usage réel, et tout ce
   qui lui est propre vit dans la config.
4. **Le plaisir fait partie de la fonction.** Un dashboard qu'on aime regarder reste ouvert, et c'est
   ainsi qu'il remplit son rôle.
5. **Une seule source de vérité.** L'édition visuelle et le YAML ne divergent jamais.

## Accessibility & Inclusion

Vraies balises sémantiques, cibles d'au moins 44 px, contraste d'au moins 4.5:1. `prefers-reduced-motion`
et le réglage « animations » sont toujours respectés.
