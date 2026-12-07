<script>
	import { t } from '#lib/i18n/t.js';

	/**
	 * Le TOP d'une machine Glances : ses processus qui consomment le plus, rafraîchis tant que la fenêtre est
	 * ouverte. Trié par CPU ou par RAM.
	 * @type {{ source: string, name: string }}
	 */
	let { source, name } = $props();

	/** Le rythme du TOP, comme celui de Glances lui-même. */
	const EVERY_MS = 3000;

	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();
	let open = $state(false);
	/** @type {'cpu' | 'mem'} */
	let by = $state('cpu');
	/** @type {{ pid: number | null, name: string, user: string, cpu: number, mem: number }[]} */
	let rows = $state([]);
	let problem = $state('');

	async function load() {
		const response = await fetch(`/api/machines/${encodeURIComponent(source)}/top?by=${by}`).catch(
			() => null
		);
		const body = await response?.json().catch(() => null);
		if (!response?.ok) {
			problem =
				response?.status === 403 ? t('du réseau local seulement') : t('Glances ne répond pas');
			return;
		}
		problem = '';
		rows = body?.rows ?? [];
	}

	$effect(() => {
		if (!open) return;
		void by;
		load();
		const timer = setInterval(() => {
			if (!document.hidden) load();
		}, EVERY_MS);
		return () => clearInterval(timer);
	});

	function show() {
		dialog?.showModal();
		open = true;
	}

	/** @param {number} value */
	const pct = (value) => `${value < 10 ? value.toFixed(1) : Math.round(value)} %`;
</script>

<button
	type="button"
	class="top-open font-mono cw-card-action"
	onclick={show}
	title={t('Les processus de {name}', { name })}>TOP ▸</button
>

<dialog
	bind:this={dialog}
	class="top font-mono"
	aria-label={t('Processus de {name}', { name })}
	onclose={() => (open = false)}
	onclick={(event) => {
		if (event.target === dialog) dialog?.close();
	}}
>
	<header class="head">
		<span class="title">TOP // {name}</span>
		<div class="sort" role="radiogroup" aria-label={t('Trier par')}>
			<button type="button" role="radio" aria-checked={by === 'cpu'} onclick={() => (by = 'cpu')}
				>CPU</button
			>
			<button type="button" role="radio" aria-checked={by === 'mem'} onclick={() => (by = 'mem')}
				>RAM</button
			>
		</div>
		<button type="button" class="close" aria-label={t('Fermer')} onclick={() => dialog?.close()}
			>✕</button
		>
	</header>
	{#if problem}
		<p class="problem" role="alert">{problem}</p>
	{/if}
	<table>
		<thead>
			<tr
				><th class="name">{t('processus')}</th><th>cpu</th><th>ram</th><th class="user"
					>{t('utilisateur')}</th
				></tr
			>
		</thead>
		<tbody>
			{#each rows as row (row.pid ?? row.name)}
				<tr>
					<td class="name" title={row.pid ? `pid ${row.pid}` : undefined}>{row.name}</td>
					<td class:hot={row.cpu >= 50}>{pct(row.cpu)}</td>
					<td class:hot={row.mem >= 25}>{pct(row.mem)}</td>
					<td class="user">{row.user}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</dialog>

<style>
	.top-open {
		flex: none;
		color: var(--sec);
		font-size: 0.7rem;
		letter-spacing: 0.12em;
	}
	/* `margin: auto` : la remise à zéro de Tailwind retire celle du navigateur, qui centre la fenêtre. */
	.top {
		width: min(94vw, 44rem);
		max-height: 86vh;
		margin: auto;
		padding: 0.8rem 1rem 1rem;
		border: 1px solid color-mix(in srgb, var(--sec) 45%, transparent);
		background: #000;
		color: var(--color-ink);
		clip-path: polygon(
			12px 0,
			100% 0,
			100% calc(100% - 12px),
			calc(100% - 12px) 100%,
			0 100%,
			0 12px
		);
	}
	.top::backdrop {
		background: rgb(0 0 0 / 0.7);
	}
	.head {
		display: flex;
		align-items: center;
		gap: 0.8rem;
		margin-bottom: 0.6rem;
	}
	.title {
		color: var(--sec);
		font-size: 0.8rem;
		letter-spacing: 0.12em;
	}
	.sort {
		display: flex;
		margin-left: auto;
	}
	.sort button,
	.close {
		min-width: var(--hit);
		min-height: var(--hit);
		padding: 0 0.6rem;
		border: 0;
		background: rgb(255 255 255 / 0.08);
		color: var(--color-label);
		font-size: 0.72rem;
		cursor: pointer;
	}
	.sort button[aria-checked='true'] {
		background: color-mix(in srgb, var(--sec) 30%, #000);
		color: var(--color-bright);
	}
	.close {
		color: var(--color-bright);
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.78rem;
	}
	th {
		padding: 0.25rem 0.4rem;
		color: var(--color-label);
		font-size: 0.66rem;
		font-weight: 400;
		letter-spacing: 0.1em;
		text-align: right;
	}
	td {
		padding: 0.25rem 0.4rem;
		border-top: 1px solid var(--color-line);
		color: var(--color-bright);
		text-align: right;
		white-space: nowrap;
	}
	/* Un nom long passe à la ligne : rien n'est coupé. */
	.name {
		max-width: 16rem;
		text-align: left;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.user {
		color: var(--color-label);
		text-align: left;
	}
	td.hot {
		color: var(--color-warn);
	}
	.problem {
		margin: 0 0 0.5rem;
		color: var(--color-red);
		font-size: 0.75rem;
	}
	@media (max-width: 40rem) {
		.user {
			display: none;
		}
	}
</style>
