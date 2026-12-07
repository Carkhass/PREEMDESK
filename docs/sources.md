# Écrire une source

Une source, c'est un service que Preemdesk interroge côté serveur (Proxmox, Sonarr, Frigate…). Ajouter la sienne tient
en quelques fichiers. L'exemple suivi ici est Lidarr, ajouté pour ses albums (compteurs, calendrier, sorties).

## 1. La fiche : `src/lib/sources/<nom>.js`

Tout ce qui décrit la source, au même endroit. Le reste de Preemdesk la lit par une boucle : catalogue des réglages,
schéma du YAML, test de connexion, gravités, aide de l'éditeur, cartes, mesures.

```js
import { KeyedService, urlAndKey } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'lidarr', // son nom sous `providers:` dans le YAML
	name: 'Lidarr',
	group: 'Médias', // sa rubrique dans « + AJOUTER UNE API »
	help: 'Albums et sorties.',
	fields: urlAndKey('LIDARR_KEY'), // les champs du formulaire ; la clé va dans .env sous ce nom
	schema: KeyedService, // ce que le YAML accepte (valibot)
	docs: { '': 'Albums, sorties et calendrier.' }, // l'aide au survol ; '' : la source elle-même
	probe: (values) => ({
		// la requête la plus légère qui prouve que la source répond et accepte la clé
		url: `${values.url}/api/v1/system/status`,
		headers: { 'X-Api-Key': values.key }
	}),
	cards: ['counters', 'calendar', 'releases'], // les cartes qu'elle alimente
	metrics: ['lidarr.albums', 'lidarr.wanted'] // les mesures qu'elle offre aux tuiles de Services
};
```

`common.js` fournit les formes courantes (`KeyedService` : url + clé, `LoginService` : url + identifiants) et les champs
habituels (`OPEN_FIELD`, `INSECURE_FIELD`). Le type `Source`, en tête de `common.js`, liste les autres champs :

| Champ | Quand |
|---|---|
| `severity` | Gravité par défaut de ses alertes : `critical`, `warning` ou `info`. |
| `accept` | Le service renvoie un code 200 même en cas de refus (identifiants invalides, ex. qBittorrent, GraphQL d'Unraid) : lire le corps et dire pourquoi. |
| `machine` | Son hôte est une machine où se connecter : elle apparaît sous le terminal. |
| `frame: false` | Son interface refuse de s'afficher dans la page : ses liens s'ouvrent dans un onglet. |

La fiche se lit aussi dans le navigateur (la page de réglages). Ce qui ne doit tourner que sur le serveur va dans
`<nom>.server.js`, déclaré dans `index.server.js` : un test qui ne passe pas par HTTP (`probe`, NUT), ou un ménage après
le test (`afterProbe`, Pi-hole referme la session qu'il vient d'ouvrir).

## 2. Le registre : `src/lib/sources/index.js`

Une ligne d'import et une place dans `SOURCES`. L'ordre est celui du catalogue, et des sources dans une carte qui en
réunit plusieurs.

## 3. La lecture de l'API

Dans le module de la fonction qu'elle sert, pas dans un fichier à part : `media.js` pour les compteurs, le calendrier et
la lecture en cours, `network.js` pour le filtrage DNS. Pour Lidarr :

- les compteurs lisent `/api/v1/artist` et `/api/v1/wanted/missing`, et ajoutent leur case dans `mapCounters` ;
- le calendrier lit `/api/v1/calendar`, et `mapCalendar` et `mapReleases` reçoivent ses albums ;
- ses mesures (`lidarr.albums`…) rejoignent le `metrics` que rend `mapCounters`.

Quelques règles, valables pour toutes les sources :

- **Une erreur ne fait jamais tomber la carte entière** : dans `media.js`, `safe()` rend `undefined` et la case affiche
  « — ».
- **Lire le moins possible.** Une liste lourde relue toutes les deux minutes pèse sur le réseau du homelab : préférer
  un total (`pageSize=1` et `totalRecords`) ou une statistique (`statistics.albumCount`) à la liste complète.
- **Jamais de clé dans une erreur** : `jsonClient` ne garde que le service et le code de réponse.
- **Ne jamais envoyer au navigateur autre chose que des données prêtes à afficher** : ni adresse interne, ni clé.

Une carte qui n'existait pas encore demande aussi son composant (`src/lib/widgets/<carte>/`). Un nouveau type d'entrée
dans une carte existante demande sa place à l'affichage : Lidarr a ajouté « albums » à la légende des sorties.

## 4. L'exemple : `config/preemdesk.example.yaml`

Une ligne commentée sous `providers:`, et ses mesures dans la liste de `metric` (section `services`). C'est le seul texte
d'aide écrit à la main : la fiche fournit le reste.

## 5. Les données factices : `src/lib/providers/mock.js`

Sans source réelle, une carte montre les données de la maquette. Elles sont rangées par carte, pas par source : une
source qui ajoute une case ou une entrée l'ajoute aussi là, pour que la démo la montre (les compteurs avaient déjà leur
case « albums »).

## 6. Les tests

- `tests/sources.test.js` vérifie chaque fiche sans rien ajouter : nom unique, champs et aide présents dans le schéma,
  cartes connues, un test de connexion.
- Un test `node:test` pour la mise en forme : ce que rend l'API, ce qu'affiche la carte, et une source en panne
  (« — », pas `NaN`). Celui de Lidarr est dans `tests/logic.test.js`.
- `npm test`, `npx svelte-check`, puis un essai sur un vrai service : le bouton TESTER des réglages, et la carte.

## Ce qu'on ne touche plus

`schema.js`, `config/sources.js`, `probe.server.js`, `key-docs.js`, `alerts.js` (gravités), `instances.js`
(`CARD_SOURCES`), la liste des mesures des réglages, `frame.js`, `terminal/machines.js` : tous lisent les fiches.
