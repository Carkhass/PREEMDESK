import { expect, test } from '@playwright/test';
import { PANEL_PRESETS } from '../src/lib/panels.js';
import { THEMES } from '../src/lib/theme/themes.js';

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

	test(`anneau Stockage (${locale}) : le détail entier dans l’anneau, aux 7 formats`, async ({
		page
	}) => {
		const panels = everyFormat({ type: 'storage', view: 'ring' });
		await configure(page, panels, locale);
		for (const { id, width, height } of panels) {
			await page.setViewportSize({ width, height });
			await page.goto(`/panel/${id}?demo=1`);
			await expect(page.locator('.lcd-gauge-det').first()).toContainText('27');
			expect(await outside(page, '.lcd-gauge-val, .lcd-gauge-det'), id).toEqual([]);
			// La démo n'a pas de « 286 Go / 512 Go », la forme la plus courante.
			await page
				.locator('.lcd-gauge-det')
				.evaluateAll((all) => all.forEach((el) => (el.textContent = '286.5 Go / 512 Go')));
			expect(await outside(page, '.lcd-gauge-val, .lcd-gauge-det'), id).toEqual([]);
		}
	});

	test(`anneau Stockage (${locale}) : les noms de volumes en entier, hors de l’anneau, aux 7 formats`, async ({
		page
	}) => {
		test.setTimeout(60_000);
		const panels = everyFormat({ type: 'storage', view: 'ring' });
		await configure(page, panels, locale);
		const long = { host: 'proxmox-garage', name: 'sauvegardes-photos-famille', pct: 91 };
		const lvm = { host: 'nas-01', name: 'local-lvm · NVMe', pct: 58, value: '58 % · usure 27 %' };
		const cases = [
			{ hosts: [{}, {}], volumes: [long, lvm] },
			{ volumes: [lvm, { name: 'NAS-01 · array', pct: 66, value: '14.5 / 22 To' }] },
			{ hosts: [{}, {}], volumes: [{ ...long, value: '286.5 Go / 512 Go' }] }
		];
		let data = cases[0];
		await page.route('**/api/widgets/storage', (route) =>
			route.fulfill({ json: { status: 'ok', data } })
		);
		await page.clock.install();
		for (const { id, width, height } of panels) {
			await page.setViewportSize({ width, height });
			await page.goto(`/panel/${id}`);
			for (data of cases) {
				const names = data.volumes.map(({ host, name }) =>
					data.hosts ? `${host} · ${name}` : name
				);
				await expect(async () => {
					await page.clock.fastForward(61_000);
					for (const name of names)
						await expect(page.getByText(name, { exact: true }).first()).toBeVisible({
							timeout: 300
						});
				}).toPass();
				for (const name of names) {
					const wrong = await page.getByText(name, { exact: true }).evaluateAll((all) =>
						all.flatMap((el) => {
							const range = document.createRange();
							range.selectNodeContents(el);
							const text = range.getBoundingClientRect();
							const tile = /** @type {Element} */ (el.closest('article')).getBoundingClientRect();
							const foot = el.closest('article')?.querySelector('footer')?.getBoundingClientRect();
							const onRing = [...document.querySelectorAll('.lcd-gauge')].some((gauge) => {
								const r = gauge.getBoundingClientRect();
								return (
									text.left < r.right &&
									text.right > r.left &&
									text.top < r.bottom - 1 &&
									text.bottom > r.top + 1
								);
							});
							const out =
								text.left < tile.left ||
								text.right > tile.right ||
								text.bottom > (foot?.top ?? tile.bottom) + 1;
							const cut = el.scrollWidth > el.clientWidth + 1;
							return onRing || out || cut ? [{ onRing, out, cut }] : [];
						})
					);
					expect(wrong, `${id}, ${name}`).toEqual([]);
				}
				expect(await outside(page, '.lcd-gauge-val, .lcd-gauge-det'), id).toEqual([]);
			}
		}
	});
}

/** Le thème dont une courbe porte l'accent, d'après sa couleur la plus présente. @param {import('@playwright/test').Page} page */
async function themeOfCurve(page) {
	const rgb = await page.locator('.nc-plot canvas, .ridges canvas').evaluate((node) => {
		const canvas = /** @type {HTMLCanvasElement} */ (node);
		const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
		const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
		/** @type {Map<string, number>} */
		const seen = new Map();
		for (let i = 0; i < data.length; i += 4) {
			const [r, g, b, a] = data.subarray(i, i + 4);
			// Ni les bords adoucis, ni les noms des cœurs, en gris.
			if (a < 200 || Math.max(r, g, b) - Math.min(r, g, b) < 60) continue;
			seen.set(`${r},${g},${b}`, (seen.get(`${r},${g},${b}`) ?? 0) + 1);
		}
		return [...seen].sort((a, b) => b[1] - a[1])[0]?.[0];
	});
	if (!rgb) return 'rien de tracé';
	const found = rgb.split(',').map(Number);
	const far = (/** @type {string} */ acc) =>
		Math.hypot(...found.map((v, i) => v - parseInt(acc.slice(1 + i * 2, 3 + i * 2), 16)));
	return Object.entries(THEMES).sort(([, a], [, b]) => far(a.acc) - far(b.acc))[0][0];
}
/** Où vont les lignes de crête, d'après leurs pixels colorés. @param {import('@playwright/test').Page} page */
const extent = (page) =>
	page.locator('.ridges canvas').evaluate((node) => {
		const canvas = /** @type {HTMLCanvasElement} */ (node);
		const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
		const { data, width } = context.getImageData(0, 0, canvas.width, canvas.height);
		const xs = [];
		for (let i = 0; i < data.length; i += 4)
			if (
				data[i + 3] > 60 &&
				Math.max(...data.subarray(i, i + 3)) - Math.min(...data.subarray(i, i + 3)) > 60
			)
				xs.push((i / 4) % width);
		if (!xs.length) return 'rien de tracé';
		const [from, to] = [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b))];
		return { wide: to - from > width / 2, atRight: from > width * 0.9 };
	});
/** @param {string} id @param {string} cpu @param {string} [theme] */
const curve = (id, cpu, theme) => ({
	...{ id, name: id, theme, width: 400, height: 400, cols: 1, rows: 1, alertFullscreen: false },
	pages: [{ name: 'Essai', tiles: [{ type: 'node', cpu }] }]
});
/** Change de thème sous une courbe déjà tracée. @param {import('@playwright/test').Page} page */
async function switchLive(page) {
	for (const [theme, { acc }] of Object.entries(THEMES)) {
		await page.evaluate((acc) => document.documentElement.style.setProperty('--acc', acc), acc);
		await expect.poll(() => themeOfCurve(page)).toBe(theme);
	}
}

for (const reducedMotion of /** @type {const} */ (['reduce', 'no-preference'])) {
	const way = reducedMotion === 'reduce' ? 'image figée' : 'animée';

	test(`oscilloscope du CPU, ${way} : la couleur du thème, du panel, de l’application et en direct`, async ({
		page
	}) => {
		await page.emulateMedia({ reducedMotion });
		await page.setViewportSize({ width: 400, height: 400 });
		const own = Object.keys(THEMES).map((theme) => curve(theme, 'scope', theme));
		await configure(page, [curve('global', 'scope'), ...own]);
		for (const theme of Object.keys(THEMES))
			for (const url of [`/panel/${theme}?demo=1`, `/panel/global?demo=1&theme=${theme}`]) {
				await page.goto(url);
				await expect.poll(() => themeOfCurve(page), { message: url }).toBe(theme);
			}
		await switchLive(page);

		// L'aperçu du Studio suit le thème choisi.
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto('/panels');
		await page.getByRole('button', { name: 'DONNÉES RÉELLES' }).click();
		for (const theme of Object.keys(THEMES)) {
			await page.getByLabel('Thème').selectOption(theme);
			await expect.poll(() => themeOfCurve(page), { message: `Studio, ${theme}` }).toBe(theme);
		}
	});

	test(`lignes de crête du CPU, ${way} : la couleur du thème, puis en direct`, async ({ page }) => {
		await page.emulateMedia({ reducedMotion });
		await page.setViewportSize({ width: 400, height: 400 });
		await configure(page, [curve('cretes', 'ridges', 'signature')]);
		test.setTimeout(60_000);
		// Deux relevés au moins, pour des lignes et non des points.
		let n = 0;
		await page.route('**/api/widgets/node', (route) =>
			route.fulfill({
				json: { status: 'ok', data: { cpu: 40, ram: 50, cores: [20 + ++n * 10, 30] } }
			})
		);
		await page.goto('/panel/cretes');
		await expect.poll(() => n, { timeout: 25_000 }).toBeGreaterThan(1);
		await expect.poll(() => themeOfCurve(page)).toBe('signature');
		await switchLive(page);
	});

	test(`lignes de crête du CPU, ${way} : tracées dès le premier relevé, panel et carte`, async ({
		page
	}) => {
		await page.emulateMedia({ reducedMotion });
		await page.setViewportSize({ width: 400, height: 400 });
		test.setTimeout(60_000);
		await configure(page, [curve('cretes', 'ridges', 'cyan')]);
		// Les relevés que le serveur a gardés, sans attendre le suivant.
		await page.goto('/panel/cretes?demo=1');
		await expect.poll(() => extent(page), { timeout: 2000 }).toMatchObject({ wide: true });

		// Sans eux, un seul relevé : un point au bord droit, et rien à sa gauche.
		let n = 0;
		await page.route('**/api/widgets/node*', (route) =>
			++n > 1
				? route.abort()
				: route.fulfill({ json: { status: 'ok', data: { cpu: 40, ram: 50, cores: [30, 60] } } })
		);
		const point = { wide: false, atRight: true };
		await page.goto('/panel/cretes');
		await expect.poll(() => extent(page), { timeout: 15_000 }).toMatchObject(point);

		// La carte du tableau de bord : une source muette, pour qu'elle demande ses relevés.
		await page.request.put(`${FAKE}/config`, {
			data: original
				.replace('type: kvm', 'type: node, options: { cpu: ridges }')
				.replace(
					'providers:',
					'providers:\n  proxmox: { url: "http://127.0.0.1:9", token: "a@pam!b=c", node: pve }'
				)
		});
		await page.waitForTimeout(1000);
		n = 0;
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto('/?desk=labo');
		await expect.poll(() => extent(page), { timeout: 15_000 }).toMatchObject(point);
	});
}
