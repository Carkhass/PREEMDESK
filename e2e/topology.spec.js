import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

/** Un cluster de deux Proxmox factices, chacun rendant tous les invités : un hôte très chargé et un nom long. */
const LONG_NAME = 'serveur-multimedia-principal-du-salon';
const GUESTS = [
	{ vmid: 100, name: LONG_NAME, node: 'alpha' },
	...Array.from({ length: 21 }, (_, i) => ({
		vmid: 101 + i,
		name: `service-factice-${i + 1}`,
		node: 'alpha'
	})),
	{ vmid: 201, name: 'secours', node: 'beta' }
].map((guest) => ({ ...guest, type: 'lxc', status: 'running' }));
const CLUSTER = [
	{ type: 'cluster', name: 'factice', nodes: 2, quorate: 1 },
	{ type: 'node', name: 'alpha', ip: '192.0.2.1', online: 1 },
	{ type: 'node', name: 'beta', ip: '192.0.2.2', online: 1 }
];

const proxmox = createServer((req, res) => {
	const path = (req.url ?? '').replace(/^\/[^/]+\/api2\/json/, '');
	/** @type {any} */
	let data = null;
	if (path === '/cluster/resources?type=vm') data = GUESTS;
	else if (path === '/cluster/status') data = CLUSTER;
	else if (path === '/storage') data = [{ storage: 'nas', type: 'nfs', server: '192.0.2.9' }];
	else if (/^\/nodes\/\w+\/storage$/.test(path))
		data = [{ storage: 'nas', active: 1, total: 100, used: 40 }];
	else if (/^\/nodes\/\w+\/status$/.test(path)) data = { cpu: 0.1, memory: {}, uptime: 60 };
	else if (path.includes('/rrddata')) data = [];
	else if (path.includes('/tasks')) data = [];
	// Deux dépôts du même nom, un par source.
	else if (path.startsWith('/borg')) data = [];
	res.statusCode = data ? 200 : 500;
	res.end(JSON.stringify(path.startsWith('/borg') ? [{ name: 'depot' }] : { data }));
});

/** @param {import('node:http').Server} server @param {number} [port] @returns {Promise<number>} */
const listen = (server, port = 0) =>
	new Promise((resolve) =>
		server.listen(port, '127.0.0.1', () =>
			resolve(/** @type {import('node:net').AddressInfo} */ (server.address()).port)
		)
	);

/** @type {import('node:child_process').ChildProcess} */
let server;
let dir = '';
let base = '';

test.beforeAll(async () => {
	const fake = `http://127.0.0.1:${await listen(proxmox)}`;
	const probe = createServer();
	const port = await listen(probe);
	await new Promise((resolve) => probe.close(resolve));
	base = `http://127.0.0.1:${port}`;
	dir = mkdtempSync(join(tmpdir(), 'preemdesk-e2e-topo-'));
	writeFileSync(
		join(dir, 'preemdesk.yaml'),
		`title: E2E//TOPOLOGIE
locale: fr-FR
providers:
  pve-a: { kind: proxmox, url: '${fake}/a', node: alpha, token: 'factice!t=0' }
  pve-b: { kind: proxmox, url: '${fake}/b', node: beta, token: 'factice!t=0' }
  borg-1: { kind: borgmatic, url: '${fake}/borg-1' }
  borg-2: { kind: borgmatic, url: '${fake}/borg-2' }
layouts:
  desktop:
    plateau: { cols: 78, rows: 39 }
    widgets:
      - { type: topology, x: 0, y: 0, w: 78, h: 39 }
  desks:
    - id: moyen
      name: MOYEN
      plateau: { cols: 78, rows: 39 }
      widgets:
        - { type: topology, x: 0, y: 0, w: 38, h: 26 }
    - id: cartes
      name: CARTES
      plateau: { cols: 78, rows: 39 }
      widgets:
        - { type: traffic, x: 0, y: 0, w: 38, h: 26, sources: [pve-b], options: { machines: [pve-b/201] } }
        - { type: backups, x: 40, y: 0, w: 38, h: 39 }
`
	);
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
	proxmox.closeAllConnections();
	await new Promise((resolve) => proxmox.close(resolve));
	rmSync(dir, { recursive: true, force: true });
});

/** Ouvre un desk et verrouille une cible. @param {import('@playwright/test').Page} page @param {string} desk @param {string} name */
async function open(page, desk, name) {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto(`${base}/?desk=${desk}`);
	await expect(page.locator('.stage .node').first()).toBeAttached();
	// La liste des cibles est masquée sur une carte moyenne, mais elle reste dans la page.
	await page
		.locator('.target', { hasText: new RegExp(`^\\s*${name}\\s*$`) })
		.first()
		.dispatchEvent('click');
	await expect(page.locator('aside.data .who')).toHaveText(name.toUpperCase());
}

test('un cluster déclaré deux fois : chaque invité une seule fois, sur son nœud', async ({
	page
}) => {
	await open(page, 'main', 'beta');
	await expect(page.locator('.target', { hasText: 'service-factice-1' }).first()).toBeAttached();
	const names = (await page.locator('.target').allTextContents()).map((name) => name.trim());
	expect(new Set(names).size).toBe(names.length);
	await expect(page.locator('aside.data small', { hasText: 'INVITÉS (1)' })).toBeVisible();
	await expect(page.locator('.fiche-chip', { hasText: 'SECOURS' })).toBeVisible();
});

test('Ressources : un choix écrit par l’autre nœud reste coché, sans doublon, et se décoche', async ({
	page
}) => {
	await page.goto(`${base}/?desk=cartes`);
	const menu = page.locator('[popover][aria-label="Machines de la carte"]');
	const secours = menu.locator('label', { hasText: 'SECOURS' });
	const autre = menu.locator('label', { hasText: 'SERVICE-FACTICE-21' });
	const title = page.getByRole('button', { name: /^Machines de la carte/ });
	await expect(title).toContainText('SECOURS');
	await title.click();
	await expect(secours).toHaveCount(1);
	await expect(secours.locator('input')).toBeChecked();
	await expect(secours).not.toContainText('hors ligne');

	await autre.locator('input').check();
	await expect(title).toContainText('2 machines', { ignoreCase: true });
	await expect(secours).toHaveCount(1);
	await expect(secours.locator('input')).toBeChecked();
	expect(readFileSync(join(dir, 'preemdesk.yaml'), 'utf8')).toMatch(
		/machines: \[ ?pve-b\/201, pve-a\/121 ?\]/
	);

	await secours.locator('input').uncheck();
	await expect(title).toContainText('SERVICE-FACTICE-21');
	await expect(secours).toHaveCount(1);
	await expect(secours.locator('input')).not.toBeChecked();
	expect(readFileSync(join(dir, 'preemdesk.yaml'), 'utf8')).toMatch(/machines: \[ ?pve-a\/121 ?\]/);
});

test('Sauvegardes : le même nom sur deux sources, deux lignes, et la carte s’affiche', async ({
	page
}) => {
	await page.goto(`${base}/?desk=cartes`);
	const rows = page.locator('li.row[data-state]');
	await expect(rows.filter({ hasText: 'depot' })).toHaveCount(2);
	await expect(rows.filter({ hasText: 'secours' })).toHaveCount(1);
});
