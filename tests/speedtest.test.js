import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, mock, test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'preemdesk-speed-'));
process.env.PREEMDESK_CONFIG = join(dir, 'preemdesk.yaml');
process.env.PREEMDESK_ENV = join(dir, '.env');
process.env.PREEMDESK_HISTORY = join(dir, 'history');
writeFileSync(process.env.PREEMDESK_CONFIG, 'title: LAB\nlocale: fr-FR\n');

/** Le code que rend chaque chemin d'un faux LibreSpeed local. */
let status = { garbage: 200, empty: 200 };
const server = createServer((req, res) => {
	const path = req.url?.includes('garbage') ? 'garbage' : 'empty';
	req.resume();
	req.on('end', () => {
		// La latence se lit toujours : seul l'envoi est refusé.
		res.statusCode = req.method === 'POST' || path === 'garbage' ? status[path] : 200;
		res.end(path === 'garbage' ? Buffer.alloc(100_000) : '');
	});
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
after(() => {
	server.close();
	server.closeAllConnections();
});
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { speedState, testNow } = await import('#lib/providers/speedtest.server.js');
const options = { server: `http://127.0.0.1:${port}`, seconds: 0.2 };

test('une réponse d’erreur du serveur est un échec, sans mesure gardée', async () => {
	const error = mock.method(console, 'error', () => {});
	for (const [refused, code] of /** @type {const} */ ([
		[{ garbage: 503, empty: 200 }, 503],
		[{ garbage: 200, empty: 413 }, 413]
	])) {
		status = refused;
		await testNow(options);
		const state = speedState();
		assert.equal(state.last, null);
		assert.equal(state.error, `le serveur de test répond HTTP ${code}`);
	}
	assert.equal(existsSync(join(dir, 'history', 'speedtest-last.json')), false);
	error.mock.restore();
});

test('un serveur qui répond donne une mesure, et efface l’échec', async () => {
	status = { garbage: 200, empty: 200 };
	await testNow(options);
	const { last, error } = speedState();
	assert.equal(error, null);
	assert.ok(last && last.down > 0 && last.up > 0);
});
