import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hottest, leadsOf, MAX_LEADS, pulseOf } from '#lib/widgets/biomonitor.js';

/**
 * @param {string} name @param {unknown} cpu
 * @param {'ok' | 'warn' | 'down' | 'loading'} [level]
 */
const machine = (name, cpu, level = 'ok') => ({ names: [name], cpu, level });

test('biomoniteur : un tracé par machine, le rythme vient du CPU', () => {
	const { leads, more } = leadsOf([
		machine('nas', 0),
		machine('pve', 50),
		machine('pi', null, 'loading')
	]);
	assert.deepEqual(leads, [
		{ name: 'NAS', bpm: 40, state: 'ok' },
		{ name: 'PVE', bpm: 110, state: 'ok' },
		{ name: 'PI', bpm: null, state: 'quiet' }
	]);
	assert.equal(more, 0);
	// Deux rythmes qui se croisent ne permutent pas les tracés.
	const names = (/** @type {number} */ a, /** @type {number} */ b) =>
		leadsOf([machine('a', a), machine('b', b)]).leads.map((lead) => lead.name);
	assert.deepEqual(names(10, 60), names(60, 10));
	assert.deepEqual(pulseOf(leads, 'ok'), { name: '', bpm: 110, state: 'ok' });
	assert.deepEqual(pulseOf([], 'warn'), { name: '', bpm: null, state: 'warn' });
	assert.equal(pulseOf(leads, 'down').bpm, null);
});

test('biomoniteur : une machine lue par deux cartes fait un seul tracé', () => {
	const { leads } = leadsOf([
		{ ...machine('PVE-GARAGE', null, 'loading'), names: ['PVE-GARAGE', 'proxmox'] },
		{ ...machine('pve-garage', 50, 'warn'), names: ['pve-garage', 'glances'] },
		machine('nas', 0)
	]);
	assert.deepEqual(leads, [
		{ name: 'PVE-GARAGE', bpm: 110, state: 'warn' },
		{ name: 'NAS', bpm: 40, state: 'ok' }
	]);
});

test('biomoniteur : ce qui tombe est à plat en tête, sa machine souffre', () => {
	const machines = [{ ...machine('pve-01', 10), names: ['pve-01', 'proxmox'] }, machine('nas', 5)];
	const service = leadsOf(machines, ['gluetun', 'Gluetun'], ['PVE-01']).leads;
	assert.deepEqual(
		service.map((lead) => [lead.name, lead.state]),
		[
			['GLUETUN', 'down'],
			['PVE-01', 'warn'],
			['NAS', 'ok']
		]
	);
	// Une machine tombée a déjà son tracé, sous l'un ou l'autre de ses noms : pas un second.
	const host = leadsOf(machines, ['Proxmox']).leads;
	assert.deepEqual(
		host.map((lead) => [lead.name, lead.state, lead.bpm]),
		[
			['PVE-01', 'down', null],
			['NAS', 'ok', 47]
		]
	);
	const many = leadsOf(
		Array.from({ length: 9 }, (_, i) => machine(`m${i}`, i)),
		['x']
	);
	assert.equal(many.leads.length, MAX_LEADS);
	assert.equal(many.more, 4);
	assert.equal(many.leads[0].name, 'X');
});

test('biomoniteur : la mesure la plus chaude, rien sans température', () => {
	const node = {
		metrics: [
			{ label: 'cpu temp', value: '54 °C' },
			{ label: 'nvme', value: '61,4 °C', warn: true },
			{ label: 'swap', value: '90 / 8 G' }
		]
	};
	assert.deepEqual(hottest([node, null], [{ disks: [{ temp: 40 }, { temp: null }] }]), {
		value: 61,
		warn: true
	});
	assert.deepEqual(hottest([], [{ disks: [{ temp: 38 }] }]), { value: 38, warn: false });
	assert.equal(hottest([{ metrics: [{ value: '—' }] }], [undefined]), null);
});
