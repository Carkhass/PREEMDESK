import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as v from 'valibot';
import { parse } from 'yaml';
import { magicPacket, wakeRows } from '#lib/actions/wake.server.js';
import { EditsSchema } from '#lib/config/schema.js';
import { applyEdits } from '#lib/config/write.js';

const NAS = 'aa:bb:cc:dd:ee:01';
const PC = 'aa:bb:cc:dd:ee:02';

/** @param {object} fields @returns {any} */
const device = (fields) => ({
	mac: PC,
	name: 'pc',
	kind: 'computer',
	link: null,
	online: false,
	...fields
});

test('réveil : six FF, puis seize fois l’adresse', () => {
	const packet = magicPacket(NAS);
	assert.equal(packet.length, 102);
	assert.equal(packet.subarray(0, 6).toString('hex'), 'ffffffffffff');
	assert.equal(packet.subarray(6).toString('hex'), 'aabbccddee01'.repeat(16));
});

test('réveil : les autorisés d’abord, puis ce qu’un paquet peut atteindre', () => {
	const rows = wakeRows(
		[NAS],
		[
			device({}),
			device({ mac: 'aa:bb:cc:dd:ee:03', name: 'portable', link: 'wifi' }),
			device({ mac: 'aa:bb:cc:dd:ee:04', name: 'tel', kind: 'phone' }),
			device({ mac: null, name: 'sans adresse' })
		],
		{ [NAS]: 'NAS' }
	);
	assert.deepEqual(rows, [
		// Plus vu de personne : il reste, sous son nom du YAML, sans état.
		{ mac: NAS, name: 'NAS', online: null, allowed: true },
		{ mac: PC, name: 'pc', online: false, allowed: false }
	]);
});

test('réveil : la liste s’écrit dans le YAML, mais pas par la route ouverte sans mot de passe', () => {
	const text = applyEdits('title: x\nactions: { wake: { port: 9009 } } # relais\n', {
		wakeDevices: [NAS]
	});
	assert.deepEqual(parse(text).actions, { wake: { port: 9009, devices: [NAS] } });
	assert.match(text, /# relais/);
	const edits = v.parse(EditsSchema, { revision: 1, wakeDevices: [NAS] });
	assert.ok(!('wakeDevices' in edits));
});
