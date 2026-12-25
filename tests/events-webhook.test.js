import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWebhookStore, parseEventPayload, terminalLineOf } from '#lib/events/webhook.js';
import { buildAlerts } from '#lib/providers/alerts.js';
import { openWithoutAuth } from '#lib/auth/page-auth.js';

test('parseEventPayload normalise niveaux, source, lien et clés par défaut', () => {
	const warn = parseEventPayload(
		{
			source: 'Restic NAS!',
			level: 'warn',
			title: 'Snapshot incomplet',
			message: 'errno 1 sur /data',
			href: 'https://nas.lan/restic',
			ttlMinutes: 120
		},
		1_000_000
	);
	assert.equal(warn.ok, true);
	if (!warn.ok) return;
	assert.equal(warn.event.kind, 'warning');
	assert.equal(warn.event.source, 'restic-nas');
	assert.equal(warn.event.raiseAlert, true);
	assert.equal(warn.event.blackbox, false);
	assert.equal(warn.event.href, 'https://nas.lan/restic');
	assert.equal(warn.event.id, 'webhook:restic-nas:snapshot-incomplet');

	const crit = parseEventPayload({ source: 'ansible', level: 'critical', title: 'Déploiement KO' });
	assert.equal(crit.ok, true);
	if (crit.ok) {
		assert.equal(crit.event.raiseAlert, true);
		assert.equal(crit.event.blackbox, true);
	}

	const bad = parseEventPayload({ title: 'X', href: 'javascript:alert(1)' });
	assert.equal(bad.ok, false);

	const badLevel = parseEventPayload({ title: 'X', level: 'nuclear' });
	assert.equal(badLevel.ok, false);
});

test('webhook store gère déduplication, expiration TTL et résolution ok', () => {
	const store = createWebhookStore();
	const now = 10_000_000;

	const first = parseEventPayload(
		{ source: 'restic', key: 'nas-backup', level: 'warning', title: 'Backup lent', ttlMinutes: 10 },
		now
	);
	assert.equal(first.ok, true);
	if (!first.ok) return;
	const r1 = store.ingest(first.event, now);
	assert.equal(r1.totalActive, 1);
	assert.equal(r1.alert?.severity, 'warning');
	assert.equal(r1.alert?.warn, true);

	// Mise à jour par la même clé : passe en critique sans dupliquer.
	const second = parseEventPayload(
		{
			source: 'restic',
			key: 'nas-backup',
			level: 'critical',
			title: 'Backup échoué',
			ttlMinutes: 10
		},
		now + 5_000
	);
	assert.equal(second.ok, true);
	if (!second.ok) return;
	const r2 = store.ingest(second.event, now + 5_000);
	assert.equal(r2.totalActive, 1);
	assert.equal(store.activeAlerts(now + 5_000)[0].severity, 'critical');

	// L'alerte remonte dans buildAlerts et respecte switchedOff/mute.
	const alerts = buildAlerts({ webhook: store.activeAlerts(now + 5_000) });
	assert.equal(alerts.length, 1);
	assert.equal(alerts[0].id, 'webhook:nas-backup');

	// Résolution via level: ok sur la même clé.
	const resolved = parseEventPayload(
		{ source: 'restic', key: 'nas-backup', level: 'ok', title: 'Backup OK' },
		now + 10_000
	);
	assert.equal(resolved.ok, true);
	if (!resolved.ok) return;
	const r3 = store.ingest(resolved.event, now + 10_000);
	assert.equal(r3.resolved, true);
	assert.equal(r3.totalActive, 0);
	assert.deepEqual(terminalLineOf(resolved.event), {
		kind: 'ok',
		text: '[restic] Backup OK'
	});

	// Expiration automatique après TTL.
	store.ingest(first.event, now);
	assert.equal(store.activeAlerts(now + 9 * 60_000).length, 1);
	assert.equal(store.activeAlerts(now + 11 * 60_000).length, 0);
});

test('/api/events est exempté du cookie de page (authentifié par Bearer dédié)', () => {
	assert.equal(openWithoutAuth('/api/events'), true);
});
