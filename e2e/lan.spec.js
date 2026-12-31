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

	// Masquer la classe Téléphones via la roue crantée (visible sans survol dans la barre) retire son étiquette d'arc ; la réactiver la remet.
	const bar = page.locator('.lan .filters');
	const gear = bar.getByRole('button', { name: 'Options de la carte' });
	await expect(gear).toBeVisible();
	await gear.click();
	const pop = page.locator('.gear-panel:popover-open');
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

test('réseau local : filtres dans la roue crantée, N MASQUÉS sans déplacement, persistance et clavier', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: 1460, height: 900 });
	await page.goto(`${base}/?desk=main`);
	await expect(page.locator('.lan .scene.ready')).toBeVisible();

	// La barre ne garde que HORS LIGNE, EXPORT et la roue crantée (visible SANS survol, pas dans .head).
	const card = page.locator('.card:has(.lan)').first();
	await expect(card.locator('.head .actions')).toHaveCount(0);
	const bar = page.locator('.lan .filters');
	const gear = bar.getByRole('button', { name: 'Options de la carte' });
	await expect(bar.getByRole('button', { name: /HORS LIGNE/i })).toBeVisible();
	await expect(bar.getByRole('button', { name: /EXPORT/i })).toBeVisible();
	await expect(gear).toBeVisible();
	await expect(bar.getByRole('button', { name: /CÂBLE/i })).toHaveCount(0);
	await expect(bar.getByRole('button', { name: /WI-FI/i })).toHaveCount(0);
	await expect(bar.getByRole('button', { name: /TÉLÉPHONES/i })).toHaveCount(0);
	await expect(bar.getByRole('button', { name: /MASQUÉ/i })).toHaveCount(0);

	const exportBtn = bar.getByRole('button', { name: /EXPORT/i });
	const stage = page.locator('.lan .stage');
	const exportBefore = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await exportBtn.boundingBox()
	);
	const gearBefore = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await gear.boundingBox()
	);
	const stageBefore = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await stage.boundingBox()
	);
	// La roue est juste à droite d'EXPORT, sur la même ligne et de même hauteur.
	expect(gearBefore.x).toBeGreaterThanOrEqual(exportBefore.x + exportBefore.width - 1);
	expect(Math.abs(gearBefore.y - exportBefore.y)).toBeLessThanOrEqual(2);
	expect(Math.abs(gearBefore.height - exportBefore.height)).toBeLessThanOrEqual(2);

	// Ouvre la roue crantée existante (alignée à droite, entièrement dans l'écran) : section AFFICHER.
	await gear.click();
	const pop = page.locator('.gear-panel:popover-open');
	await expect(pop).toBeVisible();
	const popDeskBox = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await pop.boundingBox()
	);
	expect(popDeskBox.x).toBeGreaterThanOrEqual(0);
	expect(popDeskBox.x + popDeskBox.width).toBeLessThanOrEqual(1460);
	const showGroup = pop.getByRole('group', { name: 'AFFICHER' });
	await expect(showGroup).toBeVisible();
	await expect(showGroup.getByRole('checkbox', { name: /Câble/i })).toBeChecked();
	await expect(showGroup.getByRole('checkbox', { name: /Wi-Fi/i })).toBeChecked();
	const resetBtn = showGroup.getByRole('button', { name: 'TOUT AFFICHER' });
	await expect(resetBtn).toBeDisabled();

	// Décocher Téléphones agit immédiatement sans refermer la roue et fait apparaître 3 MASQUÉS sans rien déplacer.
	await showGroup.getByRole('checkbox', { name: /Téléphones/i }).uncheck();
	await expect(pop).toBeVisible();
	await expect(resetBtn).toBeEnabled();
	await expect(page.locator('.lan .arc-label[data-kind="phone"]')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(pop).toHaveCount(0);

	const hiddenBtn = bar.getByRole('button', { name: /3 MASQUÉS/i });
	await expect(hiddenBtn).toBeVisible();
	const exportAfter = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await exportBtn.boundingBox()
	);
	const stageAfter = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await stage.boundingBox()
	);
	expect(Math.abs(exportAfter.x - exportBefore.x)).toBeLessThanOrEqual(0.5);
	expect(Math.abs(exportAfter.y - exportBefore.y)).toBeLessThanOrEqual(0.5);
	expect(Math.abs(stageAfter.y - stageBefore.y)).toBeLessThanOrEqual(0.5);
	expect(Math.abs(stageAfter.height - stageBefore.height)).toBeLessThanOrEqual(0.5);

	// Rechargement : les choix survivent dans localStorage (preemdesk.lan.filters).
	await page.reload();
	await expect(page.locator('.lan .scene.ready')).toBeVisible();
	await expect(bar.getByRole('button', { name: /3 MASQUÉS/i })).toBeVisible();
	await expect(page.locator('.lan .arc-label[data-kind="phone"]')).toHaveCount(0);

	// Activer HORS LIGNE inclut les hors ligne masqués dans le compte (3 en ligne + 7 hors ligne = 10).
	const offlineBtn = bar.getByRole('button', { name: /HORS LIGNE/i });
	await offlineBtn.click();
	await expect(bar.getByRole('button', { name: /10 MASQUÉS/i })).toBeVisible();
	await offlineBtn.click();
	await expect(bar.getByRole('button', { name: /3 MASQUÉS/i })).toBeVisible();

	// Barre sur une seule ligne à 1460 px et 2560 px avec HORS LIGNE, 3 MASQUÉS, EXPORT et la roue.
	for (const width of [1460, 2560]) {
		await page.setViewportSize({ width, height: 900 });
		const rects = await bar.locator('> *').evaluateAll((els) =>
			els.map((el) => {
				const r = el.getBoundingClientRect();
				return { top: r.top, right: r.right };
			})
		);
		expect(rects.length).toBe(3);
		expect(
			Math.max(...rects.map((r) => r.top)) - Math.min(...rects.map((r) => r.top))
		).toBeLessThanOrEqual(4);
		expect(Math.max(...rects.map((r) => r.right))).toBeLessThanOrEqual(width);
	}
	await page.setViewportSize({ width: 1460, height: 900 });

	// Cliquer sur N MASQUÉS ouvre la roue sur la section AFFICHER et y place le focus.
	await bar.getByRole('button', { name: /3 MASQUÉS/i }).click();
	await expect(pop).toBeVisible();
	await expect
		.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('.lan-show'))))
		.toBe(true);

	// Clavier : Espace sur Câble masque puis rétablit le câble ; TOUT AFFICHER rétablit tout ; Échap rend le focus à la roue.
	await page.keyboard.press('Space');
	await expect(pop.getByRole('checkbox', { name: /Câble/i })).not.toBeChecked();
	await page.keyboard.press('Space');
	await expect(pop.getByRole('checkbox', { name: /Câble/i })).toBeChecked();

	await pop.getByRole('button', { name: 'TOUT AFFICHER' }).click();
	await expect(pop).toBeVisible();
	await expect(bar.getByRole('button', { name: /MASQUÉ/i })).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(pop).toHaveCount(0);
	await expect(gear).toBeFocused();
});

test('réseau local : roue crantée dans POULS, à 390 px (tactile 44 px), visite extérieure et kiosque', async ({
	browser
}) => {
	// 1. Onglet de la vue en étiquettes (POULS) : roue dans la barre, visible SANS survol, plus de tagAction.
	const ctx = await browser.newContext({
		viewport: { width: 1460, height: 900 },
		reducedMotion: 'reduce'
	});
	const page = await ctx.newPage();
	await page.goto(`${base}/?desk=pouls`);
	await page
		.getByRole('navigation', { name: 'Vues' })
		.getByRole('button', { name: 'RÉSEAU LOCAL' })
		.click();
	await expect(page.locator('.lan .scene.ready')).toBeVisible();
	const card = page.locator('.card:has(.lan)').first();
	await expect(card.locator('.head .actions')).toHaveCount(0);
	const poulsGear = page
		.locator('.lan .filters')
		.getByRole('button', { name: 'Options de la carte' });
	await expect(poulsGear).toBeVisible();
	await poulsGear.click();
	const pop = page.locator('.gear-panel:popover-open');
	await expect(pop).toBeVisible();
	await pop.getByRole('checkbox', { name: /Wi-Fi/i }).uncheck();
	await page.keyboard.press('Escape');
	await expect(page.locator('.lan .filters button', { hasText: /MASQUÉS?/i })).toBeVisible();
	await page.locator('.lan .filters button', { hasText: /MASQUÉS?/i }).click();
	await expect(pop).toBeVisible();
	await pop.getByRole('button', { name: 'TOUT AFFICHER' }).click();
	await page.keyboard.press('Escape');

	// 2. Visite extérieure (?zone=outside) : filtres locaux utilisables, aucun réglage d'écriture modifiable ni IA.
	await page.goto(`${base}/?desk=main&zone=outside`);
	await expect(page.locator('.lan .scene.ready')).toBeVisible();
	const outGear = page
		.locator('.lan .filters')
		.getByRole('button', { name: 'Options de la carte' });
	await expect(outGear).toBeVisible();
	await outGear.click();
	await expect(pop).toBeVisible();
	for (const sel of await pop.locator('select').all()) {
		await expect(sel).toBeDisabled();
	}
	await expect(pop.getByRole('button', { name: /ENVOYER À L’IA/i })).toHaveCount(0);
	await pop.getByRole('checkbox', { name: /Téléphones/i }).uncheck();
	await expect(page.locator('.lan .filters button', { hasText: /3 MASQUÉS/i })).toBeVisible();
	await pop.getByRole('button', { name: 'TOUT AFFICHER' }).click();
	await page.keyboard.press('Escape');

	// 3. Mode kiosque (?kiosk=1) : pas de roue, et même avec des filtres masquants dans localStorage, aucun appareil caché.
	await page.evaluate(() => {
		localStorage.setItem(
			'preemdesk.lan.filters',
			JSON.stringify({ wifi: true, wired: true, offline: false, off: { phone: true } })
		);
	});
	await page.goto(`${base}/?desk=main&kiosk=1`);
	await expect(page.locator('.lan .scene.ready')).toBeVisible();
	await expect(page.locator('.lan .filters .gear')).toBeHidden();
	await expect(page.locator('.lan .arc-label[data-kind="phone"]').first()).toBeVisible();
	await ctx.close();

	// 4. Mobile 390 px (tactile, cibles >= 44 px, barre sur une ligne, roue visible sans survol, popover dans l'écran)
	const mobCtx = await browser.newContext({
		viewport: { width: 390, height: 844 },
		hasTouch: true,
		reducedMotion: 'reduce'
	});
	const mob = await mobCtx.newPage();
	await mob.goto(`${base}/?desk=main`);
	await expect(mob.locator('.lan .scene.ready')).toBeVisible();
	const mobCard = mob.locator('.card:has(.lan)').first();
	const mobGear = mob.locator('.lan .filters').getByRole('button', { name: 'Options de la carte' });
	await expect(mobGear).toBeVisible();
	// Le premier appui active la carte (`touchCard`), le suivant ouvre la roue.
	await mobCard.tap({ position: { x: 20, y: 20 } });
	await mobGear.tap();
	const mobPop = mob.locator('.gear-panel:popover-open');
	await expect(mobPop).toBeVisible();
	const popBox = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await mobPop.boundingBox()
	);
	expect(popBox.x).toBeGreaterThanOrEqual(0);
	expect(popBox.x + popBox.width).toBeLessThanOrEqual(391);
	const optHeights = await mobPop
		.locator('.lan-opt')
		.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
	expect(optHeights.length).toBeGreaterThanOrEqual(4);
	for (const h of optHeights) expect(h).toBeGreaterThanOrEqual(43.5);

	await mobPop.getByRole('checkbox', { name: /Téléphones/i }).uncheck();
	await mobPop.getByRole('button', { name: /FERMER/i }).click();
	// Barre sur une seule ligne : HORS LIGNE, 3 MASQUÉS, EXPORT et la roue alignés sans déborder ni couper.
	const barRects = await mob.locator('.lan .filters > *').evaluateAll((els) =>
		els.map((el) => {
			const r = el.getBoundingClientRect();
			return { top: r.top, bottom: r.bottom, right: r.right };
		})
	);
	expect(barRects.length).toBe(3);
	expect(
		Math.max(...barRects.map((r) => r.top)) - Math.min(...barRects.map((r) => r.top))
	).toBeLessThanOrEqual(6);
	expect(Math.max(...barRects.map((r) => r.right))).toBeLessThanOrEqual(390);
	await mobCtx.close();
});
