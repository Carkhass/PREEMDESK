<script>
	import { elapsedLabel } from '#lib/freshness.js';
	import { t } from '#lib/i18n/t.js';
	import { KEY_SOON_DAYS } from '#lib/providers/remote.js';
	import { autoScroll } from '#lib/fx/auto-scroll.js';
	import Panel from '#lib/ui/Panel.svelte';

	/**
	 * Les appareils du réseau Tailscale ou Headscale : en ligne d'abord, puis les derniers vus. Une clé qui
	 * expire dans moins d'une semaine se signale en orange.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading' }}
	 */
	let { data, status } = $props();

	/** @param {any} peer */
	const seenText = (peer) =>
		peer.online
			? t('en ligne')
			: peer.seenMs === null
				? t('jamais vu')
				: t('vu il y a {age}', { age: elapsedLabel(peer.seenMs) });
	/** @param {any} peer */
	const soon = (peer) => peer.expiresDays !== null && peer.expiresDays < KEY_SOON_DAYS;
	/** @param {any} peer */
	const hint = (peer) =>
		[
			peer.name,
			peer.os,
			peer.ip,
			peer.expiresDays === null
				? t('clé sans expiration')
				: peer.expiresDays < 0
					? t('clé expirée')
					: t('clé : {days} j', { days: peer.expiresDays })
		]
			.filter(Boolean)
			.join(' · ');
</script>

<Panel tag={t('ACCÈS DISTANT')} source={data?.source} {status} hasData={!!data}>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] whitespace-nowrap text-label">
			{#if data.expiring}<b class="bad"
					>{t(
						{ one: '{n} clé à renouveler', other: '{n} clés à renouveler' },
						{ n: data.expiring }
					)}</b
				>&nbsp;·&nbsp;{/if}<b class="text-bright">{data.online}</b>
			{t('/ {total} en ligne', { total: data.total })}
		</span>
	{/snippet}

	<div class="wrap font-mono">
		<div class="row head cw-label" aria-hidden="true">
			<span></span><span>{t('APPAREIL')}</span><span class="ip">{t('ADRESSE')}</span><span
				class="num">{t('ÉTAT')}</span
			>
		</div>
		<ul class="list">
			{#each data.peers as peer, i (`${peer.name}|${i}`)}
				<li
					class="row"
					data-online={peer.online}
					class:soon={soon(peer)}
					data-search
					title={hint(peer)}
				>
					<span class="dot" aria-hidden="true"></span>
					<span class="name cw-clip" use:autoScroll={peer.name}><span>{peer.name}</span></span>
					<span class="ip">{peer.ip}</span>
					<span class="num seen"
						>{soon(peer)
							? peer.expiresDays < 0
								? t('clé expirée')
								: t('clé : {days} j', { days: peer.expiresDays })
							: seenText(peer)}</span
					>
				</li>
			{/each}
		</ul>
	</div>
</Panel>

<style>
	.wrap {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-height: 0;
		container-type: inline-size;
	}
	.list {
		flex: 1;
		min-height: 0;
		margin: 0;
		padding: 0;
		list-style: none;
		overflow-y: auto;
	}
	.row {
		display: grid;
		grid-template-columns: 0.45rem minmax(0, 1fr) 15ch 16ch;
		gap: 0.6rem;
		align-items: center;
		min-height: 1.55rem;
		padding-inline: 0.25rem;
		border-bottom: 1px solid color-mix(in srgb, var(--color-line) 55%, transparent);
		font-size: 0.72rem;
	}
	.head {
		min-height: 1.2rem;
		border-bottom-color: var(--color-line);
	}
	.head > span {
		font-size: 0.58rem;
	}
	.dot {
		width: 0.45rem;
		height: 0.45rem;
		border-radius: 50%;
		background: var(--color-label);
	}
	.row[data-online='true'] .dot {
		background: var(--color-green);
	}
	.name {
		color: var(--color-ink);
	}
	.row[data-online='false'] .name {
		color: var(--color-label);
	}
	.ip {
		color: var(--color-label);
		white-space: nowrap;
	}
	.num {
		text-align: right;
		white-space: nowrap;
	}
	.seen {
		color: var(--color-label);
	}
	.row[data-online='true'] .seen {
		color: var(--color-bright);
	}
	.row.soon .seen {
		color: var(--color-warn);
	}
	.row.soon .dot {
		box-shadow: 0 0 0.35rem var(--color-warn);
	}
	.bad {
		color: var(--color-warn);
	}
	/* Étroite : l'adresse laisse sa place au nom. */
	@container (max-width: 24rem) {
		.row {
			grid-template-columns: 0.45rem minmax(0, 1fr) 16ch;
		}
		.ip {
			display: none;
		}
	}
</style>
