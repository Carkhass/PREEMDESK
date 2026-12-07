<script>
	import { locale, t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';
	import CheckMenu from '#lib/ui/CheckMenu.svelte';
	import CardMenu from '#lib/ui/CardMenu.svelte';
	import { tick as settle } from 'svelte';
	import { CAMERA_EVERY, cameraHeight } from '#lib/providers/frigate.js';
	import { canPlayMse, playMse } from './mse.js';
	import { replayAt, reviewReplay, stepReview } from './timeline.js';

	/**
	 * `options.cams` : les caméras de la carte. Sans elles, `rest` dit si elle montre celles que les autres
	 * cartes du desk ne nomment pas (`taken`) ; une carte à onglets n'en sait rien et les montre toutes.
	 * @type {{
	 *   data: any,
	 *   status: 'ok' | 'warn' | 'down' | 'loading',
	 *   options?: { cams?: string[], taken?: string[], rest?: boolean, every?: number },
	 *   oncams?: (cams: string[]) => Promise<string>,
	 *   onevery?: (every: number | null) => Promise<string>
	 * }}
	 * `options.every` : une image toutes les N secondes, 0 pour le direct ; absent, au rythme de la carte.
	 */
	let { data, status, options = {}, oncams, onevery } = $props();

	/** L'heure d'une détection, dans le fuseau de ce navigateur. @param {number} at */
	const clock = (at) =>
		new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

	const menuId = $props.id();
	/** @type {HTMLElement | undefined} */
	let trigger = $state();
	let busy = $state(false);
	let problem = $state('');

	/** @param {any} cam */
	const idOf = (cam) => String(cam.id ?? cam.name);
	const chosen = $derived(options.cams ?? []);
	const taken = $derived(options.taken ?? []);
	const shown = $derived(
		/** @type {any[]} */ (data?.cams ?? []).filter((cam) =>
			chosen.length
				? chosen.includes(idOf(cam))
				: options.rest !== false && !taken.includes(idOf(cam))
		)
	);
	/** Une détection fraîche sur une de ses caméras : la carte s'anime, pas ses voisines. */
	const glitch = $derived(
		shown.some((cam) => cam.recent) ||
			(data?.event === true && !shown.some((cam) => 'recent' in cam))
	);

	/** @param {string[]} cams */
	async function choose(cams) {
		if (!oncams) return;
		busy = true;
		problem = (await oncams(cams)) ?? '';
		busy = false;
	}

	/** Charger l'image un peu avant qu'elle n'arrive à l'écran, pour ne pas la voir vieillie. */
	const NEAR_SCREEN = '200px';
	/** @type {HTMLElement | undefined} */
	let grid = $state();
	let onScreen = $state(true);
	$effect(() => {
		if (!grid) return;
		const observer = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting), {
			rootMargin: NEAR_SCREEN
		});
		observer.observe(grid);
		return () => observer.disconnect();
	});
	let gridHeight = $state(0);
	/** Une image à la hauteur de la vignette, en pixels réels, plutôt que l'image entière de la caméra. */
	const imageHeight = $derived(
		cameraHeight(
			(gridHeight / Math.max(1, Math.ceil(shown.length / 2))) *
				(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)
		)
	);
	/** La cadence choisie : 0 pour le direct, N secondes, ou rien (au rythme de la carte). */
	const every = $derived(
		typeof options.every === 'number' && CAMERA_EVERY.includes(options.every) ? options.every : null
	);
	let visible = $state(true);
	$effect(() => {
		const update = () => (visible = !document.hidden);
		update();
		document.addEventListener('visibilitychange', update);
		return () => document.removeEventListener('visibilitychange', update);
	});
	/** Le direct seulement à l'écran et onglet visible : ailleurs, la dernière image, et Frigate se repose. */
	const live = $derived(every === 0 && onScreen && visible);
	// Une image toutes les N secondes, à l'écran seulement : un compteur que l'adresse de l'image suit.
	let tick = $state(0);
	$effect(() => {
		if (!every || !onScreen || !visible) return;
		const timer = setInterval(() => (tick += 1), every * 1000);
		return () => clearInterval(timer);
	});
	/** @type {unknown} */
	let lastShot;
	/** Hors écran, l'image garde son adresse : le navigateur ne la retélécharge pas. */
	const shot = $derived.by(() => {
		if (onScreen) lastShot = every ? `${data?.updated}-${tick}` : data?.updated;
		return lastShot;
	});

	/**
	 * Le vrai direct (go2rtc) dans une vignette ou la lightbox ; une caméra dont il ne vient pas repasse au
	 * MJPEG de Frigate, pour toute la page.
	 * @type {Record<string, boolean>}
	 */
	let noMse = $state({});
	/**
	 * @param {string} id
	 * @param {'main' | 'sub'} quality
	 * @returns {import('svelte/attachments').Attachment<HTMLVideoElement>}
	 */
	const mse = (id, quality) => (video) =>
		playMse(video, id, quality, () => (noMse = { ...noMse, [id]: true }));
	const mseReady = $derived(canPlayMse());

	/** La caméra agrandie, dans une fenêtre au-dessus de la page. @type {any} */
	let opened = $state(null);
	/** La détection regardée à la place du direct, et si son clip joue. @type {any} */
	let picked = $state(null);
	let playing = $state(false);
	/** Le PTZ de la caméra ouverte, quand la source le permet et qu'elle en a. @type {{ features: string[], presets: string[] } | null} */
	let ptz = $state(null);
	let ptzProblem = $state('');
	/** La dernière caméra demandée : une réponse en retard pour une autre est ignorée. */
	let ptzCamera = '';

	/** Les 24 dernières heures de la caméra ouverte : ce qui est enregistré, et ses alertes. @type {import('./timeline.js').Timeline | null} */
	let timeline = $state(null);
	let timelineProblem = $state('');
	/** Le passage de l'enregistrement revu à la place du direct. @type {import('./timeline.js').Replay | null} */
	let replay = $state(null);
	let replayProblem = $state('');
	/** L'instant sous le pointeur, en secondes. @type {number | null} */
	let hoverAt = $state(null);
	/** @param {string} camera */
	async function loadTimeline(camera) {
		const response = await fetch(`/api/cameras/${encodeURIComponent(camera)}/timeline`).catch(
			() => null
		);
		const body = response?.ok ? await response.json().catch(() => null) : null;
		if (opened?.id !== camera) return;
		timeline = body;
		timelineProblem = body ? '' : t('Chronologie indisponible : Frigate ne répond pas.');
	}
	// Ouverte, la chronologie suit : une alerte toute neuve y apparaît dans la minute.
	$effect(() => {
		const camera = opened?.id;
		if (!camera) return;
		const timer = setInterval(() => loadTimeline(camera), 60_000);
		return () => clearInterval(timer);
	});
	/** @param {import('./timeline.js').Replay | null} next */
	function play(next) {
		picked = null;
		playing = false;
		replayProblem = '';
		replay = next;
	}
	/** La place d'un instant sur la frise, en %. @param {number} at */
	const place = (at) =>
		timeline ? ((at - timeline.from) / (timeline.to - timeline.from)) * 100 : 0;
	/** L'instant sous le pointeur. @param {PointerEvent | MouseEvent} event */
	function timeAt(event) {
		const box = /** @type {HTMLElement} */ (event.currentTarget).getBoundingClientRect();
		const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
		return timeline ? timeline.from + share * (timeline.to - timeline.from) : 0;
	}
	/** Une alerte à moins de 1 % de la frise (un quart d'heure sur 24 h) se prend au clic. */
	const nearSeconds = () => (timeline ? (timeline.to - timeline.from) / 100 : 0);
	/** @param {MouseEvent} event */
	function seek(event) {
		if (!timeline) return;
		// Au clavier, la frise revoit la dernière alerte ; les flèches à côté passent aux autres.
		if (event.detail === 0) {
			const last = stepReview(timeline, null, -1);
			if (last) play(reviewReplay(last));
			return;
		}
		const next = replayAt(timeline, timeAt(event), nearSeconds());
		if (next) play(next);
		else replayProblem = t('Rien d’enregistré à cette heure.');
	}
	/** @param {-1 | 1} step */
	function stepTo(step) {
		if (!timeline) return;
		const review = stepReview(timeline, replay, step);
		if (review) play(reviewReplay(review));
	}
	/** Ce qu'on survole : l'heure, et l'alerte prise au clic s'il y en a une. */
	const hoverText = $derived.by(() => {
		if (hoverAt === null || !timeline) return '';
		const at = hoverAt;
		const near = timeline.reviews.find(
			(review) => at >= review.start - nearSeconds() && at <= review.end + nearSeconds()
		);
		return `${clock(at * 1000)}${near ? ` · ${near.label}` : ''}`;
	});
	/** @param {string} id */
	const eventMedia = (id, /** @type {string} */ kind) =>
		`/api/cameras/${encodeURIComponent(opened?.id ?? '')}/events/${encodeURIComponent(id)}/${kind}`;
	/** @param {string} camera */
	async function loadPtz(camera) {
		ptz = null;
		ptzProblem = '';
		ptzCamera = camera;
		const response = await fetch(`/api/cameras/${encodeURIComponent(camera)}/ptz`).catch(
			() => null
		);
		const body = await response?.json().catch(() => null);
		if (ptzCamera === camera) ptz = body?.ptz ?? null;
	}
	/** @param {string} command */
	async function sendPtz(command) {
		if (!opened) return;
		const response = await fetch(`/api/cameras/${encodeURIComponent(opened.id)}/ptz`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ command })
		}).catch(() => null);
		ptzProblem = response?.ok
			? ''
			: response?.status === 403
				? t('commande refusée')
				: t('Frigate ne répond pas');
	}
	/** Garder appuyé tourne la caméra, lâcher l'arrête. @param {string} move */
	const hold = (move) => ({
		onpointerdown: (/** @type {PointerEvent} */ event) => {
			/** @type {HTMLElement} */ (event.currentTarget).setPointerCapture(event.pointerId);
			sendPtz(move);
		},
		onpointerup: () => sendPtz('STOP'),
		onpointercancel: () => sendPtz('STOP'),
		onkeydown: (/** @type {KeyboardEvent} */ event) => {
			if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
				event.preventDefault();
				sendPtz(move);
			}
		},
		onkeyup: (/** @type {KeyboardEvent} */ event) => {
			if (event.key === 'Enter' || event.key === ' ') sendPtz('STOP');
		}
	});
	/** @type {HTMLDialogElement | undefined} */
	let dialog = $state();
	/** Le passage de la vignette à la lightbox, et retour, sauf si rien ne doit bouger. */
	const moving = () =>
		typeof document !== 'undefined' &&
		'startViewTransition' in document &&
		!matchMedia('(prefers-reduced-motion: reduce)').matches &&
		!document.querySelector('.still');
	/**
	 * @param {any} cam
	 * @param {HTMLElement} tile
	 */
	async function openCam(cam, tile) {
		picked = null;
		playing = false;
		replay = null;
		replayProblem = '';
		timeline = null;
		timelineProblem = '';
		loadPtz(cam.id);
		const show = async () => {
			tile.style.viewTransitionName = '';
			opened = cam;
			loadTimeline(cam.id);
			await settle();
			dialog?.showModal();
		};
		if (!moving()) return show();
		tile.style.viewTransitionName = 'cam-zoom';
		/** @type {any} */ (document).startViewTransition(show);
	}
	/** Les vignettes de la carte. @returns {HTMLElement[]} */
	const tiles = () => [...(grid?.getElementsByTagName('button') ?? [])];
	function closeCam() {
		const id = opened?.id;
		const hide = async () => {
			dialog?.close();
			opened = null;
			await settle();
			const tile = tiles().find((item) => item.dataset.cam === String(id));
			if (tile) tile.style.viewTransitionName = 'cam-zoom';
		};
		const clear = () => tiles().forEach((tile) => (tile.style.viewTransitionName = ''));
		if (!moving()) return hide().then(clear);
		/** @type {any} */ (document).startViewTransition(hide).finished.finally(clear);
	}

	const EVERY_LABELS = /** @type {Record<number, string>} */ ({
		0: 'LIVE',
		1: '1 S',
		5: '5 S',
		10: '10 S',
		30: '30 S',
		60: '1 MIN',
		300: '5 MIN'
	});
	let everyProblem = $state('');
	/**
	 * Le menu se ferme au choix, comme la durée de Ressources ; un refus d'écrire s'y affiche.
	 * @param {MouseEvent} event
	 * @param {number} value
	 */
	async function chooseEvery(event, value) {
		const menu = /** @type {HTMLElement} */ (event.currentTarget).closest('[popover]');
		if (!onevery || value === (every ?? 10))
			return /** @type {HTMLElement} */ (menu)?.hidePopover();
		everyProblem = (await onevery(value)) ?? '';
		if (!everyProblem) /** @type {HTMLElement} */ (menu)?.hidePopover();
	}
</script>

{#snippet cadence()}
	<CardMenu
		id="{menuId}-every"
		label={EVERY_LABELS[every ?? 10]}
		title={t('Images des caméras : {every}', { every: EVERY_LABELS[every ?? 10] })}
		onopen={() => (everyProblem = '')}
	>
		{#each CAMERA_EVERY as value (value)}
			<button
				type="button"
				class="cw-card-action text-left"
				aria-pressed={value === (every ?? 10)}
				title={value === 0
					? t('Le flux de Frigate, relayé par Preemdesk, tant que la carte est à l’écran')
					: undefined}
				onclick={(event) => chooseEvery(event, value)}>{EVERY_LABELS[value]}</button
			>
		{/each}
		{#if everyProblem}<p class="problem m-0 font-mono text-micro">{everyProblem}</p>{/if}
	</CardMenu>
{/snippet}

<Panel
	tag="FRIGATE // {data ? shown.length : '—'} CAM"
	{status}
	hasData={!!data}
	{glitch}
	tagAction={onevery ? cadence : undefined}
>
	{#snippet aside()}
		{#if oncams && data?.cams?.length > 1}
			<button
				bind:this={trigger}
				type="button"
				class="pick font-mono"
				popovertarget="{menuId}-cams"
				aria-label={t('Choisir les caméras de cette carte : {shown} sur {total}', {
					shown: shown.length,
					total: data.cams.length
				})}>{t('CAMÉRAS')}<span aria-hidden="true">▾</span></button
			>
			<!-- Une caméra qu'une autre carte du desk nomme reste visible mais grisée : jamais deux fois la
			     même. Tout décocher rend la carte aux caméras que personne ne nomme. -->
			<CheckMenu
				id="{menuId}-cams"
				anchor={trigger}
				title={t('Caméras de la carte')}
				items={data.cams.map((/** @type {any} */ cam) => {
					const elsewhere = taken.includes(idOf(cam));
					return {
						id: idOf(cam),
						name: cam.name,
						note: elsewhere ? t('autre carte') : undefined,
						disabled: elsewhere ? t('Déjà sur une autre carte de ce desk') : undefined
					};
				})}
				{chosen}
				hint={chosen.length
					? t('La carte montre les caméras cochées.')
					: t('Rien de coché : la carte montre celles qu’aucune autre carte ne montre.')}
				{busy}
				error={problem}
				onchange={choose}
			/>
		{/if}
	{/snippet}

	{#if shown.length}
		<div
			bind:this={grid}
			bind:clientHeight={gridHeight}
			class="grid min-h-32 flex-1 grid-cols-2 gap-2"
		>
			{#each shown as cam (cam.name)}
				<!-- Un clic l'agrandit : la lightbox, avec le vrai direct et ses dernières détections. -->
				<button
					type="button"
					class="cam cw-halo font-mono"
					style="--halo:var(--sec)"
					data-search
					data-cam={cam.id}
					aria-label={t('Agrandir {name}', { name: cam.name })}
					onclick={(event) => openCam(cam, event.currentTarget)}
				>
					<span class="absolute top-1.5 left-2 text-micro text-sec">{cam.name}</span>
					<span class="absolute top-1.5 right-2 flex items-center gap-1 text-micro text-sec">
						<span class="cw-dot" style="--dot:var(--sec)"></span>REC
					</span>
					<!-- Une fois la vignette mesurée : sinon l'image partirait deux fois, à deux tailles. -->
					{#if cam.id && !cam.hidden && gridHeight}
						{#if live && mseReady && !noMse[cam.id] && opened?.id !== cam.id}
							<!-- Le sous-flux de go2rtc : la vraie cadence de la caméra, à la taille d'une vignette. -->
							<video
								class="shot"
								{@attach mse(cam.id, 'sub')}
								poster="/api/cameras/{encodeURIComponent(cam.id)}?t={shot}&h={imageHeight}"
								aria-label={t('Direct de {name}', { name: cam.name })}
							></video>
						{:else}
							<img
								class="shot"
								src={live
									? `/api/cameras/${encodeURIComponent(cam.id)}/live?h=${imageHeight}`
									: `/api/cameras/${encodeURIComponent(cam.id)}?t=${shot}&h=${imageHeight}`}
								alt={live
									? t('Direct de {name}', { name: cam.name })
									: t('Dernière image de {name}', { name: cam.name })}
								loading="lazy"
							/>
						{/if}
					{/if}
					<span class="caption absolute bottom-1.5 left-2 text-micro text-bright"
						>{cam.caption ?? '[snapshot live]'}{cam.seen ? ` · ${clock(cam.seen)}` : ''}</span
					>
					<svg viewBox="0 0 40 40" class="corners" aria-hidden="true">
						<path
							d="M2 12V2h10M28 2h10v10M38 28v10H28M12 38H2V28"
							fill="none"
							stroke="var(--sec)"
							stroke-width="1.5"
						/>
					</svg>
				</button>
			{/each}
		</div>
	{:else}
		<p class="cw-label none">
			{oncams
				? t('Aucune caméra sur cette carte : choisis-les avec CAMÉRAS ▾.')
				: t('Aucune caméra sur cette carte : choisis-les hors du mode édition.')}
		</p>
	{/if}
</Panel>

<!-- La caméra en grand : le flux principal de go2rtc, sinon le MJPEG de Frigate, sinon sa dernière image. -->
<dialog
	bind:this={dialog}
	class="lightbox font-mono"
	aria-label={opened ? t('Caméra {name}', { name: opened.name }) : t('Caméra')}
	oncancel={(event) => {
		event.preventDefault();
		closeCam();
	}}
	onclick={(event) => {
		if (event.target === dialog) closeCam();
	}}
>
	{#if opened}
		<div class="box">
			<header class="top">
				<span class="name text-sec">{opened.name}</span>
				{#if replay}
					<span class="text-micro text-label"
						>{t('ENREGISTREMENT')} · {clock(replay.start * 1000)}{replay.label
							? ` · ${replay.label}`
							: ''}</span
					>
				{:else}
					<span class="cw-dot" style="--dot:var(--sec)"></span><span class="text-micro text-sec"
						>LIVE</span
					>
				{/if}
				<button type="button" class="close" aria-label={t('Fermer')} onclick={closeCam}>✕</button>
			</header>
			<div class="stage">
				{#if replay}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video
						class="big"
						src="/api/cameras/{encodeURIComponent(
							opened.id
						)}/clip?start={replay.start}&end={replay.end}"
						controls
						autoplay
						onerror={() =>
							(replayProblem = t('Ce passage n’est pas (ou plus) enregistré par Frigate.'))}
					></video>
				{:else if picked && playing}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video class="big" src={eventMedia(picked.id, 'clip')} controls autoplay></video>
				{:else if picked}
					<img
						class="big"
						src={eventMedia(picked.id, picked.snapshot ? 'snapshot' : 'thumbnail')}
						alt="{picked.label}, {clock(picked.at)}"
					/>
				{:else if mseReady && !noMse[opened.id]}
					<!-- Sa dernière image tout de suite : le direct n'arrive qu'à la prochaine image clé (quelques secondes). -->
					<video
						class="big"
						{@attach mse(opened.id, 'main')}
						poster="/api/cameras/{encodeURIComponent(opened.id)}?t={data?.updated}&h=720"
						aria-label={t('Direct de {name}', { name: opened.name })}
					></video>
				{:else}
					<img
						class="big"
						src="/api/cameras/{encodeURIComponent(opened.id)}/live?h=720"
						alt={t('Direct de {name}', { name: opened.name })}
					/>
				{/if}
				{#if replay}
					<div class="over">
						<button type="button" class="cmd" onclick={() => play(null)}>{t('← DIRECT')}</button>
					</div>
				{:else if picked}
					<div class="over">
						<button type="button" class="cmd" onclick={() => ((picked = null), (playing = false))}
							>{t('← DIRECT')}</button
						>
						{#if picked.clip && !playing}
							<button type="button" class="cmd" onclick={() => (playing = true)}>▶ CLIP</button>
						{/if}
					</div>
				{:else if ptz?.features.includes('pt')}
					<!-- Garder appuyé tourne la caméra ; lâcher l'arrête. -->
					<div class="pad" role="group" aria-label={t('Orienter la caméra')}>
						<button type="button" class="up" aria-label={t('Haut')} {...hold('MOVE_UP')}>▲</button>
						<button type="button" class="left" aria-label={t('Gauche')} {...hold('MOVE_LEFT')}
							>◀</button
						>
						<button type="button" class="right" aria-label={t('Droite')} {...hold('MOVE_RIGHT')}
							>▶</button
						>
						<button type="button" class="down" aria-label={t('Bas')} {...hold('MOVE_DOWN')}
							>▼</button
						>
					</div>
				{/if}
			</div>
			<!-- Les 24 dernières heures : en gris ce que Frigate a enregistré, ses alertes en rouge, ses
			     détections dans la couleur de la caméra. Un clic revoit ce moment. -->
			<div class="timeline">
				{#if timeline}
					<div class="strip">
						<button
							type="button"
							class="track"
							aria-label={t(
								{
									one: 'Chronologie des 24 dernières heures : {n} alerte ou détection. Entrée revoit la dernière.',
									other:
										'Chronologie des 24 dernières heures : {n} alertes et détections. Entrée revoit la dernière.'
								},
								{ n: timeline.reviews.length }
							)}
							onclick={seek}
							onpointermove={(event) => (hoverAt = timeAt(event))}
							onpointerleave={() => (hoverAt = null)}
						>
							{#each timeline.spans as [start, end] (start)}
								<span
									class="span"
									style="left:{place(start)}%;width:{Math.max(0.1, place(end) - place(start))}%"
								></span>
							{/each}
							{#each timeline.reviews as review (review.id)}
								<span
									class="mark"
									class:alert={review.severity === 'alert'}
									class:on={replay?.id === review.id}
									style="left:{place(review.start)}%;width:{Math.max(
										0.25,
										place(review.end) - place(review.start)
									)}%"
								></span>
							{/each}
							{#if replay}
								<span class="cursor" style="left:{place(replay.start)}%"></span>
							{/if}
							{#if hoverText}
								<span
									class="tip"
									class:flip={hoverAt !== null && place(hoverAt) > 70}
									style="left:{place(hoverAt ?? 0)}%">{hoverText}</span
								>
							{/if}
						</button>
						<div class="cw-chain steps">
							<button
								type="button"
								class="cmd cw-chain-item"
								aria-label={t('Alerte précédente')}
								disabled={!stepReview(timeline, replay, -1)}
								onclick={() => stepTo(-1)}>◀</button
							>
							<button
								type="button"
								class="cmd cw-chain-item"
								aria-label={t('Alerte suivante')}
								disabled={!replay || !stepReview(timeline, replay, 1)}
								onclick={() => stepTo(1)}>▶</button
							>
						</div>
					</div>
					<div class="axis text-label" aria-hidden="true">
						{#each [0, 6, 12, 18] as hours (hours)}
							<span style="left:{place(timeline.from + hours * 3600)}%"
								>{clock((timeline.from + hours * 3600) * 1000)}</span
							>
						{/each}
						<span class="now">{t('maintenant')}</span>
					</div>
				{:else}
					<p class="text-label">{timelineProblem || t('Chronologie…')}</p>
				{/if}
				{#if replayProblem}<p class="problem" role="status">{replayProblem}</p>{/if}
			</div>
			<aside class="side">
				<p class="label">{t('DERNIÈRES DÉTECTIONS')}</p>
				{#if opened.events?.length}
					<ul class="events">
						{#each opened.events as event (event.id ?? event.at)}
							<li>
								<button
									type="button"
									class="event"
									aria-pressed={picked?.id === event.id}
									onclick={() => ((replay = null), (picked = event), (playing = false))}
								>
									{#if event.id}
										<img src={eventMedia(event.id, 'thumbnail')} alt="" loading="lazy" />
									{/if}
									<span><span class="text-label">{clock(event.at)}</span> {event.label}</span>
								</button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-label">{t('Aucune détection récente.')}</p>
				{/if}
				{#if ptz?.presets.length}
					<p class="label">{t('POSITIONS')}</p>
					<div class="presets">
						{#each ptz.presets as preset (preset)}
							<button
								type="button"
								class="cmd"
								onclick={() => ((picked = null), sendPtz(`preset_${preset}`))}>{preset}</button
							>
						{/each}
					</div>
				{/if}
				{#if ptzProblem}<p class="problem" role="alert">{ptzProblem}</p>{/if}
				{#if data?.href}
					<a class="open" href={data.href} target="_blank" rel="noopener noreferrer"
						>{t('OUVRIR FRIGATE ↗')}</a
					>
				{/if}
			</aside>
		</div>
	{/if}
</dialog>

<style>
	/* La lightbox : la caméra au centre, ses détections à côté (dessous sur un écran étroit). */
	/* `margin: auto` : la remise à zéro de Tailwind retire celle du navigateur, qui centre la fenêtre. */
	.lightbox {
		margin: auto;
		width: min(96vw, 90rem);
		max-width: none;
		max-height: 94vh;
		padding: 0;
		border: 1px solid color-mix(in srgb, var(--sec) 45%, transparent);
		background: #000;
		color: var(--color-ink);
		clip-path: polygon(
			12px 0,
			100% 0,
			100% calc(100% - 12px),
			calc(100% - 12px) 100%,
			0 100%,
			0 12px
		);
	}
	.lightbox::backdrop {
		background: rgb(0 0 0 / 0.78);
	}
	.box {
		display: grid;
		grid-template-columns: 1fr 16rem;
		grid-template-rows: auto 1fr auto;
		gap: 0.6rem 1rem;
		padding: 0.8rem 1rem 1rem;
	}
	.top {
		display: flex;
		grid-column: 1 / -1;
		align-items: center;
		gap: 0.5rem;
	}
	.name {
		font-size: 0.85rem;
		letter-spacing: 0.12em;
	}
	.close {
		min-width: var(--hit);
		min-height: var(--hit);
		margin-left: auto;
		border: 0;
		background: rgb(255 255 255 / 0.1);
		color: var(--color-bright);
		cursor: pointer;
	}
	.close:hover {
		background: rgb(255 255 255 / 0.2);
	}
	.stage {
		position: relative;
		min-height: 0;
		aspect-ratio: 16 / 9;
		background: #000;
		view-transition-name: cam-zoom;
	}
	.big {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	/* La frise sous l'image ; à côté, les détections occupent toute la hauteur. */
	.timeline {
		display: flex;
		grid-column: 1;
		grid-row: 3;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		font-size: 0.72rem;
	}
	.timeline p {
		margin: 0;
	}
	.strip {
		display: flex;
		gap: 0.5rem;
	}
	.track {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: var(--hit);
		padding: 0;
		border: 1px solid color-mix(in srgb, var(--sec) 30%, transparent);
		background: rgb(255 255 255 / 0.04);
		cursor: pointer;
	}
	.track:focus-visible {
		outline: 2px solid var(--sec);
		outline-offset: 2px;
	}
	.span,
	.mark,
	.cursor {
		position: absolute;
		pointer-events: none;
	}
	/* Ce qui est enregistré : une bande grise au milieu. */
	.span {
		top: 38%;
		bottom: 38%;
		background: rgb(255 255 255 / 0.28);
	}
	/* Une détection, puis une alerte, par-dessus : plus hautes que l'enregistrement. */
	.mark {
		top: 15%;
		bottom: 15%;
		min-width: 2px;
		background: color-mix(in srgb, var(--sec) 75%, transparent);
	}
	.mark.alert {
		background: var(--color-red);
	}
	.mark.on {
		outline: 1px solid #fff;
	}
	.cursor {
		top: -3px;
		bottom: -3px;
		width: 2px;
		background: #fff;
	}
	.tip {
		position: absolute;
		bottom: calc(100% + 4px);
		padding: 0.15rem 0.4rem;
		border: 1px solid color-mix(in srgb, var(--sec) 45%, transparent);
		background: #000;
		color: var(--color-bright);
		white-space: nowrap;
		pointer-events: none;
		translate: -50% 0;
	}
	.tip.flip {
		translate: -100% 0;
	}
	.steps .cmd {
		min-width: var(--hit);
		border: 1px solid color-mix(in srgb, var(--sec) 30%, transparent);
	}
	.steps .cmd:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.axis {
		position: relative;
		height: 1rem;
		margin-right: calc(var(--hit) * 2 + 0.5rem);
		font-size: 0.65rem;
	}
	.axis span {
		position: absolute;
		translate: -50% 0;
	}
	.axis span:first-child {
		translate: 0 0;
	}
	.axis .now {
		right: 0;
		translate: 0 0;
	}
	.side {
		grid-column: 2;
		grid-row: 2 / span 2;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
		font-size: 0.78rem;
	}
	.label {
		margin: 0;
		color: var(--color-label);
		font-size: 0.68rem;
		letter-spacing: 0.12em;
	}
	.events {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.side p {
		margin: 0;
	}
	/* Une détection : sa miniature, son heure et ce qui a été vu ; la regardée est soulignée. */
	.event {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		min-height: var(--hit);
		padding: 0.2rem;
		border: 1px solid transparent;
		background: none;
		color: var(--color-bright);
		text-align: left;
		cursor: pointer;
	}
	.event:hover,
	.event[aria-pressed='true'] {
		border-color: color-mix(in srgb, var(--sec) 60%, transparent);
		background: color-mix(in srgb, var(--sec) 10%, transparent);
	}
	.event img {
		flex: none;
		width: 4.2rem;
		height: 2.6rem;
		object-fit: cover;
		background: #111;
	}
	.cmd {
		min-height: var(--hit);
		padding: 0 0.7rem;
		border: 0;
		background: rgb(0 0 0 / 0.7);
		color: var(--color-bright);
		font-size: 0.72rem;
		letter-spacing: 0.1em;
		cursor: pointer;
	}
	.cmd:hover {
		background: color-mix(in srgb, var(--sec) 30%, #000);
	}
	.over {
		position: absolute;
		top: 0.5rem;
		left: 0.5rem;
		display: flex;
		gap: 0.4rem;
	}
	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}
	.presets .cmd {
		background: rgb(255 255 255 / 0.1);
	}
	/* La croix, en bas à droite de l'image : trois rangées, le bouton du milieu vide. */
	.pad {
		position: absolute;
		right: 0.8rem;
		bottom: 0.8rem;
		display: grid;
		grid-template: repeat(3, var(--hit)) / repeat(3, var(--hit));
	}
	.pad button {
		border: 0;
		background: rgb(0 0 0 / 0.6);
		color: var(--sec);
		cursor: pointer;
		touch-action: none;
		user-select: none;
	}
	.pad button:active {
		background: color-mix(in srgb, var(--sec) 40%, #000);
		color: #000;
	}
	.pad .up {
		grid-area: 1 / 2;
	}
	.pad .left {
		grid-area: 2 / 1;
	}
	.pad .right {
		grid-area: 2 / 3;
	}
	.pad .down {
		grid-area: 3 / 2;
	}
	.problem {
		color: var(--color-red);
	}
	.open {
		display: inline-flex;
		align-items: center;
		min-height: var(--hit);
		margin-top: auto;
		color: var(--sec);
		letter-spacing: 0.12em;
	}
	@media (max-width: 56rem) {
		.box {
			grid-template-columns: 1fr;
		}
		.timeline,
		.side {
			grid-column: 1;
			grid-row: auto;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.stage {
			view-transition-name: none;
		}
	}
	.pick {
		display: inline-flex;
		gap: 0.25rem;
		align-items: baseline;
		padding: 0;
		border: 0;
		background: none;
		color: var(--sec);
		font-size: 0.7rem;
		letter-spacing: 0.12em;
		cursor: pointer;
	}
	.pick:focus-visible {
		outline: 1px solid var(--sec);
		outline-offset: 2px;
	}
	@media (pointer: coarse) {
		.pick {
			min-height: 44px;
		}
	}
	.none {
		margin: 0;
	}
	.problem {
		max-width: 14rem;
		padding: 0.3rem 0.5rem;
		color: var(--color-red);
	}
	.shot {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	/* Fond plein : le texte reste lisible quelle que soit l'image. */
	.cam > span {
		z-index: 1;
		padding: 0 0.25rem;
		background: rgb(0 0 0 / 0.72);
	}
	.cam {
		position: relative;
		display: block;
		width: 100%;
		min-height: 0;
		padding: 0;
		color: inherit;
		text-align: left;
		cursor: zoom-in;
		overflow: hidden;
		border: 1px solid color-mix(in srgb, var(--sec) 35%, transparent);
		background:
			repeating-linear-gradient(
				0deg,
				color-mix(in srgb, var(--sec) 6%, transparent) 0 2px,
				transparent 2px 4px
			),
			#000;
	}
	.corners {
		position: absolute;
		inset: 0;
		width: 2.2rem;
		height: 2.2rem;
		margin: auto;
		opacity: 0.5;
	}
</style>
