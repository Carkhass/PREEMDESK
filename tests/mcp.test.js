import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL_VERSIONS, answer, toolOf } from '#lib/assistant/mcp.js';

const server = {
	version: 'v0.2.0',
	tools: () => [toolOf({ name: 'status', description: 'État', params: { type: 'object' } })],
	/** @param {string} name @param {any} args */
	call: async (name, args) => {
		if (args.fail) throw new Error('Conteneur introuvable : x');
		return { ok: true, name };
	}
};

test('mcp : la version du client si on la parle, sinon la nôtre', async () => {
	const known = await answer(
		{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
		server
	);
	assert.equal(known?.result.protocolVersion, '2025-06-18');
	assert.equal(known?.result.serverInfo.name, 'preemdesk');
	assert.deepEqual(known?.result.capabilities, { tools: { listChanged: false } });
	const other = await answer(
		{ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2099-01-01' } },
		server
	);
	assert.equal(other?.result.protocolVersion, PROTOCOL_VERSIONS[0]);
});

test('mcp : outils en lecture seule, erreurs dites au modèle', async () => {
	const list = await answer({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, server);
	assert.deepEqual(list?.result.tools[0].annotations, { readOnlyHint: true, openWorldHint: false });
	const call = await answer(
		{ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'status', arguments: {} } },
		server
	);
	assert.deepEqual(JSON.parse(call?.result.content[0].text), { ok: true, name: 'status' });
	const failed = await answer(
		{
			jsonrpc: '2.0',
			id: 5,
			method: 'tools/call',
			params: { name: 'status', arguments: { fail: 1 } }
		},
		server
	);
	assert.equal(failed?.result.isError, true);
	assert.equal(failed?.result.content[0].text, 'Conteneur introuvable : x');
	const unknown = await answer(
		{ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'shell' } },
		server
	);
	assert.equal(unknown?.error.code, -32602);
});

test('mcp : une notification sans réponse, une méthode inconnue refusée', async () => {
	assert.equal(await answer({ jsonrpc: '2.0', method: 'notifications/initialized' }, server), null);
	assert.equal(
		(await answer({ jsonrpc: '2.0', id: 7, method: 'resources/list' }, server))?.error.code,
		-32601
	);
	assert.equal((await answer({ id: 8, method: 'ping' }, server))?.error.code, -32600);
});
