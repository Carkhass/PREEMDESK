<script>
	import { flushSync } from 'svelte';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { t } from '#lib/i18n/t.js';
	import { repoNeedsAction } from '#lib/providers/git.js';
	import { placeMenu } from '#lib/ui/place-menu.js';
	import {
		buildSmallOverflow,
		fmtInt,
		overflowDetail,
		planTableRows,
		planTableRowsMeasured,
		shortAge,
		sortGitRepos,
		sparklinePoints
	} from './layout.js';

	/**
	 * Vue d'ensemble M2 — Tableau multi-dépôts (>= 7 dépôts en AUTO, ou forcée via la roue crantée) :
	 * - bandeau « À TRAITER » en haut avec puces cliquables + vrai bouton « +1 autre / +N autres »
	 *   ouvrant la liste complète (clavier, Échap, FERMER près du clic) ;
	 * - colonnes dynamiques (MAIN, DÉPÔT, VERSION, 12 SEM. mini-courbe SVG, DERNIER COMMIT, PR, ISSUES) ;
	 * - hauteurs mesurées dans le DOM réel : « +N calmes » uniquement s'il ne reste plus la place d'une
	 *   ligne (jamais un dépôt en échec derrière calmes), et agrandissement raisonnable s'il reste du vide.
	 * @type {{
	 *   repos: import('#lib/providers/git.js').GitRepo[],
	 *   hidden: Set<string>,
	 *   uid: string,
	 *   rootFontPx: number,
	 *   fontsTick: number,
	 *   isCoarse: boolean,
	 *   onopen: (repoId: string, pos: { clientX: number, clientY: number, keyboard: boolean }) => void
	 * }}
	 */
	let { repos, hidden, uid, rootFontPx, fontsTick, isCoarse, onopen } = $props();

	let wrapW = $state(0);
	let wrapH = $state(0);
	/** @type {HTMLElement | undefined} */
	let wrapEl = $state();
	/** @type {HTMLElement | undefined} */
	let bannerEl = $state();
	/** @type {HTMLElement | undefined} */
	let theadEl = $state();
	/** @type {HTMLElement | undefined} */
	let rowsEl = $state();

	// Colonnes masquables + adaptation propre si la carte est étroite (< 760 px)
	const compactWidth = $derived(wrapW > 0 && wrapW < 760);
	const showBanner = $derived(!hidden.has('banner'));
	const showVersion = $derived(!hidden.has('version') && !compactWidth);
	const showActivity = $derived(!hidden.has('activity'));
	const showCommit = $derived(!hidden.has('commit') && !compactWidth);
	const showPrs = $derived(!hidden.has('prs'));
	const showIssues = $derived(!hidden.has('issues') && !compactWidth);

	const actionRepos = $derived(repos.filter(repoNeedsAction));
	const hasBanner = $derived(showBanner && actionRepos.length > 0);

	// Nombre de puces visibles dans le bandeau À TRAITER (calculé selon la largeur réelle)
	let maxBannerChips = $state(3);
	const visibleBannerChips = $derived(actionRepos.slice(0, maxBannerChips));
	const hiddenBannerCount = $derived(Math.max(0, actionRepos.length - visibleBannerChips.length));

	const gridCols = $derived.by(() => {
		/** @type {string[]} */
		const cols = ['minmax(5.6rem, auto)', 'minmax(8.5rem, 1.15fr)'];
		if (showVersion) cols.push('auto');
		if (showActivity) cols.push('minmax(6.6rem, 0.9fr)');
		if (showCommit) cols.push('minmax(11rem, 1.9fr)');
		if (showPrs) cols.push('minmax(4.8rem, auto)');
		if (showIssues) cols.push('minmax(3.4rem, auto)');
		return cols.join(' ');
	});

	const sortedRepos = $derived(sortGitRepos(repos));
	const fallbackPlan = $derived(
		planTableRows(sortedRepos, wrapH, { hasBanner, rootPx: rootFontPx, coarse: isCoarse })
	);

	let fitted = $state(/** @type {ReturnType<typeof planTableRowsMeasured> | null} */ (null));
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
	// Mode ligne haute : quand les lignes ont assez de hauteur, on exploite la place
	// (commit sur 2 lignes + sha/auteur/âge, version avec son âge, courbe agrandie).
	const tallRow = $derived(plan.rowHeight >= 4.2 * rootFontPx);

	const fitKey = $derived(
		[
			Math.round(wrapW),
			Math.round(wrapH),
			rootFontPx,
			fontsTick,
			isCoarse ? 1 : 0,
			hasBanner ? 1 : 0,
			showVersion ? 1 : 0,
			showActivity ? 1 : 0,
			showCommit ? 1 : 0,
			showPrs ? 1 : 0,
			showIssues ? 1 : 0,
			actionRepos.length,
			repos.map((r) => `${r.id}:${r.mainCi}`).join('|')
		].join('#')
	);

	let lastFitKey = '';
	let fitQueued = false;
	let isFitting = false;

	/** Mesure bandeau, entête, ligne type et bouton +N dans le DOM réel avant peinture. */
	function fitTableDom() {
		if (!wrapEl || !rowsEl || !repos.length) return;
		const availW = wrapEl.clientWidth;
		const availH = wrapEl.clientHeight;
		if (availW <= 0 || availH <= 0) return;

		// 1. Calcule combien de puces tiennent sur une seule ligne du bandeau À TRAITER sans déborder.
		if (hasBanner && bannerEl) {
			const limit = Math.min(actionRepos.length, 6);
			maxBannerChips = limit;
			flushSync();
			const chipWrap = /** @type {HTMLElement | null} */ (bannerEl.querySelector('.banner-chips'));
			if (chipWrap) {
				while (maxBannerChips > 1 && chipWrap.scrollWidth > chipWrap.clientWidth + 2) {
					maxBannerChips -= 1;
					flushSync();
				}
			}
		}

		// 2. Passe de mesure d'une ligne type + bouton +N à échelle 1
		fitted = {
			visible: repos.slice(0, Math.min(repos.length, 2)),
			overflow: buildSmallOverflow([repos[repos.length - 1]]),
			rowHeight: 0,
			fontScale: 1
		};
		flushSync();

		const wrapGap = parseFloat(getComputedStyle(wrapEl).rowGap) || 0;
		const bannerH = hasBanner && bannerEl ? bannerEl.getBoundingClientRect().height + wrapGap : 0;
		const theadH = theadEl ? theadEl.getBoundingClientRect().height : 0;
		const sampleRow = /** @type {HTMLElement | null} */ (rowsEl.querySelector('.m2-row'));
		const rowH =
			sampleRow?.getBoundingClientRect().height ??
			(isCoarse ? Math.max(44, 2.75 * rootFontPx) : 2.7 * rootFontPx);
		const moreH =
			wrapEl.querySelector('.ov-more-btn')?.getBoundingClientRect().height ??
			(isCoarse ? Math.max(44, 2.75 * rootFontPx) : 2.35 * rootFontPx);
		const rowGap = parseFloat(getComputedStyle(rowsEl).rowGap) || 0;

		let nextPlan = planTableRowsMeasured(repos, availH, {
			bannerH,
			theadH,
			rowH,
			moreH: moreH + wrapGap,
			gap: rowGap,
			safetyPx: 2
		});
		fitted = nextPlan;
		flushSync();

		// 3. Garde-fou descendant : si le tableau dépasse de > 2 px, ajuste d'abord la hauteur de ligne au pixel près,
		//    puis retire l'agrandissement et enfin 1 ligne si nécessaire.
		if (
			wrapEl.scrollHeight > availH + 2 &&
			nextPlan.rowHeight > rowH &&
			nextPlan.visible.length > 0
		) {
			const excess = wrapEl.scrollHeight - availH;
			const adjustedH = Math.max(
				rowH,
				nextPlan.rowHeight - Math.ceil(excess / nextPlan.visible.length)
			);
			nextPlan = { ...nextPlan, rowHeight: adjustedH };
			fitted = nextPlan;
			flushSync();
		}
		if (wrapEl.scrollHeight > availH + 2 && (nextPlan.fontScale > 1 || nextPlan.rowHeight > rowH)) {
			nextPlan = { ...nextPlan, rowHeight: rowH, fontScale: 1 };
			fitted = nextPlan;
			flushSync();
		}
		for (let step = 0; step < repos.length && wrapEl.scrollHeight > availH + 2; step += 1) {
			if (nextPlan.visible.length <= 1) break;
			const kept = nextPlan.visible.slice(0, -1);
			nextPlan = {
				visible: kept,
				overflow: buildSmallOverflow(repos.slice(kept.length)),
				rowHeight: rowH,
				fontScale: 1
			};
			fitted = nextPlan;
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
			fitTableDom();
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
	 * Action Svelte : laisse le titre du commit prendre autant de lignes que la hauteur de ligne le permet,
	 * et active un défilement doux vertical UNIQUEMENT s'il dépasse encore.
	 * @param {HTMLElement} node
	 * @param {string} text
	 */
	function tallCommitOverflow(node, text) {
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

	/**
	 * Construit les points SVG (`polyline` et `polygon`) d'une mini-courbe 12 semaines
	 * étalonnée entre 0 et le maximum du dépôt, sur toute la hauteur.
	 * @param {number[] | undefined} weeks26
	 */
	function sparkPoints(weeks26) {
		return sparklinePoints(weeks26, 88, 24);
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

	// Popover "+N autres" du bandeau À TRAITER
	/** @type {HTMLElement | undefined} */
	let bannerMoreBtn = $state();
	/** @type {HTMLElement | undefined} */
	let bannerMorePop = $state();
	function placeBannerMore() {
		if (bannerMoreBtn && bannerMorePop) placeMenu(bannerMoreBtn, bannerMorePop, 6, 'end');
	}
	/** @param {ToggleEvent} ev */
	function onBannerMoreToggle(ev) {
		placeBannerMore();
		if (ev.newState === 'closed') {
			queueMicrotask(() => {
				if (!document.activeElement || document.activeElement === document.body) {
					bannerMoreBtn?.focus();
				}
			});
		}
	}

	// Popover "+N calmes" / "+N à voir" du bas du tableau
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

<div class="m2-body" bind:this={wrapEl} bind:clientWidth={wrapW} bind:clientHeight={wrapH}>
	{#if hasBanner}
		<div class="cw-socle m2-banner" bind:this={bannerEl}>
			<span class="banner-tag font-mono">{t('À TRAITER')}</span>
			<div class="banner-chips">
				{#each visibleBannerChips as ar (ar.id)}
					<button
						type="button"
						class="action-chip"
						class:is-fail={ar.mainCi === 'fail'}
						class:is-conflict={ar.mainCi !== 'fail' && ar.conflictCount > 0}
						onclick={(ev) => handleOpen(ev, ar.id)}
					>
						<span class="cw-dot" data-state={dotState(ar)} style="--dot-size:7px" aria-hidden="true"
						></span>
						<span class="chip-name">{ar.name}</span>
						{#if ar.mainCi === 'fail'}
							<span class="chip-reason fail">× {t('ÉCHEC')}</span>
						{:else if ar.conflictCount > 0}
							<span class="chip-reason warn"
								>▲ {t({ one: '{n} CONFLIT', other: '{n} CONFLITS' }, { n: ar.conflictCount })}</span
							>
						{:else if ar.reviewCount > 0}
							<span class="chip-reason review">◆ {t('{n} À RELIRE', { n: ar.reviewCount })}</span>
						{/if}
					</button>
				{/each}
			</div>
			{#if hiddenBannerCount > 0}
				<button
					bind:this={bannerMoreBtn}
					type="button"
					class="banner-more-btn font-mono"
					popovertarget="{uid}-banner-more"
				>
					{t({ one: '+{n} autre', other: '+{n} autres' }, { n: hiddenBannerCount })}
				</button>
				<div
					bind:this={bannerMorePop}
					id="{uid}-banner-more"
					popover
					role="dialog"
					class="cw-panel cw-menu ov-popover"
					aria-label={t('Tous les dépôts à traiter')}
					onbeforetoggle={placeBannerMore}
					ontoggle={onBannerMoreToggle}
				>
					<div class="ov-pop-head">
						<h3 class="cw-tag">{t('À TRAITER')} · {actionRepos.length}</h3>
						<button
							type="button"
							class="cw-card-action"
							popovertarget="{uid}-banner-more"
							popovertargetaction="hide"
						>
							{t('FERMER')} <span aria-hidden="true">✕</span>
						</button>
					</div>
					<ul class="ov-pop-list">
						{#each actionRepos as ar (ar.id)}
							<li>
								<button
									type="button"
									class="ov-pop-row is-action"
									onclick={(ev) => {
										bannerMorePop?.hidePopover?.();
										handleOpen(ev, ar.id);
									}}
								>
									<span class="cw-dot" data-state={dotState(ar)} aria-hidden="true"></span>
									<span class="repo">{ar.id}</span>
									{#if ar.mainCi === 'fail'}
										<span class="st-badge fail">× {t('ÉCHEC')}</span>
									{/if}
									{#if ar.conflictCount > 0}
										<span class="st-badge warn"
											>▲ {t(
												{ one: '{n} CONFLIT', other: '{n} CONFLITS' },
												{ n: ar.conflictCount }
											)}</span
										>
									{/if}
									{#if ar.reviewCount > 0}
										<span class="st-badge review">◆ {t('{n} À RELIRE', { n: ar.reviewCount })}</span
										>
									{/if}
								</button>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		</div>
	{/if}

	<div class="m2-table" style:--grid-cols={gridCols}>
		<div class="m2-thead font-mono" bind:this={theadEl} aria-hidden="true">
			<span>{t('MAIN')}</span>
			<span>{t('DÉPÔT')}</span>
			{#if showVersion}<span>{t('VERSION')}</span>{/if}
			{#if showActivity}<span>{t('12 SEM.')}</span>{/if}
			{#if showCommit}<span>{t('DERNIER COMMIT')}</span>{/if}
			{#if showPrs}<span>{t('PR')}</span>{/if}
			{#if showIssues}<span class="col-num">{t('ISSUES')}</span>{/if}
		</div>

		<div
			class="m2-rows"
			bind:this={rowsEl}
			style:--row-h={plan.rowHeight > 0 ? `${plan.rowHeight}px` : undefined}
			style:--row-scale={plan.fontScale}
		>
			{#each plan.visible as repo (repo.id)}
				{@const latest = repo.commits[0]}
				{@const rowCls =
					repo.mainCi === 'fail'
						? 'is-fail'
						: repo.conflictCount > 0
							? 'is-conflict'
							: repo.reviewCount > 0
								? 'is-review'
								: repo.quiet
									? 'is-quiet'
									: ''}
				<button
					type="button"
					class="m2-row {rowCls}"
					class:is-tall={tallRow}
					data-open-repo={repo.id}
					data-search
					onclick={(ev) => handleOpen(ev, repo.id)}
				>
					<span class="c-main font-mono">
						<span class="cw-dot" data-state={dotState(repo)} aria-hidden="true"></span>
						{#if repo.error}
							<span class="muted">{t('INDISPO')}</span>
						{:else if repo.mainCi === 'fail'}
							<span class="bad">{t('ÉCHEC')}</span>
						{:else if repo.mainCi === 'running'}
							<span class="act">{t('EN COURS')}</span>
						{:else if repo.mainCi === 'none'}
							<span class="muted">—</span>
						{:else if repo.quiet}
							<span class="muted">{t('CALME')}</span>
						{:else}
							<span class="good">{t('OK')}</span>
						{/if}
					</span>

					<span class="c-repo cw-clip" use:autoScroll={`${repo.owner}/${repo.name}`}>
						<span><span class="owner">{repo.owner}/</span><b>{repo.name}</b></span>
					</span>

					{#if showVersion}
						<span class="c-ver font-mono">
							{#if repo.release}
								<span class="ver-top">
									<strong class="rel-tag">{repo.release.tag}</strong>
									{#if repo.release.prerelease}
										<span class="pre-tag">{t('pré')}</span>
									{/if}
								</span>
								{#if tallRow && repo.release.publishedAt}
									<span class="ver-age muted"
										>{t('il y a {age}', { age: shortAge(repo.release.publishedAt) })}</span
									>
								{/if}
							{:else}
								<span class="muted">—</span>
							{/if}
						</span>
					{/if}

					{#if showActivity}
						<span class="c-act font-mono">
							{#if repo.activity?.status === 'ok'}
								{@const sp = sparkPoints(repo.activity.weeks26)}
								<svg
									class="spark"
									viewBox="0 0 88 24"
									preserveAspectRatio="none"
									aria-hidden="true"
								>
									<polygon points={sp.area} fill="var(--acc)" fill-opacity="0.16" />
									<polyline
										points={sp.line}
										fill="none"
										stroke="var(--acc)"
										stroke-width="1.6"
										vector-effect="non-scaling-stroke"
									/>
								</svg>
								<span class="act-num">{fmtInt(repo.activity.total12)}</span>
							{:else if repo.activity?.status === 'budget'}
								<span class="muted act-note">{t('budget')}</span>
							{:else if repo.activity?.status === 'unloaded' || repo.activity?.status === 'pending'}
								<span class="muted act-note">…</span>
							{:else}
								<span class="muted">—</span>
							{/if}
						</span>
					{/if}

					{#if showCommit}
						<span class="c-commit">
							{#if latest}
								{#if tallRow}
									<span class="c-msg-tall-box" use:tallCommitOverflow={latest.message}>
										<span class="c-msg-tall">{latest.message}</span>
									</span>
									<span class="c-commit-sub font-mono">
										{#if latest.sha}
											<span class="sha">{latest.sha}</span>
											<span aria-hidden="true">·</span>
										{/if}
										{#if latest.author}
											<span>@{latest.author}</span>
											<span aria-hidden="true">·</span>
										{/if}
										<span>{t('il y a {age}', { age: shortAge(latest.at) })}</span>
									</span>
								{:else}
									<span class="cw-clip c-msg-clip" use:autoScroll={latest.message}>
										<span class="c-msg">{latest.message}</span>
									</span>
									<span class="c-age font-mono">{shortAge(latest.at)}</span>
								{/if}
							{:else}
								<span class="muted font-mono">—</span>
							{/if}
						</span>
					{/if}

					{#if showPrs}
						<span
							class="c-prs font-mono"
							title={repo.prCount > 0 && repo.conflictsUnchecked > 0
								? t('conflits non vérifiés')
								: undefined}
						>
							{#if repo.conflictCount > 0}
								<span class="st-badge warn">▲ {repo.conflictCount}</span>
							{/if}
							{#if repo.reviewCount > 0}
								<span class="st-badge review">◆ {repo.reviewCount}</span>
							{/if}
							<span class:muted={repo.prCount === 0}>{repo.prCount}</span>
						</span>
					{/if}

					{#if showIssues}
						<span class="c-issues font-mono col-num">
							{repo.openIssues !== null ? fmtInt(repo.openIssues) : '—'}
						</span>
					{/if}
				</button>
			{/each}
		</div>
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
				popovertarget="{uid}-table-more"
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
				id="{uid}-table-more"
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
						popovertarget="{uid}-table-more"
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
	.m2-body {
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		overflow: hidden;
	}

	/* Bandeau À TRAITER */
	.m2-banner {
		flex: 0 0 auto;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.32rem 0.55rem;
		border-left: 3px solid var(--color-warn);
		min-width: 0;
	}
	.banner-tag {
		flex: none;
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--color-warn);
		white-space: nowrap;
	}
	.banner-chips {
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.35rem;
		overflow: hidden;
	}
	.action-chip {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 0.32rem;
		min-height: 1.8rem;
		padding: 0.12rem 0.48rem;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.03);
		color: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 0.68rem;
		white-space: nowrap;
		cursor: pointer;
	}
	.action-chip.is-fail {
		border-color: color-mix(in srgb, var(--color-red) 70%, transparent);
		background: color-mix(in srgb, var(--color-red) 12%, #000);
	}
	.action-chip.is-conflict {
		border-color: color-mix(in srgb, var(--color-warn) 70%, transparent);
		background: color-mix(in srgb, var(--color-warn) 10%, #000);
	}
	.action-chip:hover,
	.action-chip:focus-visible {
		border-color: var(--sec);
		background: rgb(255 255 255 / 0.09);
	}
	.chip-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 0.82rem;
	}
	.chip-reason {
		font-size: 0.64rem;
		font-weight: 700;
	}
	.chip-reason.fail {
		color: var(--git-red-text, #ff6b6b);
	}
	.chip-reason.warn {
		color: var(--color-warn);
	}
	.chip-reason.review {
		color: var(--sec);
	}
	.banner-more-btn {
		flex: none;
		min-height: 1.9rem;
		padding: 0.15rem 0.55rem;
		border: 1px dashed var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 10%, #000);
		color: var(--color-bright);
		font-size: 0.68rem;
		font-weight: 700;
		white-space: nowrap;
		cursor: pointer;
	}
	.banner-more-btn:hover,
	.banner-more-btn:focus-visible {
		border-color: var(--sec);
		background: rgb(255 255 255 / 0.1);
	}

	/* Tableau : une seule grille partagée (`subgrid` sur l'en-tête et chaque ligne) pour un alignement exact. */
	.m2-table {
		flex: 1 1 0;
		min-height: 0;
		min-width: 0;
		display: grid;
		grid-template-columns: var(--grid-cols);
		grid-template-rows: auto minmax(0, 1fr);
		column-gap: 0.55rem;
		overflow: hidden;
	}
	.m2-thead {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		padding: 0.28rem 0.6rem;
		border-bottom: 1px solid var(--color-line);
		font-size: 0.64rem;
		letter-spacing: 0.1em;
		color: var(--color-label);
	}
	.m2-rows {
		--rs: var(--row-scale, 1);
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-content: start;
		min-height: 0;
		overflow: hidden;
	}
	.m2-row {
		grid-column: 1 / -1;
		display: grid;
		grid-template-columns: subgrid;
		align-items: center;
		width: 100%;
		min-height: var(--row-h, 2.7rem);
		height: var(--row-h, auto);
		padding: 0.25rem 0.6rem;
		border: 0;
		border-bottom: 1px solid var(--color-line-soft);
		box-shadow: inset 3px 0 0 0 transparent;
		background: transparent;
		color: var(--color-ink);
		text-align: left;
		cursor: pointer;
		font-size: calc(0.84rem * var(--rs));
		transition: background-color 0.1s;
	}
	.m2-row:hover,
	.m2-row:focus-visible {
		background: rgb(255 255 255 / 0.06);
		box-shadow: inset 3px 0 0 0 var(--sec);
	}
	.m2-row.is-fail {
		box-shadow: inset 3px 0 0 0 var(--color-red);
		background: color-mix(in srgb, var(--color-red) 9%, #000);
	}
	.m2-row.is-conflict {
		box-shadow: inset 3px 0 0 0 var(--color-warn);
		background: color-mix(in srgb, var(--color-warn) 6%, #000);
	}
	.m2-row.is-review {
		box-shadow: inset 3px 0 0 0 var(--sec);
		background: color-mix(in srgb, var(--sec) 5%, #000);
	}
	.m2-row.is-quiet {
		color: var(--color-label);
	}

	.c-main {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-size: calc(0.68rem * var(--rs));
		font-weight: 700;
		white-space: nowrap;
	}
	.c-main .bad {
		color: var(--git-red-text, #ff6b6b);
	}
	.c-main .act {
		color: var(--sec);
	}
	.c-main .good {
		color: var(--color-green);
	}
	.c-repo {
		font-family: var(--font-display);
		font-size: calc(0.94rem * var(--rs));
		color: var(--color-bright);
		white-space: nowrap;
		min-width: 0;
	}
	.c-repo .owner {
		color: var(--color-label);
		font-weight: 500;
	}
	.c-repo b {
		font-weight: 700;
	}
	.c-ver {
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: flex-start;
		gap: 0.1rem;
		font-size: calc(0.72rem * var(--rs));
		white-space: nowrap;
	}
	.ver-top {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}
	.ver-age {
		font-size: calc(0.62rem * var(--rs));
	}
	.rel-tag {
		color: var(--acc);
		font-weight: 700;
	}
	.pre-tag {
		padding: 0 0.22rem;
		border: 1px solid color-mix(in srgb, var(--acc) 55%, transparent);
		color: var(--acc);
		font-size: 0.58rem;
		font-weight: 600;
	}
	.c-act {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-width: 0;
	}
	.spark {
		flex: 1 1 0;
		min-width: 2.6rem;
		height: clamp(1.75rem, calc(var(--row-h, 2.7rem) * 0.48), 4.2rem);
		overflow: visible;
	}
	.act-num {
		font-size: calc(0.68rem * var(--rs));
		color: var(--color-ink);
		white-space: nowrap;
	}
	.act-note {
		font-size: 0.66rem;
		white-space: nowrap;
	}
	.c-commit {
		display: flex;
		align-items: baseline;
		gap: 0.45rem;
		min-width: 0;
	}
	.m2-row.is-tall .c-commit {
		flex-direction: column;
		align-items: stretch;
		justify-content: center;
		gap: 0.18rem;
		max-height: calc(var(--row-h, 5rem) - 0.5rem);
		overflow: hidden;
	}
	.c-msg-clip {
		flex: 1 1 0;
		min-width: 0;
	}
	.c-msg {
		font-family: var(--font-display);
		font-size: calc(0.88rem * var(--rs));
		font-weight: 600;
		color: var(--color-bright);
		white-space: nowrap;
	}
	.c-msg-tall-box {
		display: block;
		flex: 0 1 auto;
		min-height: 0;
		max-height: calc(var(--row-h, 5rem) - 1.9rem);
		overflow: hidden;
	}
	.c-msg-tall {
		display: block;
		font-family: var(--font-display);
		font-size: calc(0.84rem * min(var(--rs), 1.1));
		font-weight: 600;
		line-height: 1.22;
		color: var(--color-bright);
		overflow-wrap: break-word;
	}
	@media (prefers-reduced-motion: no-preference) {
		.m2-row:hover :global(.c-msg-tall-box[data-overflow='true'] .c-msg-tall),
		.m2-row:focus-visible :global(.c-msg-tall-box[data-overflow='true'] .c-msg-tall) {
			animation: row-commit-scroll 5s ease-in-out infinite alternate;
		}
	}
	@keyframes row-commit-scroll {
		0%,
		18% {
			transform: translateY(0);
		}
		82%,
		100% {
			transform: translateY(var(--scroll-y, 0px));
		}
	}
	.m2-row.is-quiet .c-msg,
	.m2-row.is-quiet .c-msg-tall {
		color: var(--color-ink);
	}
	.c-commit-sub {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.32rem;
		font-size: calc(0.64rem * var(--rs));
		color: var(--color-label);
	}
	.c-commit-sub .sha {
		color: var(--sec);
	}
	.c-age {
		flex: none;
		font-size: calc(0.66rem * var(--rs));
		color: var(--color-label);
		white-space: nowrap;
	}
	.c-prs {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		font-size: calc(0.7rem * var(--rs));
		white-space: nowrap;
	}
	.c-issues {
		font-size: calc(0.74rem * var(--rs));
		color: var(--color-ink);
		white-space: nowrap;
	}
	.col-num {
		justify-self: end;
		text-align: right;
	}
	.muted {
		color: var(--color-label);
	}

	.st-badge {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0.04rem 0.32rem;
		font-family: var(--font-mono);
		font-size: 0.64rem;
		font-weight: 700;
		line-height: 1.25;
		white-space: nowrap;
		border: 1px solid var(--color-line);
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
	.st-badge.review {
		border-color: color-mix(in srgb, var(--sec) 70%, transparent);
		background: color-mix(in srgb, var(--sec) 13%, #000);
		color: var(--sec);
	}

	/* Bouton +N calmes / +N à voir + popovers */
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
		overflow-wrap: anywhere;
	}
	.ov-pop-row .age {
		color: var(--color-label);
		white-space: nowrap;
	}
	@media (pointer: coarse) {
		.action-chip,
		.banner-more-btn,
		.m2-row,
		.ov-more-btn,
		.ov-pop-row {
			min-height: max(2.75rem, 44px);
		}
	}
</style>
