<script>
	import { askAssistant, assistantPanel } from '#lib/assistant/panel.svelte.js';
	import { locale, t } from '#lib/i18n/t.js';
	import { onMount, tick, untrack } from 'svelte';
	import {
		AFTER_MS,
		BEFORE_MS,
		followsUpdates,
		fromFall,
		habitOf,
		spanWords
	} from '#lib/blackbox/blackbox.js';
	import { MASK } from '#lib/blackbox/logs.js';
	import { describeSignature } from '#lib/blackbox/signatures.js';

	/**
	 * La boîte noire d'une alerte, comme un enregistreur de vol : la chaîne, les mesures et les journaux sur une
	 * seule échelle de temps. Glisser sur les tracés fait suivre le journal ; survoler une ligne déplace le
	 * curseur. Les journaux demandent la session admin ; le reste se lit du réseau local.
	 * @type {{ id: string, onclose: () => void }}
	 */
	let { id, onclose } = $props();

	const STEP_MS = 30_000;
	/** La fenêtre laisse voir un peu de la suite. */
	const TAIL_MS = 180_000;
	const COLORS = ['var(--sec)', 'var(--d3)', 'var(--acc)', 'var(--d4)'];
	/** @type {Record<string, string>} */
	const KINDS = {
		get host() {
			return t('hôte');
		},
		get guest() {
			return t('invité');
		},
		get container() {
			return t('conteneur');
		},
		get service() {
			return t('service');
		},
		get mount() {
			return t('montage');
		}
	};
	/** Les états de Docker, dits en clair. @type {Record<string, string>} */
	const STATES = {
		get exited() {
			return t('arrêté');
		},
		get restarting() {
			return t('redémarre');
		},
		get dead() {
			return t('mort');
		},
		get paused() {
			return t('en pause');
		},
		get created() {
			return t('jamais démarré');
		}
	};
	const SHOWN_RETURNS = 6;

	let current = $state(untrack(() => id));
	/** @type {any} */
	let box = $state(null);
	let problem = $state('');
	/** Le journal montré, par son conteneur. */
	let tab = $state('');
	let cursor = $state(0);
	let raw = $state(false);
	let copied = $state('');
	let password = $state('');
	let denied = $state('');
	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();
	/** @type {HTMLElement | undefined} */
	let lines = $state();
	/** @type {HTMLElement | undefined} */
	let report = $state();
	let now = $state(Date.now());
	const uid = $props.id();

	onMount(() => dialog?.showModal());

	/** @param {string} wanted @param {AbortSignal} [signal] */
	async function load(wanted, signal) {
		try {
			const response = await fetch(`/api/blackbox/${encodeURIComponent(wanted)}`, { signal });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const value = await response.json();
			now = Date.now();
			const other = box?.id !== value.id;
			box = value;
			if (!other) return;
			cursor = value.t - 60_000;
			tab = Object.keys(value.logs)[0] ?? '';
			raw = false;
		} catch (error) {
			if (signal?.aborted) return;
			if (!box)
				problem = t('capture illisible ({error})', {
					error: error instanceof Error ? error.message : String(error)
				});
		}
	}
	$effect(() => {
		const wanted = current;
		const controller = new AbortController();
		untrack(() => load(wanted, controller.signal));
		// Une panne en cours se complète : sa capture se relit.
		const timer = setInterval(() => {
			if (box && !box.closed) load(wanted, controller.signal);
		}, 30_000);
		return () => {
			controller.abort();
			clearInterval(timer);
		};
	});

	const from = $derived(box ? box.t - BEFORE_MS : 0);
	const to = $derived(
		box ? Math.max(box.t + 600_000, Math.min((box.end ?? now) + TAIL_MS, box.t + AFTER_MS)) : 1
	);
	/** @param {number} t */
	const place = (t) => Math.max(0, Math.min(100, ((t - from) / (to - from)) * 100));
	/** @param {number} t */
	const clock = (t) => new Date(t).toLocaleTimeString(locale());
	/** @param {number} t */
	const short = (t) =>
		new Date(t).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
	/** @param {number} t */
	const day = (t) =>
		new Date(t).toLocaleString(locale(), {
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});

	const signature = $derived(box ? describeSignature(box.signature) : null);
	const names = $derived(box ? Object.keys(box.logs) : []);
	/** Une courbe sans un seul relevé ne dit rien. */
	const traces = $derived(
		/** @type {any[]} */ (box?.traces ?? []).filter((trace) => trace.points.length)
	);
	/** Jusqu'où la capture sait : une panne en cours s'arrête à maintenant. */
	const known = $derived(box ? Math.min(to, box.end && box.closed ? to : now) : 1);
	const rows = $derived(/** @type {any[]} */ (box?.logs[tab] ?? []));
	/** La dernière ligne avant le curseur. */
	const spoken = $derived(rows.findLastIndex((row) => row.t <= cursor));
	/** La première ligne d'après la chute, et d'après le rétablissement : leur bandeau passe devant. */
	const firstFallen = $derived(box ? rows.findIndex((row) => row.t >= box.t) : -1);
	const firstBack = $derived(box?.end ? rows.findIndex((row) => row.t >= box.end) : -1);

	/** Les graduations : la chute d'abord, puis le rétablissement et les bords ; une qui toucherait se tait. */
	const ticks = $derived.by(() => {
		if (!box) return [];
		const marks = [
			{ t: box.t, text: t('CHUTE'), kind: 'fall' },
			...(box.end && box.end < to ? [{ t: box.end, text: short(box.end), kind: 'back' }] : []),
			...[from, to, from + 1_800_000, from + 900_000, from + 2_700_000].map((t) => ({
				t,
				text: short(t),
				kind: ''
			}))
		];
		/** @type {typeof marks} */
		const kept = [];
		for (const mark of marks)
			if (kept.every((other) => Math.abs(place(other.t) - place(mark.t)) > 9)) kept.push(mark);
		return kept;
	});

	/** @param {any} trace */
	function scaleOf(trace) {
		if (trace.max) return trace.max;
		const top = Math.max(1, ...trace.points.map((/** @type {number[]} */ point) => point[1]));
		const unit = 10 ** Math.floor(Math.log10(top));
		return Math.ceil(top / unit) * unit;
	}
	/** Le tracé : levé quand il manque des relevés. @param {any} trace */
	function pathOf(trace) {
		const max = scaleOf(trace);
		let d = '';
		let last = 0;
		for (const [t, value] of trace.points) {
			if (t < from || t > to) continue;
			const y = 100 - Math.min(1, value / max) * 94;
			d += `${t - last > 300_000 ? 'M' : 'L'}${(place(t) * 10).toFixed(1)} ${y.toFixed(1)}`;
			last = t;
		}
		return d;
	}
	/** Ce que mesurait une courbe au curseur. @param {any} trace */
	function valueAt(trace) {
		let best = null;
		for (const point of trace.points)
			if (!best || Math.abs(point[0] - cursor) < Math.abs(best[0] - cursor)) best = point;
		return best && Math.abs(best[0] - cursor) <= 150_000
			? `${Math.round(best[1])} ${trace.unit}`
			: t('pas de relevé');
	}

	/** Déplace le curseur ; le journal suit, sauf si c'est lui qui le mène. @param {number} t */
	async function seek(t, follow = true) {
		cursor = Math.max(from, Math.min(to, Math.round((t - from) / STEP_MS) * STEP_MS + from));
		if (!follow || !lines) return;
		await tick();
		const row = /** @type {HTMLElement | null} */ (lines.querySelector('.now'));
		if (row) lines.scrollTop = row.offsetTop - lines.offsetTop - lines.clientHeight / 2;
	}
	let dragging = false;
	/** @param {PointerEvent & { currentTarget: HTMLElement }} event */
	function point(event) {
		if (event.type === 'pointerdown') dragging = true;
		else if (!dragging && event.pointerType !== 'mouse') return;
		const { left, width } = event.currentTarget.getBoundingClientRect();
		seek(from + ((event.clientX - left) / width) * (to - from));
	}

	/** Ce qu'on sait du conteneur en cause, ou de l'alerte quand il n'y en a pas. */
	const states = $derived.by(() => {
		const { facts, after } = box?.containers[0] ?? {};
		if (!facts) return box?.meta ? [[t('Détail'), box.meta, '']] : [];
		const changed = after && after.label !== facts.label;
		return [
			[
				t('État'),
				facts.running ? t('en marche') : (STATES[facts.status] ?? facts.status ?? t('inconnu')),
				facts.running ? '' : 'bad'
			],
			...(facts.finishedAt && !facts.running ? [[t('Arrêté à'), clock(facts.finishedAt), '']] : []),
			[t('Code de sortie'), facts.exit ?? '—', facts.exit && !facts.running ? 'bad' : ''],
			[t('Manque de mémoire'), facts.oom ? t('oui') : t('non'), facts.oom ? 'bad' : ''],
			[t('Redémarrages'), facts.restarts, facts.restarts >= 3 ? 'bad' : ''],
			...(facts.health
				? [[t('Santé'), facts.health, facts.health === 'unhealthy' ? 'bad' : '']]
				: []),
			[
				t('Image'),
				changed
					? t('{before}, puis {after}', { before: facts.label, after: after.label })
					: facts.label,
				changed ? 'hot' : ''
			]
		];
	});
	const order = $derived(
		box ? box.returns.filter((/** @type {any} */ one) => one.t <= box.t).length : 0
	);
	const habit = $derived(box ? habitOf(box.returns.map((/** @type {any} */ one) => one.t)) : null);
	const updates = $derived(box ? followsUpdates(box.returns) : 0);

	async function copy() {
		try {
			await navigator.clipboard.writeText(box.report);
			copied = t('COPIÉ');
		} catch {
			// En http, le navigateur refuse le presse-papiers : le texte s'affiche, déjà sélectionné.
			raw = true;
			await tick();
			if (report) getSelection()?.selectAllChildren(report);
			copied = 'CTRL + C';
		}
		setTimeout(() => (copied = ''), 2500);
	}
	let copiedCmd = $state(false);
	async function copyCommand() {
		try {
			await navigator.clipboard.writeText(signature?.cmd ?? '');
			copiedCmd = true;
			setTimeout(() => (copiedCmd = false), 2000);
		} catch {
			const code = document.getElementById(`${uid}-cmd`);
			if (code) getSelection()?.selectAllChildren(code);
		}
	}
	/** @param {SubmitEvent} event */
	async function unlock(event) {
		event.preventDefault();
		denied = '';
		const response = await fetch('/api/settings/session', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ password })
		}).catch(() => null);
		password = '';
		if (response?.ok) {
			await load(current);
			tab = Object.keys(box.logs)[0] ?? '';
		} else
			denied = (await response?.json().catch(() => null))?.message ?? t('Connexion impossible.');
	}
</script>

<svelte:window onpointerup={() => (dragging = false)} />

{#snippet masked(/** @type {string} */ text)}
	{#each text.split(MASK) as part, i (i)}{#if i}<span class="mask">{t('MASQUÉ')}</span
			>{/if}{part}{/each}
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	class="blackbox"
	class:short={!!box && !traces.length}
	aria-label={box ? t('Boîte noire : {title}', { title: box.title }) : t('Boîte noire')}
	{onclose}
	onclick={(event) => {
		// Un clic sur le voile, hors de la fenêtre, la referme.
		if (event.target === dialog) dialog?.close();
	}}
>
	<div class="bar">
		<span class="cw-tag">{t('BOÎTE NOIRE')}</span>
		{#if box}<span class="font-mono text-micro text-label"
				>{t('{n} Ko', { n: Math.max(1, Math.round(box.bytes / 1024)) })}</span
			>{/if}
		<div class="actions">
			{#if box}
				<button
					type="button"
					class="cw-card-action"
					aria-pressed={raw}
					title={t('Le texte que COPIER met dans le presse-papiers')}
					onclick={() => (raw = !raw)}>{raw ? t('REVENIR') : t('VOIR LE TEXTE')}</button
				>
				{#if assistantPanel.available}
					<button
						type="button"
						class="cw-card-action"
						title={t('Ouvre l’assistant sur cette panne : il lit la capture et répond')}
						onclick={() => {
							askAssistant(
								t(
									'Explique la panne de la capture {id} (« {title} ») : ce qui s’est passé, la cause probable, et quoi vérifier.',
									{ id, title: box?.title }
								)
							);
							dialog?.close();
						}}>{t('ENVOYER À L’IA')}</button
					>
				{/if}
				<button type="button" class="cw-card-action" data-active onclick={copy}
					>{copied || t('COPIER LE DIAGNOSTIC')}</button
				>
			{/if}
			<!-- svelte-ignore a11y_autofocus -->
			<button type="button" class="cw-card-action" autofocus onclick={() => dialog?.close()}
				>{t('FERMER')}</button
			>
		</div>
	</div>
	<div class="tape" aria-hidden="true"></div>

	{#if problem}
		<p class="m-0 p-4 font-mono text-data cw-alert-text">{problem}</p>
	{:else if !box}
		<p class="m-0 p-4 font-mono text-data text-label">{t('Lecture de la capture…')}</p>
	{:else}
		<div class="content">
			<div class="top">
				<div class="what">
					<span
						class="badge font-mono"
						class:cw-alert-text={box.severity === 'critical'}
						class:cw-warn-text={box.severity !== 'critical'}
						>{box.severity === 'critical' ? t('CRITIQUE') : t('AVERTISSEMENT')}</span
					>
					<h2 class="name">{box.title}</h2>
					<div class="facts font-mono">
						<span>{new Date(box.t).toLocaleString(locale())}</span>
						<span
							>{#if box.end}{t('rétabli après')} <b>{spanWords(box.end - box.t)}</b>{:else}<b
									class="cw-alert-text">{t('en cours')}</b
								>{/if}</span
						>
						<span
							><b
								>{order <= 1
									? t('première fois')
									: t('{n}e fois en {span}', {
											n: order,
											span: spanWords(box.t - box.returns.at(-1).t)
										})}</b
							></span
						>
						{#if box.again}<span>{t('revenue {n} fois dans les 6 h', { n: box.again })}</span>{/if}
					</div>
					{#if states.length}
						<h3>
							{t('État à la capture')}{box.containers[0]?.facts
								? ` · ${box.containers[0].name}`
								: ''}
						</h3>
						<ul class="rows">
							{#each states as [key, value, kind] (key)}
								<li class={kind}><span>{key}</span><b>{value}</b></li>
							{/each}
						</ul>
					{/if}
				</div>
				<div class="sig" class:none={!signature}>
					{#if signature}
						<h3>{t('Signature reconnue, sans IA')}</h3>
						<strong>{signature.name}</strong>
						{#if box.signature.line}<span class="quote">{@render masked(box.signature.line)}</span
							>{/if}
						<ul>
							{#each signature.check as text (text)}<li>{text}</li>{/each}
						</ul>
						<div class="cmd">
							<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
							<code id="{uid}-cmd" tabindex="0">{signature.cmd}</code>
							<button type="button" class="cw-card-action" onclick={copyCommand}
								>{copiedCmd ? t('COPIÉ') : t('COPIER')}</button
							>
						</div>
					{:else}
						<h3>{t('Signature')}</h3>
						<strong>{t('Aucune signature reconnue')}</strong>
						<p>
							{t(
								'Les tracés et les retours de la même panne sont les meilleurs indices. COPIER LE DIAGNOSTIC les réunit pour l’IA de ton choix.'
							)}
						</p>
					{/if}
				</div>
			</div>

			{#if box.diagnosis && !raw}
				<!-- Le diagnostic automatique (assistant.diagnose) : un seul appel, au bout de 10 min de panne. -->
				<div class="sent">
					<h3>{t('Diagnostic de l’IA · {time}', { time: short(box.diagnosis.at) })}</h3>
					{#if box.diagnosis.text}
						<pre>{box.diagnosis.text}</pre>
					{:else}
						<p>{t('Pas de diagnostic : {problem}', { problem: box.diagnosis.problem })}</p>
					{/if}
				</div>
			{/if}

			{#if raw}
				<div class="sent">
					<h3>{t('Ce que copie le bouton')}</h3>
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<pre bind:this={report} tabindex="0">{box.report}</pre>
					<p>
						{box.locked
							? t(
									'Secrets masqués, adresses et domaines de la config en pseudonymes, journaux laissés de côté (verrouillés). Rien n’est envoyé : le texte va dans le presse-papiers.'
								)
							: t(
									'Secrets masqués, adresses et domaines de la config en pseudonymes. Rien n’est envoyé : le texte va dans le presse-papiers.'
								)}
					</p>
				</div>
			{:else}
				<div class="main" class:solo={!names.length && !box.late}>
					<section class="rec" aria-label={t('Enregistrement')}>
						<h3>
							{box.end
								? t('Enregistrement · une heure avant, jusqu’au rétablissement')
								: t('Enregistrement · une heure avant')}
						</h3>
						<div class="lanes">
							{#each box.lanes as lane (lane.id)}
								<div class="lane" class:root={lane.root}>
									<span class="who" style="padding-left:{lane.depth * 0.8}rem">
										<span>{lane.depth ? '└ ' : ''}{lane.name}</span>
										<small>{KINDS[lane.kind] ?? lane.kind}</small>
									</span>
									<span
										class="state"
										role="img"
										aria-label={lane.from
											? lane.to
												? t('{name} : tombé à {from}, revenu à {to}', {
														name: lane.name,
														from: clock(lane.from),
														to: clock(lane.to)
													})
												: t('{name} : tombé à {from}', {
														name: lane.name,
														from: clock(lane.from)
													})
											: t('{name} : en marche', { name: lane.name })}
									>
										{#if lane.from && lane.from < to}
											<i
												style="left:{place(lane.from)}%;width:{place(lane.to ?? known) -
													place(lane.from)}%"
											></i>
										{/if}
										{#if known < to}<i class="later" style="left:{place(known)}%"></i>{/if}
									</span>
								</div>
							{/each}
							{#if box.lanes.length && traces.length}<div class="sep"></div>{/if}
							{#each traces as trace, i (trace.name)}
								<div class="lane curve">
									<span class="who">
										<span style="color:{COLORS[i % COLORS.length]}"
											>{trace.name}<em
												>{t('0 à {max} {unit}', { max: scaleOf(trace), unit: trace.unit })}</em
											></span
										>
										<output>{valueAt(trace)}</output>
									</span>
									<svg
										class="trace"
										viewBox="0 0 1000 100"
										preserveAspectRatio="none"
										role="img"
										aria-label={t('{name}, de 0 à {max} {unit}', {
											name: trace.name,
											max: scaleOf(trace),
											unit: trace.unit
										})}
									>
										<path
											d={pathOf(trace)}
											fill="none"
											stroke={COLORS[i % COLORS.length]}
											stroke-width="1.6"
										/>
									</svg>
								</div>
							{/each}
							{#if !box.lanes.length && !traces.length}
								<p>
									{t('Aucune machine ni mesure ne répond à cette alerte : ses faits suffisent.')}
								</p>
							{/if}
							<!-- Le clavier a la réglette, juste dessous. -->
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<div class="over" onpointerdown={point} onpointermove={point}>
								<span class="mark" style="left:{place(box.t)}%"></span>
								{#if box.end && box.end < to}
									<span class="mark back" style="left:{place(box.end)}%"></span>
								{/if}
								<span class="head" style="left:{place(cursor)}%"></span>
							</div>
						</div>
						<div class="axis">
							<span></span>
							<div class="ticks font-mono">
								{#each ticks as mark (mark.t)}
									<span
										class={mark.kind}
										class:first={place(mark.t) < 3}
										class:last={place(mark.t) > 97}
										style="left:{place(mark.t)}%">{mark.text}</span
									>
								{/each}
							</div>
						</div>
						<div class="scrub">
							<label class="font-mono" for="{uid}-scrub"
								>{clock(cursor)} · {fromFall(cursor, box.t)}</label
							>
							<input
								id="{uid}-scrub"
								type="range"
								min={from}
								max={to}
								step={STEP_MS}
								value={cursor}
								oninput={(event) => seek(Number(event.currentTarget.value))}
							/>
						</div>
					</section>
					{#if names.length || box.late}
						<section class="logs" aria-label={t('Journaux')}>
							<h3>{t('Journaux')}</h3>
							{#if box.locked && names.length}
								<form class="locked" onsubmit={unlock}>
									<b>LOCKED</b>
									<p>
										{t(
											'Les journaux demandent le mot de passe admin. Les faits et les tracés restent lisibles du réseau local.'
										)}
									</p>
									{#if box.unlockable}
										<label class="sr-only" for="{uid}-password">{t('Mot de passe admin')}</label>
										<input
											id="{uid}-password"
											class="font-mono"
											type="password"
											placeholder={t('Mot de passe admin')}
											autocomplete="current-password"
											bind:value={password}
										/>
										<button type="submit" class="cw-card-action" data-active disabled={!password}
											>{t('DÉVERROUILLER')}</button
										>
									{:else}
										<a href="/settings">{t('Créer le mot de passe admin')}</a>
									{/if}
									{#if denied}<p class="cw-alert-text" role="alert">{denied}</p>{/if}
								</form>
							{:else if names.length}
								<div class="tabs" role="group" aria-label={t('Conteneur')}>
									{#each names as name (name)}
										<button
											type="button"
											class="cw-card-action"
											aria-pressed={name === tab}
											onclick={() => (tab = name)}>{name}</button
										>
									{/each}
								</div>
								<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
								<ol
									class="lines font-mono"
									bind:this={lines}
									tabindex="0"
									aria-label={t('Journal de {name}', { name: tab })}
								>
									{#each rows as row, i (i)}
										{#if i === firstFallen}<li class="fall">{t('CHUTE')} · {clock(box.t)}</li>{/if}
										{#if i === firstBack}<li class="fall back">
												{t('RÉTABLI')} · {clock(box.end)}
											</li>{/if}
										<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
										<li
											class:err={row.err}
											class:cited={box.signature?.line === row.text}
											class:now={i === spoken}
											onpointerenter={() => seek(row.t, false)}
										>
											<time>{clock(row.t)}</time>
											<span class="txt">{@render masked(row.text)}</span>
											<span
												class="n"
												title={row.n > 1
													? t('jusqu’à {time}', { time: clock(row.last) })
													: undefined}>{row.n > 1 ? `× ${row.n}` : ''}</span
											>
										</li>
									{:else}
										<li class="empty">{t('Aucune ligne dans l’heure.')}</li>
									{/each}
								</ol>
								<p>
									{box.late
										? t(
												'Lus au rétablissement : l’hôte était muet à la chute. Lignes semblables réunies.'
											)
										: t(
												'Figés à la chute, complétés au rétablissement. Lignes semblables réunies.'
											)}
								</p>
							{:else}
								<p>{t('L’hôte ne répond pas : les journaux seront lus à son retour.')}</p>
							{/if}
						</section>
					{/if}
				</div>
				<div class="foot">
					<section aria-label={t('Ce qui a changé')}>
						<h3>{t('Ce qui a changé · 7 jours')}</h3>
						<ul class="rows">
							{#each [...box.changes].reverse().slice(0, 8) as change, i (i)}
								<li class:hot={change.kind === 'image' && change.name === box.containers[0]?.name}>
									<span>{day(change.t)}</span><b
										>{change.kind === 'image'
											? t('{name} : image {from} → {to}', {
													name: change.name,
													from: change.from,
													to: change.to
												})
											: t('Config : {sections}', { sections: change.sections.join(', ') })}</b
									>
								</li>
							{:else}
								<li><span>{t('aucun')}</span><b>{t('rien de relevé')}</b></li>
							{/each}
						</ul>
					</section>
					<section aria-label={t('La même panne')}>
						<h3>{t('La même panne')}</h3>
						<ul class="rows">
							{#each box.returns.slice(0, SHOWN_RETURNS) as one (one.t)}
								<li>
									<span>{day(one.t)}</span>
									<b>
										{spanWords(one.durationMs)}
										{#if one.id && one.id !== box.id}
											<button type="button" class="link" onclick={() => (current = one.id)}
												>{t('ouvrir')}</button
											>
										{:else if one.id === box.id}<em>{t('celle-ci')}</em>{/if}
									</b>
								</li>
							{/each}
							{#if box.returns.length > SHOWN_RETURNS}
								<li>
									<span>{t('+ {n} autres', { n: box.returns.length - SHOWN_RETURNS })}</span><b></b>
								</li>
							{/if}
						</ul>
						{#if habit}
							<p class="advice">
								{t(
									'{hits} fois sur {total} vers {hour} h {minute} : une tâche planifiée est probable.',
									{
										hits: habit.hits,
										total: habit.total,
										hour: Math.floor(habit.minute / 60),
										minute: String(habit.minute % 60).padStart(2, '0')
									}
								)}
							</p>
						{/if}
						{#if updates}
							<p class="advice">
								{t('Les {n} captures suivent de moins d’un jour un changement de son image.', {
									n: updates
								})}
							</p>
						{/if}
					</section>
				</div>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	.blackbox {
		position: fixed;
		width: min(100rem, 92vw);
		max-width: 100rem;
		height: auto;
		max-height: 94vh;
		margin: auto;
		padding: 0;
		overflow: hidden;
		border: 1px solid var(--acc);
		background: #08080c;
		color: var(--color-ink);
		container: win / inline-size;
	}
	.blackbox[open] {
		display: flex;
		flex-direction: column;
	}
	/* Sans courbes à étirer, la hauteur du contenu : `auto` étire un dialog modal jusqu'à `max-height`. */
	.blackbox.short {
		height: fit-content;
	}
	.blackbox::backdrop {
		background: rgb(0 0 0 / 0.72);
	}
	.bar,
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
	}
	.bar {
		padding: 0.6rem 0.8rem;
	}
	.actions {
		margin-left: auto;
		gap: 0.3rem;
	}
	/* Les bandes réfléchissantes d'un enregistreur de vol. */
	.tape {
		flex: none;
		height: 0.4rem;
		opacity: 0.75;
		background: repeating-linear-gradient(-45deg, var(--acc) 0 0.9rem, transparent 0.9rem 1.5rem);
	}
	.content {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		scrollbar-width: thin;
	}
	h2,
	h3,
	p,
	ul,
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	h3 {
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: var(--text-micro);
		font-weight: 400;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}
	p {
		color: var(--color-label);
		font-size: 0.8rem;
	}
	.top {
		display: grid;
		grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
		gap: 1rem 1.6rem;
		padding: 1rem;
		border-bottom: 1px solid #2a2a2a;
	}
	.what,
	.sig {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		min-width: 0;
	}
	.what h3 {
		margin-top: 0.4rem;
	}
	.name {
		color: var(--color-bright);
		font-size: 1.75rem;
		font-weight: 700;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}
	.badge {
		align-self: flex-start;
		padding: 0.1rem 0.5rem;
		border: 1px solid currentColor;
		font-size: var(--text-micro);
		font-weight: 700;
		letter-spacing: 0.12em;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 1.1rem;
		font-size: 0.8rem;
	}
	.facts b,
	.rows b {
		color: var(--color-bright);
		font-weight: 400;
	}
	.sig {
		justify-content: center;
		padding: 0.7rem 0.85rem;
		border: 1px solid color-mix(in srgb, var(--acc) 45%, transparent);
		background: color-mix(in srgb, var(--acc) 6%, transparent);
	}
	.sig.none {
		border-color: #2a2a2a;
		background: none;
	}
	.sig strong {
		color: var(--color-bright);
		font-size: 1.1rem;
	}
	.sig ul {
		padding-left: 1.1rem;
		list-style: disc;
		font-size: 0.85rem;
	}
	.quote {
		color: var(--acc);
		font-family: var(--font-mono);
		font-size: 0.78rem;
		overflow-wrap: anywhere;
	}
	.cmd {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.cmd code {
		flex: 1;
		min-width: 0;
		padding: 0.4rem 0.55rem;
		overflow-x: auto;
		border: 1px solid #2a2a2a;
		background: #000;
		color: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 0.78rem;
		white-space: nowrap;
		scrollbar-width: thin;
	}
	.main {
		flex: 1;
		display: grid;
		grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
	}
	.main.solo {
		grid-template-columns: minmax(0, 1fr);
	}
	.rec {
		display: flex;
		flex-direction: column;
	}
	.rec,
	.logs {
		min-width: 0;
		padding: 0.9rem 1rem 1rem;
	}
	.lanes,
	.axis,
	.scrub {
		--lab: 13.5rem;
	}
	/* Les courbes prennent la hauteur que laisse le journal. */
	.lanes {
		position: relative;
		flex: 0 1 auto;
		display: flex;
		flex-direction: column;
		margin-top: 0.5rem;
	}
	.lanes:has(.curve) {
		flex-grow: 1;
	}
	.lane.curve {
		flex: 1 1 3rem;
		max-height: 11rem;
	}
	.lane,
	.axis,
	.scrub {
		display: grid;
		grid-template-columns: var(--lab) minmax(0, 1fr);
		align-items: center;
		gap: 0.6rem;
	}
	.lane {
		padding: 0.18rem 0;
	}
	.who {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		min-width: 0;
		font-family: var(--font-mono);
		font-size: 0.76rem;
	}
	.who > span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.who em {
		display: block;
		color: var(--color-label);
		font-style: normal;
		font-size: var(--text-micro);
	}
	.who small,
	.who output {
		margin-left: auto;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.who small {
		color: var(--color-label);
		font-size: var(--text-micro);
	}
	.who output {
		color: var(--color-bright);
	}
	.root .who > span {
		color: var(--color-red);
		font-weight: 700;
	}
	.state {
		position: relative;
		height: 0.75rem;
		background: color-mix(in srgb, var(--color-green) 45%, #000);
	}
	.root .state {
		height: 1.1rem;
	}
	.state i {
		position: absolute;
		inset-block: 0;
		min-width: 7px;
		background: var(--color-red);
	}
	.state .later {
		right: 0;
		min-width: 0;
		background: #17171c;
	}
	.trace {
		display: block;
		width: 100%;
		height: 100%;
		min-height: 2.8rem;
		overflow: visible;
		border-bottom: 1px solid #2a2a2a;
		background: linear-gradient(rgb(255 255 255 / 0.06) 1px, transparent 1px) 0 0 / 100% 50%;
	}
	.trace path {
		vector-effect: non-scaling-stroke;
	}
	.sep {
		height: 0.7rem;
	}
	.over {
		position: absolute;
		inset: 0 0 0 calc(var(--lab) + 0.6rem);
		cursor: ew-resize;
		touch-action: pan-y;
	}
	.mark,
	.head {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 0;
		pointer-events: none;
	}
	.mark {
		border-left: 1px solid var(--color-red);
	}
	.mark.back {
		border-left: 1px dashed var(--color-green);
	}
	.head {
		border-left: 1px solid #fff;
		box-shadow: 0 0 8px rgb(255 255 255 / 0.55);
	}
	.ticks {
		position: relative;
		height: 1.3rem;
		color: var(--color-label);
		font-size: var(--text-micro);
	}
	.ticks span {
		position: absolute;
		transform: translateX(-50%);
		white-space: nowrap;
	}
	.ticks .first {
		transform: none;
	}
	.ticks .last {
		transform: translateX(-100%);
	}
	.ticks .fall {
		color: var(--color-red);
		font-weight: 700;
	}
	.ticks .back {
		color: var(--color-green);
	}
	.scrub label {
		color: var(--color-bright);
		font-size: 0.78rem;
		font-variant-numeric: tabular-nums;
	}
	.scrub input {
		width: 100%;
		height: var(--hit);
		margin: 0;
		accent-color: var(--acc);
	}
	.logs {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-height: 0;
		border-left: 1px solid #2a2a2a;
	}
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
	}
	.lines {
		flex: 1 1 20rem;
		min-height: 12rem;
		max-height: 28rem;
		overflow-y: auto;
		font-size: 0.76rem;
		scrollbar-width: thin;
	}
	.lines li {
		display: grid;
		grid-template-columns: 4.8rem minmax(0, 1fr) auto;
		gap: 0.6rem;
		padding: 0.22rem 0.35rem;
		border-left: 2px solid transparent;
	}
	.lines time {
		color: var(--color-label);
		font-variant-numeric: tabular-nums;
	}
	.txt {
		overflow-wrap: anywhere;
	}
	.n {
		color: var(--sec);
		white-space: nowrap;
	}
	.err .txt {
		color: var(--color-bright);
	}
	.lines .cited {
		border-color: var(--acc);
		background: color-mix(in srgb, var(--acc) 10%, transparent);
	}
	.lines .now {
		background: rgb(255 255 255 / 0.09);
	}
	.lines .fall,
	.lines .empty {
		display: block;
	}
	.lines .fall {
		margin: 0.25rem 0;
		border-block: 1px solid currentColor;
		color: var(--color-red);
		font-size: var(--text-micro);
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.lines .fall.back {
		color: var(--color-green);
	}
	.mask {
		padding: 0 0.3em;
		background: #333;
		color: #ddd;
	}
	.locked {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: center;
		gap: 0.7rem;
		min-height: 12rem;
	}
	.locked b {
		color: var(--acc);
		font-size: 1.6rem;
		letter-spacing: 0.2em;
	}
	.locked input {
		min-height: var(--hit);
		width: min(100%, 18rem);
		padding: 0 0.6rem;
		border: 1px solid #2a2a2a;
		background: #000;
		color: var(--color-bright);
	}
	.foot {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		border-top: 1px solid #2a2a2a;
	}
	.foot section {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
		padding: 0.9rem 1rem 1rem;
	}
	.foot section + section {
		border-left: 1px solid #2a2a2a;
	}
	.rows {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		font-family: var(--font-mono);
		font-size: 0.8rem;
	}
	.rows li {
		display: grid;
		grid-template-columns: 10.5rem minmax(0, 1fr);
		gap: 0.6rem;
	}
	/* L'état à la capture sur deux colonnes : la fenêtre tient sur un écran sans défiler. */
	.what .rows {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.3rem 1.4rem;
	}
	.rows li > span {
		color: var(--color-label);
	}
	.rows b {
		overflow-wrap: anywhere;
	}
	.rows em {
		color: var(--color-label);
	}
	.rows .bad b {
		color: var(--color-red);
	}
	.rows .hot b,
	.advice {
		color: var(--acc);
	}
	.link {
		padding: 0 0.4rem;
		color: var(--acc);
		text-decoration: underline;
	}
	.sent {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding: 1rem;
	}
	.sent pre {
		margin: 0;
		padding: 0.8rem;
		border: 1px solid #2a2a2a;
		background: #000;
		font-family: var(--font-mono);
		font-size: 0.78rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		user-select: text;
	}
	@container win (max-width: 62rem) {
		.top,
		.main {
			grid-template-columns: minmax(0, 1fr);
		}
		.logs {
			border-left: 0;
			border-top: 1px solid #2a2a2a;
		}
		.foot {
			grid-template-columns: minmax(0, 1fr);
		}
		.foot section + section {
			border-left: 0;
			border-top: 1px solid #2a2a2a;
		}
	}
	@container win (max-width: 40rem) {
		.lane,
		.axis,
		.scrub {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.1rem;
		}
		.lanes {
			--lab: 0rem;
		}
		.axis > :first-child {
			display: none;
		}
		.over {
			inset: 0;
		}
		/* Les repères traversent la largeur entière : les mots passent devant. */
		.who {
			position: relative;
			z-index: 1;
			pointer-events: none;
		}
		.who small,
		.who output {
			padding-left: 0.3rem;
			background: #08080c;
		}
		.actions {
			width: 100%;
			margin: 0;
		}
		.actions :global(.cw-card-action) {
			flex: 1;
		}
		.name {
			font-size: 1.4rem;
		}
		.lines li {
			grid-template-columns: 4.8rem minmax(0, 1fr);
		}
		.n {
			grid-column: 2;
		}
		.rows li {
			grid-template-columns: 8.4rem minmax(0, 1fr);
		}
		.what .rows {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 760px) {
		.blackbox {
			inset: 0;
		}
	}
</style>
