/**
 * Micro-sons tactiles d'interface — profil « Blackwall // Overclock » (Web Audio API pur, aucun fichier).
 * Synthèse FM métallique, impulsion sub magnétique, micro-étincelle filtrée et micro-espace stéréo.
 * Désactivé par défaut (`appearance.uiSound`).
 *
 * @typedef {'desk' | 'tab' | 'open' | 'close' | 'drop' | 'lock' | 'confirm' | 'tick'} UiSound
 */

/** @type {AudioContext | undefined} */
let audio;
/** @type {GainNode | undefined} */
let bus;
let enabled = false;
let lastAt = 0;

const MIN_GAP_MS = 35;
const MASTER_GAIN = 0.34;

/**
 * Active ou coupe les sons d'interface (suivi depuis `appearance.uiSound`).
 * @param {boolean} on
 */
export function setUiSound(on) {
	enabled = Boolean(on);
}

/**
 * Crée un bus maître stéréo avec une micro-réverbe à 4 réflexions précoces (95 ms),
 * pour donner de l'espace sans traîne ni charge CPU.
 * @param {AudioContext} ctx
 */
function buildBus(ctx) {
	const input = ctx.createGain();
	input.gain.value = MASTER_GAIN;

	const dry = ctx.createGain();
	dry.gain.value = 1;
	input.connect(dry).connect(ctx.destination);

	try {
		const sr = ctx.sampleRate;
		const len = Math.floor(sr * 0.11);
		const ir = ctx.createBuffer(2, len, sr);
		const L = ir.getChannelData(0);
		const R = ir.getChannelData(1);
		/** @type {[number, number, number][]} */
		const taps = [
			[0.017, 0.42, -0.7],
			[0.035, 0.28, 0.75],
			[0.058, 0.19, -0.55],
			[0.089, 0.12, 0.6]
		];
		for (const [sec, gain, pan] of taps) {
			const idx = Math.floor(sec * sr);
			if (idx < len) {
				L[idx] += gain * (0.5 - pan * 0.4);
				R[idx] += gain * (0.5 + pan * 0.4);
			}
		}
		const convolver = ctx.createConvolver();
		convolver.buffer = ir;
		const damp = ctx.createBiquadFilter();
		damp.type = 'lowpass';
		damp.frequency.value = 4000;
		const wet = ctx.createGain();
		wet.gain.value = 0.28;
		input.connect(convolver).connect(damp).connect(wet).connect(ctx.destination);
	} catch {
		// Si ConvolverNode échoue, le bus sec suffit.
	}

	return input;
}

/** @returns {{ ctx: AudioContext, out: GainNode } | null} */
function ready() {
	if (typeof AudioContext === 'undefined') return null;
	try {
		if (!audio) {
			audio = new AudioContext();
			bus = buildBus(audio);
		}
		if (audio.state === 'suspended') audio.resume().catch(() => {});
		if (audio.state === 'closed' || !bus) return null;
		return { ctx: audio, out: bus };
	} catch {
		return null;
	}
}

/**
 * Route un nœud vers le bus maître avec panoramique stéréo optionnel.
 * @param {AudioContext} ctx
 * @param {AudioNode} node
 * @param {GainNode} out
 * @param {number} pan
 */
function route(ctx, node, out, pan) {
	if (pan && typeof ctx.createStereoPanner === 'function') {
		const panner = ctx.createStereoPanner();
		panner.pan.value = pan;
		node.connect(panner).connect(out);
	} else {
		node.connect(out);
	}
}

/**
 * Synthèse FM métallique/holographique : porteuse + modulateur à ratio non entier, filtrée passe-bas.
 * @param {AudioContext} ctx
 * @param {GainNode} out
 * @param {{
 *   freq: number,
 *   freqEnd?: number,
 *   ratio?: number,
 *   index?: number,
 *   start?: number,
 *   dur: number,
 *   gain: number,
 *   pan?: number
 * }} opt
 */
function fm(ctx, out, { freq, freqEnd, ratio = 2.71, index = 2.0, start = 0, dur, gain, pan = 0 }) {
	const t0 = ctx.currentTime + start;
	const carrier = ctx.createOscillator();
	const mod = ctx.createOscillator();
	const modGain = ctx.createGain();
	const filter = ctx.createBiquadFilter();
	const amp = ctx.createGain();

	carrier.type = 'sine';
	carrier.frequency.setValueAtTime(freq, t0);
	mod.type = 'sine';
	mod.frequency.setValueAtTime(freq * ratio, t0);
	if (freqEnd && freqEnd !== freq) {
		carrier.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
		mod.frequency.exponentialRampToValueAtTime(freqEnd * ratio, t0 + dur);
	}

	const peakDev = Math.max(1, freq * index);
	modGain.gain.setValueAtTime(peakDev, t0);
	modGain.gain.exponentialRampToValueAtTime(Math.max(1, peakDev * 0.04), t0 + dur);

	filter.type = 'lowpass';
	filter.frequency.setValueAtTime(5800, t0);

	amp.gain.setValueAtTime(0.0001, t0);
	amp.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.004, dur * 0.2));
	amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

	mod.connect(modGain).connect(carrier.frequency);
	carrier.connect(filter).connect(amp);
	route(ctx, amp, out, pan);

	mod.start(t0);
	carrier.start(t0);
	mod.stop(t0 + dur + 0.01);
	carrier.stop(t0 + dur + 0.01);
}

/**
 * Impulsion sub-bass magnétique (courbe descendante filtrée à 220 Hz).
 * @param {AudioContext} ctx
 * @param {GainNode} out
 * @param {{ freq: number, freqEnd: number, start?: number, dur: number, gain: number, pan?: number }} opt
 */
function sub(ctx, out, { freq, freqEnd, start = 0, dur, gain, pan = 0 }) {
	const t0 = ctx.currentTime + start;
	const osc = ctx.createOscillator();
	const filter = ctx.createBiquadFilter();
	const amp = ctx.createGain();

	osc.type = 'sine';
	osc.frequency.setValueAtTime(freq, t0);
	if (freqEnd !== freq) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);

	filter.type = 'lowpass';
	filter.frequency.setValueAtTime(220, t0);

	amp.gain.setValueAtTime(0.0001, t0);
	amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.004);
	amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

	osc.connect(filter).connect(amp);
	route(ctx, amp, out, pan);

	osc.start(t0);
	osc.stop(t0 + dur + 0.01);
}

/**
 * Étincelle / clic matériel à grain bit-glint filtré passe-bande.
 * @param {AudioContext} ctx
 * @param {GainNode} out
 * @param {{
 *   start?: number,
 *   dur: number,
 *   gain: number,
 *   fStart: number,
 *   fEnd: number,
 *   q?: number,
 *   pan?: number,
 *   bits?: number,
 *   hold?: number,
 *   clickFreq?: number
 * }} opt
 */
function spark(
	ctx,
	out,
	{ start = 0, dur, gain, fStart, fEnd, q = 5.5, pan = 0, bits = 6, hold = 3, clickFreq = 0 }
) {
	const t0 = ctx.currentTime + start;
	const samples = Math.max(1, Math.floor(ctx.sampleRate * dur));
	const buffer = ctx.createBuffer(1, samples, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	const step = Math.pow(2, bits - 1);
	let seed = Math.floor(fStart * 17) + 8831;
	let held = 0;

	for (let i = 0; i < samples; i++) {
		seed = (seed * 1664525 + 1013904223) >>> 0;
		const n = (seed / 0xffffffff) * 2 - 1;
		const u = i / samples;
		const raw = clickFreq
			? (n * 0.55 + Math.sin((2 * Math.PI * clickFreq * i) / ctx.sampleRate) * 0.45) *
				Math.exp(-u * 11)
			: n * Math.sin(Math.PI * u) * Math.exp(-u * 3.8);
		if (i % hold === 0) held = Math.round(raw * step) / step;
		data[i] = raw * 0.65 + held * 0.35;
	}

	const src = ctx.createBufferSource();
	src.buffer = buffer;

	const filter = ctx.createBiquadFilter();
	filter.type = 'bandpass';
	filter.frequency.setValueAtTime(fStart, t0);
	if (fEnd !== fStart) filter.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);
	filter.Q.setValueAtTime(q, t0);

	const amp = ctx.createGain();
	amp.gain.setValueAtTime(gain, t0);
	amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

	src.connect(filter).connect(amp);
	route(ctx, amp, out, pan);
	src.start(t0);
}

/**
 * Joue un micro-son d'interface si `appearance.uiSound` est actif (ou `force` à l'activation du réglage).
 * @param {UiSound} kind
 * @param {{ force?: boolean, dir?: number }} [options]
 */
export function playUi(kind, { force = false, dir = 0 } = {}) {
	if (!enabled && !force) return;
	const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
	if (!force && now - lastAt < MIN_GAP_MS) return;
	lastAt = now;

	const engine = ready();
	if (!engine) return;
	const { ctx, out } = engine;

	switch (kind) {
		case 'desk': {
			// Impulsion sub + étincelle cyan directionnelle + harmonique FM montante.
			const shift = dir > 0 ? 1.07 : dir < 0 ? 0.93 : 1;
			sub(ctx, out, { freq: 120 * shift, freqEnd: 58 * shift, dur: 0.14, gain: 0.42, pan: -0.2 });
			spark(ctx, out, {
				dur: 0.065,
				gain: 0.24,
				fStart: 700 * shift,
				fEnd: 4200 * shift,
				q: 6.0,
				pan: 0.2,
				hold: 4
			});
			fm(ctx, out, {
				freq: 392 * shift,
				freqEnd: 554.37 * shift,
				ratio: 2.71,
				index: 2.2,
				start: 0.02,
				dur: 0.1,
				gain: 0.17,
				pan: 0.2
			});
			break;
		}
		case 'tab':
			spark(ctx, out, {
				dur: 0.008,
				gain: 0.24,
				fStart: 4500,
				fEnd: 2900,
				q: 2.4,
				clickFreq: 4100
			});
			fm(ctx, out, { freq: 783.99, ratio: 2.71, index: 2.1, dur: 0.055, gain: 0.17 });
			break;
		case 'tick':
			spark(ctx, out, {
				dur: 0.006,
				gain: 0.2,
				fStart: 5200,
				fEnd: 3400,
				q: 2.4,
				bits: 5,
				clickFreq: 4800
			});
			fm(ctx, out, { freq: 1046.5, ratio: 2.71, index: 1.5, dur: 0.032, gain: 0.13 });
			break;
		case 'open':
			// Double impulsion de verrouillage cyberdeck + sub montant.
			sub(ctx, out, { freq: 65.41, freqEnd: 110, dur: 0.14, gain: 0.36, pan: -0.2 });
			fm(ctx, out, { freq: 523.25, ratio: 2.71, index: 2.3, dur: 0.042, gain: 0.18, pan: -0.25 });
			fm(ctx, out, {
				freq: 622.25,
				ratio: 2.71,
				index: 2.1,
				start: 0.032,
				dur: 0.045,
				gain: 0.18
			});
			fm(ctx, out, {
				freq: 783.99,
				ratio: 1.504,
				index: 1.4,
				start: 0.07,
				dur: 0.2,
				gain: 0.22,
				pan: 0.25
			});
			break;
		case 'close':
			spark(ctx, out, {
				dur: 0.06,
				gain: 0.22,
				fStart: 3800,
				fEnd: 700,
				q: 5.5,
				pan: 0.15,
				hold: 4
			});
			fm(ctx, out, {
				freq: 554.37,
				freqEnd: 329.63,
				ratio: 2.71,
				index: 1.9,
				dur: 0.11,
				gain: 0.18,
				pan: -0.15
			});
			break;
		case 'drop':
			// Impact sub « shard » + claquement métallique.
			sub(ctx, out, { freq: 155, freqEnd: 40, dur: 0.15, gain: 0.54 });
			spark(ctx, out, {
				dur: 0.013,
				gain: 0.3,
				fStart: 1900,
				fEnd: 1200,
				q: 2.4,
				hold: 4,
				clickFreq: 1700
			});
			fm(ctx, out, {
				freq: 932.33,
				ratio: 3.14,
				index: 2.4,
				start: 0.015,
				dur: 0.06,
				gain: 0.17,
				pan: 0.15
			});
			break;
		case 'lock':
			spark(ctx, out, {
				dur: 0.006,
				gain: 0.26,
				fStart: 4800,
				fEnd: 3100,
				q: 2.4,
				pan: -0.2,
				clickFreq: 4400
			});
			fm(ctx, out, { freq: 783.99, ratio: 2.71, index: 2.5, dur: 0.04, gain: 0.19, pan: -0.2 });
			spark(ctx, out, {
				start: 0.048,
				dur: 0.006,
				gain: 0.26,
				fStart: 5400,
				fEnd: 3500,
				q: 2.4,
				pan: 0.2,
				clickFreq: 5000
			});
			fm(ctx, out, {
				freq: 1046.5,
				ratio: 2.71,
				index: 2.1,
				start: 0.048,
				dur: 0.08,
				gain: 0.21,
				pan: 0.2
			});
			break;
		case 'confirm':
			// Tension phrygienne sombre (C5 -> Db5 -> G5) + étincelle cyan + sub.
			sub(ctx, out, { freq: 65.41, freqEnd: 65.41, dur: 0.26, gain: 0.36 });
			fm(ctx, out, { freq: 523.25, ratio: 2.71, index: 1.8, dur: 0.08, gain: 0.19, pan: -0.25 });
			fm(ctx, out, {
				freq: 554.37,
				ratio: 2.71,
				index: 1.7,
				start: 0.05,
				dur: 0.08,
				gain: 0.17
			});
			fm(ctx, out, {
				freq: 783.99,
				ratio: 1.503,
				index: 1.2,
				start: 0.11,
				dur: 0.32,
				gain: 0.24,
				pan: 0.25
			});
			spark(ctx, out, {
				start: 0.11,
				dur: 0.09,
				gain: 0.18,
				fStart: 1600,
				fEnd: 5600,
				q: 5.2,
				pan: 0.25
			});
			break;
	}
}
