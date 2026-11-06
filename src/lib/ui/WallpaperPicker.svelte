<script>
	import { goto, invalidateAll } from '$app/navigation';
	import {
		MAX_WALLPAPER_BYTES,
		MAX_WALLPAPER_SIDE,
		WALLPAPER_TYPES,
		wallpaperUrl
	} from '#lib/theme/wallpaper.js';

	/**
	 * Les fonds personnels : les choisir, en ajouter depuis ses fichiers, en retirer. Le choix passe par
	 * l'adresse comme les autres réglages, et n'arrive dans le YAML qu'à l'enregistrement.
	 * @type {{ value: string, label: string, onchoose: (name: string) => void }}
	 */
	let { value, label, onchoose } = $props();

	let wallpapers = $state(/** @type {{ name: string, size: number }[] | null} */ (null));
	let editable = $state(false);
	let busy = $state(false);
	let message = $state('');
	/** Le nom dont le retrait attend confirmation, sur le même bouton. */
	let confirming = $state('');
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let confirmTimer;

	const ACCEPT = Object.keys(WALLPAPER_TYPES).join(',');
	const MAX_MB = MAX_WALLPAPER_BYTES / 1024 / 1024;

	async function load() {
		const response = await fetch('/api/wallpapers').catch(() => null);
		if (!response?.ok) {
			wallpapers = [];
			message = 'Liste des fonds indisponible.';
			return;
		}
		const body = await response.json();
		wallpapers = body.wallpapers;
		editable = body.editable;
	}

	$effect(() => {
		if (wallpapers === null) load();
	});

	/** @param {Response | null} response */
	async function refusal(response) {
		if (!response) return 'Serveur injoignable : rien n’a été écrit.';
		// La taille a déjà été vérifiée ici : c'est la limite du serveur Node qui a parlé.
		if (response.status === 413) {
			return 'le serveur refuse les fichiers de cette taille : lance-le avec BODY_SIZE_LIMIT=17M.';
		}
		const body = await response.json().catch(() => null);
		return body?.message ?? `Refusé (${response.status}).`;
	}

	/** @param {Event & { currentTarget: HTMLInputElement }} event */
	async function add(event) {
		const input = event.currentTarget;
		const files = [...(input.files ?? [])];
		input.value = '';
		if (!files.length || busy) return;
		busy = true;
		message = '';
		let last = '';
		for (const file of files) {
			if (file.size > MAX_WALLPAPER_BYTES) {
				message = `${file.name} : ${MAX_MB} Mo au plus.`;
				continue;
			}
			message = `Envoi de ${file.name}…`;
			const response = await fetch('/api/wallpapers', {
				method: 'POST',
				headers: {
					'Content-Type': file.type.startsWith('image/') ? file.type : 'image/unknown',
					'X-Filename': encodeURIComponent(file.name)
				},
				body: file
			}).catch(() => null);
			if (response?.ok) {
				const body = await response.json();
				wallpapers = body.wallpapers;
				last = body.name;
				message = '';
			} else {
				message = `${file.name} : ${await refusal(response)}`;
			}
		}
		busy = false;
		if (last) {
			if (!message) message = `${last} ajoutée : enregistre pour la garder comme fond.`;
			onchoose(last);
		}
	}

	/** @param {string} name */
	async function remove(name) {
		if (confirming !== name) {
			confirming = name;
			clearTimeout(confirmTimer);
			confirmTimer = setTimeout(() => (confirming = ''), 4000);
			return;
		}
		clearTimeout(confirmTimer);
		confirming = '';
		busy = true;
		const response = await fetch(wallpaperUrl(name), {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		}).catch(() => null);
		busy = false;
		if (!response?.ok) {
			message = await refusal(response);
			return;
		}
		const body = await response.json();
		wallpapers = body.wallpapers;
		message = `${name} retirée.`;
		// L'aperçu oublie l'image ; si le YAML la désignait, le serveur l'a déjà effacée.
		const params = new URLSearchParams(location.search);
		if (params.get('wallpaper') === name) {
			params.delete('wallpaper');
			await goto(`?${params}`, { replaceState: true, invalidateAll: true });
		} else if (body.revision !== null) {
			await invalidateAll();
		}
	}

	const selected = $derived(wallpapers?.find((item) => item.name === value));
</script>

<fieldset class="field wide wallpapers">
	<legend>{label}</legend>
	{#if wallpapers === null}
		<p class="note font-mono">Lecture des fonds…</p>
	{:else}
		<div class="grid">
			{#each wallpapers as item (item.name)}
				<label class="thumb" title={item.name}>
					<input
						class="sr-only"
						type="radio"
						name="wallpaper"
						value={item.name}
						checked={value === item.name}
						onchange={() => {
							message = '';
							onchoose(item.name);
						}}
					/>
					<img src={wallpaperUrl(item.name)} alt={item.name} loading="lazy" decoding="async" />
				</label>
			{/each}
			{#if editable}
				<label class="thumb add font-mono" class:busy>
					<input
						class="sr-only"
						type="file"
						accept={ACCEPT}
						multiple
						disabled={busy}
						onchange={add}
					/>
					<span aria-hidden="true">+</span>
					<span>{busy ? 'ENVOI…' : 'AJOUTER'}</span>
				</label>
			{/if}
		</div>

		{#if selected}
			<div class="current">
				<span class="name font-mono">{selected.name}</span>
				{#if editable}
					<button
						type="button"
						class="remove font-mono"
						class:armed={confirming === selected.name}
						disabled={busy}
						onclick={() => remove(selected.name)}
					>
						{confirming === selected.name ? 'CONFIRMER LE RETRAIT' : 'RETIRER'}
					</button>
				{/if}
			</div>
		{/if}

		<p class="note font-mono" role="status">
			{message ||
				(wallpapers.length
					? selected
						? ''
						: 'Choisis une image.'
					: editable
						? 'Aucune image pour l’instant : ajoute la tienne.'
						: 'Aucune image : l’écriture est désactivée sur ce tableau de bord.')}
			{#if editable && !message}
				JPEG, PNG ou WebP fixe, {MAX_MB} Mo et {MAX_WALLPAPER_SIDE} px au plus.
			{/if}
		</p>
	{/if}
</fieldset>

<style>
	.field {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
		font-size: 0.85rem;
	}
	.wide {
		grid-column: 1 / -1;
	}
	legend {
		padding: 0 0 0.3rem;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
		gap: 0.4rem;
	}
	.thumb {
		position: relative;
		display: block;
		min-height: var(--hit);
		aspect-ratio: 16 / 9;
		outline: 1px solid var(--color-line);
		outline-offset: 0;
		background: #05040b;
		cursor: pointer;
	}
	.thumb img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.thumb:hover {
		outline-color: var(--color-label);
	}
	.thumb:has(input:checked) {
		outline: 2px solid #fff;
		outline-offset: 2px;
	}
	.thumb:has(input:focus-visible) {
		outline: 2px solid var(--sec);
		outline-offset: 2px;
	}
	.add {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.1rem;
		border: 1px dashed var(--color-label);
		outline: 0;
		background: none;
		color: var(--color-bright);
		font-size: 0.66rem;
		letter-spacing: 0.12em;
	}
	.add span:first-of-type {
		font-size: 1.1rem;
		line-height: 1;
	}
	.add:hover {
		border-color: #fff;
		color: #fff;
	}
	.add.busy {
		cursor: progress;
		opacity: 0.7;
	}
	.current {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.8rem;
		min-height: var(--control);
		margin-top: 0.45rem;
	}
	.name {
		overflow: hidden;
		min-width: 0;
		color: var(--color-bright);
		font-size: 0.72rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.remove {
		flex: none;
		min-height: var(--control);
		padding: 0 0.7rem;
		border: 1px solid var(--color-line);
		color: var(--color-bright);
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.remove:hover:not(:disabled),
	.remove.armed {
		border-color: var(--color-red);
		background: var(--color-red);
		color: #000;
	}
	.note {
		margin: 0.35rem 0 0;
		color: var(--color-label);
		font-size: 0.68rem;
		line-height: 1.4;
	}
</style>
