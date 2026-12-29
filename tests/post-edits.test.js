import assert from 'node:assert/strict';
import { test } from 'node:test';
import { postEdits } from '#lib/ui/post-edits.js';

/** Un faux serveur de config : il refuse une révision qui n'est plus la sienne, comme le vrai. */
function configServer() {
	const server = { revision: 1, seen: /** @type {any[]} */ ([]) };
	const request = /** @type {any} */ (
		async (/** @type {string} */ _, /** @type {{ body: string }} */ { body }) => {
			await new Promise((resolve) => setTimeout(resolve, 5));
			const edits = JSON.parse(body);
			if (edits.revision !== server.revision) return Response.json({}, { status: 409 });
			server.revision += 1;
			server.seen.push(edits.n);
			return Response.json({ revision: server.revision });
		}
	);
	return { server, request };
}

test('des clics rapides s’écrivent tous, dans l’ordre ; un changement venu d’ailleurs refuse toujours', async () => {
	const { server, request } = configServer();
	// La page n'a pas encore relu le fichier : les trois partent de la même révision.
	const results = await Promise.all([1, 2, 3].map((n) => postEdits(1, { n }, request)));
	assert.deepEqual(results, [null, null, null]);
	assert.deepEqual(server.seen, [1, 2, 3]);

	server.revision += 1;
	assert.match(String(await postEdits(4, { n: 4 }, request)), /changé entre-temps/);
	assert.deepEqual(server.seen, [1, 2, 3]);
});
