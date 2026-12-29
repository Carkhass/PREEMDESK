import assert from 'node:assert/strict';
import test from 'node:test';
import { createAnonymizer, maskLan, maskTopology, measureOnly } from '../src/lib/export/mask.js';
import { inlineCssVars } from '../src/lib/export/svg-export.js';
import { MARK, markedHomelab, markedLan } from './fixtures/homelab.js';

test('masque : aucun champ libre du homelab ne passe, ni nom, ni adresse, ni numéro', () => {
	const { data, ips } = markedHomelab();
	const masked = JSON.stringify(maskTopology(data));
	assert.deepEqual(masked.match(MARK), null);
	for (const ip of ips) assert.ok(!masked.includes(ip), ip);
	assert.ok(!/73\d\d/.test(masked), 'numéro de VM');
	assert.ok(masked.includes('3 To / 4 To'));
	const lan = JSON.stringify(maskLan(markedLan()));
	assert.deepEqual(lan.match(MARK), null);
	assert.ok(!lan.includes('172.23.'));
});

test('masque : un même objet garde son faux nom, deux objets n’en partagent pas', () => {
	const mask = createAnonymizer();
	assert.equal(mask.name('Coffre', 'nas'), 'nas-01');
	assert.equal(mask.name('coffre', 'device'), 'nas-01');
	assert.equal(mask.name('INTERNET', 'internet'), 'INTERNET');
	assert.equal(mask.ip('10.0.0.5'), '192.0.2.1');
	assert.equal(mask.ip('10.0.0.6'), '192.0.2.2');
	assert.equal(mask.ip('10.0.0.5'), '192.0.2.1');
	assert.equal(mask.ip('fe80::1'), '2001:db8::1');
	assert.ok(!mask.ip('nas.exemple.fr').includes('nas'));
	const many = Array.from({ length: 900 }, (_, i) => mask.ip(`10.1.${i >> 8}.${i & 255}`));
	assert.equal(new Set(many).size, 900);
});

test('masque : une mesure reste, un texte écrit à la main s’efface', () => {
	for (const kept of ['18 ms', '26,4 To / 40 To', '66 %', '410 Ko/s'])
		assert.equal(measureOnly(kept), kept);
	for (const gone of ['chez Paul', '3 rue du Port', 'v2 maison', ''])
		assert.equal(measureOnly(gone), '');
});

test('inlineCssVars : résout les variables CSS et replis', () => {
	const vars = { '--acc': '#ffd400' };
	assert.equal(
		inlineCssVars('stroke: var(--acc); fill: var(--missing, #111);', vars),
		'stroke: #ffd400; fill: #111;'
	);
});
