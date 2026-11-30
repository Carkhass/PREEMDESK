import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameLoop, STILL_MS } from '#lib/fx/frame-loop.js';

// Un faux navigateur : les images et les minuteries attendent qu'on les déclenche à la main.
function fakeBrowser() {
	/** @type {Map<number, Function>} */
	const frames = new Map();
	/** @type {{ wait: number, run: Function }[]} */
	const timers = [];
	/** @type {(entries: { isIntersecting: boolean }[]) => void} */
	let onView = () => {};
	let next = 0;
	Object.assign(globalThis, {
		requestAnimationFrame: (/** @type {Function} */ run) => (frames.set(++next, run), next),
		cancelAnimationFrame: (/** @type {number} */ id) => frames.delete(id),
		setTimeout: (/** @type {Function} */ run, /** @type {number} */ wait) =>
			timers.push({ wait, run }),
		clearTimeout: () => (timers.length = 0),
		IntersectionObserver: class {
			/** @param {typeof onView} callback */
			constructor(callback) {
				onView = callback;
			}
			observe() {}
			disconnect() {}
		}
	});
	return {
		frames,
		timers,
		/** @param {boolean} isIntersecting */
		view: (isIntersecting) => onView([{ isIntersecting }]),
		/** @param {number} now */
		paint(now) {
			const pending = [...frames.values()];
			frames.clear();
			for (const run of pending) run(now);
		}
	};
}

test("la boucle ne tourne qu'à l'écran, et attend le temps que rend chaque image", () => {
	const browser = fakeBrowser();
	/** @type {number | void} */
	let answer;
	const calls = /** @type {number[]} */ ([]);
	const stop = frameLoop(/** @type {Element} */ ({}), (now) => (calls.push(now), answer));

	browser.paint(1);
	assert.deepEqual(calls, [], 'rien avant de savoir si elle est visible');
	browser.view(true);
	browser.paint(2);
	assert.deepEqual(calls, [2]);
	assert.equal(browser.frames.size, 1, 'rien rendu : l’image suivante');

	answer = STILL_MS;
	browser.paint(3);
	assert.equal(browser.frames.size, 0, 'figée : plus d’image demandée');
	assert.equal(browser.timers[0].wait, STILL_MS);
	browser.timers[0].run();
	assert.equal(browser.frames.size, 1, 'la minuterie redemande une image');

	browser.view(false);
	assert.equal(browser.frames.size, 0, 'hors de l’écran : arrêtée');
	browser.view(true);
	stop();
	assert.equal(browser.frames.size, 0);
});
