import { expect, test } from '@playwright/test';
import { PANEL_PRESETS } from '../src/lib/panels.js';

/** Le serveur de `live.spec.js`, dont on règle le fichier de config ; `?demo=1` y donne des données aux tuiles. */
const PORT = Number(process.env.E2E_PORT || '4174') + 1000;
const FAKE = `http://127.0.0.1:${PORT + 1000}`;

test.use({ baseURL: `http://127.0.0.1:${PORT}` });
test.skip(!!process.env.E2E_BASE_URL, 'demande le serveur et les sources factices des tests');

/** Un panel par format : la tuile essayée partout, comme dans un panel plein. @param {Record<string, unknown>} tile */
const everyFormat = (tile) =>
	PANEL_PRESETS.map(({ id, width, height, cols, rows, header }) => ({
		...{ id, name: id, width, height, cols, rows, header, alertFullscreen: false, shift: false },
		pages: [{ name: 'Essai', tiles: Array(cols * rows).fill(tile) }]
	}));

let original = '';
/** @param {import('@playwright/test').Page} page @param {any[]} panels @param {string} [locale] */
async function configure(page, panels, locale = 'fr-FR') {
	await page.request.put(`${FAKE}/config`, {
		data: `${original.replace('fr-FR', locale)}panels: ${JSON.stringify(panels)}\n`
	});
	await page.waitForTimeout(1000);
}
test.beforeEach(async ({ page }) => {
	original = await (await page.request.get(`${FAKE}/config`)).text();
	await page.emulateMedia({ reducedMotion: 'reduce' });
});
test.afterEach(async ({ page }) => {
	await page.request.put(`${FAKE}/config`, { data: original });
	await page.waitForTimeout(1000);
});

/**
 * Ce qui sort du cœur noir d'un anneau, ou s'y coupe : chaque ligne de texte, ses quatre coins.
 * @param {import('@playwright/test').Page} page @param {string} parts Les textes à vérifier.
 */
const outside = (page, parts) =>
	page.locator('.lcd-gauge').evaluateAll((gauges, parts) => {
		return gauges.flatMap((gauge) => {
			const ring = gauge.getBoundingClientRect();
			const [cx, cy] = [ring.x + ring.width / 2, ring.y + ring.height / 2];
			// Le bord intérieur de l'anneau : rayon 45,75, trait 8,5, sur une boîte de 100.
			const inner = ring.width * 0.415;
			return [...gauge.querySelectorAll(parts)].flatMap((el) => {
				const range = document.createRange();
				range.selectNodeContents(el);
				const far = Math.max(
					...[...range.getClientRects()].flatMap((r) =>
						// Une ligne porte de l'air au-dessus et au-dessous des lettres : un quart de sa hauteur.
						[r.top + r.height / 4, r.bottom - r.height / 4].flatMap((y) =>
							[r.left, r.right].map((x) => Math.hypot(x - cx, y - cy))
						)
					)
				);
				const cut = el.scrollWidth > el.clientWidth + 1;
				return far > inner || cut
					? [
							`${el.textContent} : ${Math.round(far)} / ${Math.round(inner)} px${cut ? ', coupé' : ''}`
						]
					: [];
			});
		});
	}, parts);

for (const locale of ['fr-FR', 'en-GB']) {
	test(`anneau DNS (${locale}) : le chiffre au centre, rien sur l’anneau, aux 7 formats`, async ({
		page
	}) => {
		const panels = everyFormat({ type: 'network', view: 'ring' });
		await configure(page, panels, locale);
		for (const { id, width, height } of panels) {
			await page.setViewportSize({ width, height });
			await page.goto(`/panel/${id}?demo=1`);
			await expect(page.locator('.lcd-gauge-val').first()).toHaveText('14%');
			await expect(page.locator('.lcd-gauge-lbl').first()).toHaveText(
				locale === 'fr-FR' ? 'bloquées' : 'blocked'
			);
			const all = '.lcd-gauge-val, .lcd-gauge-lbl, .lcd-gauge-det';
			expect(await outside(page, all), id).toEqual([]);
		}
	});
}
