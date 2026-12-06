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
	Langue: 'Language',
	'interface, alertes, dates': 'interface, alerts, dates',
	'L’interface, les alertes, le journal et les notifications ; les dates et les nombres suivent.':
		'The interface, alerts, log and notifications; dates and numbers follow.'
};
