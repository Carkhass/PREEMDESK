import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Démarre Preemdesk dans le même processus Node avec un dossier temporaire isolé pour Playwright.
 * Un seul PID évite les processus enfants orphelins lors de l'arrêt par Playwright sous Windows.
 */
const port = process.env.E2E_PORT || '4174';
const dir = mkdtempSync(join(tmpdir(), 'preemdesk-e2e-'));
const configPath = join(dir, 'preemdesk.yaml');
const envPath = join(dir, '.env');

writeFileSync(
	configPath,
	[
		'title: E2E//HOMELAB',
		'locale: fr-FR',
		'providers: {}',
		'services: []',
		'layouts:',
		'  desktop:',
		'    columns: [1fr]',
		'    widgets: []',
		''
	].join('\n'),
	'utf8'
);

writeFileSync(envPath, 'PREEMDESK_PASSWORD=preemdesk-e2e-pass\n', 'utf8');

process.env.HOST = '127.0.0.1';
process.env.PORT = port;
process.env.ORIGIN = `http://127.0.0.1:${port}`;
process.env.PREEMDESK_CONFIG = configPath;
process.env.PREEMDESK_ENV = envPath;
process.env.PREEMDESK_PASSWORD = 'preemdesk-e2e-pass';

let cleaned = false;
function cleanup() {
	if (cleaned) return;
	cleaned = true;
	try {
		rmSync(dir, { recursive: true, force: true });
	} catch {}
}

process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM']) {
	process.on(sig, () => {
		cleanup();
		process.exit(0);
	});
}

await import('../server.js');
