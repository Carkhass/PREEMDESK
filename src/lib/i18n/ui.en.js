/**
 * L'interface en anglais : la clé est le texte français tel que le composant l'écrit (`t('Gérer les desks')`),
 * ses `{valeurs}` comprises ; un pluriel est rangé sous sa forme `other`. Un test vérifie que chaque `t('…')` de
 * `src/` a sa traduction ici ou dans le catalogue des clés nommées (`messages.js`).
 * @type {Record<string, import('./t.js').Message>}
 */
export const UI_EN = {
	// Page
	'DONNÉES FACTICES': 'MOCK DATA',
	'EN PARTIE FACTICE': 'PARTLY MOCK',

	// En-tête
	'le logo': 'the logo',
	'les desks': 'the desks',
	'la recherche et les réglages': 'search and settings',
	'l’horloge': 'the clock',
	'{block} : glisse horizontalement, ou utilise les flèches gauche/droite pour passer d’un repère à l’autre ; Suppr pour réinitialiser la position.':
		'{block}: drag horizontally, or use left/right arrow keys to snap between guides; Delete to reset position.',
	'NUIT BLANCHE, {name} ?': 'ALL-NIGHTER, {name}?',
	'BONJOUR, {name}': 'GOOD MORNING, {name}',
	'BON APRÈM, {name}': 'GOOD AFTERNOON, {name}',
	'BONSOIR, {name}': 'GOOD EVENING, {name}',
	'> connexion établie': '> connection established',
	'Accès extérieur : lecture seule (sans terminal, réglages ni modification). Pourquoi ?':
		'External access: read-only (no terminal, settings, or editing). Why?',
	extérieur: 'outside',
	'Rechercher ( / )': 'Search ( / )',
	'Rechercher dans le tableau de bord': 'Search the dashboard',
	'jack in // recherche…': 'jack in // search…',
	'{n} résultats': { one: '{n} result', other: '{n} results' },
	'aucun résultat': 'no results',
	'Modifier la disposition': 'Edit layout',
	'La disposition d’une vue en étiquettes n’est pas modifiable : elle rassemble les cartes des autres desks.':
		'A label view layout cannot be edited: it gathers cards from the other desks.',
	'Assistant IA': 'AI assistant',
	'Réglages d’apparence': 'Appearance settings',

	// Desks
	'Gérer les desks': 'Manage desks',
	'Renommer, réordonner, supprimer, ajouter': 'Rename, reorder, delete, add',
	'Ajouter un desk': 'Add a desk',
	FERMER: 'CLOSE',
	'Nom du desk {n}': 'Desk {n} name',
	'Ordre des cartes de {name} sur téléphone': 'Phone card order for {name}',
	'Ordre des cartes sur téléphone': 'Phone card order',
	'épinglé en tête': 'pinned first',
	'Monter {name}': 'Move {name} up',
	'Descendre {name}': 'Move {name} down',
	'Confirmer la suppression de {name}': 'Confirm deleting {name}',
	'Supprimer {name}': 'Delete {name}',
	'OUI ?': 'YES?',
	'principal, fixe': 'primary, fixed',
	'+ NOUVEAU DESK': '+ NEW DESK',
	'Ses cartes seront aussi supprimées. Clique sur OUI ? pour confirmer.':
		'Its cards will also be deleted. Click YES? to confirm.',
	'Enregistré immédiatement dans le YAML. Un nouveau desk s’ouvre en mode édition.':
		'Saved immediately to the YAML. A new desk opens in edit mode.',

	// Panneau des réglages
	RÉGLAGES: 'SETTINGS',
	'API et services': 'APIs and services',
	'ET SERVICES': 'AND SERVICES',
	'Sujets des réglages': 'Settings topics',
	'RÉGLAGES FINS': 'FINE TUNING',
	'Imposé par le mode léger.': 'Forced by light mode.',
	'{n} %': '{n}%',
	aucune: 'none',
	aucun: 'none',
	AMBIANCE: 'MOOD',
	PERSONNALISÉ: 'CUSTOM',
	'Choisir un préréglage réinitialise le mouvement et les effets, sans toucher aux couleurs, au fond ni aux cartes.':
		'Choosing a preset resets motion and effects without changing your colours, background, or cards.',
	'GARDER DANS': 'SAVE TO',
	'REMPLACER {name}': 'REPLACE {name}',
	'PERSO {n}': 'CUSTOM {n}',
	CALME: 'CALM',
	'Sans glitch ni décodage, halo doux et logo animé uniquement en cas d’incident.':
		'No glitches or decoding, soft glow, and logo animated only during incidents.',
	'Les réglages d’origine de Preemdesk.': 'Default Preemdesk settings.',
	KIOSQUE: 'KIOSK',
	'Pensé pour un écran mural : aucun effet brusque, pas de salutation, bandeau lent.':
		'Designed for a wall display: no jarring effects, no greeting, slow ticker.',
	'Ambiance personnalisée, enregistrée depuis ce panneau.':
		'Custom preset saved from this panel.',
	Couleurs: 'Colours',
	'thème et couleurs perso': 'theme and custom colours',
	Thème: 'Theme',
	'Cinq thèmes inclus, ou « perso » pour choisir tes deux couleurs.':
		'Five built-in themes, or “custom” to pick your own two colours.',
	jaune: 'yellow',
	rose: 'pink',
	perso: 'custom',
	principale: 'main',
	secondaire: 'second',
	'secondaire : auto': 'second: auto',
	'Couleur principale': 'Main colour',
	'Couleur secondaire': 'Second colour',
	'Couleur trop sombre : textes et étiquettes seraient difficiles à lire sur les cartes. Choisis une teinte plus claire.':
		'Colour too dark: text and labels would be hard to read on the cards. Pick a lighter shade.',
	Fond: 'Background',
	'derrière les cartes': 'behind the cards',
	'Noir (OLED), écran CRT, néon, horizon rétro ou image personnalisée.':
		'Black (OLED), CRT screen, neon, retro horizon, or custom image.',
	néon: 'neon',
	rétro: 'retro',
	Image: 'Image',
	Scanlines: 'Scanlines',
	"Les lignes d'un vieil écran, par-dessus toute la page.":
		'The lines of an old screen, over the whole page.',
	Cartes: 'Cards',
	'leur allure': 'their look',
	Matière: 'Material',
	'Holo : un reflet en biais. Verre : le fond flouté derrière la carte.':
		'Holo: a slanted sheen. Glass: the background blurred behind the card.',
	verre: 'glass',
	Opacité: 'Opacity',
	'Sous 85 %, la lisibilité baisse sur le fond rétro.':
		'Below 85%, readability drops on the retro background.',
	'Couleur du liseré': 'Edge colour',
	'Le trait fin autour de chaque carte.': 'The thin line around each card.',
	gris: 'grey',
	'Épaisseur du liseré': 'Edge width',
	Jauges: 'Gauges',
	'Des barres en crans, ou un trait lumineux continu.':
		'Notched bars, or a continuous glowing line.',
	crantées: 'notched',
	'Logos des services': 'Service logos',
	'Affiche le logo de chaque service devant son nom (aux couleurs du thème), et au survol dans Topologie.':
		'Shows each service’s logo before its name (in theme colours), and on hover in Topology.',
	'Contenu défilant': 'Scrollable content',
	'Autorise à réduire une carte sous la taille de son contenu (avec barre de défilement).':
		'Allows shrinking a card smaller than its content (adds a scrollbar).',
	'Mouvement et effets': 'Motion and effects',
	'ce qui bouge et brille': 'what moves and glows',
	Animations: 'Animations',
	'Active les animations de l’interface. Le réglage système « Réduire les animations » reste prioritaire.':
		'Enables UI animations. The system “Reduce motion” setting takes priority.',
	Glitchs: 'Glitches',
	'Les sursauts du logo et des titres.': 'Glitch effects on the logo and titles.',
	Halo: 'Glow',
	'La lueur autour des chiffres et des traits.': 'Glow around numbers and borders.',
	'Intensité du halo': 'Glow intensity',
	Comètes: 'Comets',
	'Trait lumineux qui parcourt les courbes de la carte Ressources (« aucune » pour désactiver).':
		'Glowing streak travelling along the Resources card curves (“none” to disable).',
	lentes: 'slow',
	normales: 'normal',
	rapides: 'fast',
	'logo et décodage du titre': 'logo and title decoding',
	'Logo animé': 'Animated logo',
	'En continu, ou uniquement lorsqu’un incident est en cours.':
		'Continuously, or only while an incident is active.',
	toujours: 'always',
	'sur incident': 'on incident',
	'Éclats du logo': 'Logo shards',
	'Les fragments colorés qui jaillissent autour du logo.':
		'Coloured fragments bursting around the logo.',
	'Glitch du logo': 'Logo glitch',
	'Les rafales qui déchirent le logo en rouge et cyan.':
		'Glitch bursts splitting the logo into red and cyan.',
	'Décodage du titre': 'Title decoding',
	'Affiche ton titre lettre par lettre au chargement.':
		'Reveals your title letter by letter on load.',
	'd’un coup': 'instant',
	'En-tête et bandeau': 'Header and ticker',
	'le haut et le bas de l’écran': 'top and bottom of the screen',
	"Taille de l'interface": 'Interface size',
	'Grossit ou rétrécit tout : textes, cartes, plateau.':
		'Enlarges or shrinks everything: text, cards, board.',
	"Météo sous l'horloge": 'Weather under the clock',
	'Icône et température à côté de la date. Il faut une source météo.':
		'Icon and temperature next to the date. Needs a weather source.',
	Salutation: 'Greeting',
	'« Bonsoir, choom » à la place du titre, quelques secondes au chargement.':
		'“Good evening, choom” in place of the title, for a few seconds on load.',
	'Bandeau NET//FEED': 'NET//FEED ticker',
	"Une info à la fois en bas de l'écran : tes flux RSS, sinon l'état du homelab.":
		'One item at a time at the bottom of the screen: your RSS feeds, otherwise the homelab’s state.',
	'Rythme du bandeau': 'Ticker pace',
	'Le temps que chaque info reste affichée.': 'How long each item stays on screen.',
	lent: 'slow',
	rapide: 'fast',
	'alternance titre / logo': 'title / logo alternation',
	'Durée du titre': 'Title duration',
	'Durée d’affichage de ton titre avant de basculer sur le logo PREEMDESK.':
		'How long your title stays visible before switching to the PREEMDESK logo.',
	'Durée du logo': 'Logo duration',
	'Durée d’affichage du logo (« aucune » pour garder ton titre en permanence).':
		'How long the logo stays visible (“none” to keep your title permanently).',
	Navigation: 'Navigation',
	'ouvrir et chercher': 'open and search',
	'Recherche web': 'Web search',
	'Appuyer sur Entrée dans la recherche lance une recherche web si aucun service ne correspond. Préfixe par « ? » pour chercher directement.':
		'Pressing Enter in search runs a web search when no service matches. Prefix with “?” to search directly.',
	'Services dans la page': 'Services in page',
	"Un service s'ouvre dans une fenêtre sous l'en-tête. Ctrl+clic : un onglet.":
		'Opens services in an overlay below the header. Ctrl+click opens a new tab.',
	Performances: 'Performance',
	'pour une petite machine': 'for low-power devices',
	'Mode léger': 'Light mode',
	'Désactive les animations, effets et fonds animés ; les données restent à jour.':
		'Disables animations, effects, and animated backgrounds; live data stays active.',
	Rafraîchissement: 'Refresh rate',
	"Pour les cartes qui n'ont pas leur propre rythme. Éco : 3 fois moins souvent.":
		'Default for cards without a custom interval. Eco: 3× less often.',
	éco: 'eco',
	'Rythme à côté des titres': 'Show refresh rate',
	'Affiche « ↻ 5 s » en permanence à côté du titre, au lieu du survol uniquement.':
		'Always shows “↻ 5 s” next to card titles instead of on hover only.',
	'Images des caméras': 'Camera feeds',
	'Si désactivé, la carte Caméras n’affiche aucun flux ni aperçu.':
		'When disabled, the Cameras card displays no feeds or snapshots.',
	Alertes: 'Alerts',
	'effets critiques, bilans, diagnostic IA': 'critical effects, reports, AI diagnosis',
	'Tracé ECG': 'ECG trace',
	"Un électrocardiogramme passe sous l'en-tête.": 'Displays an ECG trace below the header.',
	'Bords rouges': 'Red edges',
	"Les bords de l'écran rougissent.": 'Tints the screen edges red.',
	Gyrophare: 'Beacon',
	'Des faisceaux tournent sur la page.': 'Sweeping beacon beams across the screen.',
	Intrusion: 'Breach',
	'Affiche un effet d’intrusion (viseur, balayage et fragments de texte).':
		'Displays a breach overlay (reticle, scan sweep, and text shards).',
	'Rythme lent': 'Slow pace',
	'Divise par deux la vitesse des effets d’alerte.': 'Halves the speed of all alert effects.',
	Son: 'Sound',
	"Un bip à l'arrivée de l'alerte (après un premier clic dans la page).":
		'Plays a beep when an alert triggers (requires a prior click on the page).',
	Essayer: 'Test alert',
	'Déclenche un incident fictif avec les effets actifs ; clique sur VU pour l’arrêter.':
		'Triggers a mock incident with active effects; click SEEN to dismiss it.',
	TESTER: 'TEST',
	Bilans: 'Reports',
	'Envoyés à 9 h vers tes destinations de notification (le lundi pour la semaine, le 1er du mois pour les autres) et consultables dans HISTORIQUE › BILANS. Tout décocher désactive l’envoi.':
		'Sent at 9 am to your notification targets (Monday for weekly, 1st of the month for others) and readable in HISTORY › REPORTS. Uncheck all to disable.',
	SEMAINE: 'WEEK',
	MOIS: 'MONTH',
	TRIMESTRE: 'QUARTER',
	SEMESTRE: 'HALF-YEAR',
	ANNÉE: 'YEAR',
	'Diagnostic IA': 'AI diagnosis',
	'Si une panne critique dure plus de 10 min, l’assistant l’analyse automatiquement (1 fois par panne, max. 3/jour). Le diagnostic est enregistré dans la BOÎTE NOIRE et envoyé en notification.':
		'Automatically analyses critical outages lasting over 10 min (once per outage, max 3/day). Saved in BLACK BOX and sent to notifications.',
	AUTOMATIQUE: 'AUTOMATIC',
	Langue: 'Language',
	'interface, alertes, dates': 'interface, alerts, dates',
	'S’applique à l’interface, aux alertes, au journal, aux notifications ainsi qu’au format des dates et des nombres.':
		'Applies to the interface, alerts, logs, notifications, and date/number formatting.',
	'connecté : {user}': 'signed in: {user}',
	'connecté par mot de passe': 'signed in with password',
	'SE DÉCONNECTER': 'SIGN OUT',
	'{n} réglages non enregistrés : clique sur ENREGISTRER pour les conserver.': {
		one: '{n} unsaved setting: click SAVE to keep it.',
		other: '{n} unsaved settings: click SAVE to keep them.'
	},
	'Tout est enregistré dans le YAML.': 'Everything is saved in the YAML.',
	'Aperçu temporaire : ces choix sont conservés dans l’URL de la page uniquement.':
		'Temporary preview: these choices are stored in the page URL only.',
	ANNULER: 'CANCEL',
	'ÉCRITURE…': 'WRITING…',
	'ENREGISTRER {n}': 'SAVE {n}',
	ENREGISTRÉ: 'SAVED',

	// Images de fond
	métal: 'metal',
	vague: 'wave',
	'ville floue': 'blurred city',
	mégapole: 'megacity',
	'Liste des fonds indisponible.': 'Background list unavailable.',
	'Serveur injoignable : rien n’a été écrit.': 'Server unreachable: nothing was written.',
	'fichier trop volumineux pour le serveur (lance-le avec BODY_SIZE_LIMIT=17M).':
		'file too large for the server (start it with BODY_SIZE_LIMIT=17M).',
	'Refusé ({status}).': 'Refused ({status}).',
	'{file} : {mb} Mo maximum.': '{file}: {mb} MB max.',
	'Image « {name} » ajoutée : enregistre pour l’appliquer comme fond.':
		'Image “{name}” added: save to apply it as background.',
	'{name} retirée.': '{name} removed.',
	'Lecture des fonds…': 'Reading backgrounds…',
	'ENVOI…': 'UPLOADING…',
	AJOUTER: 'ADD',
	'livré avec Preemdesk': 'built into Preemdesk',
	'CONFIRMER LE RETRAIT': 'CONFIRM REMOVAL',
	RETIRER: 'REMOVE',
	'Choisis une image.': 'Pick an image.',
	'JPEG, PNG ou WebP fixe, {mb} Mo et {px} px au plus.':
		'JPEG, PNG or still WebP, {mb} MB and {px} px at most.',

	// Mode édition
	CARTES: 'CARDS',
	GRAVITÉ: 'SEVERITY',
	critique: 'critical',
	avertissement: 'warning',
	info: 'info',
	HAUT: 'TOP',
	BAS: 'BOTTOM',
	'En-tête en haut': 'Header at top',
	'En-tête en bas': 'Header at bottom',
	'Mode édition': 'Edit mode',
	'MODE ÉDITION': 'EDIT MODE',
	'Disposition de cet écran': 'Layout for this screen',
	'Position de l’en-tête': 'Header position',
	'EN-TÊTE': 'HEADER',
	BIBLIOTHÈQUE: 'LIBRARY',
	ENREGISTRER: 'SAVE',
	'Le premier desk reste fixe en tête. Rien n’est enregistré avant de cliquer sur ENREGISTRER.':
		'The primary desk stays pinned first. Nothing is saved until you click SAVE.',
	'+ AJOUTER UN DESK': '+ ADD A DESK',
	Bibliothèque: 'Library',
	Rubriques: 'Sections',
	'Chercher une carte…': 'Search for a card…',
	'Chercher une carte': 'Search for a card',
	'présente sur : {desks}': 'placed on: {desks}',
	'Ajouter {name}': 'Add {name}',
	'Aucune carte pour « {query} ».': 'No card matching “{query}”.',
	'Toutes les cartes sont déjà sur le tableau de bord.': 'All cards are already on the dashboard.',
	'Critique ouvre le bandeau d’alerte, Avertissement s’affiche dans la carte Alertes, Info s’inscrit dans le journal.':
		'Critical opens the alert banner, Warning shows in the Alerts card, Info is logged only.',

	// Ordre mobile
	'Ordre mobile de {name}': 'Mobile order for {name}',
	'Ordre des cartes sur mobile, de haut en bas. La disposition sur ordinateur n’est pas modifiée.':
		'Card order on mobile, from top to bottom. Your desktop layout is not changed.',
	'Réinitialiser l’ordre de ce desk pour reprendre l’ordre commun.':
		'Reset this desk’s order to use the shared default order.',
	'ORDRE COMMUN': 'DEFAULT ORDER',

	// Détection de la topologie
	'Impossible de lancer la détection : aucune modification effectuée.':
		'Could not run detection: nothing was changed.',
	'{n} éléments ajoutés au YAML.': {
		one: '{n} item added to the YAML.',
		other: '{n} items added to the YAML.'
	},
	'Détection de la topologie': 'Topology detection',
	TOPOLOGIE: 'TOPOLOGY',
	'Lit tes sources configurées (Proxmox, Cloudflare, Caddy, AdGuard, Portainer, Frigate) et propose ce qui manque dans le YAML. Les liens que ces sources ne connaissent pas restent à déclarer.':
		'Reads your configured sources (Proxmox, Cloudflare, Caddy, AdGuard, Portainer, Frigate) and suggests what is missing from the YAML. Links unknown to these sources must still be declared manually.',
	'DÉTECTION…': 'DETECTING…',
	'DÉTECTER LA TOPOLOGIE': 'DETECT TOPOLOGY',
	'Aucun nouvel élément détecté : le YAML contient déjà tout ce que tes sources exposent.':
		'No new items found: the YAML already includes everything exposed by your sources.',
	NŒUDS: 'NODES',
	LIENS: 'LINKS',
	'AJOUTER {n} ÉLÉMENTS AU YAML': {
		one: 'ADD {n} ITEM TO YAML',
		other: 'ADD {n} ITEMS TO YAML'
	},

	// Fenêtre de service intégrée & Kiosque
	'Service {name}': '{name} service',
	Adresse: 'Address',
	Actualiser: 'Refresh',
	'Ouvrir dans un nouvel onglet (utile si le service refuse l’affichage intégré).':
		'Open in a new tab (useful if the service refuses embedded viewing).',
	OUVRIR: 'OPEN',
	CONNEXION: 'CONNECTING',
	'Interface de {name}': '{name} interface',
	'Écran en veille : touche pour le rallumer': 'Screen asleep: tap to wake',

	// Assistant IA
	FAITS: 'FACTS',
	JOURNAUX: 'LOGS',
	TOUT: 'ALL',
	'Assistant injoignable.': 'Assistant unreachable.',
	'Session expirée : reconnecte-toi dans les réglages.':
		'Session expired: sign in again in settings.',
	'Pas de réponse du serveur.': 'No response from server.',
	'Chat de l’assistant': 'Assistant chat',
	'L’assistant nécessite le mot de passe admin :': 'The assistant requires the admin password:',
	'connecte-toi dans les réglages': 'sign in via settings',
	'niveau {level} · {used} / {budget} jetons aujourd’hui':
		'level {level} · {used} / {budget} tokens today',
	'Journal vide. Chaque conversation y enregistre un résumé (constat et piste proposée) qui me sert de mémoire pour la suivante.':
		'Log is empty. Each conversation saves a short summary (finding and suggested lead) used as memory for the next one.',
	'Panne revenue le {date}': 'Outage recurred on {date}',
	'Panne résolue le {date}, non réapparue': 'Outage resolved on {date}, has not recurred',
	'Panne toujours en cours': 'Outage still ongoing',
	'Effacer : {item}': 'Delete: {item}',
	EFFACER: 'DELETE',
	'Je consulte l’état du homelab, les services, les conteneurs et la boîte noire, en lecture seule. Les commandes que je propose se lancent manuellement dans le shell ; vérifie bien celles en rouge avant de les exécuter.':
		'I inspect your homelab status, services, containers, and black box in read-only mode. Suggested commands must be run manually in the shell; review red commands carefully before running them.',
	'L’assistant analyse les données…': 'Assistant is analysing data…',
	'Ta question': 'Your question',
	'Pourquoi Sonarr est tombé cette nuit ?': 'Why did Sonarr go down last night?',
	ENVOYER: 'SEND',
	'TOUT EFFACER': 'CLEAR ALL',
	CONFIRMER: 'CONFIRM',
	NOUVELLE: 'NEW',
	JOURNAL: 'LOG',

	// Connexion
	'Connexion impossible.': 'Could not sign in.',
	Accès: 'Access',
	ACCÈS: 'ACCESS',
	'Mot de passe': 'Password',
	ENTRER: 'ENTER',
	'L’accès à ce tableau de bord passe par ton proxy d’authentification. Utilise l’adresse protégée par celui-ci.':
		'Access to this dashboard is handled by your authentication proxy. Use the URL it protects.',

	// Page Réglages (API, Services, YAML, Admin)
	'requête passée par Cloudflare (externe)': 'request routed through Cloudflare (external)',
	'adresse illisible (externe)': 'unreadable address (external)',
	'reçue via un proxy déclaré sans en-tête X-Forwarded-For (externe)':
		'received from a trusted proxy without X-Forwarded-For (external)',
	'dans zones.lan': 'in zones.lan',
	'hors de zones.lan': 'outside zones.lan',
	'Essai impossible.': 'Could not run test.',
	'Les deux mots de passe ne correspondent pas.': 'Passwords do not match.',
	'Création impossible.': 'Could not create password.',
	'Les deux nouveaux mots de passe ne correspondent pas.': 'New passwords do not match.',
	'Mot de passe modifié. Les autres sessions ont été fermées et le terminal verrouillé.':
		'Password updated. Other sessions have been signed out and the terminal locked.',
	'Changement impossible.': 'Could not change password.',
	'FAITS : l’état, les mesures et les captures de la boîte noire sans leurs journaux.':
		'FACTS: status, metrics, and black box captures without logs.',
	'JOURNAUX : les journaux des conteneurs en plus, masqués.':
		'LOGS: includes redacted container logs.',
	'TOUT : les vrais noms du réseau, pour un modèle qui tourne chez toi.':
		'ALL: real network names, for a self-hosted model.',
	'Impossible pour l’instant.': 'Unavailable right now.',
	'Jeton créé : copie-le maintenant, il ne sera plus affiché. L’ancien jeton est révoqué.':
		'Token created: copy it now, it will not be shown again. The previous token has been revoked.',
	'Jeton créé : copie-le maintenant, il ne sera plus affiché.':
		'Token created: copy it now, it will not be shown again.',
	'Jeton révoqué : le serveur MCP est désactivé.': 'Token revoked: MCP server is disabled.',
	'API ET SERVICES': 'APIS AND SERVICES',
	'TABLEAU DE BORD': 'DASHBOARD',
	'HORS DU RÉSEAU LOCAL': 'OUTSIDE LOCAL NETWORK',
	'C’est un aperçu :': 'This is a preview:',
	'revient à la zone détectée.': 'returns to the detected zone.',
	'Si cette adresse est l’un de tes appareils (Tailscale, VPN, second réseau), ajoute sa plage à':
		'If this address belongs to one of your devices (Tailscale, VPN, another subnet), add its range to',
	'dans le YAML, puis recharge la page :': 'in the YAML, then reload the page:',
	'LECTURE SEULE': 'READ-ONLY',
	'La modification de la configuration est désactivée :': 'Configuration editing is disabled:',
	'est actif, ou aucun fichier de configuration n’existe.':
		'is enabled, or no configuration file exists.',
	'PREMIER LANCEMENT': 'FIRST RUN',
	'Code du journal': 'Log code',
	'Mot de passe admin (8 caractères au moins)': 'Admin password (at least 8 characters)',
	'Confirmer le mot de passe': 'Confirm password',
	CRÉER: 'CREATE',
	'Alternative : définir la variable d’environnement':
		'Alternative: set the environment variable',
	'sur le conteneur (elle reste prioritaire).': 'on the container (it always takes priority).',
	Rubrique: 'Section',
	'MOT DE PASSE ADMIN': 'ADMIN PASSWORD',
	'Il est défini par la variable d’environnement': 'It is set by the environment variable',
	'modifie cette variable puis redéploie le conteneur.':
		'update this variable and redeploy the container.',
	'Mot de passe actuel': 'Current password',
	'Nouveau mot de passe (8 caractères au moins)': 'New password (at least 8 characters)',
	'Confirmer le nouveau mot de passe': 'Confirm new password',
	CHANGER: 'CHANGE',
	'Le niveau se règle dans le YAML': 'Level is configured in the YAML',
	'L’adresse et l’en-tête à donner à ton agent :': 'URL and header to give your agent:',
	'Commande prête à l’emploi pour Claude Code ou Gemini CLI':
		'Ready-to-run command for Claude Code or Gemini CLI',
	'Un jeton est actif.': 'A token is active.',
	'Aucun jeton actif : le serveur MCP est désactivé.': 'No active token: MCP server is disabled.',
	REMPLACER: 'REPLACE',
	'CRÉER UN JETON': 'CREATE TOKEN',
	'+ AJOUTER UNE API': '+ ADD AN API',
	'NOUVELLE API': 'NEW API',
	configurée: 'configured',
	'Aucune API connectée pour l’instant.': 'No API connected yet.',
	'alertes critiques': 'critical alerts',
	'toutes les alertes': 'all alerts',
	'ENVOYER UN ESSAI': 'SEND TEST',
	'Modifier {name}': 'Edit {name}',
	MODIFIER: 'EDIT',
	'+ AJOUTER UNE DESTINATION': '+ ADD A DESTINATION',
	'Les services de la carte Services. Chacun est surveillé à son adresse, sauf indication contraire.':
		'Services shown in the Services card. Each one is monitored at its URL unless configured otherwise.',
	'+ AJOUTER UN SERVICE': '+ ADD A SERVICE',
	'IMPORTER DEPUIS HOMEPAGE': 'IMPORT FROM HOMEPAGE',
	'IMPORT HOMEPAGE': 'HOMEPAGE IMPORT',
	'NOUVEAU SERVICE': 'NEW SERVICE',
	'Aucun service pour l’instant.': 'No services yet.',
	'Ta visite :': 'Your visit:',
	'adresse inconnue': 'unknown address',
	', transmise par le proxy': ', forwarded by proxy',
	'aperçu ?zone=outside': 'preview ?zone=outside',
	'zone {zone}': '{zone} zone',
	locale: 'local',
	extérieure: 'external',

	// Formulaires Réglages (sources, services, notifications, import, YAML, sauvegardes)
	'À corriger avant de continuer.': 'Fix the highlighted fields before continuing.',
	'Refusé.': 'Refused.',
	'Essai en cours…': 'Testing…',
	'Connecté.': 'Connected.',
	'Échec.': 'Failed.',
	'minuscules, chiffres et tirets': 'lowercase letters, digits, and hyphens',
	'ce nom est déjà pris': 'this name is already taken',
	'à renseigner': 'required',
	'API enregistrée, mais pas sa tuile : {reason}.':
		'API saved, but its tile could not be added: {reason}.',
	refusée: 'refused',
	Service: 'Service',
	'Chercher un service…': 'Search for a service…',
	ajouté: 'added',
	'Aucun service à ce nom. Pour une API JSON quelconque, choisis « API ».':
		'No matching service. For any custom JSON API, choose “API”.',
	Modèle: 'Template',
	'aucun : API JSON personnalisée': 'none: custom JSON API',
	'Adresse : celle du service, suivie de {path}.': 'URL: the service address followed by {path}.',
	'Valeur de l’en-tête : {key}.': 'Header value: {key}.',
	'La carte API prend ses champs dans sa roue crantée, CHAMPS › MODÈLE.':
		'Configure the API card fields from its gear menu, FIELDS › TEMPLATE.',
	'Nom de la source': 'Source name',
	'{name} est déjà connecté : donne un autre nom à cette instance pour ses cartes.':
		'{name} is already connected: give this instance another name for its cards.',
	'Ajouter sa tuile dans Services': 'Add its tile to Services',
	'Nom de la tuile': 'Tile name',
	Groupe: 'Group',
	'Groupes de Services': 'Service groups',
	'Adresse à ouvrir': 'URL to open',
	'Celle de l’API par défaut. La tuile est surveillée à cette adresse.':
		'Defaults to the API URL. The tile is monitored at this address.',
	'Enregistré.': 'Saved.',
	'API retirée, mais pas sa tuile : {reason}.':
		'API removed, but its tile could not be removed: {reason}.',
	'API ET TUILE': 'API AND TILE',
	'API SEULE': 'API ONLY',
	GARDER: 'KEEP',
	'Demande envoyée…': 'Request sent…',
	'Valide d’un ✓ sur l’écran de la Freebox…': 'Confirm with ✓ on the Freebox screen…',
	'Serveur injoignable.': 'Server unreachable.',
	'Appairée. Clique sur ENREGISTRER pour garder le jeton (dans .env).':
		'Paired. Click SAVE to store the token in .env.',
	'Refusée sur la box.': 'Denied on the router.',
	'Pas de réponse sur la box à temps : recommence.': 'Timed out waiting for the router: try again.',
	'Appairage perdu : recommence.': 'Pairing lost: try again.',
	'Toujours aucune réponse sur la box : recommence.': 'Still no response from the router: try again.',
	'imposée par le serveur': 'set by server environment',
	définie: 'set',
	facultatif: 'optional',
	'Port par défaut : {port}': 'Default port: {port}',
	APPAIRER: 'PAIR',
	'Imposée par l’environnement du serveur : elle ne se modifie pas ici.':
		'Set by the server environment: cannot be edited here.',
	'Laisse vide pour conserver la valeur enregistrée.': 'Leave blank to keep the saved value.',
	Nom: 'Name',
	'Un groupe existant, ou un nouveau nom.': 'An existing group or a new name.',
	Surveillance: 'Monitoring',
	'À cette adresse': 'At this URL',
	'À une autre adresse': 'At another URL',
	'Pas de surveillance': 'No monitoring',
	'Adresse à surveiller': 'URL to monitor',
	'{name} a une API que Preemdesk sait lire : elle est connectée.':
		'{name} has an API supported by Preemdesk: it is connected.',
	'{name} a une API que Preemdesk sait lire. Connecte-la pour afficher ses données.':
		'{name} has an API supported by Preemdesk. Connect it to display its data.',
	'VOIR SON API': 'VIEW API',
	'CONNECTER SON API': 'CONNECT API',
	Options: 'Options',
	'Initiales de la tuile': 'Tile initials',
	'Deux à quatre lettres, si aucun logo n’est affiché.':
		'Two to four letters when no logo is shown.',
	'Texte de la tuile': 'Tile subtitle',
	'Mesure de la tuile': 'Tile metric',
	'Conteneur Docker': 'Docker container',
	'Quand le nom et l’adresse ne suffisent pas à le trouver.':
		'When name and URL are not enough to match it.',
	'Invité Proxmox': 'Proxmox guest',
	'Son numéro, ou son nom.': 'Its ID or name.',
	'TUILE ET API': 'TILE AND API',
	'TUILE SEULE': 'TILE ONLY',
	'Enregistré. Clique sur ENVOYER UN ESSAI pour tester la réception.':
		'Saved. Click SEND TEST to verify delivery.',
	'À corriger.': 'Please fix errors.',
	'Service de notification': 'Notification service',
	'Groupes, services et leurs cartes (sonarr, proxmox, qbittorrent…).':
		'Groups, services, and their cards (sonarr, proxmox, qbittorrent…).',
	'Facultatif : tes favoris, pour la carte LIENS.': 'Optional: your bookmarks for the LINKS card.',
	'Importé, sauf : {list}': 'Imported, except: {list}',
	'Import terminé : {services}, {apis}, {bookmarks}. Une sauvegarde de la configuration précédente est disponible dans l’onglet YAML.':
		'Import complete: {services}, {apis}, {bookmarks}. A backup of your previous config is available in the YAML tab.',
	'{n} services': { one: '{n} service', other: '{n} services' },
	'{n} API': { one: '{n} API', other: '{n} APIs' },
	'{n} favoris': { one: '{n} bookmark', other: '{n} bookmarks' },
	'CHARGER LE FICHIER': 'LOAD FILE',
	'Rien à importer : ces éléments existent déjà ou les fichiers sont vides.':
		'Nothing to import: these items already exist or the files are empty.',
	Favoris: 'Bookmarks',
	'À FAIRE À LA MAIN': 'MANUAL STEPS',
	IMPORTER: 'IMPORT',
	ANALYSER: 'ANALYSE',
	'Enregistré. L’ancienne version est dans les sauvegardes, plus bas.':
		'Saved. The previous version is in backups below.',
	'Rien n’a été écrit : corrige les lignes signalées.':
		'Nothing was written: fix the highlighted lines.',
	'Enregistrement refusé ({reason}).': 'Save refused ({reason}).',
	'serveur injoignable': 'server unreachable',
	'Version « {label} » chargée : relis-la, puis clique sur ENREGISTRER. Ctrl+Z revient en arrière.':
		'Loaded “{label}”: review it, then click SAVE. Ctrl+Z undoes.',
	'Fichier de configuration YAML': 'YAML configuration file',
	'Enregistrement…': 'Saving…',
	'Vérification…': 'Checking…',
	'{n} erreurs': { one: '{n} error', other: '{n} errors' },
	'Valide, non enregistré': 'Valid, unsaved',
	'Valide, enregistré': 'Valid, saved',
	'CLÉS EN CLAIR': 'PLAINTEXT KEYS',
	'FICHIER YAML': 'YAML FILE',
	'Lecture impossible.': 'Could not read file.',
	'Chargement…': 'Loading…',
	Erreurs: 'Errors',
	'Le fichier a changé ailleurs depuis son ouverture. Clique sur RECHARGER pour reprendre la version du disque et abandonner tes modifications.':
		'The file changed elsewhere since it was opened. Click RELOAD to load the version from disk and discard your edits.',
	RECHARGER: 'RELOAD',
	'ANNULER LES MODIFICATIONS': 'DISCARD CHANGES',
	'disposition et cartes': 'layout and cards',
	apparence: 'appearance',
	'sources (onglet API)': 'sources (API tab)',
	services: 'services',
	'onglet YAML': 'YAML tab',
	notifications: 'notifications',
	restauration: 'restore',
	'avant {cause}': 'before {cause}',
	'une écriture': 'a write',
	'Version actuelle sauvegardée sous « {name} ».': 'Current version saved as “{name}”.',
	'Sauvegarde illisible.': 'Backup unreadable.',
	SAUVEGARDES: 'BACKUPS',
	'Sauvegarder la version actuelle sous': 'Save current version as',
	'avant refonte du desk Réseau': 'before Network desk redesign',
	SAUVEGARDER: 'SAVE BACKUP',
	TÉLÉCHARGER: 'DOWNLOAD',
	RESTAURER: 'RESTORE',
	'Télécharger la sauvegarde du {date}': 'Download backup from {date}',
	SUPPRIMER: 'DELETE',
	'Aucune sauvegarde pour l’instant : la première sera créée à la prochaine modification.':
		'No backups yet: the first one will be created on your next edit.'
};
