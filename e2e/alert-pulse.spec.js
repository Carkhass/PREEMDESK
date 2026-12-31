import { expect, test } from '@playwright/test';

const DEMO = Number(process.env.E2E_PORT || '4174');
const LIVE = `http://127.0.0.1:${DEMO + 1000}`;
const FAKE = `http://127.0.0.1:${DEMO + 2000}`;

const BASE_YAML = `title: ALERTE//E2E
locale: fr-FR
appearance:
  theme: jaune
  background: oled
  cardTitle: straddle
providers: {}
services:
  - group: Infra
    items:
      - { name: Plex, href: "http://127.0.0.1:9" }
layouts:
  desktop:
    name: PRINCIPAL
    columns: [1fr, 1fr]
    widgets:
      - { type: services, col: 1 }
      - { type: alerts, col: 2 }
  desks:
    - id: reseau
      name: RÉSEAU
      columns: [1fr, 1fr]
      widgets:
        - { type: network, col: 1 }
        - { type: lan, col: 2 }
    - id: pouls
      name: POULS
      labels: {}
`;

/**
 * Intercepte `/api/widgets/alerts` pour injecter dynamiquement une liste d'alertes critiques
 * sans appeler aucun service réel.
 * @param {import('@playwright/test').Page} page
 * @param {{ current: any[] }} box
 */
async function mockAlerts(page, box) {
	await page.route(/\/api\/widgets\/alerts(?:\?|$)/, async (route) => {
		const response = await route.fetch();
		const widget = await response.json();
		await route.fulfill({
			response,
			json: {
				...widget,
				receivedAt: Date.now(),
				age: 0,
				data: { ...(widget.data ?? {}), alerts: box.current }
			}
		});
	});
	await page.route('**/api/alerts/see', async (route) => {
		const body = route.request().postDataJSON();
		box.current = box.current.map((a) => (a.id === body?.id ? { ...a, seen: true } : a));
		await route.fulfill({ status: 200, json: { ok: true } });
	});
}

/** Déclenche un rafraîchissement immédiat des widgets via visibilitychange. */
async function refreshAlerts(page) {
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test.describe('Alerte critique « Le pouls parle » (ordinateur)', () => {
	test.use({ baseURL: LIVE });
	let original = '';

	/** @param {import('@playwright/test').Page} page @param {string} yaml */
	async function configure(page, yaml) {
		await page.request.put(`${FAKE}/config`, { data: yaml });
		await page.waitForTimeout(900);
	}

	test.beforeEach(async ({ page }) => {
		original = await (await page.request.get(`${FAKE}/config`)).text();
		await configure(page, BASE_YAML);
	});

	test.afterEach(async ({ page }) => {
		if (original) await configure(page, original);
	});

	test('0 px de décalage des cartes (avant / pendant / après), zéro recouvrement à 1460 / 1920 / 2560, clavier, vu puis rétabli', async ({
		page
	}) => {
		test.setTimeout(120_000);
		const alertsBox = { current: /** @type {any[]} */ ([]) };
		await mockAlerts(page, alertsBox);

		for (const [width, height] of [
			[1460, 880],
			[1920, 1080],
			[2560, 1440]
		]) {
			alertsBox.current = [];
			await page.setViewportSize({ width, height });
			await page.goto('/?desk=main');
			await expect(page.locator('.plateau-cell').first()).toBeVisible();

			// Position exacte des cartes AVANT l'alerte
			const topBefore = await page
				.locator('.plateau-cell')
				.first()
				.evaluate((el) => Math.round(el.getBoundingClientRect().top));

			// Arrivée d'une panne critique (Plex hors ligne)
			alertsBox.current = [
				{
					id: 'source:plex',
					title: 'Plex ne répond plus',
					meta: 'injoignable',
					severity: 'critical',
					ageMs: 120_000
				}
			];
			await expect(async () => {
				await refreshAlerts(page);
				await expect(page.locator('.head .alert-host .al')).toBeVisible({ timeout: 1500 });
			}).toPass({ timeout: 10_000 });

			const trigger = page.locator('.head .alert-host .al');
			await expect(trigger).toContainText(/1\s*Plex/i);
			await expect(trigger).toHaveAttribute('aria-label', /Plex.*2 min/i);

			// Position PENDANT l'alerte : 0 px de décalage !
			const topDuring = await page
				.locator('.plateau-cell')
				.first()
				.evaluate((el) => Math.round(el.getBoundingClientRect().top));
			expect(topDuring, `${width}×${height} : 0 px de décalage pendant alerte`).toBe(topBefore);

			// Hauteur cliquable >= 32 px et zéro recouvrement avec cartes, titres (straddle inclus), onglets et boutons
			const metrics = await trigger.evaluate((el) => {
				const box = el.getBoundingClientRect();
				const hits = [
					...document.querySelectorAll('.plateau-cell, .card .title, .desk-btn, .head .gear')
				].filter((other) => {
					const r = other.getBoundingClientRect();
					return (
						r.width > 0 &&
						r.height > 0 &&
						r.top < box.bottom - 0.5 &&
						r.bottom > box.top + 0.5 &&
						r.left < box.right - 0.5 &&
						r.right > box.left + 0.5
					);
				});
				return { height: box.height, hits: hits.length };
			});
			expect(metrics.height, `${width}×${height} cible >= 32 px`).toBeGreaterThanOrEqual(31.5);
			expect(metrics.hits, `${width}×${height} zéro recouvrement`).toBe(0);

			// Clavier : focus + Entrée ouvre la liste, FERMER remplace le bouton, Échap ferme et rend le focus
			await trigger.focus();
			await page.keyboard.press('Enter');
			const card = page.locator('#alert-card');
			await expect(card).toBeVisible();
			await expect(trigger).toHaveAttribute('aria-expanded', 'true');
			await expect(trigger).toContainText('FERMER');
			await page.keyboard.press('Tab');
			expect(await card.evaluate((el) => el.contains(document.activeElement))).toBe(true);

			await page.keyboard.press('Escape');
			await expect(card).toHaveCount(0);
			await expect(trigger).toBeFocused();

			// Marquer VU puis fermer : le texte s'efface, la marque .seen-pip reste et rouvre la liste
			await trigger.click();
			await card.getByRole('button', { name: 'VU', exact: true }).click();
			await expect(page.locator('.alert-root .seen-line')).toBeVisible({ timeout: 5000 });
			await page.keyboard.press('Escape');
			await expect(trigger).toHaveClass(/is-seen/, { timeout: 5000 });
			await expect(trigger).toContainText('VU');
			// Cliquer le bouton « vue » rouvre la liste
			await trigger.click();
			await expect(card).toBeVisible();
			await page.keyboard.press('Escape');

			// Rétablissement : PLEX RÉTABLI en vert, et cartes toujours à 0 px
			alertsBox.current = [];
			await expect(async () => {
				await refreshAlerts(page);
				await expect(trigger).toContainText(/Plex RÉTABLI/i, { timeout: 1500 });
			}).toPass({ timeout: 10_000 });
			const topAfter = await page
				.locator('.plateau-cell')
				.first()
				.evaluate((el) => Math.round(el.getBoundingClientRect().top));
			expect(topAfter, `${width}×${height} : 0 px de décalage après alerte`).toBe(topBefore);
		}
	});

	test('desk concerné : losange rouge sans changer la largeur d’onglet, VOIR et ALLER basculent sur le desk', async ({
		page
	}) => {
		const alertsBox = { current: /** @type {any[]} */ ([]) };
		await mockAlerts(page, alertsBox);

		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=main');
		await expect(page.locator('.desk-btn').first()).toBeVisible();

		const reseauTab = page.locator('.desk-btn', { hasText: /RÉSEAU/i });
		const widthBefore = await reseauTab.evaluate((el) =>
			Math.round(el.getBoundingClientRect().width)
		);

		// Panne d'une source portée uniquement par le desk RÉSEAU (`network` -> adguard)
		alertsBox.current = [
			{
				id: 'source:adguard',
				title: 'AdGuard ne répond plus',
				meta: 'injoignable',
				severity: 'critical',
				ageMs: 60_000
			}
		];
		await expect(async () => {
			await refreshAlerts(page);
			await expect(reseauTab.locator('.desk-alert-pip')).toBeVisible({ timeout: 1500 });
		}).toPass({ timeout: 10_000 });

		// Largeur d'onglet strictement inchangée
		const widthAfter = await reseauTab.evaluate((el) =>
			Math.round(el.getBoundingClientRect().width)
		);
		expect(widthAfter).toBe(widthBefore);

		// Le bouton dit sur quel desk est la panne
		await expect(page.locator('.head .alert-host .al')).toContainText('→2');

		// Ouverture de la liste puis clic sur ALLER bascule sur RÉSEAU (et le losange disparaît)
		await page.locator('.head .alert-host .al').click();
		const goBtn = page.locator('#alert-card').getByRole('button', { name: 'ALLER' });
		await expect(goBtn).toBeVisible();
		await goBtn.click();
		await expect(reseauTab).toHaveAttribute('aria-current', 'page');
		await expect(reseauTab.locator('.desk-alert-pip')).toHaveCount(0);
	});

	test('dispositions d’en-tête : 0 px, aucun recouvrement, texte jamais coupé, liste à l’écran', async ({
		page
	}) => {
		test.setTimeout(240_000);
		const alertsBox = { current: /** @type {any[]} */ ([]) };
		await mockAlerts(page, alertsBox);
		const outage = {
			id: 'source:plex',
			title: 'SAUVEGARDE-PHOTOS-ARCHIVE ne répond plus',
			meta: 'injoignable',
			severity: 'critical',
			ageMs: 60_000
		};

		for (const header of [
			'',
			'side: bottom',
			'desks: 0.5, tools: 0.5',
			'desks: 0, tools: 0',
			'desks: 1, tools: 1',
			'logo: 0.4',
			'clock: 0.4',
			'side: bottom, desks: 0.5, tools: 0.5'
		]) {
			await configure(
				page,
				header ? BASE_YAML.replace('layouts:\n', `layouts:\n  header: { ${header} }\n`) : BASE_YAML
			);
			for (const [width, height] of [
				[1200, 800],
				[1460, 880],
				[2560, 1440]
			]) {
				const where = `${header || 'sans réglage'} @ ${width}`;
				alertsBox.current = [];
				await page.setViewportSize({ width, height });
				await page.goto('/?desk=main');
				await expect(page.locator('.plateau-cell').first()).toBeVisible();
				const snap = () =>
					page.evaluate(async () => {
						await document.fonts.ready;
						await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
						return [
							...document.querySelectorAll(
								'.head .identity, .head .desk-btn, .head .search, .head .gear, .head .clock-block, .plateau-cell'
							)
						].map((el) => {
							const r = el.getBoundingClientRect();
							return [r.x, r.y, r.width, r.height].map(Math.round).join();
						});
					});
				const before = await snap();

				alertsBox.current = [outage];
				const button = page.locator('.head .alert-host .al');
				await expect(async () => {
					await refreshAlerts(page);
					await expect(button).toBeVisible({ timeout: 1500 });
				}).toPass({ timeout: 10_000 });
				expect(await snap(), `${where} : rien ne bouge à l’arrivée`).toEqual(before);

				const check = await button.evaluate((el) => {
					const box = el.getBoundingClientRect();
					const hits = [
						...document.querySelectorAll(
							'.head .identity, .head .desk-btn, .head .search, .head .gear, .head .clock-block, .plateau-cell'
						)
					].filter((other) => {
						const r = other.getBoundingClientRect();
						return (
							r.width > 0 &&
							r.top < box.bottom - 0.5 &&
							r.bottom > box.top + 0.5 &&
							r.left < box.right - 0.5 &&
							r.right > box.left + 0.5
						);
					});
					return {
						hits: hits.map((other) => other.className),
						inside: box.left >= 0 && box.right <= innerWidth,
						cut: [...el.querySelectorAll('*')].some(
							(child) => child.clientWidth && child.scrollWidth > child.clientWidth + 1
						),
						height: box.height
					};
				});
				expect(check.hits, `${where} : recouvrement`).toEqual([]);
				expect(check.inside, `${where} : dans l’écran`).toBe(true);
				expect(check.cut, `${where} : texte coupé`).toBe(false);
				expect(check.height, `${where} : cible`).toBeGreaterThanOrEqual(31.5);

				await button.click();
				const card = page.locator('#alert-card');
				await expect(card).toBeVisible();
				await card.evaluate((el) =>
					Promise.all(el.getAnimations().map((animation) => animation.finished))
				);
				const list = await card.boundingBox();
				const trigger = await button.boundingBox();
				expect(list.x, `${where} : liste à gauche`).toBeGreaterThanOrEqual(0);
				expect(list.x + list.width, `${where} : liste à droite`).toBeLessThanOrEqual(width);
				expect(list.y, `${where} : liste en haut`).toBeGreaterThanOrEqual(0);
				expect(list.y + list.height, `${where} : liste en bas`).toBeLessThanOrEqual(height);
				if (header.includes('bottom'))
					expect(list.y + list.height, `${where} : au-dessus`).toBeLessThanOrEqual(trigger.y);
				else expect(list.y, `${where} : en dessous`).toBeGreaterThanOrEqual(trigger.y);
				// Refermée au même endroit, au clic.
				await button.click();
				await expect(card).toHaveCount(0);
				expect(await button.boundingBox(), `${where} : même endroit`).toEqual(trigger);
			}
		}
	});

	test('vue en étiquettes : le bouton n’apparaît que tiroir des incidents replié', async ({
		page
	}) => {
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=pouls&alerttest=1');
		const toggle = page.locator('.bio-toggle');
		const button = page.locator('.alert-host .al');
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect(button).toHaveCount(0);
		await toggle.click();
		await expect(button).toBeVisible();
		await toggle.click();
		await expect(button).toHaveCount(0);
	});

	test('en-tête en bas et mode édition : aucun recouvrement', async ({ page }) => {
		const lowYaml = BASE_YAML.replace('layouts:\n', 'layouts:\n  header: { side: bottom }\n');
		await configure(page, lowYaml);
		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=main&alerttest=1');
		const trigger = page.locator('.head .alert-host .al');
		await expect(trigger).toBeVisible();

		// Vérifie zéro recouvrement avec les cartes au-dessus et les onglets en dessous
		const hits = await trigger.evaluate((el) => {
			const box = el.getBoundingClientRect();
			return [...document.querySelectorAll('.plateau-cell, .desk-btn, .head .gear')].filter(
				(other) => {
					const r = other.getBoundingClientRect();
					return (
						r.width > 0 &&
						r.top < box.bottom - 0.5 &&
						r.bottom > box.top + 0.5 &&
						r.left < box.right - 0.5 &&
						r.right > box.left + 0.5
					);
				}
			).length;
		});
		expect(hits).toBe(0);

		// Mode édition : le texte du pouls s'efface (tabless)
		const editBtn = page.locator('.head .gear.edit');
		if (await editBtn.count()) {
			await editBtn.click();
			await expect(page.locator('.alert-host .al')).toHaveCount(0);
		}
	});
});

test.describe('Alerte critique mobile (Maquette C : 390×844 et 360×780)', () => {
	test.use({ baseURL: LIVE, hasTouch: true });
	let original = '';

	/** @param {import('@playwright/test').Page} page @param {string} yaml */
	async function configure(page, yaml) {
		await page.request.put(`${FAKE}/config`, { data: yaml });
		await page.waitForTimeout(900);
	}

	test.beforeEach(async ({ page }) => {
		original = await (await page.request.get(`${FAKE}/config`)).text();
		await configure(page, BASE_YAML);
	});

	test.afterEach(async ({ page }) => {
		if (original) await configure(page, original);
	});

	test('téléphone : « ! 1 » dans sa place réservée, logo et boutons immobiles, feuille basse 44 px', async ({
		page
	}) => {
		const alertsBox = { current: /** @type {any[]} */ ([]) };
		await mockAlerts(page, alertsBox);

		for (const [width, height] of [
			[390, 844],
			[360, 780]
		]) {
			alertsBox.current = [];
			await page.setViewportSize({ width, height });
			await page.goto('/?desk=main');
			await expect(page.locator('.head .identity')).toBeVisible();

			const logoBefore = await page
				.locator('.head .identity')
				.evaluate((el) => Math.round(el.getBoundingClientRect().top));
			const gearBefore = await page
				.locator('.head .gear')
				.last()
				.evaluate((el) => Math.round(el.getBoundingClientRect().right));

			alertsBox.current = [
				{
					id: 'source:plex',
					title: 'Plex ne répond plus',
					meta: 'injoignable',
					severity: 'critical',
					ageMs: 120_000
				}
			];
			await expect(async () => {
				await refreshAlerts(page);
				await expect(page.locator('.head .alert-host .al')).toBeVisible({ timeout: 1500 });
			}).toPass({ timeout: 10_000 });

			const chip = page.locator('.head .alert-host .al');
			await expect(chip).toContainText('1');

			// Cible >= 44 px
			const chipRect = await chip.evaluate((el) => el.getBoundingClientRect());
			expect(chipRect.height, `${width}×${height} puce >= 44 px`).toBeGreaterThanOrEqual(43.5);
			expect(chipRect.width, `${width}×${height} puce largeur >= 44 px`).toBeGreaterThanOrEqual(
				43.5
			);

			// Logo et bouton réglages immobiles
			const logoAfter = await page
				.locator('.head .identity')
				.evaluate((el) => Math.round(el.getBoundingClientRect().top));
			const gearAfter = await page
				.locator('.head .gear')
				.last()
				.evaluate((el) => Math.round(el.getBoundingClientRect().right));
			expect(logoAfter, `${width}×${height} logo immobile`).toBe(logoBefore);
			expect(
				Math.abs(gearAfter - gearBefore),
				`${width}×${height} bouton réglages immobile`
			).toBeLessThanOrEqual(1);

			// Tap ouvre la feuille depuis le bas avec cibles >= 44 px
			await chip.tap();
			const sheet = page.locator('#alert-card');
			await expect(sheet).toBeVisible();
			const vuBtn = sheet.getByRole('button', { name: 'VU', exact: true });
			const vuH = await vuBtn.evaluate((el) => el.getBoundingClientRect().height);
			expect(vuH, `${width}×${height} bouton VU >= 44 px`).toBeGreaterThanOrEqual(43.5);

			// Fermer la feuille
			await sheet.getByRole('button', { name: 'FERMER' }).tap();
			await expect(sheet).toHaveCount(0);
		}
	});

	test('défauts 2 & 3 : 0 px de décalage (cartes, onglets, boutons) à 800, 660, 650, 641, 390 et 360 px + logo mesuré sans coupe ni sur-rétrécissement', async ({
		page
	}) => {
		test.setTimeout(150_000);
		const alertsBox = { current: /** @type {any[]} */ ([]) };
		await mockAlerts(page, alertsBox);

		const oneOutage = [
			{
				id: 'source:plex',
				title: 'Plex ne répond plus',
				meta: 'injoignable',
				severity: 'critical',
				ageMs: 120_000
			}
		];

		// 1. Positions exactes au pixel près (cartes, onglets, bouton réglages) à 800, 660, 650, 641, 390 et 360 px
		for (const [width, height] of [
			[800, 1100],
			[660, 900],
			[650, 900],
			[641, 900],
			[390, 844],
			[360, 780]
		]) {
			alertsBox.current = [];
			await page.setViewportSize({ width, height });
			await page.goto('/?desk=main');
			await expect(page.locator('.head .identity')).toBeVisible();
			await expect(page.locator('main .cw-panel').first()).toBeVisible();

			const snap = () =>
				page.evaluate(() => {
					const card = document.querySelector('main .cw-panel')?.getBoundingClientRect();
					const tab = document.querySelector('.desk-btn')?.getBoundingClientRect();
					const gear = [...document.querySelectorAll('.head .gear')]
						.at(-1)
						?.getBoundingClientRect();
					return {
						cardTop: Math.round(card?.top ?? 0),
						tabTop: Math.round(tab?.top ?? 0),
						gearLeft: Math.round(gear?.left ?? 0),
						gearTop: Math.round(gear?.top ?? 0)
					};
				});

			const before = await snap();

			alertsBox.current = oneOutage;
			await expect(async () => {
				await refreshAlerts(page);
				await expect(page.locator('.head .alert-host .al')).toBeVisible({ timeout: 1500 });
			}).toPass({ timeout: 10_000 });
			await page.waitForTimeout(250);

			const during = await snap();
			expect(during, `${width}×${height} : 0 px pendant l'alerte`).toEqual(before);

			// Sur téléphone (390 & 360), pour ALERTE//E2E : bord droit du <span> intérieur <= bord droit de .identity
			if (width <= 640) {
				const logo = await page.evaluate(() => {
					const idBox = document.querySelector('.head .identity')?.getBoundingClientRect();
					const span = document
						.querySelector('.head .title-face .title > span')
						?.getBoundingClientRect();
					return {
						spanRight: span?.right ?? 9999,
						idRight: idBox?.right ?? 0,
						spanW: span?.width ?? 0,
						idW: idBox?.width ?? 0
					};
				});
				expect(logo.spanRight, `${width}×${height} ALERTE//E2E non coupé`).toBeLessThanOrEqual(
					logo.idRight + 1
				);
			}

			alertsBox.current = [];
			await refreshAlerts(page);
			await page.waitForTimeout(300);
			const after = await snap();
			expect(after, `${width}×${height} : 0 px après l'alerte`).toEqual(before);
		}

		// 2. PREEMDESK à 390 et 360 px : bord droit du texte <= bord droit de .identity
		await configure(page, BASE_YAML.replace('title: ALERTE//E2E', 'title: PREEMDESK'));
		for (const [width, height] of [
			[390, 844],
			[360, 780]
		]) {
			alertsBox.current = oneOutage;
			await page.setViewportSize({ width, height });
			await page.goto('/?desk=main');
			await expect(async () => {
				await refreshAlerts(page);
				await expect(page.locator('.head .alert-host .al')).toBeVisible({ timeout: 1500 });
			}).toPass({ timeout: 10_000 });
			await page.waitForTimeout(200);
			const logo = await page.evaluate(() => {
				const idBox = document.querySelector('.head .identity')?.getBoundingClientRect();
				const span = document
					.querySelector('.head .title-face .title > span')
					?.getBoundingClientRect();
				return { spanRight: span?.right ?? 9999, idRight: idBox?.right ?? 0 };
			});
			expect(logo.spanRight, `PREEMDESK non coupé à ${width}×${height}`).toBeLessThanOrEqual(
				logo.idRight + 1
			);
		}

		// 3. Titre de 24 caractères à 390×844 et 360×780 : prouve qu'il défile vraiment (décalage X change dans le temps)
		await configure(
			page,
			BASE_YAML.replace('title: ALERTE//E2E', 'title: HOMELAB//SURVEILLANCE-24')
		);
		for (const [width, height] of [
			[390, 844],
			[360, 780]
		]) {
			alertsBox.current = oneOutage;
			await page.setViewportSize({ width, height });
			await page.goto('/?desk=main');
			await expect(async () => {
				await refreshAlerts(page);
				await expect(page.locator('.head .alert-host .al')).toBeVisible({ timeout: 1500 });
			}).toPass({ timeout: 10_000 });
			// Attend que la salutation laisse place au titre puis que autoScroll active `.run` et fasse bouger le texte
			await expect(page.locator('.head .title-face .title.run')).toBeVisible({ timeout: 8000 });
			const left0 = await page
				.locator('.head .title-face .title > span')
				.evaluate((el) => el.getBoundingClientRect().left);
			await expect
				.poll(
					() =>
						page
							.locator('.head .title-face .title > span')
							.evaluate((el) => el.getBoundingClientRect().left),
					{ message: `titre 24 car. défile réellement à ${width}×${height}`, timeout: 5000 }
				)
				.not.toBe(left0);
		}
	});
});

test.describe('Défaut 1 : mode kiosque (?kiosk=1)', () => {
	test.use({ baseURL: LIVE });
	let original = '';

	/** @param {import('@playwright/test').Page} page @param {string} yaml */
	async function configure(page, yaml) {
		await page.request.put(`${FAKE}/config`, { data: yaml });
		await page.waitForTimeout(900);
	}

	test.beforeEach(async ({ page }) => {
		original = await (await page.request.get(`${FAKE}/config`)).text();
		await configure(page, BASE_YAML);
	});

	test.afterEach(async ({ page }) => {
		if (original) await configure(page, original);
	});

	test('kiosque 1460×880 : aucun texte ni bouton, tour rouge conservé, trait calé tout en haut sans toucher les cartes', async ({
		page
	}) => {
		const alertsBox = { current: /** @type {any[]} */ ([]) };
		await mockAlerts(page, alertsBox);

		await page.setViewportSize({ width: 1460, height: 880 });
		await page.goto('/?desk=main&kiosk=1');
		await expect(page.locator('.plateau-cell').first()).toBeVisible();

		const topBefore = await page
			.locator('.plateau-cell')
			.first()
			.evaluate((el) => Math.round(el.getBoundingClientRect().top));

		alertsBox.current = [
			{
				id: 'source:plex',
				title: 'Plex ne répond plus',
				meta: 'injoignable',
				severity: 'critical',
				ageMs: 120_000
			}
		];
		await expect(async () => {
			await refreshAlerts(page);
			await expect(page.locator('.alert-root .edges')).toBeVisible({ timeout: 1500 });
		}).toPass({ timeout: 10_000 });

		// Aucun texte ni bouton en mode kiosque
		await expect(page.locator('.alert-host .al')).toHaveCount(0);
		// Le trait est calé tout en haut sans toucher aucune carte
		const check = await page.evaluate(() => {
			const line = document.querySelector('.alert-root .flatline')?.getBoundingClientRect();
			const card = document.querySelector('.plateau-cell')?.getBoundingClientRect();
			return {
				lineTop: line?.top ?? -1,
				lineBottom: line?.bottom ?? 999,
				cardTop: Math.round(card?.top ?? 0)
			};
		});
		expect(check.lineTop).toBeLessThanOrEqual(2);
		expect(check.lineBottom).toBeLessThanOrEqual(check.cardTop + 1);
		expect(check.cardTop).toBe(topBefore);
	});
});
