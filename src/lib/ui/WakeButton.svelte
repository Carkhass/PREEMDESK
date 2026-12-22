<script>
	import { t } from '#lib/i18n/t.js';
	import { wakeDevice, wakeProgress, wakeState } from './wake.svelte.js';

	/**
	 * RÉVEILLER, confirmé sur place, puis ce qu'il en est : l'appareil est attendu, revenu, ou muet. Rien
	 * pour un appareil qui n'est pas autorisé.
	 * @type {{ id: string }}
	 */
	let { id } = $props();

	const device = $derived(wakeState.devices.find((d) => d.id === id && d.allowed));
	const progress = $derived(device ? wakeProgress(device) : null);
	/** L'appareil dont on demande confirmation : changer d'appareil l'annule. */
	let asked = $state('');
	let busy = $state(false);
	let message = $state('');

	$effect(() => {
		void id;
		asked = '';
		message = '';
	});

	async function send() {
		busy = true;
		message = (await wakeDevice(id)) ?? '';
		busy = false;
		asked = '';
	}
</script>

{#if device}
	<div class="wake font-mono">
		{#if !device.online && progress !== 'waiting'}
			{#if asked === id}
				<button type="button" class="cw-card-action" data-active disabled={busy} onclick={send}
					>{t('CONFIRMER')}</button
				>
				<button type="button" class="cw-card-action" disabled={busy} onclick={() => (asked = '')}
					>{t('ANNULER')}</button
				>
			{:else}
				<button
					type="button"
					class="cw-card-action"
					data-active
					aria-label={t('Réveiller {name}', { name: device.name })}
					onclick={() => {
						asked = id;
						message = '';
					}}>{t('RÉVEILLER')}</button
				>
			{/if}
		{/if}
		<p role="status">
			{#if message}{message}
			{:else if progress === 'waiting'}{t('Paquet envoyé, en attente de l’appareil…')}
			{:else if progress === 'back'}{t('Revenu en ligne.')}
			{:else if progress === 'silent' && device.online === null}{t(
					'Paquet envoyé. Aucune source ne dit si l’appareil est revenu.'
				)}
			{:else if progress === 'silent'}{t(
					'Pas revenu. Vérifie le Wake-on-LAN de l’appareil et, sous Docker, le chemin du paquet (voir le guide).'
				)}{/if}
		</p>
	</div>
{/if}

<style>
	.wake {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 0.6rem;
	}
	.wake .cw-card-action {
		justify-content: center;
	}
	p {
		margin: 0;
		font-size: 0.75rem;
		line-height: 1.4;
	}
	p:empty {
		display: none;
	}
</style>
