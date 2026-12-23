# PREEMDESK

> *a preem dashboard for your homelab, choom.*

🌐 **[preemdesk.com](https://preemdesk.com)** · 🇬🇧 **English** · 🇫🇷 [Lire en français](README.fr.md)

A **cyberpunk / synthwave** homelab dashboard built to be genuinely eye-catching, wired to the real live state of your
infrastructure, and modular from end to end. Your entire configuration lives in a single YAML file that the web UI can
also edit visually while preserving your comments.

![Main desk in demo mode](docs/captures/desk.png)

## Why Preemdesk

Not just another grid of links. Five ideas brought together in a single container:

- **Distinct visual identity**: five built-in themes + custom accent, OLED/CRT/retro or custom-image backgrounds, frosted
  glass or holographic cards, optional Web Audio HUD sound design, and a **Light Mode** that disables motion on
  low-power devices without stopping live data.
- **Causal observability, not blinking LEDs**: live graphs, measured throughput along real network paths, event log,
  live cameras, now playing, **root-cause outage correlation** (*"gluetun down, 3 services affected"*), and an automatic
  **Black Box** flight recorder that captures pre-outage metrics, container exit codes, redacted logs and 7-day config
  diffs on every alert.
- **Actionable alerts & reports**: stalled torrents, overheating CPUs, expiring Tailscale keys, failed TLS renewals,
  degraded RAID/ZFS pools. One outage triggers one alert—not ten—delivered to Discord, Telegram, ntfy, Gotify or a
  webhook even when the browser is closed, plus scheduled periodic reports.
- **Visual editing, single YAML source of truth**: place, drag, resize and lock cards on a grid board per desk and per
  screen size, or use the zero-scroll **PULSE** (`POULS`) labels desk with its live biomonitor. Every UI edit rewrites
  `preemdesk.yaml` while keeping your comments, and secrets stay in `.env`.
- **Privacy-first AI Assistant & MCP (optional)**: read-only diagnostics with reversible pseudonymization (`HOST-1`,
  `DOMAIN-1`, `.env` scrubbing), daily token cap, in-app chat, Telegram/Discord outbound bots (zero inbound ports), and
  a local Streamable HTTP MCP server (`/mcp`) for Claude Code, Gemini CLI, VS Code or Cursor.

![PULSE view with live Biomonitor](docs/captures/pulse.png)
▶ **[Watch the official trailer on YouTube](https://youtu.be/R-wee9CA6yA)** — PULSE biomonitor, PCB topology, visual grid editor, multi-tab in-app browser & Black Box in action.

## Highlights

The full list (~100 features) is documented in [docs/guide.en.md](docs/guide.en.md). Highlights:

**Setup & config.** On first boot, a clean welcome screen (no fake data) walks you to `/settings`, where you create your
admin password using a one-time code from the container logs. Add APIs and services from the UI—each tested before
saving, with secrets stored in `.env`. Your dashboard then only shows what you configured: **PULSE** fills itself from
your sources, and an empty **DESK 1** comes with a step-by-step guide to place your first card. Import existing `services.yaml` and `bookmarks.yaml` from Homepage. Every YAML write creates an
automatic backup, and the built-in YAML editor provides autocompletion and inline key docs (plus JSON Schema for VS Code).

**Daily use.** Switch between multiple desks with arrow keys or swipes; hit `/` or `Ctrl+K` to search services,
bookmarks or the web; open services in a persistent multi-tab in-app browser you can minimize to a bottom-right dock
without losing your session; run `?kiosk=1` on a wall display (desk rotation, night sleep, OLED burn-in shift). Full
**English & French** UI (`locale: en-GB` or `fr-FR`). Installable as a PWA.

**Hosts & storage.** Proxmox, Unraid, TrueNAS, Synology DSM, any Linux host via Node Exporter, Glances (with live
process `TOP`), or Beszel. Ring, heartbeat, per-core oscilloscope or ridgeline CPU views; RAM matrix; SMART disk health
& SSD wear; 1-year history recorded by Preemdesk when the source doesn't retain it; Docker containers, backups, image
updates (WUD / Cup), and UPS (NUT / apcupsd).

**Network.** Zero-install TCP latency, jitter and packet loss monitoring, built-in LibreSpeed test (or Speedtest
Tracker / MySpeed), router metrics (Freebox, OPNsense, UniFi OS, OpenWrt), automatic HTTPS certificate checks across
your services and reverse proxies, Uptime Kuma / Gatus, CrowdSec bans, Tailscale / Headscale. Animated **Flow** graph
with measured throughput and isometric PCB **Topology** showing outage impact.

![Topology and Flow](docs/captures/reseau.png)

**Media & home.** Unified Now Playing across Plex, Jellyfin, Emby, Navidrome and Audiobookshelf; *arr calendars &
releases; downloads (qBittorrent, Transmission, Deluge, SABnzbd, NZBGet); Seerr requests; live Frigate cameras (go2rtc
MSE + 24h event timeline + PTZ); Home Assistant summary and per-entity alert thresholds.

**Everything else.** Generic JSON **API** card (pick fields visually, add alert rules, templates for Gitea/Forgejo,
Bazarr, Healthchecks, Syncthing), embedded **Web Page** card (Grafana panels, status pages), Markdown **Notes**
(compatible with an Obsidian vault), bookmarks, weather (Open-Meteo), RSS/Atom & Miniflux/FreshRSS news ticker.

## Try the Demo (10 seconds, no trace)

```sh
docker run --rm -p 3000:3000 -e ORIGIN=http://localhost:3000 ghcr.io/carkhass/preemdesk:latest
```

Open `http://localhost:3000` and click **EXPLORE INTERACTIVE DEMO** (or go straight to `http://localhost:3000/?demo=1`):
a full layout on simulated data, nothing to configure. `Ctrl+C` stops and removes the container. The demo is only
available while no source or service is configured.

## Quick Start (Docker)

The image is completely stateless: configuration, secrets, notes, wallpapers and history live in `/data`.

```sh
docker run -d --name preemdesk -p 3000:3000 -v preemdesk_data:/data -e ORIGIN=http://localhost:3000 ghcr.io/carkhass/preemdesk:latest
```

Or with **Docker Compose** (Portainer, Dockge, Compose stack), also with a named volume:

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
      # Or use a host bind mount (requires UID 1000 ownership: mkdir -p data && sudo chown -R 1000:1000 data):
      # - ./data:/data

volumes:
  preemdesk_data:
```

Open `http://localhost:3000`: the welcome screen guides you through setup. Check `docker logs preemdesk` for the
one-time setup code, create your admin password at `/settings`, then add your first API. The interactive demo stays
one click away until you save your first source or service.

Behind a reverse proxy, set `ORIGIN` to your public URL (`https://desk.example.org`). See the commented
[docker-compose.yml](docker-compose.yml) and [docs/guide.en.md](docs/guide.en.md#installing-with-docker) for Docker
networking, socket proxy, secrets (`*_FILE`), and host probes ([docs/probes.en.md](docs/probes.en.md)).

Releases publish multi-arch images (`linux/amd64` and `linux/arm64` for Raspberry Pi 4/5): `0.12` follows the newest
`0.12.x` release, `latest` is the newest release. `edge` follows every push to `main` (`linux/amd64`) and may break. To hear about new versions, use
**Watch › Custom › Releases** on GitHub.

## Supported Sources (62)

All configurable from **Settings › API**:

| Domain | Sources |
|---|---|
| Infrastructure | Proxmox, Proxmox Backup Server, Unraid, TrueNAS, Synology DSM, Node Exporter, Glances, Beszel, Portainer, Docker, What's Up Docker, Cup, Scrutiny, Uptime Kuma, Gatus, Zabbix |
| Media | Plex, Tautulli, Jellyfin, Emby, Navidrome, Audiobookshelf, Sonarr, Radarr, Lidarr, Prowlarr, Seerr (Overseerr, Jellyseerr), qBittorrent, Transmission, Deluge, SABnzbd, NZBGet, Immich, Nextcloud, Paperless-ngx |
| Network | Cloudflare, Tailscale, Headscale, Freebox, OPNsense, UniFi, OpenWrt, SNMP (switches), AdGuard Home, Pi-hole, Technitium DNS, Caddy, Nginx Proxy Manager, Traefik, CrowdSec, Speedtest Tracker, MySpeed |
| Home | Home Assistant, Frigate, NUT, apcupsd, Open-Meteo |
| Tools | Wikipedia facts, picture galleries (Wallhaven, NASA, folder, Immich), Miniflux, FreshRSS, iCal calendars, any JSON API, OpenAI / Anthropic LLMs |

Multiple instances of the same service are supported via custom names (`pve-garage: { kind: proxmox, … }`). To add a
new integration, see [docs/sources.en.md](docs/sources.en.md).

### Beta Testing — Sources Needing Real-World Feedback

The following integrations were built from official API docs and unit tests, but haven't been run on real hardware yet.
If you run any of them, please share a quick report using the
[Beta Service Report template](https://github.com/Carkhass/PREEMDESK/issues/new?template=beta_service_report.yml):

- **Infrastructure**: Proxmox Backup Server (PBS), TrueNAS, Synology DSM, Beszel, Docker (direct socket / socket proxy),
  What's Up Docker (WUD), Cup, Scrutiny, Uptime Kuma, Gatus, Zabbix
- **Media**: Jellyfin, Emby, Navidrome, Transmission, Deluge, SABnzbd, NZBGet, Immich, Nextcloud, Paperless-ngx
- **Network**: Tailscale, Headscale, OPNsense (line, VPN & services), UniFi OS, OpenWrt, SNMP (Cisco, Omada, MikroTik),
  Nginx Proxy Manager, Traefik, CrowdSec, Speedtest Tracker, MySpeed
- **Home**: apcupsd (UPS)
- **Tools**: Miniflux, FreshRSS, iCal calendars, direct Anthropic API (`format: anthropic`)

## Security

- **No API keys ever leave the server.** All upstream APIs are polled server-side; read-only tokens are recommended
  everywhere supported.
- **Two zones (`lan` vs `outside`).** On your local network, everything is available; from outside (Cloudflare or
  non-LAN IP), Preemdesk automatically becomes display-only—no settings, no shell, no writes, no cameras or notes unless
  explicitly enabled. Unknown visits fail closed to `outside`.
- **Two distinct locks.** Page access (`PREEMDESK_AUTH_PASSWORD` or auth proxy header like Cloudflare Access / Authelia
  / Authentik) stays separate from the admin password (settings, shell, logs, AI). On shared LANs, `auth.edit: admin`
  also locks layout, notes and alert mutes behind the admin session.
- **Interactive terminal** requires the admin password on every unlock, auto-locks on idle, and can be completely
  disabled with `PREEMDESK_TERMINAL=off`.

If exposed outside your local network, always protect Preemdesk with authentication—zones are defense-in-depth, not a
replacement for login. See [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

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
