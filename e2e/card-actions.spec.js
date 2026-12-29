import { expect, test } from '@playwright/test';

/** Le bouton enfoncé d'un en-tête de carte se reconnaît dans chaque style de titre, survolé ou non, dans chaque thème. */
const STYLES = ['classic', 'placed', 'straddle', 'engraved', 'tab'];
const THEMES = ['jaune', 'cyan', 'rose', 'signature', 'synthwave'];

for (const style of STYLES)
	test(`bouton à état, titre ${style} : l’actif se distingue et reste lisible`, async ({
		page
	}) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: 1920, height: 1080 });
		for (const theme of THEMES) {
			await page.goto(`/?demo=1&desk=reseau&background=oled&theme=${theme}&cardTitle=${style}`);
			const on = page.getByRole('button', { name: '3D ISO', exact: true });
			const off = page.getByRole('button', { name: 'PLAN 2D', exact: true });
			await expect(on).toHaveAttribute('aria-pressed', 'true');
			/** Couleurs calculées, et contraste du texte sur son fond posé sur une carte. @param {import('@playwright/test').Locator} button */
			const look = (button) =>
				button.evaluate((el) => {
					const css = getComputedStyle(el);
					const ctx = /** @type {CanvasRenderingContext2D} */ (
						Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext(
							'2d'
						)
					);
					/** @param {string[]} layers */
					const paint = (...layers) => {
						for (const color of layers) {
							ctx.fillStyle = color;
							ctx.fillRect(0, 0, 1, 1);
						}
						const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => {
							const c = v / 255;
							return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
						});
						return 0.2126 * r + 0.7152 * g + 0.0722 * b;
					};
					const back = paint('#151515', css.backgroundColor);
					const ink = paint(css.color);
					return {
						seen: [css.color, css.backgroundColor, css.backgroundImage, css.boxShadow].join(' '),
						contrast: (Math.max(back, ink) + 0.05) / (Math.min(back, ink) + 0.05)
					};
				});
			for (const state of ['repos', 'survol']) {
				/** @param {import('@playwright/test').Locator} button */
				const at = async (button) => {
					if (state === 'survol') await button.hover();
					else await page.mouse.move(960, 1070);
					// La couleur change en 0,12 s.
					await button.evaluate((el) =>
						Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {})))
					);
					return look(button);
				};
				const active = await at(on);
				expect(active.seen, `${theme}, ${state}`).not.toBe((await at(off)).seen);
				expect(active.contrast, `${theme}, ${state}`).toBeGreaterThanOrEqual(4.5);
			}
		}
	});
