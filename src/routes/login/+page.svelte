<script>
	import { tick } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	import { cardVars } from '#lib/theme/appearance.js';
	import { themeVars } from '#lib/theme/themes.js';
	import Panel from '#lib/ui/Panel.svelte';

	let { data } = $props();

	const rootStyle = $derived(
		`${themeVars(data.appearance)};${cardVars(data.appearance)};--glow:${data.appearance.glowLevel / 100}`
	);

	let password = $state('');
	/** @type {HTMLInputElement | undefined} */
	let passwordInput = $state();
	let busy = $state(false);
	let message = $state('');

	/** @param {SubmitEvent} event */
	async function login(event) {
		event.preventDefault();
		busy = true;
		message = '';
		const response = await fetch('/api/auth', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ password })
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		password = '';
		busy = false;
		// Une navigation complète : la page d'accueil se charge avec la nouvelle session.
		if (result?.ok) location.assign(data.to);
		else {
			message = result?.message ?? t('Connexion impossible.');
			await tick();
			passwordInput?.focus();
		}
	}
</script>

<svelte:head><title>{data.title} · {t('Accès')}</title></svelte:head>

<div class="page" class:still={!data.appearance.animations} style={rootStyle}>
	<main class="narrow">
		<Panel tag={t('ACCÈS')}>
			{#snippet aside()}
				<!-- Le nom du tableau de bord, à droite de l'étiquette, comme l'état d'une carte. -->
				<p class="brand font-mono">{data.title}</p>
			{/snippet}
			{#if data.password}
				<form class="login" onsubmit={login}>
					<label class="field">
						<span class="label">{t('Mot de passe')}</span>
						<!-- svelte-ignore a11y_autofocus -->
						<input
							class="input font-mono"
							type="password"
							autocomplete="current-password"
							autofocus
							required
							bind:this={passwordInput}
							bind:value={password}
						/>
					</label>
					<div class="login-foot">
						<p class="message" role="alert" aria-live="assertive">{message}</p>
						<div class="cw-chain">
							<button type="submit" class="cmd save cw-chain-item" disabled={busy || !password}
								>{t('ENTRER')}</button
							>
						</div>
					</div>
				</form>
			{:else}
				<p class="note font-mono">
					{t(
						'L’accès à ce tableau de bord passe par ton proxy d’authentification. Utilise l’adresse protégée par celui-ci.'
					)}
				</p>
			{/if}
		</Panel>
	</main>
</div>

<style>
	/*
	 * L'image d'accueil de Preemdesk, le logo en haut : la carte se pose dans le tiers bas. Au-delà de
	 * l'image, un fond sombre.
	 */
	/* La place au-dessus de la carte est un espacement de la page : une marge de la carte la ferait descendre. */
	.page {
		position: relative;
		min-height: 100dvh;
		padding: max(66dvh, 18rem) 0 2rem;
		background: #04030a url('/login.webp') center top / cover no-repeat;
	}
	.narrow {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		width: min(26rem, calc(100% - 2rem));
		margin: 0 auto;
	}
	/* Plus haut que large (téléphone en portrait) : l'image entière en haut, la carte dessous, sans recadrer le logo. */
	@media (max-aspect-ratio: 4/3) {
		.page {
			padding-top: calc(55.8vw + 1.5rem);
			background-size: 100% auto;
		}
	}
	/* Un titre long revient à la ligne, aligné à droite, plutôt que de pousser l'étiquette. */
	.brand {
		margin: 0;
		color: var(--color-bright);
		font-size: 0.85rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-align: right;
		overflow-wrap: anywhere;
	}
	.login {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}
	.login-foot {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.8rem;
	}
	.message {
		flex: 1;
		margin: 0;
		color: var(--color-red);
		font-family: var(--font-mono);
		font-size: 0.75rem;
	}
	.note {
		margin: 0;
		color: var(--color-label);
		font-size: 0.8rem;
		line-height: 1.5;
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
		min-height: var(--hit);
		padding: 0 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.85rem;
	}
	.input:focus-visible {
		border-color: var(--acc);
		outline: 1px solid var(--acc);
	}
	.cmd {
		min-height: 2.2rem;
		padding: 0 1rem;
		background: var(--acc-fill);
		color: #000;
		font-size: 0.72rem;
		font-weight: 700;
	}
	.cmd:disabled {
		opacity: 0.45;
		cursor: default;
	}
	@media (pointer: coarse) {
		.cmd {
			min-height: 44px;
		}
	}
</style>
