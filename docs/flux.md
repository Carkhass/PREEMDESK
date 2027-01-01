# Le graphe du homelab : Flux et Topologie

Un seul graphe, deux lectures :

- **Flux** répond à « par où ça passe, et combien ? » : chemins, vues, débits mesurés.
- **Topologie** répond à « qu'est-ce que j'ai, où, dans quel état ? » : machines, fiche, ce qui tombe
  si l'une d'elles tombe. Ses traits disent la structure : ni chiffres, ni paquets.

Deux règles :

1. Le graphe n'affirme jamais une panne sans preuve : une source muette donne un état inconnu.
2. Le graphe n'affirme jamais un débit sans mesure : sans mesure, le trait reste fin et sans chiffre.
   Le trafic total d'un invité (NFS, VPN compris) n'est pas celui d'un lien : il reste sur sa fiche,
   libellé « total ».

## Modèle (`topology` dans le YAML)

**Nœuds** : `id`, `kind`, `name`, et au besoin `label`, `status`, `guest`, `ip`, `metric`, `volume` (un volume du
premier Proxmox ; celui d'un autre porte le nom de sa source : `pve-garage/nas`).

`kind` : `internet`, `router`, `tunnel`, `proxy`, `dns`, `clients`, `host`, `guest`, `container`,
`nas`, `vpn`, `device`, `broker`.

Dans la Topologie, survoler un nœud affiche sa fiche, et un clic la verrouille : ni le survol ni le scanner
n'y touchent plus. Un clic à côté, Échap ou le cadenas de la fiche la relâchent, et elle se relâche seule
15 s après que le pointeur a quitté la carte.

Ce clic vaut aussi dans Flux, et dans l'autre sens : les deux widgets partagent la machine choisie, qui s'allume
de chaque côté et se relâche en même temps. Le délai ne part qu'une fois le pointeur sorti des deux cartes. Une
machine absente de la vue en cours de Flux n'y allume rien, et la vue ne change pas toute seule. Le survol et le
scanner restent propres à chaque widget.

Un invité arrêté est en panne : Proxmox ne dit pas si c'est voulu. Le bouton marche/arrêt de la fiche Topologie
le déclare éteint (`topology.switchedOff`) : il passe en gris, et redevient normal s'il se relance.
L'œil barré (`topology.unwatched`) arrête de le surveiller : gris et transparent, quel que soit son état. Dans les
deux cas, plus d'anomalie ni de trait rouge. Les alertes des services ne changent pas.

`status` dit d'où vient l'état du nœud : `service:Nom`, `check:Nom`, `guest:ID` ou `container:Nom`.

L'hôte et les invités Proxmox s'ajoutent seuls. Déclarer un nœud avec `guest: 105` lui donne l'état,
l'adresse et la charge de cet invité, qui n'apparaît alors qu'une fois.

Un proxy qui tourne dans un conteneur n'est pas un invité : il prend l'état de son conteneur
(`status: container:caddy`), et l'invité qui l'héberge reste une cible comme les autres (`proxy → 102`).
Un tunnel qui joint les conteneurs par leur nom, sur le même réseau Docker, ne passe pas par le proxy :
son lien va directement à la machine des conteneurs (`tunnel → 102`).

**Liens** : `from`, `to`, `kind`, et au besoin `label`, `metric`, `views`. Un bout est un `id` de nœud,
`host`, ou le numéro d'un invité.

| `kind` | Vue par défaut | Style |
|---|---|---|
| `wan` | Entrant (`views: [sortant]` pour ce qui part) : la ligne de la box | épais, couleur WAN du thème |
| `https`, `http` | Accès | plein, couleur d'accent |
| `tunnel` | Accès | plein, couleur secondaire |
| `dns` | Accès | pointillé fin, discret |
| `storage` | Stockage | plein, couleur stockage du thème |
| `mount` | Stockage | fin, gris |
| `backup` | Stockage | pointillé, discret |
| `vpn` | Sortant (`views: [entrant]` pour ce qui rentre) | tirets, couleur secondaire |
| `mqtt`, `rtsp`, `other` | Maison | fin, gris |

Le DNS répond à une question, il ne transporte pas le trafic : deux liens distincts, `clients → dns`
et `clients → proxy`, et jamais `dns → proxy`.

## Disposition

Flux place les nœuds en colonnes en suivant le sens des liens de la vue, puis les ordonne pour limiter
les croisements. Le DNS reste en marge, en bas de sa colonne. La Topologie place par zones : bordure à
gauche, hôte et invités au centre, stockage et sorties à droite, appareils devant.

La vue **Tout** réunit tous les sujets en colonnes fixes, titrées par rôle :

- **Origines** : Internet, la maison, les appareils ;
- **Réseau** : le routeur ;
- **Entrée** : tunnels, proxy, VPN ;
- **Machines** et **Stockage**.

Un hôte y est un cadre qui contient ses invités, sans trait entre eux. Plusieurs liens d'une même source vers
un cadre font un seul tronc « ×N », qui se ramifie à son entrée. Deux liens opposés ne font qu'un trait, et
chaque trait va de gauche à droite. Les chiffres restent sur les blocs des tunnels ou s'affichent au survol.
Le DNS, la vidéo et les messages restent pâles jusqu'au survol d'un de leurs blocs.

Dans toutes les vues, un lien qui saute des colonnes passe entre leurs blocs, et survoler un bloc atténue les éléments qui n'y sont
pas reliés. Mesuré à zéro, un lien reste fin et n'affiche pas de chiffre.

## Mesures

| `metric` | Ce que c'est | Source |
|---|---|---|
| `caddy.total` | Octets de tous les sites | Caddy, `metrics { per_host }` |
| `caddy.host.<nom>` | Octets d'un site | idem |
| `caddy.target` | Sites dont le service pointe vers la cible du lien | idem + section `services` |
| `docker.<conteneur>.down`, `docker.<conteneur>.up` | Débit reçu et envoyé par un conteneur | Portainer, `/containers/{id}/stats` |
| `qbittorrent.down`, `qbittorrent.up` | Débit reçu et envoyé en cours | qBittorrent `/api/v2/transfer/info` |
| `router.down`, `router.up` | Débit reçu et envoyé par la ligne Internet | Freebox OS `/connection` |
| `plex.lan`, `plex.wan` | Bande passante des flux de Plex, à la maison et sur Internet | Tautulli `get_activity`, sinon Plex `/status/sessions` |
| `emby.lan`, `emby.wan` | Idem pour Emby | Emby `/Sessions` |
| `silo.lan`, `silo.wan` | Idem pour Silo ; local ou distant d'après Silo, sinon d'après l'adresse du lecteur | Silo `/api/v2/admin/sessions` |
| `jellyfin.lan`, `jellyfin.wan` | Idem pour Jellyfin : débit du transcodage, sinon du fichier ; local ou distant d'après l'adresse du lecteur | Jellyfin `/Sessions` |
| `media.lan`, `media.wan` | Tous les lecteurs additionnés | les deux |

Les particules animées suivent le sens réel du trafic, pas celui de la flèche du lien. Un lien d'accès va de qui se connecte vers qui sert,
mais ce qu'on y mesure revient surtout en réponse : les flux d'un lecteur (`plex.*`, `jellyfin.*`, `media.*`)
remontent le lien, et Caddy, qui compte à part requêtes et réponses, envoie ses paquets dans les deux sens. Le
trait, son épaisseur et son chiffre restent ceux du débit total.

Sur un nœud, `docker.<tunnel>.clients` affiche qui passe par ce tunnel : un conteneur qui s'y rattache
y apparaît automatiquement, et son trafic compte aussitôt dans le débit du tunnel.

Docker compte ce qui traverse l'interface d'un conteneur, ce qui a trois conséquences :

- Plusieurs conteneurs derrière un même tunnel partagent son chiffre ; seul le module d'une application
  (`qbittorrent.down`) les sépare.
- Le débit d'un tunnel inclut le chiffrement du VPN et les échanges locaux avec ses ports publiés.
- Hors VPN, ce qu'un conteneur reçoit mélange Internet et le réseau local. Sur un lien depuis Internet,
  ce chiffre affirmerait plus qu'il ne sait : à réserver à un lien qui dit « total ».

Seuls les tunnels et les conteneurs cités dans `topology` sont interrogés, et ceux d'une machine ouverte.

**Zoom sur une machine.** Dans les vues Accès, Entrant et Sortant, le bouton ▸ d'un invité ou de l'hôte
l'ouvre : le reste du flux s'efface, la machine glisse au bord gauche (au bord droit en Sortant) et ses
services se déploient dans la place libérée, sur trois colonnes au plus, assez espacées pour que les liens
passent ; le débit est écrit dans chaque bloc. Sur une carte assez large (une colonne pour 11 rem), le
chemin qui mène à la machine reste à côté d'elle (en Sortant, celui qui en part), les colonnes les plus
proches d'abord. Un clic dans le vide de la carte relâche le bloc choisi ; Échap aussi.
Une tuile de Services servie par Caddy prend ses chiffres (requêtes à l'aller, réponses au retour) : c'est
ce qui vient vraiment de dehors. Sinon, le compteur du conteneur, tout son trafic. Derrière un tunnel, un
conteneur n'a pas de compteur à lui : « via GLUETUN ». Tant que la machine reste ouverte, ses conteneurs
sont relevés avec le graphe (`/api/flow/zoom`, fermé de l'extérieur) ; une minute sans demande, ils ne le
sont plus. Les colonnes gardent les plus actifs qu'elles peuvent loger, rangés par nom, puis « +N ».

Caddy compte une réponse quand elle se termine : un long flux (vidéo, WebSocket) ne s'y voit qu'à sa
fin. Le débit d'un lecteur vient donc du lecteur lui-même (`plex.wan`, `jellyfin.wan`). Le point d'accès des métriques est en lecture seule : **ne jamais exposer l'API d'administration de Caddy
(`:2019`)**, qui permet d'écrire et n'a pas d'authentification.

À venir, en option : cloudflared (`--metrics`), NFS (node-exporter `--collector.mountstats`), débit
Internet par l'API du routeur.

## Détection

Le bouton **DÉTECTER** (au survol des cartes Topologie et Flux, ou **TOPOLOGIE** en mode édition) lit les sources déjà
configurées et propose ce qui manque au YAML. Il n'écrit qu'après validation et ne fait qu'ajouter.

| Source | Ce qu'elle apporte |
|---|---|
| Proxmox | hôte, invités, adresses (`/lxc/{id}/interfaces`, agent invité), passerelle, partages NFS et SMB |
| Cloudflare | routes du tunnel et machines visées |
| Caddy | machines derrière le proxy (`upstreams_healthy`) |
| AdGuard | nœud DNS |
| Portainer | un nœud par tunnel `gluetun`, ses liens et ses mesures |
| Frigate | caméras |
| Tautulli, Jellyfin, Emby, Silo | la machine du lecteur (`get_server_info` pour Plex), ses flux depuis la maison et depuis Internet |

Une adresse par nom de conteneur (route du tunnel, upstream de Caddy) mène à l'hôte Docker, retrouvé par son nom
chez Proxmox ; un Caddy joint par son nom de conteneur devient un nœud `status: container:caddy`, et une route du
tunnel ne passe par lui que si elle le nomme.

Limites : une VM sans agent invité n'a pas d'adresse (`ip:` la donne à la main), et les liens que ces
sources ignorent (MQTT, sauvegardes, montages) restent à déclarer, comme un conteneur hors VPN : tous
ne font pas partie du schéma, la détection ne les propose pas. Sans section `topology`, les deux
cartes affichent le graphe détecté, signalé comme tel.
