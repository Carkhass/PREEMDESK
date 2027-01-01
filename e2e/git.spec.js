import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stringify } from 'yaml';

/**
 * Parcours E2E complets de la carte Git (GitHub seul) sur un faux serveur GitHub local
 * (ports strictement dans 36500-36900, zéro appel réseau externe).
 */
test.skip(!!process.env.E2E_BASE_URL, 'demande son propre serveur isolé avec faux GitHub local');

const TOKEN_MARKER = 'github_pat_E2E_SECRET_NEVER_LEAK_773311';

/**
 * Réserve un port libre dans la plage 36600-36850 sur 127.0.0.1.
 * @param {number} start
 * @returns {Promise<number>}
 */
async function freePort(start) {
	for (let port = start; port <= 36880; port += 1) {
		const ok = await new Promise((resolve) => {
			const probe = createServer();
			probe.once('error', () => resolve(false));
			probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
		});
		if (ok) return port;
	}
	throw new Error('Aucun port libre dans 36600-36880');
}

/** Construit 52 semaines de stats GitHub déterministes. */
function makeWeeks52(seed = 1) {
	return Array.from({ length: 52 }, (_, w) => {
		const wave = (w * 3 + seed * 5) % 7 === 0 ? 0 : (w * 5 + seed * 2) % 4;
		const days = Array.from({ length: 7 }, (_, d) =>
			wave === 0 ? 0 : (w + d + seed) % 3 === 0 ? wave + 1 : Math.max(0, wave - 1)
		);
		return {
			week: 1700000000 + w * 604800,
			total: days.reduce((s, n) => s + n, 0),
			days
		};
	});
}

/** Construit 14 jours de trafic vues/clones. */
function makeTrafficDays(baseViews = 120) {
	const now = Date.now();
	const views = Array.from({ length: 14 }, (_, i) => {
		const d = new Date(now - (13 - i) * 86_400_000).toISOString().slice(0, 10) + 'T00:00:00Z';
		const count = baseViews + ((i * 23) % 90);
		return { timestamp: d, count, uniques: Math.round(count * 0.35) };
	});
	const clones = views.map((v, i) => ({
		timestamp: v.timestamp,
		count: 8 + (i % 7),
		uniques: 4 + (i % 4)
	}));
	return {
		views: {
			count: views.reduce((s, d) => s + d.count, 0),
			uniques: views.reduce((s, d) => s + d.uniques, 0),
			views
		},
		clones: {
			count: clones.reduce((s, d) => s + d.count, 0),
			uniques: clones.reduce((s, d) => s + d.uniques, 0),
			clones
		},
		referrers: [
			{ referrer: 'github.com', count: 510, uniques: 204 },
			{ referrer: 'news.ycombinator.com', count: 312, uniques: 142 },
			{ referrer: 'reddit.com', count: 148, uniques: 72 }
		],
		paths: [
			{ path: '/nova/holo-relay', count: 720, uniques: 310 },
			{ path: '/nova/holo-relay/releases', count: 245, uniques: 112 }
		]
	};
}

/**
 * Définition d'un jeu complet de dépôts factices servi par le faux GitHub local.
 * @param {{ mainFail?: boolean, holoConflict?: boolean }} state
 */
function buildCatalog(state) {
	const now = Date.now();
	const iso = (/** @type {number} */ msAgo) => new Date(now - msAgo).toISOString();
	const min = 60_000;
	const hr = 3_600_000;
	const day = 86_400_000;

	/** @type {Record<string, any>} */
	const catalog = {
		'nova/holo-relay': {
			meta: {
				private: false,
				default_branch: 'main',
				stargazers_count: 418,
				open_issues_count: 17
			},
			release: { tag_name: 'v2.4.1', published_at: iso(9 * day) },
			runs: [
				{
					id: 9101,
					name: 'CI // Build & Tests',
					head_branch: 'main',
					head_sha: '8f3c2a1000000000000000000000000000000000',
					status: 'completed',
					conclusion: state.mainFail ? 'failure' : 'success',
					run_started_at: iso(18 * min),
					updated_at: iso(14 * min)
				},
				{
					id: 9102,
					name: 'Lint & Audit',
					head_branch: 'feat/chacha20',
					head_sha: '9b20d11000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'failure',
					run_started_at: iso(2 * hr + 2 * min),
					updated_at: iso(2 * hr)
				},
				{
					id: 9103,
					name: 'Release Docker',
					head_branch: 'main',
					head_sha: '3a7e410000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					run_started_at: iso(1 * day + 4 * min),
					updated_at: iso(1 * day)
				}
			],
			pulls: [
				{
					number: 139,
					title: 'Chiffrement ChaCha20 pour les flux UDP',
					draft: false,
					user: { login: 'm.sora' },
					created_at: iso(1 * day),
					head: { sha: '9b20d11000000000000000000000000000000000' },
					requested_reviewers: []
				},
				{
					number: 142,
					title: 'Pool de connexions WebSocket persistant',
					draft: false,
					user: { login: 'k.valen' },
					created_at: iso(4 * hr),
					head: { sha: '4d91e0b000000000000000000000000000000000' },
					requested_reviewers: [{ login: 'reviewer' }]
				},
				{
					number: 136,
					title: 'Exporter les métriques en OpenTelemetry',
					draft: true,
					user: { login: 'r.chen' },
					created_at: iso(3 * day),
					head: { sha: '5c81f22000000000000000000000000000000000' },
					requested_reviewers: []
				}
			],
			prDetails: {
				139:
					state.holoConflict === false
						? { mergeable: true, mergeable_state: 'clean', checkConclusion: 'success' }
						: { mergeable: false, mergeable_state: 'dirty', checkConclusion: 'failure' },
				142: { mergeable: true, mergeable_state: 'clean', checkConclusion: 'success' },
				136: { mergeable: true, mergeable_state: 'clean', checkConclusion: 'success' }
			},
			commits: [
				{
					sha: '8f3c2a1000000000000000000000000000000000',
					commit: {
						message: 'fix(relay): corriger le dépassement de tampon sur trame tronquée',
						author: { date: iso(14 * min) }
					},
					author: { login: 'k.valen' }
				},
				{
					sha: '3a7e410000000000000000000000000000000000',
					commit: {
						message: 'perf(ring): préallouer les blocs de 64 Ko au démarrage',
						author: { date: iso(1 * day) }
					},
					author: { login: 'm.sora' }
				},
				{
					sha: '7c21f9e000000000000000000000000000000000',
					commit: {
						message: 'docs(install): exemple systemd avec redémarrage doux',
						author: { date: iso(2 * day) }
					},
					author: { login: 'r.chen' }
				},
				{
					sha: '1d08b55000000000000000000000000000000000',
					commit: {
						message: 'chore(deps): monter libtls en 1.8.4',
						author: { date: iso(4 * day) }
					},
					author: { login: 'k.valen' }
				}
			],
			traffic: makeTrafficDays(130)
		},
		'nova/pulse-agent': {
			meta: { private: false, default_branch: 'main', stargazers_count: 184, open_issues_count: 7 },
			release: { tag_name: 'v1.9.0', published_at: iso(16 * day) },
			runs: [
				{
					id: 8201,
					name: 'CI // Go Test',
					head_branch: 'main',
					head_sha: '5e12b8c000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					run_started_at: iso(3 * hr + 2 * min),
					updated_at: iso(3 * hr)
				}
			],
			pulls: [
				{
					number: 44,
					title: 'Lecture SMART NVMe sans privilège root',
					draft: false,
					user: { login: 'm.sora' },
					created_at: iso(5 * hr),
					head: { sha: 'a904f22000000000000000000000000000000000' },
					requested_reviewers: [{ login: 'reviewer' }]
				}
			],
			prDetails: {
				44: { mergeable: true, mergeable_state: 'clean', checkConclusion: 'success' }
			},
			commits: [
				{
					sha: '5e12b8c000000000000000000000000000000000',
					commit: {
						message: 'feat(sensors): lecture température GPU Intel Arc',
						author: { date: iso(3 * hr) }
					},
					author: { login: 'k.valen' }
				}
			],
			traffic: makeTrafficDays(55)
		},
		'kestrel/net-probe': {
			meta: { private: false, default_branch: 'main', stargazers_count: 62, open_issues_count: 3 },
			release: { tag_name: 'v0.8.2', published_at: iso(24 * day) },
			runs: [
				{
					id: 7301,
					name: 'CI // Rust Check',
					head_branch: 'main',
					head_sha: 'b44c910000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					run_started_at: iso(2 * day + 2 * min),
					updated_at: iso(2 * day)
				}
			],
			pulls: [],
			prDetails: {},
			commits: [
				{
					sha: 'b44c910000000000000000000000000000000000',
					commit: {
						message: 'perf(icmp): réduire la gigue de mesure sur IPv6',
						author: { date: iso(2 * day) }
					},
					author: { login: 'a.kestrel' }
				}
			],
			trafficForbidden: true
		},
		'orbital/synth-themes': {
			meta: { private: false, default_branch: 'main', stargazers_count: 95, open_issues_count: 2 },
			release: { tag_name: 'v1.3.0', published_at: iso(74 * day) },
			runs: [
				{
					id: 6401,
					name: 'CSS Lint',
					head_branch: 'main',
					head_sha: '91de3f0000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					run_started_at: iso(74 * day + 1 * min),
					updated_at: iso(74 * day)
				}
			],
			pulls: [],
			prDetails: {},
			commits: [
				{
					sha: '91de3f0000000000000000000000000000000000',
					commit: {
						message: 'style(palette): ajuster le contraste ambre OLED',
						author: { date: iso(74 * day) }
					},
					author: { login: 'l.orb' }
				}
			],
			traffic: makeTrafficDays(18)
		},
		// Dépôt réaliste utilisateur : 0 PR, 10 actions, 15 commits
		'nova/user-real': {
			meta: { private: false, default_branch: 'main', stargazers_count: 14, open_issues_count: 2 },
			release: { tag_name: 'v1.8.0', published_at: iso(4 * day) },
			runs: Array.from({ length: 10 }, (_, i) => ({
				id: 8800 + i,
				name: i % 2 === 0 ? 'CI // Build & Tests' : 'Lint & Vérification',
				display_title: `corriger le dépassement de tampon réseau sur trame longue #${i + 1}`,
				head_branch: 'main',
				head_sha: `${(0xa10000 + i).toString(16)}0000000000000000000000000000000000`,
				status: 'completed',
				conclusion: 'success',
				run_started_at: iso((i + 1) * 3 * hr + 2 * min),
				updated_at: iso((i + 1) * 3 * hr)
			})),
			pulls: [],
			prDetails: {},
			commits: Array.from({ length: 15 }, (_, i) => ({
				sha: `${(0xa10000 + i).toString(16)}0000000000000000000000000000000000`,
				commit: {
					message: `fix(core): corriger le dépassement de tampon sur trame tronquée lot ${i + 1}`,
					author: { date: iso((i + 1) * 2 * hr) }
				},
				author: { login: i % 2 === 0 ? 'm.sora' : 'k.valen' }
			})),
			traffic: makeTrafficDays(42)
		},
		// Dépôt minimal : 1 PR, 1 action, 1 commit
		'nova/tiny-one': {
			meta: { private: false, default_branch: 'main', stargazers_count: 5, open_issues_count: 1 },
			release: { tag_name: 'v0.1.0', published_at: iso(12 * day) },
			runs: [
				{
					id: 8901,
					name: 'CI // Quick',
					head_branch: 'main',
					head_sha: 'c0ffee1000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'success',
					run_started_at: iso(6 * hr + 1 * min),
					updated_at: iso(6 * hr)
				}
			],
			pulls: [
				{
					number: 1,
					title: 'Initialiser la documentation de démarrage rapide',
					draft: false,
					user: { login: 'a.kestrel' },
					created_at: iso(2 * day),
					head: { sha: 'c0ffee2000000000000000000000000000000000' },
					requested_reviewers: []
				}
			],
			prDetails: {
				1: { mergeable: true, mergeable_state: 'clean', checkConclusion: 'success' }
			},
			commits: [
				{
					sha: 'c0ffee1000000000000000000000000000000000',
					commit: {
						message: 'feat(init): mise en place du dépôt minimal de démonstration',
						author: { date: iso(6 * hr) }
					},
					author: { login: 'a.kestrel' }
				}
			],
			traffic: makeTrafficDays(8)
		},
		// Dépôt privé (doit disparaître hors LAN sur TOUS les chemins)
		'nova/secret-vault': {
			meta: { private: true, default_branch: 'main', stargazers_count: 2, open_issues_count: 1 },
			release: null,
			runs: [
				{
					id: 9901,
					name: 'Secret Build',
					head_branch: 'main',
					head_sha: 'aaaaaaa000000000000000000000000000000000',
					status: 'completed',
					conclusion: 'failure',
					run_started_at: iso(10 * min),
					updated_at: iso(8 * min)
				}
			],
			pulls: [],
			prDetails: {},
			commits: [
				{
					sha: 'aaaaaaa000000000000000000000000000000000',
					commit: { message: 'secret internal change', author: { date: iso(8 * min) } },
					author: { login: 'internal' }
				}
			],
			traffic: makeTrafficDays(10)
		},
		// Dépôt à visibilité inconnue (`private` absent → fail-closed : traité comme privé)
		'nova/unknown-vis': {
			meta: { default_branch: 'main', stargazers_count: 1, open_issues_count: 0 },
			release: null,
			runs: [],
			pulls: [],
			prDetails: {},
			commits: [
				{
					sha: 'bbbbbbb000000000000000000000000000000000',
					commit: { message: 'unknown visibility commit', author: { date: iso(1 * hr) } },
					author: { login: 'internal' }
				}
			],
			traffic: makeTrafficDays(5)
		}
	};

	// Dépôts supplémentaires pour les essais 8 dépôts (mixte + 8 dépôts TOUS à traiter)
	const extraActions = [
		['nova/edge-proxy', 'fail', false, false],
		['nova/mesh-dns', 'fail', false, true],
		['kestrel/log-sink', 'ok', true, false],
		['kestrel/cert-watch', 'ok', true, true],
		['orbital/frame-ui', 'ok', false, true],
		['orbital/cron-guard', 'fail', true, true],
		['nova/backup-kit', 'ok', false, false],
		['kestrel/wake-lan', 'ok', false, false]
	];
	extraActions.forEach(([slug, ci, hasConflict, hasReview], idx) => {
		const id = /** @type {string} */ (slug);
		const sha = `c0ffee${idx}000000000000000000000000000000000`;
		catalog[id] = {
			meta: {
				private: false,
				default_branch: 'main',
				stargazers_count: 20 + idx * 5,
				open_issues_count: 2
			},
			release: null,
			runs: [
				{
					id: 5000 + idx,
					name: 'CI // Check',
					head_branch: 'main',
					head_sha: sha,
					status: 'completed',
					conclusion: ci === 'fail' ? 'failure' : 'success',
					run_started_at: iso((idx + 2) * hr),
					updated_at: iso((idx + 1) * hr)
				}
			],
			pulls:
				hasConflict || hasReview
					? [
							{
								number: 10 + idx,
								title: `Modification importante #${idx + 1}`,
								draft: false,
								user: { login: 'dev' },
								created_at: iso(3 * hr),
								head: { sha },
								requested_reviewers: hasReview ? [{ login: 'reviewer' }] : []
							}
						]
					: [],
			prDetails:
				hasConflict || hasReview
					? {
							[10 + idx]: {
								mergeable: !hasConflict,
								mergeable_state: hasConflict ? 'dirty' : 'clean',
								checkConclusion: hasConflict ? 'failure' : 'success'
							}
						}
					: {},
			commits: [
				{
					sha,
					commit: {
						message: `fix(mod-${idx}): ajustement critique sur le chemin principal`,
						author: { date: iso((idx + 1) * hr) }
					},
					author: { login: 'dev' }
				}
			],
			traffic: makeTrafficDays(25)
		};
	});

	// Cas réel (lot 4) : 1 dépôt, sans jeton, 10 actions « Image Docker », 0 PR, pré-versions seules + brouillon ignoré
	const preDockTitles = [
		'chore(docker): reconstruire image alpine 3.21',
		'fix(proxy): corriger la réutilisation des sockets TLS',
		'feat(cli): ajouter l’option --quiet pour cron',
		'perf(cache): réduire l’empreinte mémoire du tampon',
		'test(e2e): couvrir le redémarrage gracieux',
		'docs(compose): clarifier les volumes en lecture seule',
		'fix(health): vérifier le port interne avant READY',
		'chore(deps): mettre à jour ca-certificates',
		'feat(metrics): exposer le compteur de requêtes',
		'refactor(init): simplifier le script d’entrée'
	];
	// Une version et des compteurs longs, avec une PR : ce que la ligne de version a de plus large à montrer.
	catalog['nova/version-longue'] = {
		...catalog['nova/user-real'],
		meta: {
			private: false,
			default_branch: 'main',
			stargazers_count: 41870,
			open_issues_count: 12345
		},
		release: {
			tag_name: 'release-2027.01.01-beta.12+build.20270101',
			prerelease: true,
			published_at: iso(4 * day)
		},
		pulls: [
			{
				number: 12,
				title: 'feat: carte GitHub en deux colonnes',
				draft: false,
				updated_at: iso(hr),
				created_at: iso(day),
				head: { sha: 'f'.repeat(40), ref: 'colonnes' },
				base: { ref: 'main' },
				user: { login: 'nova' },
				requested_reviewers: [],
				labels: []
			}
		]
	};

	catalog['nova/pre-dock'] = {
		meta: { private: false, default_branch: 'main', stargazers_count: 87, open_issues_count: 3 },
		release: [
			{
				tag_name: 'v1.0.0-draft-secret',
				draft: true,
				prerelease: false,
				published_at: iso(1 * hr)
			},
			{
				tag_name: 'v0.9.0-rc.2',
				draft: false,
				prerelease: true,
				published_at: iso(2 * day)
			},
			{
				tag_name: 'v0.9.0-rc.1',
				draft: false,
				prerelease: true,
				published_at: iso(8 * day)
			}
		],
		runs: preDockTitles.map((title, i) => ({
			id: 7100 + i,
			workflow_id: 77,
			name: 'Image Docker',
			display_title: i === 2 ? '' : title,
			head_branch: 'main',
			head_sha: `d0c4${String(i).padStart(3, '0')}000000000000000000000000000000000`,
			status: i === 0 ? 'in_progress' : 'completed',
			conclusion: i === 0 ? null : 'success',
			run_started_at: iso((i + 1) * hr + 3 * min),
			updated_at: iso((i + 1) * hr)
		})),
		pulls: [],
		prDetails: {},
		commits: Array.from({ length: 15 }, (_, i) => ({
			sha: `d0c4${String(i).padStart(3, '0')}000000000000000000000000000000000`,
			commit: {
				message: preDockTitles[i] ?? `chore(repo): maintenance interne #${i + 1}`,
				author: { date: iso((i + 1) * hr) }
			},
			author: { login: i % 2 === 0 ? 'm.vega' : 'a.kerr' }
		})),
		trafficForbidden: true
	};

	// Dépôt 5 PR pour la matrice 500/700/940/1300 px (point 6)
	catalog['nova/five-prs'] = {
		meta: { private: false, default_branch: 'main', stargazers_count: 210, open_issues_count: 9 },
		release: [
			{
				tag_name: 'v3.1.0',
				draft: false,
				prerelease: false,
				published_at: iso(5 * day)
			}
		],
		runs: preDockTitles.map((title, i) => ({
			id: 7200 + i,
			workflow_id: 88,
			name: i % 2 === 0 ? 'CI // Tests' : 'Image Docker',
			display_title: title,
			head_branch: 'main',
			head_sha: `f1fe${String(i).padStart(3, '0')}000000000000000000000000000000000`,
			status: 'completed',
			conclusion: i === 0 ? 'failure' : 'success',
			run_started_at: iso((i + 1) * hr + 2 * min),
			updated_at: iso((i + 1) * hr)
		})),
		pulls: Array.from({ length: 5 }, (_, i) => ({
			number: 200 + i,
			title: `feat(core): amélioration réseau #${i + 1}`,
			draft: i === 4,
			user: { login: 'dev' },
			created_at: iso((i + 2) * hr),
			head: { sha: `a5a5${String(i).padStart(3, '0')}000000000000000000000000000000000` },
			requested_reviewers: i < 2 ? [{ login: 'm.vega' }] : []
		})),
		prDetails: {
			200: { mergeable: false, mergeable_state: 'dirty' },
			201: { mergeable: true, mergeable_state: 'clean' },
			202: { mergeable: true, mergeable_state: 'clean' },
			203: { mergeable: true, mergeable_state: 'clean' },
			204: { mergeable: true, mergeable_state: 'clean' }
		},
		commits: Array.from({ length: 15 }, (_, i) => ({
			sha: `f1fe${String(i).padStart(3, '0')}000000000000000000000000000000000`,
			commit: {
				message: preDockTitles[i] ?? `chore(core): ajustement #${i + 1}`,
				author: { date: iso((i + 1) * hr) }
			},
			author: { login: 'a.kerr' }
		})),
		traffic: makeTrafficDays(95)
	};

	// Dépôts supplémentaires (jusqu'à 20 publics + 5 privés) pour les parcours multi-dépôts du lot 5
	for (let i = 1; i <= 14; i += 1) {
		const slug = `atlas/svc-${String(i).padStart(2, '0')}`;
		const sha = `ab${String(i).padStart(2, '0')}cd1000000000000000000000000000000000`;
		const isQuiet = i >= 6;
		const isRunning = i === 1;
		catalog[slug] = {
			meta: {
				private: false,
				default_branch: 'main',
				stargazers_count: 10 + i * 3,
				open_issues_count: i % 5
			},
			release:
				i % 3 === 0
					? [
							{
								tag_name: `v1.${i}.0-rc.1`,
								draft: false,
								prerelease: true,
								published_at: iso(i * day)
							}
						]
					: i % 2 === 0
						? [
								{
									tag_name: `v2.${i}.0`,
									draft: false,
									prerelease: false,
									published_at: iso(i * day)
								}
							]
						: null,
			runs: [
				{
					id: 3000 + i,
					workflow_id: 30 + i,
					name: 'CI // Build',
					display_title: `chore(svc-${i}): mise à jour régulière`,
					head_branch: 'main',
					head_sha: sha,
					status: isRunning ? 'in_progress' : 'completed',
					conclusion: isRunning ? null : 'success',
					run_started_at: iso((isQuiet ? 70 * day : i * hr) + 2 * min),
					updated_at: iso(isQuiet ? 70 * day : i * hr)
				}
			],
			pulls: [],
			prDetails: {},
			commits: [
				{
					sha,
					commit: {
						message:
							i === 1
								? 'feat(atlas): très long titre de commit sur plusieurs lignes pour vérifier le retour sur deux lignes puis le défilement doux dans la tuile sans jamais déborder'
								: `chore(svc-${i}): maintenance et mise à jour des dépendances`,
						author: { date: iso(isQuiet ? 70 * day : i * hr) }
					},
					author: { login: 'atlas-bot' }
				}
			],
			traffic: makeTrafficDays(15 + i)
		};
	}
	for (let i = 1; i <= 5; i += 1) {
		const slug = `nova/priv-lot5-${i}`;
		const sha = `9999${i}00000000000000000000000000000000000`;
		catalog[slug] = {
			meta: { private: true, default_branch: 'main', stargazers_count: 1, open_issues_count: 1 },
			release: null,
			runs: [
				{
					id: 9800 + i,
					name: 'Private CI',
					head_branch: 'main',
					head_sha: sha,
					status: 'completed',
					conclusion: 'failure',
					run_started_at: iso(15 * min),
					updated_at: iso(10 * min)
				}
			],
			pulls: [],
			prDetails: {},
			commits: [
				{
					sha,
					commit: { message: `secret private commit ${i}`, author: { date: iso(10 * min) } },
					author: { login: 'internal' }
				}
			],
			traffic: makeTrafficDays(5)
		};
	}

	return catalog;
}

/**
 * Audit géométrique de la carte Git dans le navigateur :
 * - aucun débordement interne de la carte (vertical/horizontal) ni de la page ;
 * - aucun texte rogné ou qui se chevauche dans la carte ;
 * - absence de la mention retirée « Vue compacte (< 1000 px) ».
 * @param {import('@playwright/test').Page} page
 */
async function auditGitCard(page) {
	return page.evaluate(() => {
		const panel = /** @type {HTMLElement | null} */ (document.querySelector('.git-panel'));
		if (!panel) return { missing: true };
		const pRect = panel.getBoundingClientRect();
		const docOverflowX = document.documentElement.scrollWidth - window.innerWidth;
		const panelOverflowX = panel.scrollWidth - panel.clientWidth;
		const panelOverflowY = panel.scrollHeight - panel.clientHeight;
		let colOverflowY = 0;
		/** @type {string[]} */
		const wastedPlusN = [];
		for (const col of panel.querySelectorAll(
			'.col-left, .col-right, .col-narrow, .m1-body, .m2-body, .m2-rows'
		)) {
			const cOver = col.scrollHeight - col.clientHeight;
			colOverflowY = Math.max(colOverflowY, cOver);

			// Vrai contrôle « +N » : si une section de cette colonne affiche « +N », l'espace libre
			// sous le dernier contenu doit être inférieur à une ligne (ligne la plus basse + marge).
			const colRect = col.getBoundingClientRect();
			const kids = [...col.children].filter((el) => el.getBoundingClientRect().height > 0);
			const lastKid = kids[kids.length - 1];
			const freeSpace = lastKid ? colRect.bottom - lastKid.getBoundingClientRect().bottom : 0;
			for (const sec of col.querySelectorAll('[data-sec]')) {
				const metaText = sec.querySelector('.sec-head .meta')?.textContent ?? '';
				const m = metaText.match(/\+\d+\s+(?:action|PR|commit)/i);
				if (!m) continue;
				const list = sec.querySelector('ul');
				const items = list ? [...list.querySelectorAll(':scope > li')] : [];
				const lastRow = items[items.length - 1];
				if (!lastRow) continue;
				const rowH = lastRow.getBoundingClientRect().height;
				const maxRowH = Math.max(...items.map((el) => el.getBoundingClientRect().height));
				const gap = list ? parseFloat(getComputedStyle(list).rowGap) || 0 : 0;
				const lineNeed = Math.max(rowH, maxRowH) + gap;
				if (freeSpace >= lineNeed + 2) {
					wastedPlusN.push(
						`${col.className}/${sec.getAttribute('data-sec')} (${m[0]}): free=${Math.round(freeSpace)}px >= line=${Math.round(lineNeed)}px (last=${Math.round(rowH)}px, max=${Math.round(maxRowH)}px)`
					);
				}
			}
		}

		// Vérifie que le cadre ACTIVITÉ suit sa matrice (aucun grand vide interne mort).
		let activityInnerVoid = 0;
		const actBox = panel.querySelector('.activity-matrix');
		const actWrap = actBox?.querySelector('.matrix-wrap');
		const actFoot = actBox?.querySelector('.matrix-foot');
		if (actBox && actWrap && actFoot) {
			activityInnerVoid = Math.round(
				Math.max(
					0,
					actFoot.getBoundingClientRect().top - actWrap.getBoundingClientRect().bottom - 20
				)
			);
		}
		const hasCompactMention = (panel.textContent ?? '').includes('Vue compacte');

		// Collecte les boîtes VISIBLES des nœuds textes (rognées par tout ancêtre overflow:hidden)
		const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
		/** @type {{ text: string, top: number, bottom: number, left: number, right: number }[]} */
		const boxes = [];
		let node;
		while ((node = walker.nextNode())) {
			const txt = (node.textContent ?? '').trim();
			if (!txt) continue;
			const el = node.parentElement;
			if (!el) continue;
			if (
				el.closest(
					'[popover]:not(:popover-open), .sr-only, [aria-hidden="true"], .click-return-btn'
				)
			)
				continue;
			const cs = getComputedStyle(el);
			if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
			const range = document.createRange();
			range.selectNodeContents(node);
			const r = range.getBoundingClientRect();
			let { top, bottom, left, right } = r;
			for (let cur = el; cur && cur !== panel; cur = cur.parentElement) {
				const st = getComputedStyle(cur);
				if (st.overflowX === 'hidden' || st.overflowX === 'clip') {
					const cr = cur.getBoundingClientRect();
					left = Math.max(left, cr.left);
					right = Math.min(right, cr.right);
				}
				if (st.overflowY === 'hidden' || st.overflowY === 'clip') {
					const cr = cur.getBoundingClientRect();
					top = Math.max(top, cr.top);
					bottom = Math.min(bottom, cr.bottom);
				}
			}
			if (right - left < 1 || bottom - top < 1) continue;
			boxes.push({
				text: txt.slice(0, 32),
				top,
				bottom,
				left,
				right
			});
		}

		/** @type {string[]} */
		const overlaps = [];
		for (let i = 0; i < boxes.length; i += 1) {
			for (let j = i + 1; j < boxes.length; j += 1) {
				const a = boxes[i];
				const b = boxes[j];
				const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
				const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
				// Tolérance de 2 px sur l'interlignage et les bordures subpixel
				if (ox > 3 && oy > 3) {
					overlaps.push(`"${a.text}" ∩ "${b.text}" (${Math.round(ox)}×${Math.round(oy)})`);
				}
			}
		}

		return {
			missing: false,
			width: Math.round(pRect.width),
			height: Math.round(pRect.height),
			docOverflowX,
			panelOverflowX,
			panelOverflowY: Math.max(panelOverflowY, colOverflowY),
			colOverflowY,
			wastedPlusN,
			activityInnerVoid,
			hasCompactMention,
			overlaps
		};
	});
}

/**
 * Un dépôt seul en deux colonnes, lu sur les pixels : où commencent et combien de haut font la matrice et les titres
 * (leurs deux premières lettres, sans accent), colonne par colonne. Vide en une seule colonne.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Page} lab Une page vide, pour décoder les captures.
 */
async function columnInk(page, lab) {
	const columns = await page.evaluate(() =>
		[...document.querySelectorAll('.git-panel .tile-solo-cols > *')].map((col) =>
			[
				...col.querySelectorAll('.tile-matrix, .tile-sec-head > span:first-child, .tile-empty-line')
			].map((el) => {
				const { left, top, width, height } = el.getBoundingClientRect();
				const isMatrix = el.matches('.tile-matrix');
				return {
					x: left,
					y: top - 3,
					width: isMatrix ? width / 2 : 14,
					height: isMatrix ? 12 : height + 3
				};
			})
		)
	);
	const scale = await page.evaluate(() => devicePixelRatio);
	const shot = (await page.screenshot()).toString('base64');
	return lab.evaluate(
		async ({ shot, columns, scale }) => {
			const image = new Image();
			image.src = `data:image/png;base64,${shot}`;
			await image.decode();
			const canvas = new OffscreenCanvas(image.width, image.height);
			const context = /** @type {OffscreenCanvasRenderingContext2D} */ (canvas.getContext('2d'));
			context.drawImage(image, 0, 0);
			return columns.map((zones) =>
				zones.map((zone) => {
					const [x, y, width, height] = [zone.x, zone.y, zone.width, zone.height].map((value) =>
						Math.floor(value * scale)
					);
					const pixels = context.getImageData(x, y, width, height).data;
					// Le pixel le plus clair de chaque rangée ; l'encre va de la première rangée au-dessus du fond à la suivante vide.
					const rows = Array.from({ length: height }, (_, row) =>
						Math.max(
							...Array.from({ length: width }, (_, col) => pixels[(row * width + col) * 4 + 1])
						)
					);
					const [low, high] = [Math.min(...rows), Math.max(...rows)];
					const inked = [...rows.map((value) => value > low + (high - low) * 0.4), false];
					const start = inked.indexOf(true);
					return {
						top: (y + start) / scale,
						height: (inked.indexOf(false, start) - start) / scale
					};
				})
			);
		},
		{ shot, columns, scale }
	);
}

/** @type {(() => Promise<void>)[]} */
const cleanups = [];
let baseUrl = '';
let configFile = '';
const state = { mainFail: true, holoConflict: true, hits: 0 };

/** Écrit une config YAML et attend que le serveur incrémente sa révision de config (sans double écriture). */
async function setConfig(/** @type {Record<string, any>} */ cfg) {
	const before = await (await fetch(`${baseUrl}/api/health`)).json().catch(() => null);
	const prevRev = before?.config?.revision ?? -1;
	const text = stringify(cfg);
	writeFileSync(configFile, text);
	let tries = 0;
	await expect
		.poll(
			async () => {
				tries += 1;
				// Juste après une écriture via l'interface, le serveur ignore brièvement fs.watch (~400 ms).
				if (tries === 3 || tries === 6) writeFileSync(configFile, text);
				const cur = await (await fetch(`${baseUrl}/api/health`)).json().catch(() => null);
				return cur?.config?.revision ?? -1;
			},
			{ timeout: 10_000, intervals: [250, 250, 350, 500, 800] }
		)
		.toBeGreaterThan(prevRev);
}

test.beforeAll(async () => {
	const fakePort = await freePort(36610);
	const appPort = await freePort(fakePort + 1);
	baseUrl = `http://127.0.0.1:${appPort}`;

	const fakeGithub = createServer((req, res) => {
		state.hits += 1;
		const url = req.url ?? '/';
		const catalog = buildCatalog(state);
		const match = url.match(/^\/repos\/([^/]+\/[^/?]+)(.*)$/);
		if (!match) {
			res.writeHead(404);
			return res.end('{}');
		}
		const slug = match[1];
		const rest = match[2];
		const entry = catalog[slug];
		if (!entry) {
			res.writeHead(404, { 'content-type': 'application/json' });
			return res.end(JSON.stringify({ message: 'Not Found' }));
		}
		res.setHeader('content-type', 'application/json');
		if (rest === '') return res.end(JSON.stringify(entry.meta));
		if (rest.startsWith('/releases')) {
			if (!entry.release) {
				return res.end('[]');
			}
			const list = Array.isArray(entry.release) ? entry.release : [entry.release];
			return res.end(JSON.stringify(list));
		}
		if (rest.startsWith('/actions/runs?head_sha=')) {
			const isFail = rest.includes('9b20d11');
			return res.end(
				JSON.stringify({
					workflow_runs: [
						{
							id: 9201,
							workflow_id: 1,
							name: 'PR CI',
							status: 'completed',
							conclusion: isFail ? 'failure' : 'success',
							updated_at: new Date().toISOString()
						}
					]
				})
			);
		}
		if (rest.startsWith('/actions/runs'))
			return res.end(JSON.stringify({ workflow_runs: entry.runs }));
		if (rest.startsWith('/pulls?')) return res.end(JSON.stringify(entry.pulls));
		const prMatch = rest.match(/^\/pulls\/(\d+)$/);
		if (prMatch) {
			const detail = entry.prDetails[Number(prMatch[1])] ?? {
				mergeable: true,
				mergeable_state: 'clean'
			};
			return res.end(JSON.stringify(detail));
		}
		if (rest.startsWith('/commits')) return res.end(JSON.stringify(entry.commits));
		if (rest === '/stats/commit_activity') return res.end(JSON.stringify(makeWeeks52(slug.length)));
		if (rest.startsWith('/traffic/')) {
			if (entry.trafficForbidden) {
				res.writeHead(403);
				return res.end(JSON.stringify({ message: 'Must have push access' }));
			}
			if (rest.startsWith('/traffic/views')) return res.end(JSON.stringify(entry.traffic.views));
			if (rest.startsWith('/traffic/clones')) return res.end(JSON.stringify(entry.traffic.clones));
			if (rest.startsWith('/traffic/popular/referrers'))
				return res.end(JSON.stringify(entry.traffic.referrers));
			if (rest.startsWith('/traffic/popular/paths'))
				return res.end(JSON.stringify(entry.traffic.paths));
		}
		res.writeHead(404);
		res.end('{}');
	});

	await new Promise((resolve) => fakeGithub.listen(fakePort, '127.0.0.1', () => resolve(null)));
	cleanups.push(() => new Promise((resolve) => fakeGithub.close(() => resolve(undefined))));

	const dir = mkdtempSync(join(tmpdir(), 'preemdesk-git-e2e-'));
	configFile = join(dir, 'preemdesk.yaml');
	const envFile = join(dir, '.env');
	writeFileSync(envFile, `PREEMDESK_PASSWORD=git-e2e-admin\nGITHUB_TOKEN=${TOKEN_MARKER}\n`);
	writeFileSync(
		configFile,
		stringify({
			title: 'GIT//E2E',
			locale: 'fr-FR',
			appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
			providers: {
				github: {
					repos: [
						'nova/holo-relay',
						'nova/pulse-agent',
						'kestrel/net-probe',
						'orbital/synth-themes'
					],
					key: '${GITHUB_TOKEN}',
					severity: 'critical'
				}
			},
			layouts: {
				desktop: {
					columns: ['1fr'],
					widgets: [{ type: 'git', col: 1 }]
				},
				desks: []
			}
		})
	);

	// Relais local strict : seul `https://api.github.com/...` est redirigé vers le faux GitHub local ; tout autre hôte externe est bloqué.
	const preload = `
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
const { lookup } = dns;
dns.lookup = (host, ...rest) =>
  /^(localhost|127\\.|0\\.0\\.0\\.0$)/.test(host) ? lookup(host, ...rest) : rest.at(-1)(new Error('hors réseau'));
const origReq = https.request.bind(https);
https.request = (url, options, cb) => {
  if (typeof url === 'string' && url.startsWith('https://api.github.com/')) {
    const localUrl = 'http://127.0.0.1:${fakePort}' + url.slice('https://api.github.com'.length);
    return http.request(localUrl, options, cb);
  }
  return origReq(url, options, cb);
};
`;

	const inherited = Object.fromEntries(
		Object.entries(process.env).filter(([key]) => !key.startsWith('PREEMDESK_'))
	);
	const child = spawn(
		process.execPath,
		['--import', `data:text/javascript,${encodeURIComponent(preload)}`, 'server.js'],
		{
			stdio: ['ignore', 'pipe', 'pipe'],
			env: {
				...inherited,
				HOST: '127.0.0.1',
				PORT: String(appPort),
				ORIGIN: baseUrl,
				PREEMDESK_CONFIG: configFile,
				PREEMDESK_ENV: envFile
			}
		}
	);
	let stderr = '';
	child.stderr?.on('data', (c) => (stderr += c.toString('utf8')));
	cleanups.push(async () => {
		const done = new Promise((r) => child.once('exit', r));
		child.kill('SIGKILL');
		if (child.exitCode === null) await done;
		rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
	});

	await expect
		.poll(async () => (await fetch(`${baseUrl}/api/health`).catch(() => null))?.ok, {
			timeout: 25_000,
			message: `Serveur E2E Git non prêt : ${stderr}`
		})
		.toBe(true);
});

test.afterAll(async () => {
	for (const clean of cleanups.reverse()) await clean();
});

test('carte Git : tailles 342 à 1500 px, hauteurs fixes, 1 / 4 / 8 dépôts et zéro chevauchement', async ({
	page
}) => {
	test.setTimeout(90_000);
	const repos1 = ['nova/holo-relay'];
	const repos4 = [
		'nova/holo-relay',
		'nova/pulse-agent',
		'kestrel/net-probe',
		'orbital/synth-themes'
	];
	const repos8AllAction = [
		'nova/holo-relay',
		'nova/edge-proxy',
		'nova/mesh-dns',
		'orbital/cron-guard',
		'kestrel/log-sink',
		'kestrel/cert-watch',
		'nova/pulse-agent',
		'orbital/frame-ui'
	];

	// 1) Petite carte (342 px et 360 px × 470 px) avec 1, 4 et 8 dépôts TOUS à traiter
	for (const [label, repos] of /** @type {const} */ ([
		['1 dépôt', repos1],
		['4 dépôts', repos4],
		['8 dépôts tous à traiter', repos8AllAction]
	])) {
		await setConfig({
			title: 'GIT//E2E',
			locale: 'fr-FR',
			appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
			providers: {
				github: { repos, key: '${GITHUB_TOKEN}', severity: 'critical' }
			},
			layouts: {
				desktop: {
					columns: ['1fr'],
					widgets: [{ type: 'git', col: 1 }]
				},
				desks: []
			}
		});

		for (const vpWidth of [360, 390]) {
			await page.setViewportSize({ width: vpWidth, height: 560 });
			await page.goto(`${baseUrl}/`);
			await expect(page.locator('.git-panel')).toBeVisible();
			// Fixe la hauteur de la carte à 470 px (hauteur de grille réelle) et vérifie 342 px utiles sur 360 px
			await page.locator('.git-panel').evaluate((el) => {
				/** @type {HTMLElement} */ (el).style.height = '470px';
			});
			await page.waitForTimeout(150);

			const audit = await auditGitCard(page);
			expect(audit.missing, `${label} @ ${vpWidth}px`).toBe(false);
			expect(audit.hasCompactMention, `${label} @ ${vpWidth}px`).toBe(false);
			expect(audit.docOverflowX, `${label} @ ${vpWidth}px docOverflowX`).toBeLessThanOrEqual(2);
			expect(audit.panelOverflowX, `${label} @ ${vpWidth}px panelOverflowX`).toBeLessThanOrEqual(2);
			expect(audit.panelOverflowY, `${label} @ ${vpWidth}px panelOverflowY`).toBeLessThanOrEqual(2);
			expect(audit.overlaps, `${label} @ ${vpWidth}px overlaps`).toEqual([]);

			if (repos.length === 8) {
				// Aucun dépôt à traiter n'est perdu : visible en ligne OU compté dans "+N à voir"
				const visibleRows = await page.locator('.small-row').count();
				const moreBtn = page.locator('.small-more-btn');
				const hasMore = (await moreBtn.count()) > 0;
				if (hasMore) {
					const text = (await moreBtn.textContent()) ?? '';
					const m = text.match(/\+(\d+)\s+à voir/);
					expect(m, `texte +N à voir attendu : "${text}"`).not.toBeNull();
					expect(visibleRows + Number(m?.[1] ?? 0)).toBe(8);
				} else {
					expect(visibleRows).toBe(8);
				}
			}
		}
	}

	// 2) Carte étroite 850 px en vue détail (tient en 1080p, Dépôt + Activité en haut de l'APERÇU, Actions & PR visibles sans défiler)
	await setConfig({
		title: 'GIT//E2E',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: { repos: repos4, key: '${GITHUB_TOKEN}', severity: 'critical' }
		},
		layouts: {
			desktop: {
				columns: ['1fr'],
				widgets: [{ type: 'git', col: 1, options: { view: 'detail' } }]
			},
			desks: []
		}
	});

	await page.setViewportSize({ width: 880, height: 1080 });
	await page.goto(`${baseUrl}/`);
	await expect(page.locator('.git-panel')).toBeVisible();
	await page.waitForTimeout(200);
	const narrowAudit = await auditGitCard(page);
	expect(narrowAudit.width).toBeGreaterThanOrEqual(560);
	expect(narrowAudit.width).toBeLessThan(1000);
	expect(narrowAudit.hasCompactMention).toBe(false);
	expect(narrowAudit.height).toBeLessThanOrEqual(980);
	expect(narrowAudit.panelOverflowY).toBeLessThanOrEqual(2);
	expect(narrowAudit.overlaps).toEqual([]);
	// Point 5 : Dépôt en haut de l'APERÇU, Activité juste dessous quand la hauteur le permet, Actions & PR visibles
	await expect(page.locator('.git-panel .repo-full')).toContainText('holo-relay');
	await expect(page.locator('.git-panel .matrix-grid')).toBeVisible();
	await expect(page.locator('.git-panel').getByText('Actions récentes')).toBeVisible();
	await expect(page.locator('.git-panel').getByText('Pull Requests ouvertes')).toBeVisible();
	await expect(page.locator('.git-panel .run-row.main-fail')).toBeVisible();
	// Point 11 : espace des deux côtés du point médian dans .pr-meta
	const prMetaText = (await page.locator('.git-panel .pr-meta').first().textContent()) ?? '';
	expect(prMetaText).toContain(' · ');
	expect(prMetaText).not.toMatch(/·\S/);
	// Onglet 2 en étroit affiche Trafic
	await page.locator('.narrow-bar [role="tab"]').nth(1).click();
	await expect(page.locator('.git-panel .traffic-svg')).toBeVisible();

	// 3) Grande carte à 1080 px, 1280 px et 1500 px (et 1920×1080)
	for (const [w, h] of /** @type {const} */ ([
		[1100, 900],
		[1320, 960],
		[1540, 1080]
	])) {
		await page.setViewportSize({ width: w, height: h });
		await page.goto(`${baseUrl}/`);
		await expect(page.locator('.git-panel .matrix-grid')).toBeVisible();
		await page.waitForTimeout(150);
		const audit = await auditGitCard(page);
		expect(audit.hasCompactMention, `${w}×${h}`).toBe(false);
		expect(audit.panelOverflowX, `${w}×${h} overflowX`).toBeLessThanOrEqual(2);
		expect(audit.panelOverflowY, `${w}×${h} overflowY`).toBeLessThanOrEqual(2);
		expect(audit.overlaps, `${w}×${h} overlaps`).toEqual([]);
	}
});

test('carte Git : menu roue crantée (4 combinaisons + YAML), clavier Échap et 403 trafic discret', async ({
	page
}) => {
	test.setTimeout(60_000);
	await setConfig({
		title: 'GIT//E2E',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: {
				repos: ['nova/holo-relay', 'nova/pulse-agent', 'kestrel/net-probe', 'orbital/synth-themes'],
				key: '${GITHUB_TOKEN}',
				severity: 'critical'
			}
		},
		layouts: {
			desktop: {
				columns: ['1fr'],
				widgets: [{ type: 'git', col: 1, options: { view: 'detail' } }]
			},
			desks: []
		}
	});

	await page.setViewportSize({ width: 1440, height: 960 });
	// Ouvre une session admin pour tester l'écriture réelle de `options.hide` dans preemdesk.yaml
	await page.goto(`${baseUrl}/settings`);
	await page.locator('input[type="password"]').fill('git-e2e-admin');
	await page.getByRole('button', { name: /ENTRER|SIGN IN|ENTER/i }).click();
	await expect(page.getByRole('button', { name: /^API ·/ })).toBeVisible();

	await page.goto(`${baseUrl}/`);
	await expect(page.locator('.git-panel .matrix-grid')).toBeVisible();

	// 1. Les deux cochés : Activité = 12 semaines (84 cases) + Trafic présent
	await expect(page.locator('.git-panel .matrix-grid .m-cell')).toHaveCount(84);
	await expect(page.locator('.git-panel .traffic-svg')).toBeVisible();

	// 2. Décocher Trafic au clavier + Échap rend le focus à la roue crantée (défaut d corrigé)
	await page.locator('.git-panel').hover();
	const gear = page.locator('.git-panel .gear');
	await expect(gear).toBeVisible();
	await gear.focus();
	await gear.click();
	const trafficBox = page.locator('.gear-panel input[type="checkbox"]').nth(1);
	await expect(trafficBox).toBeVisible();
	await trafficBox.focus();
	await page.keyboard.press('Space');
	await expect(page.locator('.git-panel .traffic-svg')).toHaveCount(0);
	// Activité seule -> 26 semaines (182 cases) + Point 5 : Dépôt + Activité + derniers commits en colonne gauche !
	await expect(page.locator('.git-panel .matrix-grid .m-cell')).toHaveCount(182);
	await expect(page.locator('.git-panel .col-left .repo-full')).toBeVisible();
	await expect(page.locator('.git-panel .col-left .commit-list')).toBeVisible();

	// Appui sur Échap -> ferme le menu et rend le focus à la roue crantée
	await page.keyboard.press('Escape');
	await expect(gear).toBeFocused();

	// Vérifie l'écriture réelle dans preemdesk.yaml
	await expect
		.poll(() => readFileSync(configFile, 'utf8'), { timeout: 5000 })
		.toMatch(/hide:\s*\[\s*traffic\s*\]|-\s+traffic/);

	// 3. Décocher aussi Activité -> les deux masqués -> Commits reste en colonne gauche sous Dépôt
	await gear.click();
	await page.locator('.gear-panel input[type="checkbox"]').nth(0).uncheck();
	await expect(page.locator('.git-panel .matrix-grid')).toHaveCount(0);
	await expect(page.locator('.git-panel .col-left .commit-list')).toBeVisible();

	// 4. Recocher Trafic seul -> Trafic seul visible à gauche, Commits repasse à droite
	await page.locator('.gear-panel input[type="checkbox"]').nth(1).check();
	await expect(page.locator('.git-panel .traffic-svg')).toBeVisible();
	await expect(page.locator('.git-panel .matrix-grid')).toHaveCount(0);
	await expect(page.locator('.git-panel .col-right .commit-list')).toBeVisible();

	// 5. Recocher Activité -> retour aux deux ; puis naviguer au clavier vers kestrel/net-probe (403 trafic)
	await page.locator('.gear-panel input[type="checkbox"]').nth(0).check();
	await page.keyboard.press('Escape');
	await expect(gear).toBeFocused();

	// Point 12 : même si la réponse du 2e dépôt arrive tardivement, deux flèches rapides sélectionnent et gardent le 3e dépôt
	await page.route('**/api/widgets/git?repo=nova%2Fpulse-agent', async (route) => {
		await new Promise((r) => setTimeout(r, 250));
		await route.continue();
	});
	const firstTab = page.locator('.repo-tabs [role="tab"]').first();
	await firstTab.focus();
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	// kestrel/net-probe est sélectionné : note courte discrète, pas d'alerte orange, Activité 26 sem., commits à gauche
	await expect(page.locator('.git-panel .traffic-quiet-note')).toBeVisible();
	await expect(page.locator('.git-panel .matrix-grid .m-cell')).toHaveCount(182);
	await expect(page.locator('.git-panel .col-left .commit-list')).toBeVisible();
	// Attend plus longtemps que le retard de pulse-agent : kestrel/net-probe reste actif (requête périmée ignorée)
	await page.waitForTimeout(350);
	await expect(page.locator('.git-panel .repo-full')).toContainText('net-probe');
	await expect(page.locator('.git-panel .traffic-quiet-note')).toBeVisible();
	await page.unroute('**/api/widgets/git?repo=nova%2Fpulse-agent');
});

test('visite de l’extérieur : privé et inconnu absents de TOUS les chemins, trafic absent, jeton absent', async ({
	page,
	request
}) => {
	state.mainFail = true;
	await setConfig({
		title: 'GIT//E2E',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: {
				repos: ['nova/holo-relay', 'nova/secret-vault', 'nova/unknown-vis'],
				key: '${GITHUB_TOKEN}',
				severity: 'critical'
			}
		},
		layouts: {
			desktop: {
				columns: ['24rem', '1fr'],
				widgets: [
					{ type: 'alerts', col: 1 },
					{ type: 'git', col: 2 }
				]
			},
			desks: []
		}
	});

	// En LAN : les 3 dépôts sont présents, et 2 alertes (holo-relay + secret-vault)
	const lanGit = await (await request.get(`${baseUrl}/api/widgets/git`)).json();
	expect(lanGit.data.repos.map((/** @type {any} */ r) => r.id)).toContain('nova/secret-vault');
	expect(lanGit.data.repos.map((/** @type {any} */ r) => r.id)).toContain('nova/unknown-vis');
	expect(JSON.stringify(lanGit)).not.toContain(TOKEN_MARKER);

	const lanAlerts = await (await request.get(`${baseUrl}/api/widgets/alerts`)).json();
	expect(lanAlerts.data.alerts.some((/** @type {any} */ a) => a.id === 'git:nova/holo-relay')).toBe(
		true
	);
	expect(
		lanAlerts.data.alerts.some((/** @type {any} */ a) => a.id === 'git:nova/secret-vault')
	).toBe(true);

	// De l'extérieur : privé, inconnu, trafic et jeton 100 % absents sur CHAQUE chemin
	const outsideHeaders = { 'x-forwarded-for': '203.0.113.7' };
	for (const path of [
		'/api/widgets/git',
		'/api/widgets/alerts',
		'/api/history',
		'/api/report',
		'/'
	]) {
		const res = await request.get(`${baseUrl}${path}`, { headers: outsideHeaders });
		const text = await res.text();
		expect(text, `fuite privé sur ${path}`).not.toContain('secret-vault');
		expect(text, `fuite inconnu sur ${path}`).not.toContain('unknown-vis');
		expect(text, `fuite jeton sur ${path}`).not.toContain(TOKEN_MARKER);
	}

	const outGit = await (
		await request.get(`${baseUrl}/api/widgets/git`, { headers: outsideHeaders })
	).json();
	expect(outGit.data.outside).toBe(true);
	expect(outGit.data.note).toBeNull();
	expect(outGit.data.rateLimited).toBe(false);
	expect(outGit.data.rateResetAt).toBeNull();
	expect(outGit.data.repos.map((/** @type {any} */ r) => r.id)).toEqual(['nova/holo-relay']);
	expect(outGit.data.repos[0].traffic).toBeNull();

	// Points 6 & 7 : hors LAN, ?repo=<privé configuré> et ?repo=<nom inventé> renvoient une réponse strictement identique
	// et ne modifient pas la sélection LAN.
	const outPrivateJson = await (
		await request.get(`${baseUrl}/api/widgets/git?repo=nova/secret-vault`, {
			headers: outsideHeaders
		})
	).json();
	const outInventedJson = await (
		await request.get(`${baseUrl}/api/widgets/git?repo=attacker/invented-repo`, {
			headers: outsideHeaders
		})
	).json();
	expect({ ...outPrivateJson, age: 0 }).toEqual({ ...outInventedJson, age: 0 });
	const lanAfterOutside = await (await request.get(`${baseUrl}/api/widgets/git`)).json();
	expect(lanAfterOutside.data.selected).toBe('nova/holo-relay');

	// Rendu navigateur en visite extérieure (`?zone=outside`) : ni secret-vault, ni unknown-vis, ni trafic
	await page.setViewportSize({ width: 1440, height: 960 });
	await page.goto(`${baseUrl}/?zone=outside`);
	await expect(page.locator('.git-panel')).toBeVisible();
	const bodyText = await page.locator('body').textContent();
	expect(bodyText).toContain('holo-relay');
	expect(bodyText).not.toContain('secret-vault');
	expect(bodyText).not.toContain('unknown-vis');
	await expect(page.locator('.git-panel .traffic-svg')).toHaveCount(0);
	await expect(page.locator('.git-panel .gear')).toHaveCount(0);

	// Retour au vert sur main : l'alerte disparaît
	state.mainFail = false;
	await setConfig({
		title: 'GIT//E2E-GREEN',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: {
				repos: ['nova/holo-relay'],
				key: '${GITHUB_TOKEN}',
				severity: 'critical'
			}
		},
		layouts: {
			desktop: {
				columns: ['24rem', '1fr'],
				widgets: [
					{ type: 'alerts', col: 1 },
					{ type: 'git', col: 2 }
				]
			},
			desks: []
		}
	});
	const greenAlerts = await (await request.get(`${baseUrl}/api/widgets/alerts`)).json();
	expect(
		greenAlerts.data.alerts.some((/** @type {any} */ a) => a.id === 'git:nova/holo-relay')
	).toBe(false);
});

test('point 15 : au doigt (pointer: coarse), bouton +N et lignes condensées >= 44 px sans rognage', async ({
	browser
}) => {
	state.mainFail = true;
	await setConfig({
		title: 'GIT//TOUCH',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: {
				repos: [
					'nova/holo-relay',
					'nova/pulse-agent',
					'kestrel/net-probe',
					'nova/backup-kit',
					'kestrel/wake-lan',
					'orbital/synth-themes',
					'nova/edge-proxy',
					'nova/mesh-dns'
				],
				key: '${GITHUB_TOKEN}',
				severity: 'warning'
			}
		},
		layouts: {
			desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] },
			desks: []
		}
	});

	const touchCtx = await browser.newContext({
		hasTouch: true,
		isMobile: true,
		viewport: { width: 390, height: 700 }
	});
	try {
		const page = await touchCtx.newPage();
		await page.goto(`${baseUrl}/`);
		await expect(page.locator('.git-panel .small-row').first()).toBeVisible();
		// Fixe la hauteur de carte à 440 px pour forcer l'apparition du bouton +N au doigt
		await page.locator('.git-panel').evaluate((el) => {
			/** @type {HTMLElement} */ (el).style.height = '440px';
		});
		await page.waitForTimeout(200);

		const moreBtn = page.locator('.git-panel .small-more-btn');
		await expect(moreBtn).toBeVisible();
		const moreBox = await moreBtn.boundingBox();
		expect(moreBox?.height ?? 0, 'bouton +N tactile doit faire >= 44 px').toBeGreaterThanOrEqual(
			44
		);

		const condensed = page.locator('.git-panel .small-row.is-condensed');
		const cCount = await condensed.count();
		for (let i = 0; i < cCount; i += 1) {
			const box = await condensed.nth(i).boundingBox();
			expect(box?.height ?? 0, `ligne condensée #${i} tactile >= 44 px`).toBeGreaterThanOrEqual(44);
		}

		const audit = await auditGitCard(page);
		expect(audit.panelOverflowY, 'aucun rognage vertical au doigt').toBeLessThanOrEqual(2);
		expect(audit.panelOverflowX, 'aucun débordement horizontal au doigt').toBeLessThanOrEqual(2);
	} finally {
		await touchCtx.close();
	}
});

test('lot 4 : cas réel (1 dépôt, sans jeton, 10 actions identiques, 0 PR, pré-version), hauteurs 500/700/940/1300 et Pages vues', async ({
	page
}) => {
	test.setTimeout(180_000);
	// 1. Alignement « Pages vues » vs « Origines » (point 7) sur holo-relay (3 origines, 2 pages vues)
	await setConfig({
		title: 'GIT//LOT4',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: { repos: ['nova/holo-relay'], key: '${GITHUB_TOKEN}', severity: 'warning' }
		},
		layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
	});
	await page.setViewportSize({ width: 1460, height: 940 });
	await page.goto(`${baseUrl}/`);
	await expect(page.locator('.git-panel .traffic-lists')).toBeVisible();
	const alignCheck = await page.evaluate(() => {
		const cols = [...document.querySelectorAll('.git-panel .traffic-lists > div')];
		if (cols.length < 2) return null;
		const leftItems = [...cols[0].querySelectorAll('.tr-item')].map((el) =>
			el.getBoundingClientRect()
		);
		const rightItems = [...cols[1].querySelectorAll('.tr-item')].map((el) =>
			el.getBoundingClientRect()
		);
		if (leftItems.length < 2 || rightItems.length < 2) return null;
		const leftGap = leftItems[1].top - leftItems[0].bottom;
		const rightGap = rightItems[1].top - rightItems[0].bottom;
		return {
			firstTopDiff: Math.abs(leftItems[0].top - rightItems[0].top),
			gapDiff: Math.abs(leftGap - rightGap)
		};
	});
	expect(alignCheck).not.toBeNull();
	expect(
		alignCheck?.firstTopDiff ?? 99,
		'1re ligne Pages vues alignée sur Origines'
	).toBeLessThanOrEqual(2);
	expect(alignCheck?.gapDiff ?? 99, 'aucun saut entre les lignes Pages vues').toBeLessThanOrEqual(
		3
	);

	// 2. Cas réel : 1 dépôt, sans jeton, 10 actions « Image Docker », 0 PR, pré-versions seules + brouillon ignoré
	await setConfig({
		title: 'GIT//REEL',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: { repos: ['nova/pre-dock'], severity: 'warning' }
		},
		layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
	});

	for (const [w, h] of /** @type {const} */ ([
		[1040, 940],
		[850, 940]
	])) {
		await page.setViewportSize({ width: w, height: h });
		await page.goto(`${baseUrl}/`);
		await expect(page.locator('.git-panel .repo-full')).toContainText('nova/pre-dock');
		await page.locator('.git-panel').evaluate((el, targetH) => {
			/** @type {HTMLElement} */ (el).style.height = `${targetH - 96}px`;
		}, h);
		await page.waitForTimeout(250);

		// Pré-version affichée, brouillon jamais montré
		await expect(page.locator('.git-panel')).toContainText('v0.9.0-rc.2');
		await expect(page.locator('.git-panel .pre-badge')).toBeVisible();
		await expect(page.locator('.git-panel')).not.toContainText('v1.0.0-draft-secret');

		// Pied de carte sans jeton dit le rythme réel (15 min pour 1 dépôt)
		await expect(page.locator('.git-panel .card-note')).toContainText(
			'Sans jeton : relevé toutes les 15 min'
		);

		// Action en cours = point cyan (data-state="running"), jamais vert
		await expect(
			page.locator('.git-panel .run-row.is-running .cw-dot[data-state="running"]').first()
		).toBeVisible();

		// Titres d'actions distincts présents
		await expect(page.locator('.git-panel .run-title').first()).toBeVisible();

		// En 1040×940 avec 0 PR : les 10 actions tiennent toutes (pas de +N)
		if (w >= 1000) {
			await expect(page.locator('.git-panel .run-row')).toHaveCount(10);
			const colOrder = await page.evaluate(() => {
				const repoRect = document.querySelector('.git-panel .repo-full')?.getBoundingClientRect();
				const runsRect = document.querySelector('.git-panel .runs-list')?.getBoundingClientRect();
				return { repoLeft: repoRect?.left ?? 0, runsLeft: runsRect?.left ?? 0 };
			});
			expect(colOrder.repoLeft, 'Dépôt doit être en haut à gauche').toBeLessThan(colOrder.runsLeft);
		}

		const audit = await auditGitCard(page);
		expect(audit.panelOverflowX, `${w}×${h} overflowX`).toBeLessThanOrEqual(2);
		expect(audit.panelOverflowY, `${w}×${h} overflowY`).toBeLessThanOrEqual(2);
		expect(audit.overlaps, `${w}×${h} overlaps`).toEqual([]);
	}

	// 3. Matrice complète (carte-git-code-6) : 7 tailles (racines 14 / 16 / 19,2 / 28,8 px) × 4 dépôts × avec et sans trafic
	// Vérifie : débordement <= 2 px par colonne, zéro « +N » avec une ligne libre, zéro vide mort dans ACTIVITÉ, zéro chevauchement.
	const sizes = /** @type {const} */ ([
		[850, 940],
		[1040, 940],
		[1200, 700],
		[1200, 1300],
		[1460, 880],
		[2560, 1440],
		[3840, 2160]
	]);
	const repoCases = /** @type {const} */ ([
		['nova/holo-relay', true],
		['nova/holo-relay', false],
		['nova/pre-dock', false],
		['nova/pulse-agent', true],
		['nova/pulse-agent', false],
		['nova/five-prs', true],
		['nova/five-prs', false]
	]);

	for (const [slug, withTraffic] of repoCases) {
		await setConfig({
			title: 'GIT//MATRIX',
			locale: 'fr-FR',
			appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
			providers: {
				github: { repos: [slug], key: '${GITHUB_TOKEN}', severity: 'warning' }
			},
			layouts: {
				desktop: {
					columns: ['1fr'],
					widgets: [
						{
							type: 'git',
							col: 1,
							...(withTraffic ? {} : { options: { hide: ['traffic'] } })
						}
					]
				},
				desks: []
			}
		});
		for (const [w, h] of sizes) {
			const tag = `${slug} (${withTraffic ? 'avec trafic' : 'sans trafic'}) @ ${w}×${h}`;
			await page.setViewportSize({ width: w, height: h });
			await page.goto(`${baseUrl}/`);
			await expect(page.locator('.git-panel .repo-full')).toBeVisible();
			await page.waitForTimeout(180);
			const audit = await auditGitCard(page);
			expect(audit.panelOverflowX, `${tag} overflowX`).toBeLessThanOrEqual(2);
			expect(audit.colOverflowY, `${tag} colOverflowY`).toBeLessThanOrEqual(2);
			expect(audit.panelOverflowY, `${tag} panelOverflowY`).toBeLessThanOrEqual(2);
			expect(audit.wastedPlusN, `${tag} +N avec ligne libre`).toEqual([]);
			expect(audit.activityInnerVoid, `${tag} vide interne ACTIVITÉ`).toBeLessThanOrEqual(24);
			expect(audit.overlaps, `${tag} overlaps`).toEqual([]);
		}
	}
});

test('lot 5 : vue multi-dépôts (AUTO 2/6/7/20, choix forcé persisté, clic/clavier + retour, popovers, extérieur, tactile 44 px, mouvement réduit)', async ({
	browser,
	page,
	request
}) => {
	test.setTimeout(180_000);
	state.mainFail = true;

	const repos2 = ['nova/holo-relay', 'nova/pulse-agent'];
	const repos6 = [
		'nova/holo-relay',
		'nova/edge-proxy',
		'nova/pulse-agent',
		'kestrel/log-sink',
		'kestrel/net-probe',
		'atlas/svc-01'
	];
	const repos7 = [...repos6, 'orbital/synth-themes'];
	const repos20 = [
		'nova/holo-relay',
		'nova/edge-proxy',
		'nova/mesh-dns',
		'orbital/cron-guard',
		'kestrel/log-sink',
		'kestrel/cert-watch',
		'nova/pulse-agent',
		'orbital/frame-ui',
		'kestrel/net-probe',
		'orbital/synth-themes',
		'atlas/svc-01',
		'atlas/svc-02',
		'atlas/svc-03',
		'atlas/svc-04',
		'atlas/svc-05',
		'atlas/svc-06',
		'atlas/svc-07',
		'atlas/svc-08',
		'atlas/svc-09',
		'atlas/svc-10'
	];

	// Ouvre une session admin pour tester la persistance YAML de `options.view`
	await page.setViewportSize({ width: 1430, height: 750 });
	await page.goto(`${baseUrl}/settings`);
	await page.locator('input[type="password"]').fill('git-e2e-admin');
	await page.getByRole('button', { name: /ENTRER|SIGN IN|ENTER/i }).click();
	await expect(page.getByRole('button', { name: /^API ·/ })).toBeVisible();

	// 1. AUTO à 2 et 6 dépôts -> Tuiles (M1), zéro « req/h » dans l'en-tête
	for (const [label, list] of /** @type {const} */ ([
		['2 dépôts', repos2],
		['6 dépôts', repos6]
	])) {
		await setConfig({
			title: 'GIT//LOT5',
			locale: 'fr-FR',
			appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
			providers: { github: { repos: list, key: '${GITHUB_TOKEN}', severity: 'warning' } },
			layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
		});
		await page.setViewportSize({ width: 1430, height: 750 });
		await page.goto(`${baseUrl}/`);
		await expect(page.locator('.git-panel .m1-body'), label).toBeVisible();
		await expect(page.locator('.git-panel .git-tile'), label).toHaveCount(list.length);
		await expect(page.locator('.git-panel .git-aside')).not.toContainText(/req\/h/i);
		const audit = await auditGitCard(page);
		expect(audit.panelOverflowX, `${label} overflowX`).toBeLessThanOrEqual(2);
		expect(audit.panelOverflowY, `${label} overflowY`).toBeLessThanOrEqual(2);
		expect(audit.overlaps, `${label} overlaps`).toEqual([]);
	}

	// 2. Choix forcé dans la roue crantée (VUE -> TABLEAU sur 6 dépôts) survit au rechargement + blocs masquables adaptés
	await page.locator('.git-panel').hover();
	const gear = page.locator('.git-panel .gear');
	await expect(gear).toBeVisible();
	await gear.focus();
	await gear.click();
	await expect(page.locator('.gear-panel')).toBeVisible();
	// En Tuiles, les cases masquables sont propres aux Tuiles (4 cases)
	await expect(page.locator('.gear-panel input[type="checkbox"]')).toHaveCount(4);
	// Force TABLEAU en cliquant le segment visible
	await page.locator('.gear-panel label.segment', { hasText: 'TABLEAU' }).click();
	await expect(page.locator('.git-panel .m2-body')).toBeVisible();
	// En Tableau, les cases masquables changent (6 cases)
	await expect(page.locator('.gear-panel input[type="checkbox"]')).toHaveCount(6);
	await expect
		.poll(() => readFileSync(configFile, 'utf8'), { timeout: 5000 })
		.toMatch(/view:\s*table/);
	// Survit au rechargement complet
	await page.reload();
	await expect(page.locator('.git-panel .m2-body')).toBeVisible();

	// 3. Clic sur une ligne du tableau -> détail dans la même carte + bouton retour « ← TOUS LES DÉPÔTS » ancré au clic + Échap + focus restitué
	const secondRow = page.locator('.git-panel .m2-row').nth(1);
	const secondId = await secondRow.getAttribute('data-open-repo');
	expect(secondId).toBeTruthy();
	const rowBox = await secondRow.boundingBox();
	await secondRow.click();
	await expect(page.locator('.git-panel .large-grid')).toBeVisible();
	await expect(page.locator('.git-panel .repo-tabs')).toBeVisible();
	const returnBtn = page.locator('.git-host .click-return-btn');
	await expect(returnBtn).toBeVisible();
	await expect(returnBtn).toContainText('TOUS LES DÉPÔTS');
	const retBox = await returnBtn.boundingBox();
	if (rowBox && retBox) {
		expect(Math.abs(retBox.y + retBox.height / 2 - (rowBox.y + rowBox.height / 2))).toBeLessThan(
			90
		);
	}
	// Échap revient au tableau et rend le focus au dépôt quitté
	await page.keyboard.press('Escape');
	await expect(page.locator('.git-panel .m2-body')).toBeVisible();
	await expect(page.locator(`.git-panel [data-open-repo="${secondId}"]`)).toBeFocused();

	// Clavier Entrée sur le dépôt focalisé ouvre le détail, puis clic sur « ← TOUS LES DÉPÔTS » revient
	await page.keyboard.press('Enter');
	await expect(page.locator('.git-panel .large-grid')).toBeVisible();
	await returnBtn.click();
	await expect(page.locator('.git-panel .m2-body')).toBeVisible();
	await expect(page.locator(`.git-panel [data-open-repo="${secondId}"]`)).toBeFocused();

	// 4. AUTO à 7 et 20 dépôts -> Tableau (M2) + popovers « +N autres » (bandeau) et « +N calmes » (bas) + pluriels
	await setConfig({
		title: 'GIT//LOT5-7',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: { github: { repos: repos7, key: '${GITHUB_TOKEN}', severity: 'warning' } },
		layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
	});
	await page.setViewportSize({ width: 1430, height: 750 });
	await page.goto(`${baseUrl}/`);
	await expect(page.locator('.git-panel .m2-body')).toBeVisible();
	await expect(page.locator('.git-panel .m2-row')).toHaveCount(7);
	await expect(page.locator('.git-panel .git-aside')).toContainText('2 ÉCHECS');
	await expect(page.locator('.git-panel .git-aside')).not.toContainText(/req\/h/i);
	// Défaut 2 : les conflits PR sont détectés dès la vue d'ensemble sans ouvrir aucun dépôt.
	await expect(page.locator('.git-panel .git-aside')).toContainText('2 CONFLITS', {
		timeout: 12_000
	});

	// 20 dépôts : popovers « +N autres » et « +N calmes » + 4 tailles (850×700, 1040×940, 1430×750, 2560×1300)
	await setConfig({
		title: 'GIT//LOT5-20',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: { github: { repos: repos20, key: '${GITHUB_TOKEN}', severity: 'warning' } },
		layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
	});
	for (const [w, h] of /** @type {const} */ ([
		[850, 700],
		[1040, 940],
		[1430, 750],
		[2560, 1300]
	])) {
		await page.setViewportSize({ width: w, height: h });
		await page.goto(`${baseUrl}/`);
		await expect(page.locator('.git-panel .m2-body')).toBeVisible();
		await page.waitForTimeout(180);
		const audit = await auditGitCard(page);
		expect(audit.docOverflowX, `20 dépôts ${w}×${h} docOverflowX`).toBeLessThanOrEqual(2);
		expect(audit.panelOverflowX, `20 dépôts ${w}×${h} overflowX`).toBeLessThanOrEqual(2);
		expect(audit.panelOverflowY, `20 dépôts ${w}×${h} overflowY`).toBeLessThanOrEqual(2);
		expect(audit.overlaps, `20 dépôts ${w}×${h} overlaps`).toEqual([]);
	}

	// Teste les deux popovers à 1430×750 (20 dépôts)
	await page.setViewportSize({ width: 1430, height: 750 });
	await page.goto(`${baseUrl}/`);
	const bannerMore = page.locator('.git-panel .banner-more-btn');
	await expect(bannerMore).toBeVisible();
	await expect(bannerMore).toContainText(/\+\d+\s+autre/);
	await bannerMore.click();
	const bannerPop = page.locator('.m2-banner .ov-popover:popover-open');
	await expect(bannerPop).toBeVisible();
	expect(await bannerPop.locator('.ov-pop-row').count()).toBeGreaterThanOrEqual(7);
	await page.keyboard.press('Escape');
	await expect(bannerPop).toHaveCount(0);

	const tableMore = page.locator('.git-panel .ov-more-btn');
	await expect(tableMore).toBeVisible();
	await tableMore.click();
	const tablePop = page.locator('.ov-more-wrap .ov-popover:popover-open');
	await expect(tablePop).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(tablePop).toHaveCount(0);

	// 5. Tailles 850×700, 1040×940, 1430×750, 2560×1300 sur Tuiles (6 dépôts) aussi
	await setConfig({
		title: 'GIT//LOT5-TILES',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: { github: { repos: repos6, key: '${GITHUB_TOKEN}', severity: 'warning' } },
		layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
	});
	for (const [w, h] of /** @type {const} */ ([
		[850, 700],
		[1040, 940],
		[1430, 750],
		[2560, 1300]
	])) {
		await page.setViewportSize({ width: w, height: h });
		await page.goto(`${baseUrl}/`);
		await expect(page.locator('.git-panel .m1-body')).toBeVisible();
		await page.waitForTimeout(180);
		const audit = await auditGitCard(page);
		expect(audit.docOverflowX, `6 dépôts ${w}×${h} docOverflowX`).toBeLessThanOrEqual(2);
		expect(audit.panelOverflowX, `6 dépôts ${w}×${h} overflowX`).toBeLessThanOrEqual(2);
		expect(audit.panelOverflowY, `6 dépôts ${w}×${h} overflowY`).toBeLessThanOrEqual(2);
		expect(audit.overlaps, `6 dépôts ${w}×${h} overlaps`).toEqual([]);
	}

	// 6. Visite extérieure avec 2 publics + 5 privés : AUTO compte les publics seuls -> Tuiles de 2 dépôts, 0 fuite
	await setConfig({
		title: 'GIT//LOT5-OUT',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: {
				repos: [
					'nova/priv-lot5-1',
					'nova/holo-relay',
					'nova/priv-lot5-2',
					'nova/pulse-agent',
					'nova/priv-lot5-3',
					'nova/priv-lot5-4',
					'nova/priv-lot5-5'
				],
				key: '${GITHUB_TOKEN}',
				severity: 'warning'
			}
		},
		layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
	});
	const outApi = await (
		await request.get(`${baseUrl}/api/widgets/git`, {
			headers: { 'x-forwarded-for': '203.0.113.7' }
		})
	).json();
	expect(outApi.data.repos.map((/** @type {any} */ r) => r.id)).toEqual([
		'nova/holo-relay',
		'nova/pulse-agent'
	]);
	expect(JSON.stringify(outApi)).not.toContain('priv-lot5');
	expect(JSON.stringify(outApi)).not.toContain(TOKEN_MARKER);

	await page.setViewportSize({ width: 1430, height: 750 });
	await page.goto(`${baseUrl}/?zone=outside`);
	await expect(page.locator('.git-panel .m1-body')).toBeVisible();
	await expect(page.locator('.git-panel .git-tile')).toHaveCount(2);
	await expect(page.locator('.git-panel .ov-more-btn')).toHaveCount(0);
	await expect(page.locator('.git-panel .gear')).toHaveCount(0);
	expect(await page.locator('body').textContent()).not.toContain('priv-lot5');

	// 7. Tactile (pointer: coarse -> cibles >= 44 px) et mouvement réduit sur 20 dépôts
	await setConfig({
		title: 'GIT//LOT5-TOUCH',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: { github: { repos: repos20, key: '${GITHUB_TOKEN}', severity: 'warning' } },
		layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
	});
	const touchCtx = await browser.newContext({
		hasTouch: true,
		isMobile: true,
		viewport: { width: 1040, height: 940 },
		reducedMotion: 'reduce'
	});
	try {
		const tp = await touchCtx.newPage();
		await tp.goto(`${baseUrl}/`);
		await expect(tp.locator('.git-panel .m2-body')).toBeVisible();
		await tp.waitForTimeout(200);
		const rowBoxT = await tp.locator('.git-panel .m2-row').first().boundingBox();
		expect(rowBoxT?.height ?? 0, 'ligne tableau tactile >= 44 px').toBeGreaterThanOrEqual(44);
		const bmBox = await tp.locator('.git-panel .banner-more-btn').boundingBox();
		expect(bmBox?.height ?? 0, 'bouton +N autres tactile >= 44 px').toBeGreaterThanOrEqual(44);
		const moreBox = await tp.locator('.git-panel .ov-more-btn').boundingBox();
		expect(moreBox?.height ?? 0, 'bouton +N calmes tactile >= 44 px').toBeGreaterThanOrEqual(44);
		// Au doigt (hover: none), le 1er tap active la carte et le 2e ouvre le dépôt -> bouton retour >= 44 px
		await tp.locator('.git-panel .m2-row').first().click();
		await tp.locator('.git-panel .m2-row').first().click();
		await expect(tp.locator('.git-host .click-return-btn')).toBeVisible();
		const retBoxT = await tp.locator('.git-host .click-return-btn').boundingBox();
		expect(retBoxT?.height ?? 0, 'bouton retour tactile >= 44 px').toBeGreaterThanOrEqual(44);
		const auditT = await auditGitCard(tp);
		expect(auditT.panelOverflowX).toBeLessThanOrEqual(2);
		expect(auditT.panelOverflowY).toBeLessThanOrEqual(2);
	} finally {
		await touchCtx.close();
	}
});

test('défaut 1 : le dépôt ouvert se met à jour en direct (nouvel échec + conflit résolu) puis retour à l’ensemble', async ({
	page
}) => {
	test.setTimeout(90_000);
	state.mainFail = false;
	state.holoConflict = true;
	try {
		await setConfig({
			title: 'GIT//LIVE-REFRESH',
			locale: 'fr-FR',
			appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
			providers: {
				github: {
					repos: ['nova/holo-relay', 'nova/pulse-agent'],
					key: '${GITHUB_TOKEN}',
					severity: 'warning'
				}
			},
			layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
		});
		await page.setViewportSize({ width: 1430, height: 750 });
		await page.goto(`${baseUrl}/`);
		await expect(page.locator('.git-panel .m1-body')).toBeVisible();
		await expect(page.locator('.git-panel .git-aside')).toContainText('1 CONFLIT', {
			timeout: 10_000
		});

		// Ouvre nova/holo-relay en détail : main sain et PR #139 en conflit
		await page.locator('.git-panel .git-tile[data-open-repo="nova/holo-relay"]').click();
		await expect(page.locator('.git-panel .large-grid')).toBeVisible();
		await expect(page.locator('.git-panel .pr-row.pr-conflict')).toHaveCount(1);
		await expect(page.locator('.git-panel .run-row.main-fail')).toHaveCount(0);

		// Change la réponse du faux GitHub pendant que le dépôt reste OUVERT (sans recharger la page)
		state.mainFail = true;
		state.holoConflict = false;
		// Déclenche un nouveau relevé côté serveur + client (changement de gravité -> nouvelle révision)
		await setConfig({
			title: 'GIT//LIVE-REFRESH',
			locale: 'fr-FR',
			appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
			providers: {
				github: {
					repos: ['nova/holo-relay', 'nova/pulse-agent'],
					key: '${GITHUB_TOKEN}',
					severity: 'critical'
				}
			},
			layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
		});

		// Le dépôt ouvert se met à jour en direct : nouvel échec visible, conflit résolu disparu
		await expect(page.locator('.git-panel .run-row.main-fail')).toHaveCount(1, { timeout: 15_000 });
		await expect(page.locator('.git-panel .pr-row.pr-conflict')).toHaveCount(0, {
			timeout: 15_000
		});

		// Retour à la vue d'ensemble : l'échec est affiché et aucun conflit ne persiste
		await page.locator('.git-host .click-return-btn').click();
		await expect(page.locator('.git-panel .m1-body')).toBeVisible();
		await expect(page.locator('.git-panel .git-aside')).toContainText('1 ÉCHEC');
		await expect(page.locator('.git-panel .git-aside')).not.toContainText(/CONFLIT/i);
	} finally {
		state.mainFail = true;
		state.holoConflict = true;
	}
});

test('relecture 7c0cebd — défauts 1 & 2 : subgrid aligné (<= 1 px) et hauteur remplie (< 40 px eq. 16 px) à 900 / 1460 / 2560', async ({
	page
}) => {
	test.setTimeout(120_000);
	state.mainFail = true;
	state.holoConflict = true;

	const repos7 = [
		'nova/holo-relay',
		'nova/edge-proxy',
		'nova/pulse-agent',
		'kestrel/log-sink',
		'kestrel/net-probe',
		'atlas/svc-01', // sans version
		'orbital/synth-themes'
	];
	const repos14 = [
		...repos7,
		'atlas/svc-02',
		'atlas/svc-03', // pré-version longue v1.3.0-rc.1
		'atlas/svc-04',
		'atlas/svc-05',
		'atlas/svc-06',
		'atlas/svc-07',
		'atlas/svc-08'
	];
	const repos20 = [
		...repos14,
		'atlas/svc-09',
		'atlas/svc-10',
		'atlas/svc-11',
		'atlas/svc-12',
		'atlas/svc-13',
		'atlas/svc-14'
	];

	const viewports = /** @type {const} */ ([
		[900, 800],
		[1460, 880],
		[2560, 1440]
	]);

	for (const [label, list] of /** @type {const} */ ([
		['7 dépôts', repos7],
		['14 dépôts', repos14]
	])) {
		await setConfig({
			title: 'GIT//ALIGN',
			locale: 'fr-FR',
			appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
			providers: { github: { repos: list, key: '${GITHUB_TOKEN}', severity: 'warning' } },
			layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
		});
		for (const [w, h] of viewports) {
			await page.setViewportSize({ width: w, height: h });
			await page.goto(`${baseUrl}/`);
			await expect(page.locator('.git-panel .m2-body')).toBeVisible();
			await page.waitForTimeout(250);

			const metrics = await page.evaluate(() => {
				const body = document.querySelector('.git-panel .m2-body');
				const thead = document.querySelector('.git-panel .m2-thead');
				const rows = [...document.querySelectorAll('.git-panel .m2-row')];
				if (!body || !thead || !rows.length) return null;
				const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
				const headCells = [...thead.children];
				const colCount = headCells.length;
				/** @type {number[]} */
				const maxDeltas = [];
				for (let c = 0; c < colCount; c += 1) {
					const isRight = headCells[c].classList.contains('col-num');
					const edges = [
						isRight
							? headCells[c].getBoundingClientRect().right
							: headCells[c].getBoundingClientRect().left
					];
					for (const row of rows) {
						const cell = row.children[c];
						if (!cell) continue;
						const r = cell.getBoundingClientRect();
						edges.push(isRight ? r.right : r.left);
					}
					maxDeltas.push(Math.max(...edges) - Math.min(...edges));
				}
				const bodyRect = body.getBoundingClientRect();
				const lastRowRect = rows[rows.length - 1].getBoundingClientRect();
				const bottomVoid = bodyRect.bottom - lastRowRect.bottom;
				return { colCount, maxDeltas, bottomVoid, rootPx };
			});
			expect(metrics, `${label} ${w}×${h}`).not.toBeNull();
			for (let c = 0; c < (metrics?.colCount ?? 0); c += 1) {
				expect(
					metrics?.maxDeltas[c] ?? 99,
					`${label} ${w}×${h} col ${c} écart alignement <= 1 px`
				).toBeLessThanOrEqual(1);
			}
			if (list.length === 7) {
				const maxVoid = 40 * ((metrics?.rootPx ?? 16) / 16);
				expect(
					metrics?.bottomVoid ?? 999,
					`7 dépôts ${w}×${h} vide bas (${metrics?.bottomVoid?.toFixed(1)} px <= ${maxVoid.toFixed(1)} px)`
				).toBeLessThanOrEqual(maxVoid);
			}
			const audit = await auditGitCard(page);
			expect(audit.panelOverflowX, `${label} ${w}×${h} overflowX`).toBeLessThanOrEqual(2);
			expect(audit.panelOverflowY, `${label} ${w}×${h} overflowY`).toBeLessThanOrEqual(2);
			expect(audit.overlaps, `${label} ${w}×${h} overlaps`).toEqual([]);
		}
	}

	// Vérifie aussi 20 dépôts à 900×800, 1460×880 et 2560×1440 : zéro débordement ni recouvrement
	await setConfig({
		title: 'GIT//ALIGN-20',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: { github: { repos: repos20, key: '${GITHUB_TOKEN}', severity: 'warning' } },
		layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
	});
	for (const [w, h] of viewports) {
		await page.setViewportSize({ width: w, height: h });
		await page.goto(`${baseUrl}/`);
		await expect(page.locator('.git-panel .m2-body')).toBeVisible();
		await page.waitForTimeout(250);
		const audit = await auditGitCard(page);
		expect(audit.panelOverflowX, `20 dépôts ${w}×${h} overflowX`).toBeLessThanOrEqual(2);
		expect(audit.panelOverflowY, `20 dépôts ${w}×${h} overflowY`).toBeLessThanOrEqual(2);
		expect(audit.overlaps, `20 dépôts ${w}×${h} overlaps`).toEqual([]);
	}
});

test('relecture 7c0cebd — défaut 3 : rechargement immédiat depuis le cache (6 matrices + conflits, 0 appel GitHub, extérieur isolé)', async ({
	page
}) => {
	test.setTimeout(90_000);
	state.mainFail = true;
	state.holoConflict = true;

	const repos6 = [
		'nova/holo-relay',
		'nova/edge-proxy',
		'nova/pulse-agent',
		'kestrel/log-sink',
		'kestrel/net-probe',
		'atlas/svc-01'
	];

	await setConfig({
		title: 'GIT//RELOAD-CACHE',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: {
				repos: [...repos6, 'nova/priv-lot5-1'],
				key: '${GITHUB_TOKEN}',
				severity: 'warning'
			}
		},
		layouts: {
			desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1, options: { view: 'tiles' } }] },
			desks: []
		}
	});

	await page.setViewportSize({ width: 1460, height: 880 });
	await page.goto(`${baseUrl}/`);
	await expect(page.locator('.git-panel .m1-body')).toBeVisible();
	// Attend que toutes les matrices d'activité et les 2 conflits soient chargés dans le cache du lecteur GitHub.
	await expect(page.locator('.git-panel .tile-act-empty')).toHaveCount(0, { timeout: 25_000 });
	await expect(page.locator('.git-panel .git-aside')).toContainText('2 CONFLITS', {
		timeout: 10_000
	});

	// Rechargement complet de la page : 0 appel supplémentaire au faux GitHub, toutes les matrices et conflits immédiats.
	const hitsBeforeReload = state.hits;
	await page.reload();
	await expect(page.locator('.git-panel .m1-body')).toBeVisible();
	await expect(page.locator('.git-panel .tile-act-empty')).toHaveCount(0);
	await expect(page.locator('.git-panel .git-aside')).toContainText('2 CONFLITS');
	expect(state.hits, '0 appel GitHub supplémentaire au rechargement').toBe(hitsBeforeReload);

	// Visite extérieure : aucun dépôt privé ni trafic, tout en profitant du cache des dépôts publics.
	await page.goto(`${baseUrl}/?zone=outside`);
	await expect(page.locator('.git-panel .m1-body')).toBeVisible();
	await expect(page.locator('.git-panel .git-tile')).toHaveCount(6);
	await expect(page.locator('.git-panel .tile-act-empty')).toHaveCount(0);
	expect(await page.locator('body').textContent()).not.toContain('priv-lot5');
});

test('point 2 : tableau forcé à 3 dépôts en 900×800 — le titre long du commit s’affiche entier sur > 2 lignes sans coupure', async ({
	page
}) => {
	await setConfig({
		title: 'GIT//TABLE-3',
		locale: 'fr-FR',
		appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
		providers: {
			github: {
				repos: ['nova/holo-relay', 'nova/pulse-agent', 'atlas/svc-01'],
				key: '${GITHUB_TOKEN}',
				severity: 'warning'
			}
		},
		layouts: {
			desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1, options: { view: 'table' } }] },
			desks: []
		}
	});
	await page.setViewportSize({ width: 900, height: 800 });
	await page.goto(`${baseUrl}/`);
	await expect(page.locator('.git-panel .m2-body')).toBeVisible();
	await page.waitForTimeout(250);

	const check = await page.evaluate(() => {
		const row = document.querySelector('.git-panel .m2-row[data-open-repo="atlas/svc-01"]');
		const box = row?.querySelector('.c-msg-tall-box');
		const msg = row?.querySelector('.c-msg-tall');
		if (!row || !box || !msg) return null;
		return {
			rowH: row.getBoundingClientRect().height,
			boxClientH: box.clientHeight,
			msgScrollH: msg.scrollHeight,
			overflowAttr: box.getAttribute('data-overflow')
		};
	});
	expect(check).not.toBeNull();
	expect(check?.rowH ?? 0, 'ligne haute >= 120 px à 3 dépôts en 900×800').toBeGreaterThanOrEqual(
		120
	);
	expect(
		(check?.msgScrollH ?? 999) - (check?.boxClientH ?? 0),
		'le titre long du commit tient entièrement sans être coupé après 2 lignes'
	).toBeLessThanOrEqual(2);
	const audit = await auditGitCard(page);
	expect(audit.panelOverflowX).toBeLessThanOrEqual(2);
	expect(audit.panelOverflowY).toBeLessThanOrEqual(2);
});

for (const scale of [100, 125]) {
	test(`dépôt seul, échelle ${scale} : colonnes à la même hauteur, titres entiers, compteurs au bord de la colonne de droite`, async ({
		browser
	}) => {
		test.setTimeout(120_000);
		const lab = await browser.newPage();
		for (const [repo, hide, densities] of /** @type {[string, string[], number[]][]} */ ([
			['nova/version-longue', [], [1, 1.25, 1.5]],
			['nova/user-real', [], [1, 1.25, 1.5]],
			['nova/user-real', ['activity'], [1]],
			['nova/user-real', ['prs'], [1]]
		])) {
			await setConfig({
				title: 'GIT//COLONNES',
				locale: 'fr-FR',
				appearance: { theme: 'jaune', background: 'oled', cards: 'holo', cardTitle: 'tab', scale },
				providers: {
					github: {
						repos: [repo, 'nova/inexistant-priv'],
						key: '${GITHUB_TOKEN}',
						severity: 'warning'
					}
				},
				layouts: {
					desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1, options: { hide } }] },
					desks: []
				}
			});
			for (const density of densities) {
				const page = await browser.newPage({ deviceScaleFactor: density });
				await page.goto(`${baseUrl}/`);
				await expect(page.locator('.git-panel .git-tile')).toBeVisible();
				await expect(page.locator('.git-panel .tile-act-empty')).toHaveCount(0, {
					timeout: 25_000
				});
				let split = 0;
				for (const [width, height, card] of /** @type {[number, number, string?][]} */ ([
					[820, 770],
					[1085, 1090],
					[1460, 880],
					[2560, 1440],
					// Une carte parmi d'autres sur un écran 1440p.
					[2560, 1440, 'width: 793px; height: 728px']
				])) {
					await page.setViewportSize({ width, height });
					await page
						.locator('.git-panel')
						.evaluate((el, css) => (el.style.cssText = css), card ?? '');
					await page.locator('.git-panel .git-tile').hover({ position: { x: 5, y: 5 } });
					await page.waitForTimeout(260);
					const label = `${repo} ${card ?? `${width}×${height}`}, densité ${density}, sans ${hide.join() || 'rien'}`;
					const [left, right] = await columnInk(page, lab);
					// Assez de place pour tout : une seule colonne, rien à aligner.
					if (!left) continue;
					split += 1;
					expect(Math.abs(left[0].top - right[0].top), label).toBeLessThanOrEqual(1);
					// Un titre rogné par le haut de sa colonne perd une rangée sur celui d'en dessous. La phrase qui dit « aucune
					// PR » ne se compare pas : la pointe de son A est trop fine.
					if (repo === 'nova/version-longue')
						expect(right[0].height, label).toBeGreaterThanOrEqual(right[1].height);
					const meta = await page.evaluate(() => {
						const box = (/** @type {string} */ css) => {
							const el = /** @type {Element} */ (document.querySelector(`.git-panel ${css}`));
							const { left, right, top, bottom } = el.getBoundingClientRect();
							return { left, right, top, bottom, hidden: el.scrollWidth - el.clientWidth };
						};
						return {
							version: box('.tile-rel'),
							counts: box('.tile-counts'),
							column: box('.tile-solo-right'),
							first: box('.tile-counts > *'),
							tile: box('.git-tile')
						};
					});
					expect(Math.abs(meta.first.left - meta.column.left), label).toBeLessThanOrEqual(1);
					expect(meta.version.right, label).toBeLessThanOrEqual(meta.counts.left);
					expect(meta.version.hidden, label).toBeLessThanOrEqual(1);
					expect(meta.counts.right, label).toBeLessThanOrEqual(meta.tile.right);
					expect(Math.max(meta.version.bottom, meta.counts.bottom), label).toBeLessThanOrEqual(
						meta.column.top
					);
				}
				expect(
					split,
					`${repo}, densité ${density} : deux colonnes au moins une fois`
				).toBeGreaterThan(0);
				await page.close();
			}
		}
		await lab.close();
	});
}

test('point B : tuiles Git grille complète, vide mesuré avant le pied, zéro coupe franche, dépôt illisible en bande basse (5 tailles × 2/3/4/6 dépôts)', async ({
	page
}) => {
	test.setTimeout(240_000);
	state.mainFail = true;
	state.holoConflict = true;

	const repos2 = ['nova/user-real', 'nova/inexistant-priv'];
	const repos2Short = ['nova/holo-relay', 'nova/inexistant-priv'];
	const repos3 = ['nova/user-real', 'nova/holo-relay', 'nova/tiny-one'];
	const repos4 = ['nova/user-real', 'nova/holo-relay', 'nova/tiny-one', 'nova/inexistant-priv'];
	const repos6 = [
		'nova/user-real',
		'nova/holo-relay',
		'nova/tiny-one',
		'nova/edge-proxy',
		'kestrel/log-sink',
		'nova/inexistant-priv'
	];

	const viewports = /** @type {const} */ ([
		[900, 800],
		[1085, 1090],
		[1460, 880],
		[1920, 1080],
		[2560, 1440]
	]);

	for (const [label, list, expectUnreadable, expectSolo] of /** @type {const} */ ([
		['2 dépôts (1 lisible + 1 illisible)', repos2, true, true],
		['2 dépôts courts (holo-relay + illisible)', repos2Short, true, true],
		['3 dépôts', repos3, false, false],
		['4 dépôts (dont 1 illisible)', repos4, true, false],
		['6 dépôts (dont 1 illisible)', repos6, true, false]
	])) {
		await setConfig({
			title: 'GIT//POINT-B',
			locale: 'fr-FR',
			appearance: { theme: 'jaune', background: 'oled', cards: 'holo' },
			providers: { github: { repos: list, key: '${GITHUB_TOKEN}', severity: 'warning' } },
			layouts: { desktop: { columns: ['1fr'], widgets: [{ type: 'git', col: 1 }] }, desks: [] }
		});
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto(`${baseUrl}/`);
		await expect(page.locator('.git-panel .m1-body')).toBeVisible();
		await expect(page.locator('.git-panel .tile-act-empty')).toHaveCount(0, { timeout: 25_000 });

		const hitsAfterLoad = state.hits;
		for (const [w, h] of viewports) {
			await page.setViewportSize({ width: w, height: h });
			await page.waitForTimeout(260);

			const res = await page.evaluate(
				({ totalRepos, hasUnreadable, isSolo }) => {
					const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
					const tiles = [...document.querySelectorAll('.git-panel .git-tile')];
					const unreadableRows = [...document.querySelectorAll('.git-panel .unreadable-row')];
					const moreBtn = document.querySelector('.git-panel .ov-more-btn');
					/** @type {string[]} */
					const issues = [];

					if (tiles.length + unreadableRows.length !== totalRepos) {
						issues.push(
							`dépôts affichés ${tiles.length}+${unreadableRows.length} != ${totalRepos}`
						);
					}
					if (moreBtn) {
						issues.push(
							`bouton +N calmes présent alors que <= 6 dépôts (${moreBtn.textContent?.trim()})`
						);
					}
					if (hasUnreadable) {
						if (unreadableRows.length !== 1) {
							issues.push(`unreadableRows ${unreadableRows.length} != 1`);
						} else {
							const txt = unreadableRows[0].textContent ?? '';
							if (!txt.includes('Dépôt privé ou introuvable')) {
								issues.push('bande illisible sans message LAN attendu');
							}
							if (txt.includes('Aucun commit récent')) {
								issues.push('bande illisible affiche Aucun commit récent');
							}
						}
					}
					if (isSolo) {
						const solo = document.querySelector('.git-panel .git-tile.is-solo');
						const cols = [...(solo?.querySelectorAll('.tile-solo-cols > *') ?? [])];
						const kinds = cols.map((col) =>
							[...col.children].map((block) =>
								block.matches('.tile-activity')
									? 'matrice'
									: (block
											.querySelector('.item-sha, .item-num, .cw-dot')
											?.className.split(' ')[0] ?? 'vide')
							)
						);
						// 15 commits et 10 actions : deux colonnes ; trop creuses (4K, ou 3 actions), elles s'empilent.
						if (
							solo?.getAttribute('data-open-repo') === 'nova/user-real' &&
							innerWidth < 2560 &&
							!cols.length
						) {
							issues.push('dépôt solo lisible non affiché en 2 colonnes');
						}
						if (cols.length) {
							if (kinds[0].join() !== 'matrice,cw-dot') issues.push(`colonne gauche : ${kinds[0]}`);
							if (!/^(item-num|vide),item-sha$/.test(kinds[1].join()))
								issues.push(`colonne droite : ${kinds[1]}`);
						}
						for (const box of cols.length
							? cols
							: solo
								? [...solo.querySelectorAll('.tile-rich')]
								: []) {
							if (box.scrollHeight > box.clientHeight + 2) issues.push('colonne rognée');
							[...box.children].forEach((block, i) => {
								const line = parseFloat(getComputedStyle(block).borderTopWidth) > 0;
								if (line !== i > 0) issues.push(`séparateur du bloc ${i} : ${line}`);
							});
						}
					}

					for (const tile of tiles) {
						const repoId = tile.getAttribute('data-open-repo') ?? '?';
						const rect = tile.getBoundingClientRect();
						const mat = tile.querySelector('.tile-matrix');
						if (mat) {
							const mr = mat.getBoundingClientRect();
							if (mr.height / rect.height > 0.305) {
								issues.push(
									`${repoId}: matrix ratio ${(mr.height / rect.height).toFixed(2)} > 0.30`
								);
							}
							const cell = mat.querySelector('.m-cell');
							if (cell) {
								const cr = cell.getBoundingClientRect();
								const aspect = cr.width / Math.max(0.1, cr.height);
								if (aspect < 0.6 || aspect > 1.7) {
									issues.push(`${repoId}: cell aspect ${aspect.toFixed(2)} out of [0.6, 1.7]`);
								}
							}
						}

						// Mesure du vide réel entre la dernière ligne de contenu et le haut du pied (.tile-prs)
						const padB = parseFloat(getComputedStyle(tile).paddingBottom) || 0;
						const foot = tile.querySelector(':scope > .tile-prs');
						const limitBottom = foot ? foot.getBoundingClientRect().top : rect.bottom - padB;
						let contentBottom = rect.top;
						const soloCols = tile.querySelector(':scope > .tile-solo-cols');
						if (soloCols) {
							// La colonne la moins remplie décide.
							contentBottom = Math.min(
								...[...soloCols.children].map(
									(col) => (col.lastElementChild ?? col).getBoundingClientRect().bottom
								)
							);
						} else {
							const rich = tile.querySelector(':scope > .tile-rich');
							const commit = tile.querySelector(':scope > .tile-commit');
							if (rich && rich.lastElementChild) {
								contentBottom = rich.lastElementChild.getBoundingClientRect().bottom;
							} else if (commit) {
								contentBottom = commit.getBoundingClientRect().bottom;
							}
						}
						const voidBeforeFoot = limitBottom - contentBottom;
						const hasUnshownItems = repoId === 'nova/user-real';
						if (hasUnshownItems) {
							const maxVoid = 48 * (rootPx / 16);
							// Vérifie si tous les 15 commits + 10 actions sont déjà affichés
							const shownItems = tile.querySelectorAll('.tile-item').length;
							if (shownItems < 25 && voidBeforeFoot > maxVoid) {
								issues.push(
									`${repoId}: voidBeforeFoot ${voidBeforeFoot.toFixed(1)}px > ${maxVoid.toFixed(1)}px (shown ${shownItems}/25)`
								);
							}
						}

						// Écart entre deux sections voisines <= 32 px équivalent racine 16 (groupées en haut, jamais séparées par un trou)
						const maxSecGap = 32 * (rootPx / 16);
						for (const container of tile.querySelectorAll(
							'.tile-rich, .tile-solo-right, .tile-solo-left'
						)) {
							const secs = [
								...container.querySelectorAll(':scope > .tile-sec, :scope > .tile-empty-line')
							];
							for (let i = 1; i < secs.length; i += 1) {
								const prev = secs[i - 1].getBoundingClientRect();
								const curr = secs[i].getBoundingClientRect();
								const gapPx = curr.top - prev.bottom;
								if (gapPx > maxSecGap) {
									issues.push(
										`${repoId}: écart entre sections ${gapPx.toFixed(1)}px > ${maxSecGap.toFixed(1)}px`
									);
								}
							}
						}

						// Aucun titre coupé net (soit 2 lignes sans coupe, soit .cw-clip avec défilement doux)
						for (const titleEl of tile.querySelectorAll('.item-title')) {
							const cs = getComputedStyle(titleEl);
							const isClippedNoScroll =
								!titleEl.classList.contains('cw-clip') &&
								!titleEl.classList.contains('is-wrap') &&
								titleEl.scrollWidth > titleEl.clientWidth + 2;
							if (isClippedNoScroll || cs.textOverflow === 'ellipsis') {
								issues.push(`${repoId}: titre coupé net ("${titleEl.textContent?.slice(0, 30)}")`);
							}
						}

						if (tile.scrollHeight > tile.clientHeight + 2) {
							issues.push(`${repoId}: tile overflow ${tile.scrollHeight - tile.clientHeight}px`);
						}
					}
					return { issues };
				},
				{ totalRepos: list.length, hasUnreadable: expectUnreadable, isSolo: expectSolo }
			);

			expect(res.issues, `${label} ${w}×${h}`).toEqual([]);
			const audit = await auditGitCard(page);
			expect(audit.panelOverflowX, `${label} ${w}×${h} overflowX`).toBeLessThanOrEqual(2);
			expect(audit.panelOverflowY, `${label} ${w}×${h} overflowY`).toBeLessThanOrEqual(2);
			expect(audit.overlaps, `${label} ${w}×${h} overlaps`).toEqual([]);
		}
		expect(state.hits, `${label} : 0 appel GitHub supplémentaire au redimensionnement`).toBe(
			hitsAfterLoad
		);
	}
});
