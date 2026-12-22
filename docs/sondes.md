# Températures du nœud

L'API de Proxmox ne donne pas les températures. Preemdesk les lit dans une source à installer
sur l'hôte, déclarée dans `config/preemdesk.yaml`. Sans source, le widget `node` affiche
l'attente i/o et le disque système à la place.

## Recommandé : Prometheus Node Exporter

Lecture seule, sans clé, sans modifier Proxmox, et indépendant de ses mises à jour.

```bash
apt-get install --no-install-recommends prometheus-node-exporter
```

`--no-install-recommends` évite les collecteurs optionnels : les températures n'en ont pas besoin.

```yaml
providers:
  sensors:
    url: http://192.168.1.10:9100/metrics
```

Cette source ne sert que le premier Proxmox déclaré. Avec plusieurs, installe Node Exporter sur chacun et donne à
chaque source Proxmox l'adresse du sien (Réglages › API, « Adresse des sondes », ou `sensors`) :

```yaml
providers:
  pve-garage:
    kind: proxmox
    url: https://192.0.2.11:8006
    node: pve-02
    token: ${PVE_GARAGE_TOKEN}
    sensors: http://192.0.2.11:9100/metrics
```

Preemdesk lit les sondes `coretemp`, `k10temp` et `zenpower` (processeur), `nvme` et `drivetemp`
(disque). Dans la même réponse, il lit aussi la charge de chaque cœur (`node_cpu_seconds_total`, pour l'oscilloscope et
les lignes de crête) et le cache du noyau (`node_memory_Cached_bytes` et voisins, pour la matrice de la RAM).

## Toute machine Linux : la source `node-exporter`

Le même Node Exporter, installé sur n'importe quelle machine Linux (un NAS, un Raspberry Pi, un serveur sans
Proxmox), en fait une machine de Preemdesk : une carte Hyperviseur (CPU de chaque cœur, RAM, swap, réseau,
températures si la machine a des sondes), une carte Stockage (chaque système de fichiers réel) et une ligne de
Ressources, dont Preemdesk tient l'historique comme pour Unraid. Ajoute-la dans Réglages › API (Node Exporter), ou :

```yaml
providers:
  node-exporter: { url: http://192.0.2.50:9100/metrics }
  # Une seconde machine prend un nom à elle :
  atelier: { kind: node-exporter, url: http://192.0.2.51:9100/metrics }
```

En conteneur, Node Exporter doit voir l'hôte, pas son conteneur : `--path.rootfs=/host` et le disque de l'hôte
monté en lecture seule (`/:/host:ro,rslave`), en réseau et en PID de l'hôte (`network_mode: host`, `pid: host`).
Sans cela, la carte Stockage affiche les disques du conteneur et les cartes réseau son propre trafic.

Ce que Preemdesk lit en plus, quand la machine le donne (collecteurs activés par défaut) :

- **Santé des disques** : une grappe RAID logicielle (mdadm) dégradée ou arrêtée, un pool ZFS qui n'est plus
  `ONLINE`, un système de fichiers passé en lecture seule. Le volume passe en rouge sur la carte Stockage et une
  alerte critique part. La santé SMART n'est pas dans Node Exporter (il faudrait `smartctl_exporter`).
- **Attente disque** (PSI, noyau 4.20 et plus) : une mesure « attente i/o » sur l'Hyperviseur, et la courbe i/o de
  Ressources.
- **Débit des disques** physiques (lu + écrit) et **consommation du processeur** en watts (RAPL, Intel et AMD
  récents ; en conteneur, `/sys/class/powercap` doit être lisible), au pied de l'Hyperviseur.

**Sécurité :** ces mesures sont lisibles sans mot de passe par toute machine qui atteint le port 9100. Limite ce port
au réseau local, et ne l'expose jamais sur Internet.

## Ou Glances : Linux, Windows, macOS, et le TOP

Glances (`glances -w`, port 61208, API v4 ou v3) donne la même chose que Node Exporter, sur Windows et macOS aussi,
et en plus la liste des processus : TOP ▸, à côté du nom de la machine sur sa carte Hyperviseur, l'ouvre dans une
fenêtre, triée par CPU ou par RAM, rafraîchie toutes les 3 s (du réseau local seulement). Ajoute-la dans
Réglages › API (Glances), ou :

```yaml
providers:
  glances: { url: http://192.0.2.60:61208 }
  # Protégé par glances -w --password : login: "${GLANCES_LOGIN}" (utilisateur!motdepasse)
```

Sur Debian 13 et Proxmox VE 9 (`apt install glances`, Glances 4), le paquet n'a pas les fichiers de l'interface
web de Glances : sans `--disable-webui`, il s'arrête au démarrage (« static/public does not exist »). Preemdesk n'a
besoin que de l'API. Un service, puis `systemctl daemon-reload && systemctl enable glances && systemctl restart
glances` (`restart` : le paquet en lance déjà un autre, sur 127.0.0.1) :

```ini
# /etc/systemd/system/glances.service
[Unit]
Description=Glances (API web)
After=network.target

[Service]
ExecStart=/usr/bin/glances -w --disable-webui
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Sur un hôte Proxmox, le TOP montre les processus des LXC (leur utilisateur en numéro : 100000 et plus) et une ligne
par VM (`kvm · VM 100`), pas ce qui tourne dans la VM : pour ça, un Glances dans la VM. Glances lui-même coûte du
processeur sur un hôte à plusieurs centaines de processus ; le TOP ne l'interroge que fenêtre ouverte.

## Onduleur : NUT

La carte Onduleur lit un serveur NUT (Network UPS Tools) : batterie, autonomie, consommation, tension, et l'état
secteur ou batterie. Une coupure et une batterie faible lèvent une alerte critique.

- **Synology, QNAP, TrueNAS, OPNsense, pfSense** : NUT est intégré. Active le « serveur UPS réseau » et autorise
  l'adresse de la machine qui fait tourner Preemdesk.
- **Debian, Proxmox** (paquet `nut`) : dans `/etc/nut/upsd.conf`, fais écouter le serveur sur le réseau, puis
  redémarre `nut-server`.

```
LISTEN 0.0.0.0 3493
```

```yaml
providers:
  nut:
    host: 192.168.1.10      # ou 192.168.1.10:3493
    ups: eaton              # facultatif : le nom donné par `upsc -l`
```

Lire les variables ne demande aucun identifiant, et Preemdesk n'envoie jamais de commande à l'onduleur.

**Sécurité :** n'importe quelle machine qui atteint le port 3493 lit ces valeurs. Limite-le à l'hôte de
Preemdesk dans le pare-feu, et ne l'expose jamais sur Internet. Si Preemdesk tourne dans Docker, c'est l'adresse
de l'hôte Docker qu'il faut autoriser.

## NAS : TrueNAS, Synology, OpenMediaVault

TrueNAS (25.04 et plus) et Synology (DSM 7) ont leur source : Réglages › API. Ils donnent les cartes Hyperviseur,
Invités et Stockage, et une ligne de Ressources dont Preemdesk tient l'historique. TrueNAS se joint en https
seulement (il révoque une clé d'API reçue en clair), par la clé d'un utilisateur en lecture seule (Read-only Admin).
DSM n'a pas de clé : un compte dédié, sans double authentification ; il réserve l'état des volumes aux
administrateurs. OpenMediaVault n'a pas de source à lui : c'est une Debian, un Glances ou un Node Exporter dessus
donne la même chose.

## Autres pistes (pas encore prises en charge)

| Source | Pour | Contre |
|---|---|---|
| **Home Assistant** | déjà là pour certains, sondes de la maison | tout le monde ne l'a pas, jeton à gérer |
| **Script maison** | minimal | à maintenir soi-même |

Modifier les fichiers de Proxmox pour ajouter les températures à son API est déconseillé : chaque
mise à jour efface le correctif.
