# Host Probes (Temperatures, Linux Hosts, UPS & NAS)

🇬🇧 **English** · 🇫🇷 [Lire en français](sondes.md)

The Proxmox API does not expose hardware temperatures. Preemdesk reads them from a probe installed on the host and
declared in `config/preemdesk.yaml`. Without a probe, the `node` widget displays I/O wait and system disk usage instead.

## Recommended: Prometheus Node Exporter

Read-only, zero API keys, no changes to Proxmox, and unaffected by Proxmox upgrades.

```bash
apt-get install --no-install-recommends prometheus-node-exporter
```

`--no-install-recommends` skips optional collectors that temperatures don't need.

```yaml
providers:
  sensors:
    url: http://192.168.1.10:9100/metrics
```

That source only serves the first declared Proxmox node. With multiple nodes, install Node Exporter on each host and
set its URL directly on each Proxmox source (**Settings › API › Probes address**, or `sensors` in YAML):

```yaml
providers:
  pve-garage:
    kind: proxmox
    url: https://192.0.2.11:8006
    node: pve-02
    token: ${PVE_GARAGE_TOKEN}
    sensors: http://192.0.2.11:9100/metrics
```

Preemdesk reads `coretemp`, `k10temp`, and `zenpower` (CPU) as well as `nvme` and `drivetemp` (disks). From the same
response, it also reads per-core load (`node_cpu_seconds_total`, for the oscilloscope and ridgeline CPU views) and
kernel cache (`node_memory_Cached_bytes` and siblings, for the RAM matrix).

## Any Linux Host: the `node-exporter` Source

The same Node Exporter, installed on any Linux machine (a NAS, Raspberry Pi, or standalone server without Proxmox),
turns it into a full Preemdesk host: a **Hypervisor** card (per-core CPU, RAM, swap, network, temperatures when sensors
are present), a **Storage** card (every real filesystem), and a **Resources** row with 1-year history kept by Preemdesk.
Add it from **Settings › API (Node Exporter)**, or:

```yaml
providers:
  node-exporter: { url: http://192.0.2.50:9100/metrics }
  # Additional hosts use custom names:
  workshop: { kind: node-exporter, url: http://192.0.2.51:9100/metrics }
```

When running Node Exporter in a container, make sure it sees the host rather than the container: pass
`--path.rootfs=/host`, mount the host root read-only (`/:/host:ro,rslave`), and use `network_mode: host` and
`pid: host`. Otherwise, the Storage card shows container volumes and network stats only reflect container traffic.

Extra telemetry Preemdesk reads automatically when exposed (default collectors):

- **Disk health**: degraded or stopped software RAID (`mdadm`), non-`ONLINE` ZFS pools, or filesystems remounted
  read-only. The volume turns red on the Storage card and triggers a critical alert. SMART health is not exposed by Node
  Exporter itself (use Scrutiny or `smartctl_exporter`).
- **Disk wait** (PSI, Linux 4.20+): shown as `I/O wait` on the Hypervisor card and as the I/O curve in Resources.
- **Physical disk I/O** (read + write) and **CPU power draw** in watts (RAPL on recent Intel/AMD; in a container,
  `/sys/class/powercap` must be readable) in the Hypervisor card footer.

**Security:** metrics on port `9100` are readable without authentication by any machine that can reach it. Restrict port
`9100` to your LAN and never expose it to the Internet.

## Or Glances: Linux, Windows, macOS & Live `TOP`

Glances (`glances -w`, port `61208`, API v4 or v3) provides the same host telemetry—including on Windows and macOS—plus
live process listing: clicking **TOP ▸** next to the host name on its Hypervisor card opens a live process table sorted
by CPU or RAM, refreshed every 3 seconds (LAN only). Add it from **Settings › API (Glances)**, or:

```yaml
providers:
  glances: { url: http://192.0.2.60:61208 }
  # If protected with `glances -w --password`: login: "${GLANCES_LOGIN}" (user!password)
```

On Debian 13 and Proxmox VE 9 (`apt install glances`, Glances 4), the Debian package omits Glances' web UI assets:
without `--disable-webui`, it exits on startup (`static/public does not exist`). Preemdesk only needs the API. Create a
systemd unit, then run `systemctl daemon-reload && systemctl enable glances && systemctl restart glances` (`restart`
replaces the default package service bound to `127.0.0.1`):

```ini
# /etc/systemd/system/glances.service
[Unit]
Description=Glances (Web API)
After=network.target

[Service]
ExecStart=/usr/bin/glances -w --disable-webui
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

On a Proxmox host, `TOP` shows LXC processes (numeric UIDs `100000+`) and one row per VM (`kvm · VM 100`), not the
processes inside a VM (install Glances inside the VM for that). Glances itself uses noticeable CPU on hosts with
hundreds of processes; `TOP` only polls processes while the modal is open.

## UPS: NUT

The **UPS** card reads a NUT (Network UPS Tools) server: battery charge, runtime, load/watts, voltage, and AC vs battery
status. Power loss and low battery raise a critical alert.

- **Synology, QNAP, TrueNAS, OPNsense, pfSense**: NUT is built in. Enable the "Network UPS server" and allow the IP of
  the host running Preemdesk.
- **Debian, Proxmox** (`nut` package): in `/etc/nut/upsd.conf`, listen on the network and restart `nut-server`:

```
LISTEN 0.0.0.0 3493
```

```yaml
providers:
  nut:
    host: 192.168.1.10      # or 192.168.1.10:3493
    ups: eaton              # optional: name returned by `upsc -l`
```

Reading variables requires no credentials, and Preemdesk never sends commands to the UPS.

**Security:** any host that can reach port `3493` can read UPS variables. Restrict it to the Preemdesk host in your
firewall and never expose it to the Internet. If Preemdesk runs in Docker, allow the Docker host's IP.

## NAS: TrueNAS, Synology & OpenMediaVault

TrueNAS (SCALE / Community Edition 25.04+) and Synology (DSM 7) have native integrations under **Settings › API**. They
populate Hypervisor, Guests, Storage, and a Resources row with Preemdesk history. TrueNAS requires HTTPS (it revokes API
keys sent in plain HTTP) using a Read-only Admin key. DSM uses a dedicated account without 2FA (DSM restricts volume
status to administrators). OpenMediaVault is Debian underneath—install Glances or Node Exporter for the same telemetry.

## Other Options (Not Yet Supported)

| Source | Pros | Cons |
|---|---|---|
| **Home Assistant** | already deployed for many users, home sensors | not everyone runs it, extra token |
| **Custom script** | minimal | self-maintained |

Patching Proxmox's own files to expose temperatures in its API is discouraged: every Proxmox update overwrites the
patch.
