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

	// Masquer la classe Téléphones via FILTRES retire son étiquette d'arc ; la réactiver la remet.
	const bar = page.locator('.lan .filters');
	await bar.getByRole('button', { name: /^FILTRES/ }).click();
	const pop = page.locator('.filter-pop:popover-open');
	await expect(pop).toBeVisible();
	const phoneBox = pop.getByRole('checkbox', { name: /Téléphones/i });
	await phoneBox.uncheck();
	await expect(pop).toBeVisible();
	await expect(page.locator('.lan .arc-label[data-kind="phone"]')).toHaveCount(0);
	await phoneBox.check();
	await expect(page.locator('.lan .arc-label[data-kind="phone"]').first()).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(pop).toHaveCount(0);

	// Activer HORS LIGNE met à jour le compte des classes Wi-Fi.
	const offlineFilter = page.locator('.lan .filters button', { hasText: /HORS LIGNE/i }).first();
	await offlineFilter.click();
	await expect
		.poll(async () => (await labels.allTextContents()).some((txt) => /·\s*\d+/.test(txt)))
		.toBe(true);
	const afterOff = await labels.allTextContents();
	expect(afterOff).not.toEqual(initial);
});

/** La place de chaque commande de la barre et de la scène. @param {import('@playwright/test').Page} page */
const places = (page) =>
	page.evaluate(() =>
		['.lan-filter', '.lan-filter + button', '.export-btn', '.stage'].map((selector) => {
			const r = /** @type {Element} */ (
				document.querySelector(`.lan ${selector}`)
			).getBoundingClientRect();
			return { x: r.x, y: r.y, width: r.width, height: r.height };
		})
	);

test('réseau local : menu FILTRES, compte sans déplacement, persistance et clavier', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: 1460, height: 900 });
	await page.goto(`${base}/?desk=main`);
	await expect(page.locator('.lan .scene.ready')).toBeVisible();
	await page.evaluate(() => document.fonts.ready);

	const bar = page.locator('.lan .filters');
	const button = bar.getByRole('button', { name: /^FILTRES/ });
	const pop = page.locator('.filter-pop:popover-open');
	await expect(button).toHaveAttribute('aria-expanded', 'false');
	await expect(button).toHaveAccessibleName('FILTRES');
	await expect(bar.getByRole('button', { name: /MASQUÉ/i })).toHaveCount(0);
	// Sans source, ni rythme ni assistant : la roue n'a rien à régler, elle ne s'affiche pas.
	await expect(page.locator('.lan .gear')).toHaveCount(0);

	// Juste à gauche de HORS LIGNE, même ligne et même hauteur.
	const before = await places(page);
	const [filterBox, offlineBox] = before;
	expect(filterBox.x + filterBox.width).toBeLessThanOrEqual(offlineBox.x + 6);
	expect(filterBox.y).toBeCloseTo(offlineBox.y, 0);
	expect(filterBox.height).toBeCloseTo(offlineBox.height, 0);

	await button.click();
	await expect(pop).toBeVisible();
	await expect(button).toHaveAttribute('aria-expanded', 'true');
	const popBox = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await pop.boundingBox()
	);
	expect(popBox.y).toBeGreaterThanOrEqual(filterBox.y + filterBox.height);
	const group = pop.getByRole('group', { name: 'AFFICHER' });
	const wired = group.getByRole('checkbox', { name: /Câble/i });
	await expect(wired).toBeChecked();
	await expect(group.getByRole('checkbox', { name: /Wi-Fi/i })).toBeChecked();
	const reset = group.getByRole('button', { name: 'TOUT AFFICHER' });
	await expect(reset).toBeDisabled();

	// Décocher agit aussitôt, sans fermer le menu ; le compte apparaît sans rien déplacer.
	await group.getByRole('checkbox', { name: /Téléphones/i }).uncheck();
	await expect(pop).toBeVisible();
	await expect(reset).toBeEnabled();
	await expect(button).toHaveText(/FILTRES·3$/);
	await expect(button).toHaveAccessibleDescription('3 appareils masqués');
	await expect(page.locator('.lan .arc-label[data-kind="phone"]')).toHaveCount(0);
	expect(await places(page)).toEqual(before);

	// Échap, puis un clic dehors : le menu se ferme et le bouton reprend le focus.
	await page.keyboard.press('Escape');
	await expect(pop).toHaveCount(0);
	await expect(button).toBeFocused();
	await expect(button).toHaveAttribute('aria-expanded', 'false');
	await button.click();
	await expect(pop).toBeVisible();
	await page.mouse.click(1455, 895);
	await expect(pop).toHaveCount(0);
	await expect(button).toBeFocused();
	await expect(button).toHaveAttribute('aria-expanded', 'false');

	// Les choix survivent au rechargement (preemdesk.lan.filters).
	await page.reload();
	await expect(page.locator('.lan .scene.ready')).toBeVisible();
	await expect(button).toHaveText(/FILTRES·3$/);
	await expect(page.locator('.lan .arc-label[data-kind="phone"]')).toHaveCount(0);

	// HORS LIGNE affiché : les hors ligne masqués comptent aussi (3 en ligne + 7 hors ligne).
	const offline = bar.getByRole('button', { name: /^HORS LIGNE/ });
	await offline.click();
	await expect(button).toHaveText(/FILTRES·10$/);
	await offline.click();
	await expect(button).toHaveText(/FILTRES·3$/);

	// Au clavier.
	await button.focus();
	await page.keyboard.press('Enter');
	await expect(pop).toBeVisible();
	await wired.focus();
	await page.keyboard.press('Space');
	await expect(wired).not.toBeChecked();
	await page.keyboard.press('Space');
	await expect(wired).toBeChecked();
	await reset.click();
	await expect(pop).toBeVisible();
	await expect(button).toHaveAccessibleName('FILTRES');
	await page.keyboard.press('Escape');
	await expect(button).toBeFocused();
});

test('réseau local : FILTRES dans POULS, en visite extérieure et en kiosque', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: 1460, height: 900 });
	const button = page.locator('.lan .filters').getByRole('button', { name: /^FILTRES/ });
	const pop = page.locator('.filter-pop:popover-open');

	await page.goto(`${base}/?desk=pouls`);
	const tab = page
		.getByRole('navigation', { name: 'Vues' })
		.getByRole('button', { name: 'RÉSEAU LOCAL' });
	await tab.click();
	await button.click();
	await pop.getByRole('checkbox', { name: /Téléphones/i }).uncheck();
	await expect(button).toHaveText(/FILTRES·3$/);
	// Échap ferme le menu, pas l'onglet.
	await page.keyboard.press('Escape');
	await expect(pop).toHaveCount(0);
	await expect(button).toBeVisible();

	await page.goto(`${base}/?desk=main&zone=outside`);
	await expect(button).toHaveText(/FILTRES·3$/);
	await button.click();
	await pop.getByRole('button', { name: 'TOUT AFFICHER' }).click();
	await expect(button).toHaveAccessibleName('FILTRES');
	await pop.getByRole('checkbox', { name: /Téléphones/i }).uncheck();
	await expect(button).toHaveText(/FILTRES·3$/);

	// Kiosque : pas de bouton, et le masquage enregistré est ignoré.
	await page.goto(`${base}/?desk=main&kiosk=1`);
	await expect(page.locator('.lan .scene.ready')).toBeVisible();
	await expect(button).toHaveCount(0);
	await expect(page.locator('.lan .arc-label[data-kind="phone"]').first()).toBeVisible();
});

for (const width of [390, 360]) {
	test(`réseau local : FILTRES au doigt à ${width} px, cibles de 44 px et barre sur une ligne`, async ({
		browser
	}) => {
		const context = await browser.newContext({
			viewport: { width, height: 844 },
			hasTouch: true,
			isMobile: true,
			reducedMotion: 'reduce'
		});
		const page = await context.newPage();
		await page.goto(`${base}/?desk=main`);
		await expect(page.locator('.lan .scene.ready')).toBeVisible();
		const button = page.locator('.lan-filter');
		// Le premier appui active la carte (`touchCard`), le suivant ouvre le menu.
		await page
			.locator('.card:has(.lan)')
			.first()
			.tap({ position: { x: 20, y: 10 } });
		await button.tap();
		const pop = page.locator('.filter-pop:popover-open');
		await expect(pop).toBeVisible();
		const box = /** @type {{x:number,y:number,width:number,height:number}} */ (
			await pop.boundingBox()
		);
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(width);
		const heights = await pop
			.locator('.lan-opt')
			.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
		expect(heights.length).toBeGreaterThanOrEqual(4);
		for (const height of heights) expect(height).toBeGreaterThanOrEqual(43.5);

		await pop.getByRole('checkbox', { name: /Téléphones/i }).uncheck();
		await pop.getByRole('button', { name: /FERMER/i }).click();
		await expect(button).toHaveText(/FILTRES·3$/);
		const buttons = (await places(page)).slice(0, 3);
		for (const place of buttons) {
			expect(place.height).toBeGreaterThanOrEqual(43.5);
			expect(place.width).toBeGreaterThanOrEqual(43.5);
			expect(Math.abs(place.y - buttons[0].y)).toBeLessThanOrEqual(1);
			expect(place.x + place.width).toBeLessThanOrEqual(width);
		}
		await context.close();
	});
}
