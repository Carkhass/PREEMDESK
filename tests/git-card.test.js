import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
	activityCells,
	formatRunDuration,
	gitCardMode,
	overflowDetail,
	planLargeCounts,
	planSmallRows,
	sortGitRepos
} from '#lib/widgets/git/layout.js';
import { summaryOf } from '#lib/widgets/summary.js';
import { CARD_FIELDS, hiddenOf } from '#lib/widgets/fields.js';
import { applyEdits } from '#lib/config/write.js';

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

test('planLargeCounts & activityCells : 12 vs 26 semaines, étroite bornée pour 1080p', () => {
	const narrow = planLargeCounts('narrow', 750);
	assert.ok(narrow.maxRuns <= 3);
	assert.ok(narrow.maxPrs <= 2);
	assert.ok(narrow.maxCommits <= 3);

	const cells12 = activityCells(new Array(182).fill(2), 12);
	const cells26 = activityCells(new Array(182).fill(2), 26);
	assert.equal(cells12.length, 84);
	assert.equal(cells26.length, 182);
	assert.equal(formatRunDuration(222), '3m 42s');
	assert.equal(formatRunDuration(28), '28s');
});

test('carte Git : options.hide (activity, traffic) validées et écrites dans le YAML, résumé sans NaN', () => {
	assert.deepEqual(
		CARD_FIELDS.git.map(([k]) => k),
		['activity', 'traffic']
	);
	assert.deepEqual([...hiddenOf('git', ['traffic', 'unknown'])], ['traffic']);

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

test('point 9 : etroite 1080p remplit sa hauteur (PR #136 + 4 commits visibles) et petite-8 maximise les lignes', () => {
	// Carte étroite en 1080p (~920 px de haut) : doit afficher 4 actions, 3 PR et 4 commits au lieu d'en cacher 2
	const tallNarrow = planLargeCounts('narrow', 920);
	assert.equal(tallNarrow.maxRuns, 4);
	assert.equal(tallNarrow.maxPrs, 3);
	assert.equal(tallNarrow.maxCommits, 4);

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

test('point 10 & 11 : commits en colonne droite quand trafic masqué/absent et espace après le point médian', () => {
	const src = readFileSync('src/lib/widgets/git/Component.svelte', 'utf8');
	// Point 10 : commitsOnRight dès que !trafficVisible en mode wide (activité seule, 403, ou visite extérieure)
	assert.match(src, /commitsOnRight\s*=\s*\$derived\(mode === 'wide' && !trafficVisible\)/);
	// Point 11 : espace après le point médian dans .pr-meta (jamais « ·\n{/if} » collé)
	assert.doesNotMatch(src, /@\{pr\.author\}\s*·\s*\r?\n\s*\{\/if\}/);
});

test('point 15 : cible tactile >= 44 px pour .small-more-btn et planSmallRows en mode coarse', () => {
	const src = readFileSync('src/lib/widgets/git/Component.svelte', 'utf8');
	assert.match(
		src,
		/@media\s*\(pointer:\s*coarse\)[\s\S]*?\.small-more-btn[\s\S]*?min-height:\s*44px/,
		'.small-more-btn doit garder min-height: 44px sous @media (pointer: coarse)'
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
