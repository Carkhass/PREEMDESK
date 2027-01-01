import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summaryOf, SUMMARY_TYPES } from '#lib/widgets/summary.js';
import { WIDGET_TYPES } from '#lib/widgets/types.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';
import { SOURCES } from '#lib/sources/index.js';
import { buildAlerts, severityChoices, severityOf } from '#lib/providers/alerts.js';
import { impactChain } from '#lib/providers/impact.js';
import * as v from 'valibot';

test('résumé : chaque carte sait se résumer, sur les données de démo, sans NaN', () => {
	// Les onglets ne sont pas une carte : leurs cartes se résument chacune.
	const types = WIDGET_TYPES.filter((type) => type !== 'tabs');
	assert.deepEqual(
		types.filter((type) => !SUMMARY_TYPES.includes(type)),
		[]
	);
	const widgets = fetchMockWidgets(types);
	for (const type of types) {
		const summary = summaryOf(type, widgets[type]);
		assert.ok(['ok', 'warn', 'down'].includes(summary.level), type);
		assert.doesNotMatch(`${summary.text} ${summary.short}`, /NaN|undefined|null/, type);
		// Les cartes de la démo ont toutes quelque chose à dire, sauf celles sans données factices.
		if (widgets[type].data) assert.ok(summary.text || summary.short, `${type} ne dit rien`);
	}
});

test('résumé : l’état suit la source, et les données le relèvent', () => {
	assert.deepEqual(summaryOf('node', undefined), { level: 'loading', text: '', short: '' });
	assert.deepEqual(summaryOf('node', { data: null, status: 'down' }), {
		level: 'down',
		text: 'hors ligne',
		short: '—'
	});
	// Un torrent bloqué : la source dit ok, la carte est en alerte.
	const stalled = summaryOf('downloads', {
		status: 'ok',
		data: { activeCount: 1, stalledCount: 2, down: 1_500_000 }
	});
	assert.equal(stalled.level, 'warn');
	assert.equal(stalled.short, '2 bloqués');
	assert.match(stalled.text, /1 actif · 2 bloqués · ↓ 1,5 Mo\/s/);
	// Un onduleur sur batterie est critique ; une source en panne ne redescend jamais.
	assert.equal(
		summaryOf('ups', {
			status: 'ok',
			data: { ups: [{ state: 'battery', charge: 80, power: 120 }] }
		}).level,
		'down'
	);
	assert.equal(
		summaryOf('containers', { status: 'down', data: { running: 1, total: 1 } }).level,
		'down'
	);
	// L'assistant : sa part du plafond du jour, en alerte une fois atteint.
	const spent = summaryOf('ai', { status: 'ok', data: { used: 50_000, budget: 200_000 } });
	assert.equal(spent.short, '25 %');
	assert.equal(spent.ratio, 0.25);
	assert.equal(
		summaryOf('ai', { status: 'ok', data: { used: 200_000, budget: 200_000 } }).level,
		'warn'
	);
	// Une forme inattendue ne casse rien : l'étiquette garde son état, sans phrase.
	assert.deepEqual(summaryOf('storage', { status: 'ok', data: { volumes: 'abc' } }), {
		level: 'ok',
		text: '',
		short: ''
	});
});

test('POULS : une source de confort (info) hors ligne reste silencieuse, critical/warning gardent leur effet', () => {
	// 1. gallery, facts et weather ont `severity: 'info'` par défaut et acceptent `severity` dans leur schéma
	for (const id of ['gallery', 'facts', 'weather']) {
		const src = SOURCES.find((s) => s.id === id);
		assert.equal(src?.severity, 'info', `${id} doit avoir severity: 'info' par défaut`);
		assert.equal(severityOf(id, {}), 'info', `severityOf('${id}') === 'info'`);
		assert.equal(
			severityOf('custom', { custom: { kind: id } }),
			'info',
			`instance nommée de ${id} hérite de info`
		);
		const base = id === 'weather' ? { city: 'Lyon' } : {};
		for (const sev of ['info', 'warning', 'critical']) {
			assert.doesNotThrow(() => v.parse(src.schema, { ...base, severity: sev }), `${id} ${sev}`);
		}
	}

	// 2. Galerie tombée en gravité `info` -> summaryOf reste 'ok' (NOMINAL), texte 'hors ligne', muted: true
	const infoOff = summaryOf('gallery', { status: 'down', data: null }, 'info');
	assert.equal(infoOff.level, 'ok');
	assert.equal(infoOff.text, 'hors ligne');
	assert.equal(infoOff.muted, true);
	// Via widget.severity directement (ex. LcdPanel / API)
	assert.equal(summaryOf('gallery', { status: 'down', data: null, severity: 'info' }).level, 'ok');

	// 3. Galerie en `critical` -> DÉGRADÉ (`level: 'down'`), en `warning` -> orange (`level: 'warn'`)
	assert.equal(summaryOf('gallery', { status: 'down', data: null }, 'critical').level, 'down');
	assert.equal(summaryOf('gallery', { status: 'down', data: null }, 'warning').level, 'warn');
	const critAlerts = buildAlerts(
		{ down: [{ id: 'gallery', name: 'Galerie d’images' }] },
		{ providers: { gallery: { severity: 'critical' } } }
	);
	assert.equal(critAlerts.length, 1);
	assert.equal(critAlerts[0].severity, 'critical');

	// 4. Plex / Jellyfin / Emby / Silo sont `critical` par défaut (tautulli reste `warning`) ; le YAML gagne toujours
	for (const id of ['plex', 'jellyfin', 'emby', 'silo']) {
		assert.equal(severityOf(id, {}), 'critical', `${id} doit être critical par défaut`);
	}
	assert.equal(severityOf('tautulli', {}), 'warning', 'tautulli reste warning');
	assert.equal(severityOf('plex', { plex: { severity: 'warning' } }), 'warning');
	assert.equal(
		summaryOf('plex-now', { status: 'down', data: null }, severityOf('plex', {})).level,
		'down'
	);
	assert.equal(
		summaryOf(
			'plex-now',
			{ status: 'down', data: null },
			severityOf('plex', { plex: { severity: 'warning' } })
		).level,
		'warn'
	);

	// 5. Carte Git : échec sur main suit la gravité de github (`warning` par défaut -> orange dans le POULS)
	const gitFailData = {
		repos: [{ id: 'a/b', mainCi: 'fail' }],
		summary: { total: 1, failCount: 1, reviewCount: 0, conflictCount: 0 }
	};
	assert.equal(
		summaryOf('git', { status: 'ok', data: gitFailData }, severityOf('github', {})).level,
		'warn'
	);
	assert.equal(summaryOf('git', { status: 'ok', data: gitFailData }, 'critical').level, 'down');

	// 6. Critique par nature (disque en défaut, quorum perdu, batterie) -> toujours rouge (`down`), même sur source `warning`
	assert.equal(
		summaryOf(
			'storage',
			{ status: 'ok', data: { volumes: [], disks: [{ health: 'fail' }] } },
			'warning'
		).level,
		'down'
	);
	assert.equal(
		summaryOf('node', { status: 'ok', data: { cluster: { quorate: false } } }, 'warning').level,
		'down'
	);
	assert.equal(
		summaryOf('ups', { status: 'ok', data: { ups: [{ state: 'battery', charge: 50 }] } }, 'warning')
			.level,
		'down'
	);

	// 7. Tuiles de Services : critical -> down, warning -> warn, info -> ok ; deux pannes -> la pire gagne
	assert.equal(
		summaryOf('services', {
			status: 'ok',
			data: { services: [{ name: 'A', state: 'off', severity: 'warning' }] }
		}).level,
		'warn'
	);
	assert.equal(
		summaryOf('services', {
			status: 'ok',
			data: { services: [{ name: 'A', state: 'off', severity: 'info' }] }
		}).level,
		'ok'
	);
	const mixedAlerts = buildAlerts(
		{
			down: [{ id: 'gallery', name: 'Galerie d’images' }],
			services: [{ name: 'Plex', state: 'off', meta: 'HTTP 502', severity: 'critical' }]
		},
		{ providers: { gallery: {} } }
	);
	assert.deepEqual(
		mixedAlerts.map((a) => a.id),
		['service:Plex']
	);
	const mixedServicesSummary = summaryOf('services', {
		status: 'ok',
		data: {
			services: [
				{ name: 'Galerie', state: 'off', severity: 'info' },
				{ name: 'Plex', state: 'off', severity: 'critical' }
			]
		}
	});
	assert.equal(mixedServicesSummary.level, 'down');
	assert.match(mixedServicesSummary.text, /1 en panne/);

	// 8. impactChain : racine info seule ignorée ; racine warning -> incident warning ; racine info avec enfant critique -> critical
	const infoAlone = impactChain([
		{ id: 'service:Galerie', name: 'Galerie', kind: 'service', down: true, severity: 'info' }
	]);
	assert.deepEqual(infoAlone, []);

	const warnOnly = impactChain([
		{ id: 'service:Radar', name: 'Radar', kind: 'service', down: true, severity: 'warning' }
	]);
	assert.equal(warnOnly.length, 1);
	assert.equal(warnOnly[0].severity, 'warning');

	const infoWithCriticalChild = impactChain([
		{ id: 'container:proxy', name: 'proxy', kind: 'container', down: true, severity: 'info' },
		{
			id: 'service:Plex',
			name: 'Plex',
			kind: 'service',
			parent: 'container:proxy',
			down: true,
			severity: 'critical'
		}
	]);
	assert.equal(infoWithCriticalChild.length, 1);
	assert.equal(infoWithCriticalChild[0].root.name, 'proxy');
	assert.equal(infoWithCriticalChild[0].severity, 'critical');
	assert.equal(infoWithCriticalChild[0].touched[0].name, 'Plex');
});

test('gravités par défaut : caddy, traefik, npm, homeassistant, adguard, pihole, technitium en critical + alertes secondaires inchangées', () => {
	const infraCritical = [
		'caddy',
		'traefik',
		'npm',
		'homeassistant',
		'adguard',
		'pihole',
		'technitium'
	];
	for (const id of infraCritical) {
		const src = SOURCES.find((s) => s.id === id);
		assert.equal(src?.severity, 'critical', `${id} doit avoir severity: 'critical' par défaut`);
		assert.equal(severityOf(id, {}), 'critical', `severityOf('${id}') === 'critical'`);
		// Priorité au YAML
		assert.equal(severityOf(id, { [id]: { severity: 'warning' } }), 'warning');
		assert.equal(severityOf(id, { [id]: { severity: 'info' } }), 'info');
		// Apparaît dans l'onglet GRAVITÉ (`severityChoices`)
		const choices = severityChoices({ [id]: {} });
		assert.deepEqual(choices, [{ id, severity: 'critical' }], `${id} dans severityChoices`);
		// Le schéma accepte `severity`
		const base =
			id === 'caddy' || id === 'traefik'
				? { url: 'http://192.0.2.10:8080' }
				: id === 'npm' || id === 'adguard'
					? { url: 'http://192.0.2.10:81', login: 'u!p' }
					: { url: 'http://192.0.2.10:8123', key: 'secret' };
		for (const sev of ['info', 'warning', 'critical']) {
			assert.doesNotThrow(() => v.parse(src.schema, { ...base, severity: sev }), `${id} ${sev}`);
		}
	}

	// Source injoignable -> critical ; alerte secondaire DNS (filtrage en pause) -> warning (pas élevée en critical)
	const dnsOutage = buildAlerts(
		{ checks: [{ name: 'AdGuard', source: 'adguard', ok: false, meta: 'injoignable' }] },
		{ providers: { adguard: {} } }
	);
	assert.equal(dnsOutage[0].severity, 'critical');

	const dnsPaused = buildAlerts(
		{ checks: [{ name: 'AdGuard', source: 'adguard', ok: false, meta: 'protection désactivée' }] },
		{ providers: { adguard: {} } }
	);
	assert.equal(dnsPaused[0].severity, 'warning', 'filtrage DNS en pause reste warning');

	// Certificat bientôt expiré (issu de caddy/traefik/npm) -> reste warning
	const certSoon = buildAlerts(
		{ certificates: { rows: [{ host: 'app.example.com', days: 7, state: 'soon', issuer: 'LE' }] } },
		{ providers: { caddy: {} } }
	);
	assert.equal(certSoon[0].severity, 'warning', 'certificat bientôt expiré reste warning');

	// Entité Home Assistant avec règle alert warning -> reste warning
	const haEntity = buildAlerts(
		{
			home: {
				data: {
					entities: {
						'sensor.cave': {
							id: 'sensor.cave',
							domain: 'sensor',
							name: 'Cave',
							numeric: 30,
							value: '30',
							unit: '°C'
						}
					}
				},
				specs: [{ entity: 'sensor.cave', alert: { above: 28 } }]
			}
		},
		{ providers: { homeassistant: {} } }
	);
	assert.equal(haEntity[0].severity, 'warning', 'alerte d’entité Home Assistant reste warning');
});
