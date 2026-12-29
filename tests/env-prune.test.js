import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'preemdesk-env-'));
const envPath = (process.env.PREEMDESK_ENV = join(dir, '.env'));
const configPath = (process.env.PREEMDESK_CONFIG = join(dir, 'preemdesk.yaml'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { pruneUnusedEnv, readUnusedEnv } = await import('#lib/config/load.server.js');

test('NETTOYER ne retire que la liste affichée, moins ce qui sert de nouveau', () => {
	writeFileSync(configPath, 'title: LAB\n');
	writeFileSync(envPath, 'VIEUX_JETON=exemple-un\nREVENU_JETON=exemple-deux\n');
	const shown = readUnusedEnv();
	assert.deepEqual(shown, ['REVENU_JETON', 'VIEUX_JETON']);

	// Entre l'affichage et CONFIRMER : une variable sert de nouveau, une autre ne sert pas encore.
	writeFileSync(configPath, 'title: LAB\nproviders: { ical: { url: "${REVENU_JETON}" } }\n');
	writeFileSync(envPath, `${readFileSync(envPath, 'utf8')}NOUVEAU_JETON=exemple-trois\n`);
	assert.deepEqual(pruneUnusedEnv(shown), { removed: ['VIEUX_JETON'], error: null });
	assert.equal(
		readFileSync(envPath, 'utf8'),
		'REVENU_JETON=exemple-deux\nNOUVEAU_JETON=exemple-trois\n'
	);
	assert.deepEqual(pruneUnusedEnv([]), { removed: [], error: null });
});
