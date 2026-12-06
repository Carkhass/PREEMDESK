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
	'{block} : tirer de gauche à droite, ou flèches gauche et droite d’un repère à l’autre ; Suppr pour sa place automatique.':
		'{block}: drag left or right, or use the left and right arrows to jump between guides; Delete for its automatic place.',
	'NUIT BLANCHE, {name} ?': 'ALL-NIGHTER, {name}?',
	'BONJOUR, {name}': 'GOOD MORNING, {name}',
	'BON APRÈM, {name}': 'GOOD AFTERNOON, {name}',
	'BONSOIR, {name}': 'GOOD EVENING, {name}',
	'> connexion établie': '> connection established',
	'Visite de l’extérieur : un affichage, sans terminal, réglages ni écriture. Pourquoi ?':
		'Outside visit: display only, no terminal, settings or writing. Why?',
	extérieur: 'outside',
	'Rechercher ( / )': 'Search ( / )',
	'Rechercher dans le tableau de bord': 'Search the dashboard',
	'jack in // recherche…': 'jack in // search…',
	'{n} résultats': { one: '{n} result', other: '{n} results' },
	'aucun résultat': 'no results',
	'Modifier la disposition': 'Edit layout',
	'Une vue en étiquettes ne se modifie pas : elle reprend les cartes des autres desks':
		'A label view cannot be edited: it shows the cards of the other desks',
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
	'en tête, fixe': 'first, fixed',
	'Monter {name}': 'Move {name} up',
	'Descendre {name}': 'Move {name} down',
	'Confirmer la suppression de {name}': 'Confirm deleting {name}',
	'Supprimer {name}': 'Delete {name}',
	'OUI ?': 'YES?',
	'premier, fixe': 'first, fixed',
	'+ NOUVEAU DESK': '+ NEW DESK',
	'Ses cartes partent avec lui. OUI ? confirme.': 'Its cards go with it. YES? confirms.',
	'Écrit tout de suite dans le YAML. Un nouveau desk s’ouvre en mode édition.':
		'Written to the YAML at once. A new desk opens in edit mode.',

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
	'Un préréglage remet le mouvement et les effets à ses valeurs, sans toucher aux couleurs, au fond ni aux cartes.':
		'A preset resets motion and effects to its values, without touching colours, background or cards.',
	'GARDER DANS': 'KEEP IN',
	'REMPLACER {name}': 'REPLACE {name}',
	'PERSO {n}': 'CUSTOM {n}',
	CALME: 'CALM',
	'Ni glitch ni décodage, halo doux, logo qui ne s’anime que sur incident.':
		'No glitches or decoding, soft glow, a logo that only moves on an incident.',
	'Les réglages d’origine de Preemdesk.': 'Preemdesk’s original settings.',
	KIOSQUE: 'KIOSK',
	'Un écran mural qu’on lit de loin : rien ne saute, pas de salutation, bandeau lent.':
		'A wall screen read from afar: nothing jumps, no greeting, slow ticker.',
	'Ambiance à soi, enregistrée depuis ce panneau.': 'Your own mood, saved from this panel.',
	Couleurs: 'Colours',
	'thème et couleurs perso': 'theme and custom colours',
	Thème: 'Theme',
	'Cinq thèmes livrés, ou « perso » : tes deux couleurs.':
		'Five built-in themes, or “custom”: your two colours.',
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
	'Noir, vieil écran, néon, horizon rétro, ou une image.':
		'Black, old screen, neon, retro horizon, or an image.',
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
	'Sous 85 %, les libellés se lisent mal sur le fond rétro.':
		'Below 85%, labels are hard to read on the retro background.',
	'Couleur du liseré': 'Edge colour',
	'Le trait fin autour de chaque carte.': 'The thin line around each card.',
	gris: 'grey',
	'Épaisseur du liseré': 'Edge width',
	Jauges: 'Gauges',
	'Des barres en crans, ou un trait lumineux continu.':
		'Notched bars, or a continuous glowing line.',
	crantées: 'notched',
	'Logos des services': 'Service logos',
	'Dans Services, Flux, Invités, Liens et les réglages, devant chaque nom, aux couleurs du thème ; dans Topologie, au-dessus du bloc visé.':
		'In Services, Flow, Guests, Links and the settings, before each name, in the theme’s colours; in Topology, above the targeted block.',
	'Cartes qui défilent': 'Scrolling cards',
	'En mode édition, une carte peut être plus petite que son contenu : il défile.':
		'In edit mode, a card can be smaller than its content: it scrolls.',
	'Mouvement et effets': 'Motion and effects',
	'ce qui bouge et brille': 'what moves and shines',
	Animations: 'Animations',
	'Tout ce qui bouge. « Réduire les animations » du système passe avant.':
		'Everything that moves. The system’s “Reduce motion” comes first.',
	Glitchs: 'Glitches',
	'Les sursauts du logo et des titres.': 'The jolts of the logo and titles.',
	Halo: 'Glow',
	'La lueur autour des chiffres et des traits.': 'The glow around figures and lines.',
	'Intensité du halo': 'Glow strength',
	Comètes: 'Comets',
	'Le trait lumineux qui parcourt les courbes de la carte Ressources ; « aucune » le retire.':
		'The bright streak running along the Resources card’s curves; “none” removes it.',
	lentes: 'slow',
	normales: 'normal',
	rapides: 'fast',
	'logo et décodage du titre': 'logo and title decoding',
	'Logo animé': 'Animated logo',
	"Tout le temps, ou seulement quand un incident n'a pas été vu.":
		'All the time, or only when an incident hasn’t been seen.',
	toujours: 'always',
	'sur incident': 'on incident',
	'Éclats du logo': 'Logo shards',
	'Les fragments colorés qui jaillissent autour du logo.':
		'The coloured fragments bursting around the logo.',
	'Glitch du logo': 'Logo glitch',
	'Les rafales qui déchirent le logo en rouge et cyan.':
		'The bursts that tear the logo into red and cyan.',
	'Décodage du titre': 'Title decoding',
	"Ton titre s'écrit lettre à lettre en arrivant.":
		'Your title types itself out letter by letter on load.',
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
	'relais du titre et du logo': 'title and logo relay',
	'Durée du titre': 'Title time',
	'Ton titre et le logo PREEMDESK se relaient : le temps passé sur ton titre.':
		'Your title and the PREEMDESK logo take turns: the time spent on your title.',
	'Durée du logo': 'Logo time',
	'Le temps passé sur le logo. Aucune : ton titre reste seul.':
		'The time spent on the logo. None: your title stays alone.',
	Navigation: 'Navigation',
	'ouvrir et chercher': 'open and search',
	'Recherche web': 'Web search',
	"Entrée dans le champ de l'en-tête cherche sur ce moteur quand aucun service ne répond. « ?mots » y va directement.":
		'Enter in the header field searches this engine when no service matches. “?words” goes straight there.',
	'Services dans la page': 'Services in the page',
	"Un service s'ouvre dans une fenêtre sous l'en-tête. Ctrl+clic : un onglet.":
		'A service opens in a window under the header. Ctrl+click: a tab.',
	Performances: 'Performance',
	'pour une petite machine': 'for a small machine',
	'Mode léger': 'Light mode',
	"Plus rien ne bouge ni ne brille, fond noir ; les données continuent d'arriver.":
		'Nothing moves or shines, black background; data keeps coming in.',
	Rafraîchissement: 'Refresh',
	"Pour les cartes qui n'ont pas leur propre rythme. Éco : 3 fois moins souvent.":
		'For cards without their own pace. Eco: 3 times less often.',
	vif: 'brisk',
	éco: 'eco',
	'Rythme à côté des titres': 'Pace next to titles',
	'« ↻ 5 s » sur chaque carte, au lieu du survol seul.': '“↻ 5 s” on each card, not just on hover.',
	'Images des caméras': 'Camera images',
	"Coupées, la carte Caméras n'affiche plus rien.": 'Off, the Cameras card shows nothing.',
	Alertes: 'Alerts',
	"l'alerte critique à l'écran, les bilans": 'on-screen alert, reports',
	'Tracé ECG': 'ECG trace',
	"Un électrocardiogramme passe sous l'en-tête.": 'An electrocardiogram runs under the header.',
	'Bords rouges': 'Red edges',
	"Les bords de l'écran rougissent.": 'The screen’s edges turn red.',
	Gyrophare: 'Beacon',
	'Des faisceaux tournent sur la page.': 'Beams sweep across the page.',
	Intrusion: 'Breach',
	'Une cible, un balayage et des fragments.': 'A target, a sweep and fragments.',
	'Rythme lent': 'Slow pace',
	'Tous ces effets, deux fois plus lents.': 'All these effects, twice as slow.',
	Son: 'Sound',
	"Un bip à l'arrivée de l'alerte (après un premier clic dans la page).":
		'A beep when the alert arrives (after a first click in the page).',
	Essayer: 'Try',
	'Un incident fictif se déclenche sur le tableau, avec ces effets ; VU l’arrête.':
		'A mock incident fires on the dashboard, with these effects; SEEN stops it.',
	TESTER: 'TEST',
	Bilans: 'Reports',
	'Envoyés aux notifications à 9 h, le lundi pour la semaine, le 1er pour les autres ; relus dans HISTORIQUE › BILANS. Aucun coché : aucun envoi.':
		'Sent to notifications at 9 am, on Monday for the week, on the 1st for the others; read again in HISTORY › REPORTS. None ticked: nothing sent.',
	SEMAINE: 'WEEK',
	MOIS: 'MONTH',
	TRIMESTRE: 'QUARTER',
	SEMESTRE: 'HALF-YEAR',
	ANNÉE: 'YEAR',
	'Diagnostic IA': 'AI diagnosis',
	'Une panne critique encore là au bout de 10 min : un appel au modèle de l’assistant, une fois par panne, 3 par jour au plus. Gardé dans la BOÎTE NOIRE, envoyé aux notifications.':
		'A critical outage still there after 10 min: one call to the assistant’s model, once per outage, 3 a day at most. Kept in the BLACK BOX, sent to notifications.',
	AUTOMATIQUE: 'AUTOMATIC',
	Langue: 'Language',
	'interface, alertes, dates': 'interface, alerts, dates',
	'L’interface, les alertes, le journal et les notifications ; les dates et les nombres suivent.':
		'The interface, alerts, log and notifications; dates and numbers follow.',
	'connecté : {user}': 'signed in: {user}',
	'connecté par mot de passe': 'signed in with password',
	'SE DÉCONNECTER': 'SIGN OUT',
	'{n} réglages en aperçu seulement : enregistre pour les garder.': {
		one: '{n} setting in preview only: save to keep it.',
		other: '{n} settings in preview only: save to keep them.'
	},
	'Tout est enregistré dans le YAML.': 'Everything is saved in the YAML.',
	'Aperçu non enregistré : ces choix restent dans l’adresse de la page.':
		'Unsaved preview: these choices live in the page address.',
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
	'le serveur refuse les fichiers de cette taille : lance-le avec BODY_SIZE_LIMIT=17M.':
		'the server refuses files this large: start it with BODY_SIZE_LIMIT=17M.',
	'Refusé ({status}).': 'Refused ({status}).',
	'{file} : {mb} Mo au plus.': '{file}: {mb} MB at most.',
	'{name} ajoutée : enregistre pour la garder comme fond.':
		'{name} added: save to keep it as background.',
	'{name} retirée.': '{name} removed.',
	'Lecture des fonds…': 'Reading backgrounds…',
	'ENVOI…': 'UPLOADING…',
	AJOUTER: 'ADD',
	'livré avec Preemdesk': 'built into Preemdesk',
	'CONFIRMER LE RETRAIT': 'CONFIRM REMOVAL',
	RETIRER: 'REMOVE',
	'Choisis une image.': 'Pick an image.',
	'JPEG, PNG ou WebP fixe, {mb} Mo et {px} px au plus.':
		'JPEG, PNG or still WebP, {mb} MB and {px} px at most.'
};
