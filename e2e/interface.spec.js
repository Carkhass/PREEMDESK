import { expect, test } from '@playwright/test';

/** La démo, puis le serveur aux sources factices et ses faux services (`start-server.mjs`). */
const DEMO = Number(process.env.E2E_PORT || '4174');
const LIVE = `http://127.0.0.1:${DEMO + 1000}`;
const FAKE = `http://127.0.0.1:${DEMO + 2000}`;

test.skip(!!process.env.E2E_BASE_URL, 'demande les serveurs et les sources factices des tests');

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
});
