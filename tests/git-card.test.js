import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	activityCells,
	formatRunDuration,
	gitCardMode,
	overflowDetail,
	planLargeCounts,
	planMeasuredLarge,
	planSmallRows,
	planSmallRowsMeasured,
	planTableRows,
	planTableRowsMeasured,
	planTileBody,
	planTileGrid,
	sortGitRepos,
	sparklinePoints,
	weeklyTotals12
} from '#lib/widgets/git/layout.js';
import { setLocale, t } from '#lib/i18n/t.js';
import { summaryOf } from '#lib/widgets/summary.js';
import { CARD_FIELDS, hiddenOf } from '#lib/widgets/fields.js';
import * as v from 'valibot';
import { fieldsForGitView, GIT_VIEWS, gitViewOf, resolveGitView } from '#lib/widgets/git/views.js';
import { ConfigSchema } from '#lib/config/schema.js';
import { applyEdits } from '#lib/config/write.js';
import { mergeGitWidgetData } from '#lib/providers/git.js';

/** @param {string} id @param {Partial<import('#lib/providers/git.js').GitRepo>} [extra] */
function makeRepo(id, extra = {}) {
	const [owner, name] = id.split('/');
	return {
		id,
		owner,
		name,
		href: `https://github.com/${id}`,
		branch: 'main',
		isPublic: true,
		error: null,
		stars: 10,
		openIssues: 2,
		release: {
			tag: 'v1.0.0',
			publishedAt: Date.now() - 86_400_000,
			href: `https://github.com/${id}/releases/tag/v1.0.0`
		},
		mainCi: /** @type {const} */ ('ok'),
		quiet: false,
		reviewCount: 0,
		conflictCount: 0,
		conflictsUnchecked: 0,
		prCount: 0,
		runs: [],
		prs: [],
		commits: [
			{
				sha: 'abc1234',
				message: 'chore: update',
				author: 'dev',
				at: Date.now() - 3600_000,
				ci: /** @type {const} */ ('ok'),
				href: null
			}
		],
		activity: {
			status: /** @type {const} */ ('ok'),
			weeks26: new Array(182).fill(1),
			total12: 84,
			total26: 182
		},
		traffic: null,
		...extra
	};
}

test('gitCardMode : décide petite, étroite ou grande selon largeur ET hauteur réelles', () => {
	assert.equal(gitCardMode(480, 600), 'small');
	assert.equal(gitCardMode(360, 470), 'small');
	assert.equal(gitCardMode(700, 350), 'small'); // large mais trop basse -> petite carte
	assert.equal(gitCardMode(1200, 380), 'small'); // très large mais courte -> petite carte
	assert.equal(gitCardMode(850, 600), 'narrow');
	assert.equal(gitCardMode(999, 700), 'narrow');
	assert.equal(gitCardMode(1000, 600), 'wide');
	assert.equal(gitCardMode(1400, 720), 'wide');
});

test('planSmallRows : 4 dépôts dans 470 px restent tous complets', () => {
	const repos = [
		makeRepo('nova/holo-relay', { mainCi: 'fail', conflictCount: 1, reviewCount: 1 }),
		makeRepo('nova/pulse-agent', { reviewCount: 1 }),
		makeRepo('kestrel/net-probe', { mainCi: 'none' }),
		makeRepo('orbital/synth-themes', { quiet: true })
	];
	// Dans une carte de 470 px, la zone utile de liste fait ~400 px
	const plan = planSmallRows(repos, 400, 440);
	assert.equal(plan.rows.length, 4);
	assert.equal(plan.overflow, null);
	assert.ok(plan.rows.every((r) => r.density === 'full'));
});

test('planSmallRows : 8 dépôts demandant TOUS une action dans 470 px -> passent sur 1 ligne sans cacher aucun dépôt critique', () => {
	const allAction = [
		makeRepo('nova/a', { mainCi: 'fail', conflictCount: 1, reviewCount: 1 }),
		makeRepo('nova/b', { mainCi: 'fail' }),
		makeRepo('nova/c', { conflictCount: 1, reviewCount: 1 }),
		makeRepo('nova/d', { conflictCount: 2 }),
		makeRepo('nova/e', { reviewCount: 1 }),
		makeRepo('nova/f', { reviewCount: 2 }),
		makeRepo('nova/g', { mainCi: 'fail' }),
		makeRepo('nova/h', { reviewCount: 1 })
	];
	// 470 px de carte -> ~405 px utiles de liste : 8 lignes compactes (~44 px + 5 px gap = 387 px) tiennent TOUTES !
	const plan = planSmallRows(allAction, 405, 440);
	assert.equal(plan.rows.length, 8);
	assert.equal(plan.overflow, null);
	assert.ok(plan.rows.some((r) => r.density === 'compact'));
	// Les échecs sont triés en tête
	assert.equal(plan.rows[0].repo.mainCi, 'fail');
	assert.equal(plan.rows[1].repo.mainCi, 'fail');
	assert.equal(plan.rows[2].repo.mainCi, 'fail');
});

test('planSmallRows : hauteur très réduite avec 8 dépôts à traiter -> +N à voir avec compte exact par état', () => {
	const allAction = [
		makeRepo('nova/a', { mainCi: 'fail' }),
		makeRepo('nova/b', { mainCi: 'fail' }),
		makeRepo('nova/c', { mainCi: 'fail' }),
		makeRepo('nova/d', { conflictCount: 1 }),
		makeRepo('nova/e', { conflictCount: 1 }),
		makeRepo('nova/f', { reviewCount: 1 }),
		makeRepo('nova/g', { reviewCount: 1 }),
		makeRepo('nova/h', { reviewCount: 1 })
	];
	// Hauteur 260 px : ~4 lignes compactes + bouton "+4 à voir"
	const plan = planSmallRows(allAction, 260, 360);
	assert.ok(plan.rows.length >= 3 && plan.rows.length < 8);
	assert.ok(plan.overflow);
	assert.equal(plan.overflow.hasAction, true);
	assert.equal(plan.rows.length + plan.overflow.count, 8);
	// Les 3 échecs restent visibles en priorité
	assert.equal(plan.rows.filter((r) => r.repo.mainCi === 'fail').length, 3);
	const detail = overflowDetail(plan.overflow);
	assert.match(detail, /conflit|à relire/);
});

test('planSmallRows : 360 px de large avec 8 dépôts mixtes ne déborde pas et garde les actions visibles', () => {
	const mixed = [
		makeRepo('nova/holo-relay', { mainCi: 'fail', conflictCount: 1, reviewCount: 1 }),
		makeRepo('nova/pulse-agent', { reviewCount: 1 }),
		makeRepo('kestrel/flux-router', { conflictCount: 1 }),
		makeRepo('kestrel/net-probe', { mainCi: 'none' }),
		makeRepo('orbital/synth-themes', { quiet: true }),
		makeRepo('helios/kv-vault'),
		makeRepo('helios/dock-watch'),
		makeRepo('vega/cron-mesh', { quiet: true })
	];
	const plan = planSmallRows(mixed, 400, 330);
	// Les 3 actions sont toutes présentes
	const ids = plan.rows.map((r) => r.repo.id);
	assert.ok(ids.includes('nova/holo-relay'));
	assert.ok(ids.includes('nova/pulse-agent'));
	assert.ok(ids.includes('kestrel/flux-router'));
	assert.ok(plan.overflow);
	assert.equal(plan.overflow.hasAction, false);
});

test('planLargeCounts & activityCells : 12 vs 26 semaines, étroite adaptée à la hauteur', () => {
	const narrowShort = planLargeCounts('narrow', 460);
	assert.ok(narrowShort.maxRuns <= 3);
	assert.ok(narrowShort.maxPrs <= 2);
	assert.equal(narrowShort.inlineActivity, false);
	const narrowTall = planLargeCounts('narrow', 750);
	assert.ok(narrowTall.maxRuns >= narrowShort.maxRuns);
	assert.equal(narrowTall.inlineActivity, true);

	const cells12 = activityCells(new Array(182).fill(2), 12);
	const cells26 = activityCells(new Array(182).fill(2), 26);
	assert.equal(cells12.length, 84);
	assert.equal(cells26.length, 182);
	assert.equal(formatRunDuration(222), '3m 42s');
	assert.equal(formatRunDuration(28), '28s');
});

test('carte Git : options.hide et options.view validées et écrites dans le YAML, résumé sans NaN', () => {
	assert.deepEqual(
		CARD_FIELDS.git.map(([k]) => k),
		['activity', 'traffic', 'banner', 'version', 'commit', 'prs', 'issues']
	);
	assert.deepEqual(
		fieldsForGitView('detail').map(([k]) => k),
		['activity', 'traffic']
	);
	assert.deepEqual(
		fieldsForGitView('tiles').map(([k]) => k),
		['version', 'activity', 'commit', 'prs']
	);
	assert.deepEqual(
		fieldsForGitView('table').map(([k]) => k),
		['banner', 'version', 'activity', 'commit', 'prs', 'issues']
	);
	assert.deepEqual([...hiddenOf('git', ['traffic', 'unknown'])], ['traffic']);

	// resolveGitView : AUTO tuiles 2–6, tableau >= 7, détail <= 1, petite inchangée
	assert.deepEqual([...GIT_VIEWS], ['auto', 'tiles', 'table', 'detail']);
	assert.equal(gitViewOf(undefined), 'auto');
	assert.equal(gitViewOf({ view: 'bogus' }), 'auto');
	assert.equal(gitViewOf({ view: 'table' }), 'table');
	assert.equal(resolveGitView('auto', 1, 'wide'), 'detail');
	assert.equal(resolveGitView('auto', 2, 'wide'), 'tiles');
	assert.equal(resolveGitView('auto', 6, 'wide'), 'tiles');
	assert.equal(resolveGitView('auto', 7, 'wide'), 'table');
	assert.equal(resolveGitView('auto', 20, 'narrow'), 'table');
	assert.equal(resolveGitView('tiles', 20, 'wide'), 'tiles');
	assert.equal(resolveGitView('table', 2, 'wide'), 'table');
	assert.equal(resolveGitView('detail', 8, 'wide'), 'detail');
	assert.equal(resolveGitView('table', 1, 'wide'), 'detail');
	assert.equal(resolveGitView('table', 8, 'small'), 'small');

	const yaml = `title: TEST
layouts:
  desktop:
    plateau: { cols: 40, rows: 24 }
    widgets:
      - { type: git, x: 0, y: 0, w: 20, h: 14 }
`;
	const updated = applyEdits(yaml, {
		cardHide: { desk: 'main', layout: 'desktop', index: 0, type: 'git', hide: ['traffic'] }
	});
	assert.match(updated, /hide:\s*\[\s*traffic\s*\]/);

	const withView = applyEdits(yaml, {
		cardGit: { desk: 'main', layout: 'desktop', index: 0, view: 'table' }
	});
	assert.match(withView, /view:\s*table/);
	const backToAuto = applyEdits(withView, {
		cardGit: { desk: 'main', layout: 'desktop', index: 0, view: 'auto' }
	});
	assert.doesNotMatch(backToAuto, /view:/);

	// Validation schéma YAML pour options.view
	const okRes = v.safeParse(ConfigSchema, {
		title: 'T',
		layouts: {
			desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1, options: { view: 'tiles' } }] }
		}
	});
	assert.equal(okRes.success, true);
	const badRes = v.safeParse(ConfigSchema, {
		title: 'T',
		layouts: {
			desktop: {
				columns: ['1fr'],
				widgets: [{ type: 'git', col: 1, options: { view: 'mosaic' } }]
			}
		}
	});
	assert.equal(badRes.success, false);

	const sum = summaryOf('git', {
		status: 'ok',
		data: {
			repos: [makeRepo('nova/a', { mainCi: 'fail' }), makeRepo('nova/b', { reviewCount: 1 })],
			summary: { total: 2, failCount: 1, reviewCount: 1, conflictCount: 0 }
		}
	});
	assert.equal(sum.level, 'down');
	assert.match(sum.text, /1 échec/);
	assert.doesNotMatch(`${sum.text} ${sum.short}`, /NaN|undefined|null/);
	assert.deepEqual(
		sortGitRepos([
			makeRepo('a/quiet', { quiet: true }),
			makeRepo('a/fail', { mainCi: 'fail' })
		]).map((r) => r.id),
		['a/fail', 'a/quiet']
	);
});

test('point 9 : etroite 1080p remplit sa hauteur (Dépôt + Activité + PR #136) et petite-8 maximise les lignes', () => {
	// Carte étroite en 1080p (~840 px de grille) avec 4 runs, 3 PR, 4 commits :
	// Dépôt + Activité inline + 4 actions + 3 PR + >= 3 commits sans vide ni débordement
	const tallNarrow = planLargeCounts('narrow', 840, {
		runCount: 4,
		prCount: 3,
		commitCount: 4,
		showActivity: true
	});
	assert.ok(tallNarrow.maxRuns >= 3);
	assert.equal(tallNarrow.maxPrs, 3);
	assert.ok(tallNarrow.maxCommits >= 3);
	assert.equal(tallNarrow.inlineActivity, true);
	const tallNarrowNoAct = planLargeCounts('narrow', 840, {
		runCount: 4,
		prCount: 3,
		commitCount: 4,
		showActivity: false
	});
	assert.equal(tallNarrowNoAct.maxRuns, 4);
	assert.equal(tallNarrowNoAct.maxPrs, 3);
	assert.equal(tallNarrowNoAct.maxCommits, 4);

	// Petite carte 8 dépôts tous à traiter dans ~410 px utiles : au moins 2 dépôts complets si la place le permet
	const allAction = Array.from({ length: 8 }, (_, i) =>
		makeRepo(`nova/repo-${i}`, { mainCi: i < 4 ? 'fail' : 'ok', reviewCount: i >= 4 ? 1 : 0 })
	);
	const plan = planSmallRows(allAction, 410, 400);
	assert.equal(plan.rows.length, 8);
	assert.equal(plan.overflow, null);
	assert.ok(
		plan.rows.filter((r) => r.density === 'full').length >= 2,
		'doit remplir la hauteur disponible avec au moins 2 lignes complètes avant de condenser'
	);

	// Toute ligne cachée dans la grande carte est annoncée par un compte (+N) dans Component.svelte
	const src = readFileSync('src/lib/widgets/git/Component.svelte', 'utf8');
	assert.match(src, /hiddenPrs/);
	assert.match(src, /hiddenRuns/);
	assert.match(src, /hiddenCommits/);
});

test('point 10 & 11 : commits sous activité quand trafic masqué/absent et espace après le point médian', () => {
	const src = readFileSync('src/lib/widgets/git/Component.svelte', 'utf8');
	// Point 5 + 10 : Dépôt + Activité à gauche, commits par défaut à gauche dès que !trafficVisible en mode wide
	assert.match(src, /defaultCommitsOnLeft:\s*mode === 'wide' && !trafficVisible/);
	// Point 11 : espace après le point médian dans .pr-meta (jamais « ·\n{/if} » collé)
	assert.doesNotMatch(src, /@\{pr\.author\}\s*·\s*\r?\n\s*\{\/if\}/);
	// Détail typographique : espaces insécables autour des guillemets « Administration : read »
	assert.match(src, /«(?:\u00a0|\\u00a0)Administration(?:\u00a0|\\u00a0): read(?:\u00a0|\\u00a0)»/);
});

test('point 15 : cible tactile >= 44 px pour .small-more-btn et planSmallRows en mode coarse', () => {
	const src = readFileSync('src/lib/widgets/git/Component.svelte', 'utf8');
	assert.match(
		src,
		/@media\s*\(pointer:\s*coarse\)[\s\S]*?\.small-more-btn[\s\S]*?min-height:\s*max\(2\.75rem,\s*44px\)/,
		'.small-more-btn doit garder min-height >= 44px sous @media (pointer: coarse)'
	);

	// 8 dépôts dans 340 px utiles au doigt (lignes compactes 44 px + bouton +N 44 px + écarts 5 px) :
	// 6 × 44 + 44 + 6 × 5 = 338 px <= 340 px (7 lignes compactes + bouton = 387 > 340 : ne doit pas déborder !)
	const mixed = Array.from({ length: 8 }, (_, i) =>
		makeRepo(`nova/r-${i}`, { mainCi: i === 0 ? 'fail' : 'ok', quiet: i >= 4 })
	);
	const plan = planSmallRows(mixed, 340, 360, { coarse: true });
	const totalItems = plan.rows.length + (plan.overflow ? 1 : 0);
	const minTouchHeight =
		plan.rows.reduce((s, r) => s + (r.density === 'compact' ? 44 : 74), 0) +
		(plan.overflow ? 44 : 0) +
		Math.max(0, totalItems - 1) * 5;
	assert.ok(
		minTouchHeight <= 340,
		`au doigt, la hauteur réelle (${minTouchHeight} px) ne doit pas dépasser 340 px`
	);
});

test('lot 4 — point 4 : action en cours = point cyan animé seulement si animations permises, jamais vert', () => {
	const src = readFileSync('src/lib/widgets/git/Component.svelte', 'utf8');
	assert.match(
		src,
		/:global\(\.cw-dot\[data-state='running'\]\)\s*\{\s*--dot:\s*var\(--sec\);/,
		'le point en cours doit utiliser la couleur cyan var(--sec)'
	);
	assert.match(
		src,
		/@media\s*\(prefers-reduced-motion:\s*no-preference\)[\s\S]*?\.cw-dot\[data-state='running'\][\s\S]*?animation:\s*cw-pulse/,
		'le battement du point en cours ne doit tourner que si prefers-reduced-motion: no-preference'
	);
	// Aucun endroit ne doit associer running à data-state='ok'
	assert.match(src, /repo\.mainCi === 'running'\s*\?\s*'running'/);
	assert.match(src, /isRunning\s*\?\s*'running'/);
	assert.match(src, /c\.ci === 'running'\s*\?\s*'running'/);
	assert.match(src, /pr\.checks === 'pending'/);
});

test('lot 4 — points 5 & 7 : Dépôt puis Activité en haut à gauche, ordre DOM = visuel, Pages vues alignées en haut', () => {
	const src = readFileSync('src/lib/widgets/git/Component.svelte', 'utf8');
	const leftIdx = src.indexOf('<div class="col-left">');
	const rightIdx = src.indexOf('<div class="col-right">');
	assert.ok(leftIdx > 0 && rightIdx > leftIdx, '.col-left doit précéder .col-right dans le DOM');
	const leftSlice = src.slice(leftIdx, rightIdx);
	const repoPos = leftSlice.indexOf('repoIdentityBlock(false)');
	const actPos = leftSlice.indexOf('<ActivityMatrix');
	assert.ok(
		repoPos >= 0 && actPos > repoPos,
		'Dépôt puis Activité doivent ouvrir la colonne gauche'
	);

	const narrowIdx = src.indexOf('<div class="col-narrow">');
	const narrowSlice = src.slice(narrowIdx, narrowIdx + 1200);
	assert.ok(
		narrowSlice.indexOf('repoIdentityBlock(true)') >= 0,
		'en mode étroit, Dépôt doit apparaître en haut de l’APERÇU même avec un seul dépôt'
	);

	// Point 7 : TrafficView aligne les listes en haut (jamais space-between)
	const trafficCss = readFileSync('src/lib/widgets/git/TrafficView.svelte', 'utf8');
	assert.match(trafficCss, /\.tr-items\s*\{[^}]*justify-content:\s*flex-start;/);
	assert.doesNotMatch(trafficCss, /\.tr-items\s*\{[^}]*justify-content:\s*space-between;/);
});

test('lot 4 — point 6 : calcul dynamique par colonne (500, 700, 940, 1300 px × 0, 1, 5 PR) sans vide ni +N superflu', () => {
	for (const mode of /** @type {const} */ (['wide', 'narrow'])) {
		for (const height of [500, 700, 940, 1300]) {
			for (const prCount of [0, 1, 5]) {
				for (const trafficVisible of mode === 'wide' ? [false, true] : [false]) {
					const gridH = height - 96;
					const plan = planLargeCounts(mode, gridH, {
						runCount: 10,
						prCount,
						commitCount: 15,
						showActivity: true,
						trafficVisible,
						trafficQuietNote: !trafficVisible,
						commitsOnLeft: mode === 'wide' && !trafficVisible
					});

					assert.ok(plan.maxRuns >= 1, `${mode} ${height}px ${prCount}PR : au moins 1 action`);
					assert.ok(plan.maxRuns <= 10);
					assert.ok(plan.maxPrs <= prCount);
					assert.ok(plan.maxCommits <= 15);
					if (prCount === 0) assert.equal(plan.maxPrs, 0);

					// En grande carte 940 px sans trafic avec 0 PR et 10 actions : toutes les 10 actions tiennent !
					if (mode === 'wide' && height >= 940 && prCount === 0 && !trafficVisible) {
						assert.equal(
							plan.maxRuns,
							10,
							`wide ${height}px 0 PR : les 10 actions doivent toutes s'afficher sans +N`
						);
						assert.ok(
							plan.maxCommits > 4,
							`wide ${height}px sans trafic : doit dépasser l'ancien plafond de 4 commits (obtenu ${plan.maxCommits})`
						);
					}
					// En grande carte 1300 px sans trafic avec 5 PR : les 10 actions et les 5 PR tiennent toutes !
					if (mode === 'wide' && height >= 1300 && prCount === 5 && !trafficVisible) {
						assert.equal(plan.maxRuns, 10);
						assert.equal(plan.maxPrs, 5);
					}
				}
			}
		}
	}

	// Petite carte à 8 dépôts mixtes dans 415 px utiles (470 px de carte, souris) : affiche >= 5 lignes (1 ligne de plus qu'avant)
	const mixed8 = [
		makeRepo('nova/holo-relay', { mainCi: 'fail', conflictCount: 1, reviewCount: 1 }),
		makeRepo('nova/edge-proxy', { mainCi: 'fail' }),
		makeRepo('nova/mesh-dns', { mainCi: 'fail', reviewCount: 1 }),
		makeRepo('nova/pulse-agent', { mainCi: 'ok', reviewCount: 1 }),
		makeRepo('kestrel/net-probe', { mainCi: 'ok', quiet: false }),
		makeRepo('nova/backup-kit', { mainCi: 'ok', quiet: false }),
		makeRepo('kestrel/wake-lan', { mainCi: 'ok', quiet: true }),
		makeRepo('orbital/synth-themes', { mainCi: 'ok', quiet: true })
	];
	const p8 = planSmallRows(mixed8, 415, 400, { coarse: false });
	assert.ok(
		p8.rows.length >= 5,
		`petite-8 dans 415 px utiles doit afficher au moins 5 dépôts (obtenu ${p8.rows.length})`
	);
});

test('lot 4 relecture (code-6) : mesure DOM multi-racines (14 / 16 / 19,2 / 28,8 px), équilibrage colonnes et cadre Activité', () => {
	// 1. À hauteur identique, une grande racine (28,8 px en 4K) affiche moins de lignes qu'une petite racine (14 px), sans jamais déborder.
	for (const rootPx of [14, 16, 19.2, 28.8]) {
		const availH = 900;
		const plan = planLargeCounts('wide', availH, {
			runCount: 10,
			prCount: 5,
			commitCount: 15,
			showActivity: true,
			trafficVisible: true,
			rootPx
		});
		assert.ok(plan.maxRuns >= 1 && plan.maxRuns <= 10);
		assert.ok(plan.maxPrs >= 1 && plan.maxPrs <= 5);
		assert.ok(plan.maxCommits >= 1 && plan.maxCommits <= 15);
	}
	const p14 = planLargeCounts('wide', 800, {
		runCount: 10,
		prCount: 5,
		commitCount: 15,
		showActivity: true,
		trafficVisible: true,
		rootPx: 14
	});
	const p28 = planLargeCounts('wide', 800, {
		runCount: 10,
		prCount: 5,
		commitCount: 15,
		showActivity: true,
		trafficVisible: true,
		rootPx: 28.8
	});
	assert.ok(
		p14.maxRuns + p14.maxPrs + p14.maxCommits > p28.maxRuns + p28.maxPrs + p28.maxCommits,
		'en racine 14 px, plus de lignes tiennent qu’en racine 28,8 px'
	);

	// 2. Équilibrage des colonnes : quand tout est montré et qu'une colonne est vide de 500 px à côté d'une colonne pleine,
	// Derniers commits passe dans la colonne la plus courte et rowScale grandit dans une limite raisonnable.
	const balanced = planMeasuredLarge('wide', 1200, {
		colGap: 14,
		repoH: 100,
		activityH: 220,
		trafficBaseH: 0,
		trafficListsOverheadH: 0,
		trafficItemHeights: [],
		trafficItemGap: 0,
		trafficQuietNoteH: 40,
		runs: { key: 'runs', count: 1, headH: 28, emptyH: 44, heights: [64], gap: 5 },
		prs: { key: 'prs', count: 1, headH: 28, emptyH: 44, heights: [76], gap: 6 },
		commits: {
			key: 'commits',
			count: 5,
			headH: 28,
			emptyH: 44,
			heights: [60, 60, 60, 60, 60],
			gap: 4
		},
		showActivity: true,
		trafficVisible: false,
		trafficQuietNote: true
	});
	assert.equal(
		balanced.commitsOnLeft,
		false,
		'commits déplacés vers la colonne droite plus courte'
	);
	assert.ok(balanced.rowScale > 1 && balanced.rowScale <= 1.22, 'rowScale borné entre 1 et 1.22');

	// 3. Petite carte mesurée : respecte strictement les vraies hauteurs DOM fournies
	const smallRepos = [
		makeRepo('nova/a', { mainCi: 'fail' }),
		makeRepo('nova/b', { reviewCount: 1 }),
		makeRepo('nova/c'),
		makeRepo('nova/d', { quiet: true })
	];
	const smallPlan = planSmallRowsMeasured(smallRepos, 240, {
		fullHeights: [90, 90, 90, 90],
		compactHeights: [50, 50, 50, 50],
		moreH: 50,
		gap: 8
	});
	const usedSmall =
		smallPlan.rows.reduce((s, r) => s + (r.density === 'full' ? 90 : 50), 0) +
		(smallPlan.overflow ? 50 : 0) +
		Math.max(0, smallPlan.rows.length + (smallPlan.overflow ? 1 : 0) - 1) * 8;
	assert.ok(usedSmall <= 240, `petite carte mesurée (${usedSmall} px) ne doit pas dépasser 240 px`);

	// 4. ActivityMatrix : le cadre suit toujours la matrice (jamais flex: 1 1 auto)
	const actSrc = readFileSync('src/lib/widgets/git/ActivityMatrix.svelte', 'utf8');
	assert.doesNotMatch(actSrc, /\.activity-matrix\.can-grow\s*\{\s*flex:\s*1/);
});

test('lot 5B : planTileGrid, planTableRowsMeasured (agrandissement + jamais échec derrière calmes), weeklyTotals12 et zéro req/h', () => {
	// 1. weeklyTotals12 agrège 12 semaines exactes
	const w26 = Array.from({ length: 182 }, (_, i) => (i >= 182 - 84 ? 2 : 0));
	const totals = weeklyTotals12(w26);
	assert.equal(totals.length, 12);
	assert.ok(totals.every((n) => n === 14));

	// 2. planTileGrid : 2, 4, 6 dépôts tiennent tous sans débordement en grand format
	for (const count of [2, 4, 6]) {
		const list = Array.from({ length: count }, (_, i) => makeRepo(`nova/r-${i + 1}`));
		const grid = planTileGrid(list, 1200, 680, {
			minTileW: 260,
			minTileH: 180,
			moreH: 38,
			gap: 10
		});
		assert.equal(grid.visible.length, count);
		assert.equal(grid.overflow, null);
	}

	// 3. planTableRowsMeasured : avec du vide, les lignes grandissent (hauteur et texte) dans une limite raisonnable
	const repos7 = Array.from({ length: 7 }, (_, i) =>
		makeRepo(`nova/t-${i + 1}`, { mainCi: i === 0 ? 'fail' : 'ok', quiet: i >= 4 })
	);
	const tallTable = planTableRowsMeasured(repos7, 720, {
		bannerH: 44,
		theadH: 30,
		rowH: 42,
		moreH: 38
	});
	assert.equal(tallTable.visible.length, 7);
	assert.equal(tallTable.overflow, null);
	assert.ok(
		tallTable.rowHeight >= 85,
		`remplit la hauteur disponible (obtenu ${tallTable.rowHeight})`
	);
	assert.ok(tallTable.fontScale > 1 && tallTable.fontScale <= 1.28);

	// 4. planTableRows : 20 dépôts dont 4 en échec dans 420 px -> aucun échec derrière « calmes »
	const repos20 = Array.from({ length: 20 }, (_, i) =>
		makeRepo(`nova/m-${i + 1}`, {
			mainCi: i >= 16 ? 'fail' : 'ok',
			quiet: i < 16
		})
	);
	const tightTable = planTableRows(repos20, 420, { hasBanner: true, rootPx: 16 });
	assert.ok(tightTable.overflow);
	assert.equal(
		tightTable.overflow.hasAction,
		false,
		'les 4 échecs sont triés en tête et tous visibles'
	);
	assert.equal(
		tightTable.visible.filter((r) => r.mainCi === 'fail').length,
		4,
		'tous les dépôts en échec restent visibles'
	);

	// 5. Si plus d'échecs que de lignes disponibles, overflow.hasAction === true (+N à voir, jamais +N calmes)
	const allFail = Array.from({ length: 12 }, (_, i) => makeRepo(`nova/f-${i}`, { mainCi: 'fail' }));
	const veryTight = planTableRows(allFail, 260, { hasBanner: true, rootPx: 16 });
	assert.ok(veryTight.overflow);
	assert.equal(veryTight.overflow.hasAction, true);

	// 6. Aucun « req/h » dans l'en-tête des vues multi-dépôts
	for (const file of [
		'src/lib/widgets/git/Component.svelte',
		'src/lib/widgets/git/GitTilesView.svelte',
		'src/lib/widgets/git/GitTableView.svelte'
	]) {
		const src = readFileSync(file, 'utf8');
		assert.doesNotMatch(
			src,
			/git-aside[\s\S]{0,600}req\/h/i,
			`aucun req/h dans l’en-tête de ${file}`
		);
	}
});

test('défaut 1 : mergeGitWidgetData fait primer les données fraîches et ne fige jamais runs ni conflits', () => {
	const oldRepo = makeRepo('nova/alpha', {
		mainCi: 'ok',
		conflictCount: 1,
		conflictsUnchecked: 0,
		runs: [
			{
				id: '1',
				name: 'CI',
				branch: 'main',
				isMain: true,
				status: 'ok',
				durationSec: 10,
				at: 1,
				sha: 'a',
				href: null
			},
			{
				id: '2',
				name: 'PR',
				branch: 'feat',
				isMain: false,
				status: 'ok',
				durationSec: 10,
				at: 2,
				sha: 'b',
				href: null
			}
		],
		prs: [
			{
				number: 7,
				title: 'PR 7',
				author: 'a',
				at: 1,
				conflict: true,
				conflictChecked: true,
				checks: 'ok',
				reviewRequested: false,
				draft: false,
				href: null
			}
		],
		activity: { status: 'ok', weeks26: new Array(182).fill(1), total12: 84, total26: 182 },
		traffic: {
			status: 'ok',
			viewsTotal: 10,
			viewsUniques: 5,
			clonesTotal: 1,
			clonesUniques: 1,
			days: [],
			referrers: [],
			paths: []
		}
	});

	// Nouveau relevé parent : un nouvel échec main, 1 seule run, conflit résolu (conflictCount: 0), activité non encore incluse
	const freshRepo = makeRepo('nova/alpha', {
		mainCi: 'fail',
		conflictCount: 0,
		conflictsUnchecked: 0,
		runs: [
			{
				id: '3',
				name: 'CI',
				branch: 'main',
				isMain: true,
				status: 'fail',
				durationSec: 12,
				at: 3,
				sha: 'c',
				href: null
			}
		],
		prs: [
			{
				number: 7,
				title: 'PR 7',
				author: 'a',
				at: 1,
				conflict: false,
				conflictChecked: true,
				checks: 'none',
				reviewRequested: false,
				draft: false,
				href: null
			}
		],
		activity: { status: 'unloaded', weeks26: [], total12: 0, total26: 0 },
		traffic: {
			status: 'unloaded',
			viewsTotal: 0,
			viewsUniques: 0,
			clonesTotal: 0,
			clonesUniques: 0,
			days: [],
			referrers: [],
			paths: []
		}
	});
	const data1 = {
		source: 'github',
		provider: 'github',
		repos: [oldRepo],
		summary: { total: 1, failCount: 0, reviewCount: 0, conflictCount: 1 }
	};
	const data2 = {
		source: 'github',
		provider: 'github',
		repos: [freshRepo],
		summary: { total: 1, failCount: 1, reviewCount: 0, conflictCount: 0 }
	};

	// 1. Hors détail ouvert (ou openDetail issu d'un relevé précédent `data1`) : les données fraîches `data2` priment,
	//    seuls activité et trafic `unloaded` sont repris du cache.
	const mergedClosed = mergeGitWidgetData(
		data2,
		{ id: 'nova/alpha', repo: oldRepo, dataRef: data1 },
		{ dataRef: data1, reposById: { 'nova/alpha': oldRepo } },
		{ 'nova/alpha': oldRepo.activity },
		{ 'nova/alpha': oldRepo.traffic }
	);
	assert.equal(mergedClosed?.repos[0].mainCi, 'fail');
	assert.equal(
		mergedClosed?.repos[0].runs.length,
		1,
		'ne garde pas une vieille liste de runs plus longue'
	);
	assert.equal(mergedClosed?.repos[0].runs[0].id, '3');
	assert.equal(mergedClosed?.repos[0].conflictCount, 0, 'un conflit résolu disparaît aussitôt');
	assert.equal(mergedClosed?.summary.conflictCount, 0);
	assert.equal(mergedClosed?.repos[0].activity.status, 'ok', 'activité chargée conservée');
	assert.equal(mergedClosed?.repos[0].traffic?.status, 'ok', 'trafic chargé conservé');

	// 2. Dépôt ouvert avec relevé frais relié au même `data2` : toutes ses données fraîches sont affichées.
	const freshDetailRepo = {
		...freshRepo,
		runs: [
			...freshRepo.runs,
			{
				id: '4',
				name: 'PR CI',
				branch: 'feat',
				isMain: false,
				status: /** @type {const} */ ('fail'),
				durationSec: 5,
				at: 4,
				sha: 'd',
				href: null
			}
		]
	};
	const mergedOpen = mergeGitWidgetData(
		data2,
		{ id: 'nova/alpha', repo: freshDetailRepo, dataRef: data2 },
		null,
		{},
		{}
	);
	assert.equal(mergedOpen?.repos[0].runs.length, 2);
	assert.equal(mergedOpen?.repos[0].conflictCount, 0);

	// 3. Hors LAN : le trafic reste toujours null même si en cache.
	const mergedOut = mergeGitWidgetData(
		{ ...data2, outside: true },
		null,
		null,
		{ 'nova/alpha': oldRepo.activity },
		{ 'nova/alpha': oldRepo.traffic }
	);
	assert.equal(mergedOut?.repos[0].traffic, null);
});

test('défauts 3, 4, 5, 6, 7 : pas d’ellipse tableau, matrice libre, libellé activité, accord issue FR/EN, mini-courbe 0..max', () => {
	// Défaut 3 : aucune ellipse dans GitTableView.svelte, défilement cw-clip/autoScroll, colonne version en auto, subgrid partagé
	const tableSrc = readFileSync('src/lib/widgets/git/GitTableView.svelte', 'utf8');
	assert.doesNotMatch(tableSrc, /text-overflow:\s*ellipsis/, 'aucune ellipse dans GitTableView');
	assert.match(tableSrc, /use:autoScroll/, 'défilement autoScroll utilisé dans GitTableView');
	assert.match(tableSrc, /if \(showVersion\) cols\.push\('auto'\)/, 'colonne version entière');
	assert.match(
		tableSrc,
		/grid-template-columns:\s*subgrid/,
		'grille partagée subgrid sur en-tête et lignes'
	);

	// Point B : matrice bornée (<= 8 rem, aspect-ratio 12/7), planTileBody riche sur tuile haute, dépôt illisible sobre
	const tilesSrc = readFileSync('src/lib/widgets/git/GitTilesView.svelte', 'utf8');
	assert.match(
		tilesSrc,
		/\.tile-matrix\s*\{[^}]*max-height:\s*8rem/,
		'.tile-matrix bornée à 8 rem'
	);
	assert.match(
		tilesSrc,
		/aspect-ratio:\s*12\s*\/\s*7/,
		'.tile-matrix garde des cases quasi carrées'
	);
	assert.match(
		tilesSrc,
		/Dépôt privé ou introuvable : ajoute un jeton GitHub qui y a accès/,
		'message LAN pour dépôt illisible'
	);
	const richTile = planTileBody(780, 460, {
		rootPx: 16,
		showActivity: true,
		prCount: 3,
		runCount: 4,
		commitCount: 10,
		fixedH: 100
	});
	assert.equal(richTile.rich, true);
	assert.ok(richTile.matH <= 780 * 0.25 && richTile.matH <= 8 * 16, 'matrice <= 25% et <= 8 rem');
	assert.ok(richTile.maxPrs >= 1 && richTile.maxRuns >= 1 && richTile.maxCommits >= 1);
	const shortTile = planTileBody(220, 380, {
		rootPx: 16,
		showActivity: true,
		prCount: 2,
		runCount: 2,
		commitCount: 5,
		fixedH: 100
	});
	assert.equal(shortTile.rich, false, 'tuile basse (6 dépôts) reste en mode compact');

	// Défaut 5 : libellé « Activité en cours de lecture »
	assert.match(tilesSrc, /Activité en cours de lecture/);
	assert.doesNotMatch(tilesSrc, /Lecture étalée en cours/);

	// Défaut 6 : accord 0 issue / 1 issue / 2 issues en FR, 0 issues / 1 issue / 2 issues en EN, et zéro t('{n} issues') nu
	for (const file of [
		'src/lib/widgets/git/Component.svelte',
		'src/lib/widgets/git/GitTilesView.svelte',
		'src/lib/widgets/git/GitTableView.svelte'
	]) {
		const src = readFileSync(file, 'utf8');
		assert.doesNotMatch(src, /t\(\s*['"]\{n\} issues['"]/, `accord pluriel requis dans ${file}`);
	}
	try {
		setLocale('fr-FR');
		assert.equal(t({ one: '{n} issue', other: '{n} issues' }, { n: '0' }), '0 issue');
		assert.equal(t({ one: '{n} issue', other: '{n} issues' }, { n: '1' }), '1 issue');
		assert.equal(t({ one: '{n} issue', other: '{n} issues' }, { n: '2' }), '2 issues');
		setLocale('en-GB');
		assert.equal(t({ one: '{n} issue', other: '{n} issues' }, { n: '0' }), '0 issues');
		assert.equal(t({ one: '{n} issue', other: '{n} issues' }, { n: '1' }), '1 issue');
		assert.equal(t({ one: '{n} issue', other: '{n} issues' }, { n: '2' }), '2 issues');
	} finally {
		setLocale('fr-FR');
	}

	// Défaut 7 : mini-courbe 0..max sur toute la hauteur (1.0 en haut pour max, 23.0 en bas pour 0)
	const weeks = new Array(182).fill(0);
	// Semaine 1 (jours 98..104) = 0 commits ; Semaine 12 (jours 175..181) = 14 commits (max)
	for (let d = 175; d < 182; d += 1) weeks[d] = 2;
	const sp = sparklinePoints(weeks, 88, 24);
	assert.equal(sp.max, 14);
	const ys = sp.line.split(' ').map((pt) => Number(pt.split(',')[1]));
	assert.equal(Math.min(...ys), 1, 'le maximum du dépôt atteint le haut de la courbe (y=1)');
	assert.equal(Math.max(...ys), 23, 'zéro atteint le bas de la courbe (y=23)');

	// Tout à zéro : courbe plate en bas (y=23)
	const flat = sparklinePoints(new Array(182).fill(0), 88, 24);
	assert.ok(flat.line.split(' ').every((pt) => Number(pt.split(',')[1]) === 23));
});
