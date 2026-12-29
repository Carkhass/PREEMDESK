import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/** Un cluster de deux Proxmox factices, chacun rendant tous les invités : un hôte très chargé et un nom long. */
const LONG_NAME = 'serveur-multimedia-principal-du-salon';
const GUESTS = [
	{ vmid: 100, name: LONG_NAME, node: 'alpha' },
	...Array.from({ length: 21 }, (_, i) => ({
		vmid: 101 + i,
		name: `service-factice-${i + 1}`,
		node: 'alpha'
	})),
	{ vmid: 201, name: 'secours', node: 'beta' }
].map((guest) => ({ ...guest, type: 'lxc', status: 'running' }));
const CLUSTER = [
	{ type: 'cluster', name: 'factice', nodes: 2, quorate: 1 },
	{ type: 'node', name: 'alpha', ip: '192.0.2.1', online: 1 },
	{ type: 'node', name: 'beta', ip: '192.0.2.2', online: 1 }
];

const proxmox = createServer((req, res) => {
	const path = (req.url ?? '').replace(/^\/[^/]+\/api2\/json/, '');
	/** @type {any} */
	let data = null;
	if (path === '/cluster/resources?type=vm') data = GUESTS;
	else if (path === '/cluster/status') data = CLUSTER;
	else if (path === '/storage') data = [{ storage: 'nas', type: 'nfs', server: '192.0.2.9' }];
	else if (/^\/nodes\/\w+\/storage$/.test(path))
		data = [{ storage: 'nas', active: 1, total: 100, used: 40 }];
	else if (/^\/nodes\/\w+\/status$/.test(path)) data = { cpu: 0.1, memory: {}, uptime: 60 };
	else if (path.includes('/rrddata')) data = [];
	else if (path.includes('/tasks')) data = [];
	// Deux dépôts du même nom, un par source.
	else if (path.startsWith('/borg')) data = [];
	res.statusCode = data ? 200 : 500;
	res.end(JSON.stringify(path.startsWith('/borg') ? [{ name: 'depot' }] : { data }));
});

/** @param {import('node:http').Server} server @param {number} [port] @returns {Promise<number>} */
const listen = (server, port = 0) =>
	new Promise((resolve) =>
		server.listen(port, '127.0.0.1', () =>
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
	dir = mkdtempSync(join(tmpdir(), 'preemdesk-e2e-topo-'));
	writeFileSync(
		join(dir, 'preemdesk.yaml'),
		`title: E2E//TOPOLOGIE
locale: fr-FR
providers:
  pve-a: { kind: proxmox, url: '${fake}/a', node: alpha, token: 'factice!t=0' }
  pve-b: { kind: proxmox, url: '${fake}/b', node: beta, token: 'factice!t=0' }
  borg-1: { kind: borgmatic, url: '${fake}/borg-1' }
  borg-2: { kind: borgmatic, url: '${fake}/borg-2' }
layouts:
  desktop:
    plateau: { cols: 78, rows: 39 }
    widgets:
      - { type: topology, x: 0, y: 0, w: 78, h: 39 }
  desks:
    - id: moyen
      name: MOYEN
      plateau: { cols: 78, rows: 39 }
      widgets:
        - { type: topology, x: 0, y: 0, w: 38, h: 26 }
    - id: cartes
      name: CARTES
      plateau: { cols: 78, rows: 39 }
      widgets:
        - { type: traffic, x: 0, y: 0, w: 38, h: 26, sources: [pve-b], options: { machines: [pve-b/201] } }
        - { type: backups, x: 40, y: 0, w: 38, h: 39 }
`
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
			PREEMDESK_ENV: join(dir, '.env')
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

/** Ouvre un desk et verrouille une cible. @param {import('@playwright/test').Page} page @param {string} desk @param {string} name */
async function open(page, desk, name) {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(`${base}/?desk=${desk}`);
	await expect(page.locator('.stage .node').first()).toBeAttached();
	// La liste des cibles est masquée sur une carte moyenne, mais elle reste dans la page.
	await page
		.locator('.target', { hasText: new RegExp(`^\\s*${name}\\s*$`) })
		.first()
		.dispatchEvent('click');
	await expect(page.locator('aside.data .who')).toHaveText(name.toUpperCase());
}

test('un cluster déclaré deux fois : chaque invité une seule fois, sur son nœud', async ({
	page
}) => {
	await open(page, 'main', 'beta');
	await expect(page.locator('.target', { hasText: 'service-factice-1' }).first()).toBeAttached();
	const names = (await page.locator('.target').allTextContents()).map((name) => name.trim());
	expect(new Set(names).size).toBe(names.length);
	await expect(page.locator('aside.data small', { hasText: 'INVITÉS (1)' })).toBeVisible();
	await expect(page.locator('.fiche-chip', { hasText: 'SECOURS' })).toBeVisible();
});

for (const way of ['à la souris', 'au doigt', 'au clavier']) {
	test.describe(`fiche très chargée ${way}`, () => {
		test.use({ viewport: { width: 1280, height: 720 }, hasTouch: way === 'au doigt' });

		test('carte moyenne : tout s’atteint', async ({ page }) => {
			await open(page, 'moyen', 'alpha');
			const last = page.locator('.fiche-chip').last();
			const fiche = /** @type {{ x: number, y: number, width: number, height: number }} */ (
				await page.locator('aside.data').boundingBox()
			);
			const x = Math.round(fiche.x + fiche.width / 2);
			const y = Math.round(fiche.y + fiche.height / 2);
			if (way === 'à la souris') {
				await page.mouse.move(x, y);
				await page.mouse.wheel(0, 2000);
			} else if (way === 'au doigt') {
				// Le premier appui sur une carte montre ses outils, les suivants agissent.
				await page.touchscreen.tap(x, fiche.y + 60);
				const cdp = await page.context().newCDPSession(page);
				/** @param {'touchStart' | 'touchMove' | 'touchEnd'} type @param {number} [to] */
				const touch = (type, to) =>
					cdp.send('Input.dispatchTouchEvent', {
						type,
						touchPoints: to === undefined ? [] : [{ x, y: to }]
					});
				const from = Math.round(fiche.y + fiche.height - 20);
				for (let swipe = 0; swipe < 4; swipe++) {
					await touch('touchStart', from);
					for (let step = 1; step <= 10; step++) await touch('touchMove', from - step * 20);
					await touch('touchEnd');
				}
			} else {
				await page.locator('.data-body').focus();
				await page.keyboard.press('End');
			}
			// Entière dans la fiche, et c'est bien elle qu'un clic touche.
			await expect
				.poll(() =>
					last.evaluate((chip) => {
						const box = chip.getBoundingClientRect();
						const hit = document.elementFromPoint(
							box.left + box.width / 2,
							box.top + box.height / 2
						);
						const frame = /** @type {Element} */ (chip.closest('aside')).getBoundingClientRect();
						return hit === chip && box.bottom <= frame.bottom;
					})
				)
				.toBe(true);
			if (way === 'au doigt') await last.tap();
			else await last.click();
			await expect(page.locator('aside.data .who')).not.toHaveText('ALPHA');
			// La cible suivante se lit depuis son nom.
			await expect(page.locator('aside.data .who')).toBeInViewport({ ratio: 1 });
		});
	});
}

test('un nom long passe à la ligne, entier', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await open(page, 'main', LONG_NAME);
	const who = page.locator('aside.data .who');
	expect(await who.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
	expect(await who.evaluate((el) => getComputedStyle(el).textOverflow)).toBe('clip');
});

test('titres de zone : entiers dans la scène et hors de la barre d’outils, à toute taille', async ({
	page
}) => {
	for (const desk of ['main', 'moyen']) {
		for (const [width, height] of [
			[390, 844],
			[768, 1024],
			[1024, 768],
			[1180, 820],
			[1280, 720],
			[1440, 900],
			[1920, 1080]
		]) {
			await page.setViewportSize({ width, height });
			await open(page, desk, 'alpha');
			await expect
				.poll(
					() =>
						page.evaluate(() => {
							const stage = /** @type {Element} */ (document.querySelector('.stage'));
							const frame = stage.getBoundingClientRect();
							const tools = /** @type {Element} */ (
								stage.querySelector('.stage-controls')
							).getBoundingClientRect();
							return [...stage.querySelectorAll('.zone-title')].flatMap((title) => {
								const box = title.getBoundingClientRect();
								const out =
									box.left < frame.left ||
									box.right > frame.right ||
									box.top < frame.top ||
									box.bottom > frame.bottom;
								const under =
									box.right > tools.left && box.bottom > tools.top && box.left < tools.right;
								return out || under ? [`${title.textContent}${under ? ' (outils)' : ''}`] : [];
							});
						}),
					{ message: `${desk} ${width}` }
				)
				.toEqual([]);
		}
	}
});

test('vue 3D : un bouton relâché hors de la scène ne la laisse pas suivre le survol', async ({
	page
}) => {
	// En mouvement réduit, la scène ne tourne pas : ce parcours a besoin des animations.
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(base);
	const stage = page.locator('.topology .stage, .stage').first();
	await expect(stage.locator('.node').first()).toBeAttached();
	const box = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await stage.boundingBox()
	);
	const y = box.y + box.height * 0.7;
	await page.mouse.move(box.x + 3, y);
	await page.mouse.down();
	// Dehors d'un seul mouvement : la scène n'en voit rien.
	await page.mouse.move(box.x - 30, y);
	await page.mouse.up();
	await page.mouse.move(box.x + 60, y);
	await page.mouse.move(box.x + 260, y + 40, { steps: 6 });
	await expect(stage).not.toHaveClass(/grabbed/);
	// Un vrai glissé la tourne toujours.
	await page.mouse.down();
	await page.mouse.move(box.x + 330, y, { steps: 4 });
	await expect(stage).toHaveClass(/grabbed/);
	await page.mouse.up();
	await expect(stage).not.toHaveClass(/grabbed/);
});

test('Ressources : un choix écrit par l’autre nœud reste coché, sans doublon, et se décoche', async ({
	page
}) => {
	await page.goto(`${base}/?desk=cartes`);
	const menu = page.locator('[popover][aria-label="Machines de la carte"]');
	const secours = menu.locator('label', { hasText: 'SECOURS' });
	const autre = menu.locator('label', { hasText: 'SERVICE-FACTICE-21' });
	const title = page.getByRole('button', { name: /^Machines de la carte/ });
	await expect(title).toContainText('SECOURS');
	await title.click();
	await expect(secours).toHaveCount(1);
	await expect(secours.locator('input')).toBeChecked();
	await expect(secours).not.toContainText('hors ligne');

	await autre.locator('input').check();
	await expect(title).toContainText('2 machines', { ignoreCase: true });
	await expect(secours).toHaveCount(1);
	await expect(secours.locator('input')).toBeChecked();
	expect(readFileSync(join(dir, 'preemdesk.yaml'), 'utf8')).toMatch(
		/machines: \[ ?pve-b\/201, pve-a\/121 ?\]/
	);

	await secours.locator('input').uncheck();
	await expect(title).toContainText('SERVICE-FACTICE-21');
	await expect(secours).toHaveCount(1);
	await expect(secours.locator('input')).not.toBeChecked();
	expect(readFileSync(join(dir, 'preemdesk.yaml'), 'utf8')).toMatch(/machines: \[ ?pve-a\/121 ?\]/);
});

test('Sauvegardes : le même nom sur deux sources, deux lignes, et la carte s’affiche', async ({
	page
}) => {
	await page.goto(`${base}/?desk=cartes`);
	const rows = page.locator('li.row[data-state]');
	await expect(rows.filter({ hasText: 'depot' })).toHaveCount(2);
	await expect(rows.filter({ hasText: 'secours' })).toHaveCount(1);
});
