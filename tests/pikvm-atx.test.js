import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { request } from '#lib/providers/http.server.js';

/** Un faux KVM local : il compte ses appels et répond ce que le test lui dit. */
let answer = { status: 200, body: '{"ok": true, "result": {}}' };
let power = true;
/** @type {string[]} */
let calls = [];
const kvm = createServer((req, res) => {
	calls.push(`${req.method} ${req.url}`);
	res.statusCode = answer.status;
	res.end(
		req.url === '/api/atx'
			? JSON.stringify({ ok: true, result: { enabled: true, leds: { power, hdd: false } } })
			: answer.body
	);
});
await new Promise((resolve) => kvm.listen(0, '127.0.0.1', () => resolve(undefined)));
kvm.unref();
const { port } = /** @type {import('node:net').AddressInfo} */ (kvm.address());

const dir = mkdtempSync(join(tmpdir(), 'preemdesk-atx-'));
process.env.PREEMDESK_ACTIONS = '1';
process.env.PREEMDESK_CONFIG = join(dir, 'preemdesk.yaml');
process.env.PREEMDESK_ENV = join(dir, '.env');
writeFileSync(
	process.env.PREEMDESK_ENV,
	'PIKVM_LOGIN=exemple!motdepasse\nPREEMDESK_PASSWORD=exemple-admin\n'
);
writeFileSync(
	process.env.PREEMDESK_CONFIG,
	`title: LAB\nlocale: fr-FR\nproviders:\n  pikvm: { url: 'http://127.0.0.1:${port}', login: '\${PIKVM_LOGIN}' }\nlayouts:\n  desktop: { columns: [1fr], widgets: [{ type: kvm, col: 1 }] }\n`
);
const { triggerPikvmAtx } = await import('#lib/providers/hardware.server.js');

after(() => kvm.close());
// À la sortie : sous Windows, supprimer le dossier que la config surveille retient le processus.
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

/** @param {number} status @param {string} body */
async function reset(status, body) {
	answer = { status, body };
	calls = [];
	const result = await triggerPikvmAtx('pikvm', 'reset', request);
	// Une impulsion ne part jamais deux fois, quoi que réponde le KVM.
	assert.deepEqual(calls, ['POST /api/atx/power?action=reset_hard']);
	// Rien du KVM ne sort dans le message : ni adresse, ni identifiants, ni corps de réponse.
	assert.doesNotMatch(result.message, /127\.0\.0\.1|exemple|motdepasse|SECRET/);
	return result;
}

test('ATX : un KVM en erreur (503) est un échec, avec son code', async () => {
	const result = await reset(503, '{"ok": false, "result": {"error_msg": "SECRET"}}');
	assert.equal(result.ok, false);
	assert.equal(result.status, 502);
	assert.match(result.message, /503/);
});

test('ATX : identifiants refusés (401, 403), sans relayer le 401 du KVM', async () => {
	for (const status of [401, 403]) {
		const result = await reset(status, 'SECRET');
		assert.equal(result.ok, false);
		assert.equal(result.status, 502);
		assert.match(result.message, /Identifiants KVM refusés/);
	}
});

test('ATX : un 200 que le corps dément n’est pas un succès', async () => {
	const result = await reset(200, '{"ok": false, "result": {"error": "SECRET"}}');
	assert.equal(result.ok, false);
	assert.equal(result.status, 502);
});

test('ATX : un 200 est un succès', async () => {
	for (const body of ['{"ok": true, "result": {}}', '']) {
		const result = await reset(200, body);
		assert.equal(result.ok, true);
		assert.equal(result.status, 200);
	}
});

test('ATX : l’ordre se note au journal, et la carte relit l’état sans renvoyer d’impulsion', async () => {
	const { POST } = await import('../src/routes/api/hardware/atx/+server.js');
	const { fetchWidget } = await import('#lib/providers/index.server.js');
	const { eventLines } = await import('#lib/providers/events.server.js');
	const { ADMIN_COOKIE, unlock } = await import('#lib/auth/admin-mode.server.js');
	const token = unlock();
	const url = new URL('http://localhost/api/hardware/atx');
	const order = (/** @type {string} */ action) =>
		POST(
			/** @type {any} */ ({
				url,
				cookies: {
					get: (/** @type {string} */ name) => (name === ADMIN_COOKIE ? token : undefined)
				},
				request: new Request(url, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json', origin: url.origin, host: url.host },
					body: JSON.stringify({ source: 'pikvm', action })
				})
			})
		);
	const powered = async () => (await fetchWidget('kvm')).data.kvms[0].atxPower;
	const pulses = () => calls.filter((call) => call.startsWith('POST'));

	assert.equal(await powered(), true);
	answer = { status: 200, body: '{"ok": true}' };
	calls = [];
	assert.equal((await order('off')).status, 200);
	assert.match(eventLines().at(-1)?.text ?? '', /OFF.*pikvm/);
	assert.equal(await powered(), true);
	// La machine s'éteint après l'impulsion : la lecture suivante le voit, sans attendre le cache.
	power = false;
	await new Promise((resolve) => setTimeout(resolve, 1100));
	assert.equal(await powered(), false);
	assert.deepEqual(pulses(), ['POST /api/atx/power?action=off']);

	answer = { status: 503, body: 'SECRET' };
	assert.equal((await order('on')).status, 502);
	const refused = eventLines().at(-1)?.text ?? '';
	assert.match(refused, /ON.*pikvm.*503/);
	assert.doesNotMatch(refused, /SECRET|motdepasse|127\.0\.0\.1/);
	assert.equal(pulses().length, 2);
});
