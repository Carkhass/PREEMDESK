import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import githubSource, { isGitHubRepo } from '#lib/sources/github.js';
import { probe } from '#lib/sources/github.server.js';
import {
	gitAlerts,
	mainBranchCi,
	mapGitHubActivity,
	mapGitHubRepo,
	mapGitHubRuns,
	normalizeRepos,
	pickGitHubRelease,
	safeGitHubHref,
	screenGitData
} from '#lib/providers/git.js';
import { anonNoteFor, anonTtlsFor, createGitHub } from '#lib/providers/github.server.js';
import { setLocale } from '#lib/i18n/t.js';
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
		if (url.includes('/releases?')) {
			if (url.includes('nova/holo-relay')) {
				res.writeHead(200, { 'content-type': 'application/json' });
				return res.end(
					JSON.stringify([
						{
							tag_name: 'v2.4.1',
							draft: false,
							prerelease: false,
							published_at: '2026-12-20T10:00:00Z'
						}
					])
				);
			}
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end('[]');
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
		if (url.includes('/actions/runs?head_sha=')) {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					workflow_runs: [
						{
							id: 901,
							workflow_id: 1,
							name: 'PR CI',
							status: 'completed',
							conclusion: url.includes('9b20d11') ? 'failure' : 'success',
							updated_at: '2026-12-30T01:00:00Z'
						}
					]
				})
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
		if (url.startsWith('/repos/partial/repo/releases')) {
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
		assert.equal(data.note, 'Sans jeton : relevé toutes les 15 min');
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

test('point 1 : erreur passagère conserve la dernière bonne valeur (stale) sans fermer l’alerte ; 404/401 évince le privé', async () => {
	const TOKEN = 'github_pat_STALE_TEST_123';
	let mode = 'ok';
	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		if (mode === '500') {
			res.writeHead(502, { 'content-type': 'application/json' });
			return res.end(JSON.stringify({ message: 'Bad Gateway' }));
		}
		if (mode === '404' && url === '/repos/nova/secret-lab') {
			res.writeHead(404, { 'content-type': 'application/json' });
			return res.end(JSON.stringify({ message: 'Not Found' }));
		}
		if (url === '/repos/nova/holo-relay') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 100,
					open_issues_count: 2
				})
			);
		}
		if (url === '/repos/nova/secret-lab') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					private: true,
					default_branch: 'main',
					stargazers_count: 1,
					open_issues_count: 1
				})
			);
		}
		if (url.includes('/actions/runs?head_sha=')) {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					workflow_runs: [
						{
							id: 901,
							workflow_id: 1,
							name: 'PR CI',
							status: 'completed',
							conclusion: url.includes('9b20d11') ? 'failure' : 'success',
							updated_at: '2026-12-30T01:00:00Z'
						}
					]
				})
			);
		}
		if (url.includes('/actions/runs')) {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					workflow_runs: [
						{
							id: 501,
							workflow_id: 1,
							name: 'CI // Tests',
							event: 'push',
							head_branch: 'main',
							head_sha: '8f3c2a1000000000000000000000000000000000',
							status: 'completed',
							conclusion: 'failure',
							updated_at: '2026-12-30T01:00:00Z'
						}
					]
				})
			);
		}
		res.writeHead(200, { 'content-type': 'application/json' });
		res.end(url.includes('/actions/runs') ? '{"workflow_runs":[]}' : '[]');
	});

	try {
		let now = Date.parse('2026-12-30T02:00:00Z');
		const client = createGitHub(
			{ repos: ['nova/holo-relay', 'nova/secret-lab'], key: TOKEN },
			{ baseUrl: srv.url, now: () => now }
		);
		const d1 = await client.read();
		assert.equal(d1.stale, false);
		assert.equal(gitAlerts(d1).length, 2);

		// Erreur passagère (HTTP 502) après expiration du TTL : la dernière bonne valeur reste servie, marquée `stale`
		mode = '500';
		now += 20 * 60_000;
		const d2 = await client.read();
		assert.equal(d2.stale, true);
		assert.equal(d2.repos[0].mainCi, 'fail');
		assert.equal(gitAlerts(d2).length, 2); // aucune fausse fin de panne !

		// Vrai 404 sur un dépôt privé : évince les données privées, ne les ressert pas indéfiniment
		mode = '404';
		now += 20 * 60_000;
		const d3 = await client.read();
		const priv = d3.repos.find((r) => r.id === 'nova/secret-lab');
		assert.equal(priv?.error, 'not_found');
		assert.equal(priv?.isPublic, false);
		assert.equal(priv?.runs.length, 0);
	} finally {
		await srv.close();
	}
});

test('point 2 : 401 = 1 seul essai pour toute la source + backoff exponentiel + déduplication in-flight', async () => {
	let calls401 = 0;
	let slowCalls = 0;
	const srv401 = await startFakeGitHub((req, res) => {
		calls401 += 1;
		res.writeHead(401, { 'content-type': 'application/json' });
		res.end(JSON.stringify({ message: 'Bad credentials' }));
	});
	const srvSlow = await startFakeGitHub((req, res) => {
		slowCalls += 1;
		setTimeout(() => {
			res.writeHead(200, { 'content-type': 'application/json' });
			if (req.url === '/repos/nova/holo-relay') {
				return res.end(
					JSON.stringify({
						private: false,
						default_branch: 'main',
						stargazers_count: 10,
						open_issues_count: 0
					})
				);
			}
			res.end(req.url?.includes('/actions/runs') ? '{"workflow_runs":[]}' : '[]');
		}, 40);
	});

	try {
		// 4 dépôts lus toutes les 10 s pendant 1 heure sur 401 : 1 seul essai initial + backoff 1->2->4->8->15 min
		let now = 1_700_000_000_000;
		const badClient = createGitHub(
			{
				repos: ['nova/a', 'nova/b', 'nova/c', 'nova/d'],
				key: 'ghp_bad_token'
			},
			{ baseUrl: srv401.url, now: () => now }
		);
		await badClient.read();
		assert.equal(calls401, 1, '401 doit faire 1 seul essai pour toute la source à t=0');
		for (let sec = 10; sec <= 3600; sec += 10) {
			now = 1_700_000_000_000 + sec * 1000;
			await badClient.read();
		}
		assert.ok(
			calls401 <= 10,
			`401 sur 1 h avec 4 dépôts lus /10 s doit rester <= 10 appels (obtenu ${calls401})`
		);

		// Appels simultanés vers le même chemin (carte + alertes) = 1 seule requête par chemin
		const dedupClient = createGitHub(
			{ repos: ['nova/holo-relay'], key: 'ghp_ok' },
			{ baseUrl: srvSlow.url }
		);
		await Promise.all([dedupClient.read(), dedupClient.read(), dedupClient.read()]);
		// Sans déduplication, 3 appels simultanés tripleraient le nombre de requêtes (> 20)
		assert.ok(slowCalls <= 12, `appels simultanés doivent être dédupliqués (obtenu ${slowCalls})`);
	} finally {
		await srv401.close();
		await srvSlow.close();
	}
});

test('point 3 : état de main exact (branch=main séparé, forks/PR ignorés, agrégation par workflow sur le dernier commit)', async () => {
	// Cas 3a : PR d'un fork nommée `main` ignorée + même commit Tests(fail) puis Lint(ok) -> fail
	const runs = mapGitHubRuns(
		{
			workflow_runs: [
				{
					id: 1,
					workflow_id: 10,
					name: 'Fork PR',
					event: 'pull_request',
					head_branch: 'main',
					head_repository: { full_name: 'stranger/holo-relay' },
					head_sha: 'ffffffff00000000000000000000000000000000',
					status: 'completed',
					conclusion: 'failure',
					updated_at: '2026-12-30T03:00:00Z'
				},
				{
					id: 2,
					workflow_id: 20,
					name: 'Lint',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/holo-relay' },
					head_sha: 'abc1234000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					updated_at: '2026-12-30T02:02:00Z'
				},
				{
					id: 3,
					workflow_id: 30,
					name: 'Tests',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/holo-relay' },
					head_sha: 'abc1234000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'failure',
					updated_at: '2026-12-30T02:00:00Z'
				}
			]
		},
		'nova',
		'holo-relay',
		'main'
	);
	assert.equal(
		runs[0].isMain,
		false,
		'une PR de fork nommée main ne doit jamais compter comme main'
	);
	assert.equal(
		mainBranchCi(runs),
		'fail',
		'sur le même commit main, Tests(fail) + Lint(ok) plus récent doit rester fail'
	);

	// Cas 3b : 10 dernières actions sur d'autres branches ne doivent pas effacer un échec sur main
	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		res.writeHead(200, { 'content-type': 'application/json' });
		if (url === '/repos/nova/holo-relay') {
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 10,
					open_issues_count: 0
				})
			);
		}
		if (url.startsWith('/repos/nova/holo-relay/actions/runs?branch=main')) {
			return res.end(
				JSON.stringify({
					workflow_runs: [
						{
							id: 900,
							workflow_id: 1,
							name: 'Main CI',
							event: 'push',
							head_branch: 'main',
							head_repository: { full_name: 'nova/holo-relay' },
							head_sha: 'deadbee000000000000000000000000000000000',
							status: 'completed',
							conclusion: 'failure',
							updated_at: '2026-12-29T00:00:00Z'
						}
					]
				})
			);
		}
		if (url.startsWith('/repos/nova/holo-relay/actions/runs')) {
			// 10 runs récents tous sur des branches feat/*
			return res.end(
				JSON.stringify({
					workflow_runs: Array.from({ length: 10 }, (_, i) => ({
						id: 1000 + i,
						workflow_id: 1,
						name: 'Feature CI',
						event: 'push',
						head_branch: `feat/br-${i}`,
						head_repository: { full_name: 'nova/holo-relay' },
						head_sha: `111111${i}000000000000000000000000000000000`,
						status: 'completed',
						conclusion: 'success',
						updated_at: `2026-12-30T01:0${i}:00Z`
					}))
				})
			);
		}
		res.end('[]');
	});

	try {
		const client = createGitHub(
			{ repos: ['nova/holo-relay'], key: 'ghp_ok' },
			{ baseUrl: srv.url }
		);
		const data = await client.read();
		assert.equal(data.repos[0].mainCi, 'fail');
		assert.equal(gitAlerts(data).length, 1);
	} finally {
		await srv.close();
	}
});

test('point 4 : état PR déduit de /actions/runs?head_sha=… et aucune mention du droit Checks', async () => {
	/** @type {string[]} */
	const paths = [];
	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		paths.push(url);
		res.writeHead(200, { 'content-type': 'application/json' });
		if (url === '/repos/nova/holo-relay') {
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 10,
					open_issues_count: 1
				})
			);
		}
		if (url.startsWith('/repos/nova/holo-relay/pulls?')) {
			return res.end(
				JSON.stringify([
					{
						number: 77,
						title: 'PR via Actions',
						draft: false,
						user: { login: 'dev' },
						created_at: '2026-12-30T00:00:00Z',
						head: { sha: '7777777000000000000000000000000000000000' },
						requested_reviewers: []
					}
				])
			);
		}
		if (url === '/repos/nova/holo-relay/pulls/77') {
			return res.end(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }));
		}
		if (url.includes('head_sha=7777777000000000000000000000000000000000')) {
			return res.end(
				JSON.stringify({
					workflow_runs: [
						{
							id: 771,
							workflow_id: 1,
							name: 'PR Tests',
							status: 'completed',
							conclusion: 'failure',
							updated_at: '2026-12-30T00:10:00Z'
						}
					]
				})
			);
		}
		res.end(url.includes('/actions/runs') ? '{"workflow_runs":[]}' : '[]');
	});

	try {
		const client = createGitHub(
			{ repos: ['nova/holo-relay'], key: 'ghp_ok' },
			{ baseUrl: srv.url }
		);
		const data = await client.read({ repo: 'nova/holo-relay' });
		assert.ok(!paths.some((p) => p.includes('/check-runs')), 'ne doit plus appeler /check-runs');
		assert.ok(paths.some((p) => p.includes('/actions/runs?head_sha=')));
		assert.equal(data.repos[0].prs[0].checks, 'fail');
	} finally {
		await srv.close();
	}

	// Aucune mention du droit inexistant « Checks » dans la fiche, les docs ni l'exemple YAML
	for (const file of [
		'src/lib/sources/github.js',
		'src/lib/sources/sources.en.js',
		'config/preemdesk.example.yaml',
		'docs/architecture.md',
		'docs/guide.md',
		'docs/guide.en.md'
	]) {
		const text = readFileSync(file, 'utf8');
		const githubLines = text
			.split(/\r?\n/)
			.filter((l) => /github|fine-grained|jeton fin|pull requests/i.test(l));
		assert.ok(
			!githubLines.some((l) => /\bChecks\b|check-runs/i.test(l)),
			`mention de Checks trouvée dans ${file}`
		);
	}
	assert.equal(githubSource.id, 'github');
});

test('point 5 : comptage exact des appels sur 1 h pour 1, 4, 8 et 20 dépôts (sans jeton < 50 req/h, avec jeton borné)', async () => {
	let calls = 0;
	const srv = await startFakeGitHub((req, res) => {
		calls += 1;
		const url = req.url ?? '/';
		res.writeHead(200, { 'content-type': 'application/json' });
		if (/^\/repos\/[^/]+\/[^/?]+$/.test(url)) {
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 5,
					open_issues_count: 0
				})
			);
		}
		if (url.includes('/stats/commit_activity')) {
			return res.end(
				JSON.stringify(Array.from({ length: 52 }, () => ({ days: [0, 1, 0, 0, 0, 0, 0] })))
			);
		}
		res.end(url.includes('/actions/runs') ? '{"workflow_runs":[]}' : '[]');
	});

	try {
		for (const count of [1, 4, 8, 20]) {
			const repos = Array.from({ length: count }, (_, i) => `org/repo-${i + 1}`);

			// Sans jeton : < 50 appels sur une heure complète (relevé chaque minute, dépôt regardé compris)
			calls = 0;
			let now = 1_700_000_000_000;
			const anon = createGitHub({ repos }, { baseUrl: srv.url, now: () => now });
			for (let min = 0; min < 60; min += 1) {
				now = 1_700_000_000_000 + min * 60_000;
				await anon.read({ repo: repos[0] });
			}
			assert.ok(
				calls < 50,
				`sans jeton, ${count} dépôts sur 1 h doit rester < 50 appels (obtenu ${calls})`
			);

			// Avec jeton : borné et cohérent (bien sous 5 000 req/h)
			calls = 0;
			now = 1_700_000_000_000;
			const auth = createGitHub({ repos, key: 'ghp_ok' }, { baseUrl: srv.url, now: () => now });
			for (let min = 0; min < 60; min += 1) {
				now = 1_700_000_000_000 + min * 60_000;
				await auth.read({ repo: repos[0] });
			}
			assert.ok(
				calls <= 1500,
				`avec jeton, ${count} dépôts sur 1 h doit rester borné (obtenu ${calls})`
			);
		}
	} finally {
		await srv.close();
	}
});

test('point 6 & 7 : sans lastSelected partagé, ?repo= privé et ?repo= inconnu sont indiscernables hors LAN et n’alimentent aucun détail privé', async () => {
	/** @type {string[]} */
	const hits = [];
	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		hits.push(url);
		res.writeHead(200, { 'content-type': 'application/json' });
		if (url === '/repos/nova/holo-relay') {
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 100,
					open_issues_count: 1
				})
			);
		}
		if (url === '/repos/nova/pulse-agent') {
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 50,
					open_issues_count: 0
				})
			);
		}
		if (url === '/repos/nova/secret-vault') {
			return res.end(
				JSON.stringify({
					private: true,
					default_branch: 'main',
					stargazers_count: 2,
					open_issues_count: 0
				})
			);
		}
		if (url.includes('/stats/commit_activity')) {
			return res.end(
				JSON.stringify(Array.from({ length: 52 }, () => ({ days: [1, 0, 0, 0, 0, 0, 0] })))
			);
		}
		res.end(url.includes('/actions/runs') ? '{"workflow_runs":[]}' : '[]');
	});

	try {
		const client = createGitHub(
			{
				repos: ['nova/holo-relay', 'nova/pulse-agent', 'nova/secret-vault'],
				key: 'ghp_ok'
			},
			{ baseUrl: srv.url }
		);

		// 1. Pas de `lastSelected` partagé : choisir pulse-agent dans une requête ne change PAS le défaut de la requête suivante sans ?repo=
		assert.equal(client.hasRepo('nova/holo-relay'), true);
		assert.equal(client.hasRepo('attacker/not-configured'), false);
		const chosen = await client.read({ repo: 'nova/pulse-agent' });
		assert.equal(chosen.selected, 'nova/pulse-agent');
		assert.equal(client.isKnownPublic('nova/holo-relay'), true);
		assert.equal(client.isKnownPublic('nova/secret-vault'), false);
		assert.equal(client.isKnownPublic('attacker/not-configured'), false);
		const nextDefault = await client.read();
		assert.equal(
			nextDefault.selected,
			'nova/holo-relay',
			'sans ?repo=, la sélection par défaut ne doit pas avoir été mutée par un autre visiteur'
		);

		// 2. Visite extérieure : ?repo=<privé configuré> vs ?repo=<inconnu> -> réponses 100 % IDENTIQUES et aucun détail lu pour secret-vault
		const hitsBefore = hits.length;
		const outUnknown = screenGitData(
			await client.read({ repo: 'attacker/not-configured', outside: true })
		);
		const outPrivate = screenGitData(
			await client.read({ repo: 'nova/secret-vault', outside: true })
		);
		assert.deepEqual(
			outPrivate,
			outUnknown,
			'hors LAN, ?repo=<privé> et ?repo=<inconnu> doivent rendre une réponse strictement identique'
		);
		const outsideHits = hits.slice(hitsBefore);
		assert.ok(
			!outsideHits.some((u) => u.startsWith('/repos/nova/secret-vault/stats/')),
			'une visite extérieure ne doit jamais déclencher de détail sur un dépôt privé'
		);
		assert.ok(
			!outsideHits.some((u) => u.includes('/traffic/')),
			'une visite extérieure ne doit jamais appeler /traffic/'
		);
	} finally {
		await srv.close();
	}
});

test('point 8 : hors LAN, note, rateLimited et rateResetAt sont toujours neutres (ni 401 ni quota)', () => {
	const raw = {
		source: 'github',
		provider: 'github',
		authenticated: true,
		selected: 'nova/holo-relay',
		stale: true,
		staleAt: 1_700_000_000_000,
		rateLimited: true,
		rateResetAt: 1_700_003_600_000,
		note: 'Jeton GitHub refusé (HTTP 401). Vérifie la clé dans les réglages.',
		repos: [],
		summary: { total: 0, failCount: 0, reviewCount: 0, conflictCount: 0 }
	};
	const screened = screenGitData(raw);
	assert.equal(screened?.outside, true);
	assert.equal(screened?.note, null);
	assert.equal(screened?.rateLimited, false);
	assert.equal(screened?.rateResetAt, null);
	assert.equal(screened?.stale, false);
});

test('point 13 : aucun ETag gardé après éviction (401, 403, 404 et 202) ; rétablissement dès le 1er essai', async () => {
	for (const failCode of /** @type {const} */ ([401, 403, 404])) {
		let state = 'ok';
		const srv = await startFakeGitHub((req, res) => {
			const url = req.url ?? '/';
			if (state === 'fail') {
				res.writeHead(failCode, { 'content-type': 'application/json', etag: '"etag-err"' });
				return res.end(JSON.stringify({ message: `HTTP ${failCode}` }));
			}
			// Serveur qui renvoie systématiquement 304 si le client envoie un If-None-Match connu
			if (url === '/repos/nova/secret-lab') {
				if (req.headers['if-none-match'] === '"etag-meta-v1"') {
					res.writeHead(304, { etag: '"etag-meta-v1"' });
					return res.end();
				}
				res.writeHead(200, { 'content-type': 'application/json', etag: '"etag-meta-v1"' });
				return res.end(
					JSON.stringify({
						private: true,
						default_branch: 'main',
						stargazers_count: 7,
						open_issues_count: 1
					})
				);
			}
			if (url.includes('/actions/runs?branch=main')) {
				if (req.headers['if-none-match'] === '"etag-runs-v1"') {
					res.writeHead(304, { etag: '"etag-runs-v1"' });
					return res.end();
				}
				res.writeHead(200, { 'content-type': 'application/json', etag: '"etag-runs-v1"' });
				return res.end(
					JSON.stringify({
						workflow_runs: [
							{
								id: 401,
								workflow_id: 1,
								name: 'Main Tests',
								event: 'push',
								head_branch: 'main',
								head_repository: { full_name: 'nova/secret-lab' },
								head_sha: 'aaaaaaa000000000000000000000000000000000',
								status: 'completed',
								conclusion: 'failure',
								updated_at: '2026-12-30T01:00:00Z'
							}
						]
					})
				);
			}
			if (url.includes('/stats/commit_activity')) {
				if (state === 'pending') {
					res.writeHead(202, { 'content-type': 'application/json', etag: '"etag-202"' });
					return res.end('{}');
				}
				if (req.headers['if-none-match'] === '"etag-202"') {
					res.writeHead(304, { etag: '"etag-202"' });
					return res.end();
				}
				res.writeHead(200, { 'content-type': 'application/json', etag: '"etag-act-v1"' });
				return res.end(
					JSON.stringify(Array.from({ length: 52 }, () => ({ days: [1, 0, 0, 0, 0, 0, 0] })))
				);
			}
			res.writeHead(200, { 'content-type': 'application/json' });
			res.end(url.includes('/actions/runs') ? '{"workflow_runs":[]}' : '[]');
		});

		try {
			let now = Date.parse('2026-12-30T02:00:00Z');
			const client = createGitHub(
				{ repos: ['nova/secret-lab'], key: 'ghp_secret_123' },
				{ baseUrl: srv.url, now: () => now }
			);

			// 1. Lecture initiale réussie (ETags en cache, main en échec)
			const r1 = await client.read({ repo: 'nova/secret-lab' });
			assert.equal(r1.repos[0].error, null, `HTTP ${failCode} étape 1`);
			assert.equal(r1.repos[0].mainCi, 'fail', `HTTP ${failCode} étape 1 mainCi`);

			// 2. Refus (401 / 403 / 404) après expiration TTL méta (16 min)
			state = 'fail';
			now += 16 * 60_000;
			const r2 = await client.read({ repo: 'nova/secret-lab' });
			assert.ok(r2.repos[0].error !== null, `HTTP ${failCode} étape 2 doit évincer`);

			// 3. Rétablissement après expiration du backoff / TTL (20 min) :
			// ne doit PAS envoyer If-None-Match sans goodData -> redevient lisible et mainCi='fail' dès le 1er essai !
			state = 'ok';
			now += 20 * 60_000;
			const r3 = await client.read({ repo: 'nova/secret-lab' });
			assert.equal(r3.repos[0].error, null, `HTTP ${failCode} rétablissement immédiat attendu`);
			assert.equal(
				r3.repos[0].mainCi,
				'fail',
				`HTTP ${failCode} mainCi doit redevenir fail au rétablissement`
			);
		} finally {
			await srv.close();
		}
	}

	// Cas 202 pending : un ETag renvoyé sur 202 sans goodData ne doit jamais bloquer le retour en 200
	let actState = 'pending';
	const srv202 = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		if (url === '/repos/nova/holo-relay') {
			res.writeHead(200, { 'content-type': 'application/json' });
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 10,
					open_issues_count: 0
				})
			);
		}
		if (url.includes('/stats/commit_activity')) {
			if (actState === 'pending') {
				res.writeHead(202, { 'content-type': 'application/json', etag: '"etag-pending"' });
				return res.end('{}');
			}
			if (req.headers['if-none-match'] === '"etag-pending"') {
				res.writeHead(304, { etag: '"etag-pending"' });
				return res.end();
			}
			res.writeHead(200, { 'content-type': 'application/json', etag: '"etag-act-ok"' });
			return res.end(
				JSON.stringify(Array.from({ length: 52 }, () => ({ days: [1, 1, 0, 0, 0, 0, 0] })))
			);
		}
		res.writeHead(200, { 'content-type': 'application/json' });
		res.end(url.includes('/actions/runs') ? '{"workflow_runs":[]}' : '[]');
	});
	try {
		let now = Date.parse('2026-12-30T02:00:00Z');
		const client = createGitHub(
			{ repos: ['nova/holo-relay'], key: 'ghp_ok' },
			{ baseUrl: srv202.url, now: () => now }
		);
		const p1 = await client.read({ repo: 'nova/holo-relay' });
		assert.equal(p1.repos[0].activity.status, 'pending');
		actState = 'ok';
		now += 3 * 60_000;
		const p2 = await client.read({ repo: 'nova/holo-relay' });
		assert.equal(p2.repos[0].activity.status, 'ok');
	} finally {
		await srv202.close();
	}
});

test('point 14 : workflow encore en cours sur le commit B garde son échec du commit A ; workflow supprimé ne compte pas', () => {
	// 1. Commit A (Tests fail, Lint ok) + Commit B (Lint ok, Tests en cours) -> fail !
	const runningOnB = mapGitHubRuns(
		{
			workflow_runs: [
				{
					id: 21,
					workflow_id: 1,
					name: 'Tests',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/holo-relay' },
					head_sha: 'bbbbbbb000000000000000000000000000000000',
					status: 'in_progress',
					conclusion: null,
					updated_at: '2026-12-30T02:05:00Z'
				},
				{
					id: 20,
					workflow_id: 2,
					name: 'Lint',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/holo-relay' },
					head_sha: 'bbbbbbb000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					updated_at: '2026-12-30T02:04:00Z'
				},
				{
					id: 11,
					workflow_id: 1,
					name: 'Tests',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/holo-relay' },
					head_sha: 'aaaaaaa000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'failure',
					updated_at: '2026-12-30T01:00:00Z'
				},
				{
					id: 10,
					workflow_id: 2,
					name: 'Lint',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/holo-relay' },
					head_sha: 'aaaaaaa000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					updated_at: '2026-12-30T01:00:00Z'
				}
			]
		},
		'nova',
		'holo-relay',
		'main'
	);
	assert.equal(
		mainBranchCi(runningOnB),
		'fail',
		'Tests en cours sur B doit garder son échec de A sans fermer l’alerte'
	);

	// 2. Puis Tests passe au vert sur B -> ok !
	const greenOnB = runningOnB.map((r) =>
		r.id === '21' ? { ...r, status: /** @type {const} */ ('ok') } : r
	);
	assert.equal(mainBranchCi(greenOnB), 'ok');

	// 3. Workflow supprimé (rouge sur A, absent sur B où seul Lint tourne et réussit) -> ok !
	const removedWorkflow = mapGitHubRuns(
		{
			workflow_runs: [
				{
					id: 30,
					workflow_id: 2,
					name: 'Lint',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/holo-relay' },
					head_sha: 'bbbbbbb000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					updated_at: '2026-12-30T02:04:00Z'
				},
				{
					id: 12,
					workflow_id: 99,
					name: 'Legacy Removed',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/holo-relay' },
					head_sha: 'aaaaaaa000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'failure',
					updated_at: '2026-12-30T01:00:00Z'
				}
			]
		},
		'nova',
		'holo-relay',
		'main'
	);
	assert.equal(
		mainBranchCi(removedWorkflow),
		'ok',
		'un workflow supprimé absent du commit récent B ne compte pas'
	);
});

test('lot 4 — point 1 : /releases?per_page=10 (stable + pré-version, pré-versions seules, brouillon seul, liste vide)', async () => {
	// 1. Stable + pré-version plus récente -> retient la stable (prerelease: false)
	const stableAndPre = pickGitHubRelease(
		[
			{
				tag_name: 'v2.5.0-rc.1',
				draft: false,
				prerelease: true,
				published_at: '2026-12-28T10:00:00Z'
			},
			{
				tag_name: 'v2.4.1',
				draft: false,
				prerelease: false,
				published_at: '2026-12-20T10:00:00Z'
			}
		],
		'nova',
		'holo-relay'
	);
	assert.equal(stableAndPre?.tag, 'v2.4.1');
	assert.equal(stableAndPre?.prerelease, false);

	// 2. Pré-versions seules -> retient la plus récente avec prerelease: true
	const preOnly = pickGitHubRelease(
		[
			{
				tag_name: 'v0.9.0-beta.1',
				draft: false,
				prerelease: true,
				published_at: '2026-12-10T10:00:00Z'
			},
			{
				tag_name: 'v0.9.0-beta.2',
				draft: false,
				prerelease: true,
				published_at: '2026-12-25T10:00:00Z'
			},
			{
				tag_name: 'v0.9.0-draft',
				draft: true,
				prerelease: false,
				published_at: '2026-12-29T10:00:00Z'
			}
		],
		'nova',
		'holo-relay'
	);
	assert.equal(preOnly?.tag, 'v0.9.0-beta.2');
	assert.equal(preOnly?.prerelease, true);

	// 3. Brouillon seul -> null (jamais montré, ni dedans ni dehors)
	const draftOnly = pickGitHubRelease(
		[
			{
				tag_name: 'v3.0.0-secret',
				draft: true,
				prerelease: false,
				published_at: '2026-12-29T10:00:00Z'
			}
		],
		'nova',
		'holo-relay'
	);
	assert.equal(draftOnly, null);

	// 4. Liste vide -> null
	assert.equal(pickGitHubRelease([], 'nova', 'holo-relay'), null);

	// 5. Intégration serveur : un seul appel /releases?per_page=10 (jamais /releases/latest), brouillon jamais exposé dehors
	/** @type {string[]} */
	const paths = [];
	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		paths.push(url);
		res.setHeader('content-type', 'application/json');
		if (url === '/repos/nova/pre-app') {
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 14,
					open_issues_count: 0
				})
			);
		}
		if (url === '/repos/nova/pre-app/releases?per_page=10') {
			return res.end(
				JSON.stringify([
					{
						tag_name: 'v1.0.0-draft-internal',
						draft: true,
						prerelease: false,
						published_at: '2026-12-30T10:00:00Z'
					},
					{
						tag_name: 'v0.4.0-rc.2',
						draft: false,
						prerelease: true,
						published_at: '2026-12-27T10:00:00Z'
					}
				])
			);
		}
		res.end(url.includes('/actions/runs') ? '{"workflow_runs":[]}' : '[]');
	});
	try {
		const client = createGitHub({ repos: ['nova/pre-app'] }, { baseUrl: srv.url });
		const data = await client.read();
		assert.equal(paths.filter((u) => u.includes('/releases')).length, 1);
		assert.ok(paths.includes('/repos/nova/pre-app/releases?per_page=10'));
		assert.ok(!paths.some((u) => u.includes('/releases/latest')));
		assert.equal(data.repos[0].release?.tag, 'v0.4.0-rc.2');
		assert.equal(data.repos[0].release?.prerelease, true);
		const outside = screenGitData(data);
		assert.ok(!JSON.stringify(outside).includes('draft-internal'));
		assert.equal(outside?.repos[0].release?.tag, 'v0.4.0-rc.2');
		assert.equal(outside?.repos[0].release?.prerelease, true);
	} finally {
		await srv.close();
	}
});

test('lot 4 — point 2 : actions identiques montrent display_title nettoyé ou repli sur le commit connu par sha', () => {
	const repo = mapGitHubRepo({
		slug: 'nova/img-app',
		meta: { private: false, default_branch: 'main', stargazers_count: 5, open_issues_count: 0 },
		mainRuns: {
			workflow_runs: [
				{
					id: 101,
					workflow_id: 7,
					name: 'Image Docker',
					display_title: 'feat(img):\u0007 ajouter support arm64\navec détails',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/img-app' },
					head_sha: '1111111000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					updated_at: '2026-12-30T10:00:00Z'
				},
				{
					id: 102,
					workflow_id: 7,
					name: 'Image Docker',
					// display_title absent -> doit reprendre le message du commit connu par sha
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/img-app' },
					head_sha: '2222222000000000000000000000000000000000',
					status: 'in_progress',
					conclusion: null,
					updated_at: '2026-12-30T09:50:00Z'
				},
				{
					id: 103,
					workflow_id: 7,
					name: 'Image Docker',
					// display_title répète exactement le nom du workflow -> repli sur le commit connu par sha
					display_title: 'Image Docker',
					event: 'push',
					head_branch: 'main',
					head_repository: { full_name: 'nova/img-app' },
					head_sha: '3333333000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					updated_at: '2026-12-30T09:40:00Z'
				}
			]
		},
		commits: [
			{
				sha: '2222222000000000000000000000000000000000',
				commit: {
					message: 'fix(cache): nettoyer les couches périmées\ncorps',
					author: { date: '2026-12-30T09:50:00Z' }
				},
				author: { login: 'dev' }
			},
			{
				sha: '3333333000000000000000000000000000000000',
				commit: {
					message: 'chore(base): passer sur node 22 alpine',
					author: { date: '2026-12-30T09:40:00Z' }
				},
				author: { login: 'dev' }
			}
		]
	});

	assert.equal(repo.runs.length, 3);
	assert.equal(repo.runs[0].name, 'Image Docker');
	assert.ok(
		!/[\u0000-\u001f\u007f]/.test(repo.runs[0].title ?? ''),
		'caractères de contrôle retirés'
	);
	assert.match(repo.runs[0].title ?? '', /^feat\(img\):\s+ajouter support arm64 avec détails$/);
	assert.equal(repo.runs[0].sha, '1111111');
	assert.equal(repo.runs[1].title, 'fix(cache): nettoyer les couches périmées');
	assert.equal(repo.runs[1].status, 'running');
	assert.equal(repo.runs[2].title, 'chore(base): passer sur node 22 alpine');

	// Point 3 : quand GitHub tronque `display_title` par « … » ou « ... », on reprend le message complet du commit de même sha
	const truncatedRepo = mapGitHubRepo({
		slug: 'acme/app',
		meta: { private: false, default_branch: 'main' },
		mainRuns: {
			workflow_runs: [
				{
					id: 501,
					workflow_id: 1,
					name: 'CI',
					display_title: 'Compose, login, setti…',
					head_branch: 'main',
					head_sha: 'aaaa111000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					updated_at: '2026-12-30T10:00:00Z'
				},
				{
					id: 502,
					workflow_id: 2,
					name: 'Lint',
					display_title: 'feat(auth): support OIDC...',
					head_branch: 'main',
					head_sha: 'bbbb222000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					updated_at: '2026-12-30T09:50:00Z'
				},
				{
					id: 503,
					workflow_id: 3,
					name: 'Build',
					display_title: 'Autre commit inconnu…',
					head_branch: 'main',
					head_sha: 'cccc333000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					updated_at: '2026-12-30T09:40:00Z'
				}
			]
		},
		commits: [
			{
				sha: 'aaaa111000000000000000000000000000000000',
				commit: {
					message: 'Compose, login, settings et import YAML complets',
					author: { date: '2026-12-30T10:00:00Z' }
				},
				author: { login: 'dev' }
			},
			{
				sha: 'bbbb222000000000000000000000000000000000',
				commit: {
					message: 'feat(auth): support OIDC et sessions persistantes',
					author: { date: '2026-12-30T09:50:00Z' }
				},
				author: { login: 'dev' }
			}
		]
	});
	assert.equal(truncatedRepo.runs[0].title, 'Compose, login, settings et import YAML complets');
	assert.equal(truncatedRepo.runs[1].title, 'feat(auth): support OIDC et sessions persistantes');
	assert.equal(truncatedRepo.runs[2].title, 'Autre commit inconnu…');
});

test('lot 4 — point 3 : pied de carte sans jeton dit le rythme réel (FR + EN) et reste nul hors LAN', () => {
	try {
		setLocale('fr-FR');
		assert.equal(anonNoteFor(anonTtlsFor(1).dynamic), 'Sans jeton : relevé toutes les 15 min');
		assert.equal(anonNoteFor(anonTtlsFor(4).dynamic), 'Sans jeton : relevé toutes les 30 min');
		assert.equal(anonNoteFor(anonTtlsFor(8).dynamic), 'Sans jeton : relevé toutes les 1 h 05');
		assert.equal(anonNoteFor(anonTtlsFor(20).dynamic), 'Sans jeton : relevé toutes les 3 h 15');

		setLocale('en-GB');
		assert.equal(anonNoteFor(anonTtlsFor(1).dynamic), 'No token: polled every 15 min');
		assert.equal(anonNoteFor(anonTtlsFor(4).dynamic), 'No token: polled every 30 min');
		assert.equal(anonNoteFor(anonTtlsFor(8).dynamic), 'No token: polled every 1 h 05');
		assert.equal(anonNoteFor(anonTtlsFor(20).dynamic), 'No token: polled every 3 h 15');
	} finally {
		setLocale('fr-FR');
	}
	const out = screenGitData({
		source: 'github',
		provider: 'github',
		authenticated: false,
		note: 'Sans jeton : relevé toutes les 15 min',
		repos: [],
		summary: { total: 0, failCount: 0, reviewCount: 0, conflictCount: 0 }
	});
	assert.equal(out?.note, null);
});

test('lot 5 — comptage sur 1 h (1, 2, 6, 7, 8, 20 dépôts), activité étalée, 5 PR récentes et budget sans jeton', async () => {
	/** @type {string[]} */
	let hits = [];
	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		hits.push(url);
		res.setHeader('content-type', 'application/json');
		if (/^\/repos\/[^/]+\/[^/?]+$/.test(url)) {
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 10,
					open_issues_count: 8
				})
			);
		}
		if (url.includes('/releases')) return res.end('[]');
		if (url.includes('/actions/runs')) return res.end(JSON.stringify({ workflow_runs: [] }));
		if (url.includes('/pulls?')) {
			// 8 PR ouvertes d'âges différents : seules les 5 plus récemment mises à jour doivent être détaillées.
			return res.end(
				JSON.stringify(
					Array.from({ length: 8 }, (_, idx) => ({
						number: 10 + idx,
						title: `PR #${10 + idx}`,
						draft: false,
						user: { login: 'dev' },
						created_at: `2026-12-0${idx + 1}T10:00:00Z`,
						updated_at: `2026-12-${String(10 + idx).padStart(2, '0')}T10:00:00Z`,
						head: { sha: `abcdef${idx}000000000000000000000000000000000` },
						requested_reviewers: []
					}))
				)
			);
		}
		if (/\/pulls\/\d+$/.test(url)) {
			return res.end(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }));
		}
		if (url.includes('/commits')) {
			return res.end(
				JSON.stringify([
					{
						sha: '1111111000000000000000000000000000000000',
						commit: { message: 'fix: ok', author: { date: '2026-12-30T10:00:00Z' } },
						author: { login: 'dev' }
					}
				])
			);
		}
		if (url.includes('/stats/commit_activity')) {
			return res.end(
				JSON.stringify(
					Array.from({ length: 52 }, (_, w) => ({
						week: 1700000000 + w * 604800,
						total: 7,
						days: [1, 1, 1, 1, 1, 1, 1]
					}))
				)
			);
		}
		if (url.includes('/traffic/views'))
			return res.end(JSON.stringify({ count: 10, uniques: 5, views: [] }));
		if (url.includes('/traffic/clones'))
			return res.end(JSON.stringify({ count: 2, uniques: 1, clones: [] }));
		if (url.includes('/traffic/popular/')) return res.end('[]');
		res.end('{}');
	});

	try {
		for (const count of [1, 2, 6, 7, 8, 20]) {
			const repos = Array.from({ length: count }, (_, i) => `nova/repo-${i + 1}`);

			// 1) AVEC JETON : vue d'ensemble + activité étalée + 1 dépôt ouvert, relevés toutes les 60 s sur 1 h
			hits = [];
			let now = 1_700_000_000_000;
			const auth = createGitHub(
				{ repos, key: 'ghp_secret_lot5' },
				{ baseUrl: srv.url, now: () => now }
			);

			// Démarrage t = 0 en vue d'ensemble : pas de rafale d'activité (<= 2) et 0 détail PR/trafic si >= 2 dépôts
			await auth.read({ overview: count >= 2, overviewActivity: true });
			const startActs = hits.filter((u) => u.includes('/stats/commit_activity')).length;
			assert.ok(
				startActs <= 2,
				`avec jeton (${count} dépôts), aucune rafale d’activité au démarrage (obtenu ${startActs})`
			);
			if (count >= 2) {
				assert.equal(
					hits.filter((u) => u.includes('/traffic/') || u.includes('head_sha=')).length,
					0,
					`avec jeton (${count} dépôts), aucun trafic ni actions par PR avant ouverture d’un dépôt`
				);
				assert.ok(
					hits.filter((u) => /\/pulls\/\d+$/.test(u)).length <= 12,
					`avec jeton (${count} dépôts), lecture /pulls/{n} étalée au démarrage (<= 4 dépôts × 3 PR)`
				);
			}

			// Simule 1 h entière (relevé toutes les 60 s) + ouverture du 1er dépôt à t = 5, 25 et 45 min
			for (let m = 1; m < 60; m += 1) {
				now += 60_000;
				await auth.read({ overview: count >= 2, overviewActivity: true });
				if (m === 5 || m === 25 || m === 45) {
					await auth.read({ repo: repos[0], overview: false, overviewActivity: false });
				}
			}
			const authTotal = hits.length;
			assert.ok(
				authTotal < 2000,
				`avec jeton, ${count} dépôts sur 1 h doivent rester < 2 000 appels (obtenu ${authTotal})`
			);
			// Chaque dépôt lit son activité au plus 1 fois par heure
			const actPerRepo = new Map();
			for (const u of hits) {
				const m = u.match(/^\/repos\/([^/]+\/[^/]+)\/stats\/commit_activity$/);
				if (m) actPerRepo.set(m[1], (actPerRepo.get(m[1]) ?? 0) + 1);
			}
			for (const [slug, n] of actPerRepo) {
				assert.equal(n, 1, `${slug} : /stats/commit_activity doit être lu 1×/h max (obtenu ${n})`);
			}
			// Détail PR : 5 plus récentes (#13..#17) sur le dépôt ouvert (repos[0]), 3 plus récentes (#15..#17)
			// en vue d'ensemble (conflits seuls, jamais les actions par PR sur les autres dépôts).
			const prDetailNums = new Set(
				hits
					.map((u) => u.match(/^\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)$/))
					.filter(Boolean)
					.map((m) => `${m?.[1]}#${m?.[2]}`)
			);
			for (const entry of prDetailNums) {
				const [slug, rawNum] = entry.split('#');
				const num = Number(rawNum);
				if (slug === repos[0]) {
					assert.ok(
						num >= 13 && num <= 17,
						`dépôt ouvert : 5 PR récentes (#13..#17) lues (vu #${num})`
					);
				} else {
					assert.ok(
						num >= 15 && num <= 17,
						`vue d’ensemble (${slug}) : 3 PR récentes (#15..#17) seulement (vu #${num})`
					);
				}
			}
			const prActionsOtherRepos = hits.filter(
				(u) => u.includes('head_sha=') && !u.startsWith(`/repos/${repos[0]}/`)
			);
			assert.equal(
				prActionsOtherRepos.length,
				0,
				'aucune lecture /actions/runs?head_sha= hors dépôt ouvert'
			);

			// 2) SANS JETON : <= 48 req/h activité comprise, et commits/main jamais sacrifiés si budget serré
			hits = [];
			now = 1_700_000_000_000;
			const anon = createGitHub({ repos }, { baseUrl: srv.url, now: () => now });
			let lastData = await anon.read({ overview: count >= 2, overviewActivity: true });
			for (let m = 1; m < 60; m += 1) {
				now += 60_000;
				lastData = await anon.read({ overview: count >= 2, overviewActivity: true });
			}
			assert.ok(
				hits.length <= 48,
				`sans jeton, ${count} dépôts sur 1 h doivent rester <= 48 appels activité comprise (obtenu ${hits.length})`
			);
			assert.ok(lastData.repos[0].commits.length > 0, `sans jeton (${count}), commits préservés`);
			if (count === 20) {
				const anyBudgetAct = lastData.repos.some((r) => r.activity.status === 'budget');
				assert.ok(
					anyBudgetAct ||
						(lastData.note ?? '').includes('48') ||
						(lastData.note ?? '').includes('50'),
					'avec 20 dépôts sans jeton, mention du budget ou activité mise de côté attendue'
				);
			}
		}
	} finally {
		await srv.close();
	}
});

test('lot 5 — hors LAN : réponses strictement identiques avec/sans dépôts privés, 0 lecture de plus sur les privés et secret absent', async () => {
	const TOKEN = 'github_pat_LOT5_STRICT_OUTSIDE_991122';
	/** @type {string[]} */
	const hitsA = [];
	/** @type {string[]} */
	const hitsB = [];
	const makeHandler =
		(/** @type {string[]} */ log) => (/** @type {any} */ req, /** @type {any} */ res) => {
			const url = req.url ?? '/';
			log.push(url);
			res.setHeader('content-type', 'application/json');
			const isPriv = url.includes('/priv-');
			if (/^\/repos\/[^/]+\/[^/?]+$/.test(url)) {
				return res.end(
					JSON.stringify({
						private: isPriv,
						default_branch: 'main',
						stargazers_count: 42,
						open_issues_count: 3
					})
				);
			}
			if (url.includes('/releases')) {
				return res.end(
					JSON.stringify([{ tag_name: 'v1.2.0', published_at: '2026-12-20T10:00:00Z' }])
				);
			}
			if (url.includes('/actions/runs')) {
				return res.end(
					JSON.stringify({
						workflow_runs: [
							{
								id: 1001,
								workflow_id: 1,
								name: 'CI',
								head_branch: 'main',
								head_sha: 'aaaa111000000000000000000000000000000000',
								status: 'completed',
								conclusion: 'success',
								run_started_at: '2026-12-29T10:00:00Z',
								updated_at: '2026-12-29T10:01:00Z'
							}
						]
					})
				);
			}
			if (url.includes('/pulls')) return res.end('[]');
			if (url.includes('/commits')) {
				return res.end(
					JSON.stringify([
						{
							sha: 'aaaa111000000000000000000000000000000000',
							commit: { message: 'chore: public commit', author: { date: '2026-12-29T10:00:00Z' } },
							author: { login: 'dev' }
						}
					])
				);
			}
			if (url.includes('/stats/commit_activity')) {
				return res.end(
					JSON.stringify(
						Array.from({ length: 52 }, (_, w) => ({
							week: 1700000000 + w * 604800,
							total: 7,
							days: [1, 1, 1, 1, 1, 1, 1]
						}))
					)
				);
			}
			res.end('{}');
		};

	const srvA = await startFakeGitHub(makeHandler(hitsA));
	const srvB = await startFakeGitHub(makeHandler(hitsB));
	try {
		let now = 1_700_000_000_000;
		const pubOnly = ['nova/pub-1', 'nova/pub-2'];
		const withPriv = [
			'nova/priv-1',
			'nova/pub-1',
			'nova/priv-2',
			'nova/pub-2',
			'nova/priv-3',
			'nova/priv-4',
			'nova/priv-5'
		];
		const readerA = createGitHub(
			{ repos: pubOnly, key: TOKEN },
			{ baseUrl: srvA.url, now: () => now }
		);
		const readerB = createGitHub(
			{ repos: withPriv, key: TOKEN },
			{ baseUrl: srvB.url, now: () => now }
		);

		// 1. Premier chargement LAN de readerB (connaît désormais les privés), puis visite extérieure sur A et B
		await readerB.read({ overview: true, overviewActivity: false });
		const hitsBeforeOutside = hitsB.length;

		now += 6 * 60_000; // dépasse le TTL dynamic (5 min)
		const outA = await readerA.read({ outside: true, overview: true, overviewActivity: true });
		const outB = await readerB.read({ outside: true, overview: true, overviewActivity: true });

		assert.deepEqual(
			outB,
			outA,
			'hors LAN, la réponse avec dépôts privés configurés doit être strictement identique à la réponse sans dépôts privés'
		);
		assert.equal(outB.repos.length, 2);
		assert.ok(outB.repos.every((r) => r.traffic === null && r.activity.status === 'ok'));
		assert.ok(!JSON.stringify(outB).includes('priv-'));
		assert.ok(!JSON.stringify(outB).includes(TOKEN));

		// 2. La visite extérieure ne déclenche AUCUNE lecture supplémentaire sur aucun dépôt privé
		const outsideHitsB = hitsB.slice(hitsBeforeOutside);
		assert.equal(
			outsideHitsB.filter((u) => u.includes('/priv-')).length,
			0,
			`une visite extérieure ne doit déclencher 0 appel sur un dépôt privé (vu : ${outsideHitsB.filter((u) => u.includes('/priv-')).join(', ')})`
		);
		assert.equal(
			outsideHitsB.filter((u) => u.includes('/traffic/')).length,
			0,
			'aucun appel /traffic/ hors LAN'
		);
	} finally {
		await srvA.close();
		await srvB.close();
	}
});

test('défaut 2 : conflits visibles en vue d’ensemble sur 20 dépôts (3 PR/dépôt, 15 min, < 2 000 req/h) et conflictsUnchecked', async () => {
	/** @type {string[]} */
	const hits = [];
	const srv = await startFakeGitHub((req, res) => {
		const url = req.url ?? '/';
		hits.push(url);
		res.setHeader('content-type', 'application/json');
		if (/^\/repos\/[^/]+\/[^/?]+$/.test(url)) {
			return res.end(
				JSON.stringify({
					private: false,
					default_branch: 'main',
					stargazers_count: 5,
					open_issues_count: 4
				})
			);
		}
		if (url.includes('/releases')) return res.end('[]');
		if (url.includes('/actions/runs')) return res.end(JSON.stringify({ workflow_runs: [] }));
		if (url.includes('/commits')) {
			return res.end(
				JSON.stringify([
					{
						sha: '1111111000000000000000000000000000000000',
						commit: { message: 'fix: base', author: { date: '2026-12-30T10:00:00Z' } },
						author: { login: 'dev' }
					}
				])
			);
		}
		if (url.includes('/pulls?')) {
			// 4 PR ouvertes par dépôt : les 3 plus récentes (#12..#14) vérifiées en vue d'ensemble, #11 non vérifiée.
			return res.end(
				JSON.stringify(
					[11, 12, 13, 14].map((num) => ({
						number: num,
						title: `PR #${num}`,
						draft: false,
						user: { login: 'dev' },
						created_at: `2026-12-0${num - 10}T10:00:00Z`,
						updated_at: `2026-12-${num}T10:00:00Z`,
						head: { sha: `aaaa${num}0000000000000000000000000000000000` },
						requested_reviewers: []
					}))
				)
			);
		}
		if (/\/pulls\/14$/.test(url)) {
			return res.end(JSON.stringify({ mergeable: false, mergeable_state: 'dirty' }));
		}
		if (/\/pulls\/\d+$/.test(url)) {
			return res.end(JSON.stringify({ mergeable: true, mergeable_state: 'clean' }));
		}
		if (url.includes('/stats/commit_activity')) return res.end('[]');
		res.end('{}');
	});

	try {
		const repos = Array.from({ length: 20 }, (_, i) => `nova/conf-${i + 1}`);
		let now = 1_700_000_000_000;
		const auth = createGitHub(
			{ repos, key: 'ghp_conflict_test' },
			{ baseUrl: srv.url, now: () => now }
		);

		// 5 lots étalés de 4 dépôts (toutes les 5 s) -> 20 conflits vus sans jamais ouvrir un dépôt
		let data = await auth.read({ overview: true, overviewActivity: false });
		assert.equal(data.summary.conflictCount, 4, 'premier lot étalé : 4 dépôts vérifiés');
		for (let step = 0; step < 5; step += 1) {
			now += 5_000;
			data = await auth.read({ overview: true, overviewActivity: false });
		}
		assert.equal(
			data.summary.conflictCount,
			20,
			'les 20 dépôts en conflit sont vus en vue d’ensemble'
		);
		assert.equal(
			data.repos[0].conflictsUnchecked,
			1,
			'4 PR ouvertes - 3 vérifiées = 1 PR non vérifiée'
		);
		assert.equal(
			hits.filter((u) => u.includes('head_sha=')).length,
			0,
			'aucun appel actions/runs?head_sha= en vue d’ensemble'
		);

		// Sans jeton : 0 appel /pulls/{n}, conflictsUnchecked === prCount (4)
		const anon = createGitHub({ repos: [repos[0]] }, { baseUrl: srv.url, now: () => now });
		const anonData = await anon.read({ overview: true, overviewActivity: false });
		assert.equal(anonData.repos[0].conflictCount, 0);
		assert.equal(anonData.repos[0].conflictsUnchecked, 4);

		// Défaut 5 : avec jeton, 6 dépôts chargent leur activité par lots de 2 toutes les 4 s (8 s au total)
		const repos6 = repos.slice(0, 6);
		let t0 = 1_700_000_000_000;
		const fast = createGitHub(
			{ repos: repos6, key: 'ghp_fast_act' },
			{ baseUrl: srv.url, now: () => t0 }
		);
		let r1 = await fast.read({ overview: true, overviewActivity: true });
		assert.equal(r1.repos.filter((r) => r.activity.status !== 'unloaded').length, 2);
		t0 += 4_000;
		let r2 = await fast.read({ overview: true, overviewActivity: true });
		assert.equal(r2.repos.filter((r) => r.activity.status !== 'unloaded').length, 4);
		t0 += 4_000;
		let r3 = await fast.read({ overview: true, overviewActivity: true });
		assert.equal(r3.repos.filter((r) => r.activity.status !== 'unloaded').length, 6);
	} finally {
		await srv.close();
	}
});
