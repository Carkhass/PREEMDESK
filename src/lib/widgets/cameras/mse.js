/**
 * Le vrai direct d'une caméra dans une balise `<video>` : le serveur relaie le WebSocket MSE de go2rtc
 * (`/api/cameras/<id>/mse`), le navigateur assemble la vidéo lui-même (MediaSource, ou ManagedMediaSource
 * sur Safari iOS 17.1 et plus). Le protocole est celui de go2rtc : on annonce les formats qu'on sait lire,
 * il répond par le sien, puis envoie la vidéo en morceaux de MP4.
 */

/** La vidéo seulement : le son d'une caméra n'a rien à faire sur un tableau de bord, et pèse. */
const CODECS = ['avc1.640029', 'avc1.64002A', 'avc1.640033', 'hvc1.1.6.L153.B0'];
/** Derrière le direct de plus que ça, la vidéo saute au présent. */
const MAX_LAG_S = 2;
/** La mémoire tampon gardée : au-delà, le début s'efface. */
const KEEP_S = 10;

/** @returns {any} */
const mediaSource = () => {
	if (typeof window === 'undefined') return null;
	const found = /** @type {any} */ (window);
	return found.ManagedMediaSource ?? found.MediaSource ?? null;
};

/** Le navigateur sait-il lire le vrai direct ? */
export const canPlayMse = () => !!mediaSource();

/**
 * Lance le direct dans `video`. Rend la fonction qui l'arrête ; `onfail` est appelé une fois si le direct
 * ne vient pas ou s'interrompt (pas de go2rtc, format illisible, réseau), pour revenir aux images.
 * @param {HTMLVideoElement} video
 * @param {string} id La caméra.
 * @param {'main' | 'sub'} quality
 * @param {() => void} onfail
 */
export function playMse(video, id, quality, onfail) {
	const Source = mediaSource();
	if (!Source) {
		onfail();
		return () => {};
	}
	const source = new Source();
	let stopped = false;
	/** @type {WebSocket | undefined} */
	let socket;
	/** @type {SourceBuffer | undefined} */
	let buffer;
	/** @type {ArrayBuffer[]} */
	const queue = [];
	let trim = false;

	const fail = () => {
		if (stopped) return;
		stop();
		onfail();
	};

	const pump = () => {
		// Arrêté, le tampon a quitté la vidéo : le lire lèverait une erreur.
		if (stopped || !buffer || buffer.updating) return;
		const ranges = buffer.buffered;
		if (ranges.length) {
			const start = ranges.start(0);
			const end = ranges.end(ranges.length - 1);
			if (end - video.currentTime > MAX_LAG_S) video.currentTime = end - 0.2;
			if (trim && end - start > KEEP_S * 2 && video.currentTime - start > KEEP_S) {
				trim = false;
				buffer.remove(start, end - KEEP_S);
				return;
			}
		}
		const next = queue.shift();
		if (!next) return;
		try {
			buffer.appendBuffer(next);
			trim = true;
		} catch {
			fail();
		}
	};

	source.addEventListener(
		'sourceopen',
		() => {
			const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
			socket = new WebSocket(
				`${protocol}//${location.host}/api/cameras/${encodeURIComponent(id)}/mse?q=${quality}`
			);
			socket.binaryType = 'arraybuffer';
			socket.addEventListener('open', () => {
				const value = CODECS.filter((codec) =>
					Source.isTypeSupported(`video/mp4; codecs="${codec}"`)
				).join();
				socket?.send(JSON.stringify({ type: 'mse', value }));
			});
			socket.addEventListener('message', (event) => {
				if (typeof event.data !== 'string') {
					queue.push(event.data);
					return pump();
				}
				let message;
				try {
					message = JSON.parse(event.data);
				} catch {
					return;
				}
				if (message?.type === 'error') return fail();
				if (message?.type !== 'mse' || buffer) return;
				try {
					buffer = source.addSourceBuffer(String(message.value));
					/** @type {SourceBuffer} */ (buffer).mode = 'segments';
					buffer?.addEventListener('updateend', pump);
				} catch {
					fail();
				}
			});
			socket.addEventListener('close', fail);
			socket.addEventListener('error', fail);
		},
		{ once: true }
	);

	video.muted = true;
	video.playsInline = true;
	// ManagedMediaSource (Safari) veut `srcObject` et pas d'AirPlay ; MediaSource, une adresse blob:.
	if (/** @type {any} */ (window).ManagedMediaSource && source instanceof Source) {
		video.disableRemotePlayback = true;
		/** @type {any} */ (video).srcObject = source;
	} else {
		video.src = URL.createObjectURL(source);
	}
	video.play().catch(() => {});

	function stop() {
		stopped = true;
		socket?.close();
		try {
			if (source.readyState === 'open') source.endOfStream();
		} catch {
			// Déjà fermée.
		}
		if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
		video.removeAttribute('src');
		/** @type {any} */ (video).srcObject = null;
		video.load();
	}
	return stop;
}
