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
Sans cela, la carte Stockage montre les disques du conteneur et le réseau, le sien.

**Sécurité :** ces mesures sont lisibles sans mot de passe par toute machine qui atteint le
port 9100. Limite ce port au réseau local, et ne l'expose jamais sur Internet.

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

## Autres pistes (pas encore prises en charge)

| Source | Pour | Contre |
|---|---|---|
| **Glances** | beaucoup de mesures, interface web | plus lourd, service Python à maintenir |
| **Home Assistant** | déjà là pour certains, sondes de la maison | tout le monde ne l'a pas, jeton à gérer |
| **Script maison** | minimal | à maintenir soi-même |

Modifier les fichiers de Proxmox pour ajouter les températures à son API est déconseillé : chaque
mise à jour efface le correctif.
