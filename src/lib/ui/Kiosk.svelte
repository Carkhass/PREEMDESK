<script>
	import { SHIFT_MS, SHIFT_PX, WAKE_MS, isAsleep } from '#lib/kiosk.js';
	import { t } from '#lib/i18n/t.js';

	/**
	 * Ce que fait un écran dédié, selon son adresse (`kioskOptions`) : tourner entre les desks, se décaler
	 * de quelques pixels, s'éteindre la nuit. Rien de tout ça sans le paramètre qui le demande.
	 * @type {{
	 *   options: ReturnType<typeof import('#lib/kiosk.js').kioskOptions>,
	 *   paused?: boolean,
	 *   onnext: () => void
	 * }}
	 */
	let { options, paused = false, onnext } = $props();

	let lastActivity = 0;
	let asleep = $state(false);
	let wokenUntil = 0;

	$effect(() => {
		const seconds = options.rotate;
		if (!seconds) return;
		const mark = () => (lastActivity = Date.now());
		const events = ['pointerdown', 'keydown', 'wheel'];
		for (const name of events) addEventListener(name, mark, { passive: true });
		// Quelqu'un s'en sert (ou le mode édition est ouvert) : le desk ne lui file pas sous le nez.
		const timer = setInterval(() => {
			if (!paused && !asleep && Date.now() - lastActivity > seconds * 1000) onnext();
		}, seconds * 1000);
		return () => {
			clearInterval(timer);
			for (const name of events) removeEventListener(name, mark);
		};
	});

	$effect(() => {
		if (!options.shift) return;
		const root = document.documentElement.style;
		const move = () => {
			const step = () => Math.round(Math.random() * 2 * SHIFT_PX) - SHIFT_PX;
			root.setProperty('--kiosk-shift', `${step()}px ${step()}px`);
		};
		move();
		const timer = setInterval(move, SHIFT_MS);
		return () => {
			clearInterval(timer);
			root.removeProperty('--kiosk-shift');
		};
	});

	$effect(() => {
		const sleep = options.sleep;
		if (!sleep) return;
		const check = () => (asleep = Date.now() > wokenUntil && isAsleep(sleep, new Date()));
		check();
		const timer = setInterval(check, 30_000);
		return () => clearInterval(timer);
	});

	function wake() {
		wokenUntil = Date.now() + WAKE_MS;
		asleep = false;
	}
</script>

{#if asleep}
	<button
		type="button"
		class="sleep"
		aria-label={t('Écran en veille : touche pour le rallumer')}
		onclick={wake}
	></button>
{/if}

<style>
	/* Noir franc : sur un OLED, les pixels s'éteignent. Au-dessus de tout, bandeau compris. */
	.sleep {
		position: fixed;
		inset: 0;
		z-index: 1000;
		border: 0;
		background: #000;
		cursor: none;
	}
</style>
