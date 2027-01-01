/**
 * English documentation for YAML configuration keys (mirrors `DOCS` in `key-docs.js`).
 * @type {Record<string, string>}
 */
export const DOCS_EN = {
	title: 'Dashboard title, shown in the header and browser tab.',
	logo: 'Image replacing the PREEMDESK logo: an http(s) URL, or a file path in static/.',
	locale:
		'Instance language in BCP 47 format: fr-FR (default) or en-GB, also selectable in the settings panel (Language). UI, alerts, logs, outgoing notifications, dates and numbers follow (en-US uses 12-hour time); unsupported languages fall back to French.',
	appearance:
		'Appearance and effects. The appearance panel writes here; omitted keys use their default values.',
	ambiances:
		'Custom ambiances (up to 2): saved from the settings panel (AMBIANCE, when showing CUSTOM), appearing as preset buttons.',
	'ambiances.*.name':
		'Button label, up to 16 characters: defaults to CUSTOM 1 on save, editable here (e.g. EVENING).',
	'ambiances.*.values':
		'Settings saved by this ambiance: the same keys as a preset (motion, effects, glow, comets, ticker, greeting), documented under appearance.',
	reports:
		'Reports sent to notifications at 9:00: weekly (Mondays), monthly, quarterly, semiannual, yearly (1st of the following month). Multiple allowed; [] disables sending; default is monthly. Editable in settings (Alerts › Reports); past reports are readable in HISTORY › REPORTS.',
	'appearance.theme':
		'Interface color theme: jaune, cyan, rose, signature (gradient), synthwave, or perso (custom accent color, see accent).',
	'appearance.accent':
		'Custom theme accent color, #rrggbb. Must be bright enough to read on cards (4.5:1 contrast on black, like the five built-in themes): too-dark shades are rejected. Default: #e86bff.',
	'appearance.second':
		'Custom theme secondary color, #rrggbb, as bright as accent: theme gradients transition from accent to it. Empty (default): the highest-contrast built-in color.',
	'appearance.background':
		'Page background: oled (black), crt, neon, retro (sun and mountains), or custom (a built-in or uploaded image, see wallpaper). logo (removed) behaves like retro.',
	'appearance.wallpaper':
		'Custom background image: a built-in wallpaper (circuit, synthetic, mesh, city-bokeh, cybercity-bokeh), or an image uploaded via the appearance panel into config/wallpapers/. Empty: none.',
	'appearance.horizon': 'Removed: the retro background now only shows its mountains. Accepted, no effect.',
	'appearance.cards': 'Card material: holo (holographic sheen) or glass (frosted glass).',
	'appearance.cardOpacity':
		'Card opacity, in %. 100: fully opaque. On glass cards, blur stays visible almost to 100%. Below 85, labels drop below 4.5:1 contrast over the retro sun.',
	'appearance.cardEdgeColor':
		'Card border color: line (subtle grey, default), accent (primary theme color, like the Settings panel) or second (secondary theme color).',
	'appearance.cardEdge':
		'Card border thickness, from 1 to 4 px (default: 1). Settings panels always keep a thin border.',
	'appearance.cardFrame':
		'Card frame style: simple (default) or bezel (double bezel: subtle inner hairline and accent corner brackets on both chamfers).',
	'appearance.cardTitle':
		'Card titles: classic (solid tag, default), placed (two plates, the name then the source), straddle (those plates sitting on the top border), engraved (text set into the border) or tab (chamfered folder tab built into the top edge). Except with classic, the time of the last reading is set into the bottom border.',
	'appearance.scanlines': 'CRT-style scanlines intensity, in %. 0: none.',
	'appearance.glowLevel': 'Neon glow intensity, in %.',
	'appearance.scale': 'Overall interface scale, in %.',
	'appearance.artifacts': 'Frequency of visual artifacts around the logo, in %.',
	'appearance.logoGlitch': 'Frequency of logo glitch bursts, in %.',
	'appearance.titleSeconds':
		'The title and badge alternate in the header: duration of the title, in seconds.',
	'appearance.badgeSeconds': 'Duration of the badge, in seconds. 0: title stays permanently.',
	'appearance.decodeMs': 'Title decode animation duration, in milliseconds. 0: appears instantly.',
	'appearance.tickerSpeed':
		'NET//FEED ticker pace: how long each item stays before the next. normal: 6s plus extra for long titles (max 15s); slow: 1.6x longer; fast: 0.6x.',
	'appearance.cometSpeed':
		'Speed of comets on the Resources card: slow, normal or fast; off disables them.',
	'appearance.trafficRange':
		'Time range of Resources card graphs: 1h, 12h, 24h, 1w (week), 1m (month), 1y (year).',
	'appearance.terminalHide':
		'Hidden sources in the terminal log, comma-separated without spaces (e.g. ping,frigate).',
	'appearance.serviceSort':
		'Services card sorting: status (alerts first), config (YAML order), name, or custom (see serviceOrder).',
	'appearance.refreshRate':
		'Refresh rate for cards without their own refresh setting: fast (2x faster), normal, or eco (3x slower). Defaults: Hypervisor 5s; Guests, Now Playing, Router & UPS 10s; Services 30s; Storage 60s; Counters 5m; Weather 15m; Calendar 30m. Hover a card title to see its rate, or override it via the card gear (refresh).',
	'appearance.showRefresh':
		'Always show each card’s refresh rate next to its title (↻ 5s) instead of on hover only. Default: false.',
	'appearance.cpuView':
		'Default CPU view for Hypervisor cards: ring, beat (heartbeat), scope (per-core oscilloscope) or ridges (per-core ridgeline). Per-core views use Node Exporter or Unraid (otherwise total CPU). Overridable per card via its gear icon (options.cpu).',
	'appearance.ramView':
		'Default RAM view for Hypervisor cards: ring (default), level (last-hour level vs. host total) or matrix (cells grouped by owner: guests, host, kernel cache, free; cache comes from Node Exporter, guests from Proxmox; Unraid provides system, cache and free). Overridable per card via its gear icon (options.ram).',
	'appearance.metricStyle':
		'Hypervisor secondary metrics as bars or charts (last hour, one sample per minute). Overridable per card via its gear icon (options.metrics).',
	'appearance.gaugeStyle': 'Segmented gauges (segments) or neon bars (neon).',
	'appearance.effects':
		'permanent: effects always active. state: calm logo while no incident is active.',
	'appearance.ticker':
		'NET//FEED ticker at the bottom of the screen: one item at a time, from configured feeds or homelab events.',
	'appearance.lightMode':
		'Light mode for low-power devices: motion stops while data keeps updating; anomalies blink; camera snapshots refresh 3x less often.',
	'appearance.animations':
		'Interface animations. The OS “reduce motion” accessibility setting takes precedence.',
	'appearance.glitches': 'Logo and heading glitch effects.',
	'appearance.glow': 'Neon glow around UI elements.',
	'appearance.nodeStacked':
		'true: on Hypervisor cards, stack CPU and RAM vertically at full width (ideal for beat, scope, ridges, level and matrix). false (default): side by side when the card is wide enough. Overridable per card (options.stacked).',
	'appearance.headerWeather':
		'true: show weather (icon and temperature) on the date line under the clock. Requires a weather source. Default: false.',
	'appearance.greeting':
		'true (default): on page load, a time-of-day greeting (“GOOD EVENING, CHOOM”, “LATE NIGHT, CHOOM?”…) replaces the title for a few seconds before restoring the header. false: show title immediately. Disabled in edit and kiosk modes.',
	'appearance.greetingName':
		'Name used in the greeting (“GOOD EVENING, ALEX”), up to 24 characters. Empty (default): choom.',
	'appearance.netrunner':
		'Handle shown after “netrunner:” below the header title, up to 24 characters. Empty (default): choom.',
	'appearance.webSearch':
		'Pressing Enter in the header search when no service or link matches opens this search engine in a new tab. Prefix with ? to jump straight to web search. off (default) | duckduckgo | google | qwant | startpage | brave.',
	'appearance.smallCards':
		'true: in edit mode, a card can shrink to its type minimum and scroll internally. false (default): cards stay tall enough to fit their content and grow automatically if needed.',
	'appearance.frameLinks':
		'Open service links inside a lightbox overlay without leaving the dashboard. Services with rejected certificates (self-signed, expired) still open in a new tab. Default: false.',
	'appearance.servicesXl': 'Legacy setting (replaced by serviceSize: lg).',
	'appearance.serviceSize':
		'Tile size on the Services card: sm (single-line register, default) or lg (2-row tiles, plus a taller matrix on the home of the label view; md accepted as alias).',
	'appearance.serviceGroupBy':
		'true (default): group Services by manager (Proxmox, Portainer, other). false: single flat list or grid.',
	'appearance.serviceCompactPods':
		'true (default): display unlinked containers and guests (unless down) as compact chips inside each section. false: show them as S-height rows.',
	'appearance.serviceUsage':
		'true: show container CPU and RAM usage on Services tiles and chips. false (default).',
	'appearance.serviceUsageBar':
		'true (default): show the 2px CPU load bar on Services tiles when serviceUsage is enabled. false: numbers only.',
	'appearance.dotSize':
		'Global size of status indicator dots: sm (8 px), md (10 px, default) or lg (12 px).',
	'appearance.serviceLogos':
		'true (default): show themed service logos in Services, Flow, Guests, Links and settings, and as a hologram on hover in Topology. Matched by name or URL; icon overrides it on a tile. Narrow rows fall back to text only.',
	'appearance.cameras': 'Camera images. false: the Cameras card displays nothing.',
	'appearance.alertEcg':
		'Critical alert: ECG trace below the header (omitted on a Labels desk, which uses its biomonitor unless disabled).',
	'appearance.alertEdges': 'Critical alert: screen edges glow red.',
	'appearance.alertBeacon': 'Critical alert: rotating warning beacon beams.',
	'appearance.alertBreach': 'Critical alert: targeting reticle, scan sweep and breach fragments.',
	'appearance.alertSlow': 'Critical alert: animations run at half speed.',
	'appearance.alertSound':
		'Critical alert: play a beep when triggered (browsers require a prior click on the page).',
	'appearance.uiSound':
		'Subtle tactile HUD sounds on interface actions (switching desks, tabs, edit mode, AI replies). Off by default.',
	'appearance.logoStyle': 'Legacy logo background setting, removed: no effect, can be deleted.',

	providers:
		'Data sources polled by the server. A source name is either a service kind (proxmox, sonarr…) or a custom name with kind to declare multiple instances. Write secrets as ${VAR_NAME} and store values in .env.',
	'providers.*.kind':
		'Service kind for this source: optional when named after the service, required for custom names (e.g. pve-garage: { kind: proxmox, … }).',
	notes: 'Where Markdown note files live—plain .md files with no lock-in.',
	alerts:
		'Global alert thresholds for the whole dashboard, regardless of which card displays them. Supersedes legacy Alerts card options.',
	'alerts.stalledTorrentDays':
		'Flag a torrent stalled for more than N days, from 1 to 365. Default: 30.',
	'alerts.backupDays':
		'Flag a host as overdue when its latest backup is older than N days (1 to 365, default: 8—weekly backup plus one day margin).',
	'alerts.diskPercent':
		'Flag a disk fuller than this percentage (1 to 100, default: 90). Unraid array data disks only alert at diskCriticalPercent, while overall array free space is tracked.',
	'alerts.cpuTemp':
		'CPU temperature (°C) that triggers a node alert if sustained for cpuTempMinutes. 40 to 120, default: 85 (above brief turbo spikes).',
	'alerts.cpuTempMinutes':
		'How many minutes temperature must stay at or above cpuTemp before alerting, from 0 (immediate) to 60. Default: 2.',
	'alerts.cpuTempClear':
		'Temperature alert clears only below this threshold (°C), lower than cpuTemp to prevent flapping. Default: 75.',
	'alerts.diskCriticalPercent':
		'Disk usage % above which the alert escalates to critical (must exceed diskPercent). Default: 97.',
	'notes.dir':
		'Folder containing notes. Mounting an Obsidian vault into the container shares notes between both. Relative paths resolve from the config folder. Default: notes.',
	'providers.*.url':
		'Source URL with http:// or https:// and port: IP:port, reverse proxy URL, or Docker container name on Preemdesk’s network (http://sonarr:8989). If using a container name, add a public href for links.',
	'providers.*.key': 'API key, referenced via ${VAR_NAME} in .env.',
	'providers.*.login': 'Credentials in user!password format, referenced via ${VAR_NAME} in .env.',
	'providers.*.insecure':
		'true: accept a self-signed certificate. Its web UI always opens in a new tab rather than embedded, preserving page security.',
	'providers.*.href':
		'URL opened when clicking the card title, if different from the server-side url (public hostname, UI port). Defaults to url.',
	'providers.*.severity':
		'Alert severity for this source: critical (ALERT tab), warning (Alerts card) or info (log only, does not turn PULSE or LCD panels into alerts; default for gallery, facts and weather). Legacy French values critique and alerte are still accepted.',

	zones:
		'Controls where a visit comes from. On the local network everything is allowed; from outside (Cloudflare or non-LAN IP), Preemdesk is display-only (no terminal, settings or writes). Unknown visits default to outside. Use ?zone=outside to preview and ?zone=lan to return.',
	'zones.lan':
		'Local network CIDR ranges (e.g. 192.168.1.0/24). Replaces defaults (private ranges + loopback). Tailscale (100.64.0.0/10) is excluded by default because other networks share it—add it explicitly if needed. Restrict this to keep guest VLANs outside.',
	'zones.proxies':
		'Trusted proxies whose X-Forwarded-For header is accepted (e.g. Caddy on its Docker network). Default: private ranges. Once declared, connections from those proxies without X-Forwarded-For are treated as outside (useful with Docker Desktop or rootless Docker).',
	'zones.outside':
		'Extra features visible from outside in addition to the dashboard: cameras (camera images), notes. Default: none.',

	auth: 'Page access control: a password (PREEMDESK_AUTH_PASSWORD_HASH scrypt hash or PREEMDESK_AUTH_PASSWORD), an auth-proxy header (header), or both. If neither is set, the page stays open. Signing in does not alter zone permissions.',
	'auth.zones':
		'Who must sign in: outside (default, external visits only; local network stays open) or all (everyone, including LAN).',
	'auth.edit':
		'Who can edit the dashboard on the local network (layout, appearance, notes, alert mutes, wallpapers, PTZ): lan (default, anyone on LAN) or admin (requires an active admin session from /settings).',
	'auth.header':
		'Header where an auth proxy passes the signed-in user: Cf-Access-Authenticated-User-Email (Cloudflare Access), Remote-User (Authelia), X-authentik-username (Authentik). Accepted only from a trusted proxy listed in zones.proxies.',

	assistant:
		'AI assistant: read-only homelab context (src/lib/assistant). Uses the first configured llm source (Settings › API, AI Model); replies in-app (header AI button, Black Box ASK AI) from LAN with admin password, and via Telegram or Discord if enabled in notify.',
	'assistant.level':
		'Data shared with the AI model: facts (default: status, metrics, snapshots without logs), logs (adds redacted container logs), all (real hostnames/IPs, for a local model). Addresses, domains and emails are pseudonymized (HOST-1…) unless set to all; .env secrets are never sent. Changing level resets conversations.',
	'assistant.budget':
		'Daily token cap (sent + received) for the assistant model (default: 200000, min: 1000). Once reached, the assistant pauses until midnight server time (TZ). Persisted in history/assistant-usage.json across restarts.',
	'assistant.diagnose':
		'Automatic diagnosis (true, default: false; Settings › Alerts › AI Diagnosis): a root-cause critical outage still active after 10 minutes triggers one AI call (max 3/day, counted in budget). Saved in the Black Box snapshot and sent to notifications; muted alerts are skipped.',
	'assistant.persona':
		'Assistant tone/personality: normal (default, concise and neutral), netrunner (light cyberpunk slang while staying clear and technical), or custom (freeform style set in assistant.personaPrompt). Applies to web chat, Discord, Telegram, and automatic diagnoses.',
	'assistant.personaPrompt':
		'Custom tone instructions (max 500 chars) used when assistant.persona is set to custom. Never overrides safety rules or command formatting.',
	'assistant.mcp':
		'MCP server (/mcp) for local HTTP MCP agents (Claude Code, Gemini CLI, VS Code, Cursor…), exposing the assistant’s read-only tools. Closed until a token is generated (Settings › ADMIN); disabled by PREEMDESK_READONLY.',
	'assistant.mcp.level':
		'Data exposed to the MCP agent: facts (default: status, metrics, snapshots without logs), logs (adds redacted container logs), all (real hostnames/IPs). Addresses, domains and emails are pseudonymized unless set to all; .env secrets are never sent. Changing level closes active sessions.',

	latency:
		'Latency targets for the SPEED card, probed twice per minute via five timed TCP connects (no ICMP or special privileges), recording median latency, jitter and packet loss in history/ (24h/1m/1y). Default when a SPEED card is present: 1.1.1.1:443 (INTERNET). Up to 8 targets.',
	'latency.*.name': 'Target label on the card, up to 30 characters: INTERNET, Router…',
	'latency.*.host': 'Target IP or hostname (1.1.1.1, router 192.168.1.1, a server).',
	'latency.*.port':
		'TCP port to connect to (default: 443). Must be an open port (e.g. 80 or 443 on a router), otherwise the target appears unreachable.',
	speedtest:
		'Speed test for the SPEED card using the LibreSpeed protocol (6 download streams, 3 upload streams), without sending data to librespeed.org. Uses real bandwidth (~8s full speed each way, ~1 GB download on a 1 Gbps link). Omitted: disabled. Results saved in history/; TEST button runs one immediately.',
	'speedtest.every':
		'Interval between tests, in hours (1 to 168, default: 24). Public servers are donated by hosts and volunteers—keep it reasonable.',
	'speedtest.server':
		'Test server: auto (default, closest public server from librespeed.org), a public server by ID or partial name (Paris), or your own LibreSpeed URL (http://192.168.1.10:8080, image ghcr.io/librespeed/speedtest).',
	'speedtest.seconds':
		'Duration of each direction, 3 to 15s (default: 8): longer means more accurate and more data used.',
	feeds:
		'NET//FEED ticker sources: RSS or Atom feeds polled every 15 minutes. One item at a time (“NAME: title”), interleaved across feeds, newest first (10 per feed); click to open. Falls back to homelab status if empty or unreachable. Up to 20 feeds.',
	'feeds.*.name':
		'Feed prefix before each headline, up to 30 characters. Defaults to the feed title.',
	'feeds.*.url': 'Feed URL, http:// or https:// (redirects are followed).',
	'feeds.*.file':
		'Instead of url: a local custom-lines file next to the config (e.g. choom.txt, no subdirectories), one line per item; blank lines and # comments are ignored. Reloaded on change. Interleaved randomly without repeating before a full cycle; silent during critical alerts. Prefix a line with [TAG] to override its label.',
	'feeds.*.every':
		'With file: insertion frequency, one custom line every N feed items (1 to 50, default: 5). Without feeds or homelab items, custom lines play alone.',
	bookmarks:
		'Links for the LINKS card: groups (group), each with items (name, href, optional abbr up to 3 letters). No status or ping—for non-monitored bookmarks. A LINKS card shows all groups or only those listed in options.groups. Searchable from the header.',
	'bookmarks.*.group': 'Group heading above its links: Dev, Personal…',
	'bookmarks.*.items': 'Links in this group, in display order.',
	'bookmarks.*.items.*.name': 'Displayed link name, also used by header search.',
	'bookmarks.*.items.*.href':
		'Target URL, http:// or https://. Opens in a new tab, or embedded when frameLinks is enabled.',
	'bookmarks.*.items.*.abbr':
		'Up to 3 letters replacing initials on compact cards (e.g. AS for Awesome Selfhosted). Defaults to initials; recognized services show their logo (serviceLogos).',
	maintenance:
		'Maintenance windows: listed services are excluded from uptime (hatched grey) and their alerts are silenced (no banner, notification or log) until the window ends. One-off range (from, to) or weekly schedule (days, hours) in container timezone (TZ).',
	'maintenance.*.name': 'Window name shown on silenced alerts: Updates, Backup…',
	'maintenance.*.services':
		'Affected Services tiles or Proxmox guests by name (case-, space- and dash-insensitive); source alerts also match by source name (radarr). Omitted: all.',
	'maintenance.*.from': 'Start of a one-off window: 2026-11-30 02:00. Omitted with to: since always.',
	'maintenance.*.to': 'End of a one-off window: 2026-11-30 04:00. Omitted with from: open-ended.',
	'maintenance.*.days':
		'Days of a recurring window: mon, tue, wed, thu, fri, sat, sun. Omitted with hours: every day.',
	'maintenance.*.hours':
		'Time slot: 3-5, 23:30-1 (slots crossing midnight belong to the starting day). Omitted with days: all day.',
	energy:
		'Power and electricity cost tracking for the Energy card: flat or peak/off-peak YAML tariff, with optional priority Home Assistant price entity.',
	'energy.currency': 'Displayed currency symbol (€ by default).',
	'energy.pricePerKwh': 'Flat electricity rate per kWh (fallback when no HA entity or off-peak slot applies).',
	'energy.offPeakPrice': 'Off-peak rate per kWh (used during energy.offPeakHours).',
	'energy.offPeakHours': 'Off-peak time slot (e.g. 22-6 or 22:30-6:30).',
	'energy.tariffEntity': 'Home Assistant sensor entity ID providing the current rate per kWh (takes priority over YAML rates).',
	'energy.includeUps': 'true (default): include NUT and apcupsd UPS units in the Energy card.',
	'energy.includeHosts': 'true (default): include Linux Node Exporter hosts exposing RAPL watts.',
	'energy.includeHomeAssistant': 'true (default): include Home Assistant power sensors (W / kW).',
	'energy.entities': 'Optional list of Home Assistant power entities to count (instead of auto-detecting all home W/kW sensors).',
	domains: 'Public domain names monitored via RDAP (expiration date and registrar inside the Certificates card).',
	'energy.entities.*.entity': 'Power sensor entity ID (e.g. sensor.rack_power).',
	'energy.entities.*.name': 'Display label shown in the Energy card.',
	notify:
		'List of notification destinations (active even when the page is closed): discord, telegram, slack, matrix, apprise, ntfy, gotify, pushover or webhook. Common options: name, min (warning or critical), remind (repeat every N hours, 1–168), quiet (quiet hours, e.g. 23-7), assistant: true (AI chat via Telegram or Discord bot). Store secrets in .env (${VAR}). Also configurable in Settings › API & Services.',

	services: 'Services card: sections, each containing its services.',
	'services.*.group': 'Section heading.',
	'services.*.items': 'Services in this section.',
	'services.*.items.*.name':
		'Display name and service identifier for serviceOrder and topology links.',
	'services.*.items.*.mono': 'Tile initials, 2 to 4 characters.',
	'services.*.items.*.icon':
		'Logo name (sonarr, homeassistant, node-exporter…) when tile name and URL are not enough. Use service for the generic icon.',
	'services.*.items.*.href':
		'URL opened on tile click. Also monitored if ping is not specified.',
	'services.*.items.*.meta': 'Short subtitle line under the name.',
	'services.*.items.*.frame':
		'false: always open this service in a new tab if it blocks embedding. Omitted: follows global frameLinks.',
	'services.*.items.*.ping':
		'URL to monitor if different from href: IP:port or container name (http://seerr:5055, which also groups it under Portainer). false: disable monitoring.',
	'services.*.items.*.metric':
		'Metric shown on the tile: radarr.wanted, sonarr.series, qbittorrent.torrents, plex.streams… Also links the tile to its source for alerts.',
	'services.*.items.*.severity':
		'Severity when the service goes down: critical, warning or info (critique and alerte still accepted).',
	'services.*.items.*.container':
		'Docker container running this service, when its name alone cannot match it.',
	'services.*.items.*.guest': 'Proxmox guest (ID or name) running this service.',
	serviceOrder:
		'Custom ordering for the Services card, saved by its reorder button. Unlisted services appear after.',

	topology:
		'Shared graph for the FLOW and TOPOLOGY cards. Omitted: auto-detected from configured sources.',
	'topology.note': 'Free-form note displayed with the topology.',
	'topology.unwatched': 'Unmonitored nodes: no anomalies and no red links.',
	'topology.switchedOff':
		'Intentionally off: grey instead of red, no alert. A node, `service:Name` (a tile), `source:name`, `host` or `pve-garage/host` (a Proxmox host). A tile and a source at the same address go off together; a host takes the tiles of its machine with it.',
	'topology.nodes': 'Hosts and services in the graph.',
	'topology.nodes.*.id': 'Node ID referenced by links.',
	'topology.nodes.*.kind': 'Node type, determining its icon and views.',
	'topology.nodes.*.name': 'Display name.',
	'topology.nodes.*.label': 'Second line under the name.',
	'topology.nodes.*.status':
		'Node status source: service:Name (services section), check:Name (Network card), guest:ID or container:Name.',
	'topology.nodes.*.guest':
		'Proxmox guest ID represented by this node: provides status, IP and load. A guest of another Proxmox than the first carries its source name: pve-garage/205.',
	'topology.nodes.*.ip': 'IP address for a host without a guest agent or outside Proxmox.',
	'topology.nodes.*.metric': 'Metric displayed on the node, e.g. docker.<tunnel>.clients.',
	'topology.nodes.*.volume': 'Proxmox storage volume whose usage is displayed; on a Proxmox other than the first, prefix it with its source name (pve-garage/nas).',
	'topology.links': 'Links between nodes.',
	'topology.links.*.from':
		'Origin: node ID, “host” or guest ID; for another Proxmox, pve-garage/host or pve-garage/205.',
	'topology.links.*.to':
		'Destination: node ID, “host” or guest ID; for another Proxmox, pve-garage/host or pve-garage/205.',
	'topology.links.*.kind': 'Link type, determining its stroke and views.',
	'topology.links.*.label': 'Label shown on the link.',
	'topology.links.*.metric':
		'Measured throughput: caddy.total, caddy.host.<name>, caddy.target, docker.<container>.down or .up, qbittorrent.down, plex.lan or .wan, jellyfin.lan or .wan, emby.lan or .wan, silo.lan or .wan, media.lan or .wan… Unmeasured links stay thin.',
	'topology.links.*.views': 'Views where this link appears. Omitted: inferred from kind.',

	devices:
		"Local network devices, by quoted MAC address: a name (\"'aa:bb:cc:dd:ee:ff': Living room TV\"), or a name and a class ({ name: Office plug, kind: home }). Classes: phone, computer, server, tv, console, home, network, other. The name replaces the one given by the router, in the Router card's device list.",

	actions:
		'What admin mode can do from the page. None of it works without PREEMDESK_ACTIONS=1 on the server.',
	'actions.wake':
		'Wake a powered-off device (Wake-on-LAN), from Settings › ADMIN MODE or its details in the Local network card.',
	'actions.wake.devices':
		'Devices that can be woken up, by quoted MAC address; no others. Tick them in Settings › ADMIN MODE. Names come from devices, otherwise from the router. Up to 100.',
	'actions.wake.address':
		'Where to send the packet: 255.255.255.255 by default (the network Preemdesk is on), your network’s broadcast address (192.168.1.255), or a relay. Docker’s default network does not let broadcasts out: use a relay or host networking (see the guide).',
	'actions.wake.port': 'UDP port of the packet, or of the relay. Default: 9.',

	layouts:
		'Card layout, editable directly from the dashboard in edit mode (Preemdesk rewrites this file).',
	panels:
		'Dedicated LCD / mini-screen panels (1280×400 2U, 800×480, 480×480…), opened at /panel/<id> and configured visually in /panels.',
	'panels.*.id': 'Panel ID used in its /panel/<id> URL: lowercase letters, digits and hyphens.',
	'panels.*.name': 'Display name of the panel in the studio.',
	'panels.*.width': 'Target screen width in pixels (for exact-scale preview). Default: 1280.',
	'panels.*.height': 'Target screen height in pixels (for exact-scale preview). Default: 400.',
	'panels.*.cols': 'Number of columns in the instrument grid (1 to 8). Default: 5.',
	'panels.*.rows': 'Number of rows in the instrument grid (1 to 6). Default: 1.',
	'panels.*.header': 'true: show a 32 px micro-header (title, status dot, clock). Default: false.',
	'panels.*.arrows':
		'true (default): show touch-friendly ‹ and › edge buttons when the panel has multiple pages.',
	'panels.*.rotate': 'Seconds between pages for auto-rotation. 0 (default): fixed page (manual switching only).',
	'panels.*.alertFullscreen':
		'true (default): take over the panel full-screen when a critical alert fires.',
	'panels.*.shift': 'true (default): subtle periodic pixel shift against burn-in (OLED / LCD).',
	'panels.*.theme': 'Dedicated theme for this panel (jaune, cyan, rose, signature, synthwave, perso). Omitted: global theme.',
	'panels.*.gaugeStyle': 'Bar style for this panel: segments (notched) or neon (continuous glowing line). Omitted: global setting.',
	'panels.*.pages': 'Panel pages (one fixed page, or multiple pages rotated / swiped).',
	'panels.*.pages.*.name': 'Short page name.',
	'panels.*.pages.*.tiles': 'Instruments placed on this page.',
	'panels.*.pages.*.tiles.*.type': 'Instrument type (node, services, switch, router, ups, storage, network, clock…).',
	'panels.*.pages.*.tiles.*.sources': 'Named source to read for this instrument (e.g. [pve-garage]). Omitted: default source.',
	'panels.*.pages.*.tiles.*.label': 'Custom title on the tile tag (no spaces around //).',
	'panels.*.pages.*.tiles.*.colSpan': 'Tile width in grid columns (default: 1).',
	'panels.*.pages.*.tiles.*.rowSpan': 'Tile height in grid rows (default: 1).',
	'panels.*.pages.*.tiles.*.gaugeStyle': 'Per-tile bar style override: segments or neon. Omitted: inherits panel style.',
	'panels.*.pages.*.tiles.*.cpu': 'Hypervisor tile: CPU view (bars, ring, beat, scope or ridges). Default: bars.',
	'panels.*.pages.*.tiles.*.ram': 'Hypervisor tile: RAM view (bars, ring, level or matrix). Default: bars.',
	'panels.*.pages.*.tiles.*.stacked': 'Hypervisor tile: true stacks CPU and RAM vertically.',
	'panels.*.pages.*.tiles.*.view': 'Visual variant for this tile: ring (ring gauge for ups, storage, network, services) or compact (condensed switch).',
	'layouts.desktop': 'The primary desk.',
	'layouts.wide':
		'No longer read: wide screens use the closest matching entry in screens, created by edit mode on that screen.',
	'layouts.mobile':
		'Below 1180 px, when no screen-specific layout exists, cards stack in this order for desks without their own mobile order.',
	'layouts.header':
		'Header bar: screen edge and block positions (dragged left/right in edit mode). Omitted: top edge, auto-placed.',
	'layouts.header.side':
		'Screen edge for the header: top or bottom (moving the ticker to the top). Always stays at top on narrow stacked screens. Default: top.',
	'layouts.header.logo': 'Start of logo and title, as a fraction of header width (0 to 1). Default: left.',
	'layouts.header.desks':
		'Start of desk switcher, as a fraction of header width (0 to 1). Default: after logo.',
	'layouts.header.tools':
		'Start of search and settings tools, as a fraction of header width (0 to 1). Default: next to clock.',
	'layouts.header.clock': 'Start of clock, as a fraction of header width (0 to 1). Default: right.',
	'layouts.mobile.widgets': 'Card types in stacked mobile order.',
	'layouts.desks': 'Additional desks after the first; swipe or click to switch.',
	'layout.id': 'Desk ID: lowercase letters, digits and hyphens.',
	'layout.name': 'Desk display name in the switcher.',
	'layout.columns':
		'Legacy column format, still read and converted to a grid board on display. Saving in edit mode migrates to the board format.',
	'layout.screens':
		'Board layouts for other screen sizes. Each screen picks and scales the closest size; edit mode saves the current screen. Up to 8.',
	'layout.plateau':
		'Screen grid in 1.5 rem cells: larger screens have more cells. Each card has x, y, w and h.',
	'layout.plateau.cols':
		'Board width in cells on the screen where it was designed. Scaled automatically elsewhere.',
	'layout.plateau.rows': 'Board height in cells on the screen where it was designed.',
	'layout.plateau.guides':
		'No longer read: legacy guide columns replaced by edit-mode rulers. Removed on next save.',
	'layout.widgets.*.x': 'Board: top-left column of the card, starting at 0.',
	'layout.widgets.*.y': 'Board: top-left row of the card, starting at 0.',
	'layout.widgets.*.w': 'Board: card width in cells.',
	'layout.widgets.*.h': 'Board: card height in cells.',
	'layout.widgets.*.locked':
		'Board: true locks the card in edit mode (padlock)—it cannot be moved, resized or pushed by neighbors. Default: false.',
	'layout.wide': 'No longer read: see screens.',
	'layout.widgets':
		'Cards on this desk. A Labels desk displays cards from other desks and only holds cards configured locally or checked for HOME.',
	'layout.labels':
		'Labels view: aggregates cards from other desks (probes in the left dock, views as tabs, Services and home cards in the center). Click a label to open its card, Esc returns home. labels: {} is enough to enable it.',
	'layout.labels.group':
		'Dock grouping below attention items (always first): host (default, grouped by host carrying each source) or category (by library category). Legacy triage maps to host. Editable in the view.',
	'layout.labels.hide':
		'Probes hidden from the dock, by key (node@nas, storage…). Configurable via the tab-bar gear. Omitted: all probes are shown.',
	'layout.labels.tabs':
		'Tabs shown after SERVICES in the PULSE stage, by card key (alerts, terminal, flow, topology…). Editable via the + button on the tab bar or the view gear. Omitted: alerts and terminal by default.',
	'layout.labels.home':
		'Compact cards shown in the right-hand Home column next to Services, by card key (notes, links, weather, network, router, speed, ai…). Editable via the view gear. Omitted: notes, links and weather by default.',
	'layout.labels.bio':
		'false hides the biomonitor, replacing it with a compact status line (SYSTEM: NOMINAL and active issues) and re-enabling header ECG (appearance.alertEcg). Configurable via the view gear. Default: true.',
	'layout.labels.dock':
		'false hides the dock, the probe column on the left, so the scene takes the full width. Alerts stay in the biomonitor (or the status line), its incident drawer and the Alerts tab. Configurable via the view gear (SHOW). Default: true.',
	'layout.labels.pinned':
		'Cards kept open on load, by key (node, storage@nas). Toggle via the ◆ icon on an open card.',
	'layout.mobile':
		'Mobile card order for this desk from top to bottom: card types, or type@source when duplicated. Editable via mobile edit mode or desk menu (+). Defaults to layouts.mobile.',
	'layout.widgets.*.type': 'Card type.',
	'layout.widgets.*.col': 'Legacy column format (converted to board): card column, starting at 1.',
	'layout.widgets.*.row': 'Legacy column format (converted to board): bottom places the card in the bottom row.',
	'layout.widgets.*.span':
		'Legacy column format (converted to board): width in columns; >1 moves the card to the bottom.',
	'layout.widgets.*.grow': 'Legacy column format (converted to board): share of free vertical space.',
	'layout.widgets.*.height':
		'Legacy column format (converted to board): card height in rows. Defaults to content height.',
	'layout.widgets.*.beside':
		'Legacy column format (converted to board): true places beside the previous card.',
	'layout.widgets.*.id': 'Unique card ID when the same card type appears multiple times.',
	'layout.widgets.*.tabs': 'Tabbed card: inner cards in tab order.',
	'layout.widgets.*.refresh':
		'Card refresh interval in seconds: 2, 3, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800 or 3600, never faster than its source limit (2s for Hypervisor/Router, 5s for UPS/Guests/Downloads/Now Playing). Defaults to type rate via appearance.refreshRate. Editable via card gear.',
	'layout.widgets.*.options': 'Card-specific options.',
	'layout.widgets.*.options.title': 'API or Web Page card: custom title replacing API or PAGE.',
	'layout.widgets.*.options.url':
		'Web Page card: embedded page URL (http or https), e.g. Grafana embed (d-solo) or status page. Must allow framing (X-Frame-Options, frame-ancestors); HTTP pages cannot embed inside HTTPS Preemdesk. OPEN ↗ opens in a new tab. Editable via card gear.',
	'layout.widgets.*.options.view':
		'API card: numbers (one tile per field, default) or list (one row per item in options.list). Git card: auto (default: tiles for 2–6 visible repos, table for 7+, detail for 1), tiles, table or detail (tabbed detail view). Configurable via card gear (VIEW).',
	'layout.widgets.*.options.list':
		'API list card: dot-path to the array in the JSON response (data.items); fields are read from each element.',
	'layout.widgets.*.options.fields':
		'API card: displayed fields, { path, label, format }; path uses dot notation (data.total, items.0.name); format: auto, number, bytes, percent, duration (seconds), date, text. Up to 24. Editable via card gear › FIELDS.',
	'layout.widgets.*.options.alert':
		'API card: alert condition, { path, op, value, message }; path from response root; op: >, >=, <, <= (numbers), = or != (text: ok, true, 3); message: custom alert title. Severity comes from the source. Missing field does not alert. Editable via card gear › FIELDS › ALERT.',
	'layout.widgets.*.options.hide':
		'Blocks hidden on the card. Hypervisor: spec, metrics, drives (fill of each whole disk, Proxmox), foot; UPS: model, battery, readout, trend; Router: rates, devices, wifi, vpn, services, box; Weather: details, hours, days; Speed: test, meta, curves; Now Playing: recent, upcoming; Downloads: active, stalled, done; Network: checks, stats; Guests: gauges; Home: summary, curves; Storage: volumes, disks, model, temp, wear; Switch: meta, poe, inspector, top; Git: activity, traffic (detail), version, activity, commit, prs (tiles), banner, version, activity, commit, prs, issues (table); Counters: movies, series, albums, books, photos, files, documents, requests (one tile each), details (the lines under the numbers). Configurable via card gear (SHOW). Alerts always stay visible.',
	'layout.widgets.*.options.range':
		'UPS: power draw graph range in hours: 1, 6, 24, 168 (7d), 720 (30d) or 8760 (1y). Default: 1h. Selectable on the card (1H ▾).',
	'layout.widgets.*.sources':
		'Sources read by this card, by provider name. Defaults to the first matching source. The Guests and Storage cards merge the sources they name, two Proxmox included (sources: [proxmox, pve-garage]). Hypervisor, Guests, Storage, Cameras, Downloads and UPS cards can appear multiple times with different sources; multi-source cards appear at most once per desk. Click the source name in the card title to switch (checkboxes for Guests and Storage).',
	'layout.widgets.*.options.file':
		'Notes: Markdown file for this card, relative to notes.dir (e.g. Shopping.md, Projects/Home.md). Default: notes.md.',
	'layout.widgets.*.options.stalledTorrentDays':
		'Legacy location for alerts.stalledTorrentDays, read if absent from alerts.',
	'layout.widgets.*.options.diskPercent':
		'Legacy location for alerts.diskPercent, read if absent from alerts.',
	'layout.widgets.*.options.diskCriticalPercent':
		'Legacy location for alerts.diskCriticalPercent, read if absent from alerts.',
	'layout.widgets.*.options.disks':
		'Hypervisor: disk temperatures when provided (Unraid). all: one metric and graph per disk (default); hottest: hottest disk only.',
	'layout.widgets.*.options.cpu':
		'Hypervisor: CPU view. ring (default), beat (heartbeat), scope (oscilloscope) or ridges (see appearance.cpuView). Defaults to appearance.cpuView. Editable via card gear.',
	'layout.widgets.*.options.ram':
		'Hypervisor: RAM view. ring (default), level (last-hour level) or matrix (by owner). Defaults to appearance.ramView. Editable via card gear.',
	'layout.widgets.*.options.stacked':
		'Hypervisor: true stacks CPU and RAM vertically; false places them side by side. Defaults to appearance.nodeStacked. Editable via card gear.',
	'layout.widgets.*.options.metrics':
		'Hypervisor: metrics below CPU and RAM. bars or chart (last-hour graphs). Defaults to appearance.metricStyle. Editable via card gear.',
	'layout.widgets.*.options.cams':
		'Cameras: Frigate camera names shown on this card. Empty: cameras not assigned to any other Cameras card on the desk. Selectable via CAMERAS ▾.',
	'layout.widgets.*.options.every':
		'Cameras: snapshot interval in seconds (1, 5, 10, 30, 60 or 300), or 0 for live feed while visible (go2rtc sub-stream `<camera>_sub` if available, relayed by Preemdesk, else Frigate MJPEG). Defaults to card refresh. Selectable via the card menu (10S ▾).',
	'layout.widgets.*.options.history':
		'Alerts: false hides the 24h uptime summary and recent events from the card. Default: shown. HISTORY opens full details.',
	'layout.widgets.*.options.groups':
		'Links: bookmark groups shown on this card, by name. Omitted: all groups.',
	'layout.widgets.*.options.entities':
		'Home Assistant entities displayed on the Home card (max 40; omitted: summary only): entity ID (sensor.living_room_temperature) or { entity, name, alert }. alert accepts above, below, open (minutes), severity (warning or critical), or false to silence automatic safety alerts (smoke, gas, leak). Configurable from the card (ENTITIES ▾).',
	'layout.widgets.*.options.machines':
		'Hosts displayed on the Resources card (max 30, in order): Proxmox source name (proxmox), guest (proxmox/101), Unraid or Node Exporter source name. Preemdesk records 1-minute history in history/ when the source does not store it. Configurable from the card (host ▾).',
	'layout.widgets.*.options.interfaces':
		'Speed: network interfaces whose traffic (down, up and graph) is shown, in order. Format: Node Exporter source:interface (studio:eno1), Proxmox node source name, or Freebox source name. Sampled twice per minute in history/. Omitted: latency and speed test only. Max 12. Selectable via INTERFACES ▾.'
};
