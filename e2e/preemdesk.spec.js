import { expect, test } from '@playwright/test';

/**
 * Attache une écoute des erreurs console/page et requêtes >= 500 sur la page courante.
 * @param {import('@playwright/test').Page} page
 */
function trackErrors(page) {
	/** @type {string[]} */
	const errors = [];
	page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
	page.on('console', (msg) => {
		if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
	});
	page.on('response', (res) => {
		if (res.status() >= 500) errors.push(`HTTP ${res.status()} ${res.url()}`);
	});
	return errors;
}

test.describe('Preemdesk E2E', () => {
	test('santé API et chargement initial de POULS + navigation entre desks', async ({
		page,
		request
	}) => {
		const health = await request.get('/api/health');
		expect(health.status()).toBe(200);
		const body = await health.json();
		expect(body.status).toBe('ok');

		const errors = trackErrors(page);
		await page.goto('/?demo=1');

		const nav = page.getByRole('navigation', { name: 'Desks' });
		const activeTab = nav.locator('button.desk-btn[aria-current="page"]');
		await expect(activeTab).toBeVisible();
		await expect(activeTab).toContainText(/PULSE|POULS/i);

		const networkTab = nav.locator('button.desk-btn', { hasText: /NETWORK|RÉSEAU/i });
		await expect(networkTab).toBeVisible();
		await networkTab.click();
		await expect(networkTab).toHaveAttribute('aria-current', 'page');

		expect(errors).toEqual([]);
	});

	test('topologie : bascule 3D ISO ↔ PLAN 2D ↔ plein écran', async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto('/?demo=1&desk=reseau');

		const isoBtn = page.getByRole('button', { name: '3D ISO', exact: true });
		const planBtn = page.getByRole('button', { name: /PLAN 2D|2D PLAN/i });
		await expect(isoBtn).toHaveAttribute('aria-pressed', 'true');

		await planBtn.click();
		await expect(planBtn).toHaveAttribute('aria-pressed', 'true');
		await expect(page.locator('.bp-svg')).toBeVisible();

		const fsBtn = page.getByRole('button', { name: /plein écran|fullscreen/i }).first();
		await fsBtn.click();
		const fsDialog = page.getByRole('dialog');
		await expect(fsDialog).toBeVisible();
		await expect(fsDialog.locator('.bp-title')).toBeVisible();

		await page.keyboard.press('Escape');
		await expect(fsDialog).toHaveCount(0);

		await isoBtn.click();
		await expect(isoBtn).toHaveAttribute('aria-pressed', 'true');
		expect(errors).toEqual([]);
	});

	test('recherche globale clavier et onglets de carte', async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto('/?demo=1');

		const search = page.locator('.search input[type="search"]');
		await search.fill('proxmox');
		const status = page.locator('.search [role="status"]');
		await expect(status).not.toBeEmpty();

		await search.press('Escape');
		await expect(search).toHaveValue('');

		const tabs = page
			.getByRole('navigation', { name: 'Desks' })
			.locator('button.desk-btn:not(.plus)');
		const count = await tabs.count();
		expect(count).toBeGreaterThanOrEqual(2);
		await tabs.nth(count - 1).click();
		await expect(tabs.nth(count - 1)).toHaveAttribute('aria-current', 'page');

		expect(errors).toEqual([]);
	});

	test('mode édition du plateau : ouverture, bibliothèque et annulation propre', async ({
		page
	}) => {
		const errors = trackErrors(page);
		await page.goto('/?demo=1&desk=reseau');

		const editBtn = page.locator('[data-coach="edit-mode"]');
		await expect(editBtn).toBeEnabled();
		await editBtn.click();

		const libraryBtn = page.locator('[data-coach="edit-library"]');
		await expect(libraryBtn).toBeVisible();
		const wasExpanded = (await libraryBtn.getAttribute('aria-expanded')) === 'true';
		await libraryBtn.click();
		await expect(libraryBtn).toHaveAttribute('aria-expanded', String(!wasExpanded));

		await page.getByRole('button', { name: /^(ANNULER|CANCEL)$/i }).click();
		await expect(libraryBtn).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test('/settings : connexion admin et navigation dans les 4 onglets (dont YAML CodeMirror)', async ({
		page
	}) => {
		const errors = trackErrors(page);
		await page.goto('/settings');

		const pwdInput = page.locator('input[type="password"]');
		await expect(pwdInput).toBeVisible();
		await pwdInput.fill('preemdesk-e2e-pass');
		await page.getByRole('button', { name: /ENTRER|SIGN IN|ENTER/i }).click();

		const apiTab = page.getByRole('button', { name: /^API ·/ });
		const servicesTab = page.getByRole('button', { name: /^SERVICES ·/ });
		const yamlTab = page.getByRole('button', { name: /^YAML$/ });
		const adminTab = page.getByRole('button', { name: /^ADMIN$/ });

		await expect(apiTab).toBeVisible();
		await servicesTab.click();
		await expect(servicesTab).toHaveAttribute('aria-pressed', 'true');

		await yamlTab.click();
		await expect(yamlTab).toHaveAttribute('aria-pressed', 'true');
		await expect(page.locator('.cm-editor')).toBeVisible();

		await adminTab.click();
		await expect(adminTab).toHaveAttribute('aria-pressed', 'true');

		expect(errors).toEqual([]);
	});

	test('vue mobile (390×844) sans débordement horizontal', async ({ page }) => {
		const errors = trackErrors(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/?demo=1');

		await expect(page.locator('#desk')).toBeVisible();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth
		);
		expect(overflow).toBeLessThanOrEqual(2);
		expect(errors).toEqual([]);
	});

	test('POULS en tablette portrait : Services sous les onglets', async ({ page }) => {
		for (const width of [768, 960]) {
			await page.setViewportSize({ width, height: 1024 });
			await page.goto('/?demo=1');
			const services = page.locator('.home > .scene-cell').first();
			await expect
				.poll(async () => (await services.boundingBox())?.height ?? 0, {
					message: `${width} px`,
					timeout: 3000
				})
				.toBeGreaterThan(300);
		}
	});

	test('POULS en tablette : une sonde ouvre sa carte sans planter la page', async ({ page }) => {
		const errors = trackErrors(page);
		for (const [width, height] of [
			[768, 1024],
			[1024, 768],
			[1180, 820]
		]) {
			await page.setViewportSize({ width, height });
			await page.goto('/?demo=1');
			await page.locator('.dock').getByText('Stockage', { exact: true }).first().click();
			await expect(page.locator('[data-scene]'), `${width} px`).toBeVisible();
			expect(errors).toEqual([]);
		}
	});

	test('POULS : une carte ouverte survit à la rotation de la tablette', async ({ page }) => {
		const errors = trackErrors(page);
		await page.setViewportSize({ width: 1024, height: 768 });
		await page.goto('/?demo=1');
		await page.locator('.dock').getByText('Stockage', { exact: true }).first().click();
		await expect(page.locator('.content [data-scene]')).toBeVisible();

		// En portrait, la carte passe sous sa sonde et l'accueil revient sous les onglets.
		await page.setViewportSize({ width: 768, height: 1024 });
		await expect(page.locator('.dock [data-scene]')).toBeVisible();
		await expect(page.locator('.home > .scene-cell').first()).toBeVisible();
		expect(errors).toEqual([]);
	});

	test('import Compose : CONFIGURER avant l’import garde l’adresse Traefik de la tuile', async ({
		page
	}) => {
		await page.goto('/settings');
		await page.locator('input[type="password"]').fill('preemdesk-e2e-pass');
		await page.getByRole('button', { name: 'ENTRER', exact: true }).click();
		await page.getByRole('button', { name: /^SERVICES ·/ }).click();
		await page.getByRole('button', { name: 'IMPORTER DOCKER COMPOSE' }).first().click();
		await page
			.locator('#import-compose')
			.fill(
				[
					'services:',
					'  radarr:',
					'    image: lscr.io/linuxserver/radarr:latest',
					'    ports: ["7979:7878"]',
					'    labels:',
					'      traefik.enable: "true"',
					'      traefik.http.routers.radarr.rule: "Host(`radarr.example.com`)"'
				].join('\n')
			);
		await page.getByRole('button', { name: 'ANALYSER', exact: true }).click();
		await page.getByRole('button', { name: 'CONFIGURER →' }).click();

		await expect(page.getByLabel(/Adresse de la tuile Services/)).toHaveValue(
			'https://radarr.example.com'
		);
		const values = await page
			.locator('form.sheet input')
			.evaluateAll((list) => list.map((input) => /** @type {HTMLInputElement} */ (input).value));
		expect(values).toContain('http://127.0.0.1:7979');
	});

	test('boîte noire : à la hauteur de son contenu sans traces, étirée avec', async ({ page }) => {
		const now = Date.now();
		/** @type {any[]} */
		let traces = [];
		await page.route('**/api/blackbox', (route) =>
			route.fulfill({ json: { latest: { test: 'e2e' } } })
		);
		await page.route('**/api/blackbox/e2e', (route) =>
			route.fulfill({
				json: {
					version: 1,
					id: 'e2e',
					key: 'test',
					t: now - 60_000,
					end: null,
					closed: false,
					title: 'Exemple ne répond plus',
					meta: 'hors ligne',
					severity: 'critical',
					lanes: [],
					traces,
					containers: [],
					logs: {},
					late: false,
					readAt: now,
					changes: [],
					returns: [],
					signature: null,
					bytes: 300
				}
			})
		);
		await page.setViewportSize({ width: 1440, height: 900 });

		/** Le vide sous le contenu, et la part de l'écran que prend la fenêtre. */
		const open = async () => {
			await page.goto('/?demo=1&alerttest=1');
			await page.getByRole('button', { name: 'BOÎTE NOIRE', exact: true }).first().click();
			await expect(page.locator('dialog.blackbox .foot')).toBeVisible();
			return page.locator('dialog.blackbox').evaluate((dialog) => {
				const box = dialog.getBoundingClientRect();
				const foot = /** @type {HTMLElement} */ (dialog.querySelector('.foot'));
				return {
					height: box.height / innerHeight,
					inside: box.top >= 0 && box.bottom <= innerHeight,
					empty: box.bottom - foot.getBoundingClientRect().bottom
				};
			});
		};
		const bare = await open();
		expect(bare.inside).toBe(true);
		expect(bare.height).toBeLessThan(0.6);
		expect(bare.empty).toBeLessThan(10);

		traces = [
			{
				name: 'CPU · exemple',
				unit: '%',
				max: 100,
				points: [
					[now - 120_000, 20],
					[now - 60_000, 40]
				]
			}
		];
		const full = await open();
		expect(full.inside).toBe(true);
		expect(full.height).toBeGreaterThan(0.9);
	});

	test('salutation entière dans la case du titre, à toutes les largeurs', async ({ page }) => {
		// La phrase la plus longue, celle de la nuit, posée d'emblée (sans décodage).
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.addInitScript(() => {
			Date.prototype.getHours = () => 2;
		});
		for (const [width, height] of [
			[1280, 720],
			[1366, 768],
			[390, 844],
			[768, 1024],
			[1440, 900],
			[1920, 1080]
		]) {
			await page.setViewportSize({ width, height });
			await page.goto('/?demo=1&desk=reseau');
			const word = page.locator('.greet-word');
			await expect(word).toContainText('NUIT BLANCHE');
			// Mesurée puis, trop large, passée sur deux lignes : on attend sa forme finale.
			await page.evaluate(() => document.fonts.ready);
			await page.waitForTimeout(300);
			const fits = await word.evaluate((element) => {
				const face = /** @type {HTMLElement} */ (element.parentElement);
				// Ses lignes, et non sa boîte, qui se comprime quand la place manque.
				const lines = /** @type {HTMLElement} */ (element).innerText.split('\n').length;
				const lineHeight = parseFloat(getComputedStyle(element).lineHeight);
				// Un pixel d'arrondi.
				return {
					wide: element.scrollWidth <= face.clientWidth + 1,
					high: lines * lineHeight <= face.clientHeight + 1
				};
			});
			expect.soft(fits, `${width} px`).toEqual({ wide: true, high: true });
		}
	});

	test('pouls alerte critique : cible >= 32 px, ni sur la première carte ni sur les onglets de desks', async ({
		page
	}) => {
		for (const [width, height] of [
			[1181, 800],
			[1280, 720],
			[1440, 900],
			[1920, 1080]
		]) {
			await page.setViewportSize({ width, height });
			await page.goto('/?demo=1&desk=reseau&alerttest=1');
			// Le bandeau de la démo éloigne les cartes : sans lui, comme chez un utilisateur.
			await page.addStyleTag({ content: '.welcome-banner { display: none !important }' });
			const trigger = page.locator('.head .alert-host .al');
			await expect(trigger).toBeVisible();
			await expect(page.locator('.plateau-cell').first()).toBeVisible();
			await trigger.evaluate((element) =>
				Promise.all(element.getAnimations().map((animation) => animation.finished))
			);
			const triggerH = await trigger.evaluate((el) => el.getBoundingClientRect().height);
			expect(triggerH, `${width} px hauteur cliquable >= 32 px`).toBeGreaterThanOrEqual(31.5);
			for (const state of ['fermée', 'ouverte']) {
				if (state === 'ouverte') await trigger.click();
				await expect
					.poll(
						() =>
							trigger.evaluate((element) => {
								const box = element.getBoundingClientRect();
								const under = [
									...document.querySelectorAll('.plateau-cell, .desk-btn, .head .gear')
								].filter((other) => {
									const r = other.getBoundingClientRect();
									return (
										r.width &&
										r.top < box.bottom - 0.5 &&
										r.bottom > box.top + 0.5 &&
										r.left < box.right - 0.5 &&
										r.right > box.left + 0.5
									);
								});
								return under.length;
							}),
						{ message: `${width} px, ${state}`, timeout: 3000 }
					)
					.toBe(0);
			}
		}
	});
});

test('Services en 1920 × 1080 : le nom passe avant la mesure, aucun n’est coupé', async ({
	page
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.goto('/?demo=1&desk=main');
	const names = page.locator('.board-area .line .name');
	await expect(names).toHaveCount(25);
	// Le seuil au-delà duquel l'application juge elle-même un texte coupé (`marquee`, `autoScroll`).
	const cut = () =>
		names.evaluateAll((all) =>
			all
				.filter(
					(el) => /** @type {HTMLElement} */ (el.firstElementChild).offsetWidth - el.clientWidth > 4
				)
				.map((el) => el.textContent)
		);
	await expect.poll(cut).toEqual([]);
	// La mesure reste là, à côté du nom.
	await expect(page.locator('.board-area .line', { hasText: 'Proxmox' })).toContainText('pve-01');
});

test.describe('POULS au toucher', () => {
	test.use({ hasTouch: true, viewport: { width: 768, height: 1024 } });

	test('infobulle d’une sonde : à la souris et au clavier, jamais après un appui', async ({
		page
	}) => {
		await page.goto('/?demo=1');
		const probe = page.locator('.dock [data-label]').first();
		const hud = page.locator('.hud');
		const card = page.locator('.dock [data-scene]');
		// Un appui avant que la page réponde ne compte pas : on recommence.
		await expect(async () => {
			if (!(await card.count())) await probe.tap();
			await expect(card).toBeVisible({ timeout: 500 });
		}).toPass();
		await expect(hud).toHaveCount(0);
		await page.setViewportSize({ width: 1024, height: 768 });
		await expect(card).toHaveCount(0);
		await expect(hud).toHaveCount(0);

		await expect(async () => {
			await page.mouse.move(0, 0);
			await probe.hover();
			await expect(hud).toBeVisible({ timeout: 500 });
		}).toPass();
		// À côté de sa sonde et entière, même près du haut de l'écran.
		const at = await probe.boundingBox();
		const box = await hud.boundingBox();
		if (!at || !box) throw new Error('sonde ou infobulle sans boîte');
		const wanted = Math.min(
			768 - box.height - 8,
			Math.max(8, at.y + at.height / 2 - box.height / 2)
		);
		expect(Math.abs(box.y - wanted)).toBeLessThan(2);
		expect(Math.abs(box.x - (at.x + at.width + 10))).toBeLessThan(2);
		// Ses coordonnées ne valent plus rien après une rotation.
		await page.setViewportSize({ width: 768, height: 1024 });
		await expect(hud).toHaveCount(0);
		await page.mouse.move(0, 0);

		await probe.focus();
		await page.keyboard.press('Tab');
		await page.keyboard.press('Shift+Tab');
		await expect(probe).toBeFocused();
		await expect(hud).toBeVisible();
	});
});
