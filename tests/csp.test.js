import { test } from 'node:test';
import assert from 'node:assert/strict';

test('CSP : le WebSocket du terminal et le logo s’ajoutent à leur directive, rien d’autre', async () => {
	const { completeCsp } = await import('#lib/csp.js');
	const policy =
		"default-src 'self'; connect-src 'self'; img-src 'self' data:; script-src 'self' 'nonce-x'";
	assert.equal(
		completeCsp(policy, { host: 'desk.lan:3000', logo: 'https://cdn.example.org/logo.svg' }),
		"default-src 'self'; connect-src 'self' ws://desk.lan:3000 wss://desk.lan:3000; img-src 'self' data: https://cdn.example.org; script-src 'self' 'nonce-x'"
	);
	// Un logo du dossier static/ ou illisible ne change rien.
	assert.equal(completeCsp(policy, { host: '', logo: '/logo.png' }), policy);
	assert.equal(completeCsp(policy, { host: '', logo: 'https://' }), policy);
});
