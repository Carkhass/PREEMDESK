import { expect, test } from '@playwright/test';
import { THEMES } from '../src/lib/theme/themes.js';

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

test('Terminal ajouté par le + de POULS : le journal vit sans recharger la page', async ({
	page,
	baseURL
}) => {
	const origin = String(baseURL);
	// Sans mode admin : le Terminal reste le journal, pas le shell.
	await unlock(page, origin, '/api/settings/session');
	const created = await page.request.post('/api/settings/events-token', {
		data: {},
		headers: { origin }
	});
	const { token } = await created.json();
	const say = (/** @type {string} */ title) =>
		page.request.post('/api/events', {
			data: { title },
			headers: { authorization: `Bearer ${token}` }
		});
	await page.addInitScript(() => {
		const streams = /** @type {EventSource[]} */ ([]);
		Object.assign(window, { streams });
		window.EventSource = class extends EventSource {
			/** @param {string} url */
			constructor(url) {
				super(url);
				streams.push(this);
			}
		};
	});
	/** Les flux ouverts depuis l'arrivée sur la page, et ceux qui le sont encore. */
	const streams = () =>
		page.evaluate(() => {
			const list = /** @type {EventSource[]} */ (/** @type {any} */ (window).streams);
			return [list.length, list.filter((s) => s.readyState !== EventSource.CLOSED).length];
		});

	const original = await (await page.request.get(`${FAKE}/config`)).text();
	await page.goto('/?desk=vue');
	/** @param {string} name */
	const add = async (name) => {
		await page.getByRole('button', { name: 'Ajouter ou retirer des onglets' }).click();
		const saved = page.waitForResponse('**/api/config');
		await page.getByRole('checkbox', { name, exact: true }).check();
		expect((await saved).ok()).toBe(true);
		await page.keyboard.press('Escape');
	};
	const log = page.getByRole('log');

	await add('TERMINAL');
	await page.getByRole('button', { name: 'TERMINAL', exact: true }).click();
	await expect(log).toBeVisible();
	await say('Essai un');
	await expect(log).toContainText('Essai un');

	// Une autre écriture relit la page : le flux reste le même.
	await add('LIENS');
	await say('Essai deux');
	await expect(log).toContainText('Essai deux');
	expect(await streams()).toEqual([1, 1]);

	// La carte retirée du fichier, puis remise : le flux se ferme, un autre s'ouvre, sans lignes en double.
	const placed = await (await page.request.get(`${FAKE}/config`)).text();
	// Juste après une écriture de l'interface, le serveur ignore les changements du fichier.
	await page.waitForTimeout(2000);
	await page.request.put(`${FAKE}/config`, { data: original });
	await expect.poll(streams, { timeout: 15_000 }).toEqual([1, 0]);
	await page.request.put(`${FAKE}/config`, { data: placed });
	await expect.poll(streams, { timeout: 15_000 }).toEqual([2, 1]);
	await page.getByRole('button', { name: 'TERMINAL', exact: true }).click();
	await say('Essai trois');
	await expect(log.getByText('Essai trois')).toHaveCount(1);
	await expect(log.getByText('Essai deux')).toHaveCount(1);
	await page.request.put(`${FAKE}/config`, { data: original });
});

test('Shell ouvert : curseur et sélection suivent le thème, sans couper la session', async ({
	page,
	baseURL
}) => {
	const original = await (await page.request.get(`${FAKE}/config`)).text();
	const configure = async (/** @type {string} */ data) => {
		await page.request.put(`${FAKE}/config`, { data });
		await page.waitForTimeout(1000);
	};
	const card = original.replace('type: kvm', 'type: terminal');
	try {
		await configure(card);
		await unlock(page, String(baseURL));
		// Un faux shell : aucun vrai pseudo-terminal, et le compte des sessions ouvertes.
		let sessions = 0;
		await page.routeWebSocket('**/api/terminal/**', (ws) => {
			sessions++;
			ws.send(JSON.stringify({ t: 'ready' }));
			ws.send('bonjour');
		});
		await page.goto('/?desk=labo');
		const shell = page.locator('.shell:has(> .screen)');
		await expect(shell.locator('.xterm-rows')).toContainText('bonjour');
		await shell.locator('.xterm-screen').dblclick({ position: { x: 15, y: 7 } });

		/** Le curseur (contour, une fois le focus ailleurs) et la sélection, un tiers de la secondaire sur noir. */
		const colors = () =>
			shell.evaluate((element) => {
				const css = (/** @type {string} */ name) =>
					getComputedStyle(/** @type {Element} */ (element.querySelector(name)));
				return [css('.xterm-cursor').outlineColor, css('.xterm-selection div').backgroundColor];
			});
		/** @param {string} hex @param {number} [part] */
		const rgb = (hex, part = 1) =>
			`rgb(${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * part)).join(', ')})`;
		const expected = (/** @type {string} */ theme) => [
			rgb(THEMES[theme].acc),
			rgb(THEMES[theme].sec, 1 / 3)
		];

		// L'aperçu du panneau.
		await page.getByRole('button', { name: 'Réglages d’apparence' }).click();
		for (const theme of Object.keys(THEMES)) {
			await page.locator(`label.theme:has([value="${theme}"])`).click();
			await expect.poll(colors, { message: theme }).toEqual(expected(theme));
		}
		// Le fichier de config, relu à chaud.
		await page.reload();
		await expect(shell.locator('.xterm-rows')).toContainText('bonjour');
		await shell.locator('.xterm-screen').dblclick({ position: { x: 15, y: 7 } });
		await page.evaluate(() => /** @type {HTMLElement} */ (document.activeElement).blur());
		await configure(card.replace('appearance: {', 'appearance: { theme: cyan,'));
		await expect.poll(colors, { timeout: 15_000 }).toEqual(expected('cyan'));
		// Une session par chargement de la page, aucune de plus.
		expect(sessions).toBe(2);
	} finally {
		await configure(original);
	}
});

test.describe('onglet YAML : relu au retour, même s’il n’affichait rien', () => {
	let original = '';
	/** Écrit le fichier, et laisse le serveur finir de le relire. @param {import('@playwright/test').Page} page @param {string} data */
	async function configure(page, data) {
		await page.request.put(`${FAKE}/config`, { data });
		await page.waitForTimeout(1000);
	}
	test.beforeEach(async ({ page, baseURL }) => {
		original = await (await page.request.get(`${FAKE}/config`)).text();
		await unlock(page, String(baseURL));
	});
	test.afterEach(async ({ page }) => {
		await configure(page, original);
	});

	/** @param {import('@playwright/test').Page} page @param {RegExp} name */
	const open = (page, name) => page.getByRole('button', { name }).click();
	/** Ressaisit l'adresse d'un agenda depuis l'onglet API. @param {import('@playwright/test').Page} page @param {RegExp} tile */
	async function resave(page, tile) {
		await open(page, /^API ·/);
		await open(page, tile);
		const form = page.locator('form.sheet');
		await form.locator('input[type="password"]').fill(`${FAKE}/agenda?cle=factice`);
		const saved = page.waitForResponse('**/api/settings/source');
		await form.getByRole('button', { name: 'ENREGISTRER', exact: true }).click();
		expect((await saved).ok()).toBe(true);
		await expect(form.getByText(/enregistr/i).first()).toBeVisible();
		await open(page, /^YAML$/);
	}

	test('après CLÉS EN CLAIR', async ({ page }) => {
		const agenda = `url: "${FAKE}/agenda?cle=factice"`;
		await configure(
			page,
			original.replace(
				'providers:\n',
				`providers:\n  ical: { ${agenda} }\n  perso: { kind: ical, ${agenda} }\n`
			)
		);
		/** Ce que le serveur envoie à l'éditeur. @type {string[]} */
		const read = [];
		page.on('response', async (r) => {
			if (r.url().endsWith('/api/settings/yaml') && r.request().method() === 'GET') {
				read.push(await r.text());
			}
		});
		await page.goto('/settings');
		await open(page, /^YAML$/);
		const issues = page.locator('.yaml .issues');
		await expect(issues).toContainText('providers.ical.url');
		await expect(issues).toContainText('providers.perso.url');

		// Une clé de moins, il en reste une : toujours bloqué, la liste à jour.
		await resave(page, /^Agenda \(iCal\) configurée/);
		await expect(issues).not.toContainText('providers.ical.url');
		await expect(issues).toContainText('providers.perso.url');

		await resave(page, /^Agenda \(iCal\) · perso/);
		const editor = page.locator('.yaml .cm-content');
		await expect(editor).toContainText('${ICAL_URL}');
		expect((await page.locator('.yaml .editor').boundingBox())?.height).toBeGreaterThan(200);
		await editor.locator('.cm-line').first().click();
		await page.keyboard.press('Home');
		await page.keyboard.type('# essai');
		await expect(editor.locator('.cm-line').first()).toContainText('# essai');

		// Une frappe non enregistrée survit à une écriture faite depuis l'onglet API.
		const count = read.length;
		await resave(page, /^Agenda \(iCal\) configurée/);
		await expect(editor.locator('.cm-line').first()).toContainText('# essai');
		await page.waitForTimeout(500);
		// Une lecture à l'ouverture, une par retour utile, et aucune boucle.
		expect([count, read.length]).toEqual([3, 3]);
		expect(read.join()).not.toContain('cle=factice');
	});

	test('après une lecture ratée', async ({ page }) => {
		await configure(
			page,
			original.replace('providers:\n', 'providers:\n  ical: { url: "${KVM_LOGIN}" }\n')
		);
		let broken = true;
		await page.route('**/api/settings/yaml', (route) =>
			broken ? route.fulfill({ status: 500, json: {} }) : route.continue()
		);
		await page.goto('/settings');
		const failed = page.waitForResponse('**/api/settings/yaml');
		await open(page, /^YAML$/);
		await failed;
		await expect(page.locator('.yaml .editor')).toBeHidden();
		broken = false;
		await resave(page, /^Agenda \(iCal\)/);
		await expect(page.locator('.yaml .cm-content')).toContainText('title: E2E//HOMELAB');
	});
});

test('en HTTP direct : revérifier, mesurer le débit et retirer le mot de passe de page', async ({
	page,
	baseURL
}) => {
	const origin = String(baseURL);
	const original = await (await page.request.get(`${FAKE}/config`)).text();
	await page.request.put(`${FAKE}/config`, {
		data: original
			.replace(
				'services: []',
				`speedtest: { server: "http://127.0.0.1:9", seconds: 3 }\nservices: [{ group: Test, items: [{ name: Exemple, href: "${FAKE}" }] }]`
			)
			.replace('widgets: []', 'widgets: [{ type: services, col: 1 }, { type: speed, col: 1 }]')
	});
	await page.waitForTimeout(1000);
	/** @param {string} path @param {import('@playwright/test').Locator} button */
	const press = async (path, button) => {
		const answer = page.waitForResponse(
			(r) => r.url() === origin + path && r.request().method() !== 'GET'
		);
		await button.click();
		return (await answer).status();
	};
	try {
		await page.goto('/?desk=main');
		const recheck = page.getByRole('button', { name: 'Revérifier les services maintenant' });
		expect(await press('/api/services/recheck', recheck)).toBe(200);
		const test = page.getByRole('button', { name: 'TESTER', exact: true });
		expect(await press('/api/speedtest', test)).toBe(202);

		await unlock(page, origin);
		const set = await page.request.post('/api/settings/page-password', {
			data: { password: 'factice-de-page' },
			headers: { origin }
		});
		expect(set.ok()).toBe(true);
		await page.goto('/settings');
		await page.getByRole('button', { name: /^ADMIN/ }).click();
		// Le jeton du webhook a aussi son RETIRER.
		const remove = page.locator('form.login').getByRole('button', { name: 'RETIRER', exact: true });
		expect(await press('/api/settings/page-password', remove)).toBe(200);

		// Un autre site reste refusé, avec ou sans type annoncé.
		for (const path of ['/api/services/recheck', '/api/speedtest'])
			for (const headers of [{}, { 'content-type': 'application/json' }]) {
				const foreign = await page.request.post(path, {
					headers: { ...headers, origin: 'http://autre.example' }
				});
				expect(foreign.status(), path).toBe(403);
			}
	} finally {
		await page.request.put(`${FAKE}/config`, { data: original });
		await page.waitForTimeout(1000);
	}
});

test('réglages : une source aux champs en deux mots se teste, s’enregistre et se relit', async ({
	page,
	baseURL
}) => {
	const original = await (await page.request.get(`${FAKE}/config`)).text();
	await unlock(page, String(baseURL));
	const form = page.locator('form.sheet');
	const hidden = form.getByLabel(/catégories/i);
	try {
		await page.goto('/settings');
		await page.getByRole('button', { name: '+ AJOUTER UNE API' }).click();
		await form.getByRole('button', { name: 'Deluge', exact: true }).click();
		await form.getByRole('checkbox', { name: 'Ajouter sa tuile dans Services' }).uncheck();
		await form.getByLabel(/^Adresse \*/).fill(`${FAKE}/deluge`);
		await form.locator('input[type="password"]').fill('factice');
		await hidden.fill('films, séries');
		const tested = page.waitForResponse('**/api/settings/test');
		await form.getByRole('button', { name: 'TESTER', exact: true }).click();
		expect((await tested).status()).toBe(200);
		const saved = page.waitForResponse('**/api/settings/source');
		await form.getByRole('button', { name: 'ENREGISTRER', exact: true }).click();
		expect((await saved).status()).toBe(200);
		const yaml = await (await page.request.get(`${FAKE}/config`)).text();
		expect(yaml).toMatch(/hideCategories: \[ ?films, séries ?\]/);
		expect(yaml).not.toContain('factice');
		await page.reload();
		await page.getByRole('button', { name: /^Deluge/ }).click();
		await expect(hidden).toHaveValue('films, séries');
	} finally {
		await page.request.put(`${FAKE}/config`, { data: original });
		await page.waitForTimeout(1000);
	}
});
