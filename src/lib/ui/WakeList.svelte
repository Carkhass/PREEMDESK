<script>
	import { t } from '#lib/i18n/t.js';
	import WakeButton from './WakeButton.svelte';
	import { allowWake, loadWake, wakeState } from './wake.svelte.js';

	/** Réglages › MODE ADMIN : les appareils que Preemdesk a le droit de réveiller, et de quoi le faire. */

	let message = $state('');
	$effect(() => {
		loadWake().then((refused) => (message = refused ?? ''));
	});

	/** @param {Event & { currentTarget: HTMLInputElement }} event @param {string} id */
	async function toggle({ currentTarget: input }, id) {
		const refused = await allowWake(id, input.checked);
		message = refused ?? '';
		if (refused) input.checked = !input.checked;
	}
</script>

<section class="wakes" aria-labelledby="wakes-title">
	<h3 class="cw-label" id="wakes-title">{t('RÉVEIL RÉSEAU')}</h3>
	{#if wakeState.enabled === false}
		<p>
			{t('Les actions sont coupées. Pour les permettre, donne au serveur la variable')}
			<code>PREEMDESK_ACTIONS=1</code>.
		</p>
	{:else if wakeState.enabled}
		<p>
			{wakeState.devices.length
				? t(
						'Coche les appareils à pouvoir réveiller ; le bouton est aussi dans leur fiche, carte Réseau local.'
					)
				: t(
						'Aucun appareil filaire connu. Déclare une box ou un routeur, ou écris les adresses MAC dans le YAML (actions.wake.devices).'
					)}
		</p>
		{#if wakeState.devices.length}
			<ul class="m-0 list-none p-0">
				{#each wakeState.devices as device (device.id)}
					<li>
						<label>
							<input
								type="checkbox"
								checked={device.allowed}
								onchange={(event) => toggle(event, device.id)}
							/>
							<span class="name">{device.name}</span>
							{#if device.online !== null}<span class="state font-mono" class:on={device.online}
									>{device.online ? t('EN LIGNE') : t('HORS LIGNE')}</span
								>{/if}
						</label>
						<WakeButton id={device.id} />
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
	<p class="message" role="status">{message}</p>
</section>

<style>
	.wakes {
		flex: 1 1 100%;
		min-width: 0;
		padding-top: 0.6rem;
		border-top: 1px solid var(--color-line);
	}
	h3,
	p {
		margin: 0;
	}
	p {
		margin-top: 0.3rem;
		font-size: 0.85rem;
		line-height: 1.4;
	}
	.message:empty {
		display: none;
	}
	ul {
		max-height: 18rem;
		margin-top: 0.4rem;
		overflow-y: auto;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 0.75rem;
	}
	label {
		flex: 1 1 12rem;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		min-height: 44px;
		cursor: pointer;
	}
	input {
		flex: none;
		width: 1.1rem;
		height: 1.1rem;
		accent-color: var(--acc);
	}
	.name {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.state {
		flex: none;
		color: var(--color-label);
		font-size: 0.7rem;
	}
	.state.on {
		color: var(--color-green);
	}
</style>
