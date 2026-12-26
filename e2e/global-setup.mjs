import { spawn } from 'node:child_process';

/**
 * Lance le serveur Preemdesk isolé avant Playwright et le tue proprement en fin de run
 * (évite le blocage de fermeture des flux `webServer` sous Windows).
 */
export default async function globalSetup() {
	if (process.env.E2E_BASE_URL) return async () => {};

	const port = process.env.E2E_PORT || '4174';
	const healthUrl = `http://127.0.0.1:${port}/api/health`;
	const child = spawn(process.execPath, ['e2e/start-server.mjs'], {
		stdio: ['ignore', 'pipe', 'pipe'],
		env: { ...process.env, E2E_PORT: port }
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

	return async () => {
		child.stdout?.destroy();
		child.stderr?.destroy();
		if (child.exitCode === null) child.kill('SIGKILL');
	};
}
