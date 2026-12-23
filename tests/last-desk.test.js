import assert from 'node:assert/strict';
import test from 'node:test';
import { dashboardReturnHref, rememberDesk } from '../src/lib/ui/last-desk.js';

/** Simule un `sessionStorage` minimal en mémoire. @param {() => void} fn */
function withSessionStorage(fn) {
	const store = new Map();
	const prev = globalThis.sessionStorage;
	// @ts-ignore Mock minimal de Storage pour le test unitaire.
	globalThis.sessionStorage = {
		getItem: (k) => (store.has(k) ? store.get(k) : null),
		setItem: (k, v) => store.set(k, String(v)),
		removeItem: (k) => store.delete(k)
	};
	try {
		fn();
	} finally {
		globalThis.sessionStorage = prev;
	}
}

test('last-desk : mémorise le desk courant, efface sur PULSE et sécurise les identifiants', () => {
	withSessionStorage(() => {
		assert.equal(dashboardReturnHref(''), '/');

		rememberDesk('homelab');
		assert.equal(dashboardReturnHref(''), '/?desk=homelab');

		// Retour sur PULSE (desk d'atterrissage) : revient à la racine.
		rememberDesk(null);
		assert.equal(dashboardReturnHref(''), '/');

		// Paramètre ?from= prioritaire sur la session, mais filtré contre toute injection.
		rememberDesk('media');
		assert.equal(dashboardReturnHref('?from=infra'), '/?desk=infra');
		assert.equal(dashboardReturnHref('?from='), '/');
		assert.equal(dashboardReturnHref('?from=../../evil'), '/');

		// Identifiant invalide ignoré dans sessionStorage.
		rememberDesk('pas valide!');
		assert.equal(dashboardReturnHref(''), '/');
	});
});
