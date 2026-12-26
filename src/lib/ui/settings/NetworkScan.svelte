<script>
	import { onMount } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import { refresh, send } from './send.js';

	/**
	 * @type {{
	 *   logos?: boolean,
	 *   revision: number,
	 *   groups: { group: string, items: Record<string, any>[] }[],
	 *   onpick: (kind: string, from: { href?: string, host?: string, name?: string }) => void,
	 *   onclose: () => void
	 * }}
	 */
	let { logos = true, revision, groups, onpick, onclose } = $props();

	let subnets = $state(
		/** @type {{ cidr: string, interface: string, address: string, virtual: boolean }[]} */ ([])
	);
	let target = $state('');
	let scanning = $state(false);
	let message = $state('');
	let result = $state(
		/** @type {{
		 *   hostsScanned: number,
		 *   openPorts: number,
		 *   durationMs: number,
		 *   findings: {
		 *     kind: string | null,
		 *     name: string,
		 *     url: string,
		 *     host: string,
		 *     port: number,
		 *     group: string,
		 *     note: string,
		 *     configured: boolean,
		 *     tileExists: boolean
		 *   }[]
		 * } | null} */ (null)
	);
	let addingTile = $state('');
	let addedTiles = $state(/** @type {Set<string>} */ (new Set()));

	onMount(async () => {
		const res = await fetch('/api/settings/scan').catch(() => null);
		const data = await res?.json().catch(() => null);
		if (data?.ok && Array.isArray(data.subnets)) {
			subnets = data.subnets;
			if (!target && subnets.length) target = subnets[0].cidr;
		}
		if (!target) target = '192.168.1.0/24';
	});

	async function runScan() {
		scanning = true;
		message = '';
		const res = await fetch('/api/settings/scan', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ target })
		}).catch(() => null);
		const data = await res?.json().catch(() => null);
		scanning = false;
		if (!data?.ok) {
			message = data?.message ?? t('Scan impossible.');
			return;
		}
		result = data;
	}

	/**
	 * Ajoute directement une découverte sans API (ex. Grafana, Service web inconnu) dans Services.
	 * @param {any} item
	 */
	async function addAsTile(item) {
		addingTile = item.url;
		message = '';
		/** @type {{ group: string, items: Record<string, any>[] }[]} */
		const nextGroups = groups.map((g) => ({
			group: g.group,
			items: g.items.map((it) => ({ ...it, was: it.name }))
		}));
		const groupName = item.group || 'Services';
		/** @type {Record<string, any>} */
		const tile = { name: item.name, href: item.url };
		const existingGroup = nextGroups.find((g) => g.group === groupName);
		if (existingGroup) existingGroup.items.push(tile);
		else nextGroups.push({ group: groupName, items: [tile] });

		const saved = await send('/api/settings/services', { revision, groups: nextGroups });
		addingTile = '';
		if (!saved.ok) {
			message = saved.message ?? t('Ajout impossible.');
			return;
		}
		addedTiles = new Set([...addedTiles, item.url]);
		await refresh();
	}
</script>

<div class="sheet">
	<p class="hint">
		{t(
			'Sonde les ports homelab usuels (Proxmox, Home Assistant, *arr, Plex, Portainer, Shelly, NUT…) sur une plage privée /24 ou des IP ciblées, uniquement quand tu lances le scan.'
		)}
	</p>

	{#if subnets.length}
		<div class="chips" aria-label={t('Sous-réseaux détectés')}>
			{#each subnets as net (net.cidr)}
				<button
					type="button"
					class="chip font-mono"
					class:active={target === net.cidr}
					onclick={() => (target = net.cidr)}
				>
					{net.cidr} · {net.interface}
				</button>
			{/each}
		</div>
	{/if}

	<div class="target-row">
		<label class="field grow">
			<span class="label">{t('Plage privée (/24) ou adresses IP')}</span>
			<input
				class="input font-mono"
				type="text"
				placeholder={t('192.168.1.0/24 ou 192.168.1.10, 192.168.1.20')}
				bind:value={target}
			/>
		</label>
		<div class="cw-chain scan-btn">
			<button
				type="button"
				class="cmd save cw-chain-item"
				disabled={scanning || !target.trim()}
				onclick={runScan}
			>
				{scanning ? t('SCAN EN COURS…') : t('LANCER LE SCAN')}
			</button>
		</div>
	</div>

	{#if result}
		<div class="plan" aria-live="polite">
			<p class="sum font-mono">
				{t(
					{
						one: '{n} hôte sondé · {ports} ports ouverts · {found} services · {ms} ms',
						other: '{n} hôtes sondés · {ports} ports ouverts · {found} services · {ms} ms'
					},
					{
						n: result.hostsScanned,
						ports: result.openPorts,
						found: result.findings.length,
						ms: result.durationMs
					}
				)}
			</p>
			{#if !result.findings.length}
				<p class="hint">
					{t('Aucun service connu détecté sur cette cible.')}
				</p>
			{:else}
				<ul class="results">
					{#each result.findings as item (`${item.host}:${item.port}`)}
						<li class="item">
							<div class="item-main">
								{#if logos && item.kind}<ServiceLogo id={item.kind} />{/if}
								<span class="item-name">{item.name}</span>
								<span class="item-url font-mono">{item.url}</span>
								<span class="item-note font-mono">{item.note}</span>
							</div>
							<div class="item-actions">
								{#if item.configured}
									<span class="tag font-mono">{t('déjà configurée')}</span>
								{/if}
								{#if item.tileExists || addedTiles.has(item.url)}
									<span class="tag font-mono">{t('dans Services')}</span>
								{/if}
								{#if (!item.configured && item.kind) || (!(item.tileExists || addedTiles.has(item.url)) && /^https?:\/\//.test(item.url))}
									<div class="cw-chain">
										{#if !item.configured && item.kind}
											<button
												type="button"
												class="cmd save cw-chain-item"
												onclick={() =>
													onpick(/** @type {string} */ (item.kind), {
														...(/^https?:\/\//.test(item.url)
															? { href: item.url }
															: { host: item.port ? `${item.host}:${item.port}` : item.host }),
														name: item.name
													})}>{t('CONFIGURER →')}</button
											>
										{/if}
										{#if !(item.tileExists || addedTiles.has(item.url)) && /^https?:\/\//.test(item.url)}
											<button
												type="button"
												class="cmd cw-chain-item"
												disabled={addingTile === item.url}
												onclick={() => addAsTile(item)}
												>{addingTile === item.url ? t('AJOUT…') : t('+ TUILE')}</button
											>
										{/if}
									</div>
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}

	{#if message}
		<p class="status font-mono" role="status">{message}</p>
	{/if}

	<div class="foot">
		<div class="cw-chain ml-auto">
			<button type="button" class="cmd cw-chain-item" onclick={onclose}>{t('FERMER')}</button>
		</div>
	</div>
</div>

<style>
	.sheet {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding: 0.7rem 0.3rem 0.9rem;
	}
	.hint {
		margin: 0;
		color: var(--color-muted);
		font-size: 0.78rem;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.chip {
		padding: 0.25rem 0.55rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-ink);
		font-size: 0.72rem;
		cursor: pointer;
	}
	.chip.active,
	.chip:hover {
		border-color: var(--acc);
		color: var(--acc);
	}
	.target-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.55rem;
	}
	.grow {
		flex: 1 1 16rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.label {
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.72rem;
	}
	.input {
		min-width: 0;
		padding: 0.48rem 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.78rem;
	}
	.input:focus-visible {
		border-color: var(--acc);
		outline: 1px solid var(--acc);
	}
	.plan {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.6rem 0.75rem;
		border: 1px solid var(--color-line);
		background: color-mix(in srgb, var(--acc) 4%, #000);
	}
	.sum {
		margin: 0;
		color: var(--acc);
		font-size: 0.76rem;
	}
	.results {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
	.item {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.45rem 0.8rem;
		padding: 0.35rem 0;
		border-top: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
	}
	.item:first-child {
		border-top: 0;
	}
	.item-main {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem;
		min-width: 0;
	}
	.item-name {
		color: var(--color-bright);
		font-weight: 600;
		font-size: 0.85rem;
	}
	.item-url {
		color: var(--color-ink);
		font-size: 0.74rem;
		overflow-wrap: anywhere;
	}
	.item-note {
		color: var(--color-muted);
		font-size: 0.7rem;
	}
	.item-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem 0.65rem;
	}
	.tag {
		color: var(--color-green);
		font-size: 0.72rem;
	}
	.status {
		margin: 0;
		color: var(--color-red);
		font-size: 0.74rem;
	}
	.foot {
		display: flex;
		justify-content: flex-end;
	}
	.ml-auto {
		margin-left: auto;
	}
</style>
