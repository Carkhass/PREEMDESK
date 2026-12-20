<script>
	import { version } from '$app/env';
	import { invalidateAll } from '$app/navigation';
	import { t } from '#lib/i18n/t.js';
	import { themeVars } from '#lib/theme/themes.js';
	import LcdPanel from '#lib/ui/LcdPanel.svelte';
	import { parseDataKey } from '#lib/config/instances.js';
	import { cardRefresh } from '#lib/widgets/refresh.js';

	let { data } = $props();

	let page = $state(0);
	// svelte-ignore state_referenced_locally
	let widgets = $state(
		/** @type {Record<string, { data: any, status: string }>} */ ({ ...data.widgets })
	);
	// svelte-ignore state_referenced_locally
	let revision = data.revision;

	$effect(() => {
		widgets = { ...data.widgets };
		revision = data.revision;
	});

	// Applique les variables CSS du thème Preemdesk (et épaisseur/couleur de liseré).
	$effect(() => {
		const root = document.documentElement;
		const app = data.appearance;
		const vars = themeVars(app);
		for (const pair of vars.split(';')) {
			const [k, v] = pair.split(':');
			if (k && v) root.style.setProperty(k, v);
		}
		root.style.setProperty('--edge-w', `${app.cardEdge ?? 1}px`);
		root.style.setProperty(
			'--edge-c',
			app.cardEdgeColor === 'accent'
				? 'var(--acc)'
				: app.cardEdgeColor === 'second'
					? 'var(--sec)'
					: 'var(--color-line)'
		);
		root.style.setProperty('--glow', String((app.glowLevel ?? 100) / 100));
		if (app.glow === false) root.style.setProperty('--no-glow', 'none');
		else root.style.removeProperty('--no-glow');
	});

	// Polling en direct de chaque clé de données du panel, au rythme naturel de son widget.
	$effect(() => {
		if (data.demo) return;
		const keys = data.keys;
		const rate = data.appearance.refreshRate;
		/** @type {ReturnType<typeof setInterval>[]} */
		const timers = [];
		for (const key of keys) {
			const { type } = parseDataKey(key);
			const everyMs = Math.max(5, cardRefresh(type, null, rate)) * 1000;
			const id = setInterval(async () => {
				if (document.hidden) return;
				try {
					const res = await fetch(`/api/widgets/${encodeURIComponent(key)}`);
					if (!res.ok) return;
					const payload = await res.json();
					widgets = { ...widgets, [key]: { data: payload.data, status: payload.status } };
					if (payload.revision && payload.revision !== revision) {
						revision = payload.revision;
						await invalidateAll();
					}
				} catch {
					// Réseau momentanément coupé : on garde le dernier relevé jusqu'au suivant.
				}
			}, everyMs);
			timers.push(id);
		}
		// Vérifie aussi les changements de config du panel (édition à chaud depuis le Studio `/panels`).
		const verId = setInterval(async () => {
			if (document.hidden) return;
			try {
				const res = await fetch('/api/version');
				if (!res.ok) return;
				const body = await res.json();
				// Nouveau build (image mise à jour) : l'écran recharge son code, personne n'y tape.
				if (body.version && body.version !== version) {
					location.reload();
					return;
				}
				if (body.revision && body.revision !== revision) {
					revision = body.revision;
					await invalidateAll();
				}
			} catch {
				// Ignoré.
			}
		}, 10_000);
		timers.push(verId);
		return () => timers.forEach((id) => clearInterval(id));
	});

	/** Navigation clavier flèches gauche/droite (utile en kiosque ou débug). @param {KeyboardEvent} event */
	function onKeydown(event) {
		const total = data.panel.pages?.length ?? 1;
		if (total <= 1) return;
		if (event.key === 'ArrowRight') page = (page + 1) % total;
		else if (event.key === 'ArrowLeft') page = (page - 1 + total) % total;
	}
</script>

<svelte:head>
	<title>{data.panel.name} · {data.title}</title>
</svelte:head>

<svelte:window onkeydown={onKeydown} />

<main class="panel-viewport" aria-label={t('Panel LCD {name}', { name: data.panel.name })}>
	<LcdPanel
		panel={data.panel}
		{widgets}
		title={data.title}
		gaugeStyle={data.appearance.gaugeStyle}
		{page}
		onpage={(next) => (page = next)}
	/>
</main>

<style>
	.panel-viewport {
		width: 100vw;
		height: 100vh;
		overflow: hidden;
		background: #000;
	}
</style>
