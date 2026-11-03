import { BEAT_SECONDS } from './ecg.js';

const FREQUENCY = 960;
const LEVEL = 0.07;

/** @type {AudioContext | undefined} */
let audio;

/**
 * Le navigateur refuse le son tant qu'on n'a pas cliqué sur la page : on essaie sans insister.
 * @returns {AudioContext | null}
 */
function context() {
	try {
		audio ??= new AudioContext();
		audio.resume().catch(() => {});
		return audio.state === 'closed' ? null : audio;
	} catch {
		return null;
	}
}

/**
 * @param {AudioContext} output
 * @param {number} start
 * @param {number} length
 */
function beep(output, start, length) {
	const oscillator = output.createOscillator();
	const gain = output.createGain();
	const t = output.currentTime + start;
	oscillator.type = 'sine';
	oscillator.frequency.value = FREQUENCY;
	gain.gain.setValueAtTime(0.0001, t);
	gain.gain.exponentialRampToValueAtTime(LEVEL, t + 0.02);
	gain.gain.setValueAtTime(LEVEL, t + Math.max(0.03, length - 0.3));
	gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
	oscillator.connect(gain).connect(output.destination);
	oscillator.start(t);
	oscillator.stop(t + length);
}

/** Bip continu d'environ 3 s, façon moniteur, à l'apparition d'une alerte critique. */
export function playFlatline() {
	const output = context();
	if (output) beep(output, 0, 3.1);
}

/** Le cœur repart : trois bips courts, au rythme des battements. */
export function playRecovery() {
	const output = context();
	if (!output) return;
	for (const start of [0, BEAT_SECONDS, BEAT_SECONDS * 2]) beep(output, start, 0.14);
}
