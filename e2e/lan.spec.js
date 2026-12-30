import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/** La carte RÉSEAU LOCAL n'est pas dans la démo : un serveur à elle, sans source, qui lui donne ses données fictives. */
const CONFIG = `title: E2E//LAN
locale: fr-FR
providers: {}
services:
  - group: Test
    items:
      - { name: Exemple, href: http://127.0.0.1:9 }
layouts:
  desktop:
    plateau: { cols: 78, rows: 39 }
    widgets:
      - { type: lan, x: 0, y: 0, w: 78, h: 39 }
  desks:
    - id: pouls
      name: POULS
      labels: { tabs: [lan] }
`;

/** @type {import('node:child_process').ChildProcess} */
let server;
let dir = '';
let base = '';

test.beforeAll(async () => {
	const port = await new Promise((resolve) => {
		const probe = createServer().listen(0, '127.0.0.1', () => {
			const { port } = /** @type {import('node:net').AddressInfo} */ (probe.address());
			probe.close(() => resolve(port));
		});
	});
	base = `http://127.0.0.1:${port}`;
	dir = mkdtempSync(join(tmpdir(), 'preemdesk-e2e-lan-'));
	writeFileSync(join(dir, 'preemdesk.yaml'), CONFIG);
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
	rmSync(dir, { recursive: true, force: true });
});

/** Les rectangles de la scène, relevés d'un coup. @param {import('@playwright/test').Page} page */
const measure = (page) =>
	page.evaluate(() => {
		const all = (/** @type {string} */ selector) =>
			[...document.querySelectorAll(`.lan ${selector}`)].map((el) => el.getBoundingClientRect());
		const scene = /** @type {Element} */ (document.querySelector('.lan .scene'));
		const content = all('.ring, .arc, .star, .internet, .pad .dot, .pad .lbl, .facade');
		return {
			stage: all('.stage')[0].left,
			left: Math.min(...content.map((r) => r.left)),
			right: Math.max(...content.map((r) => r.right)),
			fiche: all('aside.data')[0]?.left ?? null,
			transform: getComputedStyle(scene).transform,
			pads: [...document.querySelectorAll('.lan .pad, .lan .node')].map(
				(el) => `${el.getAttribute('aria-label')} ${el.getAttribute('aria-expanded')}`
			)
		};
	});

for (const view of ['desk', 'POULS']) {
	test(`réseau local, ${view} : la fiche ne masque ni le radar Wi-Fi ni Internet`, async ({
		page
	}) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(`${base}/?desk=${view === 'desk' ? 'main' : 'pouls'}`);
		if (view === 'POULS')
			await page
				.getByRole('navigation', { name: 'Vues' })
				.getByRole('button', { name: 'RÉSEAU LOCAL' })
				.click();
		const star = page.getByRole('button', { name: 'Borne de la box' });
		await expect(star).toBeVisible();
		const fiche = page.locator('.lan aside.data');
		// La carte s'affiche à l'échelle 1, puis s'ajuste à sa place (`ready`) : mesurer après, une fois immobile.
		await expect(page.locator('.lan .scene.ready')).toBeVisible();
		let before = await measure(page);
		await expect
			.poll(async () => {
				const last = before.transform;
				before = await measure(page);
				return before.transform === last;
			})
			.toBe(true);

		await star.click();
		await expect(fiche).toBeVisible();
		await expect
			.poll(async () => {
				const now = await measure(page);
				return now.right <= /** @type {number} */ (now.fiche) && now.left >= now.stage;
			})
			.toBe(true);
		expect((await measure(page)).pads).toEqual(before.pads);

		// Échap ferme la fiche sans quitter l'onglet, et la scène revient à sa place.
		await page.keyboard.press('Escape');
		await expect(fiche).toHaveCount(0);
		await expect.poll(async () => (await measure(page)).transform).toBe(before.transform);

		// Sans focus sur un bouton (WebKit n'en donne pas au clic, un clic dans le texte non plus) : pareil.
		await star.click();
		await fiche.locator('.who').first().click();
		expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BUTTON');
		await page.keyboard.press('Escape');
		await expect(fiche).toHaveCount(0);
		await expect(star).toBeVisible();

		// La légende prend la même place.
		await page.getByRole('button', { name: 'Légende du scan' }).click();
		await expect(fiche).toBeVisible();
		await expect
			.poll(async () => {
				const now = await measure(page);
				return now.right <= /** @type {number} */ (now.fiche);
			})
			.toBe(true);
	});
}

test('réseau local : au doigt, un appui dans le vide après un glissé rend la main', async ({
	browser
}) => {
	const context = await browser.newContext({
		viewport: { width: 1440, height: 900 },
		hasTouch: true,
		reducedMotion: 'reduce'
	});
	const page = await context.newPage();
	await page.goto(`${base}/?desk=main`);
	await expect(page.locator('.lan .scene.ready')).toBeVisible();
	const stage = page.locator('.lan .stage');
	const box = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await stage.boundingBox()
	);
	/** Un point de la scène sans rien dessous. */
	const free = () =>
		stage.evaluate((el) => {
			const r = el.getBoundingClientRect();
			for (let y = r.top + 60; y < r.bottom - 60; y += 20)
				for (let x = r.left + 80; x < r.left + r.width * 0.6; x += 20) {
					const spots = [0, -15, -45].map((d) => document.elementFromPoint(x + d, y));
					if (spots.every((at) => at && el.contains(at) && !at.closest('button, aside')))
						return { x, y };
				}
			throw new Error('aucun vide');
		});
	// Le premier appui ne fait qu'activer la carte (`touchCard`).
	await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
	// La fiche s'ouvre avant le glissé : l'ouvrir après, d'un clic, effacerait la marque qu'on cherche.
	const fiche = page.locator('.lan aside.data');
	await page.getByRole('button', { name: 'Borne de la box' }).focus();
	await page.keyboard.press('Enter');
	await expect(fiche).toBeVisible();
	// Un glissé n'a lieu que zoomé.
	await stage.getByRole('button', { name: 'Zoom avant' }).tap();
	const from = await free();
	const scene = page.locator('.lan .scene');
	const place = () => scene.evaluate((el) => getComputedStyle(el).transform);
	const before = await place();
	const touch = await context.newCDPSession(page);
	await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
	for (const d of [15, 30, 45])
		await touch.send('Input.dispatchTouchEvent', {
			type: 'touchMove',
			touchPoints: [{ x: from.x - d, y: from.y }]
		});
	await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await expect.poll(place).not.toBe(before);
	await expect(fiche).toBeVisible();

	const spot = await free();
	await page.touchscreen.tap(spot.x, spot.y);
	await expect(fiche).toHaveCount(0);
	await context.close();
});

test("réseau local : les étiquettes d'arcs nomment chaque classe avec son nombre et suivent les filtres", async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.goto(`${base}/?desk=main`);
	await expect(page.locator('.lan .scene.ready')).toBeVisible();
	await page.evaluate(() => document.fonts.ready);

	const labels = page.locator('.lan .arc-label');
	await expect(labels.first()).toBeVisible();
	const initial = await labels.allTextContents();
	expect(initial.length).toBeGreaterThanOrEqual(3);
	expect(initial.some((txt) => /TÉLÉPHONES\s*·\s*3/.test(txt))).toBe(true);
	expect(initial.some((txt) => /MAISON\s*·\s*\d+/.test(txt))).toBe(true);

	// Lisibles (>= 11 px rendus) et sans chevauchement entre elles ni sortie de la scène
	const check = await page.evaluate(() => {
		const stage = /** @type {Element} */ (
			document.querySelector('.lan .stage')
		).getBoundingClientRect();
		const els = [...document.querySelectorAll('.lan .arc-label')];
		const rects = els.map((el) => ({ text: el.textContent, r: el.getBoundingClientRect() }));
		const bad = [];
		for (let i = 0; i < rects.length; i++) {
			const { text, r } = rects[i];
			if (r.height < 11) bad.push(`trop petit : ${text} (${r.height.toFixed(1)}px)`);
			if (
				r.left < stage.left - 1 ||
				r.right > stage.right + 1 ||
				r.top < stage.top - 1 ||
				r.bottom > stage.bottom + 1
			)
				bad.push(`hors cadre : ${text}`);
			for (const other of rects.slice(i + 1)) {
				const overlapX = Math.min(r.right, other.r.right) - Math.max(r.left, other.r.left);
				const overlapY = Math.min(r.bottom, other.r.bottom) - Math.max(r.top, other.r.top);
				if (overlapX > 1 && overlapY > 1) bad.push(`chevauchement : ${text} / ${other.text}`);
			}
		}
		return bad;
	});
	expect(check).toEqual([]);

	// Masquer la classe Téléphones retire son étiquette d'arc ; la réactiver la remet.
	const phoneFilter = page.locator('.lan .filters button', { hasText: /TÉLÉPHONES/i }).first();
	await phoneFilter.click();
	await expect(page.locator('.lan .arc-label[data-kind="phone"]')).toHaveCount(0);
	await phoneFilter.click();
	await expect(page.locator('.lan .arc-label[data-kind="phone"]').first()).toBeVisible();

	// Activer HORS LIGNE met à jour le compte des classes Wi-Fi.
	const offlineFilter = page.locator('.lan .filters button', { hasText: /HORS LIGNE/i }).first();
	await offlineFilter.click();
	await expect
		.poll(async () => (await labels.allTextContents()).some((txt) => /·\s*\d+/.test(txt)))
		.toBe(true);
	const afterOff = await labels.allTextContents();
	expect(afterOff).not.toEqual(initial);
});
