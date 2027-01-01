# Preemdesk Guide

🇬🇧 **English** · 🇫🇷 [Lire en français](guide.md)

Complete reference for Preemdesk's features, Docker deployment, security model, and configuration.

## Practical Features

Things Preemdesk does out of the box—or that are worth knowing about.

### Getting Started & Configuration

- **First boot.** Without an admin password yet, `/settings` walks you through creating one using the one-time code from
  the container logs (`docker logs preemdesk`). One admin password covers Settings and the Terminal, stored as an scrypt
  hash in `.env`. Change it anytime under **Settings › ADMIN**.
- **Demo.** On a blank install, **EXPLORE INTERACTIVE DEMO** (or `/?demo=1`) opens a full layout on simulated data without
  touching `preemdesk.yaml`; **EXIT DEMO** returns to the welcome screen. It is no longer offered once a source or
  service is configured.
- **Single YAML config, hot-reloaded.** `preemdesk.yaml` is the single source of truth; UI edits rewrite it while
  preserving your comments.
- **Open pages follow updates.** After a new image, a tab left open reloads itself within seconds so it never keeps
  running the old code; it waits until you finish an edit, a settings preview or typing. A `/panel/<id>` reloads right
  away.
- **Guided YAML editor.** In **Settings › YAML**, hovering any key shows its role, valid values, and default;
  `Ctrl+Space` offers autocomplete; nothing is written while errors remain. If the file changes on disk while you edit,
  the editor warns you instead of overwriting—click **RELOAD** to pick up the disk version.
- **YAML editing in VS Code.** With the Red Hat YAML extension, adding
  `# yaml-language-server: $schema=http://<preemdesk>/preemdesk.schema.json` at the top of `preemdesk.yaml` gives you
  autocomplete, validation squiggles, and hover docs just like the built-in YAML tab.
- **Automatic YAML backups.** Before every write, the previous file is saved in `config/backups/` (last 20 edits + 1 per
  day for 14 days). **Settings › YAML** lists them: **RESTORE** loads a snapshot into the editor (nothing is written
  until **SAVE**), **DOWNLOAD** saves it locally, and **BACKUP** pins a named snapshot (e.g. *"before Network desk
  redesign"*) until you delete it. `.env` is never backed up.
- **Migrating from Homepage.** Go to **Settings › Services › IMPORT FROM HOMEPAGE**. Paste `services.yaml` (and
  optionally `bookmarks.yaml`); **ANALYZE** previews what will be imported, **IMPORT** writes it. Homepage widgets with
  a Preemdesk integration (Sonarr, Radarr, Proxmox, qBittorrent, AdGuard, Pi-hole 6, Tautulli, Plex, Jellyfin, Emby,
  Transmission, Deluge, SABnzbd, NZBGet, Technitium, What's Up Docker, Portainer, Frigate, Cloudflare…) become live API
  sources with their keys stored in `.env`. Keys referencing Homepage env vars (`{{HOMEPAGE_VAR_…}}`) are listed under
  "manual follow-up". Existing entries are never overwritten.
- **TEST a source** before saving it in **Settings › API**.
- **The Proxmox token.** Datacenter › Permissions › API Tokens › Add: Proxmox shows the token ID
  (`preemdesk@pve!dash`) and its secret once. The Token field joins them with an `=`: `preemdesk@pve!dash=8f3c…`. The
  realm is `pve` for a user created in Proxmox, `pam` for a Linux account. Give the user the PVEAuditor role on `/`,
  and the token too if "Privilege Separation" is ticked. Proxmox uses a self-signed certificate: tick "Accept
  self-signed certificate".
- **Already-added sources.** In **Settings › API**, **+ ADD AN API** groups sources alphabetically with their logos and
  marks already-configured ones with `✓ added`. Typing filters by name and `Enter` picks the first match.
- **Services without YAML.** **Settings › Services › + ADD A SERVICE** adds a tile (name, group, URL, optional ping
  target). When adding an API, a checkbox creates its service tile at the same time.
- **Removing an API and its tile together.** Deleting an API that has a matching tile in Services (or vice versa) offers
  **API AND TILE**, **API ONLY**, or **KEEP**.
- **Services with no published ports.** Poll a source or ping target by IP:port, reverse proxy URL, or Docker container
  name when Preemdesk shares its Docker network (`http://sonarr:8989`). Preemdesk matches the Docker host by hostname
  among Proxmox guests (see [Reaching Services by Container Name](#reaching-services-by-container-name)).
- **Docker without Portainer.** A `docker` source reads the Docker socket (read-only mount) or a socket proxy—providing
  the same containers, alerts, and throughput stats under `DOCKER`. Any container can declare its own tile via Docker
  labels (works with Portainer too): `preemdesk.name`, `preemdesk.href`, `preemdesk.group`, `preemdesk.ping` (URL or
  `false`), `preemdesk.mono`, and `preemdesk.metric`. A YAML tile of the same name takes precedence.
- **Intentionally stopped machines don't trigger noise.** Use `ignore` on a Portainer/Docker source to skip containers
  you stop on purpose, and `storages` on Proxmox to keep only the volumes you care about. In Topology, Alerts, or the
  Biomonitor drawer, you can mark a node/guest/service as intentionally switched off (grey instead of red) without
  touching YAML.

### Everyday Navigation

- **Multiple desks.** Switch with `←` / `→`, swipe gestures, or number keys `0`–`9` (`0` = the PULSE labels desk). The
  `+` button on the desk bar opens desk management (rename, reorder, delete with 2 clicks, or **+ NEW DESK**).
- **Direct desk URLs.** The URL tracks the active desk (`?desk=network`) so bookmarks and wall displays open straight to
  it.
- **Search.** Press `/` or `Ctrl+K` in the header: non-matching items dim out. `Enter` opens the first matching service
  or link; otherwise it searches the web using your chosen search engine (**Appearance › Web search**). Prefix with `?`
  (`?ssd prices`) to jump straight to web search. `Escape` clears, then closes.
- **Keyboard shortcuts.** `←` / `→` switch desks or tabs inside a tabbed card. In Edit mode: arrow keys move the
  selected card; `Shift + arrows` resize right/bottom edges; `Alt + Shift + arrows` resize left/top edges; `L` locks it;
  `Delete` removes it. Header blocks snap between guides with arrow keys (`Delete` resets auto placement). `Escape`
  cancels a card placement. Inside Notes, `Ctrl+Enter` saves.
- **Touch safety.** On touch screens, a first tap selects a card (highlighting its border) without accidentally opening
  links while scrolling.
- **Mobile card order, per desk.** On mobile, Edit mode opens a reorderable list (`↑` / `↓`, **SAVE**). On desktop, the
  phone icon in the `+` desk menu edits the same mobile order for each desk without altering desktop layouts.
- **Faded & scrolling long text.** Overflowing labels fade out cleanly and scroll on hover (or keyboard focus / touch)
  with a brief pause at each end.
- **Card titles open the service.** Clicking the title of a single-source card opens its web UI in a new tab.
- **Multi-tab persistent in-app browser.** Enable **"Open services inside the page"** in Appearance settings: clicking a
  service opens it in a multi-tab browser (up to 6 live tabs) below the header. **— MINIMIZE** (or `Escape` / clicking
  outside) collapses it into a persistent bottom-right dock across all desks and PULSE without losing your session;
  **CLOSE** (or closing the last tab) plays the CRT-off shutdown animation. Preemdesk verifies each HTTPS certificate
  server-side first: self-signed, expired, or mismatched certs open in a regular browser tab instead (add a custom CA
  via `NODE_EXTRA_CA_CERTS`). See [Opening Services Inside the Page](#opening-services-inside-the-page).
- **Greeting.** On load, a time-of-day greeting (`GOOD EVENING, CHOOM`, `NIGHT OWL`, etc.) briefly replaces the title;
  customize the name with `greetingName` or disable under **Appearance › Greeting on load**.
- **Installable PWA.** Install Preemdesk from Chrome/Edge ("Install Preemdesk") or iOS ("Add to Home Screen") to run it
  in its own app window with its icon.
- **Kiosk / wall display mode.** `?kiosk=1` hides the header, ticker, and card controls. Optional query params:
  - `rotate=60`: cycle desks every 60 s (min 10 s; pauses on touch or in Edit mode),
  - `shift=1`: subtle pixel shift every 2 minutes to prevent OLED burn-in,
  - `sleep=23-7` (or `23:30-6:45`): black screen during night hours (tap wakes for 5 min).
  - Example: `/?kiosk=1&desk=network&rotate=60&shift=1&sleep=23-7`.
- **LCD Panels / mini-screens (`/panels` and `/panel/<id>`).** Dedicated glanceable telemetry layouts for 2U rack
  bars (`1280×400`), 8.8" wide bars (`1920×480`), 5"/7" touch displays (`800×480`), or square displays (`480×480`).
  Open **Settings › `LCD PANELS →`** (`/panels`) to pick a screen size, live-preview at exact scale, customize each
  tile (notched or neon bars, ring gauges, CPU oscilloscope/heartbeat/peaks, RAM matrix/level, condensed switch),
  configure a fixed page or multiple pages (auto-rotate + `‹` / `›` edge buttons + full-screen critical alert
  takeover), and point your mini-display browser to `/panel/<id>` (see “A Panel on a Mini-Screen”).
- **URL appearance overrides.** `?theme=cyan&background=crt` (any `appearance` key) overrides styling for a specific
  screen or bookmark without modifying YAML.

### Arranging Cards & PULSE View

- **Labels desk (`PULSE`).** A desk declared with `labels: {}` aggregates cards from all your other desks into one
  zero-scroll view (`0` key):
  - *Left probe dock*: a unified single-column panel with welded **HOST** / **CATEGORY** tabs and internal groups (solo
    hosts grouped under `MACHINES`). Every probe shows its value and gauge; activity rows appear only when active. When
    the biomonitor is enabled, the dock avoids duplicating alerts.
  - *Right stage & tabs*: views (`SERVICES` + `ALERTS` + `TERMINAL` by default) weld onto the top of the active card.
    Click **`+`** (or **STAGE → Tabs** in the gear menu) to add any configured compatible card directly—without having
    to place it on another desk first. The right-hand Home rail is customizable via **STAGE → Home** (Notes, Links,
    Weather, UPS, Speed, Calendar, AI…). Clicking any probe opens its card in `◆ CARDS` (`◇ PIN` keeps it pinned);
    `Escape` returns to Home.
  - *Biomonitor & Incident Drawer*: above the tabs, the live ECG summarizes state (`NOMINAL`, `OPERATIONAL`, or
    `DEGRADED`) with a pulse tied to your busiest host's CPU (40–180 bpm; amber on warning, flatline red on outage). `▾`
    smoothly unfolds a floating per-host trace drawer (up to 6) without shifting the stage below, and **HISTORY** opens
    history and Black Box directly. On outage, the Incident Drawer opens with the causal dependency chain (host → guest
    → impacted services) and collapses downstream alerts into one root cause (*"gluetun down, 3 services affected"*,
    recognizing `network_mode: service:…`, all `depends_on` entries, hidden env/log mentions, shared storage mounts when
    two or more containers fail together, and upstream routes from Traefik, NPM, or a read-only `Caddyfile`).
- **Card Library & Edit Mode.** Entering Edit mode on desktop puts desk tabs and live viewport resolution (pixels &
  grid cells) in the top bar and docks **LIBRARY** on the right by default. Cards are organized into **collapsible
  categories** (collapsed by default with counts, auto-expanded while searching), with descriptions and green badges
  showing which desks already host each card. Leaving `/settings` or `/panels` returns to your last visited desk (or
  PULSE).
- **Grid rulers & locks.** Edge rulers count grid cells from center (`0`) for alignment. The padlock next to a card's
  `×` (or `L` key) locks its position and size so neighbors never push it.
- **Per-screen layouts.** Edit mode saves layouts per screen size; other screens pick the closest layout and scale it.
- **Header alignment & top/bottom placement.** In Edit mode, drag the logo, desk bar, search, and clock horizontally to
  snap to card edges, or toggle **HEADER TOP / BOTTOM** (moving `NET//FEED` to the opposite edge).
- **Tabbed cards.** Stack multiple cards into one slot via **+ TABS** in Edit mode; the active tab is remembered.
- **Multi-instance cards.** Multiple hypervisors or NASes get separate cards—click the source name in the title to
  choose. A source another card on the desk already shows stays listed as “already on this desk” and can't be picked.
- **Card placement rule.** A **single-source** card (Containers, UPS, Weather, Router, Home, API…) can be placed
  **once per source, per desk**: without `sources:`, it reads the first declared source, and the library offers a
  separate entry for every remaining source not yet on that desk. A **multi-source** card (Counters, Network, Calendar,
  Releases, Now Playing, Speed, Services, Alerts, Flow…) can be placed **once per desk** and aggregates its sources
  automatically. Four exceptions: **Hypervisor**, **Guests**, and **Storage** merge several sources into one card (tick
  them in the title; the card reloads once when the menu closes); **Cameras** stays available as long as you have more
  cameras than cards (each picks its own via **CAMERAS**); **Tabs** and **Web Page** can be placed as many times as you
  like. You can still place the same card on another desk (the library flags where it already lives), and **PULSE**
  shows each card only once.
- **Multi-source Hypervisor & Proxmox Cluster (Rack + Focus).** Tick 2 or more sources in the Hypervisor card title
  (Proxmox, Unraid, Glances, Node Exporter, TrueNAS, Synology, Beszel…) to switch into a condensed rack view with a
  summary bar (`ONLINE`, `AVG CPU`, `AVG RAM`, `MAX TEMP`), notched CPU/RAM bars, click-to-expand Focus details (RAM
  GB, load, guests, disks, network, `TOP ▸`, HA), custom drag/arrow ordering (**ORDER**, `options.order`), and a
  **Declare off / Power on** toggle for offline hosts. Proxmox clusters (read-only via `PVEAuditor`) are automatically
  grouped into their own plinth showing quorum/votes, HA resources, and live migrations, separated from standalone hosts.
- **Guests from several hypervisors.** In the Guests card title, the source name opens checkboxes: each ticked
  hypervisor joins the list, its guests under its name. An unreachable one shows as OFFLINE; the others stay.
- **Storage from several hosts.** Same in the Storage card: each ticked source (Proxmox, Unraid, NAS…) gets its own
  plinth with its volumes and disks, laid out side by side when the card is wide.
- **Per-card visibility & refresh rate.** Hovering a card title reveals its gear icon: toggle sub-blocks (`options.hide`)
  (Counters, which has no title, keeps it in its corner: one tile per number, plus the details under them) or set a custom polling interval (2 s to 1 h, clamped to what the source allows). **Refresh rate: eco** slows all
  other cards 3× for low-power devices.

### Appearance

- **Language.** **Settings › Language**: `FRANÇAIS` or `ENGLISH` writes `locale` to YAML and reloads the entire UI,
  alerts, logs, units, dates, and notifications.
- **Ambiance presets.** Top of Settings: **CALM**, **STANDARD**, **KIOSK** adjust motion, effects, and greeting in one
  click without touching colors or cards. Save up to two custom presets (`ambiances:` in YAML).
- **Full visual customization.** Five themes (`jaune`, `cyan`, `rose`, `signature`, `synthwave`) + **Custom** accent
  (with contrast validation), backgrounds (`oled`, `crt`, `neon`, `retro`, `custom` wallpaper), frosted glass or
  holographic cards, two frame styles (`simple` or `bezel` Double Bezel), five card title styles (`classic`, `placed`,
  `straddle`, `engraved`, and `tab` 45° tab), opacity, border color/thickness, scanlines, glow, segmented or neon
  gauges, interface scale (80–130%), and optional **Interface sounds** (Web Audio HUD sound design, off by default). An
  **About** section at the bottom of Settings displays version, runtime info, a **COPY SYSTEM INFO** button for bug
  reports, and project links.
- **Custom CSS.** Drop a `config/custom.css` file (`/data/custom.css` in Docker) to override styles—hot-reloaded on
  change. Key CSS variables: `--acc`, `--sec`, `--font-display`, `--font-mono`, `--color-label`.
- **Wallpapers.** Choosing background `image` shows five built-in wallpapers plus any custom ones uploaded via `+`.
- **Light Mode.** Disables motion and slows camera polling 3× without stopping live telemetry.

### Alerts, Black Box, Reports & AI

- **Per-service severity.** Set `critical`, `warning`, or `info` per service in YAML.
- **One outage, one alert.** A down service groups its source's alerts into a single row at the highest severity.
- **Mute.** Click the bell on any alert—or **MUTE ▾** for all—for 30 min, 1 h, 4 h, or until tomorrow 8 AM (persisted
  in `mute.json`, suppresses banners and notifications).
- **Maintenance windows.** Declare `maintenance:` in YAML (one-off `from`/`to` or recurring `days`/`hours`): covered
  services don't penalize uptime and stay quiet in grey.
- **Uptime & history.** Click **HISTORY** on the Alerts card for 24 h / 7 d / 30 d / 1 y uptime timelines per service
  and Proxmox guest (polled every 30 s even with the browser closed, stored in `history/`).
  Unmonitored services and services deliberately switched off contribute no uptime samples. An outage
  counts after 20 s without an answer, confirmed by a second check: one missed check or a slow service never draws a red
  bar. Short confirmed outages remain visible even on longer timelines.
- **Periodic reports.** **HISTORY › REPORTS** shows the current period so far plus past periods (weekly, monthly,
  quarterly, semiannual, yearly—configured under **Settings › Alerts › Reports**). At 9 AM on Monday / the 1st, the
  completed report is sent to your notification destinations, optionally commented on by the AI assistant.
- **Automatic AI diagnosis.** Enable **Settings › Alerts › AI diagnosis** (`assistant.diagnose`): any critical root-cause
  outage lasting over 10 minutes receives a concise AI diagnosis (max 3/day, saved in Black Box and sent to
  notifications).
- **Black Box flight recorder.** On every alert (even with the browser closed), Preemdesk snapshots the causal chain,
  1 hour of prior metrics, container state (exit code, OOM, restarts, image), redacted logs, and 7-day config/image
  diffs—then appends recovery data. ~20 common failure signatures are recognized locally without AI. **COPY DIAGNOSTIC**
  copies a pseudonymized, secret-scrubbed summary to your clipboard.
- **Optional AI Assistant (in-app, Telegram, Discord).** Add any OpenAI-compatible or Anthropic model under
  **Settings › API › AI Model** (OpenRouter, Gemini, Ollama, `llama.cpp`, Anthropic…). Read-only diagnostics with
  reversible pseudonymization (`HOST-1`, `DOMAIN-1`, `.env` scrubbing), daily token cap (`assistant.budget`, tracked by
  the **AI** card), persistent conversation journal (`≡ JOURNAL`), and outbound Telegram/Discord bots (zero inbound
  ports).
  - *Dedicated local model (`preemdesk-assistant-3b`, CPU-friendly)*: a compact 2 GiB bilingual EN/FR model (`Q4_K_M`,
    Apache 2.0, fine-tuned from `Ministral-3-3B` for Black Box triage and Preemdesk's 17 tools) is published on
    [Hugging Face (`Carkhass/preemdesk-assistant-3b-GGUF`)](https://huggingface.co/Carkhass/preemdesk-assistant-3b-GGUF).
    Runs without a GPU on any AVX2 mini-PC with ≥ 4 GiB free RAM (~15–25 s per diagnosis on an Intel i5-10500T):
    - **Ollama**: `ollama run hf.co/Carkhass/preemdesk-assistant-3b-GGUF:Q4_K_M`
    - **`llama.cpp`** (recommended on 4–6 GiB RAM—always cap `--cache-ram`, since the 8 GiB default can evict the
      model on small containers): `llama-server -hf Carkhass/preemdesk-assistant-3b-GGUF:Q4_K_M --alias preemdesk-assistant-3b --host 0.0.0.0 --port 8080 --api-key-file /etc/llama-server/api.key --threads 4 --ctx-size 8192 --parallel 1 --cache-type-k q8_0 --cache-type-v q8_0 --cache-ram 256 --temp 0.15 --flash-attn on`
      (a ready-to-use `docker-compose.yml` and `Modelfile` are included in the Hugging Face repo).
- **Local MCP Server (`/mcp`).** Under **Settings › ADMIN › ASSISTANT//MCP › CREATE TOKEN**, generate a Bearer token
  to connect local Streamable HTTP MCP clients (Claude Code, Gemini CLI, VS Code, Cursor, LM Studio…). Read-only,
  LAN-only, secrets scrubbed at every level (`facts`, `logs`, `all`), disabled by `PREEMDESK_READONLY`.
- **Zabbix.** One or more `kind: zabbix` sources (JSON-RPC `api_jsonrpc.php`, Bearer token or Zabbix 6.0 fallback) feed
  active problems into Alerts (filterable by minimum severity, maintenance, and acknowledgments) with direct links to
  `tr_events.php` and `zabbix.problems` tile metrics.
- **Notifications.** Outbound alerts to Discord, Telegram, ntfy, Gotify, or a JSON webhook, with optional `remind`
  interval and `quiet` hours—configurable from **Settings › API & Services › NOTIFICATIONS** (see
  [Notifications](#notifications)).

### Services, Hosts, Network, Media, Cameras & Tools

- **Services card.** Live status matrix (color-coded by manager), automatic themed logos (`icon:` to override), **S**
  (compact list) and **L** (uniform tiles) sizes in the card gear, clickable section headers, `↻` instant re-ping (LAN
  only), `ping: false` for occasional services, and custom drag ordering.
- **Filter by group.** Choose a group at the top of the Services card to show its tiles. Custom and imported
  groups get buttons too. On a phone, scroll the row sideways. Select the same group again or choose **ALL**
  to clear the filter.
- **Hosts, Storage & Containers.** Proxmox, Unraid, TrueNAS, Synology DSM, **Incus / LXD**, **XCP-ng (Xen Orchestra)**, Linux via Node Exporter (`docs/probes.en.md`),
  Glances (with live `TOP`), and Beszel. CPU ring/heartbeat/oscilloscope/ridgeline views, RAM matrix, 5-min temperature
  means, multi-source Storage with 4 views (**Bars**, **Donut**, **Bays**, **Columns**) and **SMART** hover tooltips on
  both volumes and physical disks (Proxmox, Unraid, Synology, Scrutiny), unified Proxmox/PBS & external backups (**Backrest/Restic**, **Kopia**, **Borgmatic**, **Duplicati**), **Files & Sync** (**Syncthing**, **MinIO / Garage S3**), Docker/Portainer
  containers (with live per-container `LOGS`, LAN + admin session, secrets redacted), WUD/Cup image updates, **Automations & CI** (**GitLab CI**, **Woodpecker CI**, **n8n**), local GPU/VRAM inference (**Ollama / Open WebUI** in the AI card), **IP // KVM** (**PiKVM**, **JetKVM / NanoKVM**, admin ATX actions, each confirmed by a second button), **3D Printing** (**Bambu Lab** LAN MQTT 8883, **Klipper / Moonraker**, **OctoPrint**), and NUT /
  apcupsd UPS with 1-year history.
- **Network.** Zero-install TCP latency/jitter/loss monitoring, built-in LibreSpeed test (or Speedtest Tracker /
  MySpeed), per-interface traffic graphs, Freebox/OPNsense/pfSense/MikroTik/UniFi/OpenWrt router metrics (+ WAN IP), Cloudflare Tunnel + DNS filters
  (AdGuard, Pi-hole, Technitium), automatic HTTPS certificate + RDAP domain expiry checks (`domains:`, Caddy, NPM, Traefik), Uptime Kuma /
  Gatus, CrowdSec bans, Tailscale / Headscale / WireGuard (`wgeasy`: wg-easy 13 or 14, not v15, whose API changed) peers, interactive 3D PCB **Topology** (left/right-drag orbit,
  wheel & `− / % / +` zoom, named floor zones, clickable `DATA` card, **`2D PLAN`**: network on top, one block per host with its guests inside, storage and LAN; the card shows a lighter version, fullscreen the whole plan; Docker containers are logos inside their machine, named on hover or with Tab then the arrow keys; a thick link carries its cable speed, a thin one was not read; with wheel or pinch zoom under the pointer. **`EXPORT`**, next to the tabs and on **LOCAL NETWORK**, always gives the whole diagram as standalone SVG / 2× PNG; **Anonymize** replaces names, addresses, VM numbers, volumes, services and hand-written text, and keeps roles, states and measures), and 45° PCB **Flow** with collapsible macro
  hosts and per-host service zoom. Each declared Proxmox gets its own plate in Topology; a second one's guests carry its
  source name (`pve-garage/205`).
- **Local network.** The LOCAL NETWORK card draws each device where it plugs in: one wire per port of the box or of an
  SNMP switch, coloured by speed, and one star per Wi-Fi access point, where a dot drifts away from the centre as its
  signal weakens. The FILTERS button, left of OFFLINE, opens checkboxes for
  Connection (Wired, Wi-Fi) and Device types, plus SHOW ALL—saved in this browser only, never in YAML, and applied to
  exports as well. Whenever a device is hidden, the button lights up and shows how many ("FILTERS · 3"); kiosk mode
  ignores these filters. A click opens the details: state, port or access point, signal, throughput. A class too crowded for the
  space folds into a numbered dot that UNFOLD opens. Several devices behind one port (an unmanaged switch) share a
  numbered pad, which keeps the port's throughput: unfolded when there is room, a click folds
  or unfolds it. The OFFLINE toggle adds a list of offline devices on the left, each opening its details.
  A click on a Wi-Fi access point enlarges it to show its devices better; a click on empty space (or Escape) deselects. Filter counts are online devices, unless offline
  ones are shown.
- **Naming LAN devices (`devices:`).** Declare friendly names and optional categories (`phone`, `computer`, `server`,
  `media`, `console`, `home`, `network`, `other`) by MAC address under `devices:` in YAML; they apply across the Router
  card, LOCAL NETWORK, and Wake-on-LAN.
- **Waking a device (Wake-on-LAN).** With `PREEMDESK_ACTIONS=1`, tick allowed wired devices under **Settings › ADMIN MODE**
  to wake them from the admin panel or their LOCAL NETWORK detail pane (see [Waking a Device](#waking-a-device)).
- **Media & Cameras.** Unified Now Playing (Plex/Tautulli, Jellyfin, Emby, Silo, Navidrome, Audiobookshelf),
  Downloads (qBittorrent, Transmission, Deluge, SABnzbd, NZBGet), Prowlarr indexers, Sonarr/Radarr/Lidarr + iCal calendar (14 d or
  monthly view), Seerr requests, Immich/Nextcloud/Paperless counters, and live Frigate cameras (go2rtc MSE + 24 h event
  timeline + replay clips + optional ONVIF PTZ).
- **Connecting Silo.** Use Silo's own address (`http://<host>:8090`, or `http://silo:8080` by container name), not its port
  for Jellyfin apps, and an API key limited to the `admin:monitor:read` scope. A paused stream whose device went away can
  stay listed for up to 30 min: Silo itself keeps it open.
- **Home, News, Notes & Generic Cards.** Home Assistant summary + per-entity 24 h curves and alert thresholds, Open-Meteo
  weather, **Culture** (Wikipedia's “Did you know” and “on this day”, source `facts`), **Gallery** (Wallhaven, NASA's
  picture of the day with its text, a folder, or Immich, source `gallery`; its gear switches gallery, Wallhaven and NASA always
  included; hover holds the card, folder and Immich photos
  stay on the local network), Bookmarks (`LINKS`), `NET//FEED` ticker (RSS/Atom, Miniflux, FreshRSS, plus built-in bilingual FR/EN
  `choom.txt` cyberpunk phrases or your own custom file), Markdown **Notes** (Obsidian-vault compatible, see
  [Mounting an Obsidian Vault](#mounting-an-obsidian-vault)), embedded
  **Web Page** card, and generic JSON **API** card (visual field picker, alert rules, templates for Gitea/Forgejo,
  Bazarr, Healthchecks, Syncthing).
- **GitHub (`GIT` card).** Add a `github` source (`api.github.com`) with your `owner/name` repository list and an
  optional read-only fine-grained PAT in `.env` (`GITHUB_TOKEN`): `Metadata`, `Contents`, `Actions`, and
  `Pull requests` permissions (plus optional “Administration: read” for 14-day traffic; without it, traffic hides
  cleanly). With 2 or more visible repositories, wide and narrow cards open on an overview first (`AUTO`: **Tiles** for
  2–6 repos, **Table** with a “Needs attention” banner for 7+; switchable via `AUTO / TILES / TABLE / DETAIL` in the
  card gear, saved to `options.view`, with view-specific toggleable blocks). Clicking or pressing Enter on a repo opens
  its detail inside the same card with a click-anchored “← ALL REPOS” return button (`Esc` returns and restores focus).
  Detail view puts repository identity and commit activity top-left, measures real DOM line heights in `rem`, shows the
  latest stable release (or latest pre-release labelled “pre-release”, never drafts) and each workflow run’s commit/PR
  title. 12-week overview activity is staggered 1×/h (2 repos every 4 s on initial load with a token); with a token, PR
  conflicts for the 3 most recent open PRs per repo are checked every 15 min in the overview (“conflicts not verified”
  tooltip without a token or beyond 3 PRs); traffic, PR details (5 most recent) and per-PR runs are fetched only for the
  opened repo, refreshed at the card's cadence. Without a token (60 req/h), polling stays at or under 48 req/h including
  activity (pausing activity before commits or `main` CI if budget is tight). On outside visits
  (`zone=outside`), private or unknown-visibility repositories never leave the server, trigger zero extra reads, and
  traffic is always omitted.

### Security & Access

- **No API keys ever reach the browser.** All upstream polling runs server-side.
- **Page access.** Protect the page with `PREEMDESK_AUTH_PASSWORD`, an auth-proxy header (Cloudflare Access, Authelia,
  Authentik), or both—for `outside` only or `all` (see [Page Access](#page-access)).
- **Zones (`lan` vs `outside`).** Full control on LAN; strict display-only from outside (see
  [Zones](#zones-local-network-and-outside)). Preview with `?zone=outside` / `?zone=lan`.
- **Admin mode.** One unlock (using the admin password, from **Settings › ADMIN MODE**, the Terminal, or the AI
  assistant bubble) opens the shell, the AI assistant, and Wake-on-LAN for that browser only. The **ADMIN** badge in the
  header shows when it is active and lets you lock everything at once (**LOCK**); it also locks automatically after
  15 min of inactivity.
- **Interactive Terminal.** Live log stream by default; **UNLOCK** opens a container shell with one-click SSH buttons
  for known hosts (admin password required every unlock, auto-locks after 15 min idle, LAN only, removable via
  `PREEMDESK_TERMINAL=off`). See [The Terminal](#the-terminal).

---

## Installing with Docker

The image contains nothing specific to your homelab. All persistent state lives in `/data`:

| Inside `/data` | Purpose |
|---|---|
| `preemdesk.yaml` | Main configuration. Created blank on first boot (**PULSE** and an empty **DESK**, no sample data); every key is documented in `config/preemdesk.example.yaml` |
| `.env` | Secrets: API keys and password hashes |
| `notes/` | Markdown notes for the Notes card (or a custom `notes.dir`) |
| `wallpapers/` | Custom wallpapers uploaded from Settings |
| `history/` | 1-year telemetry history, periodic reports, and Black Box incident snapshots (`incidents/`) |
| `home/` | Terminal shell home directory: SSH keys, `known_hosts`, shell history |

`/data` must be writable by container UID `1000`: `chown -R 1000:1000 data`.

Four image tags are published: exact versions like `0.9.4`, minor tracks like `0.9` (latest patch), `latest` (newest
release) and `edge` (every push to `main`, may break). Releases are multi-arch (`linux/amd64` and `linux/arm64` for
Raspberry Pi 4/5); `edge` is `linux/amd64` only. A pre-release like `0.10.0-beta.1` moves neither `0.10` nor `latest`.

On startup, container logs print the running version/commit, config path, and source count. Browser errors are also
forwarded as `[navigateur] …` (without full URLs or card data) to simplify bug reports.

Behind Caddy, `encode zstd gzip` compresses responses for mobile/external visits (Preemdesk does not compress itself).

### Reaching Services by Container Name

Behind a reverse proxy, containers don't need published host ports. Attach Preemdesk to their Docker network and use
container names + internal ports (`url: http://sonarr:8989`, `ping: http://seerr:5055`, or `http://gluetun:9696` for
VPN-routed services).

- Keep a public `href` (`href: https://sonarr.example.org`) so browser clicks work.
- Preemdesk matches the Docker host by hostname among Proxmox guests; IP:port addresses and container names can be
  mixed freely.

### Mounting an Obsidian Vault

No Obsidian container or API is needed: the Notes card reads and writes plain Markdown (`.md`) files directly. Mount
your vault directory into the container (or add `:ro` for read-only display):

```yaml
services:
  preemdesk:
    volumes:
      - ./data:/data
      - /path/to/your/vault:/data/obsidian
```

Then point `notes.dir` to it in `preemdesk.yaml` (relative paths are resolved from `preemdesk.yaml`'s folder; default is
`notes/`). Each Notes card selects its own file (defaults to `notes.md`; subfolders are supported):

```yaml
notes:
  dir: /data/obsidian
```

To display `Projects/Homelab.md` in a Notes card, set `file: Projects/Homelab.md` in its options.

- **Permissions:** the container runs as `node` (UID/GID `1000`). To edit notes from Preemdesk, UID `1000` must be able
  to write to the mounted directory.
- **Sync:** if your vault lives on a desktop or phone, sync the mounted folder on the server using Syncthing, Git,
  Nextcloud, or Obsidian Sync.
- **Scope:** only `.md` files referenced by a Notes card (plus `notes.md`) are read or written; the rest of your vault
  is untouched, and symlinks pointing outside the folder are rejected. Notes are capped at 200,000 characters.
- **Compatibility & safety:** YAML frontmatter (`---`) is hidden on display, `[[Page]]` and `[[Page|alias]]` wikilinks
  render cleanly, and `- [ ]` checkboxes toggle in place. Saves are written atomically through a hidden temporary file
  (`.name.tmp`) ignored by Obsidian and sync tools; if the file changed in Obsidian meanwhile, Preemdesk warns you
  before overwriting.

### Opening Services Inside the Page

Both the multi-tab in-app browser and the Web Page card load services in an `<iframe>`, so the upstream service must
allow embedding from Preemdesk's origin. With Caddy:

```
(iframe) {
	header_down -X-Frame-Options
	header_down Content-Security-Policy "frame-ancestors 'self' https://preemdesk.example.org"
}

sonarr.example.org {
	reverse_proxy sonarr:8989 {
		import iframe
		# *arr apps redirect to HTTP login; rewrite to HTTPS so the iframe isn't blocked.
		header_down Location ^http:// https://
	}
}
```

- `frame-ancestors` must match the exact origin you open Preemdesk from.
- Services with strict full CSPs (e.g. Calibre-Web) can stay in a normal tab via `frame: false` on their tile.
- Home Assistant requires `use_x_frame_options: false` under `http:`. qBittorrent always opens in a new tab.
- Plain HTTP pages cannot embed inside an HTTPS Preemdesk page—keep HTTPS `href`s.

### Docker Without Portainer

The `docker` source reads containers directly from Docker:

- **Recommended: a read-only socket proxy**

  ```yaml
  socket-proxy:
    image: tecnativa/docker-socket-proxy
    environment: { CONTAINERS: 1, INFO: 1 }
    volumes: ['/var/run/docker.sock:/var/run/docker.sock:ro']
  ```

  Then declare `docker: { url: http://socket-proxy:2375 }` on the same Docker network.
- **Direct socket mount** (`/var/run/docker.sock:/var/run/docker.sock:ro`) with `group_add` matching the host socket
  GID (`stat -c %g /var/run/docker.sock`), then `docker: {}`. Note that `:ro` only prevents deleting the socket file—any
  process with socket access effectively controls Docker.

Containers can declare their own Services tile using Docker labels:

```yaml
labels:
  preemdesk.name: Sonarr
  preemdesk.href: https://sonarr.example.org
  preemdesk.group: Media
```

### Secrets: Container Environment Variables & `.env`

API keys live in `data/.env` and are written automatically with owner-only permissions when saved from **Settings ›
API**.

**Admin password.** One password protects Settings and the Terminal. On first boot, check `docker logs preemdesk` for
the one-time setup code, open `/settings` from LAN, and pick a password—Preemdesk stores only its `scrypt` hash in
`.env` (`PREEMDESK_PASSWORD_HASH`). You can also set `PREEMDESK_PASSWORD` directly as a container environment variable
(which takes precedence over the hash).

| Variable | Role |
|---|---|
| `PREEMDESK_PASSWORD` | Plaintext admin password (overrides `PREEMDESK_PASSWORD_HASH`; verified in-memory via `scrypt`). Omit on first boot to set via `/settings`. |
| `PREEMDESK_PASSWORD_HASH` | Scrypt hash written to `.env` by first-boot setup, **Settings › ADMIN**, or `npm run hash-password`. |
| `PREEMDESK_AUTH_PASSWORD_HASH` | Scrypt hash for the page-level password, written via **Settings › ADMIN** or generated with `npm run hash-password` (no `$`, Docker Compose & `*_FILE` safe). |
| `PREEMDESK_AUTH_PASSWORD` | Plaintext page-level password (overrides `_HASH`; verified in-memory via `scrypt`). Omit both to leave the page open (see [Page Access](#page-access)). |
| `PREEMDESK_READONLY=1` | Disables all UI writes and the interactive shell. |
| `PREEMDESK_ACTIONS=1` | Allows admin mode actions: waking up a device (Wake-on-LAN) ticked in Settings › ADMIN MODE (see [Waking a Device](#waking-a-device)). |
| `PREEMDESK_TERMINAL=off` | Removes the shell completely (Terminal card becomes a read-only live log). |
| `NAME_FILE=/run/secrets/name` | Reads `NAME` from a file (Docker secrets, Vault, SOPS) at startup—works for `PREEMDESK_PASSWORD_FILE` or any `${VAR}` in YAML. |
| `NODE_EXTRA_CA_CERTS=/data/ca.pem` | Trust a private CA so internal HTTPS services verify cleanly and embed in-page. |
| `PREEMDESK_CSP=off` | Disables CSP headers if an unavoidable proxy injects scripts (see [CSP](#csp-what-the-page-can-load)). |
| `TZ=Europe/Paris` | Timezone for container logs and quiet hours. The web UI always uses the browser's timezone. |

**Health & Prometheus metrics.**
- `/api/health` returns `{ status, uptime, config }` (`ok` or `degraded`), unauthenticated for Docker `HEALTHCHECK` and
  Uptime Kuma (version/commit shown on LAN only).
- `/metrics` exposes Prometheus gauges on LAN only (`preemdesk_service_up`, `preemdesk_service_latency_seconds`,
  `preemdesk_alerts`, `preemdesk_alerts_muted`, `preemdesk_config_errors`) from the widget cache without extra polling:

```yaml
# prometheus.yml
scrape_configs:
  - job_name: preemdesk
    static_configs:
      - targets: ['preemdesk:3000']
```

## A Panel on a Mini-Screen

A panel (`/panel/<id>`) runs in any full-screen browser. It refreshes its own data, follows YAML changes and rotates
its pages: all you need is a device that opens its address at startup. First set the panel's size to the screen's in
`/panels`.

### Raspberry Pi OS

The [Raspberry Pi kiosk tutorial](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/)
starts Chromium when the desktop opens, from `~/.config/labwc/autostart` (Raspberry Pi OS with desktop; Chromium needs
a Pi 3 or newer with 1 GB of RAM). One line, with your panel's address:

```sh
chromium http://preemdesk.example.org/panel/rack --kiosk --noerrdialogs --disable-infobars --no-first-run --enable-features=OverlayScrollbar --start-maximized &
```

- **Auto login:** this file is only read once the desktop is open. `sudo raspi-config` › System Options ›
  Boot / Auto Login › Desktop Autologin, then reboot.
- **Screen blanking:** `sudo raspi-config` › Display Options › Screen Blanking › No. Under labwc this may not always be
  enough: check that the screen stays on after an hour without touching it.
- **Keyring:** if Chromium asks for a keyring password at startup, a screen without a keyboard stays stuck. Adding
  `--password-store=basic` to the line usually avoids it.
- **Older guides:** the ones using `wayfire.ini` or the LXDE autostart no longer work; Raspberry Pi OS now runs labwc.
- **Portrait screens:** some wide screens start in portrait (Waveshare's 7.9", `400×1280`); rotate them in the Pi's
  display settings, or build a `400×1280` panel.

### FullPageOS and DietPi

- **[FullPageOS](https://github.com/guysoft/FullPageOS)** is a Raspberry Pi image (Pi 2 or newer) that shows a single
  web page full screen. Flash it with Raspberry Pi Imager, then write the panel's address in `fullpageos.txt` on the
  boot partition (`/boot/firmware/` on recent versions). Change the default `pi` user's password.
- **DietPi:** pick Chromium in `dietpi-autostart`, then the address in `dietpi-config` or in `/boot/dietpi.txt`
  (`SOFTWARE_CHROMIUM_AUTOSTART_URL`).

### Tablet

- **Android:** a kiosk app opens the address full screen and keeps you from leaving it. Fully Kiosk Browser is the
  most common; controlling it from Home Assistant needs its Fully Plus license.
- **iPad:** Guided Access (Settings › Accessibility › Guided Access, with a passcode) locks the iPad to Safari open on
  the panel; triple-click the side (or Home) button to start it. The address bar stays visible.

### Access

From the local network, a panel opens without a password. With `auth.zones: all` (see “Page Access”), sign in once
with a keyboard: the session lasts 30 days and a screen that stays on renews it by itself.

## Notifications

A background watcher checks alerts every minute (even with no browser open) and sends state changes (opened, escalated,
or resolved) to Discord, Telegram, ntfy, Gotify, or a JSON webhook. State is persisted in `notify-state.json` so
restarts never re-send active alerts.

Configure destinations in **Settings › API & Services › NOTIFICATIONS** (secrets are stored in `.env`, with a **SEND
TEST** button), or in YAML:

```yaml
notify:
  - { kind: discord, url: "${NOTIFY_DISCORD_URL}" }
  - { kind: telegram, token: "${NOTIFY_TELEGRAM_TOKEN}", chat: "123456789", min: critical }
```

| `kind` | Required fields |
|---|---|
| `discord` | `url`: channel webhook URL. |
| `telegram` | `token`: bot token (`@BotFather`); `chat`: chat ID. |
| `ntfy` | `url`: topic URL (`https://ntfy.sh/my-topic` or self-hosted); optional `token`. |
| `gotify` | `url`: server URL; `token`: app token. |
| `webhook` | `url`: receives a JSON `POST` (`opened`, `resolved`, `text`) for n8n / Home Assistant. |

Options per destination: `min: critical` (critical only), `remind: 6` (repeat ongoing alerts every 6 h, never muted
ones), and `quiet: 23-7` (hold non-critical alerts overnight and send a single summary at wake-up).

- **Alert button & effects** (ECG trace, red edges, beacon, sound…): a critical outage brings up a red button in the
  header, left of the magnifier (`! 1 PLEX`, `! 5 OUTAGES`, `→2` when the failure is on another desk, whose tab gets a
  diamond). It opens the list (`SEEN`, `MARK ALL`, `GO TO`) and closes it from the same spot, as does `Esc`. Nothing
  moves when it arrives. On mobile it shrinks to `! 1` and opens a bottom sheet. Settings panel, Alerts: TEST raises a
  fake incident with the effects previewed; SEEN stops it. `?alerttest=1` in the address does the same, e.g. on a wall
  screen. On a label desk (PULSE), the incident drawer already shows them: the button only appears when it is folded.
- `auth.zones`: `outside` (default—LAN displays stay frictionless) or `all`.
- `auth.edit`: `lan` (default) or `admin` (require an active `/settings` admin session even on LAN for layout, notes,
  mutes, wallpapers, and PTZ).

```yaml
auth:
  zones: outside
  header: Cf-Access-Authenticated-User-Email   # Cloudflare Access
zones:
  proxies: [10.0.0.5]                         # Caddy on its Docker network
```

## Zones: Local Network and Outside

Preemdesk inspects where every request originates:

- **From LAN (`lan`)**: full access (settings, terminal, edit mode, cameras, notes).
- **From outside (`outside`)**: strict display-only enforced server-side—no settings, no shell, no writes, no camera
  images, and no notes unless explicitly allowed. The header displays `· outside`.

Visits arriving via Cloudflare or non-private IPs are classified as `outside`. Unknown visits always fail closed to
`outside`.

```yaml
zones:
  lan: [192.168.1.0/24]      # restrict LAN (e.g. exclude guest VLAN)
  proxies: [172.16.0.0/12]   # trusted reverse proxies for X-Forwarded-For
  outside: [cameras]         # optional extras allowed from outside: cameras, notes
```

**Tailscale.** `100.64.0.0/10` (CGNAT) is not trusted as LAN by default. To treat your tailnet as local, keep the
default LAN ranges and append `100.64.0.0/10`.

Zones are defense-in-depth, not a replacement for login—always protect externally exposed instances with authentication.

## CSP: What the Page Can Load

Preemdesk sends a strict **Content Security Policy** allowing only its own scripts, same-origin API/WebSocket
connections, same-origin images (+ `logo`), and `http(s)` iframes for the in-app browser.

If a proxy or Cloudflare feature (Rocket Loader, Email Obfuscation, Web Analytics, Nginx `sub_filter`) injects scripts
that get blocked in the browser console (`F12`), disable that feature for Preemdesk's hostname. As a last resort, set
`PREEMDESK_CSP=off`.

## Waking a Device

1. Enable Wake-on-LAN on the target machine (BIOS and OS). It must be connected over Ethernet.
2. Set `PREEMDESK_ACTIONS=1` on Preemdesk and restart it.
3. Under **Settings › ADMIN MODE**, tick the devices allowed to be woken. They come from your router; without a router
   source, list their MAC addresses under `actions.wake.devices` in YAML.

**WAKE** asks for confirmation, then waits up to four minutes for the device to come back online. Every wake attempt is
recorded in the live log.

**In Docker**, Wake-on-LAN uses a broadcast packet that Docker's default bridge network drops: the packet appears sent
but never reaches the LAN. Run a tiny relay on the host network without changing Preemdesk's network mode:

```yaml
  wol-relay:
    image: alpine/socat
    network_mode: host
    restart: unless-stopped
    command: -T 2 UDP4-RECVFROM:9009,reuseaddr,fork UDP4-DATAGRAM:192.168.1.255:9,broadcast
```

```yaml
actions:
  wake:
    address: 192.168.1.20   # your Docker host
    port: 9009
```

`192.168.1.255` is your LAN broadcast address (`-T 2` closes each UDP relay worker after 2 s of inactivity). Preemdesk
running with `network_mode: host` or outside Docker does not need a relay.

## The Terminal

By default, the Terminal card streams live homelab events. Clicking **LOCKED → UNLOCK** prompts for the admin password,
opens admin mode (also available from Settings › ADMIN MODE and the assistant bubble; the ADMIN badge in the header locks
everything again) and a real shell inside the Preemdesk container (for that browser tab only; auto-locks after 15 min idle; LAN
only; removable via `PREEMDESK_TERMINAL=off`).

Known hosts (Proxmox, Docker host, Unraid) appear as one-click SSH buttons below the shell (pasting the command without
executing it). SSH keys (`ssh-keygen -t ed25519`), `known_hosts`, `~/.ssh/config`, and shell history live in
`data/home/` and survive container upgrades.
