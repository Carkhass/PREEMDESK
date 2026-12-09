<script>
	import { glitchCard } from '#lib/fx/glitch.js';
	import { playUi } from '#lib/fx/ui-sound.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import { holdNodePick } from '#lib/fx/node-pick.js';
	import { keyframesStyle, motionKeyframes } from '#lib/fx/path-motion.js';
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import ViewMenu from '#lib/ui/ViewMenu.svelte';
	import { layoutColumns, lensLinks, throughBox } from './layout.js';
	import { KIND_LOGOS, logoOf } from '../services/logos.js';
	import { linkTip, litNodes, overview } from './overview.js';
	import { separateLabels, traceLinks } from './route.js';
	import { getContext, tick, untrack } from 'svelte';
	import { TOPOLOGY_DETECT } from '#lib/ui/panel-context.js';
	import { formatRate } from '#lib/format.js';
	import { autoZoomTargets, zoomGraph, ZOOM_LENSES, zoomable } from './zoom.js';

	/**
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   tabs?: import('svelte').Snippet,
	 *   options?: { logos?: boolean },
	 *   picked?: string | null,
	 *   nodePick?: ReturnType<typeof import('#lib/fx/node-pick.js').createNodePick>
	 * }}
	 */
	let { data, status, tabs, options = {}, picked = null, nodePick } = $props();

	const STORAGE_KEY = 'preemdesk.flow.lens';
	/** @type {Record<string, string>} */
	const LENS_TITLES = {
		get acces() {
			return t('ACCÈS');
		},
		get entrant() {
			return t('ENTRANT');
		},
		get stockage() {
			return t('STOCKAGE');
		},
		get sortant() {
			return t('SORTANT');
		},
		get maison() {
			return t('MAISON');
		},
		get tout() {
			return t('TOUT');
		}
	};
	/** @type {Record<string, { color: string, dash?: string, name: string, quiet?: boolean, thick?: boolean }>} */
	const KINDS = {
		wan: {
			color: 'var(--d4)',
			get name() {
				return t('ligne Internet');
			},
			thick: true
		},
		https: {
			color: 'var(--acc)',
			get name() {
				return t('requêtes');
			}
		},
		http: {
			color: 'var(--acc)',
			get name() {
				return t('requêtes');
			}
		},
		tunnel: {
			color: 'var(--sec)',
			get name() {
				return t('tunnel');
			}
		},
		dns: {
			color: 'var(--color-label)',
			dash: '2 5',
			get name() {
				return t('résolution DNS');
			},
			quiet: true
		},
		storage: {
			color: 'var(--d3)',
			get name() {
				return t('stockage');
			}
		},
		mount: {
			color: 'var(--color-label)',
			get name() {
				return t('montage');
			}
		},
		backup: {
			color: 'var(--d3)',
			dash: '2 5',
			get name() {
				return t('sauvegarde');
			},
			quiet: true
		},
		vpn: {
			color: 'var(--sec)',
			get name() {
				return t('sortie VPN');
			},
			thick: true
		},
		mqtt: {
			color: 'var(--color-label)',
			get name() {
				return t('messages');
			}
		},
		rtsp: {
			color: 'var(--color-label)',
			get name() {
				return t('vidéo');
			}
		},
		other: {
			color: 'var(--color-label)',
			get name() {
				return t('flux local');
			}
		},
		// Le zoom sur une machine : ce que Caddy mesure, et le compteur de chaque conteneur.
		web: {
			color: 'var(--acc)',
			get name() {
				return t('par Caddy');
			}
		},
		container: {
			color: 'var(--color-ink)',
			get name() {
				return t('trafic du conteneur');
			}
		}
	};
	const QUIET = Object.keys(KINDS).filter((kind) => KINDS[kind].quiet);
	/** @type {Record<string, string>} */
	const NODE_COLORS = {
		proxy: 'var(--acc)',
		tunnel: 'var(--sec)',
		vpn: 'var(--sec)',
		nas: 'var(--d3)',
		dns: 'var(--sec)',
		internet: 'var(--d4)',
		clients: 'var(--d4)',
		device: 'var(--d3)',
		guest: 'var(--acc)',
		host: 'var(--acc)',
		broker: 'var(--d3)',
		service: 'var(--color-ink)'
	};

	let wanted = $state(/** @type {string | null} */ (null));
	$effect(() => {
		try {
			wanted = localStorage.getItem(STORAGE_KEY);
		} catch {
			// Stockage indisponible : la première vue fait l'affaire.
		}
	});
	/** @param {string} id */
	function choose(id) {
		if (id !== lens) {
			glitchCard(stage ?? null);
			playUi('tab');
		}
		aimed = null;
		wanted = id;
		try {
			localStorage.setItem(STORAGE_KEY, id);
		} catch {
			// Le choix durera le temps de la page.
		}
	}

	const lenses = $derived(/** @type {string[]} */ (data?.lenses ?? []));
	const lens = $derived(wanted && lenses.includes(wanted) ? wanted : (lenses[0] ?? 'acces'));
	const isOverview = $derived(lens === 'tout');
	/**
	 * Les machines ouvertes : leurs services se déploient à côté d'elles, à droite en Entrant (ce qui arrive
	 * va vers eux), à gauche en Sortant. Relus au rythme de `ZOOM_POLL_MS` tant qu'elles restent ouvertes.
	 * `auto` : ouverte d'elle-même, parce que la carte en a la place.
	 */
	let zooms = $state(
		/** @type {(import('./zoom.js').Zoom & { ip: string, auto?: boolean })[]} */ ([])
	);
	const ZOOM_POLL_MS = 10000;
	/**
	 * La place d'un service, son écart compris, en rem : assez d'air entre deux blocs pour que les liens
	 * vers la colonne suivante passent et se voient.
	 */
	const ZOOM_ROW_REM = 4;
	let stageHeight = $state(0);
	let stageWidth = $state(0);
	/** La largeur d'une colonne, en rem, sous laquelle le chemin vers la machine laisse la place aux services. */
	const ZOOM_COLUMN_REM = 11;
	const zoomColumns = $derived.by(() => {
		if (!stageWidth) return 0;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		return Math.floor(stageWidth / (ZOOM_COLUMN_REM * rem));
	});
	const zoomRoom = $derived.by(() => {
		if (!stageHeight) return Infinity;
		const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
		return Math.max(3, Math.floor(stageHeight / (ZOOM_ROW_REM * rem)));
	});
	/** Les adresses seules : chaque relevé remplace `zooms`, il ne doit pas relancer le suivant. */
	const zoomIps = $derived(zooms.map((zoom) => zoom.ip).join(' '));
	/** Refusé (de l'extérieur, la liste des conteneurs reste fermée) : plus de bouton. */
	let zoomDenied = $state(false);
	$effect(() => {
		const ips = zoomIps.split(' ').filter(Boolean);
		if (!ips.length) return;
		const controller = new AbortController();
		/** @param {string} ip */
		const load = async (ip) => {
			try {
				const response = await fetch(`/api/flow/zoom?ip=${encodeURIComponent(ip)}`, {
					signal: controller.signal
				});
				if (response.status === 403) {
					zoomDenied = true;
					zooms = [];
					return;
				}
				if (!response.ok) return;
				const { rows, more } = await response.json();
				zooms = zooms.map((zoom) =>
					zoom.ip === ip ? { ...zoom, rows, more, loaded: true } : zoom
				);
			} catch {
				// Une machine muette garde ses derniers chiffres ; le prochain relevé réessaie.
			}
		};
		const loadAll = () => ips.forEach(load);
		loadAll();
		const timer = setInterval(loadAll, ZOOM_POLL_MS);
		return () => {
			controller.abort();
			clearInterval(timer);
		};
	});
	/** Le bouton de zoom : sur une machine connue, dans les vues où il a un sens. @param {any} node */
	const zoomOn = (node) => !zoomDenied && ZOOM_LENSES.includes(lens) && zoomable(node);
	/** @param {any} node */
	const opening = (node, auto = false) => ({
		id: node.id,
		ip: node.ip,
		rows: [],
		more: 0,
		loaded: false,
		auto
	});
	/**
	 * Ouvre ou referme une machine. La cartouche glisse de sa place au bord de la carte, le reste du flux
	 * s'efface en fondu (View Transitions) ; sans elles, ou sans animations, le changement est immédiat.
	 * @param {any} node
	 */
	function toggleZoom(node) {
		const open = isOpen(node.id);
		if (open) dismissed = [...dismissed, `${lens}:${node.id}`];
		// Une ouverture d'elle-même encore cachée (sans services) devient demandée : elle se montre.
		const others = zooms.filter((zoom) => zoom.id !== node.id);
		changeZooms(open ? others : [...others, opening(node)]);
	}
	/** @param {typeof zooms} next */
	function changeZooms(next) {
		const still =
			!document.startViewTransition ||
			matchMedia('(prefers-reduced-motion: reduce)').matches ||
			!!stage?.closest('.still, .light');
		if (still) {
			zooms = next;
			return;
		}
		const before = zooms;
		const transition = document.startViewTransition(async () => {
			zooms = next;
			await tick();
		});
		// Sautée par une autre transition, ou retenue faute d'image à dessiner (onglet en arrière-plan) : le
		// changement s'applique quand même, sans animation.
		transition.ready.catch(() => {});
		const apply = () => {
			if (zooms === before) zooms = next;
		};
		transition.finished.finally(apply);
		setTimeout(apply, 300);
	}
	/** La seconde ligne d'un bloc. @param {any} node */
	const subOf = (node) =>
		node.state === 'down' ? t('HORS LIGNE') : [node.sub, node.total].filter(Boolean).join(' · ');
	/** Le nom qui fait glisser un bloc d'une place à l'autre pendant la transition. @param {string} id */
	const glide = (id) => `view-transition-name:flow-${uid}-${id.replace(/[^\w-]/g, '_')}`;

	const allLinks = $derived(
		/** @type {any[]} */ (throughBox(data?.nodes ?? [], data?.links ?? []))
	);
	const lensView = $derived(
		isOverview
			? overview(data?.nodes ?? [], allLinks)
			: { nodes: data?.nodes ?? [], links: lensLinks(allLinks, lens) }
	);
	const lensColumns = $derived(layoutColumns(lensView.nodes, lensView.links));
	/** Refermées à la main, les machines qui s'étaient ouvertes seules le restent, dans leur vue. */
	let dismissed = $state(/** @type {string[]} */ ([]));
	// Une carte assez large déploie d'elles-mêmes les machines au bout du chemin, et les replie si elle
	// rétrécit.
	$effect(() => {
		const wanted = autoZoomTargets(
			lens,
			lensColumns,
			new Map(lensView.nodes.map((/** @type {any} */ n) => [n.id, n])),
			zoomDenied ? 0 : zoomColumns
		).filter((node) => !dismissed.includes(`${lens}:${node.id}`));
		untrack(() => {
			const ids = new Set(wanted.map((node) => node.id));
			const kept = zooms.filter((zoom) => !zoom.auto || ids.has(zoom.id));
			const added = wanted
				.filter((node) => !kept.some((zoom) => zoom.id === node.id))
				.map((node) => opening(node, true));
			if (added.length || kept.length !== zooms.length) zooms = [...kept, ...added];
		});
	});
	/**
	 * Les machines ouvertes que cette vue montre. Ouverte d'elle-même, une machine attend d'avoir des services
	 * à montrer : un « RIEN ICI » que personne n'a demandé ne ferait que manger la place du flux.
	 */
	const openZooms = $derived(
		ZOOM_LENSES.includes(lens)
			? zooms.filter(
					(zoom) =>
						!(zoom.auto && !zoom.rows.length) &&
						lensView.nodes.some((/** @type {any} */ n) => n.id === zoom.id)
				)
			: []
	);
	const zoomOpen = $derived(openZooms.length > 0);
	/** @param {string} id */
	const isOpen = (id) => openZooms.some((zoom) => zoom.id === id);
	const zoomed = $derived(
		zoomOpen
			? zoomGraph(
					lensView,
					openZooms,
					lens === 'sortant' ? 'in' : 'out',
					formatRate,
					zoomRoom,
					zoomColumns,
					lensColumns
				)
			: null
	);
	const view = $derived(zoomed ?? lensView);
	const links = $derived(/** @type {any[]} */ (view.links));
	const nodesById = $derived(new Map(view.nodes.map((/** @type {any} */ n) => [n.id, n])));
	const columns = $derived(zoomed ? zoomed.columns : layoutColumns(view.nodes, links));
	const usedKinds = $derived([...new Set(links.map((/** @type {any} */ l) => l.kind))]);
	const legend = $derived(
		[...new Map(usedKinds.map((kind) => [KINDS[kind]?.name, KINDS[kind]])).values()].filter(Boolean)
	);

	/** @type {HTMLElement | undefined} */
	let stage = $state();
	/** @type {any[]} */
	let traced = $state([]);

	/** Bloc survolé, et bloc épinglé par un clic, ici ou dans Topologie : on vise ainsi au doigt et au clavier. */
	let hovered = $state(/** @type {string | null} */ (null));
	const pinned = $derived(picked);
	/** @param {any} one @param {any} other */
	const sameLink = (one, other) =>
		one.from === other.from && one.to === other.to && one.kind === other.kind;
	/** Trait survolé, et où se trouve le pointeur dans la scène. */
	let aimed = $state(/** @type {{ route: any, x: number, y: number } | null} */ (null));
	/** Un bloc survolé passe avant un trait, et un trait survolé avant le bloc épinglé. */
	const focus = $derived(hovered ?? (!aimed && pinned && nodesById.has(pinned) ? pinned : null));
	// Relu à chaque relevé : un trait retombé à zéro perd son infobulle, même sous le pointeur.
	const aimedRoute = $derived.by(() => {
		const target = aimed?.route;
		if (focus || !target) return null;
		return traced.find((route) => route.rate && sameLink(route, target)) ?? null;
	});
	const lit = $derived(
		aimedRoute ? new Set([aimedRoute.from, aimedRoute.to]) : litNodes(focus, links)
	);
	/** @param {any} link */
	const isLit = (link) =>
		aimedRoute ? sameLink(link, aimedRoute) : !focus || link.from === focus || link.to === focus;

	/**
	 * @param {PointerEvent} event
	 * @param {any} route
	 */
	function aim(event, route) {
		if (!stage) return;
		const box = stage.getBoundingClientRect();
		const scale = box.width / stage.offsetWidth || 1;
		aimed = { route, x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale };
	}
	const tip = $derived.by(() => {
		if (!aimed || !aimedRoute || !stage) return null;
		const route = aimedRoute;
		const { x, y } = aimed;
		const nameOf = (/** @type {string} */ id) => /** @type {any} */ (nodesById.get(id))?.name ?? id;
		return {
			path: `${nameOf(route.from)} → ${nameOf(route.to)}`,
			detail: linkTip(route, kindOf(route.kind).name),
			// Vers l'intérieur de la scène : le bord la couperait.
			style: `left:${x}px;top:${y}px;--tip-x:${x > stage.offsetWidth / 2 ? '-100%' : '0'};--tip-y:${y < stage.offsetHeight / 3 ? '0.8rem' : 'calc(-100% - 0.8rem)'}`
		};
	});

	/** Les blocs de la scène : un libellé ne passe jamais dessous. @type {import('./route.js').Rect[]} */
	let boxes = $state([]);

	// La vue d'ensemble garde ses libellés pour le bloc visé : tous à la fois, ils se chevauchent.
	const routes = $derived(
		separateLabels(
			traced.map((route) =>
				isOverview && !(focus && isLit(route)) ? { ...route, text: '' } : route
			),
			boxes
		)
	);

	/** Les traits partent des vrais bords des blocs, quelle que soit la taille de la carte. */
	function measure() {
		if (!stage) return;
		const origin = stage.getBoundingClientRect();
		// Les tracés vivent dans le repère de la scène, même si une carte est agrandie autour d'elle.
		const scale = origin.width / stage.offsetWidth || 1;
		/** @type {Record<string, import('./route.js').Rect>} */
		const rects = {};
		for (const element of stage.querySelectorAll('[data-port]')) {
			const box = element.getBoundingClientRect();
			rects[/** @type {HTMLElement} */ (element).dataset.port ?? ''] = {
				left: (box.left - origin.left) / scale,
				right: (box.right - origin.left) / scale,
				top: (box.top - origin.top) / scale,
				bottom: (box.bottom - origin.top) / scale
			};
		}
		traced = traceLinks(rects, links, QUIET, stage.offsetHeight);
		boxes = Object.values(rects);
	}

	// Les données et la vue changent les blocs et leurs liens : on remesure.
	$effect(() => {
		void links;
		void columns;
		if (!stage) return;
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(stage);
		return () => observer.disconnect();
	});

	/** @param {string} kind */
	const kindOf = (kind) => KINDS[kind] ?? KINDS.other;
	/** @param {any} node */
	const nodeColor = (node) =>
		node.state === 'down'
			? 'var(--color-red)'
			: node.state === 'off' || node.unwatched
				? 'var(--color-label)'
				: (NODE_COLORS[node.kind] ?? 'var(--color-line)');
	const uid = $props.id();
	/** @param {number} i */
	const motionName = (i) => `packet-${uid}-${i}`;
	const packetStyle = $derived(
		keyframesStyle(
			routes.map((route, i) =>
				route.packets.count || route.packetsBack.count
					? motionKeyframes(motionName(i), route.d)
					: ''
			)
		)
	);
	const anyMeasured = $derived(links.some((/** @type {any} */ l) => l.rate != null));
	/** Ce que dit l'épaisseur d'un trait, et où trouver les chiffres. */
	const legendNote = $derived(
		[
			anyMeasured
				? isOverview
					? t('épaisseur = mesuré · chiffres au survol')
					: t('chiffre et épaisseur = mesuré')
				: '',
			t('trait fin = non mesuré'),
			data?.detected ? t('détecté, non enregistré') : ''
		]
			.filter(Boolean)
			.join(' · ')
	);

	/** La détection du graphe commun, la même que sur Topologie : seulement si la config peut s'écrire. */
	const detection = /** @type {{ enabled: boolean } | undefined} */ (getContext(TOPOLOGY_DETECT));
</script>

<!-- Comme sur Topologie : la détection, au survol de la carte, pour compléter le graphe commun. -->
{#snippet tagAction()}
	{#if detection?.enabled}
		<button
			type="button"
			class="detect cw-card-action"
			popovertarget="edit-topology"
			title={t('Détecter')}
			aria-label={t(
				'Détecter : ce que les sources connaissent et que le YAML ne décrit pas encore'
			)}>{t('DÉTECTER')}</button
		>
	{/if}
{/snippet}

<Panel
	tag={t('FLUX // {lens}', { lens: LENS_TITLES[lens] ?? t('RÉSEAU') })}
	{status}
	hasData={!!data}
	{tabs}
	{tagAction}
>
	{#snippet tagMenu(/** @type {boolean} */ bare)}
		{#if lenses.length > 1}
			<ViewMenu
				id="flow-lenses"
				label={bare
					? (LENS_TITLES[lens] ?? lens)
					: t('FLUX // {lens}', { lens: LENS_TITLES[lens] ?? t('RÉSEAU') })}
				title={t('Vue du flux')}
				views={lenses.map((id) => ({ id, label: LENS_TITLES[id] ?? id }))}
				current={lens}
				onselect={choose}
			/>
		{:else if !bare}
			<span class="cw-tag">{t('FLUX // {lens}', { lens: LENS_TITLES[lens] ?? t('RÉSEAU') })}</span>
		{/if}
	{/snippet}
	{#snippet aside()}
		{#if lenses.length > 1}
			<div class="views-wide cw-chain justify-end" role="group" aria-label={t('Vue du flux')}>
				{#each lenses as id (id)}
					<button
						type="button"
						class="cw-chain-item"
						aria-pressed={lens === id}
						onclick={() => choose(id)}>{LENS_TITLES[id] ?? id}</button
					>
				{/each}
			</div>
		{/if}
	{/snippet}

	{#if !data.nodes?.length}
		<p class="m-0 py-2 font-mono text-data text-label">
			{t('Rien à dessiner : déclare')} <code>topology.nodes</code>
			{t('dans ta config, ou lance DÉTECTER (au survol de cette carte).')}
		</p>
	{:else}
		<!-- Un clic dans le vide relâche le bloc choisi ; au clavier, Échap (qui referme d'abord le zoom). -->
		<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
		<div
			class="flx"
			use:holdNodePick={nodePick}
			onkeydown={(event) => {
				if (event.key !== 'Escape') return;
				if (zoomOpen) {
					dismissed = [...dismissed, ...openZooms.map((zoom) => `${lens}:${zoom.id}`)];
					const shut = new Set(openZooms.map((zoom) => zoom.id));
					changeZooms(zooms.filter((zoom) => !shut.has(zoom.id)));
				} else nodePick?.clear();
			}}
			onclick={(event) => {
				if (!(/** @type {HTMLElement} */ (event.target).closest('button, a'))) nodePick?.clear();
			}}
		>
			<div class="scroller">
				<div
					class="stage"
					bind:this={stage}
					bind:clientHeight={stageHeight}
					bind:clientWidth={stageWidth}
					style="grid-template-columns:repeat({columns.length}, minmax(0, 13rem))"
				>
					<svg aria-hidden="true">
						{#each routes as route, i (i)}
							<path
								d={route.d}
								fill="none"
								stroke={route.down ? 'var(--color-red)' : kindOf(route.kind).color}
								stroke-width={route.width.toFixed(1)}
								stroke-opacity={route.down ? 0.9 : route.measured ? 0.45 : 0.65}
								stroke-dasharray={route.down ? '3 5' : kindOf(route.kind).dash}
								class:dim={!isLit(route)}
							/>
						{/each}
						{#each traced.filter((item) => item.rate) as route, i (i)}
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<path
								class="hit"
								d={route.d}
								fill="none"
								stroke="transparent"
								stroke-width={Math.max(14, route.width + 8)}
								onpointerenter={(event) => aim(event, route)}
								onpointermove={(event) => aim(event, route)}
								onpointerleave={() => (aimed = null)}
							/>
						{/each}
						{#each routes as route, i (i)}
							{#if route.text}
								<text class="rate" x={route.x.toFixed(1)} y={route.y.toFixed(1)}>{route.text}</text>
							{/if}
						{/each}
					</svg>

					{@html packetStyle}
					{#each routes as route, i (i)}
						{#each { length: route.packets.count } as _, p (p)}
							<span
								class="packet"
								class:small={route.packets.small}
								class:dim={!isLit(route)}
								aria-hidden="true"
								style="--motion:{motionName(i)};--pc:{kindOf(route.kind)
									.color};animation-duration:{route.packets.seconds.toFixed(2)}s;animation-delay:{(
									(p / route.packets.count) *
									route.packets.seconds
								).toFixed(2)}s"
							></span>
						{/each}
						{#each { length: route.packetsBack.count } as _, p (p)}
							<span
								class="packet back"
								class:small={route.packetsBack.small}
								class:dim={!isLit(route)}
								aria-hidden="true"
								style="--motion:{motionName(i)};--pc:{kindOf(route.kind)
									.color};animation-duration:{route.packetsBack.seconds.toFixed(
									2
								)}s;animation-delay:{(
									(p / route.packetsBack.count) *
									route.packetsBack.seconds
								).toFixed(2)}s"
							></span>
						{/each}
					{/each}

					{#if tip}
						<div class="tip font-mono" style={tip.style}>
							<b>{tip.path}</b>
							<span>{tip.detail}</span>
						</div>
					{/if}

					{#each columns as column, c (c)}
						<div class="column">
							{#each column as id (id)}
								{@const node = /** @type {any} */ (nodesById.get(id))}
								<div class="slot">
									<button
										type="button"
										class="node cw-halo"
										class:can-zoom={zoomOn(node)}
										class:off={node.state === 'down'}
										class:unwatched={node.unwatched}
										class:dim={lit && !lit.has(id)}
										data-port={id}
										data-search
										style="--c:{nodeColor(node)};--halo:{nodeColor(node)};{glide(id)}"
										title={node.detail}
										aria-pressed={pinned === id}
										aria-label={t('{name} : montrer ses liens', { name: node.name })}
										onpointerenter={(event) => {
											if (event.pointerType === 'mouse') hovered = id;
										}}
										onpointerleave={() => (hovered = null)}
										onclick={() => nodePick?.toggle(id)}
									>
										{#if options.logos && !node.note}
											<ServiceLogo id={logoOf(node, KIND_LOGOS[node.kind])} />
										{/if}
										<!-- Trop longs pour le bloc : ils défilent au survol de la carte. -->
										<span class="text">
											<b class="cw-clip" use:autoScroll={node.name}><span>{node.name}</span></b>
											{#if subOf(node)}
												<span class="sub cw-clip" use:autoScroll={subOf(node)}
													><span>{subOf(node)}</span></span
												>
											{/if}
										</span>
									</button>
									{#if zoomOn(node)}
										<button
											type="button"
											class="zoom font-mono"
											aria-expanded={isOpen(id)}
											aria-label={isOpen(id)
												? t('Refermer les services de {name}', { name: node.name })
												: t('Ouvrir les services de {name}', { name: node.name })}
											title={isOpen(id) ? t('Refermer') : t('Ses services et leurs débits')}
											onclick={() => toggleZoom(node)}
											>{isOpen(id) === (lens === 'sortant') ? '▸' : '◂'}</button
										>
									{/if}
								</div>
							{/each}
						</div>
					{/each}
				</div>
			</div>

			<div class="legend font-mono">
				{#each legend as kind (kind.name)}
					<span
						><i
							style="border-top:{kind.thick ? 4 : 2}px {kind.dash
								? 'dashed'
								: 'solid'} {kind.color}"
						></i>{kind.name}</span
					>
				{/each}
				<span class="legend-note">{legendNote}</span>
			</div>
		</div>
	{/if}
</Panel>

<style>
	/* Comme sur Topologie : visible au survol de la carte, au clavier, ou au doigt. */
	.detect {
		opacity: 0;
		transition: opacity 0.15s;
	}
	:global(.cw-panel:hover) .detect,
	:global(.cw-panel:focus-within) .detect {
		opacity: 1;
	}
	@media (hover: none) {
		.detect {
			opacity: 1;
		}
	}
	.flx {
		flex: 1;
		/* Quatre lignes de blocs, sans sous-titre ni légende : en dessous, la carte les couperait. */
		min-height: 7.6rem;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		container-type: size;
	}
	/* Sur téléphone, le schéma garde sa lisibilité et défile dans sa carte. */
	.scroller {
		flex: 1;
		min-height: 0;
		display: flex;
		overflow: auto;
	}
	.stage {
		position: relative;
		flex: 1;
		min-width: 34rem;
		display: grid;
		justify-content: space-between;
		column-gap: 3rem;
		overflow: hidden;
	}
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}
	path {
		transition: opacity 0.12s;
	}
	path.dim {
		opacity: 0.12;
	}
	/* Seuls les traits mesurés en ont une : un peu plus large qu'eux, pour ne pas viser au pixel près. */
	.hit {
		pointer-events: stroke;
	}
	.tip {
		position: absolute;
		z-index: 5;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.68rem;
		white-space: nowrap;
		pointer-events: none;
		transform: translate(var(--tip-x), var(--tip-y));
	}
	.tip b {
		font-weight: 700;
	}
	.tip span {
		color: var(--color-label);
	}
	.packet.dim {
		visibility: hidden;
	}
	.packet.back {
		animation-direction: reverse;
	}
	.rate {
		font-family: var(--font-mono);
		font-size: 0.68rem;
		font-weight: 700;
		fill: var(--color-bright);
		text-anchor: middle;
		paint-order: stroke;
		stroke: #05050a;
		stroke-width: 3px;
	}
	.packet {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 2;
		pointer-events: none;
		width: 6px;
		height: 6px;
		background: var(--pc);
		box-shadow: var(
			--no-glow,
			0 0 calc(7px * var(--glow))
				color-mix(in srgb, var(--pc) min(100%, 100% * var(--glow)), transparent)
		);
		opacity: 0;
		translate: -50% -50%;
		animation-name: var(--motion), packet-fade;
		animation-timing-function: linear;
		animation-iteration-count: infinite;
	}
	.packet.small {
		width: 4px;
		height: 4px;
		box-shadow: var(
			--no-glow,
			0 0 calc(4px * var(--glow))
				color-mix(in srgb, var(--pc) min(100%, 100% * var(--glow)), transparent)
		);
	}
	@keyframes packet-fade {
		0%,
		100% {
			opacity: 0;
		}
		8%,
		92% {
			opacity: 1;
		}
	}
	/* La colonne laisse passer le pointeur : un trait qui la traverse reste survolable. */
	.column {
		position: relative;
		z-index: 3;
		pointer-events: none;
		display: grid;
		grid-auto-rows: minmax(1.7rem, 1fr);
		align-items: center;
		gap: 0.25rem;
		min-height: 0;
		min-width: 0;
	}
	.node {
		--logo-size: 1.35rem;
		display: flex;
		align-items: center;
		gap: 0.45rem;
		width: 100%;
		pointer-events: auto;
		min-width: 0;
		text-align: left;
		transition: opacity 0.12s;
		min-height: 1.6rem;
		padding: 0.15rem 0.55rem;
		border: 1px solid var(--c);
		background: #000;
		line-height: 1.15;
	}
	.text {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}
	.node.off {
		--logo: var(--color-red);
	}
	.node.unwatched {
		--logo: var(--color-label);
		opacity: 0.55;
	}
	.node.dim {
		opacity: 0.35;
	}
	.node[aria-pressed='true'] {
		outline: 1px solid var(--color-bright);
		outline-offset: 1px;
	}
	.node:focus-visible {
		outline: 2px solid var(--color-bright);
		outline-offset: 1px;
	}
	.node b {
		overflow: hidden;
		color: var(--color-bright);
		font-size: 0.95rem;
		letter-spacing: 0.04em;
		text-overflow: ellipsis;
		text-transform: uppercase;
		white-space: nowrap;
	}
	.sub {
		overflow: hidden;
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.62rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.node.off b,
	.node.off .sub {
		color: var(--color-red);
	}
	.legend {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		gap: 0.1rem 1rem;
		align-items: center;
		color: var(--color-label);
		font-size: 0.62rem;
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.legend i {
		display: inline-block;
		width: 1.2rem;
	}
	.legend-note {
		margin-left: auto;
	}
	@media (max-width: 1180px) {
		.flx {
			min-height: 22rem;
		}
	}
	/* Téléphone : les vues passent dans l'étiquette (ViewMenu), le schéma se resserre et défile moins. */
	@media (max-width: 640px) {
		.stage {
			min-width: 30rem;
			column-gap: 1.5rem;
		}
	}
	@container (max-height: 11.5rem) {
		.legend {
			display: none;
		}
	}
	@container (max-height: 9.5rem) {
		.sub {
			display: none;
		}
	}

	/* Le bouton de zoom d'une machine, dans son bloc, à droite : discret jusqu'au survol de la carte. */
	.slot {
		container: slot / inline-size;
		position: relative;
		display: flex;
		min-width: 0;
	}
	/* Bloc étroit : la place va au nom. À peine plus large, il se serre pour garder les deux. */
	@container slot (9.5rem < width <= 12rem) {
		.node:has(:global(.logo)) {
			gap: 0.35rem;
			padding-inline: 0.4rem;
		}
		.node:has(:global(.logo)) b {
			font-size: 0.86rem;
			letter-spacing: 0.02em;
		}
	}
	@container slot (max-width: 9.5rem) {
		.node :global(.logo) {
			display: none;
		}
	}
	.node.can-zoom {
		padding-right: 1.9rem;
	}
	.zoom {
		position: absolute;
		top: 1px;
		right: 1px;
		bottom: 1px;
		z-index: 1;
		width: 1.6rem;
		pointer-events: auto;
		border-left: 1px solid var(--color-line);
		background: #000;
		color: var(--color-label);
		font-size: 0.8rem;
		opacity: 0;
	}
	:global(.cw-panel:hover) .zoom,
	.zoom:focus-visible,
	.zoom[aria-expanded='true'] {
		opacity: 1;
	}
	.zoom:hover,
	.zoom[aria-expanded='true'] {
		color: #000;
		background: var(--color-bright);
	}
	@media (hover: none) {
		.zoom {
			opacity: 1;
		}
	}
</style>
