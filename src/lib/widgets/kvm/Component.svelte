<script>
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * KVM sur IP (PiKVM, JetKVM, NanoKVM) : état ATX, signal HDMI, ISO virtuel, aperçu vidéo
	 * et ouverture directe de la console (actions ATX réservées au mode admin + PREEMDESK_ACTIONS=1).
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   admin?: boolean,
	 *   onsent?: () => void
	 * }}
	 */
	let { data, status, admin = false, onsent } = $props();

	const kvms = $derived(/** @type {any[]} */ (data?.kvms ?? []));
	let busy = $state('');
	let note = $state('');
	let failed = $state(false);
	/** @type {HTMLElement | undefined} */
	let list = $state();

	const LABELS = { on: 'ATX ON', off: 'ATX OFF', reset: 'RESET' };
	/** Un double-clic, même lent, ne confirme pas. */
	const GUARD_MS = 600;
	const DISARM_MS = 4000;
	/**
	 * L'impulsion qui attend sa confirmation, figée au premier clic : un relevé qui change l'état de la machine
	 * ne change pas l'ordre armé.
	 * @type {{ source: string, slot: 'power' | 'reset', action: 'on' | 'off' | 'reset', at: number } | null}
	 */
	let armed = $state.raw(null);

	$effect(() => {
		if (!armed) return;
		const timer = setTimeout(() => (armed = null), DISARM_MS);
		return () => clearTimeout(timer);
	});
	// Mode admin refermé, KVM hors ligne ou retiré : l'armement tombe.
	$effect(() => {
		const source = armed?.source;
		if (source && !(admin && kvms.some((k) => k.id === source && k.online && k.canControl))) {
			armed = null;
		}
	});

	/**
	 * Premier clic : le bouton devient CONFIRMER, son voisin ANNULER, sans que rien ne bouge.
	 * @param {MouseEvent} event @param {any} k @param {'power' | 'reset'} slot
	 */
	function press(event, k, slot) {
		if (busy) return;
		if (armed?.source !== k.id) {
			const action = slot === 'reset' ? 'reset' : k.atxPower ? 'off' : 'on';
			armed = { source: k.id, slot, action, at: Date.now() };
			note = '';
		} else if (armed?.slot !== slot) {
			armed = null;
		} else if (event.detail <= 1 && Date.now() - armed.at >= GUARD_MS) {
			const { source, action } = armed;
			armed = null;
			sendAtx(source, action);
		}
	}

	/** @param {string} source @param {'on' | 'off' | 'reset'} action */
	async function sendAtx(source, action) {
		if (!admin || busy) return;
		busy = `${source}:${action}`;
		note = '';
		failed = true;
		try {
			const res = await fetch('/api/hardware/atx', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ source, action })
			});
			const body = await res.json().catch(() => null);
			if (!res.ok) note = body?.message || t('Action ATX refusée.');
			else {
				failed = false;
				note = body?.message || t('Impulsion ATX envoyée.');
				onsent?.();
			}
		} catch {
			note = t('KVM injoignable.');
		} finally {
			busy = '';
		}
	}
</script>

<svelte:window
	onkeydowncapture={(event) => {
		if (!armed || event.key !== 'Escape') return;
		// Échap annule l'ordre, sans fermer aussi la vue du desk.
		event.stopPropagation();
		armed = null;
	}}
	onclickcapture={(event) => {
		if (armed && !list?.contains(/** @type {Node} */ (event.target))) armed = null;
	}}
/>

<Panel
	tag={kvms.length === 1 ? 'KVM' : t('KVM // IP')}
	source={kvms.length === 1 ? kvms[0].name : undefined}
	{status}
	hasData={!!data}
>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			<b class="text-bright">{data?.online ?? 0}</b> / {data?.total ?? kvms.length}
			{t('en ligne')}
		</span>
	{/snippet}

	{#if !kvms.length}
		<p class="empty font-mono">{t('Aucun KVM sur IP configuré.')}</p>
	{:else}
		<ul class="kvms font-mono" bind:this={list}>
			{#each kvms as k (k.id)}
				<li class="kvm" class:offline={!k.online} data-search>
					<div class="head">
						<span class="title">
							<span class="dot" aria-hidden="true"></span>
							<b>{k.name}</b>
							<span class="chip">{k.engine}</span>
						</span>
						<span class="badges">
							{#if k.atxPower !== null}
								<span class="atx" class:on={k.atxPower}>
									{k.atxPower ? 'ATX ON' : 'ATX OFF'}
								</span>
							{/if}
							{#if k.resolution}
								<span class="res">{k.resolution}</span>
							{:else if !k.online}
								<span class="down">{t('HORS LIGNE')}</span>
							{/if}
						</span>
					</div>

					{#if k.online}
						<div class="meta-row">
							<span>
								{t('{label} :', { label: 'HDMI' })}
								<b class:ok={k.hdmiReady}>{k.hdmiReady ? t('ACTIF') : t('AUCUN SIGNAL')}</b>
							</span>
							{#if k.msdImage}
								<span class="iso" title={k.msdImage}
									>{t('{label} :', { label: 'ISO' })} <b>{k.msdImage}</b></span
								>
							{:else}
								<span>{t('{label} :', { label: 'ISO' })} <b>{t('aucune')}</b></span>
							{/if}
						</div>

						{#if k.hasSnapshot}
							<div class="preview">
								<img
									src="/api/hardware/snapshot?kind=kvm&source={encodeURIComponent(k.id)}"
									alt={t('Aperçu HDMI de {name}', { name: k.name })}
									loading="lazy"
								/>
							</div>
						{/if}

						<div class="actions">
							{#if admin && k.canControl}
								{@const order = armed?.source === k.id ? armed : null}
								{#each ['power', 'reset'] as slot (slot)}
									{@const asked = order?.slot === slot}
									<button
										type="button"
										class="act"
										class:warn={slot === 'reset'}
										class:armed={asked}
										aria-disabled={busy !== ''}
										aria-describedby={asked ? `atx-${k.id}` : undefined}
										onclick={(event) => press(event, k, /** @type {'power' | 'reset'} */ (slot))}
										onkeydown={(event) => {
											// Entrée tenue enfoncée répète le clic : elle ne confirme pas.
											if (event.repeat) event.preventDefault();
										}}
									>
										<span class:off={order}
											>{LABELS[slot === 'reset' ? 'reset' : k.atxPower ? 'off' : 'on']}</span
										><span class:off={!asked}>{t('CONFIRMER')}</span><span
											class:off={!order || asked}>{t('ANNULER')}</span
										>
									</button>
								{/each}
							{/if}
							{#if k.href}
								<a class="console" href={k.href} target="_blank" rel="noopener noreferrer">
									{t('OUVRIR CONSOLE')} ↗
								</a>
							{/if}
						</div>
						{#if armed?.source === k.id}
							<p class="ask" id="atx-{k.id}" role="status">
								{t('Envoyer {action} à {name} ?', {
									action: LABELS[/** @type {NonNullable<typeof armed>} */ (armed).action],
									name: k.name
								})}
							</p>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
		{#if note}
			<p class="note font-mono" class:failed role={failed ? 'alert' : 'status'}>
				{failed ? `✕ ${note}` : note}
			</p>
		{/if}
	{/if}
</Panel>

<style>
	.empty {
		margin: 0;
		padding: 0.4rem 0;
		color: var(--color-label);
		font-size: 0.72rem;
	}
	.kvms {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		font-size: 0.72rem;
	}
	.kvm {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		padding: 0.48rem 0.6rem;
		border: 1px solid var(--color-line-soft);
		background: rgb(255 255 255 / 0.02);
		border-left: 3px solid var(--acc);
	}
	.kvm.offline {
		border-left-color: var(--color-red);
		background: rgb(255 26 26 / 0.08);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.45rem;
	}
	.title {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}
	.title b {
		color: var(--color-bright);
	}
	.dot {
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 999px;
		background: var(--color-green);
		flex: none;
	}
	.kvm.offline .dot {
		background: var(--color-red);
	}
	.chip {
		padding: 0.05rem 0.35rem;
		border: 1px solid var(--color-line);
		color: var(--color-label);
		font-size: 0.6rem;
	}
	.badges {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.64rem;
	}
	.atx {
		padding: 0.06rem 0.38rem;
		border: 1px solid var(--color-line);
		color: var(--color-label);
	}
	.atx.on {
		border-color: rgb(122 212 106 / 0.5);
		color: var(--color-green);
	}
	.res {
		color: var(--sec);
	}
	.down {
		color: var(--color-red);
		font-weight: 700;
	}
	.meta-row {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.4rem;
		color: var(--color-label);
		font-size: 0.66rem;
	}
	.meta-row b {
		color: var(--color-bright);
		font-weight: 500;
	}
	.meta-row b.ok {
		color: var(--color-green);
	}
	.iso {
		max-width: 60%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.preview {
		border: 1px solid var(--color-line-soft);
		background: #020305;
		max-height: 8.5rem;
		overflow: hidden;
	}
	.preview img {
		width: 100%;
		height: 100%;
		max-height: 8.5rem;
		object-fit: contain;
		display: block;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
	}
	.act,
	.console {
		padding: 0.16rem 0.48rem;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.04);
		color: var(--color-bright);
		font: inherit;
		font-size: 0.64rem;
		letter-spacing: 0.06em;
		text-decoration: none;
		cursor: pointer;
	}
	/* Les libellés l'un sur l'autre : CONFIRMER tombe sous le pointeur, à la largeur du plus long. */
	.act {
		display: inline-grid;
		align-items: center;
		justify-items: center;
	}
	.act > span {
		grid-area: 1 / 1;
	}
	.act .off {
		visibility: hidden;
	}
	.act[aria-disabled='true'] {
		opacity: 0.45;
		cursor: default;
	}
	@media (pointer: coarse) {
		.act,
		.console {
			min-height: var(--hit);
		}
		.console {
			display: inline-flex;
			align-items: center;
		}
	}
	.act:hover {
		border-color: var(--acc);
		color: var(--acc);
	}
	.act.warn:hover {
		border-color: var(--color-warn);
		color: var(--color-warn);
	}
	.act.armed,
	.act.armed:hover {
		border-color: var(--color-red);
		background: color-mix(in srgb, var(--color-red) 22%, transparent);
		color: #fff;
	}
	.ask {
		margin: 0;
		color: var(--color-bright);
		overflow-wrap: anywhere;
	}
	.console {
		margin-left: auto;
		border-color: color-mix(in srgb, var(--sec) 55%, transparent);
		color: var(--sec);
	}
	.console:hover {
		background: var(--sec);
		color: #000;
	}
	.note {
		margin: 0.35rem 0 0;
		color: var(--acc);
		font-size: 0.66rem;
	}
	.note.failed {
		color: #ff5a5a;
	}
</style>
