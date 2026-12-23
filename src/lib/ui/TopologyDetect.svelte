<script>
	import { t } from '#lib/i18n/t.js';
	/**
	 * La détection propose, l'utilisateur choisit. Elle ne fait qu'ajouter au YAML : retirer un nœud
	 * se fait dans le fichier, et rien n'est écrit sans le bouton.
	 * @type {{ onsave: (topology: { nodes: any[], links: any[] }) => Promise<string | null> }}
	 */
	let { onsave } = $props();

	let found = $state(/** @type {{ nodes: any[], links: any[], total: number } | null} */ (null));
	let loading = $state(false);
	let saving = $state(false);
	let message = $state('');
	/** Propositions écartées : tout est coché au départ. */
	let refused = $state(/** @type {string[]} */ ([]));

	/** @param {any} link */
	const linkKey = (link) => `${link.from}|${link.to}|${link.kind}`;

	async function detect() {
		loading = true;
		message = '';
		refused = [];
		try {
			const response = await fetch('/api/topology');
			if (!response.ok) throw new Error(String(response.status));
			found = await response.json();
		} catch {
			found = null;
			message = t('Impossible de lancer la détection : aucune modification effectuée.');
		}
		loading = false;
	}

	/** @param {string} key */
	function toggle(key) {
		refused = refused.includes(key) ? refused.filter((k) => k !== key) : [...refused, key];
	}

	const chosenNodes = $derived(
		(found?.nodes ?? []).filter((node) => !refused.includes(`node:${node.id}`))
	);
	const chosenLinks = $derived(
		(found?.links ?? []).filter((link) => {
			if (refused.includes(`link:${linkKey(link)}`)) return false;
			// Un lien ne survit pas à un nœud écarté.
			return ![link.from, link.to].some((id) => refused.includes(`node:${id}`));
		})
	);
	const count = $derived(chosenNodes.length + chosenLinks.length);
	const empty = $derived(found && !found.nodes.length && !found.links.length);

	async function save() {
		saving = true;
		const error = await onsave({ nodes: chosenNodes, links: chosenLinks });
		saving = false;
		if (error) {
			message = error;
			return;
		}
		message = t(
			{ one: '{n} élément ajouté au YAML.', other: '{n} éléments ajoutés au YAML.' },
			{ n: count }
		);
		found = null;
	}

	/** @param {any} link */
	const linkText = (link) =>
		`${link.from} → ${link.to} · ${link.kind}${link.label ? ` · ${link.label}` : ''}`;
</script>

<div
	id="edit-topology"
	class="detect font-mono"
	role="dialog"
	aria-label={t('Détection de la topologie')}
	popover
>
	<div class="head">
		<h2 class="cw-tag">{t('TOPOLOGIE')}</h2>
		<button
			type="button"
			class="close cw-card-action"
			popovertarget="edit-topology"
			popovertargetaction="hide">{t('FERMER')} <span aria-hidden="true">✕</span></button
		>
	</div>
	<p class="note">
		{t(
			'Lit tes sources configurées (Proxmox, Cloudflare, Caddy, AdGuard, Portainer, Frigate) et propose ce qui manque dans le YAML. Les liens que ces sources ne connaissent pas restent à déclarer.'
		)}
	</p>
	<button type="button" class="cmd cw-card-action" disabled={loading} onclick={detect}
		>{loading ? t('DÉTECTION…') : t('DÉTECTER LA TOPOLOGIE')}</button
	>

	{#if empty}
		<p class="note">
			{t('Aucun nouvel élément détecté : le YAML contient déjà tout ce que tes sources exposent.')}
		</p>
	{:else if found}
		<div class="lists">
			{#if found.nodes.length}
				<h3>{t('NŒUDS')}</h3>
				{#each found.nodes as node (node.id)}
					<label class="row">
						<input
							type="checkbox"
							checked={!refused.includes(`node:${node.id}`)}
							onchange={() => toggle(`node:${node.id}`)}
						/>
						<span>{node.name}</span><small>{node.kind}{node.ip ? ` · ${node.ip}` : ''}</small>
					</label>
				{/each}
			{/if}
			{#if found.links.length}
				<h3>{t('LIENS')}</h3>
				{#each found.links as link (linkKey(link))}
					<label class="row">
						<input
							type="checkbox"
							checked={!refused.includes(`link:${linkKey(link)}`)}
							onchange={() => toggle(`link:${linkKey(link)}`)}
						/>
						<span>{linkText(link)}</span>
					</label>
				{/each}
			{/if}
		</div>
		<button type="button" class="cmd save cw-card-action" disabled={saving || !count} onclick={save}
			>{t(
				{ one: 'AJOUTER {n} ÉLÉMENT AU YAML', other: 'AJOUTER {n} ÉLÉMENTS AU YAML' },
				{ n: count }
			)}</button
		>
	{/if}
	{#if message}<p class="note" role="status">{message}</p>{/if}
</div>

<style>
	/* Même fenêtre que la bibliothèque, juste à côté dans la barre d'édition. */
	.detect {
		position: fixed;
		inset: 4.5rem 1.25rem auto auto;
		width: min(34rem, calc(100vw - 2.5rem));
		max-height: calc(100dvh - 5.5rem);
		margin: 0;
		padding: 0.8rem;
		overflow-y: auto;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
		font-size: 0.8rem;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		margin-bottom: 0.6rem;
	}
	.close {
		min-height: 2.2rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.72rem;
	}
	.close:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.2);
	}
	.note {
		margin: 0 0 0.6rem;
		color: var(--color-label);
		line-height: 1.4;
	}
	.cmd {
		width: 100%;
		min-height: max(2.25rem, 32px);
		margin-bottom: 0.6rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.72rem;
		cursor: pointer;
	}
	.cmd:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.2);
	}
	.cmd:disabled {
		cursor: default;
	}
	.save,
	.save:hover:not(:disabled) {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	h3 {
		margin: 0.5rem 0 0.2rem;
		color: var(--color-label);
		font-size: 0.68rem;
		font-weight: 400;
		letter-spacing: 0.16em;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 1.8rem;
		color: var(--color-bright);
		cursor: pointer;
	}
	.row input {
		flex: none;
		width: 1rem;
		height: 1rem;
		accent-color: var(--acc);
	}
	.row small {
		margin-left: auto;
		color: var(--color-label);
	}
	.lists {
		margin-bottom: 0.6rem;
	}
	@media (pointer: coarse) {
		.row {
			min-height: 44px;
		}
		.cmd {
			min-height: 44px;
		}
	}
</style>
