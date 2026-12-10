<script>
	import { t } from '#lib/i18n/t.js';
	import CardGear from '#lib/ui/CardGear.svelte';
	import Panel from '#lib/ui/Panel.svelte';
	import { CARD_FIELDS, hiddenOf } from '../fields.js';

	/** @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', options?: { hide?: string[] }, onhide?: (hide: string[]) => Promise<string> }} */
	let { data, status, options = {}, onhide } = $props();
	const hidden = $derived(hiddenOf('network', options.hide));
</script>

{#snippet gear()}
	<CardGear title={t('Réseau')} fields={CARD_FIELDS['network']} {hidden} {onhide} />
{/snippet}

<Panel
	tagAction={onhide ? gear : undefined}
	tag={t('ICE // RÉSEAU')}
	tagColor="var(--sec)"
	{status}
	hasData={!!data}
>
	{#snippet aside()}
		<span class="font-mono text-[.7rem] {data.state === 'dégradé' ? 'cw-alert-text' : 'text-green'}"
			>{data.state === 'dégradé' ? t('dégradé') : data.state}</span
		>
	{/snippet}

	{#if !hidden.has('checks')}
		<ul class="m-0 list-none p-0">
			{#each data.checks as check (check.name)}
				<li class="flex min-h-7 items-center justify-between gap-3" data-search>
					<span class="flex items-center gap-2 text-[.95rem] text-bright">
						<span
							class="cw-dot"
							style={check.ok === false
								? `--dot:var(--color-${check.unknown ? 'warn' : 'red'})`
								: undefined}
						></span>{check.name}
					</span>
					<span
						class="font-mono text-[.7rem] {check.ok === false && !check.unknown
							? 'cw-alert-text'
							: 'text-label'}">{check.meta}</span
					>
				</li>
			{/each}
		</ul>
	{/if}

	{#if data.stats?.length && !hidden.has('stats')}
		<div class="grid grid-cols-3 gap-2">
			{#each data.stats as stat (stat.label)}
				<div class="cw-halo border border-line px-2.5 py-2" style="--halo:{stat.color}" data-search>
					<div class="cw-label !text-micro">{stat.label}</div>
					<div class="font-mono text-[1.05rem]" style="color:{stat.color}">{stat.value}</div>
				</div>
			{/each}
		</div>
	{/if}
</Panel>
