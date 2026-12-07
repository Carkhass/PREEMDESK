# Audit et plan de correction des textes utilisateurs de Preemdesk

Ce document recense les recommandations de reformulation, d'harmonisation et de correction sur l'ensemble des textes visibles par les utilisateurs de Preemdesk : interface, réglages, alertes/notifications, aide YAML, fiches de sources, métadonnées des cartes et documentation (`README.md`, `docs/`).

Il sert de référence directe pour la passe de nettoyage **avant** de figer les clés `t('…')` et leur traduction anglaise dans `src/lib/i18n/ui.en.js` (le texte français faisant office de clé i18n).

---

## 1. Ligne éditoriale validée (règles à appliquer partout)

1. **Tutoiement cohérent partout** (UI, messages d'erreur, notifications et documentation), dans l'esprit Cyberpunk de Preemdesk (*choom*, *preem*). Supprimer le vouvoiement isolé (`Vouliez-vous dire… ?`) et éviter le mélange avec `on` quand une adresse directe est plus claire.
2. **Marqueurs cyberpunk conservés en FR et EN** : on garde `desk`, `NET//FEED`, `jack in // recherche…`, `LOCK` / `LOCKED` / `UNLOCK` / `LIVE` tels quels dans les deux langues.
3. **Sévérités en français** : `critique` / **`avertissement`** / `info` (remplace `alerte` pour `warning`, afin d'éviter la confusion avec le concept général d'alerte). Le YAML reste `critical` / `warning` / `info`.
4. **Terminologie unifiée** :
   - `tableau de bord` = l'application entière ; `desk` = un bureau précis.
   - `Box` (et non `BOX` en majuscules dans les phrases ; les en-têtes passent déjà en majuscules via le CSS).
   - Cartes médias : on garde **`À venir`** (`calendar`) et **`Calendrier`** (`releases`), et on met à jour `docs/guide.md` (`SORTIES` → `Calendrier`).
   - Éviter les verbes trop elliptiques/imagés (*partir*, *venir*, *se relever*, *cru*, *vif*, *à soi*) au profit de formulations directes, naturelles en français et faciles à traduire en anglais.
5. **Périmètre i18n complet** : UI + `src/lib/sources/*.js` + `src/lib/config/key-docs.js`. Les pavés de `key-docs.js` sont raccourcis au préalable (en gardant 100 % des clés, valeurs et bornes) pour rester lisibles en infobulle et légers à traduire.
6. **Point technique i18n à corriger au passage** : remplacer les `'fr-FR'` en dur par `locale()` de `#lib/i18n/t.js` dans :
   - `src/lib/ui/AppearancePanel.svelte` (L335)
   - `src/lib/ui/AssistantPanel.svelte` (L142, L227-229)
   - `src/lib/ui/settings/YamlBackups.svelte` (L36)
   - `src/lib/widgets/ai/Component.svelte` (L19, L21)
   - `src/lib/widgets/alerts/ReportView.svelte` (L81)
   - `src/lib/widgets/terminal/Component.svelte` (L26)
   - `src/lib/widgets/summary.js` (L14, L290)

---

## 2. Interface principale (`src/lib/ui/` et `src/routes/`)

### `src/lib/ui/Header.svelte` & `src/lib/i18n/ui.en.js`
| Emplacement | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| L403 | `{block} : tirer de gauche à droite, ou flèches gauche et droite d’un repère à l’autre ; Suppr pour sa place automatique.` | Télégraphique, « pour sa place automatique » peu naturel (et mauvais rendu EN). | `{block} : glisse horizontalement, ou utilise les flèches gauche/droite pour passer d’un repère à l’autre ; Suppr pour réinitialiser la position.` |
| L754 | `Visite de l’extérieur : un affichage, sans terminal, réglages ni écriture. Pourquoi ?` | « un affichage » seul manque de naturel. | `Accès extérieur : lecture seule (sans terminal, réglages ni modification). Pourquoi ?` |
| L832 | `Une vue en étiquettes ne se modifie pas : elle reprend les cartes des autres desks` | « ne se modifie pas » est ambigu (la roue crantée reste configurable). | `La disposition d’une vue en étiquettes n’est pas modifiable : elle rassemble les cartes des autres desks.` |

### `src/lib/ui/DeskNav.svelte` & `src/lib/i18n/ui.en.js`
| Emplacement | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| L178 / L205 | `en tête, fixe` / `premier, fixe` | Deux libellés différents pour la même idée (traduits pareil en EN). | Harmoniser sur `fixe` (ou `épinglé en tête` pour la vue en étiquettes / `principal, fixe` pour le 1er desk). |
| L218 | `Ses cartes partent avec lui. OUI ? confirme.` | Trop sec, mauvaise traduction (`Its cards go with it. YES? confirms.`). | `Ses cartes seront aussi supprimées. Clique sur OUI ? pour confirmer.` |
| L219 | `Écrit tout de suite dans le YAML. Un nouveau desk s’ouvre en mode édition.` | « Écrit tout de suite » manque de sujet. | `Enregistré immédiatement dans le YAML. Un nouveau desk s’ouvre en mode édition.` |

### `src/lib/ui/AppearancePanel.svelte` & `src/lib/theme/presets.js`
| Emplacement | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| `presets.js` L17 | `Ni glitch ni décodage, halo doux, logo qui ne s’anime que sur incident.` | Phrase sans verbe principal, un peu hachée. | `Sans glitch ni décodage, halo doux et logo animé uniquement en cas d’incident.` |
| `presets.js` L60 | `Un écran mural qu’on lit de loin : rien ne saute, pas de salutation, bandeau lent.` | « rien ne saute » familier et dur à traduire. | `Pensé pour un écran mural : aucun effet brusque, pas de salutation, bandeau lent.` |
| `presets.js` L97 | `Ambiance à soi, enregistrée depuis ce panneau.` | « à soi » est littéraire / archaïsant. | `Ambiance personnalisée, enregistrée depuis ce panneau.` |
| L154 | `Noir, vieil écran, néon, horizon rétro, ou une image.` | « vieil écran » pour CRT un peu vague. | `Noir (OLED), écran CRT, néon, horizon rétro ou image personnalisée.` |
| L195 | `Sous 85 %, les libellés se lisent mal sur le fond rétro.` | Peut être plus direct. | `Sous 85 %, la lisibilité baisse sur le fond rétro.` |
| L236 | `Dans Services, Flux, Invités, Liens et les réglages, devant chaque nom, aux couleurs du thème ; dans Topologie, au-dessus du bloc visé.` | Trop long pour un sous-titre de réglage ; « bloc visé » peu clair. | `Affiche le logo de chaque service devant son nom (aux couleurs du thème), et au survol dans Topologie.` |
| L241-242 | `Cartes qui défilent` / `En mode édition, une carte peut être plus petite que son contenu : il défile.` | « Cartes qui défilent » évoque un carrousel. | `Contenu défilant` / `Autorise à réduire une carte sous la taille de son contenu (avec barre de défilement).` |
| L255 | `Tout ce qui bouge. « Réduire les animations » du système passe avant.` | Un peu abrupt. | `Active les animations de l’interface. Le réglage système « Réduire les animations » reste prioritaire.` |
| L283 | `Le trait lumineux qui parcourt les courbes de la carte Ressources ; « aucune » le retire.` | « le retire » → « désactiver ». | `Trait lumineux qui parcourt les courbes de la carte Ressources (« aucune » pour désactiver).` |
| L300 | `Tout le temps, ou seulement quand un incident n'a pas été vu.` | « n'a pas été vu » un peu flou. | `En continu, ou uniquement lorsqu’un incident est en cours.` |
| L330 | `Ton titre s'écrit lettre à lettre en arrivant.` | « en arrivant » un peu familier. | `Affiche ton titre lettre par lettre au chargement.` |
| L389-405 | `relais du titre et du logo` / `Ton titre et le logo PREEMDESK se relaient : le temps passé sur ton titre.` / `Aucune : ton titre reste seul.` | « relais » peu idiomatique en UI et dur à traduire. | `Alternance titre / logo` — `Durée d’affichage du titre` / `Durée d’affichage du logo (0 s pour garder ton titre en permanence).` |
| L424 | `Entrée dans le champ de l'en-tête cherche sur ce moteur quand aucun service ne répond. « ?mots » y va directement.` | « quand aucun service ne répond » évoque une panne réseau au lieu d'une absence de résultat. | `Appuyer sur Entrée dans la recherche lance une recherche web si aucun service ne correspond. Préfixe par « ? » pour chercher directement.` |
| L451 | `Plus rien ne bouge ni ne brille, fond noir ; les données continuent d'arriver.` | Un peu familier. | `Désactive les animations, effets et fonds animés ; les données restent à jour.` |
| L459 | `vif` (pour `fast`) | « vif » inhabituel (ailleurs : `rapide`). | `rapide` (cohérent avec `Rythme du bandeau` et `Comètes`). |
| L468 | `« ↻ 5 s » sur chaque carte, au lieu du survol seul.` | Elliptique. | `Affiche « ↻ 5 s » en permanence à côté du titre, au lieu du survol uniquement.` |
| L474 | `Coupées, la carte Caméras n'affiche plus rien.` | « Coupées » un peu abrupt. | `Si désactivé, la carte Caméras n’affiche aucun flux ni aperçu.` |
| L481 | `l'alerte critique à l'écran, les bilans` | Note du rail latéral un peu décousue. | `effets critiques, bilans, diagnostic IA` |
| L505 | `Une cible, un balayage et des fragments.` | Très vague pour qui ne l'a jamais vu. | `Affiche un effet d’intrusion (viseur, balayage et fragments de texte).` |
| L511 | `Tous ces effets, deux fois plus lents.` | Peut être plus fluide. | `Divise par deux la vitesse des effets d’alerte.` |
| L662 | `Cinq thèmes livrés, ou « perso » : tes deux couleurs.` | « livrés » un peu technique. | `Cinq thèmes inclus, ou « perso » pour choisir tes deux couleurs.` |
| L888-889 | `Un préréglage remet le mouvement et les effets à ses valeurs, sans toucher aux couleurs, au fond ni aux cartes.` | « à ses valeurs » est maladroit. | `Choisir un préréglage réinitialise le mouvement et les effets, sans toucher aux couleurs, au fond ni aux cartes.` |
| L949 | `Un incident fictif se déclenche sur le tableau, avec ces effets ; VU l'arrête.` | Légèrement sec. | `Déclenche un incident fictif avec les effets actifs ; clique sur VU pour l’arrêter.` |
| L960 | `Envoyés aux notifications à 9 h, le lundi pour la semaine, le 1er pour les autres ; relus dans HISTORIQUE › BILANS. Aucun coché : aucun envoi.` | « relus dans » → « consultables dans ». | `Envoyés à 9 h vers tes destinations de notification (le lundi pour la semaine, le 1er du mois pour les autres) et consultables dans HISTORIQUE › BILANS. Tout décocher désactive l’envoi.` |
| L985 | `Une panne critique encore là au bout de 10 min : un appel au modèle de l’assistant, une fois par panne, 3 par jour au plus. Gardé dans la BOÎTE NOIRE, envoyé aux notifications.` | Phrase nominale lourde. | `Si une panne critique dure plus de 10 min, l’assistant l’analyse automatiquement (1 fois par panne, max. 3/jour). Le diagnostic est enregistré dans la BOÎTE NOIRE et envoyé en notification.` |
| L1010 | `L’interface, les alertes, le journal et les notifications ; les dates et les nombres suivent.` | Sans verbe au début. | `S’applique à l’interface, aux alertes, au journal, aux notifications ainsi qu’au format des dates et des nombres.` |
| L1051 | `{n} réglage(s) en aperçu seulement : enregistre pour le(s) garder.` | Peut être plus clair. | `{n} réglage(s) non enregistré(s) : clique sur ENREGISTRER pour les conserver.` |
| L1053 | `Aperçu non enregistré : ces choix restent dans l'adresse de la page.` | « l'adresse de la page » = l'URL. | `Aperçu temporaire : ces choix sont conservés dans l’URL de la page uniquement.` |

### `src/lib/ui/WallpaperPicker.svelte`
| Emplacement | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| L104 | `le serveur refuse les fichiers de cette taille : lance-le avec BODY_SIZE_LIMIT=17M.` | Un peu long après `${file.name} : `. | `fichier trop volumineux pour le serveur (lance-le avec BODY_SIZE_LIMIT=17M).` |
| L122 | `{file} : {mb} Mo au plus.` | Sec. | `{file} : {mb} Mo maximum.` |
| L147 | `{name} ajoutée : enregistre pour la garder comme fond.` | Accorde au féminin (« ajoutée ») sur un nom de fichier. | `Image « {name} » ajoutée : enregistre pour l’appliquer comme fond.` |

### `src/lib/ui/EditBar.svelte`
| Emplacement | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| L167 / L174 | `Avancer {desk.name}` / `Reculer {desk.name}` | Dans `DeskNav.svelte` (L183/190), les mêmes flèches utilisent `Monter` / `Descendre`. | Uniformiser sur `Monter {desk.name}` / `Descendre {desk.name}`. |
| L235 | `posée : {item.placed.join(', ')}` | « posée » familier et bancal en EN (`placed:`). | `présente sur : {item.placed.join(', ')}` |
| L257 | `Critique déclenche l'onglet ALERTE, alerte reste dans sa carte, info au journal.` | Confusion `ALERTE` / `alerte` (`warning`), fin sans verbe. | `Critique ouvre le bandeau d’alerte, Avertissement s’affiche dans la carte Alertes, Info s’inscrit dans le journal.` |

### `src/lib/ui/AssistantPanel.svelte`
| Emplacement | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| L223 | `Le mot de passe admin l’ouvre : connecte-toi dans les réglages.` | « l'ouvre » est vague. | `L’assistant nécessite le mot de passe admin : connecte-toi dans les réglages.` |
| L241-242 | `Journal vide. Chaque conversation y laisse une ligne, ce que j’ai trouvé et proposé, que je relis en ouvrant la suivante.` | Syntaxe lourde. | `Journal vide. Chaque conversation y enregistre un résumé (constat et piste proposée) qui me sert de mémoire pour la suivante.` |
| L263 | `Panne rétablie le {date}, pas revenue` | Léger contresens (« panne rétablie »). | `Panne résolue le {date}, non réapparue` |
| L277-278 | `Je lis l’état, les services, les conteneurs et la boîte noire, sans rien toucher. Une commande que je propose se lance à la main, dans le shell ; en rouge, relis-la.` | Familier / abrupt. | `Je consulte l’état du homelab, les services, les conteneurs et la boîte noire, en lecture seule. Les commandes que je propose se lancent manuellement dans le shell ; vérifie bien celles en rouge avant de les exécuter.` |
| L300 | `Il lit Preemdesk et réfléchit` (`sr-only`) | 3e personne alors que l'intro est à la 1re personne. | `L’assistant analyse les données…` |

### `src/lib/ui/MobileOrder.svelte`, `ServiceFrame.svelte`, `TopologyDetect.svelte`
| Fichier & ligne | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| `MobileOrder.svelte` L55 | `L’ordre des cartes sur téléphone, de haut en bas. La disposition du desktop ne bouge pas.` | « ne bouge pas » familier. | `Ordre des cartes sur mobile, de haut en bas. La disposition sur ordinateur n’est pas modifiée.` |
| `MobileOrder.svelte` L91 | `Oublier l’ordre de ce desk : il reprend l’ordre commun à tous les desks` | « Oublier » → « Réinitialiser ». | `Réinitialiser l’ordre de ce desk pour reprendre l’ordre commun.` |
| `ServiceFrame.svelte` L162 | `Page vide ou refusée : l'ouvrir dans un onglet` | Sec. | `Ouvrir dans un nouvel onglet (utile si le service refuse l’affichage intégré).` |
| `TopologyDetect.svelte` L29 | `La détection n’a pas répondu : rien n’a changé.` | Étrange (« la détection n'a pas répondu »). | `Impossible de lancer la détection : aucune modification effectuée.` |
| `TopologyDetect.svelte` L94 | `Rien de neuf : le YAML décrit déjà tout ce que les sources connaissent.` | Familier. | `Aucun nouvel élément détecté : le YAML contient déjà tout ce que tes sources exposent.` |

### `src/routes/login/+page.svelte`
| Emplacement | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| L69-70 | `Ce tableau de bord s'ouvre par son proxy d'authentification. Passe par l'adresse qu'il protège.` | Légèrement sec. | `L’accès à ce tableau de bord passe par ton proxy d’authentification. Utilise l’adresse protégée par celui-ci.` |

---

## 3. Page Réglages (`src/routes/settings/` et `src/lib/ui/settings/`)

### `src/routes/settings/+page.svelte`
| Emplacement | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| L22-26 (`REASONS`) | `passée par Cloudflare, donc extérieure` / `venue d’un proxy déclaré sans X-Forwarded-For, donc extérieure` | « venue d'un proxy » peu idiomatique. | `requête passée par Cloudflare (externe)` / `reçue via un proxy déclaré sans en-tête X-Forwarded-For (externe)` |
| L116 / L145 | `Les deux mots de passe ne sont pas les mêmes.` | Familier. | `Les deux mots de passe ne correspondent pas.` |
| L162 | `Mot de passe changé. Les autres sessions et le terminal se referment.` | « se referment » peu précis. | `Mot de passe modifié. Les autres sessions ont été fermées et le terminal verrouillé.` |
| L197 | `Jeton créé : copie-le maintenant, il ne sera plus montré. L’ancien ne marche plus.` | Familier (« ne marche plus »). | `Jeton créé : copie-le maintenant, il ne sera plus affiché. L’ancien jeton est révoqué.` |
| L198 / L507 | `Jeton retiré : le MCP est fermé.` / `Aucun jeton : le MCP est fermé.` | « le MCP est fermé » abrupt. | `Jeton révoqué : le serveur MCP est désactivé.` / `Aucun jeton actif : le serveur MCP est désactivé.` |
| L274-275 | `Cette page manipule tes clés d'API : elle ne s'ouvre que depuis ton réseau local. De l'extérieur, Preemdesk reste un affichage.` | « reste un affichage » elliptique. | `Cette page gère tes clés d’API et n’est accessible que depuis ton réseau local. Depuis l’extérieur, Preemdesk passe en lecture seule.` |
| L294-295 | `L'écriture de la configuration est coupée : PREEMDESK_READONLY est posé, ou aucun fichier de configuration n'existe.` | « coupée » / « posé » familiers. | `La modification de la configuration est désactivée (PREEMDESK_READONLY actif ou fichier de configuration absent).` |
| L302-306 | `Crée le mot de passe admin : il ouvre ces réglages, et le terminal le redemande à chaque déverrouillage. Le code est dans le journal du conteneur (...). Seule son empreinte est gardée, dans .env.` | Préciser *empreinte (hash)* ; lisser le début. | `Définis ton mot de passe administrateur : il protège ces réglages et est demandé à chaque déverrouillage du terminal. Le code de premier lancement se trouve dans les logs du conteneur (docker logs preemdesk, ou dans Portainer). Seule son empreinte (hash) est enregistrée dans .env.` |
| L335 / L453 | `Le même, une seconde fois` / `Le nouveau, une seconde fois` | Familier. | `Confirmer le mot de passe` / `Confirmer le nouveau mot de passe` |
| L357-358 | `Ou, comme avant : la variable PREEMDESK_PASSWORD dans le conteneur, qui l'emporte sur tout.` | « comme avant » n'a pas de sens pour un nouvel utilisateur. | `Alternative : définir la variable d’environnement PREEMDESK_PASSWORD sur le conteneur (elle reste prioritaire).` |
| L426-427 | `Il est posé par une variable du conteneur (PREEMDESK_PASSWORD) : change-le là, puis redéploie.` | « posé » / « change-le là » familiers. | `Il est défini par la variable d’environnement PREEMDESK_PASSWORD : modifie cette variable puis redéploie le conteneur.` |
| L481-485 | `Ton agent IA lit Preemdesk par MCP : l'état, les services, les conteneurs, la boîte noire. En lecture seule, du réseau local, avec un jeton à lui. Tout agent qui tourne chez toi et parle MCP en HTTP avec un en-tête convient : ...` | Style très parlé (« parle MCP », « chez toi », « un jeton à lui »). | `Connecte ton agent IA local à Preemdesk via MCP (lecture seule, réseau local uniquement, protégé par jeton). Compatible avec tout client MCP HTTP acceptant un en-tête d’autorisation (Claude Code, Gemini CLI, VS Code, Cursor…). Les apps web (claude.ai, ChatGPT, Gemini) ne peuvent pas s’y connecter car elles appellent depuis leurs serveurs.` |
| L540-541 | `Le YAML reste la référence : ce que tu enregistres ici s'y écrit, en gardant ses commentaires. Les clés vont dans .env et ne reviennent jamais jusqu'à cette page.` | « ne reviennent jamais jusqu'à cette page » un peu long. | `Le fichier YAML reste la source de vérité : tes modifications y sont écrites tout en conservant tes commentaires. Les clés secrètes sont enregistrées dans .env et ne sont jamais renvoyées au navigateur.` |

### `src/lib/ui/settings/HomepageImport.svelte`, `NotifyForm.svelte`, `YamlBackups.svelte`
| Fichier & ligne | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| `HomepageImport.svelte` L71-73 | `Import écrit : ... Une sauvegarde du YAML d'avant est dans l'onglet YAML.` | Familier. | `Import terminé : … Une sauvegarde de la configuration précédente est disponible dans l’onglet YAML.` |
| `HomepageImport.svelte` L77-78 | `Colle le contenu de tes fichiers Homepage (...), ou charge-les. Rien ne s'écrit avant IMPORTER.` | Légèrement sec. | `Colle le contenu de tes fichiers Homepage (dossier config/) ou importe-les. Aucune modification n’est enregistrée avant de cliquer sur IMPORTER. Les clés sont placées dans .env.` |
| `HomepageImport.svelte` L108 | `Rien à ajouter : tout y est déjà, ou les fichiers sont vides.` | Familier. | `Rien à importer : ces éléments existent déjà ou les fichiers sont vides.` |
| `NotifyForm.svelte` L62 | `Enregistré. ENVOYER UN ESSAI le vérifie.` | Elliptique. | `Enregistré. Clique sur ENVOYER UN ESSAI pour tester la réception.` |
| `YamlBackups.svelte` L106-108 | `Avant chaque écriture, la version en place est gardée : les 20 dernières, plus une par jour sur 14 jours. Une version nommée reste jusqu'à ce que tu la supprimes.` | « version en place est gardée » → « version actuelle est sauvegardée ». | `Avant chaque modification, la version actuelle est sauvegardée (les 20 dernières, plus une par jour sur 14 jours). Les sauvegardes nommées sont conservées jusqu’à ce que tu les supprimes. .env n’est jamais sauvegardé : les clés restent des références ${…}.` |

---

## 4. Alertes, journal et notifications (`src/lib/i18n/messages.js`, `src/lib/notify/fields.js`)

### `src/lib/i18n/messages.js`
| Clé | Texte actuel FR | Problème | Suggestion FR (et EN) |
|---|---|---|---|
| `alert.service.slow` | `{name} répond mal` | « répond mal » est vague. | `{name} répond lentement` (`{name} is responding slowly`) ou `{name} est instable` |
| `alert.source.down.meta` | `la source ne répond plus à Preemdesk` | « à Preemdesk » est redondant. | `la source ne répond plus` (`the source is not responding`) |
| `alert.node.metric` | `Nœud : {label} élevée` | Accord féminin figé (`élevée`), faux si `{label}` est masculin (« CPU élevée »). | `Nœud : alerte sur {label}` (`Node: {label} alert`) |
| `alert.speedtest.drop.meta` | `{last} Mb/s, d’habitude {median} Mb/s` | Familier. | `{last} Mb/s (médiane : {median} Mb/s)` (`{last} Mb/s (median: {median} Mb/s)`) |
| `alert.cert.issuer` | `émis par {issuer}, pas renouvelé` | Familier. | `émis par {issuer}, non renouvelé` (`issued by {issuer}, not renewed`) |
| `alert.remote.meta` | `{source} · l'appareil sortira du réseau ; renouveler ou désactiver l'expiration` | Imagé. | `{source} · l’appareil sera déconnecté à expiration ; renouvelle la clé ou désactive l’expiration` |
| `log.container.ok` | `[{tag}] {name} va de nouveau bien` | Familier. | `[{tag}] {name} est de nouveau opérationnel` (`[{tag}] {name} is healthy again`) |
| `notify.test.text` | `Preemdesk : essai de notification. Si tu lis ceci, les alertes arriveront ici.` | Déjà en tutoiement — très bien ! | OK (ou `Preemdesk : notification de test. Si tu lis ceci, les alertes arriveront bien ici.`) |

### `src/lib/notify/fields.js`
| Emplacement | Texte actuel | Problème | Suggestion FR |
|---|---|---|---|
| L14 | `Le nom dans cette liste et dans les messages d’essai ; vide, celui du service.` | Elliptique. | `Nom affiché dans cette liste et dans les tests (par défaut : nom du service).` |
| L22 | `Renvoie une alerte qui dure, toutes les N heures (1 à 168) ; vide : jamais.` | « une alerte qui dure » → « persistante ». | `Répète une alerte toujours active toutes les N heures (1 à 168 ; laisser vide pour désactiver).` |
| L29 | `Pendant ces heures (celles du conteneur), seul le critique part ; le reste part à leur fin.` | Elliptique. | `Plage horaire silencieuse (heure du conteneur) : seules les alertes critiques sont envoyées immédiatement ; les autres partent à la fin de la plage.` |
| L55 / L81 | `...l’assistant IA répond au propriétaire du serveur seulement, en lecture seule, à son niveau. /new recommence.` | « à son niveau » obscur sans référence à `assistant.level`. | `…l’assistant IA répond uniquement au propriétaire du serveur (lecture seule, selon le niveau configuré dans assistant.level). Envoie /new pour démarrer une nouvelle conversation.` |
| L119 | `Un POST JSON par envoi (n8n, Home Assistant…). Gardée dans .env : elle porte souvent un secret.` | « porte souvent un secret » maladroit. | `Reçoit une requête POST JSON à chaque alerte (n8n, Home Assistant…). Stockée dans .env par sécurité.` |

---

## 5. Widgets, résumés et métadonnées (`src/lib/widgets/`)

### Métadonnées de la bibliothèque (`src/lib/widgets/*/meta.js`)
- **Ajouter les 7 descriptions manquantes** : `ai`, `api`, `backups`, `indexers`, `remote`, `security`, `uptime`.
- **Uniformiser la casse** : `router/meta.js` commence par une majuscule (`La box : …`) alors que toutes les autres commencent par une minuscule.
- **Lisser quelques descriptions** :
  - `plex-now` (`Lecture`) : `ce qui se regarde, derniers flux, à venir` → `lecture en cours, ajouts récents et sorties à venir`.
  - `tabs` (`Carte à onglets`) : `plusieurs vues dans la place d’une seule` → `regroupe plusieurs cartes dans un seul emplacement`.
  - `topology` (`Topologie`) : `les machines en scène, et ce qui tombe avec elles` → `vue circuit des machines et impact d’une panne`.
  - `updates` (`Mises à jour`) : `les images Docker en retard` → `images Docker ayant une mise à jour disponible`.

### Widgets spécifiques
- **`src/lib/widgets/terminal/Component.svelte`** (on conserve `LOCK` / `LOCKED` / `UNLOCK` / `LIVE`) :
  - L197 : `Reverrouiller : le shell se ferme, le terminal redevient un journal` → `Verrouiller le shell et revenir au journal`.
  - L206 : `Terminal fermé : pourquoi` → `Terminal indisponible : voir la raison`.
  - L224 : `PREEMDESK_READONLY est posé : Preemdesk n'écrit rien et n'ouvre aucun shell.` → `PREEMDESK_READONLY est actif : l’écriture et le shell sont désactivés.`
  - L242 : `Terminal verrouillé : UNLOCK ouvre le shell de Preemdesk, d’où joindre tes machines` → `Terminal verrouillé : déverrouille-le pour ouvrir le shell de Preemdesk.`
- **`src/lib/widgets/alerts/Component.svelte`** :
  - L115 : `Couper toutes les alertes : ni bandeau, ni notification` → `Mettre toutes les alertes en sourdine (ni bandeau, ni notification)`.
- **`src/lib/widgets/summary.js`** :
  - L171 / L174 : `tout est en place` / `en place` → `protégé` ou `nominal`.
  - L218 : `image en retard` → `mise à jour disponible` (ou `image à mettre à jour`).
  - L242 : `{x} / {y} répondent` → `{x} / {y} actifs`.
  - L254 : `bientôt échu` → `expire bientôt`.

---

## 6. Aide YAML, validation et fiches de sources (`src/lib/config/` et `src/lib/sources/`)

### `src/lib/config/explain.js`
- **L119** : `Vouliez-vous dire « ${near} » ?` → **`Voulais-tu dire « ${near} » ?`** (alignement tutoiement).

### `src/lib/config/key-docs.js`
**Raccourcissement des pavés principaux** (principe validé : garder 100 % des clés, valeurs et bornes, retirer le superflu) :
- **`notify` (L205)** :
  > Liste des destinations de notification (actives même page fermée) : `discord`, `telegram`, `ntfy`, `gotify` ou `webhook`. Options communes : `name`, `min` (`warning` ou `critical`), `remind` (rappel toutes les N heures, 1–168), `quiet` (heures calmes, ex. `23-7`), `assistant: true` (chat IA via Telegram ou bot Discord). Stocke les secrets dans `.env` (`${VAR}`). Configurable aussi depuis Réglages › API et services.
- **`appearance.cpuView` (L63)** :
  > Vue CPU par défaut des cartes Hyperviseur : `ring` (anneau), `beat` (pouls), `scope` (oscilloscope par cœur) ou `ridges` (lignes de crête par cœur). Les vues par cœur utilisent Node Exporter ou Unraid (sinon le total). Surchargeable par carte via sa roue crantée (`options.cpu`).
- **`layout.widgets.*.options.entities` (L351)** :
  > Entités Home Assistant affichées dans la carte Maison (40 max. ; absent : résumé seul) : identifiant (`sensor.salon_temperature`) ou `{ entity, name, alert }`. `alert` accepte `above`, `below`, `open` (minutes), `severity` (`warning` ou `critical`), ou `false` pour couper une alerte automatique (fumée, gaz, fuite). Configurable depuis la carte (`ENTITÉS ▾`).
- **`layout.labels` (L287)** :
  > Vue en étiquettes : regroupe les cartes des autres desks (sondes dans le dock à gauche, vues en onglets, Services et ses cartes d’accueil au centre). Un clic sur une étiquette ouvre sa carte, Échap revient à l’accueil. `labels: {}` suffit pour l’activer.
- **`layout.widgets.*.options.machines` (L353)** :
  > Machines affichées dans la carte Ressources (30 max. ; dans cet ordre) : nom d’une source Proxmox (`proxmox`), invité (`proxmox/101`), Unraid ou Node Exporter. Preemdesk enregistre l’historique chaque minute dans `history/` quand la source n’en garde pas. Configurable depuis la carte (`machine ▾`).
- **`layout.widgets.*.options.hide` (L322)** : raccourcir en gardant uniquement la liste `Carte : bloc1, bloc2…` et mentionner « Configurable via la roue crantée (AFFICHER). Les alertes restent toujours visibles. »

**Autres tournures à lisser dans `key-docs.js`** :
- L15 (`locale`) : retirer la mention provisoire « L’interface se traduit par morceaux… » une fois l'i18n terminé.
- L18 (`ambiances`) : `Ambiances à soi, deux au plus` → `Ambiances personnalisées (2 maximum)`.
- L29 (`appearance.second`) : `la couleur de la maison qui s'en distingue le plus` → `la couleur prédéfinie la plus contrastée`.
- L142 (`zones.proxies`) & L150 (`auth.header`) : remplacer `cru` (*croire*) par `accepté` / `de confiance`.
- L173 (`speedtest.every`) : `Un test toutes les combien d’heures` → `Intervalle entre deux tests, en heures (1 à 168, défaut : 24).`
- L185 (`feeds.*.every`) : `une phrase toutes les combien d’infos` → `Fréquence d’insertion : une phrase toutes les N infos (1 à 50, défaut : 5).`
- L308 (`layout.widgets.*.refresh`) : `jamais plus vif que sa source` → `jamais plus fréquent que la limite de sa source`.
- L326 (`layout.widgets.*.sources`) : `les cartes qui réunissent leurs sources n’ont qu’une place par desk` → `les cartes agrégeant plusieurs sources ne peuvent apparaître qu’une fois par desk`.
- Remplacer `BOX` par `Box` partout dans le fichier.

### `src/lib/sources/*.js`
- `api.js` : `pour un service sans carte à lui : une carte API en montre les champs qu'on lui coche` → `pour un service sans intégration dédiée : la carte API affiche les champs sélectionnés, en chiffres ou en liste.`
- `beszel.js` : `Un compte du hub, même sans droits d'administration.` → `Un compte du hub suffit (même sans droits d’administration).`
- `crowdsec.js` : `Les adresses bannies chez soi et le scénario qui les a prises` → `Adresses bannies et scénario déclencheur, dans la carte Sécurité.`
- `technitium.js` : `dans la carte réseau` → `dans la carte Réseau`.
- `unifi.js` : `dans la carte BOX` → `dans la carte Box`.
- `weather.js` : `Ambiguë ? Écris plutôt lat et lon dans le YAML.` → `Si le nom est ambigu, indique plutôt lat et lon dans le YAML.`

---

## 7. Documentation utilisateur (`README.md`, `docs/`, `CHANGELOG.md`)

### Documents publics vs internes
- **Publics (utilisateurs / contributeurs)** : `README.md`, `docs/guide.md`, `docs/flux.md`, `docs/sondes.md`, `docs/sources.md`, `CHANGELOG.md`.
- **Internes** : `PRODUCT.md` (obsolète), `docs/catalogue.md` (brainstorm interne), **`docs/homelab.md`** (inventaire privé `yahncloud` avec IPs — **à exclure avant publication**).

### `README.md`
- Uniformiser en **tutoiement** (supprimer les passages en `on`).
- **L67** : mettre à jour le tag Docker `0.2` → `0.8` (et le placeholder `OWNER` à la publication).
- **L20** : `Rien n'est un simple voyant quand la source en sait plus.` → `Dès qu’une source fournit des données détaillées, Preemdesk affiche bien plus qu’un simple voyant.`
- **L22** : `Une panne donne une alerte, pas dix ; elles partent…` → `Une panne ne déclenche qu’une seule alerte, pas dix ; les notifications partent vers Discord, Telegram, ntfy, Gotify ou un webhook, même page fermée.`
- **L32-34** : `/settings fait créer le mot de passe admin. Les API et les services s'ajoutent depuis les réglages, testés avant d'être enregistrés, leurs clés rangées dans .env.` → `/settings t’invite à créer ton mot de passe admin. Tu ajoutes tes API et services depuis les réglages : ils sont testés avant l’enregistrement et leurs clés sont stockées dans .env.`
- **L37-39** : ajouter des verbes d'action au lieu de la liste purement nominale.
- **L43** : `historique d'un an que Preemdesk tient lui-même` → `historique d’un an enregistré par Preemdesk lorsque la source n’en conserve pas`.
- **L58** : `(un coffre Obsidian convient)` → `(compatible avec un coffre Obsidian)`.
- **L109-110** : `Exposé hors du réseau local, Preemdesk reste derrière une authentification` → `S’il est exposé hors du réseau local, Preemdesk doit rester protégé par une authentification`.

### `docs/guide.md`
- **Incohérences à corriger** :
  - L163-165 vs L282-283 : supprimer la contradiction sur l'état de la traduction de l'interface.
  - L383 vs `docs/flux.md` L131 : harmoniser le nom du bouton (`DÉTECTER` vs `TOPOLOGIE`).
  - L405 : remplacer `SORTIES` par `Calendrier`.
  - L506-508 : mettre à jour les tags `0.2.3` / `0.2` → `0.8`.
  - L657 vs L669 : harmoniser le nom de variable `.env` (`NOTIFY_DISCORD_URL` vs `${DISCORD_WEBHOOK}`).
  - Uniformiser `Box` (et non `BOX`).
- **Fautes et faux sens** :
  - L52 : `ou l'arrête de surveiller` → `ou cesse de la surveiller`.
  - L156 : `à quel rythme elle se relève` → `à quelle fréquence elle est relevée`.
  - L210 : `celui de la période passée part` → `le bilan de la période écoulée est envoyé`.
- **Tournures à lisser** : L12 (`stocké sous forme d’empreinte (hash)`), L27 (`ce qui sera importé`), L29-30 (`n’est pas importée`), L78 (`avec un nom de domaine invalide`), L158 (`jamais plus fréquent que ce que la source supporte`), L249 (`Aucun port n’a besoin d’être ouvert`), L255 (`si la panne a été résolue, et si elle s’est reproduite depuis`), L700 (`n’accepte cet en-tête que s’il provient d’un proxy déclaré`), L753 (`une connexion provenant de ce proxy`).
- **Lisibilité** : découper les blocs *Un desk en étiquettes* (L99-130), *Boîte noire* (L218-232) et *L'assistant IA* (L233-250) en sous-sections courtes.

### `docs/flux.md`
- **L131-132** : `Le bouton TOPOLOGIE (…) Elle n'écrit qu'après validation` → corriger l'accord (`Il`) et harmoniser le nom du bouton avec `guide.md`.
- **L52 & L56** : expliciter « troisième / quatrième couleur » (jargon interne).
- **L74** : `viser un bloc atténue ce qui ne le touche pas` → `survoler un bloc atténue les éléments qui n’y sont pas reliés`.
- **L92** : `Les paquets suivent les octets, pas le sens du lien.` → `Les particules animées suivent le sens réel du trafic, pas celui de la flèche du lien.`
- **L98** : `y apparaît seul` → `y apparaît automatiquement`.
- **L123** : `Le point de métriques se lit seul` → `Le point d’accès des métriques est en lecture seule`.

### `docs/sondes.md`
- **L91-92** : déplacer l'avertissement sécurité sur le **port 9100** (Node Exporter) depuis la fin de la section Glances vers la section Node Exporter.
- **L59-60 & L85** : remonter le bloc YAML Glances juste après `ou :`, avant la note systemd.
- **L43** : `la carte Stockage montre les disques du conteneur et le réseau, le sien.` → `la carte Stockage affiche les disques du conteneur et les cartes réseau son propre trafic.`

### `docs/sources.md` & `CHANGELOG.md`
- `docs/sources.md` : L39 (`renvoie un code 200 même en cas de refus (identifiants invalides)`), L68 (`Ne jamais envoyer au navigateur autre chose que des données prêtes à afficher`).
- `CHANGELOG.md` : L9 (`affiche le journal et permet de l’effacer`), L83 (`et non plus sur la carte entière`), L105 (`mesure correctement`), L59/143/177/188 (préfixer les correctifs par `Correctif :`).

---

## 8. Ordre conseillé pour la passe de correction & i18n

1. **Corriger le français dans les composants déjà passés en `t('…')`** (`Header.svelte`, `DeskNav.svelte`, `AppearancePanel.svelte`, `presets.js`, `WallpaperPicker.svelte`, `messages.js`) et mettre à jour leurs clés dans `src/lib/i18n/ui.en.js`.
2. **Nettoyer le français dans le reste de l'UI** (`EditBar`, `AssistantPanel`, `MobileOrder`, `ServiceFrame`, `TopologyDetect`, `login`, `settings`, widgets) au fil de l'ajout de `t('…')`, et remplacer les `'fr-FR'` en dur par `locale()`.
3. **Raccourcir et nettoyer `key-docs.js`, `explain.js` et `src/lib/sources/*.js`**, puis les passer en i18n.
4. **Mettre à jour la documentation** (`README.md`, `docs/guide.md`, `docs/flux.md`, `docs/sondes.md`, `docs/sources.md`, `CHANGELOG.md`).
