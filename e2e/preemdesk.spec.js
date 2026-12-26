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
		await expect(page.locator('.bp-title')).toBeVisible();

		const fsBtn = page.getByRole('button', { name: /plein écran|fullscreen/i }).first();
		await fsBtn.click();
		const fsDialog = page.getByRole('dialog');
		await expect(fsDialog).toBeVisible();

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
});
