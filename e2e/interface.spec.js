import { expect, test } from '@playwright/test';
import { parse } from 'yaml';
import { foldIncidents } from '../src/lib/providers/alerts.js';
import { groupByManager } from '../src/lib/providers/managers.js';

/** La démo, puis le serveur aux sources factices et ses faux services (`start-server.mjs`). */
const DEMO = Number(process.env.E2E_PORT || '4174');
const LIVE = `http://127.0.0.1:${DEMO + 1000}`;
const FAKE = `http://127.0.0.1:${DEMO + 2000}`;

test.skip(!!process.env.E2E_BASE_URL, 'demande les serveurs et les sources factices des tests');

test('en-tête : un espace de chaque côté des points médians', async ({ page }) => {
	await page.goto('/?demo=1');
	const line = page.locator('header .title-face .version');
	await expect(line).toContainText('·');
	// L’hôte est là dans la démo : deux séparateurs au moins.
	const text = (await line.textContent())?.trim() ?? '';
	expect(text.split(' · ').length, text).toBeGreaterThanOrEqual(3);
	expect(text).not.toMatch(/\S·|·\S/);
});

test.describe('POULS sous 1181 px (démo)', () => {
	test('le biomoniteur garde son état lisible, tiroir fermé ou ouvert', async ({ page }) => {
		for (const width of [961, 1024, 1180, 1181, 1440]) {
			await page.setViewportSize({ width, height: 820 });
			await page.goto('/?demo=1');
			const state = page.locator('.bio-say strong').first();
			const toggle = page.locator('.bio-toggle');
			await expect(state).toBeVisible();
			// Le tiroir s'ouvre seul sur une panne : on le regarde dans son état, puis dans l'autre.
			for (const turn of [1, 2]) {
				const lost = await page.locator('.bio-say').evaluate((say) => {
					const range = document.createRange();
					range.selectNodeContents(say.querySelector('strong') ?? say);
					return range.getBoundingClientRect().right - say.getBoundingClientRect().right;
				});
				expect.soft(lost, `${width} px, état ${turn}`).toBeLessThanOrEqual(1);
				if (turn === 1) {
					const open = await toggle.getAttribute('aria-expanded');
					await toggle.click();
					await expect(toggle).not.toHaveAttribute('aria-expanded', String(open));
				}
			}
		}
	});

	test('Stockage : les volumes ne couvrent pas les disques', async ({ page }) => {
		for (const width of [700, 768, 1024]) {
			await page.setViewportSize({ width, height: 1000 });
			await page.goto('/?demo=1');
			await page.locator('.dock').getByText('Stockage', { exact: true }).first().click();
			const card = page.locator('[data-scene]', { has: page.locator('.disks') });
			await expect(card.locator('.disks')).toBeVisible();
			await expect
				.poll(
					() =>
						card.evaluate((element) => {
							// Le bas des volumes eux-mêmes : écrasée, leur boîte les laissait déborder.
							const bottom = Math.max(
								...[...element.querySelectorAll('.volumes *')].map(
									(one) => one.getBoundingClientRect().bottom
								)
							);
							return bottom - (element.querySelector('.disks')?.getBoundingClientRect().top ?? 0);
						}),
					{ message: `${width} px` }
				)
				.toBeLessThanOrEqual(1);
		}
	});
});

/** Un POULS sans aucune sonde dans le dock : rien d'autre que la vue ne donne sa hauteur à la scène. */
const NO_PROBES = `title: LAB
locale: fr-FR
providers: {}
services: [{ group: Test, items: [{ name: Exemple, href: "http://127.0.0.1:9" }] }]
layouts:
  desktop:
    plateau: { cols: 78, rows: 39 }
    widgets:
      - { type: lan, x: 0, y: 0, w: 26, h: 39 }
      - { type: topology, x: 26, y: 0, w: 26, h: 39 }
      - { type: flow, x: 52, y: 0, w: 26, h: 19 }
      - { type: alerts, x: 52, y: 19, w: 13, h: 20 }
      - { type: terminal, x: 65, y: 19, w: 13, h: 20 }
  desks:
    - id: vide
      name: VIDE
      labels: { tabs: [lan, topology, flow, alerts, terminal] }
topology:
  nodes:
    - { id: internet, kind: internet, name: INTERNET }
    - { id: box, kind: router, name: ROUTEUR, ip: 192.0.2.1 }
    - { id: home, kind: clients, name: MAISON }
    - { id: nas, kind: nas, name: NAS, ip: 192.0.2.20 }
  links:
    - { from: internet, to: box, kind: https }
    - { from: box, to: home, kind: https }
    - { from: box, to: nas, kind: https }
`;

test.describe('avec les sources factices', () => {
	test.use({ baseURL: LIVE });
	let original = '';

	/** Écrit le fichier, et laisse le serveur finir de le relire. @param {import('@playwright/test').Page} page @param {string} data */
	async function configure(page, data) {
		await page.request.put(`${FAKE}/config`, { data });
		await page.waitForTimeout(1000);
	}
	test.beforeEach(async ({ page }) => {
		original = await (await page.request.get(`${FAKE}/config`)).text();
		const response = await page.request.post('/api/admin', {
			data: { password: 'preemdesk-e2e-pass' },
			headers: { origin: LIVE }
		});
		expect(response.ok()).toBe(true);
	});
	test.afterEach(async ({ page }) => {
		// Juste après une écriture de l'interface, le serveur ignore les changements du fichier.
		await page.waitForTimeout(2000);
		await configure(page, original);
	});

	/** Le desk est monté : avant, la page du serveur s'affiche déjà mais n'écoute ni touche ni clic. @param {import('@playwright/test').Page} page */
	const ready = async (page) => {
		await expect(
			page.locator('.viewport:not(.unmeasured) .desk:not(.off) .card .title').first()
		).toBeVisible();
		// L’en-tête n’apparaît qu’ensuite : cachée, la recherche refuse le focus.
		await expect(page.locator('.search-chain')).toBeVisible();
	};

	test('Services : la matrice de l’accueil est plus haute en L qu’en S, sans remplir sa colonne', async ({
		page
	}) => {
		test.setTimeout(120_000);
		/** @param {'sm' | 'lg'} size @param {number} count @param {number} width @param {number} height @param {string} [desk] */
		const measure = async (size, count, width, height, desk = 'vue') => {
			await page.setViewportSize({ width, height });
			await page.goto(`/?desk=${desk}&serviceSize=${size}`);
			const cells = page.locator('.registry .cells').filter({ visible: true });
			await expect(cells.locator('i')).toHaveCount(count);
			await page.waitForTimeout(400);
			return cells.evaluate((grid) => {
				const box = grid.getBoundingClientRect();
				const summary = /** @type {HTMLElement} */ (grid.closest('.summary'));
				const cell = /** @type {HTMLElement} */ (grid.firstElementChild).getBoundingClientRect();
				return {
					width: box.width,
					height: Math.round(box.height),
					column: summary.clientWidth,
					cell: cell.width / cell.height,
					cut: summary.scrollHeight - summary.clientHeight,
					scroll: document.documentElement.scrollHeight - innerHeight
				};
			});
		};
		for (const count of [51, 12]) {
			const items = Array.from(
				{ length: count },
				(_, i) => `      - { name: exemple-${i}, href: "${FAKE}/exemple-${i}" }\n`
			).join('');
			await configure(
				page,
				original
					.replace('services: []\n', `services:\n  - group: Test\n    items:\n${items}`)
					.replace('type: kvm', 'type: services')
			);
			for (const [width, height, stretched] of [
				[2560, 1440, 749],
				[1920, 1080, 535],
				[1280, 720, Infinity]
			]) {
				const where = `${count} services, ${width} px`;
				const small = await measure('sm', count, width, height);
				const large = await measure('lg', count, width, height);
				for (const m of [small, large]) {
					expect(m.cut, `${where} : rien de coupé`).toBeLessThanOrEqual(1);
					expect(m.scroll, `${where} : pas de défilement`).toBeLessThanOrEqual(0);
				}
				expect(large.width, `${where} : toute la colonne`).toBeGreaterThan(large.column - 2);
				expect(large.cell, `${where} : cases presque carrées`).toBeLessThan(1.5);
				expect(large.cell, `${where} : cases presque carrées`).toBeGreaterThan(0.67);
				if (count === 51) {
					expect(large.height, `${where} : plus haute`).toBeGreaterThan(small.height * 1.2);
					expect(large.height, `${where} : pas étirée`).toBeLessThan(stretched * 0.6);
				}
			}
			// Au-dessus des tuiles et sur un desk, les deux tailles gardent la même matrice.
			for (const [width, height, desk] of /** @type {const} */ ([
				[1024, 1000, 'vue'],
				[1920, 1080, 'labo']
			])) {
				const small = await measure('sm', count, width, height, desk);
				const large = await measure('lg', count, width, height, desk);
				expect(large.height, `${count} services, ${desk}`).toBe(small.height);
			}
		}
	});

	test('glissement entre deux desks : aucun titre de carte coupé, dans les cinq styles', async ({
		page
	}) => {
		test.setTimeout(90_000);
		const desk = (/** @type {string} */ id, /** @type {number} */ h) =>
			`{ id: ${id}, name: ${id}, plateau: { cols: 60, rows: 40 }, widgets: [{ type: node, x: 0, y: 0, w: 30, h: ${h} }, { type: storage, x: 30, y: 0, w: 30, h: 40 }] }`;
		for (const [style, width, header] of /** @type {const} */ ([
			['classic', 1920, 'top'],
			['placed', 1920, 'top'],
			['straddle', 1920, 'top'],
			['engraved', 1920, 'top'],
			['tab', 1920, 'top'],
			['tab', 1920, 'bottom'],
			['tab', 800, 'top']
		])) {
			await configure(
				page,
				original
					.replace('appearance: {', `appearance: { cardTitle: ${style},`)
					.replace('layouts:\n', `layouts:\n  header: { side: ${header} }\n`)
					.replace(/ {2}desks:[^]*/, `  desks: [${desk('un', 40)}, ${desk('deux', 25)}]\n`)
			);
			await page.setViewportSize({ width, height: 1080 });
			await page.goto('/?desk=un');
			await ready(page);
			const seen = await page.evaluate(async () => {
				const frame = () => new Promise((done) => requestAnimationFrame(done));
				const root = document.documentElement;
				const wide = root.scrollWidth;
				/** @type {Animation[]} */
				let slides = [];
				document.body.dispatchEvent(
					new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
				);
				for (let i = 0; i < 20 && !slides.length; i++) {
					await frame();
					slides = document
						.getAnimations()
						.filter(({ effect }) =>
							/** @type {KeyframeEffect} */ (effect).target?.matches('.track.sliding > .desk')
						);
				}
				// À mi-course, les deux desks sont à l'écran.
				for (const s of slides) {
					s.pause();
					s.currentTime = 60;
				}
				const slide = slides[0];
				// La carte garde sa propre découpe, la même au repos.
				const titles = [...document.querySelectorAll('.desk:not(.off) .card .title')];
				const cut = titles.flatMap((title) => {
					const { top } = title.getBoundingClientRect();
					const over = [];
					for (
						let up = title.closest('.card')?.parentElement;
						up && up !== root;
						up = up.parentElement
					)
						if (
							getComputedStyle(up).overflowY !== 'visible' &&
							up.getBoundingClientRect().top > top + 0.5
						)
							over.push(`${up.className} : ${up.getBoundingClientRect().top - top} px`);
					return over;
				});
				return { slid: !!slide, titles: titles.length, cut, wider: root.scrollWidth > wide };
			});
			expect(seen, `${style}, ${width} px, en-tête ${header}`).toEqual({
				slid: true,
				titles: 4,
				cut: [],
				wider: false
			});
		}
	});

	/** Deux desks chargés de cartes qui se mesurent. */
	const twoDesks = () => {
		const cards = ['node', 'storage', 'topology', 'services', 'traffic', 'alerts']
			.map((type, i) => `{ type: ${type}, x: ${(i % 3) * 20}, y: ${i < 3 ? 0 : 20}, w: 20, h: 20 }`)
			.join(', ');
		const desk = (/** @type {string} */ id) =>
			`{ id: ${id}, name: ${id}, plateau: { cols: 60, rows: 40 }, widgets: [${cards}] }`;
		return original.replace(/ {2}desks:[^]*/, `  desks: [${desk('un')}, ${desk('deux')}]\n`);
	};

	test('changer de desk : l’onglet répond avant le montage des cartes, l’appui les monte, le survol non', async ({
		page
	}) => {
		await configure(page, twoDesks());
		await page.goto('/?desk=un');
		await ready(page);
		const tab = page.locator('.desk-btn', { hasText: 'deux' });
		const cardsAtAnswer = await tab.evaluate(
			(button) =>
				new Promise((done) => {
					new MutationObserver(() =>
						done(document.querySelectorAll('.desk.off .card, .track.sliding .card').length)
					).observe(button, { attributeFilter: ['aria-current'] });
					/** @type {HTMLElement} */ (button).click();
				})
		);
		expect(cardsAtAnswer).toBe(0);
		await expect(page).toHaveURL(/desk=deux/);
		await expect(tab).toHaveAttribute('aria-current', 'page');
		await expect(page.locator('.desk:not(.off) .card')).toHaveCount(6);

		await page.goto('/?desk=un');
		await ready(page);
		await expect(page.locator('.desk.off .card')).toHaveCount(0);
		// Passer sur l'onglet ne monte rien et ne demande rien au serveur ; appuyer prépare les cartes.
		/** @type {string[]} */
		const asked = [];
		page.on('request', (request) => asked.push(request.url()));
		await tab.hover();
		await page.waitForTimeout(500);
		await expect(page.locator('.desk.off .card')).toHaveCount(0);
		expect(asked.filter((url) => /\/api\/(?!version|widgets)/.test(url))).toEqual([]);
		await page.mouse.down();
		await expect(page.locator('.desk.off .card')).toHaveCount(6);
		await expect(page).toHaveURL(/desk=un/);
		await expect(tab).not.toHaveAttribute('aria-current');
	});

	test('un desk caché garde sa mise en page : ses cartes ne se refont pas au retour', async ({
		page
	}) => {
		await configure(page, twoDesks());
		await page.goto('/?desk=un');
		await ready(page);
		await page.locator('.desk-btn', { hasText: 'deux' }).click();
		await expect(page).toHaveURL(/desk=deux/);
		await expect(page.locator('.track.sliding')).toHaveCount(0);
		const hidden = page.locator('.desk.off .card').first();
		await expect(hidden).not.toBeVisible();
		expect(await hidden.evaluate((card) => card.clientWidth)).toBeGreaterThan(100);
		const reached = await page.evaluate(() => {
			const target = /** @type {HTMLElement} */ (
				document.querySelector('.desk.off :is(button, a[href])')
			);
			target.focus();
			return document.activeElement === target;
		});
		expect(reached).toBe(false);
		await page.locator('.desk-btn', { hasText: 'un' }).click();
		await expect(page).toHaveURL(/desk=un/);
		await expect(page.locator('.track.sliding')).toHaveCount(0);
		await expect(page.locator('.desk:not(.off) .card').first()).toBeVisible();
	});

	test('un desk caché ne travaille plus : aucune de ses cartes ne change au repos', async ({
		page
	}) => {
		await configure(page, twoDesks());
		await page.goto('/?desk=un');
		await ready(page);
		await page.locator('.desk-btn', { hasText: 'deux' }).click();
		await expect(page).toHaveURL(/desk=deux/);
		await expect(page.locator('.track.sliding')).toHaveCount(0);
		// Le temps que l'arrivée se pose, puis plus que le pas du scanner de la Topologie (3,5 s).
		await page.waitForTimeout(1500);
		const changed = await page.evaluate(
			() =>
				new Promise((done) => {
					/** @type {string[]} */
					const seen = [];
					const watch = new MutationObserver((list) => {
						for (const { target, type } of list) {
							const element = target instanceof Element ? target : target.parentElement;
							if (element?.closest('.desk.off'))
								seen.push(
									`${type} ${element.closest('.card')?.querySelector('.title')?.textContent}`
								);
						}
					});
					watch.observe(document.body, {
						subtree: true,
						childList: true,
						attributes: true,
						characterData: true
					});
					setTimeout(() => done([...new Set(seen)]), 4500);
				})
		);
		expect(changed).toEqual([]);
		const running = await page.evaluate(
			() =>
				document
					.getAnimations()
					.filter(
						({ effect, playState }) =>
							playState === 'running' &&
							/** @type {KeyframeEffect} */ (effect).target?.closest('.desk.off')
					).length
		);
		expect(running).toBe(0);
	});

	test('un desk caché ou qui s’en va ne prend jamais le focus', async ({ page }) => {
		await configure(page, twoDesks());
		await page.goto('/?desk=un');
		await ready(page);
		const reached = await page.evaluate(
			() =>
				new Promise((done) => {
					const track = /** @type {HTMLElement} */ (document.querySelector('.track'));
					const leaving = /** @type {HTMLElement} */ (track.querySelector('.desk:not(.off)'));
					new MutationObserver(() => {
						if (!track.classList.contains('sliding')) return;
						const all = /** @type {HTMLElement[]} */ ([
							...leaving.querySelectorAll('button, a[href], [tabindex="0"]')
						]);
						done([
							all.length > 0,
							all.filter((el) => (el.focus(), document.activeElement === el)).length
						]);
					}).observe(track, { attributeFilter: ['class'] });
					/** @type {HTMLElement[]} */ ([...document.querySelectorAll('.desk-btn')])
						.find((tab) => tab.textContent?.includes('deux'))
						?.click();
				})
		);
		expect(reached, 'pendant le glissement').toEqual([true, 0]);
		await expect(page).toHaveURL(/desk=deux/);
		await expect(page.locator('.track.sliding')).toHaveCount(0);
		for (let i = 0; i < 40; i += 1) {
			await page.keyboard.press('Tab');
			expect(await page.evaluate(() => !!document.activeElement?.closest('.desk.off'))).toBe(false);
		}
	});

	test('recherche : sa place est prise d’un coup, sans déplacer ses voisins', async ({ page }) => {
		for (const side of ['top', 'bottom']) {
			await configure(
				page,
				original.replace('layouts:\n', `layouts:\n  header: { side: ${side} }\n`)
			);
			await page.setViewportSize({ width: 1920, height: 1080 });
			await page.goto('/');
			await ready(page);
			const box = page.locator('.search-chain');
			const input = box.locator('input');
			const width = () => box.evaluate((el) => /** @type {HTMLElement} */ (el).offsetWidth);
			/** La recherche et ses voisins, à l'image qui suit l'action puis une fois tout posé. @param {'focus' | 'blur'} action */
			const jump = (action) =>
				input.evaluate(async (field, action) => {
					const read = () =>
						['.search-chain', '.desk-btn', '.clock-block'].map((name) => {
							const { left, width } = /** @type {Element} */ (
								document.querySelector(name)
							).getBoundingClientRect();
							return [Math.round(left), Math.round(width)];
						});
					const frame = () => new Promise((done) => requestAnimationFrame(done));
					const before = read();
					/** @type {HTMLInputElement} */ (field)[action]();
					await frame();
					await frame();
					const next = read();
					await new Promise((done) => setTimeout(done, 600));
					return { before, next, settled: read() };
				}, action);
			const folded = await width();
			for (const action of /** @type {const} */ (['focus', 'blur'])) {
				const { before, next, settled } = await jump(action);
				expect(next, `${side}, ${action}`).toEqual(settled);
				expect(settled[0][1] > before[0][1]).toBe(action === 'focus');
				// L'onglet de desk ne bouge pas, l'horloge non plus (sa largeur suit l'heure).
				expect(settled[1]).toEqual(before[1]);
				expect(Math.abs(settled[2][0] - before[2][0])).toBeLessThan(3);
			}
			for (const key of ['/', 'Control+k']) {
				await page.keyboard.press(key);
				await expect(input).toBeFocused();
				await page.keyboard.type('zz');
				await expect(input).toHaveValue('zz');
				await input.evaluate((field) => /** @type {HTMLElement} */ (field).blur());
				expect(await width(), 'remplie, elle reste ouverte').toBeGreaterThan(folded);
				await input.focus();
				await page.keyboard.press('Escape');
				await expect(input).toHaveValue('');
				await input.evaluate((field) => /** @type {HTMLElement} */ (field).blur());
				expect(await width()).toBe(folded);
			}
		}
	});

	test('Services : beaucoup de conteneurs ne coupent plus les noms tant qu’il reste de la hauteur', async ({
		page
	}) => {
		const names = [
			'Banc Paiement',
			'Banc Photos 2',
			'Banc Photos',
			'transmission',
			'Banc Musique',
			'Banc Client 2',
			'Banc Client 1',
			'Banc Galerie',
			...Array.from({ length: 11 }, (_, i) => `Banc Test ${i + 1}`)
		];
		const manager = { id: 'docker', name: 'Docker', href: '', up: 60, total: 68 };
		const data = {
			services: names.map((name, i) => ({
				name,
				group: 'Test',
				href: `http://127.0.0.1:9/${i}`,
				state: i < 8 ? 'off' : 'up',
				meta: i < 8 ? 'hors ligne' : '12 ms'
			})),
			incidents: [],
			managers: [
				{
					...manager,
					services: names,
					dots: Array.from({ length: 49 }, (_, i) => ({
						name: `conteneur-${i}`,
						state: 'up',
						meta: 'actif'
					}))
				}
			]
		};
		await page.route(/\/api\/widgets\/services/, async (route) => {
			const response = await route.fetch();
			await route.fulfill({ response, json: { ...(await response.json()), status: 'ok', data } });
		});
		await configure(
			page,
			original
				.replace(
					'services: []',
					'services: [{ group: Test, items: [{ name: Sonarr, href: "http://127.0.0.1:9" }] }]'
				)
				.trimEnd() +
				'\n    - { id: cartes, name: CARTES, plateau: { cols: 60, rows: 40 }, widgets: [{ type: services, x: 0, y: 0, w: 36, h: 26, options: { size: sm, logos: true } }] }\n'
		);
		const lines = page.locator('.desk:not(.off) .line .name');
		const cut = () =>
			lines.evaluateAll((all) =>
				all
					.filter(
						(el) =>
							/** @type {HTMLElement} */ (el.firstElementChild).offsetWidth - el.clientWidth > 4
					)
					.map((el) => [el.textContent, el.classList.contains('run')])
			);
		for (const [width, height] of [
			[1920, 1080],
			[2560, 1440],
			[1600, 1000]
		]) {
			await page.setViewportSize({ width, height });
			await page.goto('/?desk=cartes');
			await expect(async () => {
				await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
				await expect(lines).toHaveCount(19, { timeout: 1000 });
			}).toPass();
			await expect.poll(cut, `${width} px`).toEqual([]);
			// La mesure, à côté : en entier ou pas du tout, en français comme en anglais.
			for (const words of ['hors ligne', 'offline', '12 torrents, 3 en cours']) {
				const measures = await lines.evaluateAll(
					(all, words) =>
						all.map((name) => {
							const meta = /** @type {HTMLElement} */ (
								name.closest('.line')?.querySelector('.meta')
							);
							const text = /** @type {HTMLElement} */ (meta.firstElementChild);
							text.textContent = words;
							const [box, inner] = [meta, text].map((el) => el.getBoundingClientRect());
							if (!meta.offsetWidth || inner.top >= box.bottom - 1) return 'cachée';
							// Son fondu, s'il y en a un, tombe sur la marge du texte, comptée ici.
							const whole = inner.right <= box.right + 0.5 && inner.bottom <= box.bottom + 2;
							return whole ? 'entière' : `rognée : ${name.textContent}`;
						}),
					words
				);
				expect(
					measures.filter((state) => state.startsWith('rognée')),
					`${width} px, « ${words} »`
				).toEqual([]);
				if (words === 'offline') expect(measures).toContain('entière');
				expect(await cut(), 'le nom d’abord').toEqual([]);
			}
			const room = await page.locator('.desk:not(.off) .board-area').evaluate((area) => {
				const socle = /** @type {Element} */ (area.querySelector('.manager'));
				return area.getBoundingClientRect().bottom - socle.getBoundingClientRect().bottom;
			});
			expect(room, 'rien ne déborde').toBeGreaterThanOrEqual(0);
		}
		// La place manque vraiment : les noms coupés défilent seuls.
		await page.setViewportSize({ width: 1240, height: 560 });
		await expect.poll(async () => (await cut()).length).toBeGreaterThan(0);
		await expect.poll(async () => (await cut()).every(([, runs]) => runs)).toBe(true);
	});

	test('Lecture : le nom d’un dernier vu n’est pas coupé tant que la ligne a la place', async ({
		page
	}) => {
		const long = 'alexandrine-du-grand-salon · Chambre des cousins en vacances';
		const title =
			'Un titre de film assez long pour remplir toute la ligne, même sur une carte large';
		const recent = ['alex', 'alex · Salon', long].map((user) => ({
			user,
			title,
			at: Math.floor(Date.now() / 1000) - 3700
		}));
		const data = { source: 'silo', streams: [], idle: '', upcoming: [], recent };
		await page.route(/\/api\/widgets\/plex-now/, (route) =>
			route.fulfill({ json: { status: 'ok', source: 'live', data } })
		);
		await configure(
			page,
			original
				.replace('providers:\n', 'providers:\n  silo: { url: "http://127.0.0.1:9", key: x }\n')
				.trimEnd() +
				'\n    - { id: lecture, name: LECTURE, plateau: { cols: 78, rows: 39 }, widgets: [{ type: plex-now, x: 0, y: 0, w: 46, h: 20 }, { type: plex-now, x: 50, y: 0, w: 14, h: 9 }] }\n'
		);
		await page.setViewportSize({ width: 1920, height: 1080 });
		await page.goto('/?desk=lecture');
		const names = page.locator('.desk:not(.off) .who');
		await expect(async () => {
			await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
			await expect(names).toHaveCount(6, { timeout: 1000 });
		}).toPass();
		const cut = () =>
			names.evaluateAll((all) =>
				all.map(
					(el) => /** @type {HTMLElement} */ (el.firstElementChild).offsetWidth > el.clientWidth
				)
			);
		await expect.poll(cut).toEqual([false, false, true, false, false, true]);
		await expect(names.nth(2)).toHaveClass(/run/);
		const shares = await names.evaluateAll((all) =>
			all.map((el) => (el.nextElementSibling?.clientWidth ?? 0) / el.clientWidth)
		);
		expect(Math.min(...shares), 'le titre reste le plus large').toBeGreaterThan(1);
	});

	test('en-tête : le titre se décode sans que rien ne bouge autour', async ({ page }) => {
		await page.setViewportSize({ width: 1920, height: 1080 });
		// Un titre plus large que le badge, aux places d’origine puis réglées.
		for (const header of ['', '  header: { logo: 0, desks: 0.3, tools: 0.6, clock: 0.9 }\n']) {
			await configure(
				page,
				original
					.replace(/^title: .*$/m, "title: 'NEON//CLOUD'")
					.replace(
						'appearance: {',
						'appearance: { titleSeconds: 4, badgeSeconds: 1, decodeMs: 900, greeting: false,'
					)
					.replace('layouts:\n', `layouts:\n${header}`)
			);
			await page.goto('/');
			await ready(page);
			await page.evaluate(() => document.fonts.ready);
			const { places, texts } = await page.evaluate(async () => {
				const places = new Set();
				const texts = new Set();
				const start = performance.now();
				// Un relais entier : le titre, le logo, le titre qui revient et se redécode.
				while (performance.now() - start < 7000) {
					await new Promise((done) => requestAnimationFrame(done));
					texts.add(document.querySelector('header h1')?.textContent?.trim());
					places.add(
						['.identity', '.chain-slot', '.tools-slot', '.clock-block']
							.map((name) => document.querySelector(`header ${name}`)?.getBoundingClientRect())
							.map((box) => `${box?.left.toFixed(1)}+${box?.width.toFixed(1)}`)
							.join(' ')
					);
				}
				return { places: [...places], texts: texts.size };
			});
			expect(texts, 'le titre s’est bien décodé').toBeGreaterThan(5);
			expect(places, header || 'places d’origine').toHaveLength(1);
		}
	});

	test('recherche : elle se déroule sans refaire la mise en page, et repart de là où elle en est', async ({
		page
	}) => {
		/** Ce qu'on voit à chaque image, de l'action jusqu'au repos. @param {'focus' | 'blur'} action */
		const watch = (action) =>
			page.locator('.search-chain input').evaluate(async (field, action) => {
				const find = (/** @type {string} */ name) =>
					/** @type {HTMLElement} */ (document.querySelector(name));
				const left = (/** @type {string} */ name) =>
					Math.round(find(name).getBoundingClientRect().left);
				const read = () => ({
					ico: left('.search-ico'),
					actions: left('.actions'),
					width: find('.search-chain').offsetWidth
				});
				const seen = [read()];
				/** @type {HTMLInputElement} */ (field)[action]();
				const start = performance.now();
				while (performance.now() - start < 800) {
					await new Promise((done) => requestAnimationFrame(done));
					seen.push(read());
				}
				const head = find('.head');
				const moved = (/** @type {'ico' | 'actions' | 'width'} */ key) =>
					seen.map((one) => one[key]).filter((value, i, all) => i && value !== all[i - 1]).length;
				return {
					steps: Math.max(moved('ico'), moved('actions')),
					widths: moved('width'),
					left: [
						head.className.match(/unrolling|folding/),
						...head.querySelectorAll('[style*="unroll"]'),
						...head.getAnimations({ subtree: true }).filter((one) => !('animationName' in one))
					].filter(Boolean).length
				};
			}, action);

		// Contre l'horloge, la loupe glisse ; collée aux desks, ce sont les boutons.
		for (const header of ['', '  header: { tools: 0 }\n']) {
			await configure(page, original.replace('layouts:\n', `layouts:\n${header}`));
			await page.setViewportSize({ width: 1920, height: 1080 });
			await page.goto('/');
			await ready(page);
			for (const action of /** @type {const} */ (['focus', 'blur'])) {
				const { steps, widths, left } = await watch(action);
				expect(steps, `${header} ${action}`).toBeGreaterThan(3);
				expect(widths).toBe(1);
				expect(left, 'rien ne reste').toBe(0);
			}
		}

		// Refermée à mi-course, elle repart de sa position ; les lettres tapées en route arrivent.
		const input = page.locator('.search-chain input');
		const jump = await input.evaluate(async (field) => {
			const x = () => document.querySelector('.actions')?.getBoundingClientRect().left ?? 0;
			const hold = async (/** @type {number} */ ms) => {
				await new Promise((done) => setTimeout(done));
				const run = document.querySelector('.head')?.getAnimations()[0];
				run?.pause();
				if (run) run.currentTime = ms;
				return x();
			};
			const from = x();
			/** @type {HTMLElement} */ (field).focus();
			const half = await hold(100);
			/** @type {HTMLElement} */ (field).blur();
			return { from, half, back: await hold(0) };
		});
		expect(jump.half - jump.from).toBeGreaterThan(20);
		expect(Math.abs(jump.back - jump.half)).toBeLessThan(1);
		await page.goto('/');
		await ready(page);
		await input.click();
		await page.keyboard.type('nas');
		await expect(input).toHaveValue('nas');

		// Sans animation, tout est posé d'un coup.
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto('/');
		await ready(page);
		expect((await watch('focus')).steps).toBe(1);
		await page.emulateMedia({ reducedMotion: 'no-preference' });
		await configure(page, original.replace('appearance: {', 'appearance: { animations: false,'));
		await page.goto('/');
		await ready(page);
		expect((await watch('focus')).steps).toBe(1);
	});

	test.describe('le menu de source d’une carte', () => {
		const SOURCES = `providers:
  pve-a: { kind: proxmox, url: "http://127.0.0.1:9", token: "a@pam!b=c", node: a }
  pve-b: { kind: proxmox, url: "http://127.0.0.1:9", token: "a@pam!b=c", node: b }
  veilleur: { kind: glances, url: "http://127.0.0.1:9" }
  quai-a: { kind: portainer, url: "http://127.0.0.1:9", key: exemple }
  quai-b: { kind: portainer, url: "http://127.0.0.1:9", key: exemple }
  murs: { kind: gallery, from: folder }
  photos: { kind: gallery, from: immich, url: "http://127.0.0.1:9", key: exemple }
`;
		/** Un desk avec une carte par source nommée. @param {import('@playwright/test').Page} page @param {string[][]} cards @param {string} [sources] */
		async function open(page, cards, sources = SOURCES) {
			const widgets = cards.map(
				([type, source], i) =>
					`{ type: ${type}, sources: [${source}], x: ${(i % 3) * 20}, y: ${Math.floor(i / 3) * 20}, w: 20, h: 20 }`
			);
			await configure(
				page,
				`title: LAB\nlocale: fr-FR\n${sources}services: []\nlayouts:\n  desktop:\n    plateau: { cols: 60, rows: 40 }\n    widgets: [${widgets.join(', ')}]\n`
			);
			await page.setViewportSize({ width: 1600, height: 900 });
			await page.goto('/');
		}
		/** Le nom cliquable d'une source, et le menu qu'il ouvre. @param {import('@playwright/test').Page} page @param {string} name */
		const trigger = (page, name) =>
			page.getByRole('button', { name: `Source : ${name}. Changer de source` });
		const menu = (/** @type {import('@playwright/test').Page} */ page) =>
			page.getByRole('group', { name: 'Source de la carte' }).filter({ visible: true });
		/** Les sources écrites, par type de carte. @param {import('@playwright/test').Page} page @param {string} type */
		async function written(page, type) {
			const { layouts } = parse(await (await page.request.get(`${FAKE}/config`)).text());
			return layouts.desktop.widgets
				.filter((/** @type {any} */ card) => card.type === type)
				.map((/** @type {any} */ card) => card.sources.join(' + '));
		}

		test('toutes les sources prises : il s’ouvre, et les prises ne se choisissent pas', async ({
			page
		}) => {
			const nodes = ['pve-a', 'pve-b', 'veilleur'];
			const docks = ['quai-a', 'quai-b'];
			await open(page, [...nodes.map((s) => ['node', s]), ...docks.map((s) => ['containers', s])]);
			let writes = 0;
			page.on('request', (r) => (writes += r.url().endsWith('/api/config') ? 1 : 0));

			// Des cases à cocher : la sienne seule, quelle que soit la source.
			for (const own of ['veilleur', 'pve-a']) {
				await trigger(page, own).click();
				await expect(menu(page).getByRole('checkbox')).toHaveCount(3);
				await expect(menu(page).getByRole('checkbox', { checked: true })).toHaveCount(1);
				await expect(menu(page).getByText('déjà sur ce desk')).toHaveCount(2);
				for (const other of nodes.filter((name) => name !== own)) {
					const box = menu(page).getByRole('checkbox', { name: `${other} ` });
					await expect(box).toHaveAccessibleName(/déjà sur ce desk/);
					await expect(box).toHaveAttribute('aria-disabled', 'true');
					await box.click({ force: true });
					await expect(box).not.toBeChecked();
				}
				await page.keyboard.press('Escape');
				await expect(menu(page)).toHaveCount(0);
			}

			// Un seul choix : le bouton de l'autre ne fait rien, la source actuelle reste marquée.
			await trigger(page, 'quai-a').click();
			await expect(menu(page).getByRole('button', { pressed: true })).toHaveText(/quai-a/);
			const other = menu(page).getByRole('button', { name: /quai-b.*déjà sur ce desk/ });
			await other.click({ force: true });
			await expect(menu(page)).toBeVisible();
			await page.keyboard.press('Escape');

			await page.waitForTimeout(500);
			expect(writes).toBe(0);
			expect(await written(page, 'node')).toEqual(nodes);
			expect(await written(page, 'containers')).toEqual(docks);
		});

		test('une source libre se choisit et s’écrit, sans les prises', async ({ page }) => {
			await open(page, [
				['node', 'pve-a'],
				['node', 'pve-b'],
				['containers', 'quai-a']
			]);
			await trigger(page, 'pve-a').click();
			await menu(page).getByRole('checkbox', { name: /pve-b/ }).click({ force: true });
			await menu(page)
				.getByRole('checkbox', { name: /veilleur/ })
				.click();
			await page.keyboard.press('Escape');
			await expect.poll(() => written(page, 'node')).toEqual(['pve-a + veilleur', 'pve-b']);

			await trigger(page, 'quai-a').click();
			await menu(page)
				.getByRole('button', { name: /quai-b/ })
				.click();
			await expect.poll(() => written(page, 'containers')).toEqual(['quai-b']);
		});

		test('une seule source déclarée : pas de menu', async ({ page }) => {
			const alone = SOURCES.split('\n').filter((line) => !/pve-b|veilleur|quai/.test(line));
			await open(page, [['node', 'pve-a']], alone.join('\n'));
			await expect(page.locator('.card .title')).toContainText('PVE-A');
			await expect(page.locator('.source-trigger')).toHaveCount(0);
		});

		test('Galerie : la source prise se voit dans la roue crantée, sans se choisir', async ({
			page
		}) => {
			// Le dossier d'images n'existe pas : la réponse le remplace, pour que la carte montre sa roue.
			await page.route('**/api/widgets/gallery*', (route) =>
				route.fulfill({
					json: { status: 'ok', data: { source: 'murs', from: 'folder', images: [] } }
				})
			);
			await open(page, [
				['gallery', 'murs'],
				['gallery', 'photos']
			]);
			const option = async () => {
				const card = page.locator('.card:visible', { hasText: 'GALERIE' }).first();
				const gear = card.getByRole('button', { name: 'Options de la carte' });
				await expect(async () => {
					await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
					await card.hover();
					await gear.click({ timeout: 1000 });
				}).toPass();
				const select = page.locator('.gear-panel select:visible').first();
				await expect(select).toHaveValue('murs');
				return select.locator('option[value="photos"]');
			};
			const taken = await option();
			await expect(taken).toBeDisabled();
			await expect(taken).toHaveText(/déjà sur ce desk/);

			// Une vue en étiquettes ne compte que ses propres cartes : la même source y reste libre.
			await page.request.put(`${FAKE}/config`, {
				data: `${await (await page.request.get(`${FAKE}/config`)).text()}  desks:\n    - { id: vue, name: VUE, labels: { home: [gallery@murs] } }\n`
			});
			await page.waitForTimeout(1000);
			await page.goto('/?desk=vue');
			const free = await option();
			await expect(free).toBeEnabled();
			await expect(free).not.toHaveText(/déjà sur ce desk/);
		});
	});

	test('incident : la languette, le tiroir et l’alerte disent le même nombre', async ({ page }) => {
		// Un tunnel tombe avec trois services, chacun son conteneur et sa tuile, et un conteneur sans tuile.
		const carriers = { Sonarr: 'sonarr', Radarr: 'radarr', Console: 'pikvm' };
		const names = Object.keys(carriers);
		const clients = [...Object.values(carriers), 'flaresolverr'];
		const { incidents } = groupByManager({
			services: names.map((name) => ({ name, state: 'off', meta: 'hors ligne' })),
			items: Object.entries(carriers).map(([name, container]) => ({ name, container })),
			containers: [
				{ name: 'gluetun', state: 'failing', reason: 'code 1' },
				...clients.map((name) => ({ name, state: 'running' }))
			],
			tunnels: [{ name: 'gluetun', clients }]
		});
		const alerts = foldIncidents(
			names.map((name) => ({
				id: `service:${name}`,
				title: `${name} ne répond plus`,
				meta: '',
				severity: 'critical'
			})),
			incidents
		);
		for (const [type, patch] of /** @type {const} */ ([
			['services', { data: { incidents } }],
			['alerts', { data: { alerts } }],
			// La sonde de « Console », retrouvée par le nom de son conteneur : l'incident la range sous lui.
			['kvm', { status: 'down', data: {} }]
		]))
			await page.route(new RegExp(`/api/widgets/${type}\\?`), async (route) => {
				const response = await route.fetch();
				const widget = await response.json();
				await route.fulfill({
					response,
					json: { ...widget, ...patch, data: { ...widget.data, ...patch.data } }
				});
			});
		await configure(
			page,
			original
				.replace(
					'services: []',
					'services: [{ group: Test, items: [{ name: Sonarr, href: "http://127.0.0.1:9" }] }]'
				)
				// Biomoniteur masqué : le dock montre alors l'incident, avec son propre compte.
				.replace('labels: {}', 'labels: { bio: false }')
				.trimEnd() +
				'\n    - { id: cartes, name: CARTES, columns: [1fr], widgets: [{ type: services, col: 1 }, { type: alerts, col: 1 }] }\n'
		);
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto('/?desk=vue');
		const drawer = page.getByRole('region', { name: 'Incidents' });
		// Au retour sur l'onglet, la page relit ses cartes : la panne arrive (dès que la page écoute).
		await expect(async () => {
			await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
			await expect(drawer.locator('.root-line')).toContainText('gluetun', { timeout: 1000 });
		}).toPass();
		await expect(drawer.locator('.root-why')).toContainText('4 touchés');
		await expect(drawer.locator('.hit')).toHaveCount(4);
		await expect(page.getByRole('alert')).toContainText('gluetun tombé, 4 services touchés');
		await expect(page.locator('.inc-h .v')).toHaveText('4 touchés');
	});

	test('Énergie : les nombres suivent la langue, et le tarif se saisit avec une virgule', async ({
		page
	}) => {
		await page.route(/\/api\/widgets\/energy\?/, async (route) => {
			const response = await route.fetch();
			const source = { id: 'baie', name: 'Baie', kind: 'shelly', watts: 1250, share: 100 };
			const data = {
				currency: '€',
				totalWatts: 1250,
				hourlyCost: 0.029,
				todayKwh: 3.42,
				todayCost: 0.72,
				monthKwh: 1098.4,
				projectedMonthlyCost: 21.4,
				tariff: { price: 0.21, source: 'fixed', label: 'Tarif' },
				tariffSettings: { pricePerKwh: 0.21 },
				sources: [{ ...source, dailyCost: 0.7 }]
			};
			await route.fulfill({ response, json: { ...(await response.json()), status: 'ok', data } });
		});
		const card = original.replace('type: kvm', 'type: energy');
		const energy = page.locator('.wrap', { has: page.locator('.watts') });
		// Le français en dernier : la saisie du tarif suit. `toHaveText` lit l'espace fine des milliers comme une espace.
		for (const [locale, kpis, rate, watts, cost] of /** @type {const} */ ([
			[
				'en-GB',
				['1.25 kW', '0.029 €/h', '3.42 kWh', '0.72 €', '1,098.4 kWh', '~21 €/mo'],
				'0.2100 €/kWh',
				'1.25 kW',
				'0.70 €/day'
			],
			[
				'fr-FR',
				['1,25 kW', '0,029 €/h', '3,42 kWh', '0,72 €', '1 098,4 kWh', '~21 €/mois'],
				'0,2100 €/kWh',
				'1,25 kW',
				'0,70 €/j'
			]
		])) {
			await configure(
				page,
				card
					.replace('fr-FR', locale)
					.replace('providers:\n', `providers:\n  shelly: { url: "${FAKE}/shelly" }\n`)
			);
			await page.goto('/?desk=labo');
			await expect(async () => {
				await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
				await expect(energy.locator('.src-meta')).toHaveText(`100% · ${cost}`, { timeout: 1000 });
			}).toPass({ timeout: 12_000 });
			await expect(energy.locator('.kpi strong, .kpi .sub')).toHaveText([...kpis]);
			await expect(energy.locator('.rate')).toHaveText(rate);
			await expect(energy.locator('.src-w')).toHaveText(watts);
		}

		await energy.hover();
		await page.getByRole('button', { name: 'Options de la carte' }).click();
		const price = page.getByLabel('Tarif fixe / kWh');
		await expect(price).toHaveValue('0,21');
		await price.fill('0,23');
		await page.getByRole('button', { name: 'ENREGISTRER LE TARIF' }).click();
		await expect
			.poll(async () => (await page.request.get(`${FAKE}/config`)).text())
			.toContain('pricePerKwh: 0.23');
	});

	for (const active of ['HA', 'HC', 'FIXE'])
		test(`fiche du tarif : tout s’affiche et se garde (tarif actif : ${active})`, async ({
			page
		}) => {
			// Le créneau d'heures creuses entoure l'heure du test, ou l'évite.
			const at = (/** @type {number} */ plus) => (new Date().getHours() + plus) % 24;
			const hours = active === 'HC' ? `${at(22)}-${at(4)}` : `${at(8)}-${at(10)}`;
			const providers =
				active === 'HA' ? `\n  homeassistant: { url: "${FAKE}/ha", key: exemple }` : '';
			const before = `${original
				.replace('type: kvm', 'type: energy')
				.replace('providers:', `providers:${providers}`)
				.trimEnd()}
energy:
  # Contrat de la maison
  currency: CHF
  pricePerKwh: 0.27 # de jour
  offPeakPrice: 0.2
  offPeakHours: ${hours}
  tariffEntity: sensor.tarif
  includeUps: false
`;
			const file = async () => (await page.request.get(`${FAKE}/config`)).text();
			let writes = 0;
			page.on('request', (request) => {
				if (request.method() === 'POST' && request.url().endsWith('/api/config')) writes++;
			});
			await configure(page, before);
			await page.goto('/?desk=labo');
			await expect(page.locator('.tariff-bar .badge')).toHaveText(active);
			await page.locator('.wrap', { has: page.locator('.watts') }).hover();
			await page.getByRole('button', { name: 'Options de la carte' }).click();
			const field = (/** @type {string} */ name) => page.getByLabel(name, { exact: true });
			const save = page.getByRole('button', { name: 'ENREGISTRER LE TARIF' });
			for (const [name, value] of [
				['Entité HA (prioritaire)', 'sensor.tarif'],
				['Tarif fixe / kWh', '0,27'],
				['Devise', 'CHF'],
				['Tarif HC / kWh', '0,2'],
				['Plage HC', hours]
			])
				await expect.soft(field(name), name).toHaveValue(value);

			// Rien de changé, ou la même valeur écrite autrement : rien d'écrit.
			await field('Tarif fixe / kWh').fill('0.270');
			await save.click();
			await expect.soft(page.getByText('Rien à enregistrer.')).toBeVisible({ timeout: 2000 });
			expect.soft(writes).toBe(0);
			expect.soft(await file()).toBe(before);

			// Une relecture de la carte ne touche pas à la saisie.
			await field('Tarif fixe / kWh').fill('0,31');
			await field('Plage HC').fill('');
			const reread = page.waitForResponse((response) => response.url().includes('/widgets/energy'));
			await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
			await (await reread).finished();
			await page.waitForTimeout(300);
			await expect.soft(field('Tarif fixe / kWh')).toHaveValue('0,31');
			await expect.soft(field('Plage HC')).toHaveValue('');

			// Une erreur garde la saisie ; puis seuls les deux champs changés s'écrivent.
			await field('Tarif HC / kWh').fill('abc');
			await save.click();
			await expect(page.getByText('Tarif invalide (nombre attendu).')).toBeVisible();
			await expect(field('Tarif HC / kWh')).toHaveValue('abc');
			await field('Tarif HC / kWh').fill('0,2');
			await save.click();
			await expect(page.getByText('Tarif enregistré.')).toBeVisible();
			expect(await file()).toBe(
				before.replace('0.27 # de jour', '0.31 # de jour').replace(`  offPeakHours: ${hours}\n`, '')
			);
			await expect(field('Tarif fixe / kWh')).toHaveValue('0,31');
			await expect(field('Devise')).toHaveValue('CHF');
		});

	test('studio des panels : panel de départ, ajout, choix de la source, enregistrement', async ({
		page
	}) => {
		await configure(
			page,
			original.replace(
				'providers:',
				`providers:\n  nas: { kind: unraid, url: "${FAKE}/nas", key: exemple }\n  nut: { host: 127.0.0.1 }`
			)
		);
		await page.goto('/panels');
		// Les panels, puis le bouton qui en ajoute un.
		const chain = page.getByRole('tablist', { name: 'Panels configurés' }).getByRole('button');
		await expect(chain).toHaveCount(2);
		await chain.last().click();
		await expect(chain).toHaveCount(3);
		const instrument = page.getByRole('combobox', { name: 'Instrument', exact: true });
		// Le panel de départ suit les sources déclarées : la machine d'abord.
		await expect(instrument).toHaveValue('node');
		await instrument.selectOption('kvm');
		await page.getByRole('combobox', { name: 'Source', exact: true }).selectOption('kvm-b');
		await page.getByRole('button', { name: /ENREGISTRER/ }).click();
		await expect(page.getByText('Enregistré dans preemdesk.yaml.')).toBeVisible();
		const { panels } = parse(await (await page.request.get(`${FAKE}/config`)).text());
		const types = panels.map((/** @type {any} */ panel) =>
			panel.pages[0].tiles.map((/** @type {any} */ tile) => tile.type)
		);
		expect(types[0]).toEqual(['node', 'services', 'ups', 'storage', 'clock']);
		expect(types[1]).toEqual(['kvm', 'services', 'ups', 'storage', 'clock']);
		expect(panels[1].pages[0].tiles[0].sources).toEqual(['kvm-b']);
	});

	test('en-tête : beaucoup de desks passent à la ligne, jamais sur le logo', async ({ page }) => {
		const desks = ['UN', 'DEUX', 'TROIS', 'QUATRE', 'CINQ']
			.map((name, i) => `    - { id: d${i}, name: DESK-${name}, columns: [1fr], widgets: [] }\n`)
			.join('');
		await configure(page, `${original.trimEnd()}\n${desks}`);
		for (const width of [1181, 1280, 1440]) {
			await page.setViewportSize({ width, height: 800 });
			await page.goto('/');
			await expect(page.locator('button.admin')).toBeVisible();
			await expect
				.poll(
					() =>
						page.evaluate(() => {
							const box = (/** @type {string} */ selector) =>
								/** @type {Element} */ (document.querySelector(selector)).getBoundingClientRect();
							const [logo, desks, tools] = ['.identity', 'nav.desks', '.tools-slot'].map(box);
							// Le dernier maillon des desks s'emboîte dans la recherche, de quelques pixels.
							return desks.left >= logo.right - 1 && desks.right <= tools.left + 8;
						}),
					{ message: `${width} px` }
				)
				.toBe(true);
		}
	});

	test('Services de l’accueil : tout se lit, sans zone coupée', async ({ page }) => {
		const items = Array.from(
			{ length: 12 },
			(_, i) => `      - { name: Exemple ${i}, href: "http://127.0.0.1:9/${i}" }\n`
		).join('');
		await configure(
			page,
			original.replace('services: []', `services:\n  - group: Test\n    items:\n${items}`)
		);
		for (const [width, height] of [
			[768, 1024],
			[1024, 768],
			[1180, 820]
		]) {
			await page.setViewportSize({ width, height });
			await page.goto('/?desk=vue');
			const card = page.locator('.home > .scene-cell').first();
			await expect(card.getByText('Exemple 11')).toBeAttached();
			const hidden = await card.evaluate((cell) =>
				Math.max(
					...[cell, ...cell.querySelectorAll('.cw-panel')].map(
						(e) => e.scrollHeight - e.clientHeight
					)
				)
			);
			expect.soft(hidden, `${width} px`).toBeLessThanOrEqual(1);
		}
	});

	test('vues de POULS sans sonde : chacune garde une hauteur utile, rien n’est coupé', async ({
		page
	}) => {
		await configure(page, NO_PROBES);
		for (const [width, height] of [
			[961, 768],
			[1024, 768],
			[1024, 1366],
			[1180, 820],
			[1181, 820]
		]) {
			await page.setViewportSize({ width, height });
			await page.goto('/?desk=vide');
			for (const name of ['TOPOLOGIE', 'FLUX', 'RÉSEAU LOCAL', 'TERMINAL', 'ALERTES']) {
				await page
					.getByRole('navigation', { name: 'Vues' })
					.getByRole('button', { name: new RegExp(`^${name}`) })
					.click();
				const card = page.locator('.view-cell .cw-panel').first();
				await expect(card).toBeAttached();
				await expect
					.poll(
						() =>
							card.evaluate((e) => [e.clientHeight >= 380, e.scrollHeight - e.clientHeight <= 1]),
						{ message: `${name}, ${width} × ${height}` }
					)
					.toEqual([true, true]);
			}
		}
	});

	test('KVM : après l’impulsion, la carte suit la machine sans rien renvoyer', async ({ page }) => {
		await page.request.put(`${FAKE}/kvm-a`, { data: { power: true, online: true, status: 200 } });
		await page.request.delete(`${FAKE}/pulses`);
		await page.goto('/?desk=labo');
		const kvm = page.locator('.kvm', { hasText: 'kvm-a' });
		await expect(kvm.locator('.atx')).toHaveText('ATX ON');
		await kvm.getByRole('button', { name: 'ATX OFF', exact: true }).click();
		await page.waitForTimeout(700);
		await kvm.getByRole('button', { name: /CONFIRMER/ }).click();
		await page.waitForTimeout(500);
		await page.request.put(`${FAKE}/kvm-a`, { data: { power: false } });
		await expect(kvm.locator('.atx')).toHaveText('ATX OFF', { timeout: 8000 });
		expect(await (await page.request.get(`${FAKE}/pulses`)).json()).toEqual(['kvm-a off']);
		await page.request.put(`${FAKE}/kvm-a`, { data: { power: true } });
	});

	test('onglets de POULS : des coches rapides s’enregistrent toutes', async ({ page }) => {
		/** @type {number[]} */
		const statuses = [];
		page.on('response', (response) => {
			if (response.url().endsWith('/api/config')) statuses.push(response.status());
		});
		// Un serveur lent : la page n'a pas relu le fichier quand la coche suivante part.
		await page.route('**/api/config', async (route) => {
			const response = await route.fetch();
			await new Promise((resolve) => setTimeout(resolve, 300));
			await route.fulfill({ response });
		});
		await page.goto('/?desk=vue');
		await page.getByRole('button', { name: 'Ajouter ou retirer des onglets' }).click();
		const free = page.locator('input[type="checkbox"]:not(:checked)');
		const names = (
			await free.evaluateAll((list) =>
				list.slice(0, 3).map((box) => box.closest('label')?.textContent?.trim() ?? '')
			)
		).filter(Boolean);
		expect(names).toHaveLength(3);
		for (const name of names) await page.getByRole('checkbox', { name, exact: true }).check();
		await expect.poll(() => statuses.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
		await page.waitForTimeout(1500);
		// Relue sur le serveur, la page garde les trois.
		await page.reload();
		await page.getByRole('button', { name: 'Ajouter ou retirer des onglets' }).click();
		for (const name of names)
			await expect(page.getByRole('checkbox', { name, exact: true })).toBeChecked();
		expect(statuses.filter((status) => status !== 200)).toEqual([]);
	});

	test('NETTOYER : confirme sur place, et n’envoie que la liste affichée', async ({ page }) => {
		// Plus rien ne cite KVM_LOGIN : elle devient une variable à retirer.
		await configure(page, original.replaceAll('"${KVM_LOGIN}"', 'exemple'));
		/** @type {any[]} */
		const sent = [];
		// Le fichier `.env` sert aux autres tests : la demande s'arrête ici.
		await page.route('**/api/settings/env', (route) => {
			sent.push(route.request().postDataJSON());
			return route.fulfill({ json: { ok: true, removed: ['KVM_LOGIN'] } });
		});
		await page.goto('/settings');
		await page.getByRole('button', { name: 'ADMIN', exact: true }).click();
		const clean = page.locator('button.prune');
		await expect(clean).toHaveAccessibleName('NETTOYER (1)');
		await clean.scrollIntoViewIfNeeded();
		const before = await clean.boundingBox();
		await clean.dblclick();
		await expect(clean).toHaveAccessibleName('CONFIRMER (1)');
		expect(await clean.boundingBox()).toEqual(before);
		await page.waitForTimeout(700);
		await page.keyboard.press('Escape');
		await expect(clean).toHaveAccessibleName('NETTOYER (1)');
		expect(sent).toEqual([]);

		await clean.click();
		await page.waitForTimeout(700);
		await clean.click();
		await expect.poll(() => sent).toEqual([{ names: ['KVM_LOGIN'] }]);
	});

	test('journal de l’assistant : un effacement refusé se lit, et rien ne disparaît', async ({
		page
	}) => {
		await configure(
			page,
			original.replace(
				'providers:\n',
				`providers:\n  llm: { url: "${FAKE}/llm", model: exemple }\n`
			)
		);
		await page.route('**/api/assistant/journal', (route) =>
			route.request().method() === 'DELETE'
				? route.fulfill({ status: 500, json: { message: 'Rien n’est effacé : essai.' } })
				: route.fulfill({
						json: [
							{ id: 'a', at: Date.now(), services: ['kvm'], subject: 'Sujet gardé', text: 'Oui.' }
						]
					})
		);
		await page.goto('/?desk=labo');
		await page.getByRole('button', { name: 'Assistant IA' }).click();
		await page.getByRole('button', { name: 'JOURNAL' }).click();
		await page.getByRole('button', { name: 'Effacer : Sujet gardé' }).click();
		await expect(page.getByRole('alert').filter({ hasText: 'Rien n’est effacé' })).toBeVisible();
		await expect(page.getByText('Sujet gardé')).toBeVisible();
	});

	test('réglages : import Compose lisible, extraits sans mot coupé', async ({ page }) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: /^SERVICES ·/ }).click();
		await page.getByRole('button', { name: 'IMPORTER DOCKER COMPOSE' }).first().click();
		await page.locator('#import-compose').fill('services: { a: { image: nginx } }');
		const button = page.getByRole('button', { name: 'ANALYSER', exact: true });
		await expect(button).toBeEnabled();
		await expect(button).toHaveCSS('color', 'rgb(0, 0, 0)');

		// Un jeton factice : la création s'arrête ici, rien n'entre dans `.env`.
		await page.route('**/api/settings/mcp', (route) =>
			route.fulfill({ json: { ok: true, token: 'exemple-'.repeat(5) } })
		);
		await page.getByRole('button', { name: 'ADMIN', exact: true }).click();
		await page
			.getByRole('button', { name: /CRÉER UN JETON/ })
			.first()
			.click();
		await page.locator('details', { hasText: 'Claude Code' }).locator('summary').click();
		const command = page.locator('pre.code.select', { hasText: 'claude mcp add' });
		await expect(command).toBeVisible();
		// `innerText` : ce que copie une sélection. Le retour à la ligne n'y ajoute rien.
		expect(await command.evaluate((e) => /** @type {HTMLElement} */ (e).innerText)).toMatch(
			/^claude mcp add --transport http preemdesk http:\/\/\S+\/mcp --header "Authorization: Bearer \S+"$/
		);
		const cut = await command.evaluate((element) =>
			[...element.querySelectorAll('span')]
				.filter((word) => {
					const range = document.createRange();
					range.selectNodeContents(word);
					const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
					// Seuls l'adresse et le jeton sont plus longs qu'une ligne.
					return lines.size > 1 && !/^http|exemple-/.test(word.textContent ?? '');
				})
				.map((word) => word.textContent)
		);
		expect(cut).toEqual([]);
	});

	test('POULS : une galerie (gravité info) injoignable laisse le POULS NOMINAL, puis critical passe DÉGRADÉ', async ({
		page
	}) => {
		// 1. Galerie Immich injoignable, gravité par défaut (`info`) -> POULS reste NOMINAL, carte Galerie grise
		await configure(
			page,
			original
				.replace(
					'providers:\n',
					'providers:\n  gallery: { from: immich, url: "http://127.0.0.1:36729", key: "fake-key" }\n'
				)
				.replace('widgets: []', 'widgets: [{ type: gallery, col: 1 }]')
		);
		await page.goto('/');
		const poulsTab = page.getByRole('tab', { name: /POULS/i });
		if (await poulsTab.count()) await poulsTab.first().click();
		await expect(page.locator('.bio')).toBeVisible();
		await expect(page.locator('.bio')).not.toHaveClass(/\bdown\b/);
		await expect(page.locator('.bio')).not.toContainText(/Galerie/i);
		await expect(page.locator('.bio')).toContainText(/NOMINAL/i);

		// 2. Même galerie configurée en `severity: warning` -> POULS orange (FONCTIONNEL, Avertissement, jamais rouge)
		await configure(
			page,
			original
				.replace(
					'providers:\n',
					'providers:\n  gallery: { from: immich, url: "http://127.0.0.1:36729", key: "fake-key", severity: warning }\n'
				)
				.replace('widgets: []', 'widgets: [{ type: gallery, col: 1 }]')
		);
		await page.goto('/');
		if (await poulsTab.count()) await poulsTab.first().click();
		await expect(page.locator('.bio')).toBeVisible();
		await expect(page.locator('.bio')).toHaveClass(/\bwarn\b/);
		await expect(page.locator('.bio')).not.toHaveClass(/\bdown\b/);
		await expect(page.locator('.bio')).toContainText(/FONCTIONNEL/i);
		await expect(page.locator('.bio')).toContainText(/Avertissement/i);
		await expect(page.locator('.bio')).toContainText(/Galerie/i);

		// 3. Même galerie configurée explicitement en `severity: critical` -> POULS rouge (DÉGRADÉ, Alerte critique)
		await configure(
			page,
			original
				.replace(
					'providers:\n',
					'providers:\n  gallery: { from: immich, url: "http://127.0.0.1:36729", key: "fake-key", severity: critical }\n'
				)
				.replace('widgets: []', 'widgets: [{ type: gallery, col: 1 }]')
		);
		await page.goto('/');
		if (await poulsTab.count()) await poulsTab.first().click();
		await expect(page.locator('.bio')).toBeVisible();
		await expect(page.locator('.bio')).toHaveClass(/\bdown\b/);
		await expect(page.locator('.bio')).toContainText(/DÉGRADÉ/i);
		await expect(page.locator('.bio')).toContainText(/Galerie/i);
	});
});
