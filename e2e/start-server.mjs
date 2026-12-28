import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Démarre Preemdesk dans le même processus Node avec un dossier temporaire isolé pour Playwright.
 * Un seul PID évite les processus enfants orphelins lors de l'arrêt par Playwright sous Windows.
 */
const port = process.env.E2E_PORT || '4174';
const dir = mkdtempSync(join(tmpdir(), 'preemdesk-e2e-'));
const configPath = join(dir, 'preemdesk.yaml');
const envPath = join(dir, '.env');
/** Le serveur de `live.spec.js` : de vraies sources, factices et locales, au lieu de la démo. */
const live = process.env.E2E_LIVE === '1';
/** Le port des services factices : le test les y règle et relit ce qu'ils ont reçu. */
const fakePort = Number(port) + 1000;
const fake = `http://127.0.0.1:${fakePort}`;

writeFileSync(
	configPath,
	[
		'title: E2E//HOMELAB',
		'locale: fr-FR',
		// Un prénom long : la salutation passe sur deux lignes.
		'appearance: { greetingName: Maximilienne }',
		...(live
			? [
					'providers:',
					`  kvm-a: { kind: pikvm, url: "${fake}/kvm-a", login: "\${KVM_LOGIN}" }`,
					`  kvm-b: { kind: pikvm, url: "${fake}/kvm-b", login: "\${KVM_LOGIN}" }`
				]
			: ['providers: {}']),
		'services: []',
		'layouts:',
		'  desktop:',
		'    columns: [1fr]',
		'    widgets: []',
		...(live
			? [
					'  desks:',
					'    - { id: labo, name: LABO, columns: [1fr], widgets: [{ type: kvm, col: 1 }] }',
					'    - { id: vue, name: VUE, labels: {} }'
				]
			: []),
		''
	].join('\n'),
	'utf8'
);

writeFileSync(
	envPath,
	'PREEMDESK_PASSWORD=preemdesk-e2e-pass\nKVM_LOGIN=exemple!exemple\n',
	'utf8'
);

/** L'état des faux PiKVM, et les impulsions reçues. @type {Record<string, { power: boolean, online: boolean, status: number }>} */
const kvms = {};
/** @type {string[]} */
let pulses = [];
const services = createServer(async (req, res) => {
	const { pathname, searchParams } = new URL(req.url ?? '/', fake);
	let body = '';
	for await (const chunk of req) body += chunk;
	const [, name, ...rest] = pathname.split('/');
	const path = rest.join('/');
	if (name === 'config') {
		if (req.method === 'PUT') writeFileSync(configPath, body, 'utf8');
		return res.end(readFileSync(configPath, 'utf8'));
	}
	if (name === 'pulses') {
		if (req.method === 'DELETE') pulses = [];
		return res.end(JSON.stringify(pulses));
	}
	if (path === 'api/states')
		return res.end(
			JSON.stringify([
				{
					entity_id: 'sensor.tarif',
					state: '0.1945',
					attributes: { unit_of_measurement: '€/kWh', friendly_name: 'Tarif du jour' }
				}
			])
		);
	if (name === 'agenda') return res.end('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n');
	const kvm = (kvms[name] ??= { power: true, online: true, status: 200 });
	if (req.method === 'PUT') return res.end(JSON.stringify(Object.assign(kvm, JSON.parse(body))));
	if (path === 'api/atx/power') {
		pulses.push(`${name} ${searchParams.get('action')}`);
		res.statusCode = kvm.status;
		return res.end(JSON.stringify({ ok: kvm.status === 200, result: {} }));
	}
	if (!kvm.online) res.statusCode = 503;
	res.end(
		JSON.stringify({
			ok: kvm.online,
			result: path === 'api/atx' ? { enabled: true, leds: { power: kvm.power, hdd: false } } : {}
		})
	);
});
if (live) services.listen(fakePort, '127.0.0.1');

process.env.HOST = '127.0.0.1';
process.env.PORT = port;
process.env.ORIGIN = `http://127.0.0.1:${port}`;
process.env.PREEMDESK_CONFIG = configPath;
process.env.PREEMDESK_ENV = envPath;
process.env.PREEMDESK_PASSWORD = 'preemdesk-e2e-pass';
if (live) process.env.PREEMDESK_ACTIONS = '1';

let cleaned = false;
function cleanup() {
	if (cleaned) return;
	cleaned = true;
	try {
		rmSync(dir, { recursive: true, force: true });
	} catch {}
}

process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM']) {
	process.on(sig, () => {
		cleanup();
		process.exit(0);
	});
}

await import('../server.js');
