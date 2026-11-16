import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARD_SOURCES } from '#lib/config/instances.js';
import { basicAuth } from '#lib/sources/common.js';
import { SOURCES } from '#lib/sources/index.js';
import { SERVER_PARTS } from '#lib/sources/index.server.js';

test('fiches : un nom chacune, et chaque champ des réglages existe dans le schéma', () => {
	const ids = SOURCES.map((source) => source.id);
	assert.equal(new Set(ids).size, ids.length);
	for (const source of SOURCES) {
		for (const field of source.fields) {
			assert.ok(field.key in source.schema.entries, `${source.id}.${field.key}`);
		}
		for (const key of Object.keys(source.docs).filter(Boolean)) {
			assert.ok(key in source.schema.entries, `docs ${source.id}.${key}`);
		}
		// Une carte mal écrite dans une fiche ne recevrait jamais la source.
		for (const card of source.cards ?? [])
			assert.ok(card in CARD_SOURCES, `${source.id} : ${card}`);
		// Chaque source se teste : par sa requête, ou côté serveur.
		assert.ok(source.probe || SERVER_PARTS[source.id]?.probe, `test de ${source.id}`);
	}
	for (const id of Object.keys(SERVER_PARTS)) assert.ok(ids.includes(id), id);
});

test('fiches : l’en-tête Basic, accents compris, comme Buffer le faisait', () => {
	assert.equal(
		basicAuth('admin', 'mot-de-passé!'),
		`Basic ${Buffer.from('admin:mot-de-passé!').toString('base64')}`
	);
});
