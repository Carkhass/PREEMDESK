import { expect, test } from '@playwright/test';

/** Les services factices de `start-server.mjs` : faux PiKVM, agenda, et le fichier de config. */
const PORT = Number(process.env.E2E_PORT || '4174') + 1000;
const FAKE = `http://127.0.0.1:${PORT + 1000}`;
const PASSWORD = 'preemdesk-e2e-pass';

test.use({ baseURL: `http://127.0.0.1:${PORT}` });
test.skip(!!process.env.E2E_BASE_URL, 'demande le serveur et les sources factices des tests');

/**
 * Mode admin et session des réglages (`/api/admin`), ou la session seule.
 * @param {import('@playwright/test').Page} page @param {string} origin
 */
async function unlock(page, origin, path = '/api/admin') {
	const response = await page.request.post(path, {
		data: { password: PASSWORD },
		headers: { origin }
	});
	expect(response.ok()).toBe(true);
}

test.describe('carte KVM : une impulsion ATX se confirme', () => {
	/** Ce que la carte lit : le test change l'état sans attendre le cache du serveur. */
	let changes = /** @type {Record<string, any>} */ ({});
	/** @type {any[]} */
	let sent = [];

	test.beforeEach(async ({ page, baseURL }) => {
		changes = {};
		sent = [];
		await unlock(page, String(baseURL));
		await page.request.delete(`${FAKE}/pulses`);
		page.on('request', (request) => {
			if (request.url().endsWith('/api/hardware/atx')) sent.push(request.postDataJSON());
		});
		await page.route('**/api/widgets/kvm*', async (route) => {
			const response = await route.fetch();
			const widget = await response.json();
			for (const kvm of widget.data?.kvms ?? []) Object.assign(kvm, changes[kvm.id]);
			await route.fulfill({ response, json: widget });
		});
		await page.goto('/?desk=labo');
	});

	/** @param {import('@playwright/test').Page} page @param {string} name */
	const row = (page, name) => page.locator('.kvm', { hasText: name });
	const pulses = async (/** @type {import('@playwright/test').Page} */ page) =>
		(await page.request.get(`${FAKE}/pulses`)).json();
	/** Relève la carte tout de suite, avec cet état : au retour sur l'onglet, la page relit tout. */
	const read = async (
		/** @type {import('@playwright/test').Page} */ page,
		/** @type {any} */ state
	) => {
		changes['kvm-a'] = state;
		const done = page.waitForResponse('**/api/widgets/kvm*');
		await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
		await done;
	};
	/** Le temps de garde qui sépare CONFIRMER d'un double-clic. */
	const GUARD = 700;

	test('un clic arme sans rien envoyer, CONFIRMER envoie une seule fois', async ({ page }) => {
		const kvm = row(page, 'kvm-a');
		for (const [label, action, pulse] of [
			['ATX OFF', 'off', 'off'],
			['RESET', 'reset', 'reset_hard'],
			['ATX ON', 'on', 'on']
		]) {
			if (action === 'on') {
				await read(page, { atxPower: false });
				await expect(kvm.locator('.atx')).toHaveText('ATX OFF');
			}
			sent = [];
			await page.request.delete(`${FAKE}/pulses`);
			const button = kvm.getByRole('button', { name: label, exact: true });
			const before = await button.boundingBox();
			await button.click();
			await expect(kvm.getByText(`Envoyer ${label} à kvm-a ?`)).toBeVisible();
			// CONFIRMER a pris la place exacte du bouton cliqué.
			const confirm = kvm.getByRole('button', { name: 'CONFIRMER', exact: true });
			expect(await confirm.boundingBox()).toEqual(before);
			await page.waitForTimeout(GUARD);
			expect(sent).toEqual([]);

			await confirm.click();
			await expect(page.getByText(`ATX ${action.toUpperCase()} envoyé (kvm-a).`)).toBeVisible();
			expect(sent).toEqual([{ source: 'kvm-a', action }]);
			expect(await pulses(page)).toEqual([`kvm-a ${pulse}`]);
		}
	});

	test('ANNULER, Échap, un clic ailleurs, le délai et un double-clic n’envoient rien', async ({
		page
	}) => {
		const kvm = row(page, 'kvm-a');
		const reset = kvm.getByRole('button', { name: 'RESET', exact: true });
		const confirm = page.getByRole('button', { name: 'CONFIRMER', exact: true });

		await reset.click();
		await page.waitForTimeout(GUARD);
		await kvm.getByRole('button', { name: 'ANNULER', exact: true }).click();
		await expect(confirm).toHaveCount(0);

		await reset.focus();
		await page.keyboard.press('Enter');
		await expect(confirm).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(confirm).toHaveCount(0);
		await expect(reset).toBeFocused();

		// Entrée tenue enfoncée : le premier appui arme, les répétitions ne confirment pas.
		await page.keyboard.down('Enter');
		await page.waitForTimeout(GUARD);
		await page.keyboard.down('Enter');
		await page.keyboard.up('Enter');
		await expect(confirm).toHaveCount(1);
		await page.locator('.kvm', { hasText: 'kvm-b' }).click();
		await page
			.locator('header')
			.first()
			.click({ position: { x: 2, y: 2 } });
		await expect(confirm).toHaveCount(0);

		await reset.dblclick();
		await expect(confirm).toHaveCount(1);
		await expect(confirm).toHaveCount(0, { timeout: 6000 });
		await reset.click();
		await page.waitForTimeout(300);
		await confirm.click();
		await expect(confirm).toHaveCount(1);

		expect(sent).toEqual([]);
		expect(await pulses(page)).toEqual([]);
	});

	test('un seul ordre armé à la fois, figé, et qui tombe si le KVM passe hors ligne', async ({
		page
	}) => {
		const confirm = page.getByRole('button', { name: 'CONFIRMER', exact: true });
		const off = row(page, 'kvm-a').getByRole('button', { name: 'ATX OFF', exact: true });
		await row(page, 'kvm-b').getByRole('button', { name: 'RESET', exact: true }).click();
		await off.click();
		await expect(confirm).toHaveCount(1);
		await expect(page.getByText('Envoyer ATX OFF à kvm-a ?')).toBeVisible();

		await read(page, { atxPower: false });
		await expect(row(page, 'kvm-a').locator('.badges')).toContainText('ATX OFF');
		await page.waitForTimeout(GUARD);
		await confirm.click();
		await expect.poll(() => sent).toEqual([{ source: 'kvm-a', action: 'off' }]);

		await read(page, {});
		await off.click();
		await read(page, { online: false });
		await expect(row(page, 'kvm-a')).toContainText('HORS LIGNE');
		await expect(confirm).toHaveCount(0);
		expect(sent).toHaveLength(1);
	});

	test('un refus du KVM se lit comme un échec', async ({ page }) => {
		await page.request.put(`${FAKE}/kvm-b`, { data: { status: 401 } });
		await row(page, 'kvm-b').getByRole('button', { name: 'RESET', exact: true }).click();
		await page.waitForTimeout(GUARD);
		await page.getByRole('button', { name: 'CONFIRMER', exact: true }).click();
		await expect(page.getByRole('alert')).toHaveText('✕ Identifiants KVM refusés.');
		expect(await pulses(page)).toEqual(['kvm-b reset_hard']);
		await page.request.put(`${FAKE}/kvm-b`, { data: { status: 200 } });
	});
});
