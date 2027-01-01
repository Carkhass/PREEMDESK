import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { LOGOS } from '../src/lib/widgets/services/logos.js';
import { fetchMockWidgets } from '../src/lib/providers/mock.js';
import { MARK, markedHomelab, markedLan } from '../tests/fixtures/homelab.js';

/** Le Plan 2D et les exports, sur un homelab factice dont chaque champ libre porte un repère unique. */
const CONFIG = `title: E2E//PLAN
locale: fr-FR
providers:
  freebox: { url: http://127.0.0.1:9, key: factice }
services:
  - group: Test
    items:
      - { name: Exemple, href: http://127.0.0.1:9 }
layouts:
  desktop:
    plateau: { cols: 78, rows: 39 }
    widgets:
      - { type: topology, x: 0, y: 0, w: 52, h: 39 }
      - { type: lan, x: 52, y: 0, w: 26, h: 39 }
  desks:
    - id: petit
      name: PETIT
      plateau: { cols: 78, rows: 39 }
      widgets:
        - { type: topology, x: 0, y: 0, w: 26, h: 26 }
    - id: geste
      name: GESTE
      plateau: { cols: 78, rows: 39 }
      widgets:
        - { type: topology, x: 0, y: 0, w: 42, h: 26 }
        - { type: git, x: 42, y: 0, w: 36, h: 26 }
        - { type: uptime, x: 0, y: 26, w: 30, h: 8 }
`;

/** @type {import('node:child_process').ChildProcess} */
let server;
let dir = '';
let base = '';

test.beforeAll(async () => {
	const port = await new Promise((resolve) => {
		const probe = createServer().listen(0, '127.0.0.1', () => {
			const { port } = /** @type {import('node:net').AddressInfo} */ (probe.address());
			probe.close(() => resolve(port));
		});
	});
	base = `http://127.0.0.1:${port}`;
	dir = mkdtempSync(join(tmpdir(), 'preemdesk-e2e-plan-'));
	writeFileSync(join(dir, 'preemdesk.yaml'), CONFIG);
	writeFileSync(join(dir, '.env'), '');
	server = spawn(process.execPath, ['server.js'], {
		stdio: 'ignore',
		env: {
			...process.env,
			HOST: '127.0.0.1',
			PORT: String(port),
			ORIGIN: base,
			PREEMDESK_CONFIG: join(dir, 'preemdesk.yaml'),
			PREEMDESK_ENV: join(dir, '.env')
		}
	});
	await expect
		.poll(
			() =>
				fetch(`${base}/api/health`).then(
					(r) => r.ok,
					() => false
				),
			{ timeout: 25_000 }
		)
		.toBe(true);
});

test.afterAll(async () => {
	if (server && server.exitCode === null) {
		const closed = new Promise((resolve) => server.once('exit', resolve));
		server.kill('SIGKILL');
		await closed;
	}
	rmSync(dir, { recursive: true, force: true });
});

const { data: homelab, ips } = markedHomelab();
const lan = markedLan();

/** @param {import('@playwright/test').Page} page @param {{ desk?: string, mode?: '2d' | '3d', data?: any, until?: string, theme?: string }} [view] */
async function open(
	page,
	{ desk = 'main', mode = '2d', data = homelab, until = 'topology', theme = 'jaune' } = {}
) {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.addInitScript((m) => localStorage.setItem('preemdesk.topology.mode', m), mode);
	for (const [type, value] of [
		['topology', data],
		['lan', lan]
	])
		await page.route(`**/api/widgets/${type}*`, (route) =>
			route.fulfill({ json: { status: 'ok', data: value } })
		);
	await page.goto(`${base}/?desk=${desk}&theme=${theme}`);
	// Les données factices arrivent au relevé suivant : revenir sur la page en demande un tout de suite.
	const last =
		until === 'lan'
			? page.locator('.lan [aria-label*="zq5"]').first()
			: page.locator('.target', { hasText: new RegExp(data.nodes.at(-1).name, 'i') }).first();
	await expect
		.poll(async () => {
			await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
			await page.waitForTimeout(300);
			return last.count();
		})
		.toBe(1);
	await page.evaluate(() => document.fonts.ready);
}

/**
 * Les textes du plan coupés par leur case, recouverts par un autre, ou sortis de la feuille, mesurés à l'écran.
 * @param {import('@playwright/test').Page} page
 */
const badTexts = (page) =>
	page.evaluate(() => {
		const svg = /** @type {SVGElement} */ (document.querySelector('.bp-svg'));
		const sheet = svg.getBoundingClientRect();
		const texts = [...svg.querySelectorAll('text')]
			.filter((el) => el.textContent?.trim())
			.map((el) => ({
				text: el.textContent,
				r: el.getBoundingClientRect(),
				tile: el.closest('[data-tile]')?.querySelector('path, rect')?.getBoundingClientRect()
			}));
		/** @type {string[]} */
		const bad = [];
		texts.forEach(({ text, r, tile }, i) => {
			const box = tile ?? sheet;
			if (r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 2)
				bad.push(`coupé : ${text}`);
			for (const other of texts.slice(i + 1)) {
				const x = Math.min(r.right, other.r.right) - Math.max(r.left, other.r.left);
				const y = Math.min(r.bottom, other.r.bottom) - Math.max(r.top, other.r.top);
				// Deux lignes voisines partagent un peu de leur interligne, jamais de leurs lettres.
				if (x > 1 && y > r.height * 0.45) bad.push(`${text} sur ${other.text}`);
			}
		});
		return { count: texts.length, bad };
	});

test('plan 2D : aucun texte coupé ni recouvert, sur la carte et en plein écran', async ({
	page
}) => {
	for (const [width, height] of [
		[1920, 1080],
		[1366, 768],
		[390, 844]
	]) {
		await page.setViewportSize({ width, height });
		await open(page);
		const card = await badTexts(page);
		expect(card.count).toBeGreaterThan(4);
		expect(card.bad, `carte, ${width} px`).toEqual([]);
	}
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page
		.getByRole('button', { name: /plein écran/i })
		.first()
		.click();
	await expect(page.locator('.fs-frame .bp-title')).toBeVisible();
	const full = await badTexts(page);
	expect(full.count).toBeGreaterThan(30);
	expect(full.bad).toEqual([]);
});

test('plan 2D : un socle porte sa couleur dans chaque thème, une tuile non, une panne est rouge, marquée et nommée', async ({
	page
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	const broken = structuredClone(homelab);
	const guest = broken.nodes.find((/** @type {any} */ n) => n.kind === 'guest');
	const host = broken.nodes.findLast((/** @type {any} */ n) => n.kind === 'host');
	const nas = broken.nodes.find((/** @type {any} */ n) => n.kind === 'nas');
	for (const n of [guest, host, nas]) n.state = 'down';

	for (const [data, theme] of [
		[homelab, 'jaune'],
		[homelab, 'cyan'],
		[homelab, 'rose'],
		[homelab, 'signature'],
		[broken, 'synthwave']
	]) {
		await open(page, { data, theme });
		await page
			.getByRole('button', { name: /plein écran/i })
			.first()
			.click();
		const svg = page.locator('.fs-frame .bp-svg');
		await expect(page.locator('.fs-frame .bp-title')).toBeVisible();
		const boxes = await svg.evaluate((svg) => {
			const pen = /** @type {CanvasRenderingContext2D} */ (
				document.createElement('canvas').getContext('2d', { willReadFrequently: true })
			);
			/** @param {string} color */
			const rgba = (color) => {
				pen.clearRect(0, 0, 1, 1);
				pen.fillStyle = color;
				pen.fillRect(0, 0, 1, 1);
				return [...pen.getImageData(0, 0, 1, 1).data];
			};
			return [...svg.querySelectorAll('[data-block], [data-panel], [data-tile]')]
				.map((el) => ({ el, style: getComputedStyle(el) }))
				.filter(({ style }) => style.stroke !== 'none')
				.map(({ el, style }) => ({
					socket: !el.matches('[data-tile]'),
					fill: rgba(style.fill),
					frame: rgba(style.stroke)
				}));
		});
		const isRed = (/** @type {{ frame: number[] }} */ b) => b.frame.join() === '255,26,26,255';
		const sockets = boxes.filter((b) => b.socket);
		expect(sockets.length).toBeGreaterThan(3);
		// Hôtes, stockage, réseau local : au moins deux couleurs, aucune grise.
		expect(new Set(sockets.map((b) => b.frame.join())).size).toBeGreaterThan(1);
		for (const { frame } of sockets)
			expect(Math.max(...frame.slice(0, 3)) - Math.min(...frame.slice(0, 3))).toBeGreaterThan(40);
		expect(boxes.filter((b) => isRed(b) && b.socket)).toHaveLength(data === broken ? 2 : 0);
		expect(boxes.filter((b) => isRed(b) && !b.socket)).toHaveLength(data === broken ? 1 : 0);
		for (const box of boxes) {
			expect(box.fill[3], 'opaque').toBe(255);
			if (isRed(box)) continue;
			if (box.socket)
				[10, 12, 17].forEach((dark, i) => {
					const wanted = dark * 0.9 + box.frame[i] * 0.1;
					expect(Math.abs(box.fill[i] - wanted), JSON.stringify(box)).toBeLessThan(3);
				});
			for (const [r, , b] of box.socket ? [] : [box.fill, box.frame])
				expect(Math.abs(b - r)).toBeLessThan(20);
		}
		// Le conteneur tombé : rouge, et son nom écrit.
		await expect(svg.locator('.bp-mark rect[stroke="var(--color-red)"]')).toHaveCount(1);
		await expect(
			svg.locator('text', { hasText: `1 en panne : ${homelab.containers[1].name}` })
		).toHaveCount(1);
	}
});

test('plan 2D : un logo dit son nom au survol et au clavier', async ({ page }) => {
	await page.setViewportSize({ width: 2560, height: 1440 });
	await open(page);
	const [first, second] = homelab.containers;
	const tip = page.locator('.bp-tag:has([data-tip])');
	const marks = page.locator('.bp-mark');
	await expect(marks).toHaveCount(homelab.containers.length);
	await marks.first().hover();
	await expect(tip).toHaveText(`${first.name} · en ligne`);
	await page.mouse.move(0, 0);
	await expect(tip).toHaveCount(0);
	// Un seul arrêt de la touche Tab, puis les flèches.
	await expect(page.locator('.bp-mark[tabindex="0"]')).toHaveCount(1);
	await marks.first().focus();
	await page.keyboard.press('ArrowRight');
	await expect(marks.nth(1)).toBeFocused();
	await expect(tip).toHaveText(`${second.name} · en panne`);
	await expect(marks.nth(1)).toHaveAccessibleName(`${second.name}, EN PANNE`);
});

test('plan 2D : molette sous le pointeur, glisser, taille d’origine, clavier', async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	await open(page);
	await page
		.getByRole('button', { name: /plein écran/i })
		.first()
		.click();
	const frame = page.locator('.fs-frame');
	const guest = homelab.nodes.find((/** @type {any} */ n) => n.kind === 'guest');
	const tile = frame.locator(`.bp-node[data-id="${guest.id}"]`);
	const box = async () =>
		/** @type {{x:number,y:number,width:number,height:number}} */ (await tile.boundingBox());
	const start = await box();
	const at = { x: start.x + 20, y: start.y + 20 };
	await page.mouse.move(at.x, at.y);
	await page.mouse.wheel(0, -400);
	await expect.poll(async () => (await box()).width).toBeGreaterThan(start.width * 1.1);
	const zoomed = await box();
	// Le point sous le pointeur n'a pas bougé.
	expect(Math.abs((at.x - zoomed.x) / zoomed.width - 20 / start.width)).toBeLessThan(0.02);

	await page.mouse.down();
	await page.mouse.move(at.x + 90, at.y + 60, { steps: 5 });
	await page.mouse.up();
	await expect.poll(async () => Math.round((await box()).x - zoomed.x)).toBe(90);
	await expect(tile).toHaveAttribute('aria-pressed', 'false');

	await frame.locator('.bp-controls button', { hasText: '%' }).click();
	await expect.poll(async () => Math.round((await box()).x)).toBe(Math.round(start.x));

	await tile.focus();
	await page.keyboard.press('Enter');
	await expect(tile).toHaveAttribute('aria-pressed', 'true');
	await expect(frame.locator('[data-trace]')).toHaveCount(1);
	// Échap relâche d'abord, ferme ensuite.
	await page.keyboard.press('Escape');
	await expect(tile).toHaveAttribute('aria-pressed', 'false');
	await expect(frame).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(frame).toHaveCount(0);
});

test('plan 2D : un bouton relâché hors du plan ne laisse pas le plan suivre le survol', async ({
	page
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	await open(page);
	const box = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await page.locator('.bp-stage').boundingBox()
	);
	const y = box.y + box.height / 2;
	await page.mouse.move(box.x + 3, y);
	await page.mouse.down();
	// Dehors d'un seul mouvement : la scène n'en voit rien.
	await page.mouse.move(box.x - 8, y);
	await page.mouse.up();
	await page.mouse.move(box.x + 60, y);
	await page.mouse.move(box.x + 200, y + 60, { steps: 4 });
	await expect(page.locator('.bp-canvas')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
});

test('plan 2D : au doigt, le premier appui après un glissé compte', async ({ browser }) => {
	const context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
		hasTouch: true
	});
	const page = await context.newPage();
	await open(page);
	const zoom = page.locator('.bp-controls').getByRole('button', { name: 'Zoom avant' });
	const canvas = page.locator('.bp-canvas');
	const scale = () => canvas.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
	const box = /** @type {{x:number,y:number,width:number,height:number}} */ (
		await page.locator('.bp-stage').boundingBox()
	);
	const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	const before = await canvas.evaluate((el) => getComputedStyle(el).transform);
	// Au doigt, le premier appui ne fait qu'activer la carte (`touchCard`).
	await page.touchscreen.tap(from.x, from.y);
	const touch = await context.newCDPSession(page);
	await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
	for (const d of [15, 30, 45])
		await touch.send('Input.dispatchTouchEvent', {
			type: 'touchMove',
			touchPoints: [{ x: from.x - d, y: from.y }]
		});
	await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await expect.poll(() => canvas.evaluate((el) => getComputedStyle(el).transform)).not.toBe(before);
	await zoom.tap();
	await expect.poll(scale).toBeCloseTo(1.25);
	await context.close();
});

for (const [what, mode, title] of /** @type {const} */ ([
	['Plan 2D', '2d', 'topology'],
	['3D ISO', '3d', 'topology'],
	['Réseau local', '2d', 'lan']
]))
	test(`export ${what} : complet depuis la carte, et sans aucun repère une fois anonymisé`, async ({
		page
	}) => {
		await page.setViewportSize({ width: 1920, height: 1080 });
		// La petite carte, allégée, donne le même schéma complet.
		await open(page, { mode, desk: title === 'lan' ? 'main' : 'petit', until: title });
		const button = page
			.getByRole('button', { name: /Exporter le schéma/ })
			.filter({ visible: true })
			.last();
		/** @param {boolean} anonymized @param {'SVG' | 'PNG'} format */
		const download = async (anonymized, format) => {
			const menu = page.locator('.export-pop:popover-open');
			if (!(await menu.isVisible())) await button.click();
			await menu.getByRole('checkbox').setChecked(anonymized);
			const file = page.waitForEvent('download');
			await menu.getByRole('button', { name: `TÉLÉCHARGER ${format}` }).click();
			const saved = await file;
			expect(saved.suggestedFilename()).toMatch(
				/^preemdesk-[a-z0-9-]+-\d{4}-\d\d-\d\d\.(svg|png)$/
			);
			return readFileSync(await saved.path());
		};
		const plain = (await download(false, 'SVG')).toString('utf8');
		const marks = new Set(plain.match(MARK)?.map((mark) => mark.toLowerCase()));
		if (title === 'lan') expect(marks.size).toBeGreaterThan(10);
		else
			for (const node of homelab.nodes)
				if (!['internet', 'clients'].includes(node.kind)) expect([...marks]).toContain(node.name);
		/** Le tracé d'un logo de service, dans le fichier même. @param {string} id */
		const outline = (id) => LOGOS[id][0].slice(2);
		if (what === 'Plan 2D') {
			expect(plain).toContain(ips[1]);
			expect(plain).toContain(outline('sonarr'));
			// La petite carte n'a pas la place des conteneurs ; l'export les montre tous.
			for (const { name } of homelab.containers)
				expect(plain).toContain(outline(name.split('-')[0]));
		}

		const masked = (await download(true, 'SVG')).toString('utf8');
		// Les polices embarquées sont du base64 : le hasard peut y écrire n'importe quoi.
		const drawing = masked.replace(/base64,[A-Za-z0-9+/=]+/g, '');
		expect(drawing.match(MARK)).toBeNull();
		expect(drawing).not.toMatch(/172\.23\.|fd12:|\b73\d\d\b/);
		expect(drawing).not.toMatch(/<!--(?!\s*-->)|data-id|aria-label/);
		expect(masked).toContain('@font-face');
		if (what === 'Plan 2D') {
			for (const id of ['jellyfin', ...homelab.containers.map((c) => c.name.split('-')[0])])
				expect(drawing, id).not.toContain(outline(id));
			expect(drawing).toContain(outline('service'));
			expect(drawing).not.toMatch(/<title|<desc|data-|class=|style="[^"]*url\(http/);
		}

		const png = await download(true, 'PNG');
		expect(png.subarray(1, 4).toString()).toBe('PNG');
		expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(2000);
		expect(png.toString('latin1')).not.toMatch(MARK);
	});

test('topologie (finition 3) : compteur d’anomalies identique en 3D ISO et Plan 2D, conteneur tombé nommé en 3D au survol et au clavier', async ({
	page
}) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	// Dans homelab, aucun nœud n'est down, seul containers[1] est en panne (sur le premier invité).
	const fallenName = homelab.containers[1].name;
	const dockerHost = homelab.nodes.find((/** @type {any} */ n) => n.kind === 'guest');
	await open(page, { mode: '3d', data: homelab });

	/** Vérifie la cible >= 44 px et l'absence de recouvrement avec les boutons voisins. @param {import('@playwright/test').Locator} btn @param {string} scope */
	const checkTarget = async (btn, scope) => {
		const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (
			await btn.boundingBox()
		);
		expect(box.width).toBeGreaterThanOrEqual(44);
		expect(box.height).toBeGreaterThanOrEqual(44);
		const overlap = await page.evaluate(
			({ r, sel }) => {
				const buttons = [...document.querySelectorAll(`${sel} button`)].filter(
					(el) => !el.classList.contains('alarm-btn')
				);
				return buttons
					.map((el) => ({
						name: el.textContent?.trim() || el.getAttribute('aria-label'),
						b: el.getBoundingClientRect()
					}))
					.filter(
						({ b }) =>
							b.width > 0 &&
							b.height > 0 &&
							Math.min(r.x + r.width, b.right) - Math.max(r.x, b.left) > 1 &&
							Math.min(r.y + r.height, b.bottom) - Math.max(r.y, b.top) > 1
					)
					.map((o) => o.name);
			},
			{ r: box, sel: scope }
		);
		expect(overlap).toEqual([]);
	};

	// En carte 3D ISO : le compteur affiche 1 ANOMALIE, sans attribut title redondant, cible >= 44 px,
	// infobulle visible au survol et au clavier, et clic menant à l'hôte Docker.
	const cardCounter = page.locator('main .alarm-btn').first();
	await expect(cardCounter).toBeVisible();
	await expect(cardCounter).toHaveText(/1 ANOMALIE/i);
	await expect(cardCounter).not.toHaveAttribute('title');
	await expect(cardCounter).toHaveAttribute('aria-label', new RegExp(fallenName));
	await checkTarget(cardCounter, 'main');
	const cardTip = page.locator('main .alarm-tip').first();
	await cardCounter.hover();
	await expect(cardTip).toBeVisible();
	await expect(cardTip).toContainText(fallenName);
	await page.mouse.move(0, 0);
	await cardCounter.focus();
	await expect(cardTip).toBeVisible();
	await expect(cardTip).toContainText(fallenName);
	await cardCounter.click();
	await expect(page.locator('main aside.data .who').first()).toHaveText(
		dockerHost.name.toUpperCase()
	);

	// En plein écran 3D ISO : même chiffre, cible >= 44 px sans recouvrement et même infobulle.
	await page
		.getByRole('button', { name: /plein écran/i })
		.first()
		.click();
	const fsCounter = page.locator('.fs-head .alarm-btn');
	await expect(fsCounter).toBeVisible();
	await expect(fsCounter).toHaveText(/1 ANOMALIE/i);
	await expect(fsCounter).not.toHaveAttribute('title');
	await checkTarget(fsCounter, '.fs-head');
	await fsCounter.focus();
	await expect(page.locator('.fs-head .alarm-tip')).toContainText(fallenName);

	// Bascule en PLAN 2D : même chiffre en plein écran et dans la carte.
	await page.locator('.fs-head').getByRole('button', { name: 'PLAN 2D' }).click();
	await expect(fsCounter).toBeVisible();
	await expect(fsCounter).toHaveText(/1 ANOMALIE/i);
	await page.keyboard.press('Escape');
	await expect(cardCounter).toBeVisible();
	await expect(cardCounter).toHaveText(/1 ANOMALIE/i);
});

/** Un bout de texte que la fonction garde une fois réduite par le build : il la retrouve. */
const PLAN = 'footText:';
const MODEL = 'dockerHost:';
const TILES = ':scope > .git-tile';

/**
 * Compte les appels d'une fonction de la page, sans rien y ajouter : la couverture du moteur, remise à zéro à chaque
 * lecture. @param {import('@playwright/test').Page} page
 */
async function callCounter(page) {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Debugger.enable');
	await cdp.send('Profiler.enable');
	await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
	/** @type {Map<string, string>} */
	const sources = new Map();
	/** @param {string[]} marks */
	return async (...marks) => {
		const { result } = await cdp.send('Profiler.takePreciseCoverage');
		const counts = marks.map(() => 0);
		for (const { scriptId, url, functions } of result) {
			if (!url.includes('/_app/')) continue;
			if (!sources.has(scriptId)) {
				const { scriptSource } = await cdp.send('Debugger.getScriptSource', { scriptId });
				sources.set(scriptId, scriptSource);
			}
			const source = /** @type {string} */ (sources.get(scriptId));
			marks.forEach((mark, i) => {
				const at = source.indexOf(mark);
				if (at === -1) return;
				// La plus petite fonction nommée qui contient le repère.
				const own = functions
					.filter(({ functionName }) => functionName)
					.map(({ ranges }) => ranges[0])
					.filter((range) => range.startOffset <= at && range.endOffset > at)
					.sort((a, b) => a.endOffset - a.startOffset - (b.endOffset - b.startOffset))[0];
				counts[i] += own?.count ?? 0;
			});
		}
		return counts;
	};
}

/** Le desk `geste` en mode édition. @param {import('@playwright/test').Page} page @param {any} [data] */
async function openEditing(page, data = homelab) {
	await page.setViewportSize({ width: 1920, height: 1080 });
	await open(page, { desk: 'geste', data });
	await page.getByRole('button', { name: 'Modifier la disposition' }).click();
	await expect(page.locator('[data-key="topology"] .editor')).toBeVisible();
	await page.waitForTimeout(600);
}

test('édition : redimensionner une autre carte ne recalcule pas le plan', async ({ page }) => {
	await openEditing(page);
	const calls = await callCounter(page);
	const size = page.locator('[data-key="uptime"] .size');
	await expect(size).toHaveText(/^30 ×/);
	await page.locator('[data-key="uptime"] .grip').press('Shift+ArrowRight');
	await expect(size).toHaveText(/^31 ×/);
	await page.waitForTimeout(300);
	expect(await calls(PLAN, MODEL)).toEqual([0, 0]);
	// Le compteur compte : la Topologie elle-même, elle, se recalcule.
	await page.locator('[data-key="topology"] .grip').press('Shift+ArrowDown');
	await page.waitForTimeout(300);
	const [plans, models] = await calls(PLAN, MODEL);
	expect(plans).toBeGreaterThan(0);
	expect(models).toBeGreaterThan(0);
});

/** Le plan remplit la scène : une feuille faite pour sa taille, pas une ancienne étirée. @param {import('@playwright/test').Page} page */
const planFits = (page) =>
	page.evaluate(() => {
		const svg = /** @type {SVGSVGElement} */ (document.querySelector('.bp-svg'));
		const stage = /** @type {Element} */ (svg.closest('.bp-stage'));
		const { width, height } = svg.viewBox.baseVal;
		return Math.abs((width / height) * (stage.clientHeight / stage.clientWidth) - 1) < 0.01;
	});

/** Un dessin tenu pendant un geste reste entier dans sa place. @param {import('@playwright/test').Page} page @param {string} room @param {string} drawing */
const held = (page, room, drawing) =>
	page.evaluate(
		([outer, inner]) => {
			const [a, b] = [outer, inner].map((name) =>
				/** @type {Element} */ (document.querySelector(name)).getBoundingClientRect()
			);
			return (
				b.height > 50 &&
				b.top >= a.top - 1 &&
				b.left >= a.left - 1 &&
				b.bottom <= a.bottom + 1 &&
				b.right <= a.right + 1
			);
		},
		[room, drawing]
	);

/** Prend le bord droit de la Topologie et le tire sans le lâcher. @param {import('@playwright/test').Page} page */
async function pullEdge(page) {
	const box = await page.locator('[data-key="topology"] .edge.right').boundingBox();
	if (!box) throw new Error('bord introuvable');
	const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x - 260, y, { steps: 20 });
}

test('édition : le plan et les tuiles Git attendent le lâcher, sans rien couper', async ({
	page
}) => {
	const { git } = fetchMockWidgets(['git']);
	await page.route('**/api/widgets/git*', (route) => route.fulfill({ json: git }));
	await openEditing(page);
	const tiles = page.locator('[data-key="git"] .git-tile');
	await expect(tiles.first()).toBeVisible();
	const size = page.locator('[data-key="topology"] .size');
	const before = await size.textContent();
	const cut = () =>
		tiles.evaluateAll((all) => all.some((el) => el.scrollHeight > el.clientHeight + 2));

	const calls = await callCounter(page);
	await pullEdge(page);
	// Immobile, le bouton toujours enfoncé : ce n'est pas un lâcher.
	await page.waitForTimeout(500);
	expect(await size.textContent()).not.toBe(before);
	expect(await calls(PLAN, TILES)).toEqual([0, 0]);
	expect(await planFits(page)).toBe(false);
	expect((await badTexts(page)).bad).toEqual([]);
	expect(await held(page, '.bp-stage', '.bp-svg')).toBe(true);
	expect(await cut()).toBe(false);
	await page.mouse.up();
	await expect.poll(() => planFits(page)).toBe(true);
	await page.waitForTimeout(300);
	expect(await calls(PLAN, TILES)).toEqual([1, 1]);
	expect(await cut()).toBe(false);
	// Git rétrécie pendant le geste : ses tuiles se réduisent d'un bloc dans leur place.
	const box = await page.locator('[data-key="git"] .edge.bottom').boundingBox();
	if (!box) throw new Error('bord introuvable');
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2, box.y - 50, { steps: 10 });
	expect(await held(page, '.tiles-room', '.m1-body')).toBe(true);
	expect(await cut()).toBe(false);
	await page.mouse.up();
	await page.waitForTimeout(300);
	// La Topologie n'a pas bougé : pas de plan pour rien au lâcher.
	expect(await calls(PLAN, TILES)).toEqual([0, 1]);
});

test('édition : quelle que soit la fin du geste, le plan n’est jamais laissé étiré', async ({
	page
}) => {
	await openEditing(page);
	for (const [name, end] of /** @type {[string, () => Promise<unknown>][]} */ ([
		['pointercancel', () => page.evaluate(() => dispatchEvent(new PointerEvent('pointercancel')))],
		['capture', () => page.evaluate(() => dispatchEvent(new PointerEvent('lostpointercapture')))],
		['focus', () => page.evaluate(() => dispatchEvent(new Event('blur')))],
		[
			'lâcher hors de la fenêtre',
			() => page.evaluate(() => dispatchEvent(new PointerEvent('pointermove', { buttons: 0 })))
		],
		[
			'sortie du mode édition',
			() => page.getByRole('button', { name: 'ANNULER', exact: true }).evaluate((el) => el.click())
		]
	])) {
		await pullEdge(page);
		expect(await planFits(page), `${name} : pendant`).toBe(false);
		await end();
		await expect.poll(() => planFits(page), { message: name }).toBe(true);
		await page.mouse.up();
		if (await page.locator('[data-key="topology"] .editor').count()) {
			await page.keyboard.press('Control+z');
			await expect.poll(() => planFits(page), { message: `${name} : annulé` }).toBe(true);
		}
	}
	await expect(page.locator('.editor')).toHaveCount(0);
});

test('édition : déplacer puis Échap remet le plan ; des données reçues en plein geste s’affichent au lâcher', async ({
	page
}) => {
	/** @type {any} */
	let shown = homelab;
	await openEditing(page);
	await page.route('**/api/widgets/topology*', (route) =>
		route.fulfill({ json: { status: 'ok', data: shown } })
	);
	const grip = await page.locator('[data-key="uptime"] .grip').boundingBox();
	if (!grip) throw new Error('poignée introuvable');
	const sheet = () => page.locator('.bp-svg').getAttribute('viewBox');
	const start = await sheet();
	await page.mouse.move(grip.x + 10, grip.y + 10);
	await page.mouse.down();
	await page.mouse.move(grip.x + 60, grip.y - 300, { steps: 10 });
	await page.waitForTimeout(500);
	await page.keyboard.press('Escape');
	await page.mouse.up();
	await page.waitForTimeout(300);
	expect(await sheet()).toBe(start);
	expect(await planFits(page)).toBe(true);

	await pullEdge(page);
	shown = structuredClone(homelab);
	shown.nodes.find((/** @type {any} */ n) => n.kind === 'host').name = 'nouveau-nom';
	const answered = page.waitForResponse('**/api/widgets/topology*');
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	await answered;
	await page.waitForTimeout(300);
	const fresh = page.locator('.bp-svg text', { hasText: 'NOUVEAU-NOM' });
	await expect(fresh).toHaveCount(0);
	await page.mouse.up();
	await expect(fresh).toHaveCount(1);
	expect(await planFits(page)).toBe(true);
});
