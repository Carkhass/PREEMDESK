<script>
	import { t } from '#lib/i18n/t.js';
	import { layoutBlueprint } from './blueprint.js';

	/**
	 * Plan architectural 2D ("Mur 2D") aéré et lisible :
	 * - Palette et chanfreins 45° alignés sur la vue 3D ISO Preemdesk.
	 * - Au survol ou clic sur un élément, sa chaîne reste lumineuse et tout le reste s'estompe.
	 * @type {{
	 *   data: any,
	 *   selectedId?: string | null,
	 *   isolatedId?: string | null,
	 *   lockedId?: string | null,
	 *   showLan?: boolean,
	 *   anonymized?: boolean,
	 *   onhover?: (id: string | null) => void,
	 *   onpick?: (id: string | null) => void,
	 *   onrelease?: () => void,
	 *   fullscreen?: boolean,
	 *   ontogglefullscreen?: (event?: MouseEvent) => void,
	 *   svgEl?: SVGSVGElement
	 * }}
	 */
	let {
		data,
		selectedId = null,
		isolatedId = null,
		lockedId = null,
		showLan = $bindable(true),
		anonymized = false,
		onhover,
		onpick,
		onrelease,
		fullscreen = false,
		ontogglefullscreen,
		svgEl = $bindable()
	} = $props();

	let zoom = $state(1);
	let pan = $state({ x: 0, y: 0 });
	let dragging = $state(false);
	/** @type {{ x: number, y: number, px: number, py: number, moved: boolean } | null} */
	let drag = null;
	let skipClick = false;

	const scene = $derived(layoutBlueprint(data, { showLan, anonymized }));
	const focusId = $derived(lockedId ?? isolatedId ?? null);
	const litSet = $derived(focusId ? (scene.related.get(focusId) ?? new Set([focusId])) : null);
	const activeFocusLinks = $derived(focusId ? scene.focusLinksOf(focusId) : []);

	/** @param {string} id */
	const isLit = (id) => !litSet || litSet.has(id);
	/** @param {string} id */
	const nodeOpacity = (id) => (!litSet ? 1 : litSet.has(id) ? 1 : 0.16);
	/** @param {string} str @param {number} max */
	const clip = (str, max) => (str.length > max ? `${str.slice(0, max - 1)}…` : str);

	/** Tracés chanfreinés à 45° façon Preemdesk. */
	const chamfer = (
		/** @type {number} */ x,
		/** @type {number} */ y,
		/** @type {number} */ w,
		/** @type {number} */ h,
		c = 10
	) =>
		`M${x},${y} L${x + w - c},${y} L${x + w},${y + c} L${x + w},${y + h} L${x + c},${y + h} L${x},${y + h - c} Z`;

	/** @param {number} pct */
	const barColor = (pct) =>
		pct >= 90 ? 'var(--color-red)' : pct >= 75 ? 'var(--color-warn)' : 'var(--color-green)';

	/** @param {string} state */
	const ledColor = (state) =>
		state === 'down' || state === 'off'
			? 'var(--color-red)'
			: state === 'up'
				? 'var(--color-green)'
				: 'var(--color-label)';

	/** @param {number} next */
	function setZoom(next) {
		const clamped = Math.round(Math.min(3.2, Math.max(0.7, next)) * 100) / 100;
		zoom = clamped;
		if (clamped <= 1) pan = { x: 0, y: 0 };
	}

	function resetView() {
		zoom = 1;
		pan = { x: 0, y: 0 };
	}

	/** @param {WheelEvent} e */
	function onWheel(e) {
		e.preventDefault();
		setZoom(zoom + (e.deltaY < 0 ? 0.16 : -0.16));
	}

	/** @param {PointerEvent} e */
	function onPointerDown(e) {
		if (e.button !== 0 || /** @type {Element} */ (e.target).closest('button, .bp-node')) return;
		drag = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
		dragging = true;
		/** @type {HTMLElement} */ (e.currentTarget).setPointerCapture(e.pointerId);
	}

	/** @param {PointerEvent} e */
	function onPointerMove(e) {
		if (!drag) return;
		const dx = e.clientX - drag.x;
		const dy = e.clientY - drag.y;
		if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
		pan = {
			x: Math.max(-1200, Math.min(1200, drag.px + dx)),
			y: Math.max(-800, Math.min(800, drag.py + dy))
		};
	}

	function onPointerUp() {
		if (drag?.moved) skipClick = true;
		drag = null;
		dragging = false;
	}

	const hasLan = $derived(
		Boolean(data?.lanDevices?.list?.length) ||
			Boolean(data?.nodes?.some((/** @type {any} */ n) => n.kind === 'device'))
	);
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<div
	class="bp-stage"
	class:dragging
	role="group"
	aria-label={t('Topologie totale 2D sur mur technique')}
	onwheel={onWheel}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
	onpointerleave={() => onhover?.(null)}
	onclick={(e) => {
		if (skipClick) {
			skipClick = false;
			return;
		}
		if (!(/** @type {Element} */ (e.target).closest('button, .bp-node'))) onrelease?.();
	}}
>
	<div class="bp-canvas" style:transform="translate({pan.x}px, {pan.y}px) scale({zoom})">
		<svg
			bind:this={svgEl}
			viewBox="0 0 {scene.width} {scene.height}"
			class="bp-svg"
			aria-hidden="true"
		>
			<defs>
				<pattern id="bp-grid" width="32" height="32" patternUnits="userSpaceOnUse">
					<path
						d="M 32 0 L 0 0 0 32"
						fill="none"
						stroke="var(--color-line-soft)"
						stroke-width="0.65"
					/>
				</pattern>
			</defs>

			<!-- Fond noir Preemdesk + grille fine technique -->
			<rect x="0" y="0" width={scene.width} height={scene.height} fill="#040508" />
			<rect
				x="20"
				y="20"
				width={scene.width - 40}
				height={scene.height - 40}
				fill="url(#bp-grid)"
			/>

			<!-- Bandeau titre en haut -->
			<text x="76" y="48" class="bp-title">HOMELAB // {t('PLAN 2D')}</text>
			<text x="76" y="72" class="bp-subtitle">
				{t({ one: '{n} hôte', other: '{n} hôtes' }, { n: scene.stats.hosts })} · {t(
					{ one: '{n} nœud', other: '{n} nœuds' },
					{ n: scene.stats.nodes }
				)}{scene.stats.lanTotal ? ` · ${scene.stats.lanOnline}/${scene.stats.lanTotal} LAN` : ''}
			</text>
			<g transform="translate({scene.width - 320}, 26)">
				<path
					d={chamfer(0, 0, 244, 34, 8)}
					fill="#000"
					stroke={scene.stats.anomalies ? 'var(--color-red)' : 'var(--color-green)'}
					stroke-width="1"
				/>
				<circle
					cx="16"
					cy="17"
					r="4.5"
					fill={scene.stats.anomalies ? 'var(--color-red)' : 'var(--color-green)'}
				/>
				<text
					x="31"
					y="21.5"
					fill={scene.stats.anomalies ? 'var(--color-red)' : 'var(--color-green)'}
					class="bp-pill"
				>
					{scene.stats.anomalies
						? t({ one: '{n} ANOMALIE', other: '{n} ANOMALIES' }, { n: scene.stats.anomalies })
						: t('SYSTÈME NOMINAL')}
				</text>
			</g>

			<!-- Repères discrets de zones architecturales + périmètre Cluster translucide (sous les liens) -->
			{#if scene.clusterFrame}
				{@const cf = scene.clusterFrame}
				<g style:opacity={focusId ? 0.38 : 0.92} class="bp-fade">
					<path
						d={chamfer(cf.x, cf.y, cf.w, cf.h, 14)}
						fill="rgb(10 14 20 / 0.35)"
						stroke="var(--acc)"
						stroke-opacity="0.28"
						stroke-dasharray="6 4"
						stroke-width="1.1"
					/>
					<text x={cf.x + 18} y={cf.y + 20} fill="var(--acc)" class="bp-sec-lbl">
						{cf.label}
					</text>
				</g>
			{/if}

			{#each scene.sections as sec (sec.id)}
				<g style:opacity={focusId ? 0.28 : 0.85} class="bp-fade">
					<line
						x1="72"
						y1={sec.y}
						x2={scene.width - 72}
						y2={sec.y}
						stroke={sec.color}
						stroke-opacity="0.2"
						stroke-dasharray="3 5"
					/>
					<rect
						x="76"
						y={sec.y - 12}
						width={sec.label.length * 8.8 + 20}
						height="22"
						fill="#040508"
					/>
					<text x="80" y={sec.y + 4} fill={sec.color} class="bp-sec-lbl">{sec.label}</text>
				</g>
			{/each}

			<!-- Bus orthogonaux propres + arbre hôte -> invités (sous les cartes, jamais au-dessus des textes) -->
			{#each scene.busLines as line (line.id)}
				{@const busLit = !focusId || (isLit(line.from) && isLit(line.to))}
				<path
					d={line.d}
					fill="none"
					stroke={line.color}
					stroke-width={busLit && focusId ? 1.8 : 1.4}
					stroke-dasharray={line.dashed ? '5 4' : undefined}
					style:opacity={!focusId ? 0.78 : busLit ? 0.62 : 0.08}
					class="bp-fade"
				/>
			{/each}
			{#each scene.treeBranches as br (br.id)}
				{@const brLit = !focusId || (isLit(br.from) && isLit(br.to))}
				<g style:opacity={!focusId ? 0.65 : brLit ? 0.52 : 0.07} class="bp-fade">
					<path
						d={br.d}
						fill="none"
						stroke={br.down ? 'var(--color-red)' : 'var(--acc)'}
						stroke-width="1.4"
						stroke-dasharray={br.ex !== null ? '4 3' : undefined}
					/>
					<circle
						cx={br.jx}
						cy={br.jy}
						r="2.4"
						fill={br.down ? 'var(--color-red)' : 'var(--acc)'}
					/>
					{#if br.ex !== null && br.ey !== null}
						<circle
							cx={br.ex}
							cy={br.ey}
							r="2.4"
							fill="#040508"
							stroke={br.down ? 'var(--color-red)' : 'var(--acc)'}
							stroke-width="1.2"
						/>
					{/if}
				</g>
			{/each}
			{#each scene.junctions as junc, ji (ji)}
				<rect
					x={junc.x - 3}
					y={junc.y - 3}
					width="6"
					height="6"
					fill="#040508"
					stroke={junc.color}
					stroke-width="1.3"
					style:opacity={focusId ? 0.2 : 0.85}
					class="bp-fade"
				/>
			{/each}
			{#if !focusId}
				{#each scene.busLines as line (line.id)}
					{#if line.label}
						<rect
							x={line.lx - line.label.length * 4.6 - 13}
							y={line.ly - 13}
							width={line.label.length * 9.2 + 26}
							height="26"
							fill="#040508"
							stroke={line.color}
							stroke-opacity="0.7"
						/>
						<text
							x={line.lx}
							y={line.ly + 4.5}
							text-anchor="middle"
							fill={line.color}
							class="bp-bus-lbl">{line.label}</text
						>
					{/if}
				{/each}
			{/if}

			<!-- Couche 1 : Bordure WAN · Routeur · Tunnel -->
			{#each scene.topCards as card (card.id)}
				{@const isSel =
					focusId === card.id || (!focusId && selectedId === card.id && lockedId === card.id)}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<g
					role="button"
					tabindex="-1"
					class="bp-node bp-fade"
					style:opacity={nodeOpacity(card.id)}
					onclick={(e) => {
						e.stopPropagation();
						onpick?.(card.id);
					}}
					onpointerenter={() => onhover?.(card.id)}
					onpointerleave={() => onhover?.(null)}
				>
					<path
						d={chamfer(card.x, card.y, card.w, card.h, 10)}
						fill="#07090e"
						stroke={isSel ? 'var(--acc)' : card.state === 'down' ? 'var(--color-red)' : card.color}
						stroke-opacity={isSel ? 1 : 0.78}
						stroke-width={isSel ? 2.2 : 1.2}
					/>
					<circle cx={card.x + 16} cy={card.y + 22} r="4.2" fill={ledColor(card.state)} />
					<text x={card.x + 28} y={card.y + 27.5} fill={card.color} class="bp-card-title">
						{clip(card.displayName.toUpperCase(), 16)}
					</text>
					<text
						x={card.x + card.w - 14}
						y={card.y + 27.5}
						text-anchor="end"
						fill={card.color}
						class="bp-ip"
					>
						{card.displayIp}
					</text>
					<text x={card.x + 16} y={card.y + 56} class="bp-meta">
						{clip(card.role || '', 26)}
					</text>
					{#if card.displaySub}
						<rect
							x={card.x + 16}
							y={card.y + 72}
							width={Math.min(card.w - 32, card.displaySub.length * 8.8 + 22)}
							height="28"
							fill="#000"
							stroke={card.color}
							stroke-opacity="0.45"
						/>
						<text x={card.x + 27} y={card.y + 91} class="bp-chip">{clip(card.displaySub, 28)}</text>
					{/if}
				</g>
			{/each}

			<!-- Couche 1b : Cœur Réseau (DNS, Proxy, MQTT, VPN) -->
			{#each scene.coreCards as card (card.id)}
				{@const isSel = focusId === card.id || lockedId === card.id}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<g
					role="button"
					tabindex="-1"
					class="bp-node bp-fade"
					style:opacity={nodeOpacity(card.id)}
					onclick={(e) => {
						e.stopPropagation();
						onpick?.(card.id);
					}}
					onpointerenter={() => onhover?.(card.id)}
					onpointerleave={() => onhover?.(null)}
				>
					<path
						d={chamfer(card.x, card.y, card.w, card.h, 9)}
						fill="#07090e"
						stroke={isSel ? 'var(--acc)' : card.state === 'down' ? 'var(--color-red)' : card.color}
						stroke-opacity={isSel ? 1 : 0.75}
						stroke-width={isSel ? 2.2 : 1.15}
					/>
					<circle cx={card.x + 16} cy={card.y + 22} r="4" fill={ledColor(card.state)} />
					<text x={card.x + 28} y={card.y + 27} fill={card.color} class="bp-card-title">
						{clip(card.displayName.toUpperCase(), 16)}
					</text>
					<text
						x={card.x + card.w - 14}
						y={card.y + 27}
						text-anchor="end"
						fill={card.color}
						class="bp-ip"
					>
						{card.displayIp}
					</text>
					<text x={card.x + 16} y={card.y + 55} class="bp-meta">
						{clip(card.roleLine || '', 30)}
					</text>
					{#if card.total}
						<text x={card.x + 16} y={card.y + 80} class="bp-sub"
							>{clip(String(card.total), 30)}</text
						>
					{/if}
				</g>
			{/each}

			<!-- Couche 2 : Hyperviseurs (têtes de sous-arbres) -->
			{#each scene.chassis as host (host.id)}
				{@const isSel = focusId === host.id || lockedId === host.id}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<g
					role="button"
					tabindex="-1"
					class="bp-node bp-fade"
					style:opacity={nodeOpacity(host.id)}
					onclick={(e) => {
						e.stopPropagation();
						onpick?.(host.id);
					}}
					onpointerenter={() => onhover?.(host.id)}
					onpointerleave={() => onhover?.(null)}
				>
					<path
						d={chamfer(host.x, host.y, host.w, host.h, 10)}
						fill="#07090e"
						stroke={isSel
							? 'var(--acc)'
							: host.state === 'down'
								? 'var(--color-red)'
								: 'var(--acc)'}
						stroke-opacity={isSel ? 1 : 0.72}
						stroke-width={isSel ? 2.2 : 1.25}
					/>
					<polygon
						points="{host.x},{host.y} {host.x + 224},{host.y} {host.x + 206},{host.y +
							31} {host.x},{host.y + 31}"
						fill={host.state === 'down' ? 'var(--color-red)' : 'var(--acc)'}
					/>
					<circle cx={host.x + 15} cy={host.y + 15.5} r="4" fill="#000" />
					<text x={host.x + 27} y={host.y + 21} class="bp-host-tab"
						>{clip(host.displayName.toUpperCase(), 14)}</text
					>
					<text
						x={host.x + host.w - 14}
						y={host.y + 21.5}
						text-anchor="end"
						fill="var(--acc)"
						class="bp-ip">{host.displayIp}</text
					>
					<text x={host.x + 15} y={host.y + 57} class="bp-meta-bright">
						{[
							host.cpu != null ? `CPU ${host.cpu}%` : '',
							host.ram != null ? `RAM ${host.ram}%` : ''
						]
							.filter(Boolean)
							.join(' · ') ||
							(host.state === 'down' || host.state === 'off' ? t('HORS LIGNE') : t('EN LIGNE'))}
					</text>
					<text x={host.x + host.w - 14} y={host.y + 57} text-anchor="end" class="bp-sub">
						{host.guestsCount
							? t({ one: '{n} INVITÉ', other: '{n} INVITÉS' }, { n: host.guestsCount })
							: host.state === 'down' || host.state === 'off'
								? t('ÉTEINT')
								: t({ one: '{n} INVITÉ', other: '{n} INVITÉS' }, { n: 0 })}
					</text>
					{#if host.cpu != null}
						<rect x={host.x + 15} y={host.y + 75} width={host.w - 30} height="7" fill="#181b22" />
						<rect
							x={host.x + 15}
							y={host.y + 75}
							width={((host.w - 30) * Math.min(100, host.cpu)) / 100}
							height="7"
							fill={barColor(host.cpu)}
						/>
					{/if}
				</g>
			{/each}

			<!-- VMs / LXC en arbre sous chaque hyperviseur -->
			{#each scene.vmCards as vm (vm.id)}
				{@const isSel = focusId === vm.id || lockedId === vm.id}
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<g
					role="button"
					tabindex="-1"
					class="bp-node bp-fade"
					style:opacity={nodeOpacity(vm.id)}
					onclick={(e) => {
						e.stopPropagation();
						onpick?.(vm.id);
					}}
					onpointerenter={() => onhover?.(vm.id)}
					onpointerleave={() => onhover?.(null)}
				>
					<path
						d={chamfer(vm.x, vm.y, vm.w, vm.h, 7)}
						fill="#05070c"
						stroke={isSel ? 'var(--acc)' : vm.state === 'down' ? 'var(--color-red)' : 'var(--acc)'}
						stroke-opacity={isSel ? 1 : 0.45}
						stroke-width={isSel ? 2.2 : 1.05}
					/>
					<circle cx={vm.x + 13} cy={vm.y + 21} r="3.8" fill={ledColor(vm.state)} />
					<text x={vm.x + 24} y={vm.y + 26} class="bp-vm-title">
						{clip(vm.displayName, 16)}
					</text>
					{#if vm.displaySub}
						<rect
							x={vm.x + vm.w - 92}
							y={vm.y + 10}
							width="82"
							height="22"
							fill="#0d1017"
							stroke="var(--color-line)"
						/>
						<text x={vm.x + vm.w - 51} y={vm.y + 25} text-anchor="middle" class="bp-badge">
							{clip(vm.displaySub.toUpperCase(), 9)}
						</text>
					{/if}
					<text x={vm.x + 13} y={vm.y + 49} class="bp-vm-stats">
						{[
							vm.displayIp,
							vm.cpu != null ? `CPU ${vm.cpu}%` : '',
							vm.ram != null ? `RAM ${vm.ram}%` : ''
						]
							.filter(Boolean)
							.join(' · ')}
					</text>

					{#each vm.bulletServices.slice(0, 6) as srv, si (srv.name + si)}
						{@const sy = vm.y + 72 + si * 23}
						<circle cx={vm.x + 15} cy={sy - 4} r="2.8" fill={ledColor(srv.state)} />
						<text x={vm.x + 26} y={sy} class="bp-srv-name">{clip(srv.name, 18)}</text>
						{#if srv.meta}
							<text x={vm.x + vm.w - 12} y={sy} text-anchor="end" class="bp-srv-meta">
								{clip(srv.meta, 11)}
							</text>
						{/if}
					{/each}
				</g>
			{/each}

			<!-- Couche 3a : Stockage / NAS + disques -->
			{#if scene.storagePanel}
				{@const sp = scene.storagePanel}
				{@const colW = (sp.w - 28 - (sp.cols - 1) * 10) / sp.cols}
				{@const spLit = !focusId || sp.nas.some((/** @type {any} */ n) => isLit(n.id))}
				<g class="bp-fade" style:opacity={spLit ? 1 : 0.16}>
					<path
						d={chamfer(sp.x, sp.y, sp.w, sp.h, 12)}
						fill="rgb(8 10 14 / 0.94)"
						stroke="var(--d3)"
						stroke-opacity="0.65"
						stroke-width="1.2"
					/>
					<polygon
						points="{sp.x},{sp.y} {sp.x + 268},{sp.y} {sp.x + 250},{sp.y + 31} {sp.x},{sp.y + 31}"
						fill="var(--d3)"
					/>
					<text x={sp.x + 16} y={sp.y + 21} class="bp-host-tab">
						{clip(sp.nas[0]?.displayName?.toUpperCase() || t('STOCKAGE // NAS'), 18)}
					</text>
					<text
						x={sp.x + sp.w - 16}
						y={sp.y + 21.5}
						text-anchor="end"
						fill="var(--d3)"
						class="bp-ip"
					>
						{sp.nas[0]?.displayIp || ''}
					</text>

					{#if sp.volumes.length}
						{#each sp.volumes as vol, vi (vol.name + vi)}
							{@const col = vi % sp.cols}
							{@const row = Math.floor(vi / sp.cols)}
							{@const vx = sp.x + 14 + col * (colW + 10)}
							{@const vy = sp.y + 48 + row * 90}
							{@const pct = vol.percent ?? 0}
							<path
								d={chamfer(vx, vy, colW, 78, 6)}
								fill="#030407"
								stroke="var(--d3)"
								stroke-opacity="0.35"
							/>
							<text x={vx + 12} y={vy + 22} class="bp-vm-title">{clip(vol.name, 14)}</text>
							<text x={vx + 12} y={vy + 43} class="bp-meta">
								{clip(vol.value || vol.source, 16)}
							</text>
							<rect x={vx + 12} y={vy + 56} width={colW - 68} height="7" fill="#181b22" />
							<rect
								x={vx + 12}
								y={vy + 56}
								width={((colW - 68) * Math.min(100, pct)) / 100}
								height="7"
								fill={barColor(pct)}
							/>
							<text
								x={vx + colW - 12}
								y={vy + 63.5}
								text-anchor="end"
								fill={vol.percent != null ? barColor(pct) : 'var(--color-label)'}
								class="bp-pct"
							>
								{vol.percent != null ? `${pct}%` : '—'}
							</text>
						{/each}
					{:else}
						{#each sp.nas as nas, ni (nas.id)}
							{@const vx = sp.x + 14 + (ni % sp.cols) * (colW + 10)}
							{@const vy = sp.y + 48}
							{@const pct = nas.full ?? 0}
							<path
								d={chamfer(vx, vy, colW, 78, 6)}
								fill="#030407"
								stroke="var(--d3)"
								stroke-opacity="0.35"
							/>
							<text x={vx + 12} y={vy + 22} class="bp-vm-title">{clip(nas.displayName, 14)}</text>
							<text x={vx + 12} y={vy + 43} class="bp-meta">{nas.total || 'NAS'}</text>
							<rect x={vx + 12} y={vy + 56} width={colW - 68} height="7" fill="#181b22" />
							<rect
								x={vx + 12}
								y={vy + 56}
								width={((colW - 68) * Math.min(100, pct)) / 100}
								height="7"
								fill={barColor(pct)}
							/>
							<text
								x={vx + colW - 12}
								y={vy + 63.5}
								text-anchor="end"
								fill={nas.full != null ? barColor(pct) : 'var(--color-label)'}
								class="bp-pct"
							>
								{nas.full != null ? `${pct}%` : '—'}
							</text>
						{/each}
					{/if}
				</g>
			{/if}

			<!-- Couche 3b : Périphérie LAN & Wi-Fi groupée -->
			{#if scene.lanPanel}
				{@const lp = scene.lanPanel}
				{@const colW = (lp.w - 28 - (lp.cols - 1) * 10) / lp.cols}
				{@const lpLit = !focusId || isLit('router') || isLit('home')}
				<g class="bp-fade" style:opacity={lpLit ? 1 : 0.16}>
					<path
						d={chamfer(lp.x, lp.y, lp.w, lp.h, 12)}
						fill="rgb(8 10 14 / 0.94)"
						stroke="var(--d3)"
						stroke-opacity="0.65"
						stroke-width="1.2"
					/>
					<polygon
						points="{lp.x},{lp.y} {lp.x + 308},{lp.y} {lp.x + 290},{lp.y + 31} {lp.x},{lp.y + 31}"
						fill="var(--d3)"
					/>
					<text x={lp.x + 16} y={lp.y + 21} class="bp-host-tab">{t('PÉRIPHÉRIE LAN & WI-FI')}</text>
					<text x={lp.x + lp.w - 16} y={lp.y + 21.5} text-anchor="end" class="bp-meta-bright">
						{lp.onlineCount}/{lp.totalCount}
						{t('EN LIGNE')}
					</text>

					{#each lp.categories as cat, ci (cat.kind)}
						{@const col = ci % lp.cols}
						{@const row = Math.floor(ci / lp.cols)}
						{@const cx = lp.x + 14 + col * (colW + 10)}
						{@const cy = lp.y + 48 + row * 86}
						<path
							d={chamfer(cx, cy, colW, 74, 6)}
							fill="#030407"
							stroke="var(--d3)"
							stroke-opacity="0.35"
						/>
						<text x={cx + 12} y={cy + 21} class="bp-meta-bright">{clip(cat.label, 18)}</text>
						<text x={cx + 12} y={cy + 45} class="bp-cat-count">
							<tspan fill="var(--color-green)">{cat.online}</tspan>
							<tspan fill="var(--color-label)">/{cat.total}</tspan>
						</text>
						<text x={cx + 12} y={cy + 63} class="bp-srv-meta">
							{clip(cat.names.join(', '), 20)}
						</text>
					{/each}
				</g>
			{/if}

			<!-- Pistes ciblées au survol/clic : RENDUES AU-DESSUS DE TOUTES LES CARTES (zéro câble masqué) -->
			{#each activeFocusLinks as link (link.id)}
				<path
					d={link.d}
					fill="none"
					stroke={link.color}
					stroke-width="5.5"
					stroke-opacity="0.16"
					stroke-linejoin="round"
				/>
				<path
					d={link.d}
					fill="none"
					stroke={link.color}
					stroke-width="2.2"
					stroke-opacity="0.98"
					stroke-linejoin="round"
				/>
			{/each}
			{#each activeFocusLinks as link (link.id)}
				<circle
					cx={link.sx}
					cy={link.sy}
					r="3.6"
					fill="#040508"
					stroke={link.color}
					stroke-width="1.8"
				/>
				<circle cx={link.tx} cy={link.ty} r="3.6" fill={link.color} />
			{/each}
			{#each activeFocusLinks as link (link.id)}
				{#if link.label}
					<rect
						x={link.lx - link.label.length * 4.6 - 13}
						y={link.ly - 13}
						width={link.label.length * 9.2 + 26}
						height="26"
						fill="#040508"
						stroke={link.color}
						stroke-width="1.2"
					/>
					<text
						x={link.lx}
						y={link.ly + 4.5}
						text-anchor="middle"
						fill={link.color}
						class="bp-bus-lbl">{link.label}</text
					>
				{/if}
			{/each}

			<!-- Couche 4 : Légende Preemdesk -->
			<g transform="translate(76, {scene.legendY})">
				<path
					d={chamfer(0, 0, scene.width - 152, 48, 8)}
					fill="#030407"
					stroke="var(--color-line)"
				/>
				<text x="18" y="29" class="bp-meta-bright">{t('LÉGENDE')}</text>

				<line x1="112" y1="24" x2="142" y2="24" stroke="var(--d4)" stroke-width="2.4" />
				<text x="150" y="29" class="bp-legend">{t('Bordure / WAN')}</text>

				<line x1="304" y1="24" x2="334" y2="24" stroke="var(--sec)" stroke-width="2.4" />
				<text x="342" y="29" class="bp-legend">{t('Réseau / Proxy / DNS')}</text>

				<line x1="552" y1="24" x2="582" y2="24" stroke="var(--acc)" stroke-width="2.4" />
				<text x="590" y="29" class="bp-legend">{t('Hyperviseurs / VMs')}</text>

				<line x1="778" y1="24" x2="808" y2="24" stroke="var(--d3)" stroke-width="2.4" />
				<text x="816" y="29" class="bp-legend">{t('Stockage / LAN')}</text>

				<circle cx="976" cy="24" r="4.5" fill="var(--color-green)" />
				<text x="988" y="29" class="bp-legend">{t('En ligne')}</text>

				<circle cx="1098" cy="24" r="4.5" fill="var(--color-red)" />
				<text x="1110" y="29" class="bp-legend">{t('Hors ligne')}</text>

				<text x={scene.width - 170} y="29" text-anchor="end" fill="var(--acc)" class="bp-stamp">
					PREEMDESK // {t('PLAN 2D')}
				</text>
			</g>
		</svg>
	</div>

	<div class="bp-controls font-mono">
		{#if hasLan}
			<button
				type="button"
				class="bp-btn"
				class:active={showLan}
				aria-pressed={showLan}
				onclick={() => (showLan = !showLan)}
			>
				+ LAN
			</button>
		{/if}
		{#if Math.abs(zoom - 1) > 0.01}
			<button type="button" class="bp-btn" onclick={resetView}>{Math.round(zoom * 100)}%</button>
		{/if}
		<button
			type="button"
			class="bp-btn"
			onclick={() => setZoom(zoom - 0.2)}
			aria-label={t('Zoom arrière')}>−</button
		>
		<button
			type="button"
			class="bp-btn"
			onclick={() => setZoom(zoom + 0.2)}
			aria-label={t('Zoom avant')}>+</button
		>
		{#if ontogglefullscreen}
			<button
				type="button"
				class="bp-btn bp-btn-icon"
				class:active={fullscreen}
				aria-pressed={fullscreen}
				title={fullscreen ? t('Fermer (Échap)') : t('Ouvrir en plein écran')}
				aria-label={fullscreen ? t('Fermer (Échap)') : t('Ouvrir la topologie en plein écran')}
				onclick={(e) => ontogglefullscreen?.(e)}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path
						d={fullscreen
							? 'M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3'
							: 'M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3'}
					/>
				</svg>
			</button>
		{/if}
	</div>
</div>

<style>
	.bp-stage {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: #040508;
		cursor: grab;
	}
	.bp-stage.dragging {
		cursor: grabbing;
	}
	.bp-canvas {
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		transform-origin: center;
	}
	.bp-svg {
		width: 100%;
		height: 100%;
		max-height: 100%;
		display: block;
	}
	.bp-node {
		cursor: pointer;
	}
	.bp-fade {
		transition: opacity 0.16s ease;
	}
	.bp-title {
		fill: var(--color-bright);
		font-family: var(--font-display);
		font-size: 29px;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.bp-subtitle {
		fill: var(--color-ink);
		font-family: var(--font-mono);
		font-size: 15.5px;
	}
	.bp-pill {
		font-family: var(--font-mono);
		font-size: 13.5px;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.bp-bus-lbl {
		font-family: var(--font-mono);
		font-size: 13.5px;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.bp-sec-lbl {
		font-family: var(--font-mono);
		font-size: 13.5px;
		font-weight: 700;
		letter-spacing: 0.11em;
	}
	.bp-host-tab {
		fill: #000;
		font-family: var(--font-display);
		font-size: 16.5px;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.bp-card-title {
		font-family: var(--font-mono);
		font-size: 17px;
		font-weight: 700;
	}
	.bp-vm-title {
		fill: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 16px;
		font-weight: 700;
	}
	.bp-ip {
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 600;
	}
	.bp-vm-stats {
		fill: var(--color-ink);
		font-family: var(--font-mono);
		font-size: 13.5px;
	}
	.bp-badge {
		fill: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 12.5px;
		font-weight: 700;
	}
	.bp-meta,
	.bp-legend {
		fill: var(--color-ink);
		font-family: var(--font-mono);
		font-size: 14px;
	}
	.bp-meta-bright {
		fill: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 600;
	}
	.bp-sub {
		fill: var(--color-label);
		font-family: var(--font-mono);
		font-size: 13px;
	}
	.bp-chip {
		fill: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 13.5px;
	}
	.bp-srv-name {
		fill: var(--color-bright);
		font-family: var(--font-mono);
		font-size: 13.5px;
	}
	.bp-srv-meta {
		fill: var(--color-label);
		font-family: var(--font-mono);
		font-size: 12.5px;
	}
	.bp-pct {
		font-family: var(--font-mono);
		font-size: 13.5px;
		font-weight: 700;
	}
	.bp-cat-count {
		font-family: var(--font-display);
		font-size: 20px;
		font-weight: 700;
	}
	.bp-stamp {
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.bp-controls {
		position: absolute;
		right: 0.55rem;
		bottom: 0.45rem;
		z-index: 3;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}
	.bp-btn {
		min-width: 1.7rem;
		min-height: 1.55rem;
		padding: 0 0.45rem;
		border: 1px solid var(--color-line);
		background: rgb(4 5 8 / 0.92);
		color: var(--color-ink);
		font: inherit;
		font-size: 0.68rem;
		letter-spacing: 0.06em;
		cursor: pointer;
	}
	.bp-btn:hover,
	.bp-btn.active {
		border-color: var(--acc);
		color: var(--acc);
	}
	.bp-btn-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0 0.35rem;
	}
	.bp-btn-icon svg {
		width: 0.85rem;
		height: 0.85rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
