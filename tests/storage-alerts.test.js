import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

/** Une source de stockage qui rate un relevé : un faux Glances, et Preemdesk dans son propre processus. */
const state = { all: 200, fs: 200, pct: /** @type {number | null} */ (94) };
const server = createServer((req, res) => {
	const url = req.url ?? '';
	if (url.startsWith('/set/')) {
		Object.assign(state, JSON.parse(decodeURIComponent(url.slice(5))));
		return res.end('{}');
	}
	res.statusCode = url.endsWith('/fs') && state.all === 200 ? state.fs : state.all;
	const disk = { device_name: '/dev/sdz1', fs_type: 'ext4', mnt_point: '/data', size: 1000 };
	res.end(
		JSON.stringify(
			url.endsWith('/fs') && state.pct !== null
				? [{ ...disk, used: state.pct * 10, percent: state.pct }]
				: []
		)
	);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
const base = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}`;
const dir = mkdtempSync(join(tmpdir(), 'preemdesk-storage-'));
after(() => {
	server.closeAllConnections();
	server.close();
	rmSync(dir, { recursive: true, force: true });
});

const PRELUDE = `
import { mock } from 'node:test';
import { writeFileSync } from 'node:fs';
mock.timers.enable({ apis: ['Date'], now: Date.now() });
const providers = await import('#lib/providers/index.server.js');
const uptime = await import('#lib/history/uptime.server.js');
const ID = 'disk:glances /data';
const set = (next) => fetch('${base}/set/' + encodeURIComponent(JSON.stringify(next)));
/** Un passage de la veille, une minute plus tard : l'alerte du disque, et ce que le journal en a dit. */
const tick = async () => {
	mock.timers.tick(60000);
	await uptime.syncAlertTick();
	const { alerts } = (await providers.fetchWidget('alerts')).data;
	const disk = alerts.find((a) => a.id === ID);
	return {
		disk: disk ? [disk.title.match(/\\d+ %/)[0].replace(/\\s/, ' '), Math.round(disk.ageMs / 60000), disk.seen] : null,
		source: alerts.some((a) => a.id === 'source:glances'),
		log: uptime.alertEvents().filter((e) => e.id === ID).map((e) => e.kind).join()
	};
};
/** Récrit le YAML et attend que Preemdesk l'ait relu. */
const rewrite = async (text) => {
	const { getConfig } = await import('#lib/config/load.server.js');
	const { revision } = getConfig();
	writeFileSync(process.env.PREEMDESK_CONFIG, text);
	for (let i = 0; i < 100 && getConfig().revision === revision; i++) await new Promise((r) => setTimeout(r, 50));
};
const out = {};
`;
const LAYOUT =
	"services: [{ group: g, items: [{ name: Muet, href: 'http://muet.invalid', ping: false }] }]\nlayouts: { desktop: { columns: [1fr], widgets: [{ type: storage, col: 1 }] } }\n";
const YAML = `providers: { glances: { url: '${base}' } }\n${LAYOUT}`;
/** @param {string} name @param {string} body */
async function run(name, body) {
	const folder = join(dir, name);
	mkdirSync(folder, { recursive: true });
	Object.assign(state, { all: 200, fs: 200, pct: 94 });
	writeFileSync(join(folder, 'preemdesk.yaml'), YAML);
	const { stdout } = await promisify(execFile)(
		process.execPath,
		[
			'--input-type=module',
			'-e',
			`${PRELUDE}${body}\nprocess.stdout.write('\\n@@' + JSON.stringify(out), () => process.exit(0));`
		],
		{
			env: {
				...process.env,
				NODE_TEST_CONTEXT: '',
				PREEMDESK_CONFIG: join(folder, 'preemdesk.yaml'),
				PREEMDESK_ENV: join(folder, 'absent.env'),
				PREEMDESK_HISTORY: join(folder, 'history')
			}
		}
	);
	return JSON.parse(stdout.slice(stdout.lastIndexOf('@@') + 2));
}

test('disque plein : une source muette ne rétablit rien, une vraie lecture décide', async () => {
	const out = await run(
		'muette',
		`out.born = await tick(); providers.seeAlert(ID);
		await set({ fs: 404 }); out.missed = await tick();
		await set({ fs: 200 }); out.again = await tick();
		await set({ all: 500 }); await tick(); await tick(); out.silent = await tick();
		await set({ all: 200, pct: 95 }); out.above = await tick();
		await set({ pct: 50 }); out.below = await tick();
		await set({ pct: 94 }); out.reborn = await tick();
		await set({ pct: null }); out.removed = await tick();`
	);
	assert.deepEqual(out.born, { disk: ['94 %', 0, false], source: false, log: 'open' });
	// Raté isolé, seule la lecture des disques manque : ni rétablie, ni née, toujours vue.
	assert.deepEqual(out.missed, { disk: ['94 %', 1, true], source: false, log: 'open' });
	assert.deepEqual(out.again, { disk: ['94 %', 2, true], source: false, log: 'open' });
	// Longtemps muette : sa propre alerte s'ajoute, celle du disque reste.
	assert.deepEqual(out.silent, { disk: ['94 %', 5, true], source: true, log: 'open' });
	// Une autre valeur change l'alerte : même naissance, à revoir.
	assert.deepEqual(out.above, { disk: ['95 %', 6, false], source: false, log: 'open' });
	assert.deepEqual(out.below, { disk: null, source: false, log: 'open,resolved' });
	assert.deepEqual(out.reborn.log, 'open,resolved,open');
	assert.deepEqual(out.removed, { disk: null, source: false, log: 'open,resolved,open,resolved' });
});

test('disque plein : première lecture manquée, module absent, carte Stockage', async () => {
	const out = await run(
		'bords',
		`await set({ all: 500 }); out.cold = await tick();
		await set({ all: 200 }); out.first = await tick();
		await set({ fs: 404 }); await tick();
		out.card = []; for (let i = 0; i < 4; i++) { mock.timers.tick(600000); await providers.fetchWidget('storage').then((r) => (out.card = [r.status, r.data?.volumes?.length ?? null])); }
		out.held = (await tick()).disk !== null;
		await set({ fs: 400 }); out.absent = await tick();
		mock.timers.tick(600000); out.without = (await providers.fetchWidget('storage')).status;`
	);
	assert.deepEqual(out.cold, { disk: null, source: false, log: '' });
	assert.deepEqual(out.first, { disk: ['94 %', 0, false], source: false, log: 'open' });
	// La carte dit que la source ne répond pas, sans montrer le disque retenu pour l'alerte.
	assert.deepEqual(out.card, ['down', null]);
	assert.equal(out.held, true);
	// 400 : Glances sans module disques, une vraie réponse ; rien ne tombe.
	assert.deepEqual(out.absent, { disk: null, source: false, log: 'open,resolved' });
});

test('disque plein : une source muette retirée ou éteinte exprès ne garde rien', async () => {
	for (const [name, yaml] of [
		['retiree', LAYOUT],
		['eteinte', `${YAML}topology: { switchedOff: ['source:glances'] }\n`]
	]) {
		const out = await run(
			name,
			`await tick(); await set({ all: 500 }); out.held = (await tick()).disk !== null;
			await rewrite(${JSON.stringify(yaml)}); out.after = await tick();`
		);
		assert.equal(out.held, true, name);
		assert.deepEqual(out.after, { disk: null, source: false, log: 'open,resolved' }, name);
	}
});
