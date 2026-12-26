<script>
	import { t } from '#lib/i18n/t.js';
	import BrandBadge from './BrandBadge.svelte';

	/**
	 * Écran d'accueil au premier démarrage, tant qu'aucune source ni aucun service n'est configuré :
	 * invite proprement à ouvrir /settings pour brancher son homelab, ou à explorer la démo en 1 clic.
	 * @type {{
	 *   canConfigure: boolean,
	 *   storageError?: boolean,
	 *   ondemo: () => void
	 * }}
	 */
	let { canConfigure, storageError = false, ondemo } = $props();
</script>

<section class="welcome" aria-label={t('Initialisation de Preemdesk')}>
	<div class="card">
		<div class="card-top">
			<span class="tag font-mono">{t('INITIALISATION//PREMIER LANCEMENT')}</span>
			<span class="status font-mono">
				<span class="dot" aria-hidden="true"></span>
				{t('EN VEILLE · AUCUNE SOURCE')}
			</span>
		</div>

		<div class="hero">
			<div class="badge"><BrandBadge /></div>
			<h1>{t('Un dashboard preem pour ton homelab, choom.')}</h1>
			<p class="sub">
				{t(
					'Ton instance tourne proprement, sans télémétrie. Branche tes premiers services pour donner vie à tes desks, au biomoniteur POULS et à la topologie.'
				)}
			</p>
		</div>

		<div class="steps">
			<div class="step">
				<div class="step-num font-mono">01//{t('ACCÈS')}</div>
				<div class="step-title">{t('Créer le mot de passe admin')}</div>
				<p class="step-desc font-mono">
					{t('Récupère le code unique dans')} <code>docker logs preemdesk</code>
					{t('et déverrouille')} <code>/settings</code>.
				</p>
			</div>
			<div class="step">
				<div class="step-num font-mono">02//{t('SOURCES')}</div>
				<div class="step-title">{t('Brancher tes API')}</div>
				<p class="step-desc font-mono">
					{t('Scanne ton réseau local, importe un')} <code>docker-compose.yml</code>
					{t('ou')} <code>Homepage</code>, {t('ou ajoute Proxmox, Docker, *arr et Home Assistant.')}
				</p>
			</div>
			<div class="step">
				<div class="step-num font-mono">03//{t('PLATEAU')}</div>
				<div class="step-title">{t('Façonner tes desks')}</div>
				<p class="step-desc font-mono">
					{t('Dispose et redimensionne tes cartes visuellement : ton')}
					<code>preemdesk.yaml</code>
					{t('reste la seule source de vérité.')}
				</p>
			</div>
		</div>

		{#if storageError}
			<div class="storage-warn font-mono" role="alert">
				<strong>{t('Dossier /data non inscriptible (UID 1000)')}</strong> —
				{t('Utilise un volume Docker nommé')} <code>preemdesk_data:/data</code>
				{t('ou donne les droits au dossier hôte puis recharge :')}
				<code>sudo chown -R 1000:1000 ./data</code>
			</div>
		{/if}

		<div class="actions">
			{#if canConfigure}
				<a class="btn-primary font-mono" href="/settings">{t('OUVRIR LES RÉGLAGES')} →</a>
			{/if}
			<button type="button" class="btn-secondary font-mono" onclick={ondemo}>
				{t('EXPLORER LA DÉMO INTERACTIVE')}
			</button>
		</div>

		{#if canConfigure}
			<div class="discover font-mono">
				<a class="discover-link" href="/settings?tab=sources&open=scan"
					>{t('SCANNER LE RÉSEAU')} →</a
				>
				<span aria-hidden="true">·</span>
				<a class="discover-link" href="/settings?tab=services&open=compose"
					>{t('IMPORTER DOCKER COMPOSE')} →</a
				>
			</div>
		{/if}

		<p class="hint font-mono">
			{t('onboarding.lang.hint')}
		</p>
	</div>
</section>

<style>
	.welcome {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.5rem;
		min-height: 0;
	}
	.card {
		width: min(52rem, 100%);
		background: color-mix(in srgb, #090c14 calc(var(--card-opacity, 0.95) * 100%), transparent);
		border: 1px solid color-mix(in srgb, var(--sec) 44%, transparent);
		clip-path: polygon(
			0 0,
			calc(100% - 20px) 0,
			100% 20px,
			100% 100%,
			20px 100%,
			0 calc(100% - 20px)
		);
		padding: 2rem 2.75rem 2.25rem;
		box-shadow: 0 24px 60px rgb(0 0 0 / 0.72);
	}
	.card-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-bottom: 1.75rem;
	}
	.tag {
		display: inline-flex;
		align-items: center;
		padding: 0.35rem 1.1rem;
		background: linear-gradient(90deg, var(--acc), var(--sec));
		color: #06070c;
		font-weight: 700;
		font-size: 0.72rem;
		letter-spacing: 0.16em;
		clip-path: polygon(0 0, 100% 0, calc(100% - 10px) 100%, 0 100%);
	}
	.status {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.7rem;
		letter-spacing: 0.14em;
		color: var(--sec);
	}
	.dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 999px;
		background: var(--color-green);
		box-shadow: 0 0 10px var(--color-green);
	}
	.hero {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		margin-bottom: 1.75rem;
	}
	.badge {
		width: min(17rem, 72%);
		margin-bottom: 0.9rem;
		filter: var(--no-glow, drop-shadow(0 0 18px color-mix(in srgb, var(--acc) 26%, transparent)));
	}
	h1 {
		margin: 0 0 0.45rem;
		font-size: clamp(1.35rem, 2.4vw, 1.75rem);
		font-weight: 700;
		letter-spacing: 0.04em;
		color: var(--color-bright);
	}
	.sub {
		margin: 0;
		max-width: 35rem;
		font-size: 1.02rem;
		line-height: 1.45;
		color: var(--color-ink);
	}
	.steps {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.85rem;
		margin-bottom: 1.8rem;
	}
	.step {
		background: rgb(15 20 32 / 0.78);
		border: 1px solid color-mix(in srgb, var(--sec) 22%, transparent);
		padding: 0.95rem 1rem 1.05rem;
	}
	.step-num {
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		color: var(--acc);
		margin-bottom: 0.35rem;
	}
	.step-title {
		font-size: 1.05rem;
		font-weight: 700;
		color: var(--color-bright);
		margin-bottom: 0.35rem;
	}
	.step-desc {
		margin: 0;
		font-size: 0.72rem;
		line-height: 1.5;
		color: var(--color-label);
	}
	.step-desc code {
		color: var(--sec);
		background: color-mix(in srgb, var(--sec) 10%, transparent);
		padding: 0.05rem 0.3rem;
	}
	.storage-warn {
		margin-bottom: 1.35rem;
		padding: 0.85rem 1rem;
		border: 1px solid color-mix(in srgb, var(--color-warn) 60%, transparent);
		background: color-mix(in srgb, var(--color-warn) 10%, transparent);
		color: var(--color-bright);
		font-size: 0.74rem;
		line-height: 1.55;
		text-align: center;
	}
	.storage-warn strong {
		color: var(--color-warn);
	}
	.storage-warn code {
		color: var(--acc);
		background: rgb(0 0 0 / 0.35);
		padding: 0.05rem 0.35rem;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0.85rem;
	}
	.btn-primary,
	.btn-secondary {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.8rem 1.65rem;
		font-size: 0.78rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-decoration: none;
		cursor: pointer;
		clip-path: polygon(
			0 0,
			calc(100% - 10px) 0,
			100% 10px,
			100% 100%,
			10px 100%,
			0 calc(100% - 10px)
		);
		transition:
			filter 0.15s ease,
			background 0.15s ease;
	}
	.btn-primary {
		background: var(--acc);
		color: #06070c;
		border: 0;
		box-shadow: var(--no-glow, 0 0 22px color-mix(in srgb, var(--acc) 28%, transparent));
	}
	.btn-primary:hover,
	.btn-primary:focus-visible {
		filter: brightness(1.1);
	}
	.btn-secondary {
		background: color-mix(in srgb, var(--sec) 8%, transparent);
		color: var(--sec);
		border: 1px solid color-mix(in srgb, var(--sec) 48%, transparent);
	}
	.btn-secondary:hover,
	.btn-secondary:focus-visible {
		background: color-mix(in srgb, var(--sec) 16%, transparent);
	}
	.discover {
		margin-top: 0.9rem;
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 0.55rem;
		font-size: 0.72rem;
		letter-spacing: 0.08em;
		color: var(--color-muted);
	}
	.discover-link {
		color: var(--sec);
		text-decoration: none;
	}
	.discover-link:hover,
	.discover-link:focus-visible {
		color: var(--acc);
		text-decoration: underline;
	}
	.hint {
		margin: 1.35rem 0 0;
		text-align: center;
		font-size: 0.72rem;
		color: var(--color-label);
	}
	@media (max-width: 780px) {
		.card {
			padding: 1.4rem 1.25rem 1.6rem;
		}
		.steps {
			grid-template-columns: 1fr;
		}
	}
</style>
