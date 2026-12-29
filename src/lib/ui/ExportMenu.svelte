<script>
	import { t } from '#lib/i18n/t.js';
	import { placeMenu } from '#lib/ui/place-menu.js';

	/**
	 * Bouton + popover compact d'export SVG / PNG avec option d'anonymisation.
	 * @type {{
	 *   onexport: (format: 'svg' | 'png', anonymized: boolean) => Promise<void> | void,
	 *   align?: 'start' | 'end'
	 * }}
	 */
	let { onexport, align = 'end' } = $props();

	const menuId = $props.id();
	let anonymized = $state(false);
	let busy = $state(false);
	let status = $state('');
	/** @type {HTMLElement | undefined} */
	let trigger = $state();
	/** @type {HTMLElement | undefined} */
	let menu = $state();

	function place() {
		if (trigger && menu) placeMenu(trigger, menu, 6, align);
	}

	/** @param {'svg' | 'png'} format */
	async function run(format) {
		if (busy) return;
		busy = true;
		status = '';
		try {
			await onexport(format, anonymized);
			status = t('Export {fmt} prêt.', { fmt: format.toUpperCase() });
		} catch {
			status = t('Export impossible.');
		} finally {
			busy = false;
		}
	}
</script>

<button
	bind:this={trigger}
	type="button"
	class="cw-card-action export-btn"
	popovertarget="{menuId}-export"
	title={t('Exporter le schéma en SVG ou PNG')}
	aria-label={t('Exporter le schéma en SVG ou PNG')}
>
	<svg viewBox="0 0 24 24" aria-hidden="true">
		<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3" />
	</svg>
	<span>{t('EXPORT')}</span>
</button>

<div
	bind:this={menu}
	id="{menuId}-export"
	popover
	role="dialog"
	class="cw-panel cw-menu cw-settings export-pop"
	aria-label={t('Options d’export')}
	onbeforetoggle={place}
	ontoggle={place}
>
	<div class="panel-head flex items-center justify-between gap-3">
		<h2 class="cw-tag">{t('EXPORTER')}</h2>
		<button
			type="button"
			class="close cw-card-action"
			popovertarget="{menuId}-export"
			popovertargetaction="hide">{t('FERMER')} <span aria-hidden="true">✕</span></button
		>
	</div>
	<div class="export-body">
		<label class="toggle">
			<input type="checkbox" bind:checked={anonymized} />
			<span>
				<strong>{t('Anonymiser le schéma')}</strong>
				<small
					>{t(
						'Remplace les noms, adresses, numéros et textes écrits à la main ; garde les rôles, les états et les mesures.'
					)}</small
				>
			</span>
		</label>
		<div class="btns cw-chain">
			<button type="button" class="cmd cw-chain-item" disabled={busy} onclick={() => run('svg')}
				>{t('TÉLÉCHARGER SVG')}</button
			>
			<button
				type="button"
				class="cmd save cw-chain-item"
				disabled={busy}
				onclick={() => run('png')}>{t('TÉLÉCHARGER PNG')}</button
			>
		</div>
		{#if status}
			<p class="status font-mono" role="status">{status}</p>
		{/if}
	</div>
</div>

<style>
	.export-btn {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-size: var(--text-micro);
		letter-spacing: 0.08em;
	}
	.export-btn svg {
		width: 0.85rem;
		height: 0.85rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.export-pop {
		position: fixed;
		inset: auto;
		width: min(21rem, calc(100vw - 1rem));
		margin: 0;
		border: 0;
	}
	.export-body {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding-top: 0.35rem;
	}
	.toggle {
		display: flex;
		align-items: flex-start;
		gap: 0.55rem;
		cursor: pointer;
		color: var(--color-ink);
		font-size: 0.82rem;
	}
	.toggle input {
		margin-top: 0.2rem;
		accent-color: var(--acc);
	}
	.toggle strong {
		display: block;
		color: var(--color-bright);
		font-weight: 600;
	}
	.toggle small {
		display: block;
		color: var(--color-muted);
		font-size: 0.72rem;
	}
	.btns {
		display: flex;
		flex-wrap: wrap;
	}
	.status {
		margin: 0;
		color: var(--color-green);
		font-size: 0.72rem;
	}
</style>
