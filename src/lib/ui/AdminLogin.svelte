<script>
	import { t } from '#lib/i18n/t.js';
	import { adminMode, openAdmin } from './admin-mode.svelte.js';

	/**
	 * Le mot de passe admin et UNLOCK, là où l'on en a besoin : le terminal, l'assistant, les réglages.
	 * Quand le mode admin ne peut pas s'ouvrir, la raison à la place du formulaire.
	 * @type {{ onopen?: () => void }}
	 */
	let { onopen } = $props();

	let password = $state('');
	let message = $state('');
	let busy = $state(false);

	/** @param {SubmitEvent} event */
	async function submit(event) {
		event.preventDefault();
		busy = true;
		message = '';
		const refused = await openAdmin(password);
		busy = false;
		if (refused) {
			message = refused;
			return;
		}
		password = '';
		onopen?.();
	}
</script>

{#if adminMode.closedBy === 'outside'}
	<p class="why">
		{t(
			'Le mode admin ne s’ouvre que depuis le réseau local, et cette visite vient de l’extérieur.'
		)}
	</p>
{:else if adminMode.closedBy === 'readonly'}
	<p class="why">
		<code>PREEMDESK_READONLY</code>
		{t('est actif : l’écriture et le mode admin sont désactivés.')}
	</p>
{:else if adminMode.closedBy === 'password'}
	<p class="why">
		{t('Le mode admin s’ouvre avec le mot de passe admin, et il n’y en a pas encore.')}
		{t('Crée-le dans les')} <a href="/settings">{t('réglages')}</a>
		{t('(premier lancement, avec le code du journal du conteneur), puis recharge la page.')}
	</p>
{:else}
	<form class="login font-mono" onsubmit={submit}>
		<label class="field">
			<span class="cw-label">{t('Mot de passe admin')}</span>
			<input type="password" autocomplete="current-password" required bind:value={password} />
		</label>
		<button type="submit" class="cw-card-action" data-active disabled={busy || !password}
			>UNLOCK</button
		>
		<p class="message" role="status">{message}</p>
		<p class="hint">
			{t('Se reverrouille après {n} min d’inactivité.', { n: adminMode.idleMinutes })}
		</p>
	</form>
{/if}

<style>
	.login {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: 0.4rem 0.6rem;
		font-size: 0.72rem;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.field input {
		min-width: 0;
		min-height: 2rem;
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font: inherit;
	}
	.field input:focus-visible {
		outline: 1px solid var(--acc);
	}
	.login button {
		min-height: 2rem;
	}
	.message,
	.hint {
		grid-column: 1 / -1;
		margin: 0;
		overflow-wrap: anywhere;
	}
	.message {
		color: var(--color-red);
	}
	.hint {
		color: var(--color-label);
		font-size: 0.65rem;
	}
	.why {
		margin: 0;
		font-size: 0.78rem;
		line-height: 1.5;
		overflow-wrap: anywhere;
	}
	.why code,
	.why a {
		color: var(--acc);
		font: inherit;
	}
	@media (pointer: coarse) {
		.field input,
		.login button {
			min-height: 44px;
		}
	}
</style>
