<script>
	import { page } from '$app/state';

	const service = $derived((page.params.service ?? '').toLowerCase());

	// --- Proxmox demo state ---
	const PVE_ITEMS = [
		{
			id: 'pve-01',
			kind: 'NODE',
			name: 'pve-01',
			status: 'online',
			cpu: 13,
			ram: '19.4 / 31.0 GiB (63%)',
			disk: '58% · NVMe local-lvm',
			ip: '192.168.1.10',
			uptime: '12d 06h 41m',
			meta: 'Proxmox VE 8.3 · Linux 6.8.12-pve · 6c/12t'
		},
		{
			id: '100',
			kind: 'VM',
			name: '100 (home-assistant)',
			status: 'running',
			cpu: 2,
			ram: '4.8 / 6.0 GiB (80%)',
			disk: '32 GiB · virtio0',
			ip: '192.168.1.21',
			uptime: '12d 06h 38m',
			meta: 'QEMU/KVM · 2 vCPU · HAOS 14.2'
		},
		{
			id: '101',
			kind: 'LXC',
			name: '101 (plex)',
			status: 'running',
			cpu: 7,
			ram: '0.4 / 2.0 GiB (20%)',
			disk: '16 GiB · /dev/dri passthrough',
			ip: '192.168.1.22',
			uptime: '12d 06h 39m',
			meta: 'Unprivileged LXC · 4 cores · Intel QuickSync'
		},
		{
			id: '102',
			kind: 'LXC',
			name: '102 (docker)',
			status: 'running',
			cpu: 9,
			ram: '7.2 / 16.0 GiB (45%)',
			disk: '64 GiB · overlay2',
			ip: '192.168.1.23',
			uptime: '6d 14h 12m',
			meta: 'Docker Engine 27.4 · 29 containers · 11 stacks'
		},
		{
			id: '104',
			kind: 'LXC',
			name: '104 (adguard)',
			status: 'running',
			cpu: 4,
			ram: '118 / 512 MiB (23%)',
			disk: '4 GiB · Alpine',
			ip: '192.168.1.25',
			uptime: '12d 06h 40m',
			meta: 'DNS v4 + v6 · DoH upstream · 34,414 req/24h'
		},
		{
			id: '105',
			kind: 'LXC',
			name: '105 (caddy)',
			status: 'running',
			cpu: 1,
			ram: '92 / 512 MiB (18%)',
			disk: '4 GiB · Alpine',
			ip: '192.168.1.26',
			uptime: '12d 06h 40m',
			meta: 'Caddy v2.10 · 27 reverse-proxy routes · Wildcard TLS'
		}
	];
	let pveSelected = $state('pve-01');
	const pveCurrent = $derived(PVE_ITEMS.find((i) => i.id === pveSelected) ?? PVE_ITEMS[0]);

	// --- AdGuard demo state ---
	let dnsFilter = $state('');
	const DNS_LOGS = [
		{
			time: '14:21:08',
			domain: 'telemetry.sdk.example.net',
			client: '192.168.1.42',
			status: 'blocked',
			ms: 0.4
		},
		{ time: '14:21:05', domain: 'api.github.com', client: '192.168.1.23', status: 'ok', ms: 18 },
		{
			time: '14:20:59',
			domain: 'metrics.icloud.com',
			client: '192.168.1.51',
			status: 'blocked',
			ms: 0.3
		},
		{ time: '14:20:54', domain: 'ghcr.io', client: '192.168.1.23', status: 'ok', ms: 24 },
		{
			time: '14:20:49',
			domain: 'ads.doubleclick.net',
			client: '192.168.1.60',
			status: 'blocked',
			ms: 0.2
		},
		{
			time: '14:20:44',
			domain: 'registry-1.docker.io',
			client: '192.168.1.23',
			status: 'ok',
			ms: 31
		},
		{
			time: '14:20:38',
			domain: 'pixel.analytics.example',
			client: '192.168.1.48',
			status: 'blocked',
			ms: 0.3
		}
	];
	const dnsFiltered = $derived(
		DNS_LOGS.filter(
			(row) =>
				!dnsFilter.trim() ||
				row.domain.toLowerCase().includes(dnsFilter.toLowerCase()) ||
				row.status.includes(dnsFilter.toLowerCase())
		)
	);

	// --- Portainer demo state ---
	let ctFilter = $state('');
	let ctState = $state(/** @type {'all' | 'running' | 'issues'} */ ('all'));
	const CONTAINERS = [
		{
			name: 'tdarr',
			stack: 'media',
			image: 'ghcr.io/haveagitgat/tdarr:latest',
			state: 'restarting',
			cpu: '—',
			mem: '—'
		},
		{
			name: 'plex',
			stack: 'media',
			image: 'lscr.io/linuxserver/plex:latest',
			state: 'running',
			cpu: '14.2%',
			mem: '1.9 GiB'
		},
		{
			name: 'immich-server',
			stack: 'photos',
			image: 'ghcr.io/immich-app/immich-server:v2',
			state: 'running',
			cpu: '3.8%',
			mem: '2.4 GiB'
		},
		{
			name: 'qbittorrent',
			stack: 'downloads',
			image: 'lscr.io/linuxserver/qbittorrent',
			state: 'running',
			cpu: '1.2%',
			mem: '612 MiB'
		},
		{
			name: 'frigate',
			stack: 'home',
			image: 'ghcr.io/blakeblackshear/frigate:stable',
			state: 'running',
			cpu: '9.8%',
			mem: '1.1 GiB'
		},
		{
			name: 'caddy',
			stack: 'infra',
			image: 'caddy:2.10-alpine',
			state: 'running',
			cpu: '0.6%',
			mem: '48 MiB'
		},
		{
			name: 'adguardhome',
			stack: 'infra',
			image: 'adguard/adguardhome:latest',
			state: 'running',
			cpu: '0.4%',
			mem: '96 MiB'
		},
		{
			name: 'sonarr',
			stack: 'media',
			image: 'lscr.io/linuxserver/sonarr:latest',
			state: 'running',
			cpu: '0.5%',
			mem: '320 MiB'
		},
		{
			name: 'minecraft',
			stack: 'games',
			image: 'itzg/minecraft-bedrock-server',
			state: 'stopped',
			cpu: '—',
			mem: '—'
		}
	];
	const ctFiltered = $derived(
		CONTAINERS.filter((c) => {
			if (ctState === 'running' && c.state !== 'running') return false;
			if (ctState === 'issues' && c.state === 'running') return false;
			if (ctFilter.trim() && !c.name.toLowerCase().includes(ctFilter.toLowerCase())) return false;
			return true;
		})
	);
</script>

<svelte:head>
	<title>{service.toUpperCase()} · Demo</title>
</svelte:head>

<div class="demo-app">
	<div class="demo-ribbon">BUILT-IN INTERACTIVE DEMO · {service.toUpperCase()}</div>

	{#if service === 'proxmox'}
		<header class="app-bar pve">
			<span class="brand"><strong>PROXMOX</strong> Virtual Environment 8.3</span>
			<span class="meta">root@pam · Datacenter / pve-01</span>
		</header>
		<div class="pve-layout">
			<aside class="tree">
				<div class="tree-head">Server View</div>
				{#each PVE_ITEMS as item (item.id)}
					<button
						type="button"
						class="tree-row"
						class:selected={pveSelected === item.id}
						onclick={() => (pveSelected = item.id)}
					>
						<span class="pill-kind">{item.kind}</span>
						<span>{item.name}</span>
						<span class="dot ok"></span>
					</button>
				{/each}
			</aside>
			<main class="pve-main">
				<div class="pve-title">
					<h1>{pveCurrent.name}</h1>
					<span class="status-badge ok">{pveCurrent.status}</span>
				</div>
				<p class="sub">{pveCurrent.meta}</p>
				<div class="kpi-grid">
					<div class="kpi">
						<span class="k">CPU Usage</span>
						<strong>{pveCurrent.cpu}%</strong>
						<div class="meter"><span style="width:{pveCurrent.cpu}%"></span></div>
					</div>
					<div class="kpi">
						<span class="k">Memory</span>
						<strong>{pveCurrent.ram}</strong>
					</div>
					<div class="kpi">
						<span class="k">Storage</span>
						<strong>{pveCurrent.disk}</strong>
					</div>
					<div class="kpi">
						<span class="k">IP / Uptime</span>
						<strong>{pveCurrent.ip} · {pveCurrent.uptime}</strong>
					</div>
				</div>
			</main>
		</div>
	{:else if service === 'adguard'}
		<header class="app-bar adg">
			<span class="brand"><strong>AdGuard</strong> Home</span>
			<span class="meta">Protection: Enabled · 192.168.1.25</span>
		</header>
		<div class="pad">
			<div class="kpi-grid four">
				<div class="kpi"><span class="k">DNS Queries (24h)</span><strong>34,414</strong></div>
				<div class="kpi warn">
					<span class="k">Blocked by Filters</span><strong>4,963 (14.4%)</strong>
				</div>
				<div class="kpi"><span class="k">Avg Processing Time</span><strong>49 ms</strong></div>
				<div class="kpi"><span class="k">Active Clients</span><strong>14 devices</strong></div>
			</div>
			<div class="section-head">
				<h2>Recent Query Log</h2>
				<input
					type="search"
					placeholder="Filter domain or status (blocked / ok)…"
					bind:value={dnsFilter}
				/>
			</div>
			<table>
				<thead>
					<tr><th>Time</th><th>Domain</th><th>Client</th><th>Status</th><th>Latency</th></tr>
				</thead>
				<tbody>
					{#each dnsFiltered as row (row.time + row.domain)}
						<tr>
							<td class="mono">{row.time}</td>
							<td class="mono">{row.domain}</td>
							<td class="mono muted">{row.client}</td>
							<td><span class="status-badge {row.status}">{row.status}</span></td>
							<td class="mono">{row.ms} ms</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else if service === 'portainer'}
		<header class="app-bar pt">
			<span class="brand"><strong>Portainer</strong> CE</span>
			<span class="meta">Environment: local · Docker 27.4</span>
		</header>
		<div class="pad">
			<div class="kpi-grid four">
				<div class="kpi"><span class="k">Containers</span><strong>29 total</strong></div>
				<div class="kpi"><span class="k">Running</span><strong>27 healthy</strong></div>
				<div class="kpi err"><span class="k">Issues</span><strong>1 restarting</strong></div>
				<div class="kpi"><span class="k">Stacks</span><strong>11 active</strong></div>
			</div>
			<div class="section-head">
				<div class="seg">
					{#each [['all', 'All'], ['running', 'Running'], ['issues', 'Issues']] as [id, label] (id)}
						<button
							type="button"
							class:active={ctState === id}
							onclick={() => (ctState = /** @type {any} */ (id))}>{label}</button
						>
					{/each}
				</div>
				<input type="search" placeholder="Filter container name…" bind:value={ctFilter} />
			</div>
			<table>
				<thead>
					<tr
						><th>Container</th><th>Stack</th><th>Image</th><th>State</th><th>CPU</th><th>RAM</th
						></tr
					>
				</thead>
				<tbody>
					{#each ctFiltered as c (c.name)}
						<tr>
							<td class="mono strong">{c.name}</td>
							<td class="muted">{c.stack}</td>
							<td class="mono muted">{c.image}</td>
							<td><span class="status-badge {c.state}">{c.state}</span></td>
							<td class="mono">{c.cpu}</td>
							<td class="mono">{c.mem}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}
		<div class="pad">
			<h1>Demo Service</h1>
			<p class="sub">Interactive preview inside Preemdesk’s built-in multi-tab browser.</p>
		</div>
	{/if}
</div>

<style>
	.demo-app {
		min-height: 100vh;
		background: #0e1117;
		color: #e6edf3;
		font-family:
			system-ui,
			-apple-system,
			'Segoe UI',
			sans-serif;
		font-size: 14px;
	}
	.demo-ribbon {
		padding: 5px 14px;
		background: #161b26;
		border-bottom: 1px solid #262e3d;
		color: #81d1f8;
		font-family: ui-monospace, Consolas, monospace;
		font-size: 11px;
		letter-spacing: 0.14em;
	}
	.app-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 12px 18px;
		border-bottom: 1px solid #242b38;
		background: #121620;
	}
	.app-bar.pve .brand strong {
		color: #e57000;
	}
	.app-bar.adg .brand strong {
		color: #68bc71;
	}
	.app-bar.pt .brand strong {
		color: #3abff8;
	}
	.meta {
		color: #8b949e;
		font-size: 12px;
	}
	.pve-layout {
		display: grid;
		grid-template-columns: 240px 1fr;
		min-height: calc(100vh - 75px);
	}
	.tree {
		border-right: 1px solid #242b38;
		background: #10141c;
		padding: 10px 8px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.tree-head {
		padding: 4px 10px 8px;
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.1em;
		color: #8b949e;
	}
	.tree-row {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 10px;
		border: 1px solid transparent;
		border-radius: 4px;
		background: transparent;
		color: #d0d7de;
		text-align: left;
		cursor: pointer;
		font: inherit;
		font-size: 13px;
	}
	.tree-row:hover {
		background: #19202e;
	}
	.tree-row.selected {
		background: #1e283a;
		border-color: #e57000;
		color: #fff;
	}
	.pill-kind {
		font-family: ui-monospace, Consolas, monospace;
		font-size: 10px;
		padding: 2px 5px;
		border-radius: 3px;
		background: #232c3d;
		color: #9fb3c8;
	}
	.dot {
		margin-left: auto;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: #56d364;
	}
	.pve-main,
	.pad {
		padding: 20px 24px;
	}
	.pve-title {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	h1,
	h2 {
		margin: 0;
		font-size: 20px;
		font-weight: 600;
	}
	h2 {
		font-size: 15px;
	}
	.sub {
		margin: 6px 0 18px;
		color: #8b949e;
	}
	.kpi-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 14px;
		margin-bottom: 22px;
	}
	.kpi-grid.four {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.kpi {
		padding: 14px 16px;
		border: 1px solid #242b38;
		border-radius: 6px;
		background: #131823;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.kpi .k {
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: #8b949e;
	}
	.kpi strong {
		font-size: 18px;
		font-weight: 600;
	}
	.kpi.warn strong {
		color: #f0883e;
	}
	.kpi.err strong {
		color: #f85149;
	}
	.meter {
		height: 6px;
		border-radius: 3px;
		background: #212836;
		overflow: hidden;
	}
	.meter span {
		display: block;
		height: 100%;
		background: #e57000;
	}
	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 12px;
	}
	input[type='search'] {
		padding: 7px 12px;
		width: 260px;
		border: 1px solid #2c3445;
		border-radius: 5px;
		background: #0b0e14;
		color: #e6edf3;
		font: inherit;
		font-size: 13px;
	}
	.seg {
		display: inline-flex;
		gap: 4px;
	}
	.seg button {
		padding: 6px 12px;
		border: 1px solid #2c3445;
		border-radius: 4px;
		background: #131823;
		color: #9fb3c8;
		cursor: pointer;
		font: inherit;
		font-size: 12px;
	}
	.seg button.active {
		border-color: #3abff8;
		background: #1a2c3d;
		color: #fff;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		background: #121620;
		border: 1px solid #242b38;
		border-radius: 6px;
		overflow: hidden;
	}
	th,
	td {
		padding: 9px 12px;
		text-align: left;
		border-bottom: 1px solid #1e2430;
	}
	th {
		font-size: 11px;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: #8b949e;
		background: #151b27;
	}
	.mono {
		font-family: ui-monospace, Consolas, monospace;
		font-size: 12.5px;
	}
	.strong {
		font-weight: 600;
		color: #fff;
	}
	.muted {
		color: #8b949e;
	}
	.status-badge {
		display: inline-block;
		padding: 2px 8px;
		border-radius: 999px;
		font-family: ui-monospace, Consolas, monospace;
		font-size: 11px;
		text-transform: uppercase;
	}
	.status-badge.ok,
	.status-badge.running {
		background: rgb(46 160 67 / 0.18);
		color: #56d364;
	}
	.status-badge.blocked,
	.status-badge.restarting {
		background: rgb(248 81 73 / 0.18);
		color: #ff7b72;
	}
	.status-badge.stopped {
		background: rgb(139 148 158 / 0.18);
		color: #8b949e;
	}
</style>
