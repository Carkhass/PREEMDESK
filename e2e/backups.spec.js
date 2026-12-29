import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/** Deux clusters factices : un nœud muet à côté de `pve-a`, deux à côté de `pve-c`. Seuls ces deux-là répondent. */
const LONG_NAME = 'dns-principal-maison';
const ERROR = 'espace insuffisant sur le stockage de sauvegarde';
/** @type {Record<string, string[]>} */
const CLUSTERS = { 'pve-a': ['alpha', 'beta'], 'pve-c': ['gamma', 'delta', 'epsilon'] };
/** Un hôte et un Kopia aux sauvegardes à jour : un nom long et un court chacun, précédés de PVE ou KOPIA. */
const TAGGED = [
	{ engine: 'PVE', long: 'serveur-multimedia-du-salon', short: 'web' },
	{ engine: 'KOPIA', long: 'poste-atelier:/srv/photos/famille', short: '/etc' }
];
const proxmox = createServer((req, res) => {
	if (req.url?.startsWith('/kopia')) {
		const startTime = new Date(Date.now() - 3600_000).toISOString();
		const sources = [TAGGED[1].long, TAGGED[1].short].map((full) => {
			const [path, host] = full.split(':').reverse();
			return { source: { host, path }, lastSnapshot: { startTime, stats: { totalSize: 1e9 } } };
		});
		return res.end(JSON.stringify({ sources }));
	}
	const [, name, path] = /^\/([^/]+)\/api2\/json(.*)$/.exec(req.url ?? '') ?? [];
	const nodes = CLUSTERS[name];
	/** @type {any} */
	let data = null;
	if (path === '/cluster/resources?type=vm')
		data = (
			name === 'atelier' ? [TAGGED[0].long, TAGGED[0].short] : [LONG_NAME, 'cache', 'mail']
		).map((guest, i) => ({
			vmid: 201 + i,
			name: guest,
			node: nodes?.[1],
			type: 'lxc',
			status: 'running'
		}));
	else if (path === '/cluster/status')
		data = [
			{ type: 'cluster', name },
			...(nodes ?? []).map((node, i) => ({ type: 'node', name: node, ip: `192.0.2.${i + 1}` }))
		];
	else if (name === 'atelier' && /\/tasks\/1\/log/.test(path))
		data = [201, 202].flatMap((vmid) => [
			{ t: `INFO: Starting Backup of VM ${vmid} (lxc)` },
			{ t: `INFO: Finished Backup of VM ${vmid} (00:01:00)` }
		]);
	else if (/\/tasks\/1\/log/.test(path))
		data = [
			{ t: 'INFO: Starting Backup of VM 203 (lxc)' },
			{ t: `ERROR: Backup of VM 203 failed - ${ERROR}` }
		];
	else if (/\/tasks\?/.test(path))
		data = [{ upid: '1', endtime: Math.floor(Date.now() / 1000) - 3600, status: 'OK' }];
	else if (/\/storage$/.test(path)) data = [];
	const solo = (name === 'solo' || name === 'atelier') && data;
	res.statusCode = data && (nodes || solo) ? 200 : 500;
	res.end(JSON.stringify({ data: solo && path === '/cluster/status' ? [] : data }));
});

/** @param {import('node:http').Server} server @returns {Promise<number>} */
const listen = (server) =>
	new Promise((resolve) =>
		server.listen(0, '127.0.0.1', () =>
			resolve(/** @type {import('node:net').AddressInfo} */ (server.address()).port)
		)
	);

/** @type {import('node:child_process').ChildProcess} */
let server;
let dir = '';
let base = '';

test.beforeAll(async () => {
	const fake = `http://127.0.0.1:${await listen(proxmox)}`;
	const probe = createServer();
	const port = await listen(probe);
	await new Promise((resolve) => probe.close(resolve));
	base = `http://127.0.0.1:${port}`;
	dir = mkdtempSync(join(tmpdir(), 'preemdesk-e2e-backups-'));
	const source = (/** @type {string} */ name, /** @type {string} */ node) =>
		`  ${name}: { kind: proxmox, url: '${fake}/${name}', node: ${node}, token: 'factice!t=0' }`;
	const cards = (/** @type {string} */ name) =>
		`{ columns: [1fr, 16rem], widgets: [{ type: backups, col: 2, sources: [${name}] }] }`;
	writeFileSync(
		join(dir, 'preemdesk.yaml'),
		[
			'locale: fr-FR',
			'providers:',
			// Premier déclaré : la carte sans source nommée le réunit avec Kopia, et chaque ligne dit son outil.
			source('atelier', 'pve'),
			`  kopia: { url: '${fake}/kopia', login: 'factice!factice' }`,
			source('pve-a', 'alpha'),
			source('pve-b', 'beta'),
			source('pve-c', 'gamma'),
			source('pve-garage', 'delta'),
			source('pve-bureau', 'epsilon'),
			source('solo', 'pve'),
			'layouts:',
			`  desktop: ${cards('pve-a')}`,
			'  desks:',
			`    - { id: deux, name: DEUX, ${cards('pve-c').slice(1)}`,
			`    - { id: seul, name: SEUL, ${cards('solo').slice(1)}`,
			`    - { id: outils, name: OUTILS, columns: [1fr, 16rem], widgets: [{ type: backups, col: 2 }] }`
		].join('\n')
	);
	writeFileSync(join(dir, '.env'), '');
	server = spawn(process.execPath, ['server.js'], {
		stdio: 'ignore',
		env: {
			...process.env,
			HOST: '127.0.0.1',
			PORT: String(port),
			ORIGIN: base,
			PREEMDESK_CONFIG: join(dir, 'preemdesk.yaml'),
			PREEMDESK_ENV: join(dir, '.env'),
			PREEMDESK_HISTORY: join(dir, 'history')
		}
	});
	await expect
		.poll(
			() =>
				fetch(`${base}/api/health`).then(
					(r) => r.ok,
					() => false
				),
			{ timeout: 25_000 }
		)
		.toBe(true);
});

test.afterAll(async () => {
	if (server && server.exitCode === null) {
		const closed = new Promise((resolve) => server.once('exit', resolve));
		server.kill('SIGKILL');
		await closed;
	}
	proxmox.closeAllConnections();
	await new Promise((resolve) => proxmox.close(resolve));
	rmSync(dir, { recursive: true, force: true });
});

/**
 * Chaque ligne : son texte, et ce qui en dépasse. Les lettres se mesurent, pas leur boîte.
 * @param {import('@playwright/test').Page} page
 */
const lines = (page) =>
	page.locator('li.row[data-state]').evaluateAll((rows) =>
		rows.map((row) => {
			const box = row.getBoundingClientRect();
			const name = /** @type {HTMLElement} */ (row.querySelector('.name'));
			const reason = /** @type {HTMLElement} */ (row.querySelector('.reason'));
			const range = document.createRange();
			range.selectNodeContents(reason);
			const text = range.getBoundingClientRect();
			const first = name.getBoundingClientRect();
			return {
				name: name.textContent?.trim(),
				reason: reason.textContent,
				cut: text.left < box.left - 1 || text.right > box.right + 1 || text.bottom > box.bottom + 1,
				nameCut: name.scrollWidth > name.clientWidth + 1,
				over: text.top < first.bottom - 1 && text.left < first.right - 1,
				oneLine: Math.abs((text.top + text.bottom) / 2 - (first.top + first.bottom) / 2) < 2
			};
		})
	);

for (const [desk, silent] of [
	['main', 'pve-b'],
	['deux', 'pve-garage, pve-bureau']
])
	for (const width of [1280, 390])
		test(`carte étroite, sans réponse de ${silent}, ${width} px : motif et nom entiers`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height: 800 });
			await page.goto(`${base}/?desk=${desk}`);
			await expect(page.locator('li.row[data-state]')).toHaveCount(3);
			const whole = { cut: false, nameCut: false, over: false };
			const found = await lines(page);
			expect(found).toMatchObject([
				{ name: 'mail', reason: ERROR, ...whole },
				{ name: 'cache', reason: `sans réponse : ${silent}`, ...whole },
				{ name: LONG_NAME, reason: `sans réponse : ${silent}`, ...whole }
			]);
		});

test('carte étroite : « jamais » reste à côté du nom', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto(`${base}/?desk=seul`);
	await expect(page.locator('li.row[data-state="none"]')).toHaveCount(2);
	const never = (await lines(page)).filter((line) => line.reason === 'jamais');
	expect(never).toMatchObject([
		{ name: 'cache', cut: false, oneLine: true },
		{ name: LONG_NAME, cut: false, oneLine: true }
	]);
});

/**
 * Un nom et son cadre. `left` et `right` bornent les lettres du nom, sans son étiquette ; `fade` est la fin
 * estompée du cadre, où une lettre ne se lit pas.
 * @param {import('@playwright/test').Locator} clip
 */
const measure = (clip) =>
	clip.evaluate(
		(el, engines) => {
			const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
			/** @type {Node[]} */
			const names = [];
			while (texts.nextNode())
				if (texts.currentNode.nodeValue?.trim() && !engines.includes(texts.currentNode.nodeValue))
					names.push(texts.currentNode);
			const range = document.createRange();
			range.selectNodeContents(names[0]);
			const box = el.getBoundingClientRect();
			const letters = range.getBoundingClientRect();
			const fade = parseFloat(getComputedStyle(document.documentElement).fontSize);
			return {
				left: letters.left - box.left,
				right: letters.right - box.left,
				fade,
				width: el.clientWidth,
				run: el.classList.contains('run'),
				shift: parseFloat(el.style.getPropertyValue('--shift') || '0'),
				moving: el.getAnimations({ subtree: true }).length,
				title: el.title
			};
		},
		TAGGED.map(({ engine }) => engine)
	);

/** La carte aux étiquettes, survolée : un nom ne défile que dans la carte qu'on regarde. @param {import('@playwright/test').Page} page */
async function openTagged(page) {
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto(`${base}/?desk=outils`);
	const rows = page.locator('li.row[data-state="ok"]');
	await expect(rows).toHaveCount(4);
	await rows.first().hover();
	/** @param {string} engine @param {string} name */
	return (engine, name) => {
		const clip = rows.locator('.name').filter({ hasText: name });
		return { clip, tag: clip.locator('.eng', { hasText: engine }) };
	};
}

for (const { engine, long, short } of TAGGED) {
	test(`étiquette ${engine} : un nom long défile jusqu’à sa dernière lettre, un court ne bouge pas`, async ({
		page
	}) => {
		const find = await openTagged(page);
		const { clip, tag } = find(engine, long);
		await expect(tag).toHaveCount(1);
		await expect(clip).toHaveClass(/\brun\b/);
		await expect.poll(async () => (await measure(clip)).moving).toBe(1);

		/** Le vrai défilement, arrêté à une part de son aller. @param {number} part */
		const at = async (part) => {
			await clip.evaluate((el, part) => {
				const [animation] = el.getAnimations({ subtree: true });
				animation.pause();
				animation.currentTime = Number(animation.effect?.getComputedTiming().duration) * part;
			}, part);
			return measure(clip);
		};
		const start = await at(0);
		expect(start.right).toBeGreaterThan(start.width);
		// Ce qui dépasse, étiquette comprise, et la marge qui sort la dernière lettre de l'estompe.
		expect(Math.abs(-start.shift - (start.right + start.fade - start.width))).toBeLessThan(1.5);
		const end = await at(0.9);
		expect(start.left - end.left).toBeCloseTo(-start.shift, 0);
		expect(end.right).toBeLessThanOrEqual(end.width - end.fade + 1.5);
		expect(end.right).toBeGreaterThan(0);

		const still = find(engine, short);
		await expect(still.tag).toHaveCount(1);
		const calm = await measure(still.clip);
		expect(calm).toMatchObject({ run: false, shift: 0, moving: 0, title: '' });
		expect(calm.right).toBeLessThanOrEqual(calm.width - calm.fade + 1.5);
	});

	test(`étiquette ${engine}, animations réduites : rien ne défile, l’infobulle dit le nom entier`, async ({
		page
	}) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const find = await openTagged(page);
		const { clip } = find(engine, long);
		await expect(clip).toHaveAttribute('title', long);
		expect(await measure(clip)).toMatchObject({ run: false, moving: 0 });
		expect(await measure(find(engine, short).clip)).toMatchObject({ run: false, title: '' });
	});
}
