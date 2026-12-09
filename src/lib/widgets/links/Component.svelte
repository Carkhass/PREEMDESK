<script>
	import { t } from '#lib/i18n/t.js';
	import Panel from '#lib/ui/Panel.svelte';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import { logoOf } from '../services/logos.js';

	/**
	 * Des liens rangés par groupe (`bookmarks` du YAML), sans statut ni ping. Étroite, une grille
	 * de logos, ou d'initiales pour ce qui n'en a pas ; plus large, chaque lien avec son nom. La recherche de l'en-tête les trouve.
	 * @type {{ data: any, status: 'ok' | 'warn' | 'down' | 'loading', options?: { groups?: string[], logos?: boolean } }}
	 */
	let { data, status, options = {} } = $props();

	/** Les couleurs des groupes, dans l'ordre : celles des socles de la carte Services. */
	const TONES = ['var(--sec)', 'var(--acc)', 'var(--color-pink, #ff2a6d)', 'var(--color-green)'];

	const groups = $derived.by(() => {
		const all = /** @type {any[]} */ (data?.groups ?? []);
		const wanted = options.groups?.length ? new Set(options.groups) : null;
		return all
			.map((group, i) => ({ ...group, tone: TONES[i % TONES.length] }))
			.filter((group) => !wanted || wanted.has(group.group));
	});

	/** Les initiales d'un nom : « Doc Svelte » → DS, « GitHub » → GH. @param {string} name */
	function initials(name) {
		const words = name.split(/[\s._-]+/).filter(Boolean);
		if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
		const capitals = name.match(/[A-Z]/g);
		return (
			capitals && capitals.length > 1 ? capitals.slice(0, 2).join('') : name.slice(0, 2)
		).toUpperCase();
	}
</script>

<Panel
	tag={t('LIENS')}
	source={groups.length === 1 ? groups[0].group.toUpperCase() : undefined}
	{status}
	hasData={!!data}
>
	<div class="links" class:logos={options.logos}>
		{#each groups as group (group.group)}
			<div class="group" style="--tone:{group.tone}">
				{#if groups.length > 1}<p class="cw-label group-name">{group.group}</p>{/if}
				<ul>
					{#each group.items as item (item.href)}
						{@const logo = options.logos ? logoOf(item, '') : ''}
						<li data-search>
							<a
								href={item.href}
								target="_blank"
								rel="noopener noreferrer"
								data-external
								title={item.name}
							>
								<span class="abbr font-mono" aria-hidden="true"
									>{#if logo}<ServiceLogo id={logo} />{:else}{item.abbr ??
											initials(item.name)}{/if}</span
								>
								<span class="name">{item.name}</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		{:else}
			<p class="cw-label">{t('Aucun lien dans ces groupes.')}</p>
		{/each}
	</div>
</Panel>

<style>
	/* Étroite : des initiales ; plus large : le nom de chaque lien. */
	.links {
		container-type: inline-size;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		min-width: 0;
	}
	.group-name {
		margin: 0 0 0.25rem;
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	a {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.2rem;
		color: var(--color-bright);
		text-decoration: none;
	}
	.abbr {
		display: grid;
		place-items: center;
		width: 2.2rem;
		height: 2.2rem;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.04);
		color: var(--tone);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.06em;
	}
	.name {
		display: none;
	}
	a:hover .abbr,
	a:focus-visible .abbr {
		border-color: var(--tone);
		color: #fff;
	}
	a:focus-visible {
		outline: 2px solid var(--sec);
		outline-offset: 2px;
	}
	@container (min-width: 16rem) {
		ul {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
		}
		a {
			min-height: 2.2rem;
			padding: 0 0.6rem 0 0;
			border-left: 2px solid var(--tone);
			background: rgb(255 255 255 / 0.04);
		}
		a:hover {
			background: rgb(255 255 255 / 0.1);
		}
		.abbr {
			display: none;
		}
		.name {
			display: block;
			min-width: 0;
			padding-left: 0.6rem;
			overflow-wrap: anywhere;
			font-size: 0.85rem;
		}
		.logos .abbr {
			display: grid;
			flex: none;
			height: auto;
			margin-right: -0.5rem;
			border: 0;
			background: none;
		}
		.logos .name {
			padding-left: 0;
		}
	}
	/* Au doigt, chaque lien garde 44 px de cible. */
	@media (pointer: coarse) {
		a {
			min-height: var(--hit);
		}
	}
</style>
