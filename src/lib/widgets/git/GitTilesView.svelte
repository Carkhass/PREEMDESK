<script>
	import { flushSync } from 'svelte';
	import { t } from '#lib/i18n/t.js';
	import { repoNeedsAction } from '#lib/providers/git.js';
	import { placeMenu } from '#lib/ui/place-menu.js';
	import {
		activityCells,
		buildSmallOverflow,
		fmtInt,
		formatRunDuration,
		overflowDetail,
		planTileBody,
		planTileGrid,
		shortAge,
		sortGitRepos,
		weeklyTotals12
	} from './layout.js';

	/**
	 * Vue d'ensemble M1 — Tuiles multi-dépôts (2 à 6 dépôts en AUTO, ou forcée via la roue crantée) :
	 * - matrice 12×7 bornée et presque carrée (<= ~25 % de la tuile et <= 7,5 rem), stats à côté ;
	 * - la place libre sur les tuiles hautes affiche PR ouvertes, dernières actions et derniers commits
	 *   (mesurés sur le DOM réel, 0 appel supplémentaire) ;
	 * - tuile basse (6 dépôts) : matrice courte + dernier commit sur 2 lignes ;
	 * - dépôt illisible : phrase discrète sur le LAN, neutre hors LAN, sans grand cadre vide.
	 * @type {{
	 *   repos: import('#lib/providers/git.js').GitRepo[],
	 *   hidden: Set<string>,
	 *   uid: string,
	 *   rootFontPx: number,
	 *   fontsTick: number,
	 *   isCoarse: boolean,
	 *   outside?: boolean,
	 *   onopen: (repoId: string, pos: { clientX: number, clientY: number, keyboard: boolean }) => void
	 * }}
	 */
	let { repos, hidden, uid, rootFontPx, fontsTick, isCoarse, outside = false, onopen } = $props();

	const showVersion = $derived(!hidden.has('version'));
	const showActivity = $derived(!hidden.has('activity'));
	const showCommit = $derived(!hidden.has('commit'));
	const showPrs = $derived(!hidden.has('prs'));

	let wrapW = $state(0);
	let wrapH = $state(0);
	/** @type {HTMLElement | undefined} */
	let wrapEl = $state();
	/** @type {HTMLElement | undefined} */
	let gridEl = $state();

	const sortedRepos = $derived(sortGitRepos(repos));
	const fallbackPlan = $derived(
		planTileGrid(sortedRepos, wrapW, wrapH, {
			minTileW: 16.5 * rootFontPx,
			minTileH:
				(showActivity ? 11.2 : 7.4) * rootFontPx +
				(showVersion ? 1.4 * rootFontPx : 0) +
				(showCommit ? 2.4 * rootFontPx : 0) +
				(showPrs ? 1.6 * rootFontPx : 0),
			moreH: isCoarse ? Math.max(44, 2.75 * rootFontPx) : 2.35 * rootFontPx,
			gap: 0.55 * rootFontPx
		})
	);

	let fitted = $state(/** @type {ReturnType<typeof planTileGrid> | null} */ (null));
	/** Dimensions mesurées d'une tuile pour borner la matrice et doser PR / actions / commits. */
	let tileBox = $state({ w: 320, h: 240 });
	/** Ajustements descendants par dépôt si une tuile riche dépasse sa hauteur. @type {Record<string, { maxPrs: number, maxRuns: number, maxCommits: number }>} */
	let bodyTrims = $state({});

	const plan = $derived.by(() => {
		const base = fitted ?? fallbackPlan;
		// Toujours projeter la géométrie calculée sur les objets `sortedRepos` frais (jamais d'instantané figé).
		const count = Math.min(sortedRepos.length, base.visible.length);
		const visible = sortedRepos.slice(0, count);
		const hiddenRepos = sortedRepos.slice(count);
		return {
			...base,
			visible,
			overflow: hiddenRepos.length ? buildSmallOverflow(hiddenRepos) : null
		};
	});

	/** Calcule le plan de contenu d'une tuile (matrice bornée + PR/Actions/Commits selon la hauteur). @param {import('#lib/providers/git.js').GitRepo} repo */
	function bodyPlanFor(repo) {
		const fixedH = (1.6 + (showVersion ? 1.5 : 0) + (showPrs ? 1.9 : 0) + 1.8) * rootFontPx;
		const base = planTileBody(tileBox.h, Math.max(160, tileBox.w - 1.4 * rootFontPx), {
			rootPx: rootFontPx,
			showActivity: showActivity && !repo.error,
			prCount: repo.prs.length,
			runCount: repo.runs.length,
			commitCount: repo.commits.length,
			fixedH,
			rowH: 1.9 * rootFontPx,
			secHeadH: 1.15 * rootFontPx,
			emptyLineH: 1.35 * rootFontPx,
			gap: 0.35 * rootFontPx
		});
		const trim = bodyTrims[repo.id];
		if (!trim || !base.rich) return base;
		return {
			...base,
			maxPrs: Math.min(base.maxPrs, trim.maxPrs),
			maxRuns: Math.min(base.maxRuns, trim.maxRuns),
			maxCommits: Math.min(base.maxCommits, trim.maxCommits)
		};
	}

	const fitKey = $derived(
		[
			Math.round(wrapW),
			Math.round(wrapH),
			rootFontPx,
			fontsTick,
			isCoarse ? 1 : 0,
			showVersion ? 1 : 0,
			showActivity ? 1 : 0,
			showCommit ? 1 : 0,
			showPrs ? 1 : 0,
			repos.map((r) => `${r.id}:${r.mainCi}:${r.activity?.status ?? ''}`).join('|')
		].join('#')
	);

	let lastFitKey = '';
	let fitQueued = false;
	let isFitting = false;

	/** Mesure la hauteur réelle minimale d'une tuile et ajuste la grille avant peinture (zéro clignotement). */
	function fitTilesDom() {
		if (!wrapEl || !gridEl || !repos.length) return;
		const availW = wrapEl.clientWidth;
		const availH = wrapEl.clientHeight;
		if (availW <= 0 || availH <= 0) return;

		const gap = parseFloat(getComputedStyle(gridEl).rowGap) || 0;
		const minTileW = Math.max(15.5 * rootFontPx, 220);

		// Passe 1 : mesure une tuile naturelle compacte (hauteur minimale sans mode riche ni étirement)
		tileBox = { w: 260, h: 170 };
		bodyTrims = {};
		fitted = {
			cols: Math.max(1, Math.min(3, Math.floor((availW + gap) / (minTileW + gap)))),
			rowsCount: 1,
			visible: repos.slice(0, Math.min(repos.length, 3)),
			overflow: buildSmallOverflow([repos[repos.length - 1]])
		};
		flushSync();

		const sampleTiles = [...gridEl.querySelectorAll(':scope > .git-tile')];
		// Hauteur naturelle : on lit scrollHeight des enfants de chaque tuile échantillon
		const measuredMinH = sampleTiles.length
			? Math.max(
					...sampleTiles.map((el) => {
						const cs = getComputedStyle(el);
						const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
						const innerGap = parseFloat(cs.rowGap) || 0;
						const kids = [...el.children];
						const kidsH = kids.reduce((s, k) => {
							if (k.classList.contains('tile-activity')) {
								// Hauteur minimale utile du bloc activité (entête + matrice mini 2.9 rem)
								return s + 4.2 * rootFontPx;
							}
							return s + k.getBoundingClientRect().height;
						}, 0);
						return Math.ceil(pad + kidsH + Math.max(0, kids.length - 1) * innerGap + 4);
					})
				)
			: 11 * rootFontPx;

		const moreH =
			wrapEl.querySelector('.ov-more-btn')?.getBoundingClientRect().height ??
			(isCoarse ? Math.max(44, 2.75 * rootFontPx) : 2.35 * rootFontPx);

		let nextPlan = planTileGrid(repos, availW, availH, {
			minTileW,
			minTileH: measuredMinH,
			moreH,
			gap,
			safetyPx: 2
		});
		fitted = nextPlan;
		flushSync();

		// Garde-fou descendant : si le conteneur déborde encore de > 2 px, retire une rangée de tuiles
		for (let step = 0; step < 6 && wrapEl.scrollHeight > availH + 2; step += 1) {
			if (nextPlan.rowsCount <= 1) break;
			const newRows = nextPlan.rowsCount - 1;
			const cap = Math.max(1, nextPlan.cols * newRows);
			const vis = repos.slice(0, cap);
			const hid = repos.slice(cap);
			nextPlan = {
				cols: nextPlan.cols,
				rowsCount: newRows,
				visible: vis,
				overflow: buildSmallOverflow(hid)
			};
			fitted = nextPlan;
			flushSync();
		}

		// Mesure la taille effective d'une tuile de la grille et élague si une tuile riche dépasse de > 2 px.
		const rowsH = nextPlan.overflow ? Math.max(120, availH - moreH - gap) : availH;
		const effTileH = Math.floor(
			(rowsH - Math.max(0, nextPlan.rowsCount - 1) * gap) / Math.max(1, nextPlan.rowsCount)
		);
		const effTileW = Math.floor(
			(availW - Math.max(0, nextPlan.cols - 1) * gap) / Math.max(1, nextPlan.cols)
		);
		bodyTrims = {};
		tileBox = { w: Math.max(180, effTileW), h: Math.max(120, effTileH) };
		flushSync();

		for (let pass = 0; pass < 10; pass += 1) {
			const tiles = [...gridEl.querySelectorAll(':scope > .git-tile:not(.is-unreadable)')];
			let trimmedAny = false;
			const nextTrims = { ...bodyTrims };
			for (const el of tiles) {
				if (el.scrollHeight <= el.clientHeight + 2) continue;
				const id = el.getAttribute('data-open-repo');
				const repo = id ? sortedRepos.find((r) => r.id === id) : null;
				if (!repo) continue;
				const cur = bodyPlanFor(repo);
				if (!cur.rich) continue;
				if (cur.maxCommits > 1) {
					nextTrims[repo.id] = { ...cur, maxCommits: cur.maxCommits - 1 };
					trimmedAny = true;
				} else if (cur.maxRuns > 1) {
					nextTrims[repo.id] = { ...cur, maxRuns: cur.maxRuns - 1 };
					trimmedAny = true;
				} else if (cur.maxPrs > 1) {
					nextTrims[repo.id] = { ...cur, maxPrs: cur.maxPrs - 1 };
					trimmedAny = true;
				} else if (cur.maxCommits > 0) {
					nextTrims[repo.id] = { ...cur, maxCommits: 0 };
					trimmedAny = true;
				} else if (cur.maxRuns > 0) {
					nextTrims[repo.id] = { ...cur, maxRuns: 0 };
					trimmedAny = true;
				} else if (cur.maxPrs > 0) {
					nextTrims[repo.id] = { ...cur, maxPrs: 0 };
					trimmedAny = true;
				}
			}
			if (!trimmedAny) break;
			bodyTrims = nextTrims;
			flushSync();
		}
	}

	function runFit() {
		fitQueued = false;
		if (isFitting || typeof window === 'undefined') return;
		const key = fitKey;
		if (key === lastFitKey) return;
		isFitting = true;
		try {
			fitTilesDom();
			lastFitKey = key;
		} finally {
			isFitting = false;
		}
	}

	$effect(() => {
		void fitKey;
		if (typeof window === 'undefined' || isFitting || fitQueued) return;
		fitQueued = true;
		queueMicrotask(runFit);
	});

	/**
	 * Action Svelte : laisse le titre du commit sur 2 lignes, et active un défilement doux vertical
	 * UNIQUEMENT si le texte dépasse réellement 2 lignes (en mouvement réduit : infobulle complète).
	 * @param {HTMLElement} node
	 * @param {string} text
	 */
	function commitOverflow(node, text) {
		const check = () => {
			const inner = /** @type {HTMLElement | null} */ (node.firstElementChild);
			if (!inner) return;
			const diff = Math.ceil(inner.scrollHeight - node.clientHeight);
			if (diff > 2) {
				node.dataset.overflow = 'true';
				node.style.setProperty('--scroll-y', `-${diff}px`);
				node.title = text;
			} else {
				delete node.dataset.overflow;
				node.style.removeProperty('--scroll-y');
				node.removeAttribute('title');
			}
		};
		const ro = new ResizeObserver(check);
		ro.observe(node);
		queueMicrotask(check);
		return {
			update(/** @type {string} */ next) {
				text = next;
				queueMicrotask(check);
			},
			destroy() {
				ro.disconnect();
			}
		};
	}

	/** @param {MouseEvent} ev @param {string} repoId */
	function handleOpen(ev, repoId) {
		const keyboard = ev.detail === 0;
		const rect = /** @type {HTMLElement} */ (ev.currentTarget).getBoundingClientRect();
		onopen(repoId, {
			clientX: keyboard ? rect.left + rect.width / 2 : ev.clientX,
			clientY: keyboard ? rect.top + rect.height / 2 : ev.clientY,
			keyboard
		});
	}

	/** @param {import('#lib/providers/git.js').GitRepo} repo */
	const dotState = (repo) =>
		repo.mainCi === 'fail'
			? 'off'
			: repo.mainCi === 'running'
				? 'running'
				: repo.mainCi === 'none' || repo.quiet
					? 'quiet'
					: 'ok';

	// Popover "+N calmes" / "+N à voir"
	/** @type {HTMLElement | undefined} */
	let moreBtn = $state();
	/** @type {HTMLElement | undefined} */
	let morePop = $state();
	function placeMore() {
		if (moreBtn && morePop) placeMenu(moreBtn, morePop, 6, 'start');
	}
	/** @param {ToggleEvent} ev */
	function onMoreToggle(ev) {
		placeMore();
		if (ev.newState === 'closed') {
			queueMicrotask(() => {
				if (!document.activeElement || document.activeElement === document.body) {
					moreBtn?.focus();
				}
			});
		}
	}
</script>

<div class="m1-body" bind:this={wrapEl} bind:clientWidth={wrapW} bind:clientHeight={wrapH}>
	<div
		class="m1-grid"
		bind:this={gridEl}
		style:--cols={plan.cols}
		style:--rows={Math.max(1, plan.rowsCount)}
	>
		{#each plan.visible as repo (repo.id)}
			{@const latest = repo.commits[0]}
			{@const unreadable = Boolean(repo.error)}
			{@const body = bodyPlanFor(repo)}
			{@const tileState = unreadable
				? 'is-unreadable'
				: repo.mainCi === 'fail'
					? 'is-fail'
					: repo.conflictCount > 0
						? 'is-conflict'
						: repo.reviewCount > 0
							? 'is-review'
							: repo.quiet
								? 'is-quiet'
								: ''}
			{@const cells =
				!unreadable && showActivity && repo.activity?.status === 'ok'
					? activityCells(repo.activity.weeks26, 12)
					: []}
			{@const thisWeek =
				!unreadable && repo.activity?.status === 'ok'
					? (weeklyTotals12(repo.activity.weeks26).at(-1) ?? 0)
					: null}
			<button
				type="button"
				class="cw-socle git-tile {tileState}"
				data-open-repo={repo.id}
				data-search
				onclick={(ev) => handleOpen(ev, repo.id)}
			>
				<div class="tile-head">
					<span class="cw-dot" data-state={dotState(repo)} aria-hidden="true"></span>
					<span class="tile-name">
						<span class="owner">{repo.owner}/</span><b>{repo.name}</b>
					</span>
					<span class="tile-state">
						{#if unreadable}
							<span class="st-badge muted">○ {t('INDISPO')}</span>
						{:else if repo.mainCi === 'fail'}
							<span class="st-badge fail">× {t('ÉCHEC')}</span>
						{:else if repo.mainCi === 'running'}
							<span class="st-badge review">
								<span class="cw-dot" data-state="running" style="--dot-size:7px" aria-hidden="true"
								></span>
								{t('EN COURS')}
							</span>
						{:else if repo.mainCi === 'none'}
							<span class="st-badge muted">○ {t('SANS CI')}</span>
						{:else if repo.quiet}
							<span class="st-badge muted">● {t('CALME')}</span>
						{:else}
							<span class="st-badge ok">● {t('OK')}</span>
						{/if}
					</span>
				</div>

				{#if unreadable}
					<p class="tile-unreadable-msg font-mono">
						{outside
							? t('Dépôt indisponible.')
							: t('Dépôt privé ou introuvable : ajoute un jeton GitHub qui y a accès')}
					</p>
				{:else}
					{#if showVersion}
						<div class="tile-meta font-mono">
							{#if repo.release}
								<span class="tile-rel">
									<strong class="rel-tag">{repo.release.tag}</strong>
									{#if repo.release.prerelease}
										<span class="pre-badge">{t('pré-version')}</span>
									{/if}
									{#if repo.release.publishedAt}
										<span class="muted">{shortAge(repo.release.publishedAt)}</span>
									{/if}
								</span>
							{:else}
								<span class="muted">{t('Sans version')}</span>
							{/if}
							<span class="tile-counts">
								{#if repo.openIssues !== null}
									<span
										>{t(
											{ one: '{n} issue', other: '{n} issues' },
											{ n: fmtInt(repo.openIssues) }
										)}</span
									>
								{/if}
								{#if repo.stars !== null}
									<span>★ {fmtInt(repo.stars)}</span>
								{/if}
							</span>
						</div>
					{/if}

					{#if showActivity}
						<div class="tile-activity">
							{#if repo.activity?.status === 'ok'}
								<div class="tile-act-row">
									<div
										class="tile-matrix"
										style:--mat-h="{body.matH}px"
										style:--mat-w="{body.matW}px"
										aria-hidden="true"
									>
										{#each cells as cell, i (i)}
											<i class="m-cell l{cell.level}"></i>
										{/each}
									</div>
									<div class="tile-act-stats font-mono">
										<span class="muted">{t('12 sem.')}</span>
										<strong class="tile-act-val">
											{t(
												{ one: '{n} commit', other: '{n} commits' },
												{ n: fmtInt(repo.activity.total12) }
											)}
										</strong>
										{#if thisWeek !== null}
											<span class="muted">{t('cette sem. : {n}', { n: fmtInt(thisWeek) })}</span>
										{/if}
									</div>
								</div>
							{:else}
								<div class="tile-act-empty font-mono">
									{#if repo.activity?.status === 'budget'}
										{t('Activité mise de côté (<= 48 req/h sans jeton)')}
									{:else if repo.activity?.status === 'unloaded' || repo.activity?.status === 'pending'}
										{t('Activité en cours de lecture')}
									{:else}
										{t('Activité indisponible')}
									{/if}
								</div>
							{/if}
						</div>
					{/if}

					{#if body.rich}
						<div class="tile-rich">
							<!-- 1. PR ouvertes (ou 1 ligne discrète si vide) -->
							{#if showPrs}
								{#if repo.prs.length === 0}
									<span class="tile-empty-line font-mono">{t('Aucune Pull Request ouverte.')}</span>
								{:else if body.maxPrs > 0}
									<div class="tile-sec">
										<div class="tile-sec-head font-mono">
											<span>{t('Pull Requests ouvertes')}</span>
											<span class="muted">{repo.prs.length}</span>
										</div>
										<ul class="tile-list">
											{#each repo.prs.slice(0, body.maxPrs) as pr (pr.number)}
												<li class="tile-item">
													<span class="item-num font-mono">#{pr.number}</span>
													<span class="item-title">{pr.title}</span>
													{#if pr.conflict}
														<span class="st-badge warn">▲ {t('CONFLIT')}</span>
													{:else if pr.reviewRequested}
														<span class="st-badge review">◆ {t('À RELIRE')}</span>
													{:else if pr.draft}
														<span class="st-badge muted">{t('BROUILLON')}</span>
													{/if}
												</li>
											{/each}
										</ul>
									</div>
								{/if}
							{/if}

							<!-- 2. Dernières actions (si présentes) -->
							{#if repo.runs.length > 0 && body.maxRuns > 0}
								<div class="tile-sec">
									<div class="tile-sec-head font-mono">
										<span>{t('Actions récentes')}</span>
										<span class="muted">{repo.runs.length}</span>
									</div>
									<ul class="tile-list">
										{#each repo.runs.slice(0, body.maxRuns) as run (run.id)}
											{@const rState =
												run.status === 'fail'
													? 'off'
													: run.status === 'running'
														? 'running'
														: run.status === 'ok'
															? 'ok'
															: 'quiet'}
											<li class="tile-item">
												<span
													class="cw-dot"
													data-state={rState}
													style="--dot-size:7px"
													aria-hidden="true"
												></span>
												<span class="item-title">{run.title || run.name}</span>
												<span class="item-meta font-mono">
													{#if run.durationSec}{formatRunDuration(run.durationSec)} ·
													{/if}{shortAge(run.at)}
												</span>
											</li>
										{/each}
									</ul>
								</div>
							{/if}

							<!-- 3. Derniers commits -->
							{#if showCommit && repo.commits.length > 0 && body.maxCommits > 0}
								<div class="tile-sec tile-sec-commits">
									<div class="tile-sec-head font-mono">
										<span>{t('Derniers commits')}</span>
										<span class="muted">{repo.commits.length}</span>
									</div>
									<ul class="tile-list">
										{#each repo.commits.slice(0, body.maxCommits) as c (c.sha || c.message)}
											<li class="tile-item">
												<span class="item-sha font-mono">{c.sha}</span>
												<span class="item-title">{c.message}</span>
												<span class="item-meta font-mono">
													{#if c.author}@{c.author} ·
													{/if}{shortAge(c.at)}
												</span>
											</li>
										{/each}
									</ul>
								</div>
							{/if}
						</div>
					{:else if showCommit}
						<div class="tile-commit">
							{#if latest}
								<div class="tile-commit-box" use:commitOverflow={latest.message}>
									<span class="tile-commit-msg">{latest.message}</span>
								</div>
								<span class="tile-commit-meta font-mono">
									<span class="sha">{latest.sha}</span>
									<span aria-hidden="true">·</span>
									<span>{shortAge(latest.at)}</span>
								</span>
							{:else}
								<span class="muted font-mono">{t('Aucun commit récent.')}</span>
							{/if}
						</div>
					{/if}

					{#if showPrs}
						<div
							class="tile-prs font-mono"
							title={repo.prCount > 0 && repo.conflictsUnchecked > 0
								? t('conflits non vérifiés')
								: undefined}
						>
							{#if repo.conflictCount > 0}
								<span class="st-badge warn"
									>▲ {t(
										{ one: '{n} CONFLIT', other: '{n} CONFLITS' },
										{ n: repo.conflictCount }
									)}</span
								>
							{/if}
							{#if repo.reviewCount > 0}
								<span class="st-badge review">◆ {t('{n} À RELIRE', { n: repo.reviewCount })}</span>
							{/if}
							<span class="pr-total" class:muted={repo.prCount === 0}>
								{t({ one: '{n} PR', other: '{n} PR' }, { n: repo.prCount })}
							</span>
						</div>
					{/if}
				{/if}
			</button>
		{/each}
	</div>

	{#if plan.overflow}
		{@const ov = plan.overflow}
		{@const ovNames = ov.repos.map((r) => r.name).join(', ')}
		<div class="ov-more-wrap">
			<button
				bind:this={moreBtn}
				type="button"
				class="ov-more-btn"
				class:has-action={ov.hasAction}
				popovertarget="{uid}-tiles-more"
			>
				<strong>
					{#if ov.hasAction}
						{t('+{n} à voir', { n: ov.count })}
					{:else}
						{t({ one: '+{n} calme', other: '+{n} calmes' }, { n: ov.count })}
					{/if}
				</strong>
				<span class="ov-more-names">{ov.hasAction ? overflowDetail(ov) : ovNames}</span>
			</button>
			<div
				bind:this={morePop}
				id="{uid}-tiles-more"
				popover
				role="dialog"
				class="cw-panel cw-menu ov-popover"
				aria-label={ov.hasAction ? t('Autres dépôts à voir') : t('Autres dépôts calmes')}
				onbeforetoggle={placeMore}
				ontoggle={onMoreToggle}
			>
				<div class="ov-pop-head">
					<h3 class="cw-tag">
						{ov.hasAction
							? t('+{n} À VOIR', { n: ov.count })
							: t({ one: '+{n} CALME', other: '+{n} CALMES' }, { n: ov.count })}
					</h3>
					<button
						type="button"
						class="cw-card-action"
						popovertarget="{uid}-tiles-more"
						popovertargetaction="hide"
					>
						{t('FERMER')} <span aria-hidden="true">✕</span>
					</button>
				</div>
				<ul class="ov-pop-list">
					{#each ov.repos as hr (hr.id)}
						<li>
							<button
								type="button"
								class="ov-pop-row"
								class:is-action={repoNeedsAction(hr)}
								onclick={(ev) => {
									morePop?.hidePopover?.();
									handleOpen(ev, hr.id);
								}}
							>
								<span class="cw-dot" data-state={dotState(hr)} aria-hidden="true"></span>
								<span class="repo">{hr.id}</span>
								{#if hr.mainCi === 'fail'}
									<span class="st-badge fail">× {t('ÉCHEC')}</span>
								{:else if hr.mainCi === 'running'}
									<span class="st-badge review">{t('EN COURS')}</span>
								{/if}
								{#if hr.conflictCount > 0}
									<span class="st-badge warn">▲ {hr.conflictCount}</span>
								{/if}
								{#if hr.reviewCount > 0}
									<span class="st-badge review">◆ {hr.reviewCount}</span>
								{/if}
								<span class="age">{shortAge(hr.commits[0]?.at)}</span>
							</button>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/if}
</div>

<style>
	.m1-body {
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		overflow: hidden;
	}
	.m1-grid {
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		display: grid;
		grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr));
		grid-template-rows: repeat(var(--rows, 2), minmax(0, 1fr));
		gap: 0.55rem;
		overflow: hidden;
	}
	.git-tile {
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
		gap: 0.32rem;
		padding: 0.55rem 0.68rem;
		min-width: 0;
		min-height: 0;
		text-align: left;
		color: inherit;
		cursor: pointer;
		border-left: 2px solid var(--color-line);
		transition:
			background-color 0.12s,
			border-color 0.12s;
	}
	.git-tile:hover,
	.git-tile:focus-visible {
		background: rgb(255 255 255 / 0.055);
		border-color: var(--sec);
	}
	.git-tile.is-fail {
		border-left: 3px solid var(--color-red);
		background: color-mix(in srgb, var(--color-red) 9%, #000);
		box-shadow: var(
			--no-glow,
			inset 3px 0 14px -4px color-mix(in srgb, var(--color-red) 55%, transparent)
		);
	}
	.git-tile.is-conflict {
		border-left: 3px solid var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 6%, #000);
	}
	.git-tile.is-review {
		border-left: 3px solid var(--sec);
		background: color-mix(in srgb, var(--sec) 5%, #000);
	}
	.git-tile.is-quiet {
		border-left-color: var(--color-line-soft);
	}
	.git-tile.is-unreadable {
		align-self: start;
		border-left-color: var(--color-line);
		opacity: 0.85;
	}
	.tile-unreadable-msg {
		margin: 0.15rem 0 0;
		font-size: 0.72rem;
		line-height: 1.35;
		color: var(--color-label);
	}

	.tile-head {
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		gap: 0.42rem;
		min-width: 0;
	}
	.tile-name {
		flex: 1 1 0;
		min-width: 0;
		font-family: var(--font-display);
		font-size: 1rem;
		line-height: 1.15;
		color: var(--color-bright);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tile-name .owner {
		color: var(--color-label);
		font-weight: 500;
	}
	.tile-name b {
		font-weight: 700;
	}
	.tile-state {
		flex: none;
	}

	.tile-meta {
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
		font-size: 0.68rem;
		color: var(--color-label);
		min-width: 0;
	}
	.tile-rel {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
	}
	.rel-tag {
		color: var(--acc);
		font-weight: 700;
	}
	.pre-badge {
		display: inline-flex;
		align-items: center;
		padding: 0.02rem 0.28rem;
		border: 1px solid color-mix(in srgb, var(--acc) 55%, transparent);
		background: color-mix(in srgb, var(--acc) 10%, #000);
		color: var(--acc);
		font-size: 0.6rem;
		font-weight: 600;
		white-space: nowrap;
	}
	.tile-counts {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		white-space: nowrap;
		flex: none;
	}

	/* Activité 12 semaines : matrice bornée, cases quasi carrées (12/7), stats à côté */
	.tile-activity {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.tile-act-row {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		min-width: 0;
	}
	.tile-matrix {
		flex: 0 0 auto;
		width: var(--mat-w, 7.2rem);
		height: var(--mat-h, 4.2rem);
		max-width: 65%;
		max-height: 8rem;
		aspect-ratio: 12 / 7;
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		grid-template-rows: repeat(7, minmax(0, 1fr));
		grid-auto-flow: column;
		gap: 2px;
	}
	.tile-act-stats {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.14rem;
		font-size: 0.66rem;
		line-height: 1.25;
	}
	.tile-act-val {
		color: var(--color-bright);
		font-weight: 700;
		white-space: nowrap;
	}
	/* Contenu riche sur les tuiles hautes : PR ouvertes -> Actions -> Commits */
	.tile-rich {
		flex: 1 1 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 0.42rem;
		overflow: hidden;
	}
	.tile-empty-line {
		font-size: 0.66rem;
		color: var(--color-label);
	}
	.tile-sec {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		min-width: 0;
	}
	.tile-sec-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem;
		font-size: 0.62rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-label);
		border-bottom: 1px solid var(--color-line-soft);
		padding-bottom: 0.1rem;
	}
	.tile-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.18rem;
		min-width: 0;
	}
	.tile-item {
		display: flex;
		align-items: baseline;
		gap: 0.35rem;
		min-width: 0;
		font-size: 0.78rem;
		line-height: 1.25;
	}
	.item-num,
	.item-sha {
		flex: none;
		font-size: 0.66rem;
		color: var(--sec);
	}
	.item-title {
		flex: 1 1 0;
		min-width: 0;
		font-family: var(--font-display);
		font-weight: 600;
		color: var(--color-bright);
		overflow: hidden;
		white-space: nowrap;
	}
	.item-meta {
		flex: none;
		font-size: 0.64rem;
		color: var(--color-label);
		white-space: nowrap;
	}
	.m-cell {
		display: block;
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.m-cell.l0 {
		background: transparent;
		box-shadow: inset 0 0 0 1px var(--color-line);
	}
	.m-cell.l1 {
		background: color-mix(in srgb, var(--acc) 26%, #000);
	}
	.m-cell.l2 {
		background: color-mix(in srgb, var(--acc) 52%, #000);
	}
	.m-cell.l3 {
		background: color-mix(in srgb, var(--acc) 78%, #000);
	}
	.m-cell.l4 {
		background: var(--acc);
	}
	.tile-act-empty {
		flex: 1 1 auto;
		display: flex;
		align-items: center;
		font-size: 0.65rem;
		color: var(--color-label);
		padding: 0.2rem 0.4rem;
		border: 1px dashed var(--color-line);
	}

	/* Dernier commit : 2 lignes visibles, puis défilement doux vertical s'il dépasse encore */
	.tile-commit {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		min-width: 0;
	}
	.tile-commit-box {
		overflow: hidden;
		max-height: 2.45em;
		font-family: var(--font-display);
		font-size: 0.86rem;
		font-weight: 600;
		line-height: 1.22;
		color: var(--color-bright);
	}
	.tile-commit-msg {
		display: block;
		overflow-wrap: break-word;
	}
	@media (prefers-reduced-motion: no-preference) {
		.git-tile:hover :global(.tile-commit-box[data-overflow='true'] .tile-commit-msg),
		.git-tile:focus-visible :global(.tile-commit-box[data-overflow='true'] .tile-commit-msg) {
			animation: tile-commit-scroll 5s ease-in-out infinite alternate;
		}
	}
	@keyframes tile-commit-scroll {
		0%,
		18% {
			transform: translateY(0);
		}
		82%,
		100% {
			transform: translateY(var(--scroll-y, 0px));
		}
	}
	.tile-commit-meta {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.66rem;
		color: var(--color-label);
	}
	.tile-commit-meta .sha {
		color: var(--sec);
	}

	.tile-prs {
		flex: 0 0 auto;
		margin-top: auto;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.32rem;
		font-size: 0.68rem;
		padding-top: 0.18rem;
		border-top: 1px solid var(--color-line-soft);
	}
	.pr-total {
		margin-left: auto;
		color: var(--color-ink);
	}
	.muted {
		color: var(--color-label);
	}

	/* Badges partagés */
	.st-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.22rem;
		padding: 0.06rem 0.36rem;
		font-family: var(--font-mono);
		font-size: 0.66rem;
		font-weight: 700;
		line-height: 1.25;
		letter-spacing: 0.04em;
		white-space: nowrap;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.04);
		color: var(--color-ink);
	}
	.st-badge.fail {
		border-color: color-mix(in srgb, var(--color-red) 75%, transparent);
		background: color-mix(in srgb, var(--color-red) 16%, #000);
		color: var(--git-red-text, #ff6b6b);
	}
	.st-badge.warn {
		border-color: color-mix(in srgb, var(--color-warn) 75%, transparent);
		background: color-mix(in srgb, var(--color-warn) 14%, #000);
		color: var(--color-warn);
	}
	.st-badge.ok {
		border-color: color-mix(in srgb, var(--color-green) 55%, transparent);
		background: color-mix(in srgb, var(--color-green) 11%, #000);
		color: var(--color-green);
	}
	.st-badge.review {
		border-color: color-mix(in srgb, var(--sec) 70%, transparent);
		background: color-mix(in srgb, var(--sec) 13%, #000);
		color: var(--sec);
	}
	.st-badge.muted {
		border-color: var(--color-line);
		background: transparent;
		color: var(--color-label);
		font-weight: 500;
	}

	/* Bouton +N calmes / +N à voir + popover */
	.ov-more-wrap {
		flex: 0 0 auto;
	}
	.ov-more-btn {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		width: 100%;
		min-height: 2.3rem;
		padding: 0 0.7rem;
		border: 1px dashed var(--color-line);
		background: rgb(255 255 255 / 0.02);
		font-family: var(--font-mono);
		font-size: 0.72rem;
		color: var(--color-label);
		cursor: pointer;
	}
	.ov-more-btn.has-action {
		border-color: color-mix(in srgb, var(--color-warn) 70%, transparent);
		background: color-mix(in srgb, var(--color-warn) 7%, #000);
	}
	.ov-more-btn:hover,
	.ov-more-btn:focus-visible {
		border-color: var(--sec);
		color: var(--color-bright);
		background: rgb(255 255 255 / 0.06);
	}
	.ov-more-btn strong {
		color: var(--color-bright);
		white-space: nowrap;
	}
	.ov-more-names {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		text-align: right;
	}
	.ov-popover {
		position: fixed;
		inset: auto;
		width: min(26rem, calc(100vw - 1.5rem));
		margin: 0;
		border: 0;
		--edge-c: var(--sec);
		--card-bg: #08080c;
		color: var(--color-ink);
		box-shadow: 0 14px 36px rgb(0 0 0 / 0.9);
	}
	.ov-popover:not(:popover-open) {
		display: none;
	}
	.ov-popover:popover-open {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.ov-pop-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding-bottom: 0.45rem;
		border-bottom: 1px solid var(--color-line);
	}
	.ov-pop-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-height: 60vh;
		overflow-y: auto;
	}
	.ov-pop-row {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		width: 100%;
		min-height: 2.35rem;
		padding: 0.32rem 0.55rem;
		border: 0;
		border-left: 2px solid var(--color-line);
		background: rgb(255 255 255 / 0.02);
		font-family: var(--font-mono);
		font-size: 0.72rem;
		color: var(--color-bright);
		text-align: left;
		cursor: pointer;
	}
	.ov-pop-row.is-action {
		border-left-color: var(--color-warn);
	}
	.ov-pop-row:hover,
	.ov-pop-row:focus-visible {
		background: rgb(255 255 255 / 0.08);
		border-left-color: var(--sec);
	}
	.ov-pop-row .repo {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.ov-pop-row .age {
		color: var(--color-label);
		white-space: nowrap;
	}
	@media (pointer: coarse) {
		.ov-more-btn,
		.ov-pop-row {
			min-height: max(2.75rem, 44px);
		}
	}
</style>
