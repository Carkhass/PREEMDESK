<script>
	import { t } from '#lib/i18n/t.js';

	/**
	 * Infobulle de guidage pas-à-pas au premier démarrage (après la 1re API, tant que le premier desk
	 * est encore vide). Se positionne dynamiquement sur la cible `[data-coach="…"]`, sans jamais
	 * bloquer le clic sur celle-ci.
	 * @type {{
	 *   step: number,
	 *   total: number,
	 *   selector: string,
	 *   title: string,
	 *   body: string,
	 *   ondismiss: () => void
	 * }}
	 */
	let { step, total, selector, title, body, ondismiss } = $props();

	/** @type {HTMLElement | undefined} */
	let bubble = $state();
	/** @type {{ top: number, left: number, arrowLeft: number, above: boolean, ring: { top: number, left: number, width: number, height: number } } | null} */
	let pos = $state(null);

	function measure() {
		const target = document.querySelector(selector);
		if (!(target instanceof HTMLElement)) {
			pos = null;
			return;
		}
		const rect = target.getBoundingClientRect();
		if (rect.width === 0 && rect.height === 0) {
			pos = null;
			return;
		}
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const bw = bubble?.offsetWidth || 290;
		const bh = bubble?.offsetHeight || 120;
		const margin = 12;
		const gap = 12;

		const centerX = rect.left + rect.width / 2;
		let left = Math.max(margin, Math.min(vw - bw - margin, centerX - bw / 2));

		const roomBelow = vh - rect.bottom - gap;
		const above = roomBelow < bh + margin && rect.top > bh + gap + margin;
		const top = Math.max(margin, above ? rect.top - bh - gap : rect.bottom + gap);

		// Évite de recouvrir le tiroir Bibliothèque s'il est docké à droite.
		const drawer = document.getElementById('edit-library')?.getBoundingClientRect();
		if (drawer && top < drawer.bottom && top + bh > drawer.top && left + bw > drawer.left) {
			left = Math.max(margin, drawer.left - bw - gap);
		}
		const arrowLeft = Math.max(18, Math.min(bw - 18, centerX - left));

		pos = {
			top,
			left,
			arrowLeft,
			above,
			ring: {
				top: rect.top - 4,
				left: rect.left - 4,
				width: rect.width + 8,
				height: rect.height + 8
			}
		};
	}

	$effect(() => {
		void [selector, step, title, body];
		const raf = requestAnimationFrame(measure);
		// La barre d'édition glisse depuis le haut : on remesure une fois l'animation posée.
		const settled = setTimeout(measure, 260);
		const onMove = () => measure();
		window.addEventListener('resize', onMove);
		window.addEventListener('scroll', onMove, true);
		return () => {
			cancelAnimationFrame(raf);
			clearTimeout(settled);
			window.removeEventListener('resize', onMove);
			window.removeEventListener('scroll', onMove, true);
		};
	});
</script>

{#if pos}
	<div
		class="coach-ring"
		aria-hidden="true"
		style="top:{pos.ring.top}px;left:{pos.ring.left}px;width:{pos.ring.width}px;height:{pos.ring
			.height}px"
	></div>
	<aside
		bind:this={bubble}
		class="coach"
		class:above={pos.above}
		role="status"
		aria-live="polite"
		style="top:{pos.top}px;left:{pos.left}px;--arrow-left:{pos.arrowLeft}px"
	>
		<span class="coach-arrow" aria-hidden="true"></span>
		<div class="coach-head font-mono">
			<span class="coach-step">{t('GUIDE {n}/{total}', { n: step, total })}</span>
			<button type="button" class="coach-skip" onclick={ondismiss}>{t('PASSER')}</button>
		</div>
		<p class="coach-title">{title}</p>
		<p class="coach-body">{body}</p>
	</aside>
{/if}

<style>
	:global(body:has(#appearance:popover-open, #edit-desks:popover-open)) :is(.coach, .coach-ring) {
		display: none;
	}
	.coach-ring {
		position: fixed;
		z-index: 65;
		pointer-events: none;
		border: 2px solid var(--acc);
		box-shadow: 0 0 14px color-mix(in srgb, var(--acc) 55%, transparent);
		animation: coach-pulse 1.8s ease-in-out infinite;
	}
	@keyframes coach-pulse {
		0%,
		100% {
			opacity: 0.95;
			transform: scale(1);
		}
		50% {
			opacity: 0.45;
			transform: scale(1.03);
		}
	}
	.coach {
		position: fixed;
		z-index: 66;
		width: min(19rem, calc(100vw - 1.5rem));
		padding: 0.75rem 0.9rem 0.85rem;
		background: rgb(9 12 20 / 0.96);
		border: 1px solid color-mix(in srgb, var(--acc) 70%, transparent);
		box-shadow: 0 14px 36px rgb(0 0 0 / 0.72);
		color: var(--color-ink);
	}
	.coach-arrow {
		position: absolute;
		left: var(--arrow-left);
		top: -6px;
		width: 10px;
		height: 10px;
		background: rgb(9 12 20 / 0.96);
		border-left: 1px solid color-mix(in srgb, var(--acc) 70%, transparent);
		border-top: 1px solid color-mix(in srgb, var(--acc) 70%, transparent);
		transform: translateX(-50%) rotate(45deg);
	}
	.coach.above .coach-arrow {
		top: auto;
		bottom: -6px;
		border-left: none;
		border-top: none;
		border-right: 1px solid color-mix(in srgb, var(--acc) 70%, transparent);
		border-bottom: 1px solid color-mix(in srgb, var(--acc) 70%, transparent);
	}
	.coach-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 0.4rem;
		font-size: 0.66rem;
		letter-spacing: 0.14em;
	}
	.coach-step {
		color: #06070c;
		background: var(--acc);
		padding: 0.12rem 0.48rem;
		font-weight: 700;
	}
	.coach-skip {
		background: transparent;
		border: none;
		color: var(--color-label);
		cursor: pointer;
		font-size: 0.64rem;
		letter-spacing: 0.12em;
		padding: 0.1rem 0.25rem;
	}
	.coach-skip:hover {
		color: var(--color-bright);
	}
	.coach-title {
		margin: 0 0 0.25rem;
		font-size: 0.92rem;
		font-weight: 700;
		color: var(--color-bright);
	}
	.coach-body {
		margin: 0;
		font-size: 0.8rem;
		line-height: 1.4;
		color: var(--color-ink);
	}
</style>
