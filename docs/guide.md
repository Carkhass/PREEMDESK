# Guide de Preemdesk

> Brouillon de la notice, qui grandit avec le projet. Avant la publication (P5), il passera en français et en
> anglais, avec des captures. Chaque fonction pratique visible par l'utilisateur rejoint la liste ci-dessous.

## Fonctions pratiques

Ce que Preemdesk fait sans qu'on y pense, ou qu'on gagne à connaître.

- **Zones : réseau local et extérieur.** Une seule installation, deux visages : tout depuis chez soi, un simple
  affichage depuis l'extérieur (voir [Zones](#zones--réseau-local-et-extérieur)). `?zone=outside` montre la page comme
  l'extérieur la voit, `?zone=lan` revient.
- **Terminal :** le journal en direct devient, après UNLOCK et son mot de passe à lui, le shell de Preemdesk ; tes
  machines connues y sont à un clic, la commande collée sans être lancée (voir [Le terminal](#le-terminal)).
- **Aucune clé au navigateur.** Toutes les API sont appelées par le serveur ; la page de réglages dit seulement si une clé
  est définie, jamais sa valeur.
- **Un fichier de config, rechargé à chaud.** `preemdesk.yaml` reste la source de vérité ; ce qu'on règle dans l'interface
  s'y écrit en gardant ses commentaires.
- **Éditeur YAML guidé.** Dans Réglages › YAML, survoler une clé donne son rôle, ses valeurs et son défaut ; Ctrl+Espace
  propose clés et valeurs ; rien n'est écrit tant qu'il reste une erreur.
- **TESTER une source** avant de l'enregistrer, depuis Réglages › API.
- **Une carte par source.** Deux hyperviseurs, deux cartes : le nom de la source, dans le titre, ouvre le choix.
- **Le titre ouvre le service.** Le titre d'une carte qui lit un seul service ouvre son interface dans un nouvel onglet.
- **Navigateur intégré.** Réglage « Ouvrir les services dans la page » : ils s'ouvrent dans une fenêtre sous l'en-tête.
- **Desks**, qu'on parcourt aux flèches du clavier ou d'un glissement du doigt.
- **Recherche** dans l'en-tête : tout ce qui ne la mentionne pas s'estompe.
- **Une disposition par taille d'écran.** Le mode édition règle celle de l'écran en cours ; un autre écran prend la plus
  proche, à l'échelle.
- **Écran dédié :** `?kiosk=1` retire l'en-tête et le bandeau.
- **Réglages d'apparence dans l'adresse :** un favori garde thème, fond et options.
- **Mode léger** (réglage « Mode léger ») : le mouvement s'arrête, pas les données.
- **Ressources :** plusieurs machines sur une carte, choisies depuis son titre ; pour Unraid, qui n'en garde pas,
  Preemdesk tient lui-même un historique d'un an.
- **Notes en Markdown**, éditées dans la carte, dans un dossier à soi (un coffre Obsidian, par exemple : `notes.dir`).
- **Ordre des services à la main :** le crayon, à côté de l'ordre « custom » de la carte Services.
- **Gravité des alertes** réglable par service (critique, alerte, info).

## Installer avec Docker

L'image ne contient rien de propre à une installation. Tout vit dans le dossier monté en `/data` :

| Dans `/data` | Ce que c'est |
|---|---|
| `preemdesk.yaml` | La config, à partir de `config/preemdesk.example.yaml` |
| `.env` | Les secrets : clés d'API, mots de passe |
| `notes/` | Les notes de la carte Notes (ou un autre dossier, `notes.dir`) |
| `wallpapers/` | Les fonds ajoutés depuis les réglages |
| `history/` | L'historique que Preemdesk garde lui-même (Unraid) |
| `home/` | Le dossier personnel du shell du terminal : clés SSH, `known_hosts`, historique |

Le dossier doit être inscriptible par l'utilisateur 1000 du conteneur : `chown -R 1000:1000 data`.

### Secrets : `.env` ou variables d'environnement

Rien à importer : `.env` est un fichier du dossier des données. Quand on enregistre une clé dans Réglages › API,
Preemdesk l'y écrit lui-même (il crée le fichier s'il manque, lisible par son seul propriétaire).

Une seule chose à poser à la main avant le premier lancement : le mot de passe des réglages, sans lequel la page
API et services reste fermée. Deux façons, au choix :

- une ligne dans `data/.env` : `PREEMDESK_PASSWORD=…` ;
- une variable d'environnement du conteneur, dans `docker-compose.yml` ou la pile Portainer :

```yaml
environment:
  PREEMDESK_PASSWORD: ${PREEMDESK_PASSWORD}
  PREEMDESK_TERMINAL_PASSWORD: ${PREEMDESK_TERMINAL_PASSWORD}
```

Une variable d'environnement l'emporte sur `.env` : une clé passée ainsi ne se change plus depuis les réglages.

| Variable | Rôle |
|---|---|
| `PREEMDESK_PASSWORD` | Mot de passe de la page API et services. Sans lui, elle reste fermée. |
| `PREEMDESK_TERMINAL_PASSWORD` | Mot de passe du terminal, à part. Sans lui, le terminal reste un journal. |
| `PREEMDESK_READONLY=1` | Coupe toute écriture depuis l'interface, et le terminal. |

## Zones : réseau local et extérieur

Preemdesk regarde d'où vient chaque visite.

- **Du réseau local**, tout est là : terminal, réglages, mode édition, caméras, notes.
- **De l'extérieur**, Preemdesk n'est qu'un affichage : ni terminal, ni réglages, ni écriture, ni images des caméras, ni
  notes. C'est le serveur qui refuse, pas seulement la page. L'en-tête le rappelle : « · extérieur ».

Une visite est extérieure si elle passe par Cloudflare (tunnel ou proxy), ou si elle vient d'une adresse hors du réseau
local. Derrière un reverse proxy comme Caddy, c'est l'adresse qu'il a vue qui compte. Dans le doute, une visite est
extérieure.

Rien à configurer dans le cas courant : le réseau local, ce sont les plages privées et celles des VPN maillés
(Tailscale). Pour aller plus loin :

```yaml
zones:
  lan: [192.168.1.0/24]      # restreindre le réseau local, pour laisser dehors un réseau d'invités
  proxies: [172.16.0.0/12]   # les proxys dont l'en-tête X-Forwarded-For est cru
  outside: [cameras]         # ce que l'extérieur peut voir en plus : cameras, notes
```

Les zones ne remplacent pas une authentification : un Preemdesk exposé sur Internet reste derrière Cloudflare Access ou
un équivalent.

## Le terminal

Par défaut, la carte Terminal est un journal qui défile : ce qui se passe dans le homelab, en direct. Avec
`PREEMDESK_TERMINAL_PASSWORD`, un bouton LOCKED apparaît ; UNLOCK, avec ce mot de passe, en fait un shell, pour ce
navigateur seul. LOCK le referme, comme 15 minutes sans rien taper. Le journal note chaque déverrouillage, chaque refus
et chaque session. Le terminal n'existe que depuis le réseau local.

C'est le shell de Preemdesk lui-même (de son conteneur, en Docker). On y joint ses machines comme partout :

```bash
ssh root@192.168.1.10
```

Sous le shell, les machines que Preemdesk connaît déjà (nœuds Proxmox, hôte Docker de Portainer, Unraid) ont chacune un
bouton : un clic colle la commande sans la lancer, on corrige le compte si besoin, puis Entrée. Pour ne plus taper de
mot de passe, une clé, une fois, depuis ce shell :

```bash
ssh-keygen -t ed25519
ssh-copy-id root@192.168.1.10
```

Clés, `known_hosts`, `~/.ssh/config` (pour des alias comme `ssh pve`) et historique vivent dans `data/home/` : ils
survivent aux mises à jour. Le shell ne reçoit aucune variable de Preemdesk, mais il lit son dossier de données, `.env`
compris : déverrouiller le terminal, c'est en être l'administrateur. Un mot de passe long, donc, et jamais d'exposition
sans authentification devant.
