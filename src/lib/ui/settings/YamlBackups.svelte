<script>
	import { invalidateAll } from '$app/navigation';
	import Panel from '#lib/ui/Panel.svelte';
	import { MAX_NAME_LENGTH } from '#lib/config/backups.js';

	/**
	 * Les sauvegardes du YAML : une à chaque écriture (les 20 dernières, plus une par jour sur 14 jours),
	 * et celles qu'on nomme, gardées jusqu'à ce qu'on les supprime. RESTAURER charge une version dans
	 * l'éditeur, sans rien écrire ; TÉLÉCHARGER l'enregistre sur cet appareil.
	 * @type {{ revision: number, onrestore: (file: string, text: string, label: string) => void }}
	 */
	let { revision, onrestore } = $props();

	/** @typedef {import('#lib/config/backups.js').Backup} Backup */

	/** Ce qui a écrit le fichier, en clair. */
	/** @type {Record<string, string>} */
	const CAUSES = {
		interface: 'disposition et cartes',
		appearance: 'apparence',
		sources: 'sources (onglet API)',
		services: 'services',
		yaml: 'onglet YAML',
		notify: 'notifications',
		restore: 'restauration'
	};

	let backups = $state(/** @type {Backup[]} */ ([]));
	let name = $state('');
	let busy = $state(false);
	let notice = $state('');
	/** La sauvegarde dont on confirme la suppression. */
	let confirming = $state(/** @type {string | null} */ (null));

	const when = (/** @type {number} */ at) =>
		new Date(at).toLocaleString('fr-FR', {
			weekday: 'short',
			day: '2-digit',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});
	const labelOf = (/** @type {Backup} */ backup) =>
		backup.name ?? `avant ${CAUSES[backup.cause ?? ''] ?? 'une écriture'}`;

	async function refresh() {
		const response = await fetch('/api/settings/backups').catch(() => null);
		if (response?.status === 401) return invalidateAll();
		const result = await response?.json().catch(() => null);
		if (result?.backups) backups = result.backups;
	}

	/** @param {Record<string, string>} body */
	async function act(body) {
		busy = true;
		notice = '';
		const response = await fetch('/api/settings/backups', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		}).catch(() => null);
		busy = false;
		if (response?.status === 401) return invalidateAll();
		const result = await response?.json().catch(() => null);
		if (!response?.ok || !result?.backups) {
			notice = result?.message ?? `Refusé (${response?.status ?? 'serveur injoignable'}).`;
			return false;
		}
		backups = result.backups;
		return true;
	}

	async function saveNamed() {
		const clean = name.trim();
		if (!clean || busy) return;
		if (await act({ action: 'name', name: clean })) {
			notice = `Version en place sauvegardée sous « ${clean} ».`;
			name = '';
		}
	}

	/** @param {Backup} backup */
	async function restore(backup) {
		const response = await fetch(
			`/api/settings/backups?file=${encodeURIComponent(backup.file)}`
		).catch(() => null);
		if (response?.status === 401) return invalidateAll();
		const result = await response?.json().catch(() => null);
		if (!response?.ok || typeof result?.text !== 'string') {
			notice = result?.message ?? 'Sauvegarde illisible.';
			return;
		}
		notice = '';
		onrestore(backup.file, result.text, `${labelOf(backup)}, ${when(backup.at)}`);
	}

	// À chaque écriture du fichier, une sauvegarde de plus.
	$effect(() => {
		void revision;
		refresh();
	});
</script>

<Panel tag="SAUVEGARDES">
	<p class="text">
		Avant chaque écriture, la version en place est gardée : les 20 dernières, plus une par jour sur
		14 jours. Une version nommée reste jusqu'à ce que tu la supprimes. <code>.env</code> n'est
		jamais sauvegardé : les clés restent des références <code>${'{'}…{'}'}</code>.
	</p>

	<form
		class="name-row"
		onsubmit={(event) => {
			event.preventDefault();
			saveNamed();
		}}
	>
		<label class="field">
			<span class="cw-label">Sauvegarder la version en place sous</span>
			<input
				class="input font-mono"
				bind:value={name}
				maxlength={MAX_NAME_LENGTH}
				placeholder="avant refonte du desk Réseau"
			/>
		</label>
		<div class="cw-chain">
			<button type="submit" class="cmd cw-chain-item" disabled={!name.trim() || busy}
				>SAUVEGARDER</button
			>
			<a class="cmd cw-chain-item" href="/api/settings/backups?file=current&download=1" download
				>TÉLÉCHARGER</a
			>
		</div>
	</form>

	{#if notice}<p class="notice font-mono" role="status">{notice}</p>{/if}

	{#if backups.length}
		<ul class="list">
			{#each backups as backup (backup.file)}
				<li class="row" class:named={backup.kind === 'named'}>
					<span class="when font-mono">{when(backup.at)}</span>
					<span class="what">{labelOf(backup)}</span>
					<span class="actions cw-chain">
						<button type="button" class="cmd cw-chain-item" onclick={() => restore(backup)}
							>RESTAURER</button
						>
						<a
							class="cmd cw-chain-item"
							href="/api/settings/backups?file={encodeURIComponent(backup.file)}&download=1"
							download
							aria-label="Télécharger la sauvegarde du {when(backup.at)}">TÉLÉCHARGER</a
						>
						{#if backup.kind === 'named'}
							<button
								type="button"
								class="cmd cw-chain-item"
								class:danger={confirming === backup.file}
								disabled={busy}
								onclick={async () => {
									if (confirming !== backup.file) {
										confirming = backup.file;
										return;
									}
									confirming = null;
									await act({ action: 'delete', file: backup.file });
								}}
								onblur={() => (confirming = null)}
								>{confirming === backup.file ? 'OUI ?' : 'SUPPRIMER'}</button
							>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="text empty">
			Aucune sauvegarde pour l'instant : la première naîtra à la prochaine écriture.
		</p>
	{/if}
</Panel>

<style>
	.text {
		margin: 0 0 0.8rem;
		max-width: 70ch;
		color: var(--color-ink);
		font-size: 0.9rem;
	}
	.empty {
		margin: 0.8rem 0 0;
		color: var(--color-label);
	}
	code {
		color: var(--acc);
		font-family: var(--font-mono);
		font-size: 0.85em;
	}
	.name-row {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.6rem 0.8rem;
	}
	.field {
		display: flex;
		flex: 1 1 18rem;
		flex-direction: column;
		gap: 0.3rem;
	}
	.input {
		min-height: 2.2rem;
		padding: 0 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.8rem;
	}
	.input:focus-visible {
		outline: 1px solid var(--acc);
	}
	.notice {
		margin: 0.6rem 0 0;
		color: var(--color-ink);
		font-size: 0.75rem;
	}
	.list {
		display: flex;
		flex-direction: column;
		max-height: 22rem;
		margin: 0.9rem 0 0;
		padding: 0;
		overflow-y: auto;
		border-top: 1px solid var(--color-line-soft);
		list-style: none;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.9rem;
		padding: 0.4rem 0.2rem;
		border-bottom: 1px solid var(--color-line-soft);
	}
	.when {
		min-width: 16ch;
		color: var(--color-label);
		font-size: 0.72rem;
	}
	.what {
		flex: 1 1 12rem;
		color: var(--color-ink);
		font-size: 0.88rem;
	}
	.named .what {
		color: var(--acc);
	}
	.cmd {
		display: inline-flex;
		align-items: center;
		min-height: 2.2rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.72rem;
		text-decoration: none;
	}
	.cmd:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.2);
		color: #fff;
	}
	.cmd:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.danger,
	.danger:hover:not(:disabled) {
		background: var(--color-red);
		color: #000;
	}
	@media (pointer: coarse) {
		.cmd,
		.input {
			min-height: 44px;
		}
	}
</style>
