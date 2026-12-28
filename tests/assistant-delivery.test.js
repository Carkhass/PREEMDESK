import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach, mock, test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'preemdesk-delivery-'));
process.env.PREEMDESK_CONFIG = join(dir, 'preemdesk.yaml');
process.env.PREEMDESK_ENV = join(dir, '.env');
process.env.PREEMDESK_HISTORY = join(dir, 'history');
writeFileSync(process.env.PREEMDESK_CONFIG, 'title: LAB\nlocale: fr-FR\n');

/** Un faux service local, à la place de Telegram et de Discord : aucun message ne sort. @type {{ status: number, body?: any }[]} */
let answers = [];
/** @type {string[]} */
let received = [];
const service = createServer(async (req, res) => {
	let body = '';
	for await (const chunk of req) body += chunk;
	received.push(body);
	const { status, body: said = {} } = answers.shift() ?? { status: 200 };
	res.statusCode = status;
	res.end(JSON.stringify(said));
});
await new Promise((resolve) => service.listen(0, '127.0.0.1', () => resolve(undefined)));
const { port } = /** @type {import('node:net').AddressInfo} */ (service.address());
const realFetch = globalThis.fetch;
globalThis.fetch = (/** @type {any} */ url, /** @type {any} */ init) => {
	const { pathname } = new URL(String(url));
	return realFetch(`http://127.0.0.1:${port}${pathname}`, init);
};
after(() => {
	globalThis.fetch = realFetch;
	service.close();
	service.closeAllConnections();
});
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

const telegram = await import('#lib/assistant/telegram.server.js');
const discord = await import('#lib/assistant/discord.server.js');
const { eraseJournal } = await import('#lib/assistant/journal.server.js');

const warn = mock.method(console, 'warn', () => {});
const logged = () => warn.mock.calls.map((call) => call.arguments.join(' '));
beforeEach(() => {
	answers = [];
	received = [];
	warn.mock.resetCalls();
});

const TOKEN = 'jeton-exemple';
for (const [name, send] of /** @type {[string, (text: string) => Promise<void>][]} */ ([
	['Telegram', (text) => telegram.reply(TOKEN, 1, text)],
	['Discord', (text) => discord.reply(TOKEN, '1', text)]
])) {
	test(`${name} : une réponse remise ne laisse rien au journal`, async () => {
		await send('CONTENU');
		assert.equal(received.length, 1);
		assert.deepEqual(logged(), []);
	});

	test(`${name} : un refus se note, sans jeton ni contenu, et arrête l’envoi`, async () => {
		answers = [{ status: 400, body: { description: 'CONTENU refusé' } }];
		// Trop longue pour un seul message : la suite ne part pas après un refus.
		await send('CONTENU '.repeat(1000));
		assert.equal(received.length, 1);
		assert.deepEqual(logged(), [`[assistant] ${name} : réponse non remise (HTTP 400)`]);
	});

	test(`${name} : un 429 attend le délai demandé, puis renvoie une fois`, async () => {
		const hold = name === 'Telegram' ? { parameters: { retry_after: 1 } } : { retry_after: 1 };
		answers = [{ status: 429, body: hold }];
		const started = performance.now();
		await send('CONTENU');
		assert.equal(received.length, 2);
		assert.ok(performance.now() - started >= 950);
		assert.deepEqual(logged(), []);
	});

	test(`${name} : un délai trop long ou un second 429 se note`, async () => {
		const hold = (/** @type {number} */ s) => ({ retry_after: s, parameters: { retry_after: s } });
		answers = [{ status: 429, body: hold(3600) }];
		await send('CONTENU');
		assert.equal(received.length, 1);
		answers = [
			{ status: 429, body: hold(0) },
			{ status: 429, body: hold(0) }
		];
		await send('CONTENU');
		assert.equal(received.length, 3);
		assert.equal(logged().length, 2);
		assert.match(logged()[1], /HTTP 429/);
	});
}

test('le journal dit s’il est effacé ou si le disque refuse', () => {
	const error = mock.method(console, 'error', () => {});
	assert.equal(eraseJournal(null), true);
	// Un dossier à la place du fichier provisoire : l'écriture échoue, comme sur un disque plein.
	mkdirSync(join(dir, 'history', 'assistant.json.tmp'));
	assert.equal(eraseJournal(null), false);
	assert.equal(error.mock.callCount(), 1);
	error.mock.restore();
});
