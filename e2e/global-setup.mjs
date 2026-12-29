import { spawn } from 'node:child_process';

/**
 * Lance les serveurs Preemdesk isolés avant Playwright (la démo, et celui de `live.spec.js` mille ports plus
 * haut) et les tue proprement en fin de run (évite le blocage de fermeture des flux `webServer` sous Windows).
 */
export default async function globalSetup() {
	if (process.env.E2E_BASE_URL) return async () => {};

	const port = Number(process.env.E2E_PORT || '4174');
	const demo = await start(port);
	const live = await start(port + 1000, { E2E_LIVE: '1' }).catch((err) => {
		demo();
		throw err;
	});
	return async () => {
		demo();
		live();
	};
}

/** @param {number} port @param {Record<string, string>} [env] */
async function start(port, env) {
	const healthUrl = `http://127.0.0.1:${port}/api/health`;
	const child = spawn(process.execPath, ['e2e/start-server.mjs'], {
		stdio: ['ignore', 'pipe', 'pipe'],
		env: { ...process.env, ...env, E2E_PORT: String(port) }
	});

	let stderr = '';
	child.stderr?.on('data', (chunk) => {
		stderr += chunk.toString('utf8');
	});

	const deadline = Date.now() + 25_000;
	let ready = false;
	while (Date.now() < deadline) {
		if (child.exitCode !== null) {
			throw new Error(`Le serveur E2E s'est arrêté prématurément (${child.exitCode}) :\n${stderr}`);
		}
		try {
			const res = await fetch(healthUrl);
			if (res.ok) {
				ready = true;
				break;
			}
		} catch {}
		await new Promise((r) => setTimeout(r, 250));
	}
	if (!ready) {
		child.stdout?.destroy();
		child.stderr?.destroy();
		child.kill('SIGKILL');
		throw new Error(`Délai dépassé en attendant ${healthUrl}\n${stderr}`);
	}

	return () => {
		child.stdout?.destroy();
		child.stderr?.destroy();
		if (child.exitCode === null) child.kill('SIGKILL');
	};
}
