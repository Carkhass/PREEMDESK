/**
 * Règles permanentes de l'interface, quel que soit le changement : l'en-tête ne bouge pas d'une vue à
 * l'autre, aucune carte ne passe au noir, les ouvertures restent fluides, et `vite dev` démarre.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || '4174');
const LIVE = `http://127.0.0.1:${PORT + 1000}`;
const FAKE = `http://127.0.0.1:${PORT + 2000}`;

const GROUPS = ['Infra', 'Médias', 'Réseau', 'Maison', 'Outils', 'Archives', 'Jeux', 'Labo'];

/** Une cinquantaine de services en huit groupes, trois desks dont la vue en étiquettes. @param {string} [side] */
function yaml(side = 'top') {
	const groups = GROUPS.map((group, i) => {
		const items = Array.from(
			{ length: 6 },
			(_, j) => `      - { name: Svc ${i}-${j}, href: "${FAKE}/agenda" }`
		);
		return `  - group: ${group}\n    items:\n${items.join('\n')}`;
	});
	return `title: INVARIANTS//E2E
locale: fr-FR
appearance: { theme: jaune, background: oled, greeting: false }
providers: {}
services:
${groups.join('\n')}
layouts:
  header: { side: ${side} }
  desktop:
    name: PRINCIPAL
    columns: [1fr, 1fr]
    widgets: [{ type: services, col: 1 }, { type: alerts, col: 2 }]
  desks:
    - { id: reseau, name: RÉSEAU, columns: [1fr, 1fr], widgets: [{ type: network, col: 1 }, { type: lan, col: 2 }] }
    - { id: pouls, name: POULS, labels: {} }
`;
}

const DESKS = ['POULS', 'PRINCIPAL', 'RÉSEAU'];

/** @param {import('@playwright/test').Page} page @param {string} name */
async function goDesk(page, name) {
	const tab = page.locator('.head .desk-btn', { hasText: name });
	await tab.click();
	await expect(tab).toHaveAttribute('aria-current', 'page');
	await expect(page.locator('.track.sliding')).toHaveCount(0);
}

/** Règle la config du serveur factice, puis attend que la page la serve. @param {import('@playwright/test').Page} page @param {string} config */
async function configure(page, config) {
	const revision = async () =>
		(await (await page.request.get(`${LIVE}/api/version`)).json()).revision;
	const before = await revision();
	const current = await (await page.request.get(`${FAKE}/config`)).text();
	if (current === config) return;
	await page.request.put(`${FAKE}/config`, { data: config });
	await expect.poll(revision, { intervals: [100] }).not.toBe(before);
}

test.describe('Règles permanentes de l’interface', () => {
	test.use({ baseURL: LIVE });
	let original = '';
	test.beforeAll(async ({ request }) => {
		original = await (await request.get(`${FAKE}/config`)).text();
	});
	test.afterAll(async ({ browser }) => {
		const page = await browser.newPage();
		// Rechargée avant de rendre la main : la suite suivante la lit tout de suite.
		if (original) await configure(page, original);
		await page.close();
	});

	/**
	 * Les cases de l'en-tête. Le logo a des effets (glitch, écusson) : on mesure sa case, pas ses lettres.
	 * @param {import('@playwright/test').Page} page
	 */
	const headerBoxes = (page) =>
		page.evaluate(async () => {
			await document.fonts.ready;
			await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
			const boxes = {};
			for (const selector of [
				'header.head',
				'header.head .identity',
				'header.head .desk-btn',
				'header.head .tools-slot',
				'header.head .gear',
				'header.head .clock-block'
			]) {
				document.querySelectorAll(selector).forEach((el, i) => {
					const { x, y, width, height } = el.getBoundingClientRect();
					const box = [x, y + scrollY, width, height];
					if (width) boxes[`${selector} #${i}`] = box;
				});
			}
			return boxes;
		});

	/** @param {Record<string, number[]>} got @param {Record<string, number[]>} want */
	function drift(got, want) {
		const out = [];
		for (const key of new Set([...Object.keys(got), ...Object.keys(want)])) {
			const [a, b] = [got[key], want[key]];
			if (!a || !b) out.push(`${key} absent`);
			else if (a.some((n, i) => Math.abs(n - b[i]) > 0.5))
				out.push(`${key} [${a.map((n) => +n.toFixed(1))}] ≠ [${b.map((n) => +n.toFixed(1))}]`);
		}
		return out;
	}

	for (const touch of [false, true]) {
		test.describe(touch ? 'au doigt' : 'à la souris', () => {
			test.use({ hasTouch: touch, reducedMotion: 'reduce' });

			test('en-tête : mêmes places sur chaque desk, avec et sans alerte', async ({ page }) => {
				await configure(page, yaml());
				const sizes = [
					[1460, 880],
					[1920, 1080],
					[800, 1100],
					[390, 844]
				];
				/** @type {Record<string, Record<string, number[]>>} */
				const reference = {};
				const wrong = [];
				for (const alert of ['', '&alerttest=1']) {
					await page.goto(`/?desk=pouls${alert}`);
					expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(touch);
					for (const [width, height] of sizes) {
						await page.setViewportSize({ width, height });
						for (const desk of DESKS) {
							await goDesk(page, desk);
							const size = `${width}×${height}`;
							const boxes = await headerBoxes(page);
							reference[size] ??= boxes;
							const moved = drift(boxes, reference[size]);
							if (moved.length)
								wrong.push(`${size} ${desk}${alert ? ' (alerte)' : ''} : ${moved.join(' ; ')}`);
						}
					}
				}
				expect(wrong.join('\n')).toBe('');
			});
		});
	}

	test.describe('en-tête en bas', () => {
		test.use({ reducedMotion: 'reduce' });
		test('mêmes places sur chaque desk', async ({ page }) => {
			await configure(page, yaml('bottom'));
			await page.setViewportSize({ width: 1460, height: 880 });
			await page.goto('/?desk=pouls');
			// Le serveur rend l'en-tête en haut : la référence se prend une fois la page en place.
			await expect(page.locator('.head.low')).toBeVisible();
			const want = await headerBoxes(page);
			for (const desk of DESKS.slice(1)) {
				await goDesk(page, desk);
				expect(drift(await headerBoxes(page), want), desk).toEqual([]);
			}
		});
	});

	test('changement de vue : aucune carte visible ne passe au noir', async ({ page }) => {
		await configure(page, yaml());
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=pouls');
		await expect(page.getByText('Svc 7-5').first()).toBeVisible();
		for (const desk of ['PRINCIPAL', 'POULS', 'RÉSEAU', 'POULS']) {
			// Image par image pendant le glissement et les glitchs qui le suivent.
			await page.evaluate(() => {
				const bad = (window.__blank = new Set());
				const end = performance.now() + 900;
				const frame = () => {
					for (const card of document.querySelectorAll('.desk:not(.off) section')) {
						const box = card.getBoundingClientRect();
						if (!box.height || box.right <= 0 || box.left >= innerWidth) continue;
						const style = getComputedStyle(card);
						const cut = /^inset\(([\d.]+)%(?: [\d.]+\w*)? ([\d.]+)%/.exec(style.clipPath);
						const why =
							cut && Number(cut[1]) + Number(cut[2]) > 50
								? style.clipPath
								: style.visibility !== 'visible' || style.opacity === '0'
									? 'cachée'
									: !card.textContent?.trim()
										? 'vide'
										: '';
						if (why) bad.add(`${card.classList[0]} : ${why}`);
					}
					if (performance.now() < end) requestAnimationFrame(frame);
				};
				requestAnimationFrame(frame);
			});
			await goDesk(page, desk);
			await page.waitForTimeout(900);
			expect(await page.evaluate(() => [...window.__blank]), `vers ${desk}`).toEqual([]);
		}
	});

	test('changement de vue : Services et ses socles glitchent à l’arrivée en rouge/cyan, sur POULS et un desk normal', async ({
		page
	}) => {
		await configure(page, yaml());
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=pouls');
		await expect(page.getByText('Svc 7-5').first()).toBeVisible();
		/** @param {string} desk */
		const measure = async (desk) => {
			await page.evaluate(() => {
				window.__arrival = new Promise((resolve) => {
					let slideStart = 0;
					let panelAt = -1;
					let panelFilter = '';
					let socleAt = -1;
					let socleFilter = '';
					let panelPos = -1;
					const end = performance.now() + 1400;
					const frame = () => {
						const now = performance.now();
						if (!slideStart && document.querySelector('.track.sliding')) slideStart = now;
						const panel = [...document.querySelectorAll('.desk:not(.off) section.cw-panel')].find(
							(el) => el.textContent?.includes('Svc 7-5')
						);
						if (panel) {
							if (panel.classList.contains('cw-glitching')) {
								if (panelAt < 0 && slideStart) {
									panelAt = now - slideStart;
									panelPos = Math.abs(panel.getBoundingClientRect().left);
								}
								const f = getComputedStyle(panel).filter;
								if (f && f.includes('drop-shadow') && !f.includes('0px 0px 0px') && !panelFilter)
									panelFilter = f;
							}
							for (const socle of panel.querySelectorAll('section.cw-glitching')) {
								if (socleAt < 0 && slideStart) socleAt = now - slideStart;
								const f = getComputedStyle(socle).filter;
								if (f && f.includes('drop-shadow') && !f.includes('0px 0px 0px') && !socleFilter)
									socleFilter = f;
							}
						}
						if (now < end) requestAnimationFrame(frame);
						else resolve({ panelAt, panelFilter, socleAt, socleFilter, panelPos });
					};
					requestAnimationFrame(frame);
				});
			});
			await goDesk(page, desk);
			const found = await page.evaluate(() => window.__arrival);
			await page.waitForTimeout(300);
			return found;
		};
		// Passage à blanc pour monter les deux desks avant de mesurer.
		await goDesk(page, 'PRINCIPAL');
		await page.waitForTimeout(900);
		await goDesk(page, 'POULS');
		await page.waitForTimeout(900);
		const principal = await measure('PRINCIPAL');
		const pouls = await measure('POULS');
		for (const [label, found] of [
			['PRINCIPAL', principal],
			['POULS', pouls]
		]) {
			// Le glitch démarre vers la fin du glissement (cartes presque en place), pas pendant sa partie rapide.
			expect(found.panelAt, `${label} : départ Services`).toBeGreaterThanOrEqual(180);
			expect(found.socleAt, `${label} : départ socles`).toBeGreaterThanOrEqual(180);
			// Dédoublement rouge (#ff1a1a) et cyan (#3ad6e0) par drop-shadow sur la carte et ses socles.
			expect(found.panelFilter, `${label} : drop-shadow rouge sur Services`).toContain(
				'rgb(255, 26, 26)'
			);
			expect(found.panelFilter, `${label} : drop-shadow cyan sur Services`).toContain(
				'rgb(58, 214, 224)'
			);
			expect(found.socleFilter, `${label} : drop-shadow rouge sur socle`).toContain(
				'rgb(255, 26, 26)'
			);
			expect(found.socleFilter, `${label} : drop-shadow cyan sur socle`).toContain(
				'rgb(58, 214, 224)'
			);
		}
	});

	test('POULS : l’onglet Services reste monté sous les autres onglets, et ses données suivent', async ({
		page
	}) => {
		await configure(page, yaml());
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=pouls');
		const home = page.locator('.home');
		const views = page.getByRole('navigation', { name: 'Vues' });
		await expect(home.getByText('Svc 7-5').first()).toBeVisible();
		await home
			.locator('section')
			.first()
			.evaluate((el) => (window.__services = el));
		await home
			.locator('.rail section')
			.first()
			.evaluate((el) => (window.__rail = el));
		await views.getByRole('button', { name: /^ALERTES/ }).click();
		await expect(home).toHaveAttribute('inert', '');
		await expect(home.getByText('Svc 7-5').first()).not.toBeVisible();
		await expect(page.locator('.view-cell .cw-panel').first()).toBeVisible();
		await views.getByRole('button', { name: /^SERVICES/ }).click();
		await expect(home.getByText('Svc 7-5').first()).toBeVisible();
		await expect(home).not.toHaveAttribute('inert', '');
		const same = await home
			.locator('section')
			.first()
			.evaluate((el) => el === window.__services);
		expect(same, 'Services n’est pas reconstruit').toBe(true);
		const sameRail = await home
			.locator('.rail section')
			.first()
			.evaluate((el) => el === window.__rail);
		expect(sameRail, 'la colonne de droite non plus').toBe(true);
		// Une donnée qui change pendant que Services est caché s'affiche au retour.
		await views.getByRole('button', { name: /^ALERTES/ }).click();
		await configure(page, yaml().replace('Svc 7-5', 'Svc neuf'));
		await expect(home.getByText('Svc neuf').first()).toBeAttached({ timeout: 20_000 });
		await views.getByRole('button', { name: /^SERVICES/ }).click();
		await expect(home.getByText('Svc neuf').first()).toBeVisible();
	});

	test('changer l’échelle refait les mesures, sans recharger la page', async ({ page }) => {
		await configure(page, yaml());
		await page.setViewportSize({ width: 1920, height: 1080 });
		await page.goto('/');
		await goDesk(page, 'PRINCIPAL');
		await expect(page.getByText('Svc 7-5').first()).toBeVisible();
		await page.waitForTimeout(500);
		await configure(page, yaml().replace('greeting: false', 'greeting: false, scale: 130'));
		const root = () =>
			page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
		const before = await root();
		await expect.poll(root, { timeout: 20_000 }).toBeGreaterThan(before);
		const placed = () =>
			page.evaluate(() =>
				[...document.querySelectorAll('.desk:not(.off) :is(.plateau, .plateau-cell, .manager)')]
					.map((el) => {
						const box = el.getBoundingClientRect();
						return `${Math.round(box.width)}x${Math.round(box.height)}`;
					})
					.join(' ')
			);
		await page.waitForTimeout(800);
		const live = await placed();
		await page.reload();
		await goDesk(page, 'PRINCIPAL');
		await expect(page.getByText('Svc 7-5').first()).toBeVisible();
		await expect.poll(placed).toBe(live);
	});

	// Sous 1181 px, Services caché est en `display: none` : sa carte retrouve sa taille au retour, et le navigateur prévient.
	for (const width of [1460, 1100])
		test(`POULS : revenir sur Services ne recalcule pas le texte de la carte Culture (${width} px)`, async ({
			page
		}) => {
			await configure(
				page,
				yaml().replace('labels: {}', 'labels: { home: [facts] }, widgets: [{ type: facts }]')
			);
			await page.setViewportSize({ width, height: 880 });
			await page.goto('/?desk=pouls');
			const story = page.locator('.rail .story');
			await expect(story).toHaveAttribute('style', /font-size/);
			await page.evaluate(() => document.fonts.ready);
			await page.waitForTimeout(500);
			await story.evaluate((el) => {
				window.__story = el;
				window.__fits = 0;
				new MutationObserver((list) => (window.__fits += list.length)).observe(el, {
					attributeFilter: ['style']
				});
			});
			const fits = () => page.evaluate(() => window.__fits);
			const views = page.getByRole('navigation', { name: 'Vues' });
			await views.getByRole('button', { name: /^ALERTES/ }).click();
			await expect(story).not.toBeVisible();
			await page.waitForTimeout(300);
			await views.getByRole('button', { name: /^SERVICES/ }).click();
			await expect(story).toBeVisible();
			await page.waitForTimeout(500);
			expect(await story.evaluate((el) => el === window.__story), 'même bloc').toBe(true);
			expect(await fits(), 'aucun calcul au retour').toBe(0);
			await page.setViewportSize({ width: width - 200, height: 800 });
			await expect.poll(fits, 'une autre taille de fenêtre').toBeGreaterThan(0);
			await page.waitForTimeout(300);
			const before = await fits();
			await page.addStyleTag({ content: ':root { --ui-scale: 1.2 }' });
			await expect.poll(fits, 'une autre échelle').toBeGreaterThan(before);
		});

	test('POULS : une boîte de texte qui revient à une taille connue reprend son résultat', async ({
		page
	}) => {
		await configure(
			page,
			yaml().replace('labels: {}', 'labels: { home: [facts] }, widgets: [{ type: facts }]')
		);
		await page.setViewportSize({ width: 1655, height: 1316 });
		await page.goto('/?desk=pouls');
		const story = page.locator('.rail .story');
		await expect(story).toHaveAttribute('style', /font-size/);
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(500);
		/** Force la hauteur de la cellule (vide : la sienne) ; rend la taille du texte et les changements de style. @param {string} height */
		const resize = (height) =>
			story.evaluate(async (el, height) => {
				let changes = 0;
				const observer = new MutationObserver((list) => (changes += list.length));
				observer.observe(el, { attributeFilter: ['style'] });
				const cell = /** @type {HTMLElement} */ (el.closest('.scene-cell'));
				cell.style.flex = height ? `0 0 ${height}` : '';
				await new Promise((done) => setTimeout(done, 300));
				observer.disconnect();
				return { changes, size: el.style.fontSize, box: el.offsetHeight };
			}, height);
		const a = await resize('');
		const b = await resize('12rem');
		expect(b.changes, 'première fois : calculée').toBeGreaterThan(1);
		expect(b.size).not.toBe(a.size);
		for (const [height, known] of /** @type {[string, typeof a][]} */ ([
			['', a],
			['12rem', b],
			['', a]
		]))
			expect(await resize(height)).toEqual({ ...known, changes: 1 });
	});

	test('POULS : la carte qui arrive glitche une fois au changement d’onglet', async ({ page }) => {
		await configure(page, yaml());
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=pouls');
		await expect(page.locator('.home').getByText('Svc 7-5').first()).toBeVisible();
		await page.evaluate(() => {
			window.__glitched = new Set();
			window.__cyan = new Set();
			// Le dédoublement doit être porté par un cadre au fond transparent : sous un fond opaque, il ne se voit pas.
			const watch = () => {
				for (const el of document.querySelectorAll(
					'.deck .cw-glitching:is(.cw-socle, .manager), .deck .cw-glitching > .panel-body > *'
				))
					if (getComputedStyle(el).filter.includes('rgb(58, 214, 224)'))
						window.__cyan.add(el.closest('.home') ? 'services' : 'vue');
				requestAnimationFrame(watch);
			};
			watch();
			new MutationObserver((list) => {
				for (const { target } of list) {
					if (!target.classList.contains('cw-glitching')) continue;
					if (target.closest('.view-cell')) window.__glitched.add('vue');
					if (target.closest('.home')) window.__glitched.add('services');
				}
			}).observe(document.querySelector('.deck'), {
				subtree: true,
				attributeFilter: ['class']
			});
		});
		const views = page.getByRole('navigation', { name: 'Vues' });
		const glitched = () => page.evaluate(() => [...window.__glitched]);
		const cyan = () => page.evaluate(() => [...window.__cyan]);
		await views.getByRole('button', { name: /^ALERTES/ }).click();
		await expect.poll(glitched).toEqual(['vue']);
		await expect.poll(cyan).toEqual(['vue']);
		await expect(page.locator('.deck .cw-glitching')).toHaveCount(0);
		await views.getByRole('button', { name: /^SERVICES/ }).click();
		await expect.poll(glitched).toEqual(['vue', 'services']);
		await expect.poll(cyan).toEqual(['vue', 'services']);
		await expect(page.locator('.deck .cw-glitching')).toHaveCount(0);
	});

	test('Galerie : l’image est réduite à la taille de sa carte, et nette quand la carte grandit', async ({
		page
	}) => {
		await configure(
			page,
			'title: LAB\nlocale: fr-FR\nservices:\n  - group: G\n    items: [{ name: Svc, href: "http://127.0.0.1:9" }]\nlayouts:\n  desktop:\n    widgets: [{ type: gallery, col: 1 }]\n    columns: [1fr, 1fr, 1fr, 1fr]\n'
		);
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/');
		const picture = page.locator('.picture canvas');
		await expect(picture).toBeVisible();
		await expect(picture).toHaveAttribute('aria-label', /./);
		const size = () =>
			picture.evaluate((el) => ({ drawn: el.width, box: el.clientWidth, high: el.clientHeight }));
		const small = await size();
		expect(small.drawn).toBeGreaterThanOrEqual(small.box);
		expect(small.drawn).toBeLessThan(Math.max(small.box, small.high * 1.8) + 320);
		const [r, g, b] = await picture.evaluate((el) => {
			const d = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
			return [0, 1, 2].map((c) => d.reduce((sum, v, i) => (i % 4 === c ? sum + v : sum), 0));
		});
		expect(r + g + b, 'l’image est bien dessinée').toBeGreaterThan(0);
		await page.setViewportSize({ width: 2560, height: 1440 });
		await expect
			.poll(async () => {
				const { drawn, box } = await size();
				return drawn > small.drawn && drawn >= box;
			})
			.toBe(true);
	});

	test('changement de vue : au ralentissement 4, aucune pose de glitch ne reste affichée plus de 120 ms', async ({
		page
	}) => {
		await configure(page, yaml());
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=pouls');
		await expect(page.getByText('Svc 7-5').first()).toBeVisible();
		await goDesk(page, 'PRINCIPAL');
		await page.waitForTimeout(900);
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
		/** @param {string} desk */
		const maxPoseMs = async (desk) => {
			await page.evaluate(() => {
				window.__maxPose = new Promise((resolve) => {
					/** @type {Map<Element, { pose: string, since: number }>} */
					const active = new Map();
					let worst = 0;
					let seenAny = false;
					const end = performance.now() + 4000;
					const frame = () => {
						const now = performance.now();
						const current = new Set(
							document.querySelectorAll('.desk:not(.off) section.cw-glitching')
						);
						for (const [el, state] of active) {
							if (!current.has(el)) {
								worst = Math.max(worst, now - state.since);
								active.delete(el);
							}
						}
						for (const el of current) {
							const { clipPath, transform } = getComputedStyle(el);
							const pose =
								clipPath !== 'none' || transform !== 'none' ? `${clipPath}|${transform}` : '';
							const prev = active.get(el);
							if (pose) {
								seenAny = true;
								if (!prev) active.set(el, { pose, since: now });
								else if (prev.pose !== pose) {
									worst = Math.max(worst, now - prev.since);
									active.set(el, { pose, since: now });
								}
							} else if (prev) {
								worst = Math.max(worst, now - prev.since);
								active.delete(el);
							}
						}
						if (now < end) requestAnimationFrame(frame);
						else resolve({ worst: Math.round(worst), seenAny });
					};
					requestAnimationFrame(frame);
				});
			});
			await goDesk(page, desk);
			return page.evaluate(() => window.__maxPose);
		};
		const onPouls = await maxPoseMs('POULS');
		const onPrincipal = await maxPoseMs('PRINCIPAL');
		await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
		expect(onPouls.seenAny, 'POULS a bien glitché').toBe(true);
		expect(onPrincipal.seenAny, 'PRINCIPAL a bien glitché').toBe(true);
		expect(onPouls.worst, 'POULS : durée max d’une pose').toBeLessThanOrEqual(120);
		expect(onPrincipal.worst, 'PRINCIPAL : durée max d’une pose').toBeLessThanOrEqual(120);
	});

	test('changement de vue : la piste et les desks gardent la même taille avant, pendant et après le glissement', async ({
		page
	}) => {
		await configure(page, yaml());
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=pouls');
		await expect(page.getByText('Svc 7-5').first()).toBeVisible();
		await goDesk(page, 'PRINCIPAL');
		await page.waitForTimeout(900);
		const readSizes = () =>
			page.evaluate(() => {
				const track = /** @type {HTMLElement} */ (document.querySelector('.track'));
				const desks = [...document.querySelectorAll('.track > .desk')].map((el) => ({
					w: Math.round(el.getBoundingClientRect().width),
					h: Math.round(el.getBoundingClientRect().height)
				}));
				return {
					track: {
						w: Math.round(track.getBoundingClientRect().width),
						h: Math.round(track.getBoundingClientRect().height)
					},
					desks
				};
			});
		for (const target of ['POULS', 'PRINCIPAL']) {
			const before = await readSizes();
			const duringPromise = page.evaluate(
				() =>
					new Promise((resolve) => {
						const track = /** @type {HTMLElement} */ (document.querySelector('.track'));
						const obs = new MutationObserver(() => {
							if (!track.classList.contains('sliding')) return;
							obs.disconnect();
							const desks = [...document.querySelectorAll('.track > .desk')].map((el) => ({
								w: Math.round(el.getBoundingClientRect().width),
								h: Math.round(el.getBoundingClientRect().height)
							}));
							resolve({
								track: {
									w: Math.round(track.getBoundingClientRect().width),
									h: Math.round(track.getBoundingClientRect().height)
								},
								desks
							});
						});
						obs.observe(track, { attributeFilter: ['class'] });
					})
			);
			await goDesk(page, target);
			const during = await duringPromise;
			const after = await readSizes();
			expect(during, 'pendant le glissement').toEqual(before);
			expect(after, 'après le glissement').toEqual(before);
			await page.waitForTimeout(900);
		}
	});

	/**
	 * Le plus long écart entre deux images pendant `action` et l'animation qui suit.
	 * @param {import('@playwright/test').Page} page @param {() => Promise<unknown>} action
	 */
	async function worstFrame(page, action) {
		await page.evaluate(() => {
			let last = performance.now();
			const end = last + 700;
			let worst = 0;
			window.__worst = new Promise((done) => {
				const frame = () => {
					const now = performance.now();
					worst = Math.max(worst, now - last);
					last = now;
					if (now < end) requestAnimationFrame(frame);
					else done(worst);
				};
				requestAnimationFrame(frame);
			});
		});
		await action();
		return page.evaluate(() => window.__worst);
	}

	test('fluidité : tiroir du biomoniteur, recherche, changement de desk', async ({ page }) => {
		await configure(page, yaml());
		await page.setViewportSize({ width: 1460, height: 880 });
		// L'alerte fictive donne au biomoniteur un tiroir à ouvrir.
		await page.goto('/?desk=pouls&alerttest=1');
		const toggle = page.locator('.bio-toggle');
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		const search = page.locator('.search-chain');
		/** @type {[string, () => Promise<unknown>][]} */
		const actions = [
			['fermeture du biomoniteur', () => toggle.click()],
			['ouverture du biomoniteur', () => toggle.click()],
			['ouverture de la recherche', () => page.keyboard.press('/')],
			['fermeture de la recherche', () => page.keyboard.press('Escape')],
			['desk PRINCIPAL', () => goDesk(page, 'PRINCIPAL')],
			['retour sur POULS', () => goDesk(page, 'POULS')]
		];
		// Premier passage à blanc : le montage d'un desk jamais vu n'est pas une animation.
		for (const [, action] of actions) await worstFrame(page, action);
		await expect(search).not.toHaveClass(/\bopen\b/);

		// Mesure des recalculs de mise en page du tiroir : on coupe les relevés réseau pendant la
		// fenêtre et on soustrait un témoin au repos de même durée (horloge / fond).
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Performance.enable');
		const blockPoll = (/** @type {import('@playwright/test').Route} */ route) => route.abort();
		await page.route('**/api/{version,stream,widgets/**}', blockPoll);
		const layoutCount = async () => {
			const { metrics } = await cdp.send('Performance.getMetrics');
			return metrics.find((m) => m.name === 'LayoutCount')?.value ?? 0;
		};
		const measureLayouts = async (/** @type {() => Promise<unknown>} */ fn) => {
			await page.waitForTimeout(100);
			const before = await layoutCount();
			await fn();
			await page.waitForTimeout(450);
			return (await layoutCount()) - before;
		};
		const idleLayouts = await measureLayouts(async () => {});
		const closeLayouts = await measureLayouts(() => toggle.click());
		const openLayouts = await measureLayouts(() => toggle.click());
		await page.unroute('**/api/{version,stream,widgets/**}', blockPoll);
		const closeNet = Math.max(0, closeLayouts - idleLayouts);
		const openNet = Math.max(0, openLayouts - idleLayouts);
		if (process.env.INV_MEASURE) {
			console.log(
				`INV layouts idle=${idleLayouts} close=${closeLayouts} (net=${closeNet}) open=${openLayouts} (net=${openNet})`
			);
		}
		expect(closeNet, 'fermeture du biomoniteur : recalculs de mise en page').toBeLessThanOrEqual(
			MAX_DRAWER_LAYOUTS
		);
		expect(openNet, 'ouverture du biomoniteur : recalculs de mise en page').toBeLessThanOrEqual(
			MAX_DRAWER_LAYOUTS
		);

		// Une fois ouvert, le tiroir est dans le flux et ne recouvre jamais la barre d'onglets.
		const drawerBox = await page.locator('.bio-drawer').boundingBox();
		const tabsBox = await page.locator('.deck .tabs').boundingBox();
		expect(drawerBox && tabsBox && drawerBox.y + drawerBox.height <= tabsBox.y + 1).toBe(true);

		// Bascules rapides (fermer puis rouvrir aussitôt) : aucun état bloqué.
		await toggle.click();
		await page.waitForTimeout(50);
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect(page.locator('.bio-drawer.closing')).toHaveCount(0);
		await expect(page.locator('.bio-drawer.open')).toHaveCount(1);

		for (const [name, action] of actions) {
			const worst = await worstFrame(page, action);
			if (process.env.INV_MEASURE) console.log(`INV ${name} ${Math.round(worst)} ms`);
			expect(worst, `${name} : image la plus longue (ms)`).toBeLessThan(MAX_FRAME_MS);
		}
	});

	for (const [width, height] of [
		[1460, 880],
		[390, 844]
	]) {
		test(`tiroir du biomoniteur image par image (${width}×${height})`, async ({ page }) => {
			await configure(page, yaml());
			await page.setViewportSize({ width, height });
			await page.goto('/?desk=pouls&alerttest=1', { waitUntil: 'networkidle' });
			await expect(page.getByText('Svc 7-5').first()).toBeVisible();
			const toggle = page.locator('.bio-toggle');
			await expect(toggle).toHaveAttribute('aria-expanded', 'true');
			await expect(page.locator('.bio-drawer.open')).toHaveCount(1);

			const measureState = () =>
				page.evaluate(() => {
					const drawer = document.querySelector('.bio-drawer');
					const body = document.querySelector('.bio-drawer-body');
					const tabs = document.querySelector('.deck .tabs');
					const deck = document.querySelector('.deck');
					if (!drawer || !body || !tabs || !deck) return null;
					const d = drawer.getBoundingClientRect();
					const b = body.getBoundingClientRect();
					const tb = tabs.getBoundingClientRect();
					const dk = deck.getBoundingClientRect();
					return {
						drawerTop: d.top,
						bodyW: b.width,
						bodyH: b.height,
						drawerBottom: b.bottom,
						tabsTop: tb.top,
						deckBottom: dk.bottom
					};
				});

			/** @param {number} durationMs @param {() => Promise<unknown>} action */
			const recordFrames = async (durationMs, action) => {
				await page.evaluate((ms) => {
					const frames = [];
					const start = performance.now();
					window.__bioFrames = new Promise((done) => {
						const tick = () => {
							const now = performance.now();
							const drawer = document.querySelector('.bio-drawer');
							const body = document.querySelector('.bio-drawer-body');
							const tabs = document.querySelector('.deck .tabs');
							const deck = document.querySelector('.deck');
							if (drawer && body && tabs && deck) {
								const d = drawer.getBoundingClientRect();
								const b = body.getBoundingClientRect();
								const tb = tabs.getBoundingClientRect();
								const dk = deck.getBoundingClientRect();
								const visible = getComputedStyle(drawer).visibility === 'visible';
								frames.push({
									t: now - start,
									visible,
									drawerTop: d.top,
									drawerBottom: b.bottom,
									bodyW: b.width,
									bodyH: b.height,
									tabsTop: tb.top,
									deckBottom: dk.bottom
								});
							}
							if (now - start < ms) requestAnimationFrame(tick);
							else done(frames);
						};
						requestAnimationFrame(tick);
					});
				}, durationMs);
				await action();
				return page.evaluate(() => window.__bioFrames);
			};

			await page.evaluate(async () => {
				await document.fonts.ready;
				await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
			});
			const openRef = await measureState();
			expect(openRef).not.toBeNull();
			if (!openRef) return;

			// 1. Fermeture : contenu à taille constante, jamais sur les onglets, mouvement monotone vers le haut.
			const closeFrames = await recordFrames(420, () => toggle.click());
			await expect(toggle).toHaveAttribute('aria-expanded', 'false');
			const closeIssues = [];
			let prevTabs = Infinity;
			let prevBottom = Infinity;
			for (const f of closeFrames) {
				if (f.visible && f.drawerBottom > f.drawerTop + 1) {
					if (f.drawerBottom > f.tabsTop + 1)
						closeIssues.push(
							`t=${Math.round(f.t)}ms bas tiroir ${Math.round(f.drawerBottom)} > onglets ${Math.round(f.tabsTop)}`
						);
					if (Math.abs(f.bodyH - openRef.bodyH) > 1.5 || Math.abs(f.bodyW - openRef.bodyW) > 1.5)
						closeIssues.push(
							`t=${Math.round(f.t)}ms taille tiroir ${Math.round(f.bodyW)}×${Math.round(f.bodyH)} ≠ ${Math.round(openRef.bodyW)}×${Math.round(openRef.bodyH)}`
						);
					if (f.drawerBottom > prevBottom + 1.5)
						closeIssues.push(
							`t=${Math.round(f.t)}ms tiroir à rebours ${Math.round(prevBottom)} → ${Math.round(f.drawerBottom)}`
						);
					prevBottom = f.drawerBottom;
				}
				if (f.tabsTop > prevTabs + 1.5)
					closeIssues.push(
						`t=${Math.round(f.t)}ms onglets à rebours ${Math.round(prevTabs)} → ${Math.round(f.tabsTop)}`
					);
				prevTabs = f.tabsTop;
			}
			expect(closeIssues, 'fermeture').toEqual([]);

			// 2. Ouverture : contenu à taille constante, jamais sur les onglets, bas de .deck jamais au-dessus de sa place finale, mouvement monotone vers le bas.
			const closedRef = await measureState();
			expect(closedRef).not.toBeNull();
			if (!closedRef) return;
			const openFrames = await recordFrames(460, () => toggle.click());
			await expect(toggle).toHaveAttribute('aria-expanded', 'true');
			await expect(page.locator('.bio-drawer.opening')).toHaveCount(0);
			const finalOpen = await measureState();
			expect(finalOpen).not.toBeNull();
			if (!finalOpen) return;
			const minDeckBottom =
				width > 1180
					? finalOpen.deckBottom - 1
					: Math.min(closedRef.deckBottom, finalOpen.deckBottom) - 1;
			const openIssues = [];
			prevTabs = -Infinity;
			prevBottom = -Infinity;
			for (const f of openFrames) {
				if (f.visible && f.drawerBottom > f.drawerTop + 1) {
					if (f.drawerBottom > f.tabsTop + 1)
						openIssues.push(
							`t=${Math.round(f.t)}ms bas tiroir ${Math.round(f.drawerBottom)} > onglets ${Math.round(f.tabsTop)}`
						);
					if (Math.abs(f.bodyH - openRef.bodyH) > 1.5 || Math.abs(f.bodyW - openRef.bodyW) > 1.5)
						openIssues.push(
							`t=${Math.round(f.t)}ms taille tiroir ${Math.round(f.bodyW)}×${Math.round(f.bodyH)} ≠ ${Math.round(openRef.bodyW)}×${Math.round(openRef.bodyH)}`
						);
					if (f.drawerBottom < prevBottom - 1.5)
						openIssues.push(
							`t=${Math.round(f.t)}ms tiroir à rebours ${Math.round(prevBottom)} → ${Math.round(f.drawerBottom)}`
						);
					prevBottom = f.drawerBottom;
				}
				if (f.deckBottom < minDeckBottom)
					openIssues.push(
						`t=${Math.round(f.t)}ms bas .deck ${Math.round(f.deckBottom)} < min ${Math.round(minDeckBottom)}`
					);
				if (f.tabsTop < prevTabs - 1.5)
					openIssues.push(
						`t=${Math.round(f.t)}ms onglets à rebours ${Math.round(prevTabs)} → ${Math.round(f.tabsTop)}`
					);
				prevTabs = f.tabsTop;
			}
			expect(openIssues, 'ouverture').toEqual([]);

			// 3. Fermer puis rouvrir à 100 ms : pas de saut, taille constante, jamais sur les onglets, bas de .deck jamais au-dessus de sa place finale.
			const reverseFrames = await recordFrames(560, async () => {
				await toggle.click();
				await page.waitForTimeout(100);
				await toggle.click();
			});
			await expect(toggle).toHaveAttribute('aria-expanded', 'true');
			await expect(page.locator('.bio-drawer.closing')).toHaveCount(0);
			await expect(page.locator('.bio-drawer.opening')).toHaveCount(0);
			const reverseIssues = [];
			let lastVisibleBottom = null;
			for (const f of reverseFrames) {
				if (f.visible && f.drawerBottom > f.drawerTop + 1) {
					if (f.drawerBottom > f.tabsTop + 1)
						reverseIssues.push(
							`t=${Math.round(f.t)}ms bas tiroir ${Math.round(f.drawerBottom)} > onglets ${Math.round(f.tabsTop)}`
						);
					if (Math.abs(f.bodyH - openRef.bodyH) > 1.5 || Math.abs(f.bodyW - openRef.bodyW) > 1.5)
						reverseIssues.push(
							`t=${Math.round(f.t)}ms taille tiroir ${Math.round(f.bodyW)}×${Math.round(f.bodyH)} ≠ ${Math.round(openRef.bodyW)}×${Math.round(openRef.bodyH)}`
						);
					if (lastVisibleBottom !== null && Math.abs(f.drawerBottom - lastVisibleBottom) > 55)
						reverseIssues.push(
							`t=${Math.round(f.t)}ms saut tiroir ${Math.round(lastVisibleBottom)} → ${Math.round(f.drawerBottom)}`
						);
					lastVisibleBottom = f.drawerBottom;
				}
				if (f.t > 120 && f.deckBottom < minDeckBottom)
					reverseIssues.push(
						`t=${Math.round(f.t)}ms bas .deck ${Math.round(f.deckBottom)} < min ${Math.round(minDeckBottom)}`
					);
			}
			expect(reverseIssues, 'fermer+rouvrir à 100 ms').toEqual([]);
		});
	}

	test('tiroir du biomoniteur : aucune barre de défilement ni décalage horizontal (1460×880 et 2560×1440)', async ({
		page: setupPage
	}) => {
		await configure(setupPage, yaml());
		const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
		try {
			for (const [width, height] of [
				[1460, 880],
				[2560, 1440]
			]) {
				const page = await browser.newPage({ viewport: { width, height } });
				try {
					await page.goto(`${LIVE}/?desk=pouls&alerttest=1`, { waitUntil: 'networkidle' });
					await expect(page.getByText('Svc 7-5').first()).toBeVisible();
					const toggle = page.locator('.bio-toggle');
					await expect(toggle).toHaveAttribute('aria-expanded', 'true');
					const baseWidth = await page.evaluate(() => document.documentElement.clientWidth);

					/** @param {number} ms @param {() => Promise<unknown>} action */
					const checkScroll = async (ms, action) => {
						await page.evaluate(
							({ duration, expectedW }) => {
								const bad = [];
								const start = performance.now();
								window.__scrollBad = new Promise((done) => {
									const step = () => {
										const el = document.documentElement;
										if (el.scrollHeight > el.clientHeight)
											bad.push(
												`t=${Math.round(performance.now() - start)}ms scrollHeight=${el.scrollHeight} > clientHeight=${el.clientHeight}`
											);
										if (el.clientWidth !== expectedW)
											bad.push(
												`t=${Math.round(performance.now() - start)}ms clientWidth=${el.clientWidth} ≠ ${expectedW}`
											);
										if (performance.now() - start < duration) requestAnimationFrame(step);
										else done(bad);
									};
									requestAnimationFrame(step);
								});
							},
							{ duration: ms, expectedW: baseWidth }
						);
						await action();
						return page.evaluate(() => window.__scrollBad);
					};

					const closeBad = await checkScroll(420, () => toggle.click());
					expect(closeBad, `${width}×${height} fermeture`).toEqual([]);
					const openBad = await checkScroll(460, () => toggle.click());
					expect(openBad, `${width}×${height} ouverture`).toEqual([]);
					const reverseBad = await checkScroll(560, async () => {
						await toggle.click();
						await page.waitForTimeout(100);
						await toggle.click();
					});
					expect(reverseBad, `${width}×${height} fermer+rouvrir à 100 ms`).toEqual([]);
				} finally {
					await page.close();
				}
			}
		} finally {
			await browser.close();
		}
	});

	test('glitch au changement de desk : grandes cartes bornées au tiers, cascade terminée vers 500 ms après l’arrivée', async ({
		page
	}) => {
		await configure(page, yaml());
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=pouls', { waitUntil: 'networkidle' });
		await expect(page.getByText('Svc 7-5').first()).toBeVisible();
		await goDesk(page, 'PRINCIPAL');
		await page.waitForTimeout(900);
		for (const desk of ['POULS', 'PRINCIPAL']) {
			await page.evaluate(() => {
				const issues = [];
				let firstGlitch = null;
				let lastGlitch = null;
				const start = performance.now();
				window.__glitchCheck = new Promise((done) => {
					const step = () => {
						const now = performance.now();
						const active = [...document.querySelectorAll('.desk:not(.off) section')];
						for (const el of active) {
							const box = el.getBoundingClientRect();
							if (!box.height || box.right <= 0 || box.left >= innerWidth) continue;
							const style = getComputedStyle(el);
							const glitching =
								el.classList.contains('cw-glitching') ||
								el.classList.contains('glitch') ||
								(style.clipPath !== 'none' && /^inset\(/.test(style.clipPath));
							if (glitching) {
								const visible =
									style.clipPath !== 'none' ||
									style.transform !== 'none' ||
									style.filter !== 'none';
								if (visible) {
									if (firstGlitch === null) firstGlitch = now;
									lastGlitch = now;
								}
								if (box.height >= 260 && el.classList.contains('cw-panel')) {
									const cut = /^inset\(([\d.]+)%(?: [\d.]+\w*)? ([\d.]+)%/.exec(style.clipPath);
									if (cut && Number(cut[1]) + Number(cut[2]) > 34) {
										issues.push(
											`t=${Math.round(now - start)}ms grande carte coupée > 1/3 : ${style.clipPath}`
										);
									}
								}
							}
						}
						if (now - start < 1100) requestAnimationFrame(step);
						else
							done({
								issues: [...new Set(issues)],
								span: firstGlitch !== null && lastGlitch !== null ? lastGlitch - firstGlitch : 0
							});
					};
					requestAnimationFrame(step);
				});
			});
			await goDesk(page, desk);
			const res = await page.evaluate(() => window.__glitchCheck);
			expect(res.issues, `vers ${desk}`).toEqual([]);
			expect(res.span, `durée visible de la cascade vers ${desk} (ms)`).toBeGreaterThan(0);
			expect(res.span, `durée visible de la cascade vers ${desk} (ms)`).toBeLessThan(650);
		}
	});

	for (const width of [390, 360]) {
		test(`tiroir du biomoniteur sur téléphone (${width} px) : blocs EN CAUSE, HÔTE et IMPACTÉS entiers dans le cadre`, async ({
			page
		}) => {
			await configure(page, yaml());
			await page.setViewportSize({ width, height: 844 });
			await page.goto('/?desk=pouls&alerttest=1', { waitUntil: 'networkidle' });
			await expect(page.getByText('Svc 7-5').first()).toBeVisible();
			await expect(page.locator('.bio-drawer.open')).toHaveCount(1);

			const checkKnots = () =>
				page.evaluate(() => {
					const plate = document.querySelector('.bio-drawer-plate');
					if (!plate) return ['tiroir absent'];
					const pBox = plate.getBoundingClientRect();
					const issues = [];
					if (plate.scrollWidth > plate.clientWidth + 1)
						issues.push(
							`tiroir scrollWidth=${plate.scrollWidth} > clientWidth=${plate.clientWidth}`
						);
					const knots = [...plate.querySelectorAll('.knot')];
					if (!knots.length) return ['aucun bloc .knot'];
					for (const knot of knots) {
						const kBox = knot.getBoundingClientRect();
						const label = knot.querySelector('small')?.textContent?.trim() || knot.className;
						if (knot.scrollWidth > knot.clientWidth + 1)
							issues.push(
								`${label} : scrollWidth=${knot.scrollWidth} > clientWidth=${knot.clientWidth}`
							);
						if (kBox.right > pBox.right + 1)
							issues.push(
								`${label} : bord droit ${Math.round(kBox.right)} > tiroir ${Math.round(pBox.right)}`
							);
						const style = getComputedStyle(knot);
						if (style.textOverflow === 'ellipsis') issues.push(`${label} : text-overflow ellipsis`);
					}
					return issues;
				});

			expect(await checkKnots(), `${width}px texte standard`).toEqual([]);

			// Vérifie aussi un nom long sans espace dans EN CAUSE et HÔTE.
			await page.evaluate(() => {
				const rootWhy = document.querySelector('.bio-drawer .knot.root .root-why');
				if (rootWhy)
					rootWhy.textContent =
						' · service_sans_espace_tres_long_pour_tester_le_retour_a_la_ligne_0123456789';
				const hostSpan = document.querySelector('.bio-drawer .knot:not(.root):not(.hits) span');
				if (hostSpan)
					hostSpan.textContent = 'machine_sans_espace_tres_longue_pour_tester_le_cadre_0123456789';
			});
			expect(await checkKnots(), `${width}px nom long sans espace`).toEqual([]);
		});
	}
});

/** Large exprès (une CI lente, sans carte graphique) : ne signale qu'un vrai gel de la page. */
const MAX_FRAME_MS = 400;
/**
 * Seuil net de recalculs de mise en page par bascule du tiroir biomoniteur : l'animation
 * `grid-template-rows` en causait 22 à 26 ; le glissement FLIP (`transform`/`opacity`) reste entre
 * 4 et 9 sur 10 passages (8 échoue 2/10 sur la fermeture à 9).
 */
const MAX_DRAWER_LAYOUTS = 10;

test('vite dev : l’accueil, un desk et les réglages s’ouvrent sans erreur', async ({ page }) => {
	test.setTimeout(75_000);
	const dir = mkdtempSync(join(tmpdir(), 'preemdesk-dev-'));
	writeFileSync(join(dir, '.env'), 'PREEMDESK_PASSWORD=preemdesk-e2e-pass\n', 'utf8');
	const base = `http://127.0.0.1:${PORT + 100}`;
	const dev = spawn(
		process.execPath,
		[
			'node_modules/vite/bin/vite.js',
			'dev',
			'--host',
			'127.0.0.1',
			'--port',
			String(PORT + 100),
			'--strictPort'
		],
		{
			stdio: 'ignore',
			env: {
				...process.env,
				PREEMDESK_CONFIG: join(dir, 'preemdesk.yaml'),
				PREEMDESK_ENV: join(dir, '.env')
			}
		}
	);
	try {
		await expect
			.poll(
				() =>
					fetch(`${base}/api/health`).then(
						(res) => res.ok,
						() => false
					),
				{ timeout: 30_000 }
			)
			.toBe(true);
		const errors = [];
		page.on('pageerror', (error) => errors.push(`${page.url()} : ${error.message}`));
		for (const path of ['/', '/?demo=1', '/settings']) {
			const response = await page.goto(base + path, { timeout: 45_000 });
			expect(response?.status(), path).toBeLessThan(500);
			await page.waitForLoadState('networkidle');
			await expect(page.locator('body'), path).not.toContainText('Internal Error');
		}
		expect(errors).toEqual([]);
	} finally {
		dev.kill('SIGKILL');
		rmSync(dir, { recursive: true, force: true });
	}
});
