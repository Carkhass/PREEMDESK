<script>
	import { REPORT_KINDS, latencyLine, periodWords, speedLine } from '#lib/history/report.js';
	import { formatRate } from '#lib/history/uptime.js';
	import { locale, t } from '#lib/i18n/t.js';
	import { lasted } from './history-format.js';

	/**
	 * Les bilans, dans la fenêtre HISTORIQUE : un onglet par rythme coché (ou déjà gardé), la période en cours
	 * calculée à l'instant et sans commentaire, puis chaque période passée, commentée par l'assistant s'il a un modèle.
	 */

	/** Au-delà, une liste dit « +N ». */
	const SHOWN = 8;
	/** Périodes passées proposées par rythme. */
	const KEPT = 12;
	/** @type {Record<string, string>} */
	const STOCK_WORDS = {
		get backups() {
			return t('SAUVEGARDES');
		},
		get storage() {
			return t('STOCKAGE');
		}
	};
	/** @type {Record<string, [string, string]>} L'onglet, et le bouton de la période en cours. */
	const KIND_WORDS = {
		get weekly() {
			return /** @type {[string, string]} */ ([t('SEMAINE'), t('CETTE SEMAINE')]);
		},
		get monthly() {
			return /** @type {[string, string]} */ ([t('MOIS'), t('CE MOIS-CI')]);
		},
		get quarterly() {
			return /** @type {[string, string]} */ ([t('TRIMESTRE'), t('CE TRIMESTRE')]);
		},
		get semiannual() {
			return /** @type {[string, string]} */ ([t('SEMESTRE'), t('CE SEMESTRE')]);
		},
		get yearly() {
			return /** @type {[string, string]} */ ([t('ANNÉE'), t('CETTE ANNÉE')]);
		}
	};

	/** @type {string[]} */
	let configured = $state([]);
	/** @type {string[]} */
	let saved = $state([]);
	/** Le rythme montré. */
	let kind = $state('');
	/** La période choisie, `''` pour celle en cours. */
	let chosen = $state('');
	/** @type {import('#lib/history/report.js').Report | null} */
	let report = $state(null);
	let problem = $state('');

	/** Les rythmes cochés, et ceux dont un bilan est gardé. */
	const kinds = $derived(
		REPORT_KINDS.filter(
			(one) => configured.includes(one) || saved.some((key) => periodWords(key)?.kind === one)
		)
	);
	const periods = $derived(saved.filter((key) => periodWords(key)?.kind === kind).slice(0, KEPT));

	/** @param {string} url */
	const read = (url, /** @type {AbortSignal} */ signal) =>
		fetch(url, { signal }).then((response) =>
			response.ok ? response.json() : Promise.reject(response.status)
		);

	$effect(() => {
		const controller = new AbortController();
		read('/api/report', controller.signal)
			.then((value) => {
				({ kinds: configured, saved } = value);
				kind = kinds[0] ?? 'monthly';
			})
			.catch((error) => {
				if (!controller.signal.aborted) problem = t('bilans illisibles ({error})', { error });
			});
		return () => controller.abort();
	});

	$effect(() => {
		if (!kind) return;
		const url = chosen ? `/api/report?period=${chosen}` : `/api/report?current=${kind}`;
		const controller = new AbortController();
		problem = '';
		report = null;
		read(url, controller.signal)
			.then((value) => (report = value))
			.catch((error) => {
				if (!controller.signal.aborted) problem = t('bilan illisible ({error})', { error });
			});
		return () => controller.abort();
	});

	/** @param {number} t */
	const when = (t) =>
		new Date(t).toLocaleString(locale(), {
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});
</script>

<div class="periods">
	{#if kinds.length > 1}
		<div class="choices" role="group" aria-label={t('Rythme du bilan')}>
			{#each kinds as one (one)}
				<button
					type="button"
					class="cw-card-action"
					aria-pressed={kind === one}
					onclick={() => {
						kind = one;
						chosen = '';
					}}>{KIND_WORDS[one][0]}</button
				>
			{/each}
		</div>
	{/if}
	{#if kind}
		<div class="choices" role="group" aria-label={t('Période du bilan')}>
			<button
				type="button"
				class="cw-card-action"
				aria-pressed={!chosen}
				onclick={() => (chosen = '')}>{KIND_WORDS[kind][1]}</button
			>
			{#each periods as key (key)}
				<button
					type="button"
					class="cw-card-action"
					aria-pressed={chosen === key}
					onclick={() => (chosen = key)}>{periodWords(key)?.short}</button
				>
			{/each}
		</div>
	{/if}
</div>

{#if problem}
	<p class="m-0 p-4 font-mono text-data cw-alert-text">{problem}</p>
{:else if !report}
	<p class="m-0 p-4 font-mono text-data text-label">{t('Lecture du bilan…')}</p>
{:else}
	{@const { availability, faults, network, stock } = report}
	<div class="report">
		{#if report.comment}
			<section class="comment" aria-label={t('Le commentaire de l’assistant')}>
				<h3 class="m-0 font-mono text-micro text-label">{t('L’ASSISTANT')}</h3>
				<p class="m-0 whitespace-pre-line">{report.comment}</p>
			</section>
		{:else}
			<p class="wide m-0 font-mono text-micro text-label">
				{#if !chosen}
					{t(
						'{label}, JUSQU’À MAINTENANT. Une fois finie, son bilan part aux notifications à 9 h, commenté par l’assistant s’il a un modèle.',
						{ label: report.label.toUpperCase() }
					)}
				{:else if report.problem}
					{t('Pas de commentaire de l’assistant : {problem}', { problem: report.problem })}
				{:else}
					{t('Sans commentaire : l’assistant n’avait pas de modèle prêt.')}
				{/if}
			</p>
		{/if}

		<section class="facts" aria-label={t('Disponibilité et pannes')}>
			<h3 class="m-0 font-mono text-micro text-label">{t('DISPO ET PANNES')}</h3>
			<p class="m-0 font-mono">
				<b class="rate">{formatRate(availability.overall)}</b>
				<span class="text-micro text-label"
					>{availability.watched
						? t(
								{ one: 'sur {n} service ou invité', other: 'sur {n} services et invités' },
								{ n: availability.watched }
							)
						: t('rien de relevé')}</span
				>
			</p>
			{#if availability.worst.length}
				<ul class="lines">
					{#each availability.worst as item (item.name)}
						<li>
							<span class="min-w-0 [overflow-wrap:anywhere]">{item.name}</span>
							<span
								class="font-mono text-data"
								class:cw-alert-text={(item.availability ?? 100) < 99}
								>{formatRate(item.availability)}</span
							>
						</li>
					{/each}
				</ul>
			{/if}
			<p class="m-0 font-mono text-data">
				{faults.count
					? `${t({ one: '{n} alerte', other: '{n} alertes' }, { n: faults.count })}${
							faults.critical
								? t(
										{ one: ', dont {n} critique', other: ', dont {n} critiques' },
										{ n: faults.critical }
									)
								: ''
						}`
					: t('Aucune panne.')}
			</p>
			{#if faults.list.length}
				<ul class="lines">
					{#each faults.list.slice(0, SHOWN) as fault (fault.id)}
						<li>
							<span
								class="min-w-0 [overflow-wrap:anywhere]"
								class:cw-alert-text={fault.severity === 'critical'}
								class:cw-warn-text={fault.severity !== 'critical'}>{fault.title}</span
							>
							<span class="font-mono text-micro text-label"
								>{fault.count > 1 ? t('{n} fois · ', { n: fault.count }) : ''}{lasted(
									fault.ms
								)}{fault.ongoing ? t(' · en cours') : ''}</span
							>
						</li>
					{/each}
				</ul>
				{#if faults.list.length > SHOWN}
					<p class="m-0 font-mono text-micro text-label">
						{t('+{n} autres', { n: faults.list.length - SHOWN })}
					</p>
				{/if}
			{/if}
			{#if faults.signatures.length}
				<p class="m-0 font-mono text-micro text-label">
					{t('CAUSES RECONNUES')} · {faults.signatures
						.map((one) => `${one.name}${one.count > 1 ? ` × ${one.count}` : ''}`)
						.join(' · ')}
				</p>
			{/if}
		</section>

		<section class="facts" aria-label={t('Réseau et courant')}>
			<h3 class="m-0 font-mono text-micro text-label">{t('RÉSEAU ET COURANT')}</h3>
			{#if network.list.length}
				<ul class="lines">
					{#each network.list.slice(0, SHOWN) as fault (fault.id)}
						<li>
							<span
								class="min-w-0 [overflow-wrap:anywhere]"
								class:cw-alert-text={fault.severity === 'critical'}
								class:cw-warn-text={fault.severity !== 'critical'}>{fault.title}</span
							>
							<span class="font-mono text-micro text-label"
								>{fault.count > 1 ? t('{n} fois · ', { n: fault.count }) : ''}{lasted(
									fault.ms
								)}{fault.ongoing ? t(' · en cours') : ''}</span
							>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="m-0 font-mono text-data text-green">
					{t('Ni coupure, ni passage sur batterie.')}
				</p>
			{/if}
			{#each network.latency as one (one.name)}
				<p class="m-0 font-mono text-data">
					<span class="text-micro text-label">{t('LATENCE {name}', { name: one.name })}</span><br
					/>{latencyLine(one)}
				</p>
			{/each}
			{#if network.speed}
				<p class="m-0 font-mono text-data">
					<span class="text-micro text-label">{t('DÉBIT MOYEN DES TESTS')}</span><br />{speedLine(
						network.speed
					)}
				</p>
			{/if}
		</section>

		<section class="facts" aria-label={t('Sauvegardes et stockage')}>
			<h3 class="m-0 font-mono text-micro text-label">{t('SAUVEGARDES ET STOCKAGE')}</h3>
			{#each stock as one, i (i)}
				<p class="m-0">
					<span class="font-mono text-micro text-label"
						>{STOCK_WORDS[one.type] ?? one.type}{one.source
							? ` · ${one.source.toUpperCase()}`
							: ''}</span
					><br /><span
						class="font-mono text-data"
						class:cw-alert-text={one.level === 'down'}
						class:cw-warn-text={one.level === 'warn'}>{one.text}</span
					>
				</p>
			{:else}
				<p class="m-0 font-mono text-data text-label">
					{t('Aucune source de sauvegarde ni de stockage.')}
				</p>
			{/each}
			<p class="m-0 font-mono text-micro text-label">
				{t('État relevé le {date}.', { date: when(report.at) })}
			</p>
		</section>
	</div>
{/if}

<style>
	/* Sous BILANS, à droite : rythmes et périodes s'ouvrent là où était le pointeur. */
	.periods {
		display: grid;
		gap: 0.3rem;
		padding: 0.6rem 0.8rem 0;
	}
	.choices {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.3rem;
	}
	.periods [aria-pressed='true'] {
		background: var(--acc);
		color: #000;
	}
	.report {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		align-content: start;
		gap: 1.2rem;
		padding: 1rem;
	}
	.wide,
	.comment {
		grid-column: 1 / -1;
	}
	/* L'assistant parle à part : un filet à sa couleur, comme une citation. */
	.comment {
		display: grid;
		gap: 0.4rem;
		padding: 0.6rem 0.9rem;
		border-left: 2px solid var(--sec);
		background: color-mix(in srgb, var(--sec) 8%, transparent);
	}
	section {
		display: grid;
		align-content: start;
		gap: 0.6rem;
	}
	.facts + .facts {
		padding-left: 1.2rem;
		border-left: 1px solid color-mix(in srgb, var(--color-label) 20%, transparent);
	}
	.rate {
		color: var(--color-bright);
		font-size: 2rem;
		margin-right: 0.5rem;
	}
	.lines {
		display: grid;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.lines li {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.8rem;
	}
	.lines li > :last-child {
		flex-shrink: 0;
		text-align: right;
	}
	@media (max-width: 1180px) {
		.report {
			grid-template-columns: 1fr;
		}
		.facts + .facts {
			padding-left: 0;
			padding-top: 1rem;
			border-left: 0;
			border-top: 1px solid color-mix(in srgb, var(--color-label) 20%, transparent);
		}
	}
</style>
