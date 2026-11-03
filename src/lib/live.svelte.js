/**
 * Simule le temps réel de la maquette (P0) : flux du terminal, charge CPU et glitch de
 * l'événement caméra. Le SSE de `/api/stream` (P2) remplacera ce module.
 * @param {{ kind: string, text: string }[]} feed
 */
export function createMockLive(feed) {
	const state = $state({
		/** @type {{ kind: string, text: string, ts: string }[] | null} */
		lines: null,
		/** @type {number | null} */
		cpu: null,
		cameraEvent: false
	});

	/**
	 * @param {{ kind: string, text: string, ts: string }[]} initialLines
	 */
	function start(initialLines) {
		if (!feed.length) return () => {};
		let next = initialLines.length;
		let tick = 0;
		let lines = initialLines;
		const timer = setInterval(() => {
			state.cameraEvent = false;
			if (tick % 2 === 0) {
				const line = feed[next % feed.length];
				const ts = new Date().toLocaleTimeString('fr-FR');
				lines = [...lines, { ...line, ts }].slice(-14);
				state.lines = lines;
				state.cameraEvent = line.kind === 'alert';
				next += 1;
			}
			state.cpu = 9 + Math.round(Math.random() * 8);
			tick += 1;
		}, 1000);
		return () => clearInterval(timer);
	}

	return { state, start };
}
