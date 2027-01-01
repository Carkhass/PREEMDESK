# PREEMDESK

> *a preem dashboard for your homelab, choom.*

🌐 **[preemdesk.com](https://preemdesk.com)** · 🇬🇧 **English** · 🇫🇷 [Lire en français](README.fr.md)

A **cyberpunk / synthwave** dashboard for your homelab or home server, built to be genuinely eye-catching, wired to the
real live state of your self-hosted services, and modular from end to end. Your entire configuration lives in a single
YAML file that the web UI can also edit visually while preserving your comments.

![Main desk](docs/captures/desk.png)

## Why Preemdesk

Not just another grid of links. Five ideas in a single container:

- **Distinct visual identity**: five built-in themes + custom accent, OLED/CRT/retro or custom-image backgrounds, glass
  or holographic cards, optional Web Audio HUD sounds, and a **Light Mode** that stops motion on low-power devices
  without stopping live data.
- **Causal observability, not blinking LEDs**: live graphs, measured throughput along network paths, event log, live
  cameras, now playing, **root-cause outage correlation** (*"gluetun down, 3 services affected"*), and an automatic
  **Black Box** flight recorder that freezes pre-outage metrics, container exit codes, redacted logs and 7-day config
  diffs on every alert.
- **Actionable alerts, uptime & reports**: stalled torrents, overheating CPUs, failed TLS renewals, expiring VPN keys
  or domains, degraded RAID/ZFS pools. One outage triggers one alert—not ten—sent to Discord, Telegram, ntfy, Gotify,
  Pushover, Slack, Matrix, Apprise or a webhook even with the browser closed, plus 1-year uptime history, periodic
  reports, an incoming events webhook (`POST /api/events`) and Prometheus `/metrics`.
- **Visual editing, single YAML source of truth**: place, drag, resize and lock cards per desk and screen size, or use
  the zero-scroll **PULSE** (`POULS`) desk with its live biomonitor—full view or stripped down to just the biomonitor
  and Services. Every UI edit rewrites `preemdesk.yaml` while keeping comments, and secrets stay in `.env`.
- **Privacy-first AI Assistant & MCP (optional)**: read-only diagnostics with reversible pseudonymization (`HOST-1`,
  `DOMAIN-1`, `.env` scrubbing), daily token cap, in-app chat, outbound Telegram/Discord bots, a local Streamable HTTP
  MCP server (`/mcp`) for Claude Code, Gemini CLI, VS Code or Cursor, and a dedicated 2 GB local model
  (`preemdesk-assistant-3b`) for CPU-only homelabs.

![PULSE view with live Biomonitor and incident correlation](docs/captures/pulse.png)
▶ **[Watch the official trailer on YouTube](https://youtu.be/R-wee9CA6yA)** — PULSE biomonitor, PCB topology, visual grid editor, multi-tab in-app browser & Black Box in action.

Prefer a calm, clutter-free launcher? Hide the dock, tabs and side rail to keep only the live **Biomonitor** and
**Services**:

![Minimal PULSE view with Biomonitor and Services only](docs/captures/pulse-minimal.png)

## Highlights

The full list (100+ features) is documented in [docs/guide.en.md](docs/guide.en.md). What you can do:

**Setup & discovery.** Create your admin password on first boot via a one-time log code, add and test APIs from
`/settings` (secrets in `.env`), **import `docker-compose.yml`** (Traefik and `preemdesk.*` labels included) or
Homepage (`services.yaml` / `bookmarks.yaml`), or run an on-demand **LAN scan**. Every YAML write is backed up, and the
built-in editor provides autocompletion and inline docs (plus JSON Schema for VS Code).

**Daily use.** Switch desks by keyboard or swipe, search services/bookmarks/web (`/` or `Ctrl+K`), open services in a
persistent multi-tab in-app browser, run `?kiosk=1` on a wall display (rotation, night sleep, OLED shift) or build
**LCD rack panels** (`/panels` → `/panel/<id>`). Full English & French UI, installable as a PWA.

Click the grid icon in the top-right header to enter **Edit Mode**: drag cards to move them (neighbors shift
automatically), pull any edge or corner to resize, lock or remove cards, or add new ones from the Library before saving
back to `preemdesk.yaml`:

![Visual grid edit mode: moving and resizing cards](docs/captures/edition.gif)

**Hosts, storage & hardware.** Monitor hypervisors and NAS hosts (Proxmox clusters, Incus/LXD, XCP-ng, Unraid, TrueNAS,
Linux probes…) with per-core CPU views, RAM matrix, SMART health and 1-year history; inspect live Docker container logs
and image updates; unify Proxmox and external backups (Backrest, Kopia, Borgmatic, Duplicati); track Syncthing and
MinIO/Garage S3; control **IP KVM** hosts (PiKVM, JetKVM, NanoKVM) with **confirmed ATX power actions**; monitor **3D
printers** (Bambu Lab, Klipper, OctoPrint); and track UPS plus live **Energy** wattage and electricity cost.

**Network & topology.** Measure TCP latency/jitter/loss and run LibreSpeed tests with zero install; monitor routers
(Freebox, OPNsense, pfSense, MikroTik, UniFi…), SNMP switches, CrowdSec bans, Tailscale/Headscale/WireGuard (`wg-easy`
v13–v14), HTTPS certificates and **RDAP domain** expiry. Explore animated PCB **Flow** with measured throughput, 3D
Holo & **2D Plan Topology**, and a **Local Network** map with wired ports, Wi-Fi constellations, **Wake-on-LAN** and
**SVG/PNG export with anonymization**.

![3D Topology and animated Flow](docs/captures/reseau.png)

**Media, home & tools.** Unified Now Playing across Plex, Jellyfin, Emby, Silo, Navidrome and Audiobookshelf; *arr calendars,
downloads and Seerr requests; live Frigate cameras (go2rtc MSE, 24h timeline, PTZ); Home Assistant summary and
per-entity alerts; CI & automation pipelines (GitLab CI, Woodpecker, n8n); Ollama/Open WebUI VRAM monitor; generic JSON
API card, embedded web pages, Obsidian-compatible Markdown notes, bookmarks, weather and RSS/Miniflux/FreshRSS ticker.

## Try the Demo (10 seconds, no trace)

```sh
docker run --rm -p 3000:3000 -e ORIGIN=http://localhost:3000 ghcr.io/carkhass/preemdesk:latest
```

Open `http://localhost:3000` and click **EXPLORE INTERACTIVE DEMO** (or go straight to `http://localhost:3000/?demo=1`):
a full layout on simulated data, nothing to configure. `Ctrl+C` stops and removes the container. The demo is only
available while no source or service is configured.

## Quick Start (Docker)

The image is stateless: configuration, secrets, notes, wallpapers and history live in `/data`.

```sh
docker run -d --name preemdesk -p 3000:3000 -v preemdesk_data:/data -e ORIGIN=http://localhost:3000 ghcr.io/carkhass/preemdesk:latest
```

Or with **Docker Compose** (Portainer, Dockge, Compose stack):

```yaml
services:
  preemdesk:
    image: ghcr.io/carkhass/preemdesk:latest
    container_name: preemdesk
    restart: unless-stopped
    ports:
      - '3000:3000'
    environment:
      ORIGIN: http://localhost:3000 # or https://desk.example.org behind a reverse proxy
      # TZ: Europe/Paris
      # PREEMDESK_AUTH_PASSWORD: '' # optional page-level password if exposed outside LAN
    volumes:
      - preemdesk_data:/data
      # Or a host bind mount (UID 1000: mkdir -p data && sudo chown -R 1000:1000 data):
      # - ./data:/data

volumes:
  preemdesk_data:
```

Open `http://localhost:3000`, grab the one-time setup code from `docker logs preemdesk`, create your admin password at
`/settings` and add your first API. Behind a reverse proxy, set `ORIGIN` to your public URL. See
[docker-compose.yml](docker-compose.yml), [docs/guide.en.md](docs/guide.en.md#installing-with-docker) and
[docs/probes.en.md](docs/probes.en.md) for container networking, socket proxies, secrets and host probes.

Releases publish multi-arch images (`linux/amd64` and `linux/arm64` for Raspberry Pi 4/5): `0.14` follows the newest
`0.14.x` release, `latest` is the newest release, and `edge` follows pushes to `main` (`linux/amd64`) and may break. Use
**Watch › Custom › Releases** on GitHub for release notifications.

## Supported Sources (86)

All configurable from **Settings › API**:

| Domain | Sources |
|---|---|
| Infrastructure | Proxmox, Proxmox Backup Server, Unraid, TrueNAS, Synology DSM, Incus / LXD, XCP-ng (Xen Orchestra), Node Exporter, Sensors (Node Exporter), Glances, Beszel, Portainer, Docker, What's Up Docker, Cup, Scrutiny, Uptime Kuma, Gatus, Zabbix, PiKVM, JetKVM / NanoKVM, Backrest (Restic), Kopia, Borgmatic, Duplicati, Syncthing, MinIO / Garage S3 |
| Media | Plex, Tautulli, Jellyfin, Emby, Silo, Navidrome, Audiobookshelf, Sonarr, Radarr, Lidarr, Prowlarr, Seerr (Overseerr, Jellyseerr), qBittorrent, Transmission, Deluge, SABnzbd, NZBGet, Immich, Nextcloud, Paperless-ngx |
| Network | Cloudflare, Tailscale, Headscale, WireGuard (`wg-easy` v13–v14), Freebox, OPNsense, pfSense, MikroTik (RouterOS), UniFi, OpenWrt, SNMP (switches), AdGuard Home, Pi-hole, Technitium DNS, Caddy, Nginx Proxy Manager, Traefik, CrowdSec, Speedtest Tracker, MySpeed |
| Home | Home Assistant, Frigate, NUT, apcupsd, Shelly, Open-Meteo, Bambu Lab, Klipper (Moonraker), OctoPrint |
| Tools | GitLab CI, Woodpecker CI, n8n, Ollama / Open WebUI, Wikipedia facts, picture galleries (Wallhaven, NASA, folder, Immich), Miniflux, FreshRSS, iCal calendars, any JSON API, OpenAI / Anthropic LLMs |

Multiple instances of the same service are supported via custom names (`pve-garage: { kind: proxmox, … }`). To add an
integration, see [docs/sources.en.md](docs/sources.en.md).

### Beta Testing — Sources Needing Real-World Feedback

These integrations were built from API docs and unit tests without confirmed real-hardware testing yet. Feedback is
welcome via the
[Beta Service Report template](https://github.com/Carkhass/PREEMDESK/issues/new?template=beta_service_report.yml):

- **Infrastructure**: Proxmox Backup Server (PBS), TrueNAS, Synology DSM, Incus / LXD, XCP-ng (Xen Orchestra), Beszel,
  Docker (direct socket / socket proxy), What's Up Docker (WUD), Cup, Scrutiny, Uptime Kuma, Gatus, Zabbix, PiKVM,
  JetKVM / NanoKVM, Borgmatic, Duplicati, MinIO (Garage S3 tested in lab)
- **Media**: Jellyfin, Emby, Navidrome, Transmission, Deluge, SABnzbd, NZBGet, Immich, Nextcloud, Paperless-ngx
- **Network**: Tailscale, Headscale, WireGuard (`wg-easy` v13–v14), OPNsense (line, VPN & services), pfSense, MikroTik
  (RouterOS), UniFi OS, OpenWrt, SNMP (Cisco, Omada, MikroTik), Nginx Proxy Manager, Traefik, CrowdSec, Speedtest
  Tracker, MySpeed
- **Home**: apcupsd (UPS), Shelly, Bambu Lab, Klipper (Moonraker), OctoPrint
- **Tools**: GitLab CI, Woodpecker CI, n8n, Ollama / Open WebUI, Miniflux, FreshRSS, iCal calendars, direct Anthropic
  API (`format: anthropic`)

## Security

- **No API keys ever leave the server.** All upstream APIs are polled server-side; read-only tokens are recommended.
- **Two zones (`lan` vs `outside`).** On your LAN, everything is available; from outside (Cloudflare or non-LAN IP),
  Preemdesk becomes display-only—no settings, shell, writes, cameras or notes unless explicitly enabled. Unknown visits
  fail closed to `outside`.
- **Two distinct locks.** Page access (`PREEMDESK_AUTH_PASSWORD` / `PREEMDESK_AUTH_PASSWORD_HASH` or auth proxy header
  like Cloudflare Access / Authelia / Authentik) is separate from the admin password (settings, shell, logs, AI). On
  shared LANs, `auth.edit: admin` also locks layout, notes and alert mutes.
- **Admin actions & terminal.** Interactive terminal requires the admin password on every unlock, auto-locks on idle,
  and can be removed with `PREEMDESK_TERMINAL=off`. Hardware actions (Wake-on-LAN, KVM ATX pulses with two-step
  confirmation) stay disabled unless `PREEMDESK_ACTIONS=1` is set.

If exposed outside your LAN, always protect Preemdesk with authentication—zones are defense-in-depth, not a replacement
for login. See [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

## Development & Contributing

Built with SvelteKit, Svelte 5 (runes), Tailwind CSS v4, JavaScript + JSDoc, and `node:test`.

```sh
npm install
npm run dev
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

## License

[AGPL-3.0-or-later](LICENSE).
