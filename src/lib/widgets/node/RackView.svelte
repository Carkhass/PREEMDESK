<script>
	import { t } from '#lib/i18n/t.js';
	import Top from './Top.svelte';

	/**
	 * @typedef {{
	 *   id: string,
	 *   source: string,
	 *   name: string,
	 *   kind: string,
	 *   spec: string,
	 *   status: 'ok' | 'warn' | 'down' | 'off',
	 *   switchedOff?: boolean,
	 *   cpu: number,
	 *   ram: number,
	 *   ramDetail: string | null,
	 *   temp: number | null,
	 *   load: string | null,
	 *   uptime: string | null,
	 *   guests: string | null,
	 *   disk: string | null,
	 *   net: string | null,
	 *   top: boolean,
	 *   href: string | null,
	 *   cluster: string | null,
	 *   ha: { id: string, name: string, state: string }[]
	 * }} RackBlade
	 *
	 * @typedef {{
	 *   name: string,
	 *   quorate: boolean,
	 *   votes: number,
	 *   expected: number,
	 *   haTotal: number,
	 *   haOk: number,
	 *   migrations: { id: string, guest: string, from: string }[]
	 * }} RackCluster
	 */

	/**
	 * @type {{
	 *   clusters: RackCluster[],
	 *   nodes: RackBlade[],
	 *   order?: string[],
	 *   reorder?: boolean,
	 *   source?: 'live' | 'mock',
	 *   onorderchange?: (order: string[]) => void,
	 *   onoff?: (id: string, on?: boolean) => Promise<string | null>
	 * }}
	 */
	let {
		clusters = [],
		nodes = [],
		order = [],
		reorder = false,
		source,
		onorderchange,
		onoff
	} = $props();

	let expandedId = $state(/** @type {string | null} */ (null));
	let dragId = $state(/** @type {string | null} */ (null));
	let overId = $state(/** @type {string | null} */ (null));
	let offBusy = $state('');

	/** @param {RackBlade} blade */
	async function toggleSwitchedOff(blade) {
		if (!onoff || !blade.source || offBusy) return;
		offBusy = blade.id;
		await onoff(`source:${blade.source}`, blade.status !== 'off');
		offBusy = '';
	}

	/** Lames triées selon l'ordre choisi (les nouvelles machines suivent à la fin). */
	const ordered = $derived.by(() => {
		if (!order.length) return nodes;
		const rank = new Map(order.map((id, i) => [id, i]));
		return [...nodes].sort((a, b) => {
			const ra = rank.has(a.id) ? /** @type {number} */ (rank.get(a.id)) : 1e6;
			const rb = rank.has(b.id) ? /** @type {number} */ (rank.get(b.id)) : 1e6;
			return ra - rb;
		});
	});

	const online = $derived(ordered.filter((n) => n.status !== 'down' && n.status !== 'off'));
	const downCount = $derived(ordered.filter((n) => n.status === 'down').length);
	const avgCpu = $derived(
		online.length ? Math.round(online.reduce((s, n) => s + n.cpu, 0) / online.length) : 0
	);
	const avgRam = $derived(
		online.length ? Math.round(online.reduce((s, n) => s + n.ram, 0) / online.length) : 0
	);
	const tempMax = $derived.by(() => {
		const temps = online.map((n) => n.temp).filter((v) => typeof v === 'number');
		return temps.length ? Math.max(...temps) : null;
	});

	const standalone = $derived(ordered.filter((n) => !n.cluster));

	/** @param {string} id */
	function toggleBlade(id) {
		if (reorder) return;
		expandedId = expandedId === id ? null : id;
	}

	/**
	 * Déplace une lame dans son groupe (cluster ou indépendantes) et remonte la nouvelle liste complète.
	 * @param {string} id
	 * @param {-1 | 1} dir
	 * @param {RackBlade[]} group
	 */
	function moveInGroup(id, dir, group) {
		const idx = group.findIndex((item) => item.id === id);
		const nextIdx = idx + dir;
		if (idx < 0 || nextIdx < 0 || nextIdx >= group.length) return;
		swapBlades(id, group[nextIdx].id);
	}

	/** @param {string} fromId @param {string} toId */
	function swapBlades(fromId, toId) {
		if (!fromId || !toId || fromId === toId) return;
		const ids = ordered.map((n) => n.id);
		const from = ids.indexOf(fromId);
		const to = ids.indexOf(toId);
		if (from < 0 || to < 0) return;
		const [item] = ids.splice(from, 1);
		ids.splice(to, 0, item);
		onorderchange?.(ids);
	}

	/** @param {number} val @param {'acc' | 'sec'} tone */
	function barTone(val, tone) {
		if (val >= 88) return 'red';
		if (val >= 78) return 'warn';
		return tone;
	}

	const SEGS = Array.from({ length: 12 }, (_, i) => i);
</script>

{#snippet bladeRow(
	/** @type {RackBlade} */ blade,
	/** @type {number} */ index,
	/** @type {RackBlade[]} */ group
)}
	{@const isDown = blade.status === 'down'}
	{@const isOff = blade.status === 'off'}
	{@const isStopped = isDown || isOff}
	{@const isOpen = !reorder && expandedId === blade.id}
	{@const cpuFilled = isStopped ? 0 : Math.round((blade.cpu / 100) * SEGS.length)}
	{@const ramFilled = isStopped ? 0 : Math.round((blade.ram / 100) * SEGS.length)}
	{@const cpuTone = barTone(blade.cpu, 'acc')}
	{@const ramTone = barTone(blade.ram, 'sec')}
	<div
		class="blade"
		class:open={isOpen}
		class:warn={blade.status === 'warn'}
		class:down={isDown}
		class:off={isOff}
		class:dragging={dragId === blade.id}
		class:drag-over={overId === blade.id && dragId !== blade.id}
		draggable={reorder}
		ondragstart={(e) => {
			if (!reorder) return;
			dragId = blade.id;
			if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
		}}
		ondragover={(e) => {
			if (!reorder || !dragId) return;
			e.preventDefault();
			overId = blade.id;
		}}
		ondragleave={() => {
			if (overId === blade.id) overId = null;
		}}
		ondrop={(e) => {
			if (!reorder || !dragId) return;
			e.preventDefault();
			swapBlades(dragId, blade.id);
			dragId = null;
			overId = null;
		}}
		ondragend={() => {
			dragId = null;
			overId = null;
		}}
		role="listitem"
	>
		<div class="blade-main">
			<span class="rack-ear" aria-hidden="true"></span>

			{#if reorder}
				<div class="reorder-ctrls font-mono">
					<span class="grip" title={t('Glisser')}>⋮⋮</span>
					<button
						type="button"
						class="move-btn"
						disabled={index === 0}
						aria-label={t('Monter')}
						onclick={() => moveInGroup(blade.id, -1, group)}
					>
						↑
					</button>
					<button
						type="button"
						class="move-btn"
						disabled={index === group.length - 1}
						aria-label={t('Descendre')}
						onclick={() => moveInGroup(blade.id, 1, group)}
					>
						↓
					</button>
				</div>
			{/if}

			<button
				type="button"
				class="blade-hit"
				aria-expanded={isOpen}
				onclick={() => toggleBlade(blade.id)}
				data-search
			>
				<span
					class="dot"
					class:ok={blade.status === 'ok'}
					class:warn={blade.status === 'warn'}
					class:down={isDown}
					aria-hidden="true"
				></span>

				<span class="blade-id">
					<span class="blade-name">{blade.name}</span>
					{#if blade.kind && !blade.cluster}
						<span class="badge-kind font-mono">{blade.kind}</span>
					{/if}
					{#if blade.ha.length}
						<span class="badge-ha font-mono">HA {blade.ha.length}</span>
					{/if}
				</span>

				{#if isDown}
					<span class="blade-down font-mono">{t('Hors ligne')}</span>
				{:else if isOff}
					<span class="blade-off font-mono">{t('éteint')}</span>
				{:else}
					<span class="blade-bars">
						<span class="bar-block">
							<span class="bar-head font-mono">
								<span class="bar-lbl">CPU</span>
								<span class="bar-val {cpuTone}">{blade.cpu} %</span>
							</span>
							<span class="seg-bar" aria-hidden="true">
								{#each SEGS as seg (seg)}
									<span class="seg {seg < cpuFilled ? cpuTone : ''}"></span>
								{/each}
							</span>
						</span>
						<span class="bar-block">
							<span class="bar-head font-mono">
								<span class="bar-lbl">RAM</span>
								<span class="bar-val {ramTone}">{blade.ram} %</span>
							</span>
							<span class="seg-bar" aria-hidden="true">
								{#each SEGS as seg (seg)}
									<span class="seg {seg < ramFilled ? ramTone : ''}"></span>
								{/each}
							</span>
						</span>
					</span>
				{/if}

				<span class="blade-meta font-mono">
					{#if blade.temp !== null}
						<span class="meta-temp" class:hot={blade.temp >= 80}>{blade.temp} °C</span>
					{:else if !isStopped && blade.uptime}
						<span class="meta-up">{blade.uptime}</span>
					{/if}
					{#if blade.temp !== null && blade.uptime}
						<span class="meta-sub">{blade.uptime}</span>
					{/if}
				</span>

				{#if !reorder}
					<span class="caret font-mono" aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
				{/if}
			</button>

			{#if onoff && isStopped && blade.source && !reorder}
				<button
					type="button"
					class="off-btn font-mono"
					class:is-off={isOff}
					disabled={offBusy === blade.id}
					title={isOff ? t('Ne plus déclarer éteint') : t('Déclarer éteint')}
					onclick={() => toggleSwitchedOff(blade)}
				>
					{isOff ? t('Rallumer') : t('Déclarer éteint')}
				</button>
			{/if}
		</div>

		{#if isOpen}
			<div class="blade-focus font-mono">
				<div class="focus-metrics">
					{#if blade.ramDetail}
						<span>RAM <strong>{blade.ramDetail}</strong></span>
					{/if}
					{#if blade.load}
						<span>LOAD <strong>{blade.load}</strong></span>
					{/if}
					{#if blade.guests}
						<span>{t('Invités')} <strong>{blade.guests}</strong></span>
					{/if}
					{#if blade.disk}
						<span>{blade.disk}</span>
					{/if}
					{#if blade.net}
						<span>{blade.net}</span>
					{/if}
					{#if blade.uptime}
						<span>UP <strong>{blade.uptime}</strong></span>
					{/if}
					{#if blade.spec && !blade.ramDetail && !blade.load}
						<span>{blade.spec}</span>
					{/if}
					{#if blade.top && blade.source && source !== 'mock'}
						<Top source={blade.source} name={blade.name} />
					{/if}
					{#if blade.href}
						<a
							class="focus-link"
							href={blade.href}
							target="_blank"
							rel="noopener noreferrer"
							title={t('Ouvrir {name}', { name: blade.name })}
						>
							↗
						</a>
					{/if}
				</div>

				{#if blade.ha.length}
					<div class="focus-ha">
						<span class="ha-lbl">{t('{label} :', { label: 'HA' })}</span>
						{#each blade.ha as svc (svc.id)}
							<span
								class="ha-pill"
								class:ok={svc.state === 'started'}
								class:bad={svc.state === 'error' || svc.state === 'fence'}
								class:mig={svc.state === 'migrate'}
							>
								{svc.name} · {svc.state.toUpperCase()}
							</span>
						{/each}
					</div>
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

<div class="rack-root">
	<div class="rack-summary font-mono">
		<div class="sum-cell">
			<span class="sum-lbl">{t('EN LIGNE')}</span>
			<span class="sum-val" class:down={downCount > 0} class:ok={downCount === 0}>
				{online.length}/{ordered.length}
			</span>
		</div>
		<div class="sum-cell">
			<span class="sum-lbl">{t('CPU MOY')}</span>
			<span class="sum-val acc">{avgCpu} %</span>
		</div>
		<div class="sum-cell">
			<span class="sum-lbl">{t('RAM MOY')}</span>
			<span class="sum-val sec">{avgRam} %</span>
		</div>
		<div class="sum-cell">
			<span class="sum-lbl">{t('TEMP MAX')}</span>
			<span class="sum-val" class:warn={tempMax !== null && tempMax >= 80}>
				{tempMax !== null ? `${tempMax} °C` : '—'}
			</span>
		</div>
	</div>

	<div class="rack-groups">
		{#each clusters as cluster (cluster.name)}
			{@const members = ordered.filter((n) => n.cluster === cluster.name)}
			<section class="cw-socle cluster-socle" class:alert={!cluster.quorate}>
				<header class="socle-head font-mono">
					<div class="socle-title-row">
						<span
							class="dot"
							class:ok={cluster.quorate}
							class:down={!cluster.quorate}
							aria-hidden="true"
						></span>
						<span class="socle-name">{cluster.name}</span>
						<span class="quorum-pill" class:ok={cluster.quorate} class:down={!cluster.quorate}>
							{cluster.quorate ? t('QUORUM OK') : t('QUORUM PERDU')} · {cluster.votes}/{cluster.expected}
						</span>
					</div>
					{#if cluster.haTotal > 0}
						<span class="socle-ha">
							HA <strong class:warn={cluster.haOk < cluster.haTotal}
								>{cluster.haOk}/{cluster.haTotal}</strong
							>
						</span>
					{/if}
				</header>

				{#each cluster.migrations as mig (mig.id)}
					<div class="mig-bar font-mono">
						<span class="dot sec" aria-hidden="true"></span>
						<span class="mig-text">{t('MIGRATION')} <strong>{mig.guest}</strong> ({mig.from})</span>
					</div>
				{/each}

				<div class="blade-list" role="list">
					{#each members as blade, i (blade.id)}
						{@render bladeRow(blade, i, members)}
					{/each}
				</div>
			</section>
		{/each}

		{#if standalone.length}
			{#if clusters.length}
				<section class="cw-socle standalone-socle">
					<header class="socle-head font-mono">
						<span class="socle-name muted">{t('MACHINES INDÉPENDANTES')}</span>
						<span class="socle-count">{standalone.length}</span>
					</header>
					<div class="blade-list" role="list">
						{#each standalone as blade, i (blade.id)}
							{@render bladeRow(blade, i, standalone)}
						{/each}
					</div>
				</section>
			{:else}
				<div class="blade-list" role="list">
					{#each standalone as blade, i (blade.id)}
						{@render bladeRow(blade, i, standalone)}
					{/each}
				</div>
			{/if}
		{/if}
	</div>
</div>

<style>
	.rack-root {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-height: 0;
		flex: 1 1 auto;
		overflow-y: auto;
	}

	.rack-summary {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.25rem;
		padding: 0.35rem 0.45rem;
		background: rgb(255 255 255 / 0.025);
		border: 1px solid var(--color-line-soft);
		text-align: center;
	}

	.sum-cell {
		display: flex;
		flex-direction: column;
		gap: 0.08rem;
		min-width: 0;
	}

	.sum-lbl {
		font-size: 0.56rem;
		letter-spacing: 0.14em;
		color: var(--color-label);
	}

	.sum-val {
		font-size: 0.78rem;
		font-weight: 700;
		color: var(--color-bright);
		font-variant-numeric: tabular-nums;
	}

	.sum-val.ok {
		color: var(--color-green);
	}
	.sum-val.acc {
		color: var(--acc);
	}
	.sum-val.sec {
		color: var(--sec);
	}
	.sum-val.warn {
		color: var(--color-warn);
	}
	.sum-val.down {
		color: var(--color-red);
	}

	.rack-groups {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.cluster-socle,
	.standalone-socle {
		padding: 0.45rem;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		--socle-edge: color-mix(in srgb, var(--sec) 42%, var(--color-line));
	}

	.cluster-socle.alert {
		--socle-edge: color-mix(in srgb, var(--color-red) 65%, var(--color-line));
	}

	.standalone-socle {
		--socle-edge: var(--color-line);
	}

	.socle-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.35rem;
		padding: 0 0.15rem 0.32rem;
		border-bottom: 1px solid rgb(255 255 255 / 0.07);
		font-size: 0.62rem;
	}

	.socle-title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}

	.socle-name {
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--sec);
	}

	.cluster-socle.alert .socle-name {
		color: var(--color-red);
	}

	.socle-name.muted {
		color: var(--color-label);
	}

	.socle-count,
	.socle-ha {
		color: var(--color-label);
	}

	.socle-ha strong {
		color: var(--sec);
	}

	.socle-ha strong.warn {
		color: var(--color-warn);
	}

	.quorum-pill {
		padding: 0.06rem 0.35rem;
		font-size: 0.56rem;
		font-weight: 700;
		letter-spacing: 0.08em;
	}

	.quorum-pill.ok {
		background: color-mix(in srgb, var(--color-green) 14%, transparent);
		color: var(--color-green);
	}

	.quorum-pill.down {
		background: color-mix(in srgb, var(--color-red) 20%, transparent);
		color: var(--color-red);
	}

	.mig-bar {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.25rem 0.45rem;
		font-size: 0.62rem;
		color: var(--color-bright);
		border: 1px solid color-mix(in srgb, var(--sec) 40%, transparent);
		background: repeating-linear-gradient(
			-45deg,
			color-mix(in srgb, var(--sec) 12%, transparent) 0px,
			color-mix(in srgb, var(--sec) 12%, transparent) 6px,
			transparent 6px,
			transparent 12px
		);
	}

	.mig-text {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.blade-list {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}

	.blade {
		border: 1px solid var(--color-line-soft);
		background:
			linear-gradient(90deg, rgb(255 255 255 / 0.025), transparent 28%), rgb(0 0 0 / 0.32);
		transition:
			border-color 0.14s ease,
			background 0.14s ease;
	}

	.blade:hover {
		border-color: var(--color-line);
		background: rgb(255 255 255 / 0.035);
	}

	.blade.open {
		border-color: color-mix(in srgb, var(--sec) 55%, var(--color-line));
	}

	.blade.warn {
		border-color: color-mix(in srgb, var(--color-warn) 55%, var(--color-line));
		background: color-mix(in srgb, var(--color-warn) 6%, rgb(0 0 0 / 0.32));
	}

	.blade.down {
		border-color: color-mix(in srgb, var(--color-red) 55%, var(--color-line));
		background: color-mix(in srgb, var(--color-red) 7%, rgb(0 0 0 / 0.32));
	}

	.blade.off {
		opacity: 0.56;
	}

	.blade.off:hover {
		opacity: 0.82;
	}

	.blade.dragging {
		opacity: 0.45;
		border-style: dashed;
		border-color: var(--acc);
	}

	.blade.drag-over {
		border-top: 2px solid var(--acc);
	}

	.blade-main {
		display: flex;
		align-items: stretch;
		min-width: 0;
	}

	.rack-ear {
		width: 4px;
		flex-shrink: 0;
		background: repeating-linear-gradient(
			to bottom,
			var(--color-line) 0px,
			var(--color-line) 2px,
			transparent 2px,
			transparent 5px
		);
		opacity: 0.7;
	}

	.reorder-ctrls {
		display: flex;
		align-items: center;
		gap: 0.15rem;
		padding: 0 0.35rem;
		border-right: 1px solid var(--color-line-soft);
		color: var(--color-label);
		font-size: 0.7rem;
		cursor: grab;
		user-select: none;
	}

	.move-btn {
		background: none;
		border: none;
		color: inherit;
		padding: 0.1rem 0.2rem;
		cursor: pointer;
	}

	.move-btn:hover:not(:disabled) {
		color: var(--acc);
	}

	.move-btn:disabled {
		opacity: 0.25;
		cursor: default;
	}

	.blade-hit {
		flex: 1 1 auto;
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.4rem 0.5rem;
		background: none;
		border: none;
		color: inherit;
		text-align: left;
		min-width: 0;
		cursor: pointer;
	}

	.dot {
		width: 0.42rem;
		height: 0.42rem;
		border-radius: 999px;
		flex-shrink: 0;
		background: var(--color-label);
	}

	.dot.ok {
		background: var(--color-green);
	}

	.dot.sec {
		background: var(--sec);
	}

	.dot.warn {
		background: var(--color-warn);
		box-shadow: 0 0 6px var(--color-warn);
	}

	.dot.down {
		background: var(--color-red);
		box-shadow: 0 0 6px var(--color-red);
	}

	.blade-id {
		display: flex;
		align-items: center;
		gap: 0.32rem;
		min-width: 6.2rem;
		flex-shrink: 0;
	}

	.blade-name {
		font-weight: 700;
		font-size: 0.84rem;
		letter-spacing: 0.06em;
		color: var(--color-bright);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 8.5rem;
	}

	.blade.down .blade-name {
		color: var(--color-text);
	}

	.badge-kind,
	.badge-ha {
		font-size: 0.54rem;
		letter-spacing: 0.09em;
		padding: 0.04rem 0.28rem;
		border: 1px solid var(--color-line);
		color: var(--color-label);
		text-transform: uppercase;
		flex-shrink: 0;
	}

	.badge-ha {
		border-color: color-mix(in srgb, var(--sec) 45%, transparent);
		color: var(--sec);
		background: color-mix(in srgb, var(--sec) 10%, transparent);
	}

	.blade-down {
		flex: 1 1 auto;
		font-size: 0.66rem;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-red);
	}

	.blade-off {
		flex: 1 1 auto;
		font-size: 0.66rem;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-label);
	}

	.off-btn {
		align-self: center;
		margin-right: 0.45rem;
		padding: 0.2rem 0.45rem;
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text);
		background: rgb(255 255 255 / 0.04);
		border: 1px solid var(--color-line);
		white-space: nowrap;
		cursor: pointer;
		flex-shrink: 0;
	}

	.off-btn:hover:not(:disabled) {
		color: var(--acc);
		border-color: var(--acc);
	}

	.off-btn.is-off:hover:not(:disabled) {
		color: var(--color-green);
		border-color: var(--color-green);
	}

	.off-btn:disabled {
		opacity: 0.45;
		cursor: default;
	}

	.blade-bars {
		flex: 1 1 auto;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.55rem;
		min-width: 0;
	}

	.bar-block {
		display: flex;
		flex-direction: column;
		gap: 0.14rem;
		min-width: 0;
	}

	.bar-head {
		display: flex;
		justify-content: space-between;
		font-size: 0.58rem;
		line-height: 1;
	}

	.bar-lbl {
		color: var(--color-label);
		letter-spacing: 0.1em;
	}

	.bar-val {
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.bar-val.acc {
		color: var(--acc);
	}
	.bar-val.sec {
		color: var(--sec);
	}
	.bar-val.warn {
		color: var(--color-warn);
	}
	.bar-val.red {
		color: var(--color-red);
	}

	.seg-bar {
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		gap: 1.5px;
		height: 5px;
	}

	.seg {
		background: rgb(255 255 255 / 0.08);
		border-radius: 0.5px;
	}

	.seg.acc {
		background: var(--acc);
	}
	.seg.sec {
		background: var(--sec);
	}
	.seg.warn {
		background: var(--color-warn);
	}
	.seg.red {
		background: var(--color-red);
	}

	.blade-meta {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		min-width: 3.1rem;
		flex-shrink: 0;
		line-height: 1.15;
		font-variant-numeric: tabular-nums;
	}

	.meta-temp {
		font-size: 0.68rem;
		font-weight: 700;
		color: var(--color-bright);
	}

	.meta-temp.hot {
		color: var(--color-warn);
	}

	.meta-up,
	.meta-sub {
		font-size: 0.58rem;
		color: var(--color-label);
	}

	.caret {
		font-size: 0.62rem;
		color: var(--color-label);
		flex-shrink: 0;
	}

	.blade-focus {
		padding: 0.42rem 0.65rem 0.5rem;
		border-top: 1px solid var(--color-line-soft);
		background: rgb(0 0 0 / 0.35);
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		font-size: 0.64rem;
		color: var(--color-text);
	}

	.focus-metrics {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 0.85rem;
	}

	.focus-metrics strong {
		color: var(--color-bright);
	}

	.focus-link {
		margin-left: auto;
		color: var(--acc);
		text-decoration: none;
		font-size: 0.78rem;
	}

	.focus-link:hover {
		text-decoration: underline;
	}

	.focus-ha {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem;
		padding-top: 0.3rem;
		border-top: 1px solid rgb(255 255 255 / 0.06);
	}

	.ha-lbl {
		color: var(--color-label);
	}

	.ha-pill {
		padding: 0.08rem 0.35rem;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.02);
		color: var(--color-text);
		font-size: 0.58rem;
	}

	.ha-pill.ok {
		color: var(--color-green);
	}

	.ha-pill.bad {
		color: var(--color-red);
		border-color: color-mix(in srgb, var(--color-red) 45%, transparent);
	}

	.ha-pill.mig {
		color: var(--sec);
		border-color: color-mix(in srgb, var(--sec) 45%, transparent);
	}

	@container card (max-width: 24rem) {
		.badge-kind,
		.blade-meta {
			display: none;
		}
		.blade-bars {
			grid-template-columns: 1fr;
			gap: 0.25rem;
		}
		.blade-id {
			min-width: 5.2rem;
		}
	}
</style>
