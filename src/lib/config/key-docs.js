import { DEFAULTS } from '#lib/theme/appearance.js';
import { language, t } from '#lib/i18n/t.js';
import { SOURCES } from '#lib/sources/index.js';
import { DOCS_EN } from './key-docs.en.js';
import { ConfigSchema } from './schema.js';

/**
 * Ce que veut dire chaque clé du YAML, pour l'aide de l'éditeur des réglages. Le texte dit le rôle ;
 * les valeurs permises, les bornes et le défaut viennent du schéma, et restent donc à jour.
 * Dans un chemin, `*` est un élément de liste ; `layout` vaut pour `layouts.desktop`,
 * `layouts.wide`, chaque desk de `layouts.desks` et son `wide`.
 */
const DOCS = /** @type {Record<string, string>} */ ({
	title: "Titre du tableau, dans l'en-tête et l'onglet du navigateur.",
	logo: "Image à la place du logo PREEMDESK : une adresse http(s), ou le chemin d'un fichier de static/.",
	locale:
		'Langue de l’instance, au format BCP 47 : fr-FR (défaut) ou en-GB, choisie aussi dans le panneau des réglages (Langue). L’interface, les alertes, le journal, les notifications sortantes, les dates et les nombres suivent (en-US donne l’heure sur 12 h) ; une langue sans traduction reste en français.',
	appearance:
		"Apparence et effets. Le panneau d'apparence écrit ici ; une clé absente prend sa valeur par défaut.",
	ambiances:
		"Ambiances personnalisées (2 maximum) : enregistrées depuis le panneau des réglages (AMBIANCE, quand il dit PERSONNALISÉ), elles s'y ajoutent aux préréglages comme des boutons.",
	'ambiances.*.name': 'Nom du bouton, 16 caractères au plus : PERSO 1 à l’enregistrement, à changer ici (SOIRÉE).',
	'ambiances.*.values':
		"Ce que l'ambiance règle : les mêmes clés qu'un préréglage (mouvement, effets, halo, comètes, bandeau, salutation), décrites sous appearance.",
	reports:
		'Bilans envoyés aux notifications, à 9 h : weekly (le lundi), monthly, quarterly, semiannual, yearly (le 1er du mois qui suit). Plusieurs au choix ; [] n’en envoie aucun ; sans cette clé, monthly. Le panneau des réglages l’écrit (Alertes › Bilans) ; chaque bilan se relit dans HISTORIQUE › BILANS.',
	'appearance.theme':
		"Couleurs de l'interface : jaune, cyan, rose, signature (dégradé), synthwave, ou perso (la couleur d'accent, voir accent).",
	'appearance.accent':
		"La couleur du thème perso, #rrggbb. Assez claire pour se lire sur les cartes (contraste 4,5:1 sur le noir, comme les cinq thèmes) : une teinte trop sombre est refusée. #e86bff par défaut.",
	'appearance.second':
		"La couleur secondaire du thème perso, #rrggbb, aussi claire que l'accent : le dégradé du thème va de l'accent vers elle. Vide (défaut) : la couleur prédéfinie la plus contrastée.",
	'appearance.background':
		'Fond de la page : oled (noir), crt, neon, retro (soleil et montagnes), ou custom (une image : un fond livré ou la sienne, voir wallpaper). logo, retiré, se lit comme retro.',
	'appearance.wallpaper':
		"Image du fond custom : un fond livré avec Preemdesk (circuit, synthetic, mesh, city-bokeh, cybercity-bokeh), ou une image ajoutée depuis le panneau d'apparence et rangée dans config/wallpapers/. Vide : aucune.",
	'appearance.horizon': 'Retiré : le fond retro n’a plus que ses montagnes. Toléré, sans effet.',
	'appearance.cards': 'Matière des cartes : holo (reflet holographique) ou glass (verre dépoli).',
	'appearance.cardOpacity':
		'Opacité des cartes, en %. 100 : opaques. En verre, le flou reste visible presque jusqu’au bout et la carte rejoint le plein sans à-coup. Sous 85, les libellés passent sous le contraste 4.5:1 sur le soleil rétro.',
	'appearance.cardEdgeColor':
		'Couleur du trait qui entoure les cartes : line (gris discret, défaut), accent (couleur principale du thème, comme le panneau Réglages) ou second (couleur secondaire du thème).',
	'appearance.cardEdge':
		'Épaisseur du trait qui entoure les cartes, de 1 à 4 px (1 par défaut). Les panneaux de réglages gardent un trait fin.',
	'appearance.cardFrame':
		'Forme du cadre des cartes : simple (défaut) ou bezel (double bezel : filet intérieur discret et équerres d’accent sur les deux chanfreins).',
	'appearance.cardTitle':
		'Titre des cartes : classic (étiquette pleine, défaut), placed (deux plaques, le nom puis la source), straddle (ces plaques posées sur le trait du haut), engraved (texte gravé dans le trait) ou tab (onglet biseauté intégré en haut de la carte). Hors classic, l’heure du dernier relevé s’inscrit dans le trait du bas.',
	'appearance.scanlines': "Lignes de balayage façon écran cathodique, en %. 0 : aucune.",
	'appearance.glowLevel': 'Intensité du halo lumineux, en %.',
	'appearance.scale': "Taille de toute l'interface, en %.",
	'appearance.artifacts': 'Fréquence des artefacts autour du logo, en %.',
	'appearance.logoGlitch': 'Fréquence des rafales de glitch du logo, en %.',
	'appearance.titleSeconds': "Le titre et le badge se relaient dans l'en-tête : durée du titre, en secondes.",
	'appearance.badgeSeconds': 'Durée du badge, en secondes. 0 : le titre reste seul.',
	'appearance.decodeMs': "Durée du décodage du titre, en millisecondes. 0 : il apparaît d'un coup.",
	'appearance.tickerSpeed':
		'Rythme du bandeau NET//FEED : combien de temps chaque info reste avant la suivante. normal : 6 s, plus un peu pour un long titre (15 s au plus) ; slow : 1,6 fois plus ; fast : 0,6 fois.',
	'appearance.cometSpeed': 'Vitesse des comètes de la carte Ressources : slow, normal ou fast ; off les retire.',
	'appearance.trafficRange': 'Période des courbes de la carte Ressources : 1h, 12h, 24h, 1w (semaine), 1m (mois), 1y (an).',
	'appearance.terminalHide':
		'Sources masquées dans le terminal, séparées par des virgules sans espace (ex. ping,frigate).',
	'appearance.serviceSort':
		'Ordre de la carte Services : status (alertes en tête), config (ordre du fichier), name, ou custom (voir serviceOrder).',
	'appearance.refreshRate':
		'Rythme de rafraîchissement des cartes sans rythme à elles : fast (2 fois plus souvent), normal, ou eco (3 fois moins souvent). Par défaut, Hyperviseur 5 s, Invités, Lecture, Box et Onduleur 10 s, Services 30 s, Stockage 60 s, Compteurs 5 min, Météo 15 min, Calendrier 30 min. Le rythme de chaque carte se lit au survol de son titre ; sa roue crantée en choisit un autre (refresh de la carte).',
	'appearance.showRefresh':
		'Affiche le rythme de chaque carte à côté de son titre (↻ 5 s), au lieu du seul survol. Défaut : false.',
	'appearance.cpuView':
		'Vue CPU par défaut des cartes Hyperviseur : ring (anneau), beat (pouls), scope (oscilloscope par cœur) ou ridges (lignes de crête par cœur). Les vues par cœur utilisent Node Exporter ou Unraid (sinon le total). Surchargeable par carte via sa roue crantée (options.cpu).',
	'appearance.ramView':
		'La vue de la RAM des cartes Hyperviseur : ring (anneau, défaut), level (niveau sur la dernière heure, sous le plafond de la machine) ou matrix (matrice : des cases rangées par propriétaire, invités, hôte, cache du noyau et libre ; le cache vient de Node Exporter, les invités de Proxmox, Unraid, vérifié sur 7.4, ne donne que système, cache et libre ; sans détail, utilisée et libre). Défaut des cartes qui ne nomment pas la leur ; la roue crantée de chaque carte écrit la sienne (options.ram).',
	'appearance.metricStyle':
		"Mesures de l'hyperviseur en barres (bars) ou en courbes (chart) : la dernière heure, une valeur par minute. Défaut des cartes qui ne nomment pas la leur ; la roue crantée de chaque carte écrit la sienne (options.metrics).",
	'appearance.gaugeStyle': 'Jauges crantées (segments) ou barres néon (neon).',
	'appearance.effects': "permanent : effets toujours actifs. state : logo calme tant qu'aucun incident n'est signalé.",
	'appearance.ticker':
		"Bandeau NET//FEED en bas de l'écran : une info à la fois, celles des flux (feeds), sinon celles du homelab.",
	'appearance.lightMode':
		"Mode léger pour petite machine : le mouvement s'arrête, pas les données ; une anomalie clignote ; les images des caméras s'espacent (trois fois moins souvent).",
	'appearance.animations': "Animations de l'interface. Le réglage « réduire les animations » du système prime.",
	'appearance.glitches': 'Glitchs du logo et des titres.',
	'appearance.glow': 'Halo lumineux autour des éléments.',
	'appearance.nodeStacked':
		"true : sur les cartes Hyperviseur, le CPU et la RAM l'un sous l'autre, chacun sur toute la largeur (fait pour le battement, l'oscilloscope, les crêtes, le niveau et la matrice). false (défaut) : côte à côte quand la carte est assez large. Défaut des cartes qui ne nomment pas la leur ; la roue crantée de chaque carte écrit la sienne (options.stacked).",
	'appearance.headerWeather':
		'true : la météo (icône et température) sur la ligne de la date, sous l’horloge. Il faut une source weather. false par défaut.',
	'appearance.greeting':
		"true (défaut) : à chaque chargement de la page, une salutation selon l'heure (« BONSOIR, CHOOM », « NUIT BLANCHE, CHOOM ? »…) prend la place du titre quelques secondes, seule dans l'en-tête, puis le titre et le reste de l'en-tête reviennent. false : le titre d'emblée. Ni en mode édition ni en kiosque.",
	'appearance.greetingName':
		"Le nom de la salutation (« BONSOIR, ALEX »), 24 caractères au plus. Vide (défaut) : choom.",
	'appearance.netrunner':
		"Le pseudo affiché derrière « netrunner: » sous le titre de l'en-tête, 24 caractères au plus. Vide (défaut) : choom.",
	'appearance.webSearch':
		"Entrée dans le champ de recherche de l'en-tête, quand aucun service ni lien ne répond : la recherche part sur ce moteur, dans un nouvel onglet. Un ? en tête y va d'emblée. off (défaut) | duckduckgo | google | qwant | startpage | brave.",
	'appearance.smallCards':
		"true : en mode édition, une carte peut descendre jusqu'au minimum de son type, et son contenu défile. false (défaut) : elle ne descend pas sous la hauteur où son contenu tient, et grandit d'elle-même s'il déborde.",
	'appearance.frameLinks':
		"Les liens vers les services s'ouvrent dans une lightbox, sans quitter le tableau de bord. Un service au certificat refusé (auto-signé, expiré) s'ouvre quand même dans un onglet. Désactivé : un nouvel onglet. Défaut : false.",
	'appearance.servicesXl': 'Ancien réglage (remplacé par serviceSize: lg).',
	'appearance.serviceSize':
		"Taille des tuiles de la carte Services : sm (registre 1 ligne, défaut) ou lg (tuiles 2 rangées, et une matrice plus haute à l'accueil de la vue en étiquettes ; md accepté comme alias).",
	'appearance.serviceGroupBy':
		'true (défaut) : regroupe la carte Services par gestionnaire (Proxmox, Portainer, autres). false : une seule liste ou grille.',
	'appearance.serviceCompactPods':
		'true (défaut) : affiche les conteneurs et invités sans lien (hors panne) en puces compactes dans chaque socle. false : les affiche en lignes à la hauteur S.',
	'appearance.serviceUsage':
		'true : affiche la consommation CPU et RAM des conteneurs sur les tuiles et puces de la carte Services. false (défaut).',
	'appearance.serviceUsageBar':
		'true (défaut) : affiche la jauge 2 px de charge CPU sous les tuiles Services quand serviceUsage est actif. false : chiffres seuls.',
	'appearance.dotSize':
		'Taille des pastilles d’état dans toute l’interface : sm (8 px), md (10 px, défaut) ou lg (12 px).',
	'appearance.serviceLogos':
		'true (défaut) : dans Services, Flux, Invités, Liens et les réglages, le logo de chaque service devant son nom, aux couleurs du thème ; dans Topologie, en hologramme au-dessus du bloc visé. Reconnu à son nom, sinon à son adresse ; icon le force sur une tuile. Une ligne ou un bloc trop étroit garde son nom seul.',
	'appearance.cameras': "Images des caméras. false : la carte Caméras n'affiche rien.",
	'appearance.alertEcg': "Alerte critique : tracé d'électrocardiogramme sous l'en-tête (pas sur un desk en étiquettes, qui a son biomoniteur, sauf si on l'a retiré).",
	'appearance.alertEdges': "Alerte critique : les bords de l'écran rougissent.",
	'appearance.alertBeacon': 'Alerte critique : faisceaux de gyrophare.',
	'appearance.alertBreach': "Alerte critique : cible, balayage et fragments d'intrusion.",
	'appearance.alertSlow': 'Alerte critique : rythme deux fois plus lent.',
	'appearance.alertSound': "Alerte critique : bip à l'apparition (le navigateur exige un clic préalable).",
	'appearance.uiSound':
		"Micro-sons tactiles d'interface (changement de desk, onglets, mode édition, assistant). Désactivé par défaut.",
	'appearance.logoStyle': "Ancien réglage du fond logo, retiré : sans effet, il peut s'effacer.",

	providers:
		"Les sources de données, appelées par le serveur. Le nom d'une source est celui d'un service (proxmox, sonarr…), ou un nom libre avec kind pour en déclarer plusieurs. Une clé s'écrit ${NOM_VARIABLE} et sa valeur va dans .env.",
	'providers.*.kind':
		'Le service de cette source : facultatif quand la source porte son nom, obligatoire sous un nom libre (pve-garage: { kind: proxmox, … }).',
	notes:
		"Où vivent les notes : des fichiers Markdown ordinaires, que rien n'oblige à relier à autre chose.",
	alerts:
		'Seuils des alertes, communs à tout le tableau, quelle que soit la carte qui les affiche. Ils remplacent les options de la carte Alertes, qui restent lues en repli.',
	'alerts.stalledTorrentDays': 'Un torrent bloqué depuis plus de N jours est signalé, de 1 à 365. 30 par défaut.',
	'alerts.backupDays':
		"Une machine dont la dernière sauvegarde a plus de N jours est en retard, dans la carte Sauvegardes et en alerte. De 1 à 365, 8 par défaut : une sauvegarde hebdomadaire et un jour de marge.",
	'alerts.diskPercent':
		'Un disque plein au-delà de ce %, de 1 à 100, est signalé. 90 par défaut. Les disques de données d’un array Unraid, qui se remplissent l’un après l’autre, ne comptent qu’à diskCriticalPercent : l’array entier dit s’il reste de la place.',
	'alerts.cpuTemp':
		"Température du processeur (°C) qui déclenche l'alerte du nœud, si elle tient cpuTempMinutes. De 40 à 120, 85 par défaut : les pointes d'un turbo restent en dessous.",
	'alerts.cpuTempMinutes':
		"Combien de minutes la température doit tenir cpuTemp avant l'alerte, de 0 (aussitôt) à 60. 2 par défaut.",
	'alerts.cpuTempClear':
		"L'alerte de température ne se rétablit que sous ce seuil (°C), plus bas que cpuTemp : une température qui oscille autour du seuil ne la fait pas clignoter. 75 par défaut.",
	'alerts.diskCriticalPercent':
		"Au-delà de ce %, l'alerte de disque devient critique ; au-dessus de diskPercent. 97 par défaut.",
	'notes.dir':
		"Dossier des notes. Un coffre Obsidian, monté dans le conteneur, les rend communes aux deux. Relatif : à partir du dossier de la config. Défaut : notes, à côté de la config.",
	'providers.*.url': "Adresse de la source, avec http:// ou https:// et le port : IP et port, adresse du reverse proxy, ou nom du conteneur sur le réseau Docker de Preemdesk (http://sonarr:8989). Par nom de conteneur, ajoute un href public pour les liens.",
	'providers.*.key': "Clé d'API, en référence ${NOM_VARIABLE} vers .env.",
	'providers.*.login': 'Identifiants au format utilisateur!motdepasse, en référence ${NOM_VARIABLE} vers .env.',
	'providers.*.insecure':
		'true : accepte un certificat auto-signé. Son interface s’ouvre alors dans un onglet, jamais dans la page : elle lui ferait perdre son cadenas.',
	'providers.*.href':
		"Adresse qu'ouvre le titre de la carte de cette source, si elle diffère de celle qu'appelle le serveur (nom public, port de l'interface). Absente : url.",
	'providers.*.severity':
		'Gravité des alertes de cette source : critical (onglet ALERTE), warning (carte Alertes) ou info (journal seul, sans faire passer le POULS ni les panneaux LCD en alerte ; défaut de gallery, facts et weather). critique et alerte, les mots d’avant, restent acceptés.',


	zones:
		'D’où vient une visite. Du réseau local, tout est permis ; de l’extérieur (Cloudflare, ou une adresse hors du réseau local), Preemdesk n’est qu’un affichage : ni terminal, ni réglages, ni écriture. Dans le doute, une visite est extérieure. ?zone=outside montre la page comme l’extérieur la voit, ?zone=lan revient.',
	'zones.lan':
		'Les adresses du réseau local, en plages (192.168.1.0/24). Remplace le défaut : les plages privées et la boucle locale. Tailscale (100.64.0.0/10) n’en fait pas partie, car d’autres réseaux utilisent cette plage : ajoute-la, avec le reste du défaut, si tu l’utilises. À restreindre pour laisser dehors un réseau d’invités. La page de réglages montre l’adresse vue et la zone, de l’extérieur aussi.',
	'zones.proxies':
		'Les proxys dont l’en-tête X-Forwarded-For est accepté (Caddy, dans son réseau Docker). Défaut : les plages privées. Un visiteur qui se connecte sans eux est jugé sur sa propre adresse. Déclarés, une connexion de l’un d’eux sans cet en-tête devient extérieure : utile derrière Docker Desktop ou Docker rootless, où tout semble venir d’une passerelle locale.',
	'zones.outside':
		'Ce que l’extérieur voit en plus de l’affichage : cameras (les images des caméras), notes. Défaut : rien.',

	auth: 'L’accès à la page : un mot de passe (PREEMDESK_AUTH_PASSWORD_HASH en scrypt ou PREEMDESK_AUTH_PASSWORD), l’en-tête d’un proxy d’authentification (header), ou les deux. Sans aucun, la page reste ouverte. S’identifier ne change pas ce que permet chaque zone.',
	'auth.zones':
		'Qui doit s’identifier : outside (défaut), les visites de l’extérieur seulement, la maison reste libre ; all, tout le monde, réseau local compris.',
	'auth.edit':
		'Qui peut modifier le tableau sur le réseau local (plateau, apparence, notes, sourdine, fonds d’écran, PTZ) : lan (défaut, tout le réseau local) ou admin (exige la session admin ouverte dans /settings).',
	'auth.header':
		'L’en-tête où un proxy d’authentification transmet la personne connectée : Cf-Access-Authenticated-User-Email (Cloudflare Access), Remote-User (Authelia), X-authentik-username (Authentik). Accepté uniquement depuis un proxy de confiance déclaré dans zones.proxies : n’importe qui peut écrire cet en-tête lui-même. Absent : seul le mot de passe ouvre.',

	assistant:
		'L’assistant IA : ce que Preemdesk lit pour lui (src/lib/assistant), en lecture seule. Son modèle est la première source llm (Réglages › API, Modèle IA) ; il répond dans la page (bouton IA de l’en-tête, ENVOYER À L’IA de la boîte noire), du réseau local avec le mot de passe admin, et par Telegram ou Discord si une destination de notify le permet.',
	'assistant.level':
		'Ce qui part vers le modèle de l’assistant : facts (défaut ; l’état, les mesures, les captures sans leurs journaux), logs (les journaux des conteneurs en plus, masqués), all (les vrais noms du réseau, pour un modèle chez soi). Les adresses, domaines et e-mails deviennent des pseudonymes (HÔTE-1…) sauf en all ; les secrets de .env ne partent jamais. Changer de niveau recommence les conversations.',
	'assistant.budget':
		'Le plafond du jour, en jetons envoyés et reçus par le modèle de l’assistant (200000 par défaut, 1000 au moins) : atteint, l’assistant se tait jusqu’au lendemain (minuit à l’heure du serveur, TZ). Compté jour par jour dans history/assistant-usage.json : un redémarrage ne le remet pas à zéro.',
	'assistant.diagnose':
		'Le diagnostic automatique (true, false par défaut ; Alertes › Diagnostic IA dans le panneau des réglages) : une panne critique encore là au bout de 10 minutes, la racine seule, reçoit un appel au modèle de l’assistant, une fois par panne, 3 par jour au plus, compté dans son plafond. Gardé dans la capture de la boîte noire, envoyé à chaque destination des notifications ; rien pour une alerte en sourdine.',
	'assistant.persona':
		'Le caractère de l’assistant : normal (par défaut, sobre et direct), netrunner (quelques touches d’argot cyberpunk tout en restant clair) ou custom (ton libre décrit dans assistant.personaPrompt). S’applique au chat, à Discord, à Telegram et aux diagnostics automatiques.',
	'assistant.personaPrompt':
		'Consigne de ton libre (500 caractères max) utilisée quand assistant.persona vaut custom. Ne modifie jamais les règles de sécurité ni le format des commandes.',
	'assistant.mcp':
		'Le serveur MCP (/mcp), pour un agent qui tourne chez soi et parle MCP en HTTP (Claude Code, Gemini CLI, VS Code, Cursor…) : ses outils sont les lectures de l’assistant. Fermé tant qu’aucun jeton n’est créé (Réglages › ADMIN, qui donne aussi la commande à coller) ; coupé par PREEMDESK_READONLY.',
	'assistant.mcp.level':
		'Ce qui part vers l’agent : facts (défaut ; l’état, les mesures, les captures sans leurs journaux), logs (les journaux des conteneurs en plus, masqués), all (les vrais noms du réseau, pour un modèle chez soi). Les adresses, domaines et e-mails deviennent des pseudonymes (HÔTE-1…) sauf en all ; les secrets de .env ne partent jamais. Changer de niveau ferme les sessions ouvertes.',

	latency:
		'Les cibles de latence de la carte DÉBIT, sondées par Preemdesk deux fois par minute : cinq connexions TCP chronométrées (pas de ping ICMP, aucun droit spécial), d’où la latence médiane, la gigue et les pertes, gardées dans history/ (24 h à la minute, un mois, un an). Absent : 1.1.1.1:443 (INTERNET), dès qu’une carte DÉBIT est posée ; sans carte ni cible, rien ne part. 8 cibles au plus.',
	'latency.*.name': 'Le nom de la cible sur la carte, 30 caractères au plus : INTERNET, Box…',
	'latency.*.host': 'Son adresse : une IP ou un nom (1.1.1.1, la box 192.168.1.1, un serveur).',
	'latency.*.port': 'Le port où ouvrir la connexion, 443 par défaut : un port ouvert (80 ou 443 pour une box). Fermé, la cible paraît injoignable.',
	speedtest:
		'Le test de débit de la carte DÉBIT, fait par Preemdesk avec le protocole de LibreSpeed (6 connexions en descente, 3 en montée), sans rien envoyer à librespeed.org. Il consomme réellement du débit : environ 8 s à pleine vitesse dans chaque sens, soit près d’1 Go en descente sur une fibre à 1 Gb/s. Absent : aucun test. Le résultat est gardé dans history/ ; le bouton TESTER de la carte en lance un tout de suite.',
	'speedtest.every':
		'Intervalle entre deux tests, en heures (1 à 168, défaut : 24). Les serveurs publics sont offerts par des hébergeurs et des bénévoles : reste raisonnable.',
	'speedtest.server':
		'Le serveur : auto (défaut, le plus proche de la liste publique de librespeed.org), un serveur public par son numéro ou une partie de son nom (Paris), ou l’adresse de son propre LibreSpeed (http://192.168.1.10:8080, image ghcr.io/librespeed/speedtest).',
	'speedtest.seconds':
		'La durée de chaque sens, de 3 à 15 s (défaut 8) : plus long, plus juste et plus de données consommées.',
	feeds:
		'Le fil d’actualité du bandeau NET//FEED : des flux RSS ou Atom, lus par le serveur tous les quarts d’heure. Une info à la fois, « NOM : titre », mêlées à tour de rôle, les plus récentes d’abord (10 par flux) ; un clic ouvre l’article. Sans flux, ou s’ils sont tous injoignables, le bandeau montre l’état du homelab. 20 flux au plus.',
	'feeds.*.name': 'Le nom du flux devant chaque titre, 30 caractères au plus : KORBEN, LE MONDE… Absent : le titre du flux.',
	'feeds.*.url': 'L’adresse du flux, http:// ou https:// (les redirections sont suivies).',
	'feeds.*.file':
		'À la place d’url : un fichier de phrases maison, à côté de la config (choom.txt, sans dossier), une par ligne ; les lignes vides et celles qui commencent par # sont ignorées. Relu quand il change. Ses phrases se glissent entre les infos, au hasard, sans répétition avant d’avoir fait le tour, et se taisent pendant une alerte critique. name : le nom devant chaque phrase (absent : celui du fichier, en capitales) ; une ligne qui commence par une étiquette, [SYS//NET] texte, prend cette étiquette pour nom.',
	'feeds.*.every':
		'Avec file : fréquence d’insertion, une phrase toutes les N infos (1 à 50, défaut : 5). Sans flux ni homelab, les phrases passent seules.',
	bookmarks:
		'Les liens de la carte LIENS : des groupes (group), chacun ses liens (items : name, href, et abbr, 3 lettres au plus, à la place des initiales). Sans statut ni ping : pour ce qui n’est pas un service à surveiller. Une carte LIENS montre tous les groupes, ou ceux qu’elle nomme (options.groups). La recherche de l’en-tête les trouve.',
	'bookmarks.*.group': 'Le nom du groupe, en tête de ses liens : Dev, Perso…',
	'bookmarks.*.items': 'Les liens du groupe, dans cet ordre.',
	'bookmarks.*.items.*.name': 'Le nom du lien, tel qu’il s’affiche et que la recherche le trouve.',
	'bookmarks.*.items.*.href': 'Son adresse, http:// ou https://. Elle s’ouvre dans un nouvel onglet, ou dans la page avec frameLinks.',
	'bookmarks.*.items.*.abbr':
		'Jusqu’à 3 lettres à la place des initiales, sur une petite carte (AS pour Awesome Selfhosted). Absent : les initiales du nom. Un service reconnu montre son logo à la place (serviceLogos).',
	maintenance:
		'Les périodes de maintenance : pendant elles, les services qu’elles nomment ne comptent pas dans la disponibilité (gris hachuré) et leurs alertes se taisent (ni bandeau, ni notification, ni journal), listées en gris jusqu’à leur fin. Une plage ponctuelle (from, to) ou un créneau de la semaine (days, hours), à l’heure du conteneur (TZ).',
	'maintenance.*.name': 'Son nom, affiché sur les alertes qu’elle fait taire : Mises à jour, Sauvegarde…',
	'maintenance.*.services':
		'Les tuiles de Services ou les invités Proxmox concernés, par leur nom (la casse, les espaces et les tirets ne comptent pas) ; une alerte de source se reconnaît aussi par le nom de sa source (radarr). Absent : tout.',
	'maintenance.*.from': 'Début d’une plage ponctuelle : 2026-11-30 02:00. Absent avec to : depuis toujours.',
	'maintenance.*.to': 'Fin d’une plage ponctuelle : 2026-11-30 04:00. Absent avec from : sans fin.',
	'maintenance.*.days': 'Les jours d’un créneau qui revient : mon, tue, wed, thu, fri, sat, sun. Absent avec hours : tous les jours.',
	'maintenance.*.hours':
		'Les heures du créneau : 3-5, 23:30-1 (un créneau qui passe minuit compte pour le jour où il commence). Absent avec days : la journée entière.',
	energy:
		'Suivi électrique et coût de la carte Énergie : tarif fixe ou heures creuses, ou entité Home Assistant prioritaire (ex. EDF Tempo / Nordpool).',
	'energy.currency': 'Symbole ou devise affichée (€ par défaut).',
	'energy.pricePerKwh': 'Tarif électrique fixe par kWh (repli si aucune entité HA ni créneau HC n’est actif).',
	'energy.offPeakPrice': 'Tarif par kWh en heures creuses (utilisé pendant energy.offPeakHours).',
	'energy.offPeakHours': 'Plage horaire des heures creuses (ex. 22-6 ou 22:30-6:30).',
	'energy.tariffEntity': 'Identifiant d’une entité Home Assistant donnant le tarif actuel en €/kWh (prioritaire sur pricePerKwh).',
	'energy.includeUps': 'true (défaut) : inclut les onduleurs NUT et apcupsd dans la carte Énergie.',
	'energy.includeHosts': 'true (défaut) : inclut les hôtes Linux Node Exporter exposant RAPL.',
	'energy.includeHomeAssistant': 'true (défaut) : inclut les capteurs de puissance (W / kW) de Home Assistant.',
	'energy.entities': 'Liste optionnelle des entités de puissance HA à compter (filtre au lieu de lire tous les capteurs W de la maison).',
	domains: 'Noms de domaine à surveiller par RDAP (date d’expiration et registrar dans la carte Certificats).',
	'energy.entities.*.entity': 'Identifiant de l’entité capteur de puissance (ex. sensor.baie_power).',
	'energy.entities.*.name': 'Libellé affiché dans la carte Énergie.',
	notify:
		'Liste des destinations de notification (actives même page fermée) : discord, telegram, slack, matrix, apprise, ntfy, gotify, pushover ou webhook. Options communes : name, min (warning ou critical), remind (rappel toutes les N heures, 1–168), quiet (heures calmes, ex. 23-7), assistant: true (chat IA via Telegram ou bot Discord). Stocke les secrets dans .env (${VAR}). Configurable aussi depuis Réglages › API et services.',

	services: 'La carte Services : des sections, chacune avec ses services.',
	'services.*.group': 'Nom de la section.',
	'services.*.items': 'Les services de la section.',
	'services.*.items.*.name': 'Nom affiché, et identité du service pour serviceOrder et les liens de la topologie.',
	'services.*.items.*.mono': 'Initiales de la tuile, 2 à 4 caractères.',
	'services.*.items.*.icon':
		'Son logo, par son nom (sonarr, homeassistant, node-exporter…), quand le nom de la tuile et son adresse ne suffisent pas. service : la puce des services sans logo.',
	'services.*.items.*.href': "Adresse qu'ouvre un clic sur la tuile. Sans ping, c'est elle qui est surveillée.",
	'services.*.items.*.meta': 'Petite ligne de texte sous le nom.',
	'services.*.items.*.frame':
		"false : ce service s'ouvre toujours dans un onglet, s'il refuse d'être intégré à une page. Absent : il suit le réglage général.",
	'services.*.items.*.ping': 'Adresse à surveiller, si elle diffère de href : IP et port, ou nom de conteneur (http://seerr:5055), qui range aussi le service sous Portainer. false : pas de surveillance.',
	'services.*.items.*.metric':
		"Mesure affichée sur la tuile : radarr.wanted, sonarr.series, qbittorrent.torrents, plex.streams… (liste en tête de la section services de l'exemple). Relie aussi la tuile à sa source pour les alertes ; sans elle, le nom suffit.",
	'services.*.items.*.severity': 'Gravité quand le service tombe : critical, warning ou info (critique et alerte restent acceptés).',
	'services.*.items.*.container': 'Conteneur Docker qui fait tourner ce service, quand son nom ne suffit pas à le trouver.',
	'services.*.items.*.guest': 'Invité Proxmox (numéro ou nom) qui fait tourner ce service.',
	serviceOrder:
		"Ordre « custom » de la carte Services, écrit par son crayon. Les services qu'il ne cite pas viennent après.",

	topology: 'Graphe commun aux cartes FLUX et TOPOLOGIE. Absent : il est détecté depuis les sources.',
	'topology.note': 'Note libre, affichée avec la topologie.',
	'topology.unwatched': 'Nœuds qui ne sont plus surveillés : ni anomalie, ni trait rouge.',
	'topology.switchedOff':
		"Éteints exprès : gris au lieu du rouge, sans alerte. Un nœud, `service:Nom` (une tuile), `source:nom`, `host` ou `pve-garage/host` (un hôte Proxmox). Une tuile et une source à la même adresse s'éteignent ensemble ; un hôte emporte les tuiles de sa machine.",
	'topology.nodes': 'Les machines et services du graphe.',
	'topology.nodes.*.id': 'Identifiant du nœud, que visent les liens.',
	'topology.nodes.*.kind': 'Nature du nœud, qui fixe son icône et ses vues.',
	'topology.nodes.*.name': 'Nom affiché.',
	'topology.nodes.*.label': 'Seconde ligne, sous le nom.',
	'topology.nodes.*.status':
		'État du nœud : service:Nom (section services), check:Nom (carte réseau), guest:ID ou container:Nom.',
	'topology.nodes.*.guest':
		"Numéro de l'invité Proxmox que représente ce nœud : état, adresse et charge en viennent. Un invité d'un autre Proxmox que le premier porte le nom de sa source : pve-garage/205.",
	'topology.nodes.*.ip': 'Adresse, pour une machine sans agent invité ou hors de Proxmox.',
	'topology.nodes.*.metric': 'Mesure affichée sur le nœud, ex. docker.<tunnel>.clients.',
	'topology.nodes.*.volume': "Volume Proxmox dont l'occupation s'affiche ; celui d'un autre Proxmox que le premier porte le nom de sa source (pve-garage/nas).",
	'topology.links': 'Les liens entre nœuds.',
	'topology.links.*.from':
		"Départ : id d'un nœud, « host » ou numéro d'un invité ; pour un autre Proxmox, pve-garage/host ou pve-garage/205.",
	'topology.links.*.to':
		"Arrivée : id d'un nœud, « host » ou numéro d'un invité ; pour un autre Proxmox, pve-garage/host ou pve-garage/205.",
	'topology.links.*.kind': 'Nature du lien, qui fixe son trait et ses vues.',
	'topology.links.*.label': 'Texte sur le lien.',
	'topology.links.*.metric':
		'Débit mesuré : caddy.total, caddy.host.<nom>, caddy.target, docker.<conteneur>.down ou .up, qbittorrent.down, plex.lan ou .wan, jellyfin.lan ou .wan, emby.lan ou .wan, silo.lan ou .wan, media.lan ou .wan (tous les lecteurs)… Sans mesure, le trait reste fin.',
	'topology.links.*.views': 'Vues où le lien apparaît. Absent : déduites de kind.',

	devices:
		"Les appareils du réseau local, par adresse MAC entre guillemets : un nom (« 'aa:bb:cc:dd:ee:ff': Télé du salon »), ou un nom et une classe ({ name: Prise du bureau, kind: home }). Classes : phone, computer, server, tv, console, home, network, other. Le nom remplace celui que donne la box ou le routeur, dans la liste des appareils de la carte Box.",

	actions:
		'Ce que le mode admin peut faire depuis la page. Sans la variable PREEMDESK_ACTIONS=1 sur le serveur, rien de tout cela ne marche.',
	'actions.wake':
		'Le réveil d’un appareil éteint (Wake-on-LAN), depuis Réglages › MODE ADMIN ou sa fiche dans la carte Réseau local.',
	'actions.wake.devices':
		'Les appareils à pouvoir réveiller, par adresse MAC entre guillemets ; ceux-là seulement. Se coche dans Réglages › MODE ADMIN. Leur nom vient de devices, sinon de la box ou du routeur. 100 au plus.',
	'actions.wake.address':
		'Où envoyer le paquet : 255.255.255.255 par défaut (le réseau de Preemdesk), l’adresse de diffusion du réseau (192.168.1.255), ou celle d’un relais. Sous Docker, le réseau par défaut ne laisse pas sortir une diffusion : passe par un relais ou par le réseau de l’hôte (voir le guide).',
	'actions.wake.port': 'Le port UDP du paquet, ou celui du relais. Défaut : 9.',

	layouts:
		'Disposition des cartes, modifiable depuis le tableau en mode édition : Preemdesk réécrit alors ce fichier.',
	panels:
		'Écrans dédiés / panels LCD (1280×400 2U, 800×480, 480×480…), ouverts sur /panel/<id> et réglés visuellement dans /panels.',
	'panels.*.id': 'Identifiant du panel dans son adresse /panel/<id> : minuscules, chiffres et tirets.',
	'panels.*.name': 'Nom affiché du panel dans le studio.',
	'panels.*.width': 'Largeur cible de l’écran en pixels (pour la prévisualisation à l’échelle). Défaut : 1280.',
	'panels.*.height': 'Hauteur cible de l’écran en pixels (pour la prévisualisation à l’échelle). Défaut : 400.',
	'panels.*.cols': 'Nombre de colonnes de la grille d’instruments (1 à 8). Défaut : 5.',
	'panels.*.rows': 'Nombre de rangées de la grille d’instruments (1 à 6). Défaut : 1.',
	'panels.*.header': 'true : affiche une micro-en-tête de 32 px (titre, voyant, horloge). Défaut : false.',
	'panels.*.arrows':
		'true (défaut) : affiche les boutons tactiles ‹ et › sur les bords quand le panel a plusieurs pages.',
	'panels.*.rotate':
		'Secondes entre deux pages en rotation automatique. 0 (défaut) : page fixe (changement manuel uniquement).',
	'panels.*.alertFullscreen':
		'true (défaut) : bascule le panel en alerte critique plein écran dès qu’un incident critique survient.',
	'panels.*.shift': 'true (défaut) : léger décalage périodique anti-marquage (OLED / LCD).',
	'panels.*.theme': 'Thème propre à ce panel (jaune, cyan, rose, signature, synthwave, perso). Absent : thème global.',
	'panels.*.gaugeStyle': 'Style des barres du panel : segments (crantées) ou neon (trait lumineux continu). Absent : réglage global.',
	'panels.*.pages': 'Pages du panel (une page fixe, ou plusieurs pages qui tournent / se feuillettent).',
	'panels.*.pages.*.name': 'Nom court de la page.',
	'panels.*.pages.*.tiles': 'Instruments posés sur cette page.',
	'panels.*.pages.*.tiles.*.type': 'Type d’instrument (node, services, switch, router, ups, storage, network, clock…).',
	'panels.*.pages.*.tiles.*.sources': 'Source nommée à lire pour cet instrument (ex. [pve-garage]). Absent : première source.',
	'panels.*.pages.*.tiles.*.label': 'Titre personnalisé sur l’étiquette de la tuile (sans espace autour de //).',
	'panels.*.pages.*.tiles.*.colSpan': 'Largeur de la tuile en colonnes (1 par défaut).',
	'panels.*.pages.*.tiles.*.rowSpan': 'Hauteur de la tuile en rangées (1 par défaut).',
	'panels.*.pages.*.tiles.*.gaugeStyle': 'Style des barres propre à cette tuile : segments ou neon. Absent : hérite du panel.',
	'panels.*.pages.*.tiles.*.cpu': 'Tuile Hyperviseur : vue CPU (bars, ring, beat, scope ou ridges). Défaut : bars.',
	'panels.*.pages.*.tiles.*.ram': 'Tuile Hyperviseur : vue RAM (bars, ring, level ou matrix). Défaut : bars.',
	'panels.*.pages.*.tiles.*.stacked': 'Tuile Hyperviseur : true empile CPU et RAM l’un sous l’autre.',
	'panels.*.pages.*.tiles.*.view': 'Variante visuelle de la tuile : ring (anneau pour ups, storage, network, services) ou compact (switch condensé).',
	'layouts.desktop': 'Le premier desk.',
	'layouts.wide':
		"N'est plus lue : un grand écran prend la disposition la plus proche de sa taille (screens), que le mode édition crée sur cet écran.",
	'layouts.mobile':
		"Sous 1180 px, quand l'écran n'a pas de disposition à sa taille, les cartes s'empilent dans cet ordre : celui des desks qui n'ont pas le leur (`mobile` du desk).",
	'layouts.header':
		"L'en-tête : son bord, et la place de ses blocs, réglée en mode édition en les tirant de gauche à droite. Absente : en haut, chaque bloc rangé de lui-même.",
	'layouts.header.side':
		"Bord de l'écran où se pose l'en-tête : top (en haut) ou bottom (en bas, le bandeau passe alors en haut). Sur la pile d'un écran étroit, il reste en haut. Défaut : top.",
	'layouts.header.logo': "Début du logo et du titre, en part de la largeur de l'en-tête (0 à 1). Absent : à gauche.",
	'layouts.header.desks': "Début de la chaîne des desks, en part de la largeur de l'en-tête (0 à 1). Absent : après le logo.",
	'layouts.header.tools': "Début de la recherche et des réglages, en part de la largeur de l'en-tête (0 à 1). Absent : contre l'horloge.",
	'layouts.header.clock': "Début de l'horloge, en part de la largeur de l'en-tête (0 à 1). Absent : à droite.",
	'layouts.mobile.widgets': "Types de cartes, dans l'ordre de la pile.",
	'layouts.desks': "Les desks après le premier ; on passe de l'un à l'autre en glissant.",
	'layout.id': 'Identifiant du desk : minuscules, chiffres et tirets.',
	'layout.name': 'Nom du desk, dans le sélecteur.',
	'layout.columns':
		"Ancien format en colonnes, encore lu et converti en plateau à l'affichage : largeur de chaque colonne, en rem ou 1fr. Enregistrer depuis le mode édition passe au plateau.",
	'layout.screens':
		"Plateau : la même disposition pour d'autres tailles d'écran. Chaque écran prend la plus proche de la sienne, mise à l'échelle ; le mode édition crée celle de l'écran affiché. 8 au plus.",
	'layout.plateau':
		"La surface de l'écran en cases de 1,5 rem : un écran plus grand en compte plus. Chaque carte y prend x, y, w et h.",
	'layout.plateau.cols': "Largeur du plateau en cases, à l'écran où la disposition a été réglée. Ailleurs, elle s'y adapte à l'échelle.",
	'layout.plateau.rows': "Hauteur du plateau en cases, à l'écran où la disposition a été réglée.",
	'layout.plateau.guides': 'N’est plus lue : les anciennes colonnes repères, remplacées par les règles du mode édition. Retirée au prochain enregistrement.',
	'layout.widgets.*.x': 'Plateau : colonne de la case en haut à gauche de la carte, à partir de 0.',
	'layout.widgets.*.y': 'Plateau : rangée de la case en haut à gauche de la carte, à partir de 0.',
	'layout.widgets.*.w': 'Plateau : largeur de la carte, en cases.',
	'layout.widgets.*.h': 'Plateau : hauteur de la carte, en cases.',
	'layout.widgets.*.locked': 'Plateau : true verrouille la carte en mode édition (cadenas) : elle ne se déplace ni ne se redimensionne, et ses voisines ne la poussent pas. Absent : false.',
	'layout.wide': "N'est plus lue : voir screens.",
	'layout.widgets': 'Les cartes du desk. Un desk en étiquettes (labels) montre celles des autres ; il n’a que celles réglées depuis lui et posées nulle part ailleurs, ou cochées dans ACCUEIL (sans place ni taille).',
	'layout.labels':
		'Vue en étiquettes : regroupe les cartes des autres desks (sondes dans le dock à gauche, vues en onglets, Services et ses cartes d’accueil au centre). Un clic sur une étiquette ouvre sa carte, Échap revient à l’accueil. labels: {} suffit pour l’activer.',
	'layout.labels.group':
		'Les socles du dock, sous ce qui demande l’attention (toujours en tête) : host (défaut ; par machine : celle qui porte la source de chaque carte, avec son genre ; les cartes sans machine sous leur rubrique) ou category (par rubrique de la bibliothèque). triage, l’ancien nom, vaut host. Se règle aussi depuis la vue.',
	'layout.labels.hide':
		'Les sondes qu’on ne veut pas au dock (par leur clé : node@nas, storage…). La roue crantée au bout des onglets les coche ou les décoche. Absent : toutes sont montrées.',
	'layout.labels.tabs':
		'Les onglets affichés après SERVICES dans la scène PULSE, par leur clé (alerts, terminal, flow, topology…). Se choisissent via le bouton + de la barre d’onglets ou dans la roue crantée. Absent : alerts et terminal par défaut.',
	'layout.labels.home':
		'Les cartes compactes affichées dans la colonne d’accueil à droite de Services, par leur clé (notes, links, weather, network, router, speed, ai…). Se choisissent dans la roue crantée. Absent : notes, liens et météo par défaut.',
	'layout.labels.bio':
		'false retire le biomoniteur : une ligne d’état à la place (SYSTÈME : NOMINAL, et ce qui cloche), sans pouls ni chiffres ; une panne y ouvre toujours son tiroir, et le tracé d’alerte de l’en-tête revient (appearance.alertEcg). Se coche dans la roue crantée de la vue. Absent : true.',
	'layout.labels.dock':
		'false retire le dock, la colonne des sondes à gauche : la scène prend toute la largeur. Les alertes restent dans le biomoniteur (ou la ligne d’état), son tiroir d’incident et l’onglet Alertes. Se coche dans la roue crantée de la vue (AFFICHER). Absent : true.',
	'layout.labels.pinned':
		'Les cartes gardées ouvertes au chargement, par leur clé (node, storage@nas). Le ◆ d’une carte ouverte l’ajoute ou la retire.',
	'layout.mobile':
		"L'ordre des cartes de ce desk sur téléphone, de haut en bas : types, ou `type@source` quand le desk en a deux. Écrit par le bouton d'édition du téléphone, ou par le menu des desks (+). Absent : l'ordre commun, `layouts.mobile`. Une carte absente de la liste se range à la fin.",
	'layout.widgets.*.type': 'Type de carte.',
	'layout.widgets.*.col': "Ancien format en colonnes, converti en plateau à l'affichage : colonne de la carte, à partir de 1.",
	'layout.widgets.*.row': "Ancien format en colonnes, converti en plateau à l'affichage : bottom, la carte passe dans la rangée du bas.",
	'layout.widgets.*.span': "Ancien format en colonnes, converti en plateau à l'affichage : largeur en colonnes ; au-delà de 1, la carte passe en bas.",
	'layout.widgets.*.grow': "Ancien format en colonnes, converti en plateau à l'affichage : part de la hauteur libre que prend la carte.",
	'layout.widgets.*.height': "Ancien format en colonnes, converti en plateau à l'affichage : hauteur de la carte, en rangées. Absent : celle de son contenu.",
	'layout.widgets.*.beside': "Ancien format en colonnes, converti en plateau à l'affichage : true, à côté de la carte précédente.",
	'layout.widgets.*.id': 'Identité de la carte, quand le même type revient plusieurs fois.',
	'layout.widgets.*.tabs': "Carte à onglets : les cartes qu'elle contient, dans l'ordre.",
	'layout.widgets.*.refresh':
		'Le rythme de cette carte, en secondes : 2, 3, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800 ou 3600, jamais plus fréquent que la limite de sa source (2 s pour Hyperviseur et Box, 5 s pour Onduleur, Invités, Téléchargements et Lecture, son rythme par défaut pour les autres). Absent : celui de son type, selon appearance.refreshRate. Se règle depuis la roue crantée de la carte.',
	'layout.widgets.*.options': 'Réglages propres au type de carte.',
	'layout.widgets.*.options.title': 'Carte API ou Page : son titre, à la place de API ou PAGE.',
	'layout.widgets.*.options.url':
		"Carte Page : l'adresse de la page qu'elle montre (http ou https), un panneau Grafana (lien « Embed », d-solo), une page de statut. Le service doit accepter d'être intégré (X-Frame-Options, frame-ancestors) ; une page en http ne s'ouvre pas dans Preemdesk en https. OUVRIR ↗ la montre dans un onglet. Se règle depuis la roue crantée de la carte.",
	'layout.widgets.*.options.view':
		'Carte API : numbers (une case par champ, défaut) ou list (une ligne par élément du tableau options.list). Carte Git : auto (défaut : tuiles de 2 à 6 dépôts affichés, tableau à partir de 7, détail pour 1), tiles (tuiles), table (tableau) ou detail (vue détaillée à onglets). Configurable via la roue crantée (VUE).',
	'layout.widgets.*.options.list':
		'Carte API en liste : le chemin du tableau de la réponse (data.items) ; ses champs sont lus dans chaque élément.',
	'layout.widgets.*.options.fields':
		'Carte API : les champs montrés, { path, label, format } ; path : des clés séparées par des points (data.total, items.0.name) ; format : auto, number, bytes, percent, duration (secondes), date, text. 24 au plus. Choisis depuis la roue crantée, CHAMPS.',
	'layout.widgets.*.options.alert':
		"Carte API : la condition qui la met en défaut et lève une alerte, { path, op, value, message } ; path : un champ de la réponse depuis la racine ; op : >, >=, <, <= (nombres), = ou != (texte : ok, true, 3) ; message : le titre de l'alerte (sinon le champ et sa valeur). Gravité : celle de la source. Un champ absent ne déclenche rien. Se règle depuis la roue crantée, CHAMPS › ALERTE.",
	'layout.widgets.*.options.hide':
		'Blocs masqués sur la carte. Hyperviseur : spec, metrics, drives (remplissage de chaque disque entier, Proxmox), foot ; Onduleur : model, battery, readout, trend ; Box : rates, devices, wifi, vpn, services, box ; Météo : details, hours, days ; Débit : test, meta, curves ; Lecture : recent, upcoming ; Téléchargements : active, stalled, done ; Réseau : checks, stats ; Invités : gauges ; Maison : summary, curves ; Stockage : volumes, disks, model, temp, wear ; Switch : meta, poe, inspector, top ; Git : activity, traffic (détail), version, activity, commit, prs (tuiles), banner, version, activity, commit, prs, issues (tableau) ; Compteurs : movies, series, albums, books, photos, files, documents, requests (une case chacun), details (les lignes sous les chiffres). Configurable via la roue crantée (AFFICHER). Les alertes restent toujours visibles.',
	'layout.widgets.*.options.range':
		'Onduleur : durée de la courbe de consommation, en heures : 1, 6, 24, 168 (7 j), 720 (30 j) ou 8760 (1 an). Absent : 1 h. Se choisit depuis la carte (1 H ▾).',
	'layout.widgets.*.sources':
		'Les sources que lit la carte, par leur nom sous providers. Absent : la première de chaque service. Une carte nœud lit un seul hyperviseur ou NAS (Proxmox ou Unraid : sources: [unraid]) ; une carte invités ou stockage réunit ceux qu’elle nomme, deux Proxmox compris (sources: [proxmox, pve-garage]) ; deux cartes du même type peuvent lire deux sources différentes, jamais la même (Hyperviseur, Invités, Stockage, Caméras, Téléchargements, Onduleur ; les cartes agrégeant plusieurs sources ne peuvent apparaître qu’une fois par desk). Hors du mode édition, le nom de la source dans le titre de la carte ouvre la liste des sources possibles (des cases à cocher pour Invités et Stockage) et écrit ce choix ici.',
	'layout.widgets.*.options.file':
		"Notes : le fichier Markdown de la carte, relatif au dossier des notes (Courses.md, Projets/Maison.md). notes.md par défaut.",
	'layout.widgets.*.options.stalledTorrentDays': 'Ancienne place de alerts.stalledTorrentDays, lue quand la section alerts ne le dit pas.',
	'layout.widgets.*.options.diskPercent': 'Ancienne place de alerts.diskPercent, lue quand la section alerts ne le dit pas.',
	'layout.widgets.*.options.diskCriticalPercent': 'Ancienne place de alerts.diskCriticalPercent, lue quand la section alerts ne le dit pas.',
	'layout.widgets.*.options.disks':
		"Hyperviseur : la température des disques quand la source la donne (Unraid). all : une mesure et sa courbe par disque (défaut) ; hottest : seulement le plus chaud.",
	'layout.widgets.*.options.cpu':
		'Hyperviseur : la vue du CPU. ring : anneau (défaut) ; beat : battement de cœur, 40 par minute au repos et en vert, jusqu’à 180, irrégulier et orange, à pleine charge ; scope : oscilloscope ; ridges : lignes de crête (voir appearance.cpuView). Absente : le réglage appearance.cpuView. Se règle depuis la roue crantée de la carte.',
	'layout.widgets.*.options.ram':
		'Hyperviseur : la vue de la RAM. ring : anneau (défaut) ; level : niveau sur la dernière heure, sous le plafond de la machine ; matrix : matrice, par propriétaire. Absente : le réglage appearance.ramView. Se règle depuis la roue crantée de la carte.',
	'layout.widgets.*.options.stacked':
		"Hyperviseur : true, le CPU et la RAM l'un sous l'autre ; false, côte à côte. Absente : le réglage appearance.nodeStacked. Se règle depuis la roue crantée de la carte.",
	'layout.widgets.*.options.metrics':
		"Hyperviseur : les mesures sous le CPU et la RAM. bars : barres ; chart : courbes de la dernière heure. Absente : le réglage appearance.metricStyle. Se règle depuis la roue crantée de la carte.",
	'layout.widgets.*.options.cams':
		'Caméras : noms des caméras Frigate de cette carte. Vide : celles qu’aucune autre carte Caméras du desk ne nomme. Une caméra n’est jamais sur deux cartes du même desk. Se règle depuis la carte (CAMÉRAS ▾).',
	'layout.widgets.*.options.every':
		'Caméras : une image toutes les N secondes (1, 5, 10, 30, 60 ou 300), ou 0 pour le direct, tant que la carte est à l’écran : le vrai flux de la caméra par go2rtc (son sous-flux, `<caméra>_sub`, s’il existe), relayé par Preemdesk, sinon le flux MJPEG de Frigate. Absente : au rythme de la carte (refresh). Se règle depuis le menu de la carte (10 S ▾).',
	'layout.widgets.*.options.history':
		'Alertes : false retire de la carte le résumé de la disponibilité (24 h) et des derniers événements. Absent : il se voit. HISTORIQUE y ouvre le détail.',
	'layout.widgets.*.options.groups':
		'Liens : les groupes de bookmarks que montre cette carte, par leur nom. Absent : tous.',
	'layout.widgets.*.options.entities':
		'Entités Home Assistant affichées dans la carte Maison (40 max. ; absent : résumé seul) : identifiant (sensor.salon_temperature) ou { entity, name, alert }. alert accepte above, below, open (minutes), severity (warning ou critical), ou false pour couper une alerte automatique (fumée, gaz, fuite). Configurable depuis la carte (ENTITÉS ▾).',
	'layout.widgets.*.options.machines':
		'Machines affichées dans la carte Ressources (30 max. ; dans cet ordre) : nom d’une source Proxmox (proxmox), invité (proxmox/101), Unraid ou Node Exporter. Preemdesk enregistre l’historique chaque minute dans history/ quand la source n’en garde pas. Configurable depuis la carte (machine ▾).',
	'layout.widgets.*.options.interfaces':
		'Débit : les interfaces dont la carte montre le trafic (reçu, envoyé, et sa courbe), dans cet ordre. Une interface d’une machine Node Exporter par source:interface (atelier:eno1), la sortie d’un nœud Proxmox ou la ligne d’une Freebox par le nom de leur source. Preemdesk relève leur débit deux fois par minute dans history/. Absent : la latence et le test de débit seuls. 12 au plus. Se choisit depuis la carte (INTERFACES ▾), hors du mode édition.'
});

// Les clés propres à chaque source viennent de sa fiche : `''` décrit la source elle-même.
// Elles sont relues à la demande pour suivre la langue courante (`locale`).
/** @type {Map<string, () => string>} */
const SOURCE_DOCS = new Map();
for (const source of SOURCES) {
	for (const key of Object.keys(source.docs)) {
		SOURCE_DOCS.set(key ? `providers.${source.id}.${key}` : `providers.${source.id}`, () => source.docs[key]);
	}
}

/** @param {string} key */
function lookupDoc(key) {
	const fromSource = SOURCE_DOCS.get(key);
	if (fromSource) return fromSource();
	if (language() === 'en' && key in DOCS_EN) return DOCS_EN[key];
	return DOCS[key];
}

/**
 * Le chemin tel que l'écrit DOCS : chaque disposition de `layouts` devient `layout`.
 * @param {string[]} path
 */
export function canonical(path) {
	const parts = layoutPath(path);
	// Les cartes et le plateau d'un écran se décrivent comme ceux de la disposition.
	return parts[0] === 'layout' && parts[1] === 'screens' && parts[2] === '*' && parts.length > 3
		? ['layout', ...parts.slice(3)]
		: parts;
}

/** @param {string[]} path */
function layoutPath(path) {
	const [root, which, ...rest] = path;
	if (root !== 'layouts') return path;
	if (which === 'desks' && rest[0] === '*') {
		const inner = rest.slice(1);
		return inner[0] === 'wide' && inner.length > 1 ? ['layout', ...inner.slice(1)] : ['layout', ...inner];
	}
	if ((which === 'desktop' || which === 'wide') && rest.length) return ['layout', ...rest];
	return path;
}

/** @param {string[]} path */
function docOf(path) {
	const parts = canonical(path);
	const exact = lookupDoc(parts.join('.'));
	if (exact) return exact;
	// Les valeurs d'une ambiance sont des clés d'apparence.
	if (parts[0] === 'ambiances' && parts[2] === 'values' && parts.length === 4)
		return lookupDoc(`appearance.${parts[3]}`);
	// Les clés communes aux sources : `providers.*.url`.
	if (parts[0] === 'providers' && parts.length === 3) return lookupDoc(`providers.*.${parts[2]}`);
	return undefined;
}

/** Retire les enveloppes `optional` et garde leur valeur par défaut. @param {any} schema */
function unwrap(schema) {
	let current = schema;
	let fallback;
	while (current?.wrapped && /optional|nullable|nullish/.test(current.type)) {
		if (current.default !== undefined && typeof current.default !== 'function') fallback = current.default;
		current = current.wrapped;
	}
	return { schema: current, fallback };
}

/**
 * Les formes d'un schéma : les siennes s'il est au choix (`union`), sinon lui seul.
 * @param {any} schema
 * @returns {any[]}
 */
const shapesOf = (schema) =>
	schema?.type === 'union' ? schema.options.map((/** @type {any} */ option) => unwrap(option).schema) : [schema];

/**
 * Le schéma d'un chemin, `*` passant dans les listes.
 * @param {string[]} path
 */
function schemaOf(path) {
	let { schema, fallback } = unwrap(ConfigSchema);
	for (const key of path) {
		if (!schema) return { schema: undefined, fallback: undefined };
		/** @type {any} */
		let next;
		if (schema.entries) next = schema.entries[key] ?? schema.rest;
		// Une forme au choix (un flux web ou un fichier) : la clé est celle de la forme qui la connaît.
		else if (schema.type === 'union')
			next = shapesOf(schema).find((shape) => shape?.entries?.[key])?.entries[key];
		else if (schema.type === 'array') next = schema.item;
		else if (schema.type === 'record') next = schema.value;
		({ schema, fallback } = unwrap(next));
	}
	return { schema, fallback };
}

/** @param {any} schema */
function choicesOf(schema) {
	if (!schema) return [];
	if (schema.type === 'picklist') return schema.options.map(String);
	if (schema.type === 'boolean') return ['true', 'false'];
	if (schema.type === 'literal') return [String(schema.literal)];
	if (schema.type === 'union') return schema.options.flatMap(choicesOf);
	return [];
}

/** @type {Record<string, () => string>} */
const KINDS = {
	string: () => t('texte'),
	number: () => t('nombre'),
	boolean: () => t('true ou false'),
	array: () => t('liste'),
	object: () => t('bloc'),
	strict_object: () => t('bloc'),
	loose_object: () => t('bloc'),
	record: () => t('bloc'),
	object_with_rest: () => t('bloc'),
	variant: () => t('bloc'),
	picklist: () => t('choix'),
	union: () => t('au choix'),
	literal: () => t('valeur fixe')
};

/**
 * Tout ce que l'éditeur peut dire d'une clé.
 * @param {string[]} path
 * @returns {{ path: string, text: string | undefined, kind: string | undefined, choices: string[], range: [number, number] | null, fallback: string | null } | null}
 */
export function describeKey(path) {
	const { schema, fallback } = schemaOf(path);
	const text = docOf(path);
	if (!schema && !text) return null;
	const steps = /** @type {any[]} */ (schema?.pipe ?? []);
	const low = steps.find((step) => step.type === 'min_value')?.requirement;
	const high = steps.find((step) => step.type === 'max_value')?.requirement;
	const appearance =
		path[0] === 'appearance' && path.length === 2
			? DEFAULTS[/** @type {keyof typeof DEFAULTS} */ (path[1])]
			: undefined;
	const byDefault = appearance ?? fallback;
	return {
		path: path.join('.'),
		text,
		kind: schema ? KINDS[schema.type]?.() : undefined,
		choices: choicesOf(schema),
		range: low !== undefined && high !== undefined ? [low, high] : null,
		fallback:
			byDefault === undefined || (typeof byDefault === 'object' && byDefault !== null)
				? null
				: byDefault === ''
					? t('(vide)')
					: String(byDefault)
	};
}

/**
 * Les clés possibles dans un bloc, pour la complétion.
 * @param {string[]} path
 * @returns {{ key: string, text: string | undefined }[]}
 */
export function keysAt(path) {
	const { schema } = schemaOf(path);
	const fromSchema = shapesOf(schema).flatMap((shape) => (shape?.entries ? Object.keys(shape.entries) : []));
	// Les options de carte ne sont pas dans le schéma : elles viennent de DOCS.
	const prefix = `${canonical(path).join('.')}.`;
	const allKeys = [...Object.keys(DOCS), ...SOURCE_DOCS.keys()];
	const fromDocs = allKeys
		.filter((name) => name.startsWith(prefix) && !name.slice(prefix.length).includes('.'))
		.map((name) => name.slice(prefix.length));
	return [...new Set([...fromSchema, ...fromDocs])]
		.filter((key) => key !== 'logoStyle')
		.map((key) => ({ key, text: docOf([...path, key]) }));
}

/** Toutes les clés documentées, pour vérifier qu'aucune ne manque. */
export const documentedKeys = () => [...Object.keys(DOCS), ...SOURCE_DOCS.keys()];

/** Les clés propres à `key-docs.js` (hors sources), pour vérifier leur traduction anglaise. */
export const ownDocKeys = () => Object.keys(DOCS);
