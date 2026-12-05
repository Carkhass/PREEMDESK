import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summaryOf, SUMMARY_TYPES } from '#lib/widgets/summary.js';
import { WIDGET_TYPES } from '#lib/widgets/types.js';
import { fetchMockWidgets } from '#lib/providers/mock.js';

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
