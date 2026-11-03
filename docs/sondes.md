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
(disque).

**Sécurité :** ces mesures sont lisibles sans mot de passe par toute machine qui atteint le
port 9100. Limite ce port au réseau local, et ne l'expose jamais sur Internet.

## Autres pistes (pas encore prises en charge)

| Source | Pour | Contre |
|---|---|---|
| **Glances** | beaucoup de mesures, interface web | plus lourd, service Python à maintenir |
| **Home Assistant** | déjà là pour certains, sondes de la maison | tout le monde ne l'a pas, jeton à gérer |
| **Script maison** | minimal | à maintenir soi-même |

Modifier les fichiers de Proxmox pour ajouter les températures à son API est déconseillé : chaque
mise à jour efface le correctif.
