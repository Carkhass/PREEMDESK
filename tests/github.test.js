import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { isGitHubRepo } from '#lib/sources/github.js';
import { probe } from '#lib/sources/github.server.js';
import {
	gitAlerts,
	mapGitHubActivity,
	normalizeRepos,
	safeGitHubHref,
	screenGitData
} from '#lib/providers/git.js';
import { createGitHub } from '#lib/providers/github.server.js';
import { screenWidget } from '#lib/zones.server.js';
import { emptyLog, logAlerts } from '#lib/history/alert-log.js';
import { buildAlerts } from '#lib/providers/alerts.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { parseConfigText } from '#lib/config/parse.js';

/**
 * Démarre un faux serveur GitHub local sur 127.0.0.1 dans la plage de ports réservée (36500-36900).
 * @param {(req: http.IncomingMessage, res: http.ServerResponse) => void} handler
 */
async function startFakeGitHub(handler) {
	const server = http.createServer(handler);
	let port = 36540 + Math.floor(Math.random() * 200);
	for (let attempt = 0; attempt < 40; attempt += 1) {
		try {
			await new Promise((resolve, reject) => {
				server.once('error', reject);
				server.listen(port, '127.0.0.1', () => resolve(undefined));
			});
			return {
				url: `http://127.0.0.1:${port}`,
				close: () => new Promise((resolve) => server.close(() => resolve(undefined)))
			};
		} catch {
			port = 36500 + ((port - 36500 + 7) % 390);
		}
	}
	throw new Error('Aucun port disponible dans 36500-36900');
}

test('github : validation stricte des dépôts propriétaire/nom et schéma YAML', () => {
	assert.equal(isGitHubRepo('nova/holo-relay'), true);
	assert.equal(isGitHubRepo('org-1/my.repo_2'), true);
	assert.equal(isGitHubRepo('a/b'), true);
	// Rejets : traversée, query, schéma, tirets aux bornes, espaces, contrôle
	for (const bad of [
		'',
		'onlyowner',
		'a/b/c',
		'-bad/repo',
		'bad-/repo',
		'owner/..',
		'owner/.',
		'owner/a..b',
		'owner/repo?x=1',
		'owner/repo#frag',
		'https://github.com/a/b',
		'owner/repo name',
		'owner/repo\n'
	]) {
		assert.equal(isGitHubRepo(bad), false, `devrait refuser : ${bad}`);
	}
	assert.deepEqual(
		normalizeRepos(['nova/holo-relay', 'NOVA/HOLO-RELAY', 'bad', 'kestrel/net-probe']),
		['nova/holo-relay', 'kestrel/net-probe']
	);
	const parsed = parseConfigText(
		`
title: TEST
providers:
  github:
    repos: [nova/holo-relay, kestrel/net-probe]
    key: "\${GITHUB_TOKEN}"
    severity: critical
layouts:
  desktop:
    columns: [1fr]
    widgets: []
`,
		{ GITHUB_TOKEN: 'ghp_test_token_123456' }
	);
	assert.deepEqual(parsed.errors, []);
	assert.equal(parsed.config.providers.github.repos.length, 2);

	const invalid = parseConfigText(
		`
providers:
  github:
    repos: [nova/../secret]
`,
		{}
	);
	assert.ok(invalid.errors.length > 0);
});

test('github : safeGitHubHref n’accepte que https://github.com/…', () => {
	assert.equal(
		safeGitHubHref('https://github.com/nova/holo-relay'),
		'https://github.com/nova/holo-relay'
	);
	assert.equal(safeGitHubHref('http://github.com/nova/holo-relay'), null);
	assert.equal(safeGitHubHref('https://evil.example/nova/holo-relay'), null);
	assert.equal(safeGitHubHref('javascript:alert(1)'), null);
	assert.equal(safeGitHubHref('https://user:pass@github.com/nova/holo-relay'), null);
	assert.equal(safeGitHubHref('https://github.com/nova/holo-relay\nfoo'), null);
});

test('github : lecture complète, ETag 304, détail sur dépôt regardé seul, soustraction PR, jeton absent de toute sortie', async () => {
	const TOKEN = 'github_pat_SUPER_SECRET_MARKER_99887766';
	/** @type {string[]} */
	const hits = [];
	const authSeen = new Set();

	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		hits.push(url);
		if (req.headers.authorization) authSeen.add(req.headers.authorization);

		if (url === '/repos/nova/holo-relay') {
			if (req.headers['if-none-match'] === '"etag-meta-1"') {
				res.writeHead(304, { etag: '"etag-meta-1"' });
				return res.end();
			}
			res.writeHead(200, { 'content-type': 'application/json', etag: '"etag-meta-1"' });
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 418,
					open_issues_count: 16 // 14 issues + 2 PR ouvertes
				})
			);
		}
		if (url === '/repos/nova/secret-lab') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					private: true,
					default_branch: 'main',
					stargazers_count: 3,
					open_issues_count: 2
				})
			);
		}
		if (url === '/repos/nova/unknown-vis') {
			res.writeHead(200, { 'content-type': 'application/json' });
			// Champ `private` absent → doit être traité comme privé (fail-closed)
			return res.end(
				JSON.stringify({ default_branch: 'main', stargazers_count: 5, open_issues_count: 1 })
			);
		}
		if (url.endsWith('/releases/latest')) {
			if (url.includes('nova/holo-relay')) {
				res.writeHead(200, { 'content-type': 'application/json' });
				return res.end(
					JSON.stringify({ tag_name: 'v2.4.1', published_at: '2026-12-20T10:00:00Z' })
				);
			}
			res.writeHead(404, { 'content-type': 'application/json' });
			return res.end(JSON.stringify({ message: 'Not Found' }));
		}
		if (url.includes('/commits?sha=main')) {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify([
					{
						sha: '8f3c2a1000000000000000000000000000000000',
						commit: {
							message: 'fix(relay): corriger trame\n\ncorps ignoré',
							author: { date: '2026-12-30T01:30:00Z' }
						},
						author: { login: 'k.valen' }
					}
				])
			);
		}
		if (url.includes('/actions/runs')) {
			if (url.includes('nova/holo-relay')) {
				res.writeHead(200, { 'content-type': 'application/json' });
				return res.end(
					JSON.stringify({
						workflow_runs: [
							{
								id: 101,
								name: 'CI // Build',
								head_branch: 'main',
								head_sha: '8f3c2a1000000000000000000000000000000000',
								status: 'completed',
								conclusion: 'failure',
								run_started_at: '2026-12-30T01:25:00Z',
								updated_at: '2026-12-30T01:28:42Z'
							},
							{
								id: 102,
								name: 'Feature CI',
								head_branch: 'feat/x',
								head_sha: '1111111000000000000000000000000000000000',
								status: 'completed',
								conclusion: 'failure',
								run_started_at: '2026-12-29T10:00:00Z',
								updated_at: '2026-12-29T10:02:00Z'
							}
						]
					})
				);
			}
			if (url.includes('nova/secret-lab')) {
				res.writeHead(200, { 'content-type': 'application/json' });
				return res.end(
					JSON.stringify({
						workflow_runs: [
							{
								id: 201,
								name: 'Secret CI',
								head_branch: 'main',
								head_sha: 'aaaaaaa000000000000000000000000000000000',
								status: 'completed',
								conclusion: 'failure',
								run_started_at: '2026-12-30T01:00:00Z',
								updated_at: '2026-12-30T01:01:00Z'
							}
						]
					})
				);
			}
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(JSON.stringify({ workflow_runs: [] }));
		}
		if (url.includes('/pulls?state=open')) {
			if (url.includes('nova/holo-relay')) {
				res.writeHead(200, { 'content-type': 'application/json' });
				return res.end(
					JSON.stringify([
						{
							number: 139,
							title: 'ChaCha20',
							draft: false,
							user: { login: 'm.sora' },
							created_at: '2026-12-29T10:00:00Z',
							head: { sha: '9b20d11000000000000000000000000000000000' },
							requested_reviewers: []
						},
						{
							number: 142,
							title: 'WebSocket',
							draft: false,
							user: { login: 'k.valen' },
							created_at: '2026-12-30T00:00:00Z',
							head: { sha: '4d91e0b000000000000000000000000000000000' },
							requested_reviewers: [{ login: 'reviewer' }]
						}
					])
				);
			}
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(JSON.stringify([]));
		}
		if (url === '/repos/nova/holo-relay/pulls/139') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(JSON.stringify({ mergeable: false, mergeable_state: 'dirty' }));
		}
		if (url === '/repos/nova/holo-relay/pulls/142') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }));
		}
		if (url.includes('/check-runs')) {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					check_runs: [
						{ status: 'completed', conclusion: url.includes('9b20d11') ? 'failure' : 'success' }
					]
				})
			);
		}
		if (url === '/repos/nova/holo-relay/stats/commit_activity') {
			res.writeHead(200, { 'content-type': 'application/json' });
			const weeks = Array.from({ length: 52 }, () => ({
				week: 1700000000,
				total: 7,
				days: [1, 1, 1, 1, 1, 1, 1]
			}));
			return res.end(JSON.stringify(weeks));
		}
		if (url === '/repos/nova/holo-relay/traffic/views?per=day') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					count: 120,
					uniques: 40,
					views: [
						{ timestamp: '2026-12-29T00:00:00Z', count: 70, uniques: 25 },
						{ timestamp: '2026-12-30T00:00:00Z', count: 50, uniques: 15 }
					]
				})
			);
		}
		if (url === '/repos/nova/holo-relay/traffic/clones?per=day') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					count: 20,
					uniques: 8,
					clones: [{ timestamp: '2026-12-29T00:00:00Z', count: 12, uniques: 5 }]
				})
			);
		}
		if (url === '/repos/nova/holo-relay/traffic/popular/referrers') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(JSON.stringify([{ referrer: 'github.com', count: 80, uniques: 30 }]));
		}
		if (url === '/repos/nova/holo-relay/traffic/popular/paths') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(JSON.stringify([{ path: '/nova/holo-relay', count: 90, uniques: 35 }]));
		}
		res.writeHead(404);
		res.end();
	});

	try {
		let now = Date.parse('2026-12-30T02:00:00Z');
		const client = createGitHub(
			{ repos: ['nova/holo-relay', 'nova/secret-lab', 'nova/unknown-vis'], key: TOKEN },
			{ baseUrl: srv.url, now: () => now }
		);
		const data = await client.read({ repo: 'nova/holo-relay' });

		// Jeton envoyé au serveur, mais absent de toute sortie JSON
		assert.ok(authSeen.has(`Bearer ${TOKEN}`));
		assert.ok(!JSON.stringify(data).includes(TOKEN));

		// Détail PR, trafic et stats demandés UNIQUEMENT pour le dépôt regardé (`nova/holo-relay`)
		assert.ok(hits.some((u) => u.startsWith('/repos/nova/holo-relay/traffic/')));
		assert.ok(!hits.some((u) => u.startsWith('/repos/nova/secret-lab/traffic/')));
		assert.ok(!hits.some((u) => u.startsWith('/repos/nova/unknown-vis/traffic/')));
		assert.ok(!hits.some((u) => u.startsWith('/repos/nova/secret-lab/stats/')));

		const pub = data.repos.find((r) => r.id === 'nova/holo-relay');
		assert.ok(pub);
		assert.equal(pub.isPublic, true);
		assert.equal(pub.openIssues, 14); // 16 - 2 PR
		assert.equal(pub.conflictCount, 1);
		assert.equal(pub.reviewCount, 1);
		assert.equal(pub.mainCi, 'fail');
		assert.equal(pub.activity.weeks26.length, 182);
		assert.equal(pub.activity.total12, 84);
		assert.equal(pub.activity.total26, 182);
		assert.equal(pub.traffic?.status, 'ok');
		assert.equal(pub.traffic?.viewsTotal, 120);

		const priv = data.repos.find((r) => r.id === 'nova/secret-lab');
		const unk = data.repos.find((r) => r.id === 'nova/unknown-vis');
		assert.equal(priv?.isPublic, false);
		assert.equal(unk?.isPublic, false);

		// ETag 304 : après expiration du cache méta (16 min), 304 réutilise la valeur en cache
		const before304 = hits.length;
		now += 16 * 60_000;
		const data2 = await client.read({ repo: 'nova/holo-relay' });
		assert.ok(hits.length > before304);
		assert.equal(data2.repos[0].stars, 418);

		// Filtrage SERVEUR pour l'extérieur : privé et inconnu disparaissent totalement, trafic absent
		const outside = screenGitData(data);
		assert.equal(outside?.outside, true);
		assert.equal(outside?.repos.length, 1);
		assert.equal(outside?.repos[0].id, 'nova/holo-relay');
		assert.equal(outside?.repos[0].traffic, null);
		assert.equal(outside?.summary.total, 1);
		assert.equal(outside?.summary.failCount, 1);
		const outsideJson = JSON.stringify(outside);
		assert.ok(!outsideJson.includes('secret-lab'));
		assert.ok(!outsideJson.includes('unknown-vis'));
		assert.ok(!outsideJson.includes(TOKEN));

		// Alertes : 1 alerte par dépôt en échec sur main ; filtrée hors LAN si privée
		const alerts = gitAlerts(data, 'critical');
		assert.equal(alerts.length, 2);
		assert.equal(alerts.find((a) => a.id === 'git:nova/holo-relay')?.private, undefined);
		assert.equal(alerts.find((a) => a.id === 'git:nova/secret-lab')?.private, true);
		assert.equal(alerts[0].severity, 'critical');

		const screenedAlerts = screenWidget(
			'alerts',
			{ data: { alerts }, status: 'ok', source: 'live' },
			'outside'
		);
		assert.equal(screenedAlerts.data.alerts.length, 1);
		assert.equal(screenedAlerts.data.alerts[0].id, 'git:nova/holo-relay');
		assert.ok(!JSON.stringify(screenedAlerts).includes('secret-lab'));

		// Journal d'alertes : conserve `private: true` pour filtrage hors LAN dans /api/history
		const logged = logAlerts(emptyLog(), alerts, now);
		const privEv = logged.log.events.find((e) => e.id === 'git:nova/secret-lab');
		assert.equal(privEv?.private, true);
	} finally {
		await srv.close();
	}
});

test('github : redirection refusée, limites Retry-After / x-ratelimit-reset, 202, 403 trafic, 404, JSON mal formé et réponse énorme', async () => {
	const TOKEN = 'github_pat_NEVER_REDIRECT_554433';
	let redirectTargetHit = false;
	let rateLimitCalls = 0;

	const evilSrv = await startFakeGitHub((req, res) => {
		redirectTargetHit = true;
		res.writeHead(200);
		res.end('{}');
	});

	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		// Redirection vers un autre hôte : doit être refusée sans jamais appeler evilSrv
		if (url === '/repos/redir/repo') {
			res.writeHead(302, { location: `${evilSrv.url}/steal` });
			return res.end();
		}
		// Rate limit 429 avec Retry-After
		if (url.startsWith('/repos/limit/repo')) {
			rateLimitCalls += 1;
			res.writeHead(429, { 'retry-after': '120', 'x-ratelimit-remaining': '0' });
			return res.end(JSON.stringify({ message: 'API rate limit exceeded' }));
		}
		// Dépôt introuvable
		if (url.startsWith('/repos/missing/repo')) {
			res.writeHead(404, { 'content-type': 'application/json' });
			return res.end(JSON.stringify({ message: 'Not Found' }));
		}
		// Dépôt avec 403 trafic, 202 stats, JSON mal formé sur commits, réponse énorme sur pulls
		if (url === '/repos/partial/repo') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 10,
					open_issues_count: 2
				})
			);
		}
		if (url === '/repos/partial/repo/releases/latest') {
			res.writeHead(404);
			return res.end('{}');
		}
		if (url.startsWith('/repos/partial/repo/commits')) {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end('{not valid json!!!');
		}
		if (url.startsWith('/repos/partial/repo/actions/runs')) {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(JSON.stringify({ workflow_runs: [] }));
		}
		if (url.startsWith('/repos/partial/repo/pulls')) {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end('[' + 'x'.repeat(20_000) + ']'); // dépasse maxBytes de test (4096)
		}
		if (url === '/repos/partial/repo/stats/commit_activity') {
			res.writeHead(202, { 'content-type': 'application/json' });
			return res.end('{}');
		}
		if (url.startsWith('/repos/partial/repo/traffic/')) {
			res.writeHead(403, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({ message: 'Must have push access to view repository traffic statistics.' })
			);
		}
		res.writeHead(404);
		res.end();
	});

	try {
		// 1. Redirection refusée (probe + client) : evilSrv jamais contacté, jeton jamais cité
		const probedRedir = await probe({ repos: ['redir/repo'], key: TOKEN }, () => 'err', {
			baseUrl: srv.url
		});
		assert.equal(probedRedir.ok, false);
		assert.equal(redirectTargetHit, false);
		assert.ok(!probedRedir.message.includes(TOKEN));

		// 2. Isolation des pannes par bloc (404 sur un dépôt, 403 trafic, 202 stats, JSON mal formé, réponse trop lourde)
		const partialClient = createGitHub(
			{ repos: ['partial/repo', 'missing/repo'], key: TOKEN },
			{ baseUrl: srv.url, maxBytes: 4096 }
		);
		const partialData = await partialClient.read({ repo: 'partial/repo' });
		assert.ok(!JSON.stringify(partialData).includes(TOKEN));
		const pRepo = partialData.repos.find((r) => r.id === 'partial/repo');
		const mRepo = partialData.repos.find((r) => r.id === 'missing/repo');
		assert.equal(pRepo?.error, null);
		assert.equal(pRepo?.isPublic, true);
		assert.equal(pRepo?.release, null);
		assert.deepEqual(pRepo?.commits, []); // JSON mal formé isolé
		assert.deepEqual(pRepo?.prs, []); // réponse > maxBytes isolée
		assert.equal(pRepo?.activity.status, 'pending'); // HTTP 202 isolé
		assert.equal(pRepo?.traffic?.status, 'forbidden'); // HTTP 403 isolé
		assert.equal(mRepo?.error, 'not_found');
		assert.equal(mRepo?.isPublic, false); // introuvable = traité comme privé hors LAN
		assert.equal(screenGitData(partialData)?.repos.length, 1);

		// 3. Limite de débit 429 : pause jusqu'à Retry-After, pas de boucle
		let now = 1_700_000_000_000;
		const limitClient = createGitHub(
			{ repos: ['limit/repo'], key: TOKEN },
			{ baseUrl: srv.url, now: () => now }
		);
		const r1 = await limitClient.read();
		assert.equal(r1.rateLimited, true);
		assert.ok((r1.rateResetAt ?? 0) >= now + 120_000);
		const callsAfterFirst = rateLimitCalls;
		// Deuxième appel 30 s plus tard : aucun nouvel appel réseau !
		now += 30_000;
		const r2 = await limitClient.read();
		assert.equal(r2.rateLimited, true);
		assert.equal(rateLimitCalls, callsAfterFirst);
		assert.ok(!JSON.stringify(r2).includes(TOKEN));
	} finally {
		await srv.close();
		await evilSrv.close();
	}
});

test('github : sans jeton, trafic ignoré sans appel réseau et rythme ralenti', async () => {
	/** @type {string[]} */
	const hits = [];
	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		hits.push(url);
		if (url === '/repos/nova/holo-relay') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 12,
					open_issues_count: 1
				})
			);
		}
		res.writeHead(200, { 'content-type': 'application/json' });
		res.end(url.includes('/actions/runs') ? '{"workflow_runs":[]}' : '[]');
	});

	try {
		let now = 1_700_000_000_000;
		const anon = createGitHub({ repos: ['nova/holo-relay'] }, { baseUrl: srv.url, now: () => now });
		const data = await anon.read();
		assert.equal(data.authenticated, false);
		assert.ok(data.note && data.note.includes('60'));
		assert.equal(data.repos[0].traffic?.status, 'forbidden');
		assert.equal(data.repos[0].traffic?.noToken, true);
		assert.ok(!hits.some((u) => u.includes('/traffic/')));

		// Après 10 minutes (< 30 min en mode anonyme), tout vient du cache : 0 nouvel appel
		const count1 = hits.length;
		now += 10 * 60_000;
		await anon.read();
		assert.equal(hits.length, count1);

		// Probe sans jeton
		const p = await probe({ repos: ['nova/holo-relay'] }, () => 'err', { baseUrl: srv.url });
		assert.equal(p.ok, true);
		assert.match(p.message, /60 req\/h/);
	} finally {
		await srv.close();
	}
});

test('github : activité 26 semaines et 12 semaines calculées correctement', () => {
	const weeks = Array.from({ length: 52 }, (_, i) => ({
		week: 1700000000 + i * 604800,
		total: 7,
		days: [0, 1, 2, 0, 1, 0, 0]
	}));
	const act = mapGitHubActivity(weeks);
	assert.equal(act.status, 'ok');
	assert.equal(act.weeks26.length, 182);
	assert.equal(act.total12, 12 * 4);
	assert.equal(act.total26, 26 * 4);
});

test('github : buildAlerts branche principale seule, gravité réglable, retour au vert et zéro doublon avec Automatisations', () => {
	const makeRepo = (
		/** @type {string} */ id,
		/** @type {'fail' | 'ok'} */ mainStatus,
		/** @type {boolean} */ isPublic = true
	) => ({
		id,
		owner: id.split('/')[0],
		name: id.split('/')[1],
		href: `https://github.com/${id}`,
		branch: 'main',
		isPublic,
		error: null,
		stars: 10,
		openIssues: 1,
		release: null,
		mainCi: mainStatus,
		quiet: false,
		reviewCount: 0,
		conflictCount: 0,
		prCount: 0,
		runs: [
			{
				id: '10',
				name: 'CI // Build',
				branch: 'main',
				isMain: true,
				status: mainStatus,
				durationSec: 60,
				at: 2_000_000,
				sha: '8f3c2a1',
				href: `https://github.com/${id}/actions/runs/10`
			},
			{
				id: '11',
				name: 'Feature CI',
				branch: 'feat/wip',
				isMain: false,
				status: 'fail',
				durationSec: 30,
				at: 2_100_000,
				sha: '1111111',
				href: `https://github.com/${id}/actions/runs/11`
			}
		],
		prs: [],
		commits: [],
		activity: { status: 'ok', weeks26: [], total12: 0, total26: 0 },
		traffic: null
	});

	const failingData = {
		source: 'github',
		provider: 'github',
		repos: [
			makeRepo('nova/holo-relay', 'fail', true),
			makeRepo('nova/secret-lab', 'fail', false),
			makeRepo('nova/pulse-agent', 'ok', true) // feat/wip en échec ne doit PAS alerter
		],
		summary: { total: 3, failCount: 2, reviewCount: 0, conflictCount: 0 }
	};

	const alertsWarn = buildAlerts({ git: [{ data: failingData, severity: 'warning' }] });
	assert.equal(alertsWarn.length, 2);
	assert.deepEqual(
		alertsWarn.map((a) => a.id),
		['git:nova/holo-relay', 'git:nova/secret-lab']
	);
	assert.equal(alertsWarn[0].severity, 'warning');
	assert.equal(alertsWarn[0].warn, true);

	// Gravité réglable : critical et info (info ne remonte pas en alerte)
	const alertsCrit = buildAlerts({ git: [{ data: failingData, severity: 'critical' }] });
	assert.equal(alertsCrit.length, 2);
	assert.equal(alertsCrit[0].severity, 'critical');
	assert.equal(alertsCrit[0].warn, false);

	const alertsInfo = buildAlerts({ git: [{ data: failingData, severity: 'info' }] });
	assert.equal(alertsInfo.length, 0);

	// Aucun doublon avec Automatisations (GitLab/n8n)
	const withAuto = buildAlerts({
		git: [{ data: failingData, severity: 'warning' }],
		automations: {
			runs: [
				{
					id: 'g1',
					kind: 'ci',
					engine: 'GITLAB',
					name: 'homelab/infra',
					ref: 'main',
					status: 'failed',
					ageMs: 1000,
					durationSec: 20,
					href: null
				}
			]
		}
	});
	assert.equal(withAuto.filter((a) => a.id.startsWith('git:')).length, 2);
	assert.equal(withAuto.filter((a) => a.id.startsWith('automations:')).length, 1);

	// Retour au vert : l'alerte disparaît
	const greenData = {
		...failingData,
		repos: [makeRepo('nova/holo-relay', 'ok', true), makeRepo('nova/pulse-agent', 'ok', true)]
	};
	assert.equal(buildAlerts({ git: [{ data: greenData, severity: 'critical' }] }).length, 0);
});

test('github : données de démo dans mock.js et filtrage extérieur sur la démo', () => {
	const mocked = fetchMockWidgets(['git']).git;
	assert.equal(mocked.status, 'ok');
	assert.equal(mocked.data.repos.length, 4);
	assert.equal(mocked.data.repos[0].id, 'nova/holo-relay');
	assert.equal(mocked.data.repos[0].activity.weeks26.length, 182);
	assert.equal(mocked.data.repos[0].traffic.status, 'ok');
	assert.equal(mocked.data.repos[2].id, 'kestrel/net-probe');
	assert.equal(mocked.data.repos[2].traffic.status, 'forbidden');

	const outside = screenGitData(mocked.data);
	assert.equal(outside?.outside, true);
	assert.equal(outside?.repos.length, 4);
	assert.ok(outside?.repos.every((r) => r.traffic === null));
});
