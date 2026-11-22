<script>
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { sourceById, SOURCES } from '#lib/config/sources.js';
	import Background from '#lib/theme/Background.svelte';
	import { cardVars } from '#lib/theme/appearance.js';
	import { themeVars } from '#lib/theme/themes.js';
	import Panel from '#lib/ui/Panel.svelte';
	import AddSourceForm from '#lib/ui/settings/AddSourceForm.svelte';
	import ServiceForm from '#lib/ui/settings/ServiceForm.svelte';
	import SourceForm from '#lib/ui/settings/SourceForm.svelte';
	import YamlEditor from '#lib/ui/settings/YamlEditor.svelte';
	import HomepageImport from '#lib/ui/settings/HomepageImport.svelte';
	import { postEdits } from '#lib/ui/post-edits.js';

	let { data } = $props();

	/** Pourquoi la visite est locale ou extérieure, en clair. */
	const REASONS = {
		cloudflare: 'passée par Cloudflare, donc extérieure',
		unreadable: 'adresse illisible, donc extérieure',
		'silent-proxy': 'venue d’un proxy déclaré sans X-Forwarded-For, donc extérieure',
		lan: 'dans zones.lan',
		'outside-lan': 'hors de zones.lan'
	};

	const rootStyle = $derived(
		`${themeVars(data.appearance)};${cardVars(data.appearance)};--glow:${data.appearance.glowLevel / 100}`
	);

	let tab = $state(/** @type {'sources' | 'services' | 'yaml' | 'admin'} */ ('sources'));
	/** L'éditeur YAML et son code ne se chargent qu'au premier passage sur son onglet. */
	let yamlOpened = $state(false);
	/** Une seule fiche ouverte à la fois : la page reste lisible. */
	let opened = $state(/** @type {string | null} */ (null));
	/** @param {string} id */
	const toggle = (id) => (opened = opened === id ? null : id);

	/** Ce que le formulaire d'ajout reprend d'une tuile : son service, son adresse, son nom. */
	let preset = $state(/** @type {{ kind: string, href?: string, name?: string } | null} */ (null));

	/**
	 * Depuis la fiche d'un service : sa source dans l'onglet API, ou le formulaire d'ajout prérempli.
	 * @param {string} kind
	 * @param {{ href?: string, name?: string }} [from]
	 */
	async function openSource(kind, from = {}) {
		tab = 'sources';
		const existing = sourceStates.get(kind);
		if (existing?.configured) {
			opened = kind;
		} else {
			preset = { kind, ...from };
			opened = 'add-source';
		}
		await tick();
		document
			.getElementById(existing?.configured ? `source-${kind}` : 'add-source')
			?.scrollIntoView({ block: 'center' });
	}

	/** La destination en cours d'essai, et le résultat de chacune. */
	let testing = $state(/** @type {number | null} */ (null));
	let notifyResults = $state(/** @type {Record<number, { ok: boolean, message: string }>} */ ({}));

	/** @param {number} index */
	async function testNotify(index) {
		testing = index;
		const response = await fetch('/api/settings/notify', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ index })
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		notifyResults = {
			...notifyResults,
			[index]: result?.message
				? { ok: !!result.ok, message: result.message }
				: { ok: false, message: 'Essai impossible.' }
		};
		testing = null;
	}

	/**
	 * Ce que fait une alerte critique à l'écran : écrit dans le YAML à chaque coche.
	 * @type {[keyof import('#lib/theme/appearance.js').Appearance, string, string][]}
	 */
	const ALERT_EFFECTS = [
		['alertEcg', 'Tracé ECG', "Un électrocardiogramme passe sous l'en-tête."],
		['alertEdges', 'Bords rouges', "Les bords de l'écran rougissent."],
		['alertBeacon', 'Gyrophare', 'Des faisceaux tournent sur la page.'],
		['alertBreach', 'Intrusion', 'Une cible, un balayage et des fragments.'],
		['alertSlow', 'Rythme lent', 'Tous ces effets, deux fois plus lents.'],
		['alertSound', 'Son', "Un bip à l'arrivée de l'alerte (après un premier clic dans la page)."]
	];
	let alertMessage = $state('');
	/**
	 * @param {string} key
	 * @param {boolean} value
	 */
	async function setAlertEffect(key, value) {
		busy = true;
		alertMessage = (await postEdits(data.revision ?? 0, { appearance: { [key]: value } })) ?? '';
		await invalidateAll();
		busy = false;
	}

	let password = $state('');
	let loginMessage = $state('');
	let busy = $state(false);

	/** @param {SubmitEvent} event */
	async function login(event) {
		event.preventDefault();
		busy = true;
		loginMessage = '';
		const response = await fetch('/api/settings/session', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ password })
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		password = '';
		busy = false;
		if (result?.ok) await invalidateAll();
		else loginMessage = result?.message ?? 'Connexion impossible.';
	}

	// Premier lancement : le code du journal, puis le mot de passe admin, deux fois.
	let setupCode = $state('');
	let setupPassword = $state('');
	let setupConfirm = $state('');
	let setupMessage = $state('');
	/** @param {SubmitEvent} event */
	async function setup(event) {
		event.preventDefault();
		if (setupPassword !== setupConfirm) {
			setupMessage = 'Les deux mots de passe ne sont pas les mêmes.';
			return;
		}
		busy = true;
		setupMessage = '';
		const response = await fetch('/api/settings/setup', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ code: setupCode, password: setupPassword })
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		busy = false;
		if (result?.ok) {
			setupPassword = setupConfirm = '';
			await invalidateAll();
		} else setupMessage = result?.message ?? 'Création impossible.';
	}

	// Changer le mot de passe admin : l'actuel, puis le nouveau, deux fois.
	let currentPassword = $state('');
	let nextPassword = $state('');
	let nextConfirm = $state('');
	let passwordMessage = $state(/** @type {{ ok: boolean, text: string } | null} */ (null));
	/** @param {SubmitEvent} event */
	async function changePassword(event) {
		event.preventDefault();
		if (nextPassword !== nextConfirm) {
			passwordMessage = {
				ok: false,
				text: 'Les deux nouveaux mots de passe ne sont pas les mêmes.'
			};
			return;
		}
		busy = true;
		passwordMessage = null;
		const response = await fetch('/api/settings/password', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ current: currentPassword, next: nextPassword })
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		busy = false;
		if (result?.ok) {
			currentPassword = nextPassword = nextConfirm = '';
			passwordMessage = {
				ok: true,
				text: 'Mot de passe changé. Les autres sessions et le terminal se referment.'
			};
		} else passwordMessage = { ok: false, text: result?.message ?? 'Changement impossible.' };
	}

	async function logout() {
		// En JSON : sans type, SvelteKit prendrait ce DELETE pour un formulaire d'un autre site, et le
		// refuserait en http sur le réseau local ; la session resterait ouverte.
		await fetch('/api/settings/session', {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		}).catch(() => {});
		opened = null;
		await invalidateAll();
	}

	const sourceStates = $derived(
		new Map((data.state === 'open' ? data.sources : []).map((source) => [source.id, source]))
	);
	/** Les sources configurées, rangées par groupe du catalogue ; les autres passent par l'ajout. */
	const sourceGroups = $derived.by(() => {
		const configured = [...sourceStates.values()].filter((state) => state.configured);
		return [...new Set(SOURCES.map((source) => source.group))]
			.map((group) => ({
				group,
				sources: configured.filter((state) => sourceById(state.kind)?.group === group)
			}))
			.filter(({ sources }) => sources.length);
	});
	const services = $derived(data.state === 'open' ? data.services : []);
	const serviceCount = $derived(services.reduce((sum, group) => sum + group.items.length, 0));
	const configuredCount = $derived(
		[...sourceStates.values()].filter((source) => source.configured).length
	);

	/** @param {unknown} url */
	function hostOf(url) {
		try {
			return new URL(String(url)).host;
		} catch {
			return String(url ?? '');
		}
	}
</script>

<svelte:head>
	<title>API et services · {data.title} · Preemdesk</title>
</svelte:head>

<div class="page" class:still={!data.appearance.animations} style={rootStyle}>
	<Background
		theme={data.appearance.theme}
		accent={data.appearance.accent}
		second={data.appearance.second}
		background={data.appearance.background}
		scanlines={data.appearance.scanlines}
	/>

	<!-- Le fond reste, mais du texte et des formulaires passent devant : il ne doit pas gêner leur lecture. -->
	<div class="veil"></div>

	<div class="wrap">
		<header class="top">
			<h1 class="cw-tag">API ET SERVICES</h1>
			<div class="ml-auto cw-chain">
				{#if data.state === 'open'}
					<button type="button" class="cmd cw-chain-item" onclick={logout}>SE DÉCONNECTER</button>
				{/if}
				<a class="cmd cw-chain-item" href="/" data-sveltekit-reload>← TABLEAU DE BORD</a>
			</div>
		</header>

		{#if data.state === 'outside'}
			<Panel tag="HORS DU RÉSEAU LOCAL">
				<p class="text">
					Cette page manipule tes clés d'API : elle ne s'ouvre que depuis ton réseau local. De
					l'extérieur, Preemdesk reste un affichage.
				</p>
				{#if data.visit.preview}
					<p class="text">
						C'est un aperçu : <a href="/settings?zone=lan" data-sveltekit-reload>?zone=lan</a> revient
						à la zone détectée.
					</p>
				{:else if data.visit.reason === 'outside-lan'}
					<p class="text">
						Si cette adresse est l'un de tes appareils (Tailscale, un autre VPN, un second réseau),
						ajoute sa plage à <code>zones.lan</code> dans le YAML, puis recharge la page :
					</p>
					<pre class="code font-mono">zones:
  lan: [10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 127.0.0.0/8, "::1/128", "fc00::/7", "fe80::/10", 100.64.0.0/10]</pre>
				{/if}
			</Panel>
		{:else if data.state === 'readonly'}
			<Panel tag="LECTURE SEULE">
				<p class="text">
					L'écriture de la configuration est coupée : <code>PREEMDESK_READONLY</code> est posé, ou aucun
					fichier de configuration n'existe.
				</p>
			</Panel>
		{:else if data.state === 'unset'}
			<div class="narrow">
				<Panel tag="PREMIER LANCEMENT">
					<p class="text">
						Crée le mot de passe admin : il ouvre ces réglages, et le terminal le redemande à chaque
						déverrouillage. Le code est dans le journal du conteneur (<code
							>docker logs preemdesk</code
						>, ou les journaux de la pile dans Portainer), sur la ligne « premier lancement ». Seule
						son empreinte est gardée, dans <code>.env</code>.
					</p>
					<form class="login" onsubmit={setup}>
						<label class="field">
							<span class="label">Code du journal</span>
							<!-- svelte-ignore a11y_autofocus -->
							<input
								class="input font-mono"
								type="text"
								autocomplete="one-time-code"
								spellcheck="false"
								placeholder="ABCD-EFGH"
								autofocus
								required
								bind:value={setupCode}
							/>
						</label>
						<label class="field">
							<span class="label">Mot de passe admin (8 caractères au moins)</span>
							<input
								class="input font-mono"
								type="password"
								autocomplete="new-password"
								minlength="8"
								required
								bind:value={setupPassword}
							/>
						</label>
						<label class="field">
							<span class="label">Le même, une seconde fois</span>
							<input
								class="input font-mono"
								type="password"
								autocomplete="new-password"
								minlength="8"
								required
								bind:value={setupConfirm}
							/>
						</label>
						<div class="login-foot">
							<p class="message" role="status">{setupMessage}</p>
							<div class="cw-chain">
								<button
									type="submit"
									class="cmd save cw-chain-item"
									disabled={busy || !setupCode || !setupPassword || !setupConfirm}>CRÉER</button
								>
							</div>
						</div>
					</form>
					<p class="text">
						Ou, comme avant : la variable <code>PREEMDESK_PASSWORD</code> dans le conteneur, qui l'emporte
						sur tout.
					</p>
				</Panel>
			</div>
		{:else if data.state === 'login'}
			<div class="narrow">
				<Panel tag="ACCÈS">
					<form class="login" onsubmit={login}>
						<label class="field">
							<span class="label">Mot de passe</span>
							<!-- svelte-ignore a11y_autofocus -->
							<input
								class="input font-mono"
								type="password"
								autocomplete="current-password"
								autofocus
								required
								bind:value={password}
							/>
						</label>
						<div class="login-foot">
							<p class="message" role="status">{loginMessage}</p>
							<div class="cw-chain">
								<button type="submit" class="cmd save cw-chain-item" disabled={busy || !password}
									>ENTRER</button
								>
							</div>
						</div>
					</form>
				</Panel>
			</div>
		{:else}
			<div class="cw-chain" role="group" aria-label="Rubrique">
				<button
					type="button"
					class="cmd cw-chain-item"
					aria-pressed={tab === 'sources'}
					onclick={() => ((tab = 'sources'), (opened = null))}>API · {configuredCount}</button
				>
				<button
					type="button"
					class="cmd cw-chain-item"
					aria-pressed={tab === 'services'}
					onclick={() => ((tab = 'services'), (opened = null))}>SERVICES · {serviceCount}</button
				>
				<button
					type="button"
					class="cmd cw-chain-item"
					aria-pressed={tab === 'yaml'}
					onclick={() => ((tab = 'yaml'), (opened = null), (yamlOpened = true))}>YAML</button
				>
				<button
					type="button"
					class="cmd cw-chain-item"
					aria-pressed={tab === 'admin'}
					onclick={() => ((tab = 'admin'), (opened = null))}>ADMIN</button
				>
			</div>

			{#if tab === 'admin'}
				<div class="narrow">
					<Panel tag="MOT DE PASSE ADMIN">
						<p class="text">
							Il ouvre ces réglages, et le terminal le redemande à chaque déverrouillage. Le changer
							referme les autres sessions et le terminal.
						</p>
						{#if data.state === 'open' && data.adminFixed}
							<p class="text">
								Il est posé par une variable du conteneur (<code>PREEMDESK_PASSWORD</code>) :
								change-le là, puis redéploie.
							</p>
						{:else}
							<form class="login" onsubmit={changePassword}>
								<label class="field">
									<span class="label">Mot de passe actuel</span>
									<input
										class="input font-mono"
										type="password"
										autocomplete="current-password"
										required
										bind:value={currentPassword}
									/>
								</label>
								<label class="field">
									<span class="label">Nouveau (8 caractères au moins)</span>
									<input
										class="input font-mono"
										type="password"
										autocomplete="new-password"
										minlength="8"
										required
										bind:value={nextPassword}
									/>
								</label>
								<label class="field">
									<span class="label">Le nouveau, une seconde fois</span>
									<input
										class="input font-mono"
										type="password"
										autocomplete="new-password"
										minlength="8"
										required
										bind:value={nextConfirm}
									/>
								</label>
								<div class="login-foot">
									<p class="message" class:ok={passwordMessage?.ok} role="status">
										{passwordMessage?.text ?? ''}
									</p>
									<div class="cw-chain">
										<button
											type="submit"
											class="cmd save cw-chain-item"
											disabled={busy || !currentPassword || !nextPassword || !nextConfirm}
											>CHANGER</button
										>
									</div>
								</div>
							</form>
						{/if}
					</Panel>
				</div>
			{/if}

			<!-- Une fois ouvert, l'éditeur reste monté : changer d'onglet ne perd pas ce qui est en cours. -->
			{#if yamlOpened}
				<div class:hidden={tab !== 'yaml'}>
					<YamlEditor active={tab === 'yaml'} pageRevision={data.revision} />
				</div>
			{/if}

			{#if tab === 'sources'}
				<p class="intro">
					Le YAML reste la référence : ce que tu enregistres ici s'y écrit, en gardant ses
					commentaires. Les clés vont dans <code>.env</code> et ne reviennent jamais jusqu'à cette page.
				</p>
				<div class="cw-chain">
					<button
						type="button"
						class="cmd cw-chain-item"
						id="add-source"
						aria-expanded={opened === 'add-source'}
						onclick={() => ((preset = null), toggle('add-source'))}>+ AJOUTER UNE API</button
					>
				</div>
				{#if opened === 'add-source'}
					<div class="new">
						<Panel tag="NOUVELLE API">
							<AddSourceForm
								taken={[...sourceStates.values()]
									.filter((state) => state.configured)
									.map((state) => state.id)}
								groups={services}
								revision={data.revision}
								states={sourceStates}
								{preset}
								onclose={() => ((opened = null), (preset = null))}
							/>
						</Panel>
					</div>
				{/if}
				<div class="grid">
					{#each sourceGroups as { group, sources } (group)}
						<Panel tag={group.toUpperCase()}>
							<ul class="rows">
								{#each sources as state (state.id)}
									{@const source = /** @type {import('#lib/config/sources.js').Source} */ (
										sourceById(state.kind)
									)}
									<li>
										<button
											type="button"
											class="row"
											id="source-{state.id}"
											aria-expanded={opened === state.id}
											onclick={() => toggle(state.id)}
										>
											<span class="cw-dot" style="--dot:var(--color-green)"></span>
											<span class="row-name"
												>{source.name}{state.id !== state.kind ? ` · ${state.id}` : ''}</span
											>
											<span class="row-note font-mono">
												{hostOf(state.values.url) || state.values.host || 'configurée'}
											</span>
										</button>
										{#if opened === state.id}
											<SourceForm
												{source}
												{state}
												revision={data.revision}
												groups={services}
												onclose={() => (opened = null)}
											/>
										{/if}
									</li>
								{/each}
							</ul>
						</Panel>
					{/each}
				</div>
				{#if !sourceGroups.length}
					<p class="text">Aucune API connectée pour l'instant.</p>
				{/if}
				<!-- Où partent les alertes : déclarées dans le YAML (notify), essayées d'ici. -->
				<div class="grid">
					<Panel tag="NOTIFICATIONS">
						{#if data.notify?.length}
							<ul class="rows">
								{#each data.notify as destination (destination.index)}
									{@const result = notifyResults[destination.index]}
									<li class="notify-row">
										<span class="row-name">{destination.label}</span>
										<span class="row-note font-mono"
											>{destination.kind} · {destination.min === 'critical'
												? 'alertes critiques'
												: 'toutes les alertes'}</span
										>
										<div class="cw-chain">
											<button
												type="button"
												class="cmd cw-chain-item"
												disabled={testing !== null}
												onclick={() => testNotify(destination.index)}
												>{testing === destination.index ? 'ENVOI…' : 'ENVOYER UN ESSAI'}</button
											>
										</div>
										{#if result}
											<p class="notify-result font-mono" class:failed={!result.ok} role="status">
												{result.message}
											</p>
										{/if}
									</li>
								{/each}
							</ul>
						{:else}
							<p class="text">
								Aucune destination. Les alertes partent vers Discord, Telegram, ntfy, Gotify ou un
								webhook une fois déclarées sous <code>notify:</code> dans le YAML (onglet YAML).
							</p>
						{/if}
					</Panel>
					<!-- Ce qu'une alerte critique fait sur le tableau de bord : venu du panneau Réglages de l'en-tête. -->
					<Panel tag="ALERTE CRITIQUE À L'ÉCRAN">
						<ul class="rows">
							{#each ALERT_EFFECTS as [key, name, hint] (key)}
								<li>
									<label class="alert-effect">
										<input
											type="checkbox"
											checked={!!data.appearance[key]}
											disabled={busy}
											onchange={(event) => setAlertEffect(key, event.currentTarget.checked)}
										/>
										<span>
											<span class="row-name">{name}</span>
											<span class="row-note">{hint}</span>
										</span>
									</label>
								</li>
							{/each}
						</ul>
						{#if alertMessage}<p class="notify-result failed font-mono" role="alert">
								{alertMessage}
							</p>{/if}
						<div class="cw-chain">
							<a class="cmd cw-chain-item" href="/?alerttest=1">TESTER SUR LE TABLEAU →</a>
						</div>
						<p class="text">Un incident fictif s'y déclenche ; VU l'arrête.</p>
					</Panel>
				</div>
			{:else if tab === 'services'}
				<p class="intro">
					Les services de la carte Services. Chacun est surveillé à son adresse, sauf indication
					contraire.
				</p>
				<div class="cw-chain">
					<button
						type="button"
						class="cmd cw-chain-item"
						aria-expanded={opened === 'new'}
						onclick={() => toggle('new')}>+ AJOUTER UN SERVICE</button
					>
					<button
						type="button"
						class="cmd cw-chain-item"
						aria-expanded={opened === 'import'}
						onclick={() => toggle('import')}>IMPORTER DEPUIS HOMEPAGE</button
					>
				</div>
				{#if opened === 'import'}
					<div class="new">
						<Panel tag="IMPORT HOMEPAGE">
							<HomepageImport revision={data.revision} onclose={() => (opened = null)} />
						</Panel>
					</div>
				{/if}
				{#if opened === 'new'}
					<div class="new">
						<Panel tag="NOUVEAU SERVICE">
							<ServiceForm
								groups={services}
								revision={data.revision}
								onclose={() => (opened = null)}
								sources={data.state === 'open' ? data.sources : []}
								onsource={openSource}
							/>
						</Panel>
					</div>
				{/if}
				<div class="grid">
					{#each services as group (group.group)}
						<Panel tag={group.group.toUpperCase()}>
							<ul class="rows">
								{#each group.items as item (item.name)}
									<li>
										<button
											type="button"
											class="row"
											aria-expanded={opened === item.name}
											onclick={() => toggle(item.name)}
										>
											<span class="row-name">{item.name}</span>
											<span class="row-note font-mono">{hostOf(item.href)}</span>
										</button>
										{#if opened === item.name}
											<ServiceForm
												groups={services}
												{item}
												groupName={group.group}
												revision={data.revision}
												onclose={() => (opened = null)}
												sources={data.state === 'open' ? data.sources : []}
												onsource={openSource}
											/>
										{/if}
									</li>
								{/each}
							</ul>
						</Panel>
					{/each}
				</div>
				{#if !services.length}
					<p class="text">Aucun service pour l'instant.</p>
				{/if}
			{/if}
		{/if}
		<p class="visit cw-label">
			Ta visite : <span class="font-mono">{data.visit.address ?? 'adresse inconnue'}</span>{data
				.visit.proxied
				? ', transmise par le proxy'
				: ''}, {data.visit.preview ? 'aperçu ?zone=outside' : REASONS[data.visit.reason]} · zone {data
				.visit.zone === 'lan'
				? 'locale'
				: 'extérieure'}
		</p>
	</div>
</div>

<style>
	.page {
		position: relative;
		min-height: 100dvh;
	}
	.veil {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.65);
	}
	.wrap {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		max-width: 88rem;
		margin-inline: auto;
		padding: 1.25rem;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}
	.hidden {
		display: none;
	}
	.new {
		width: min(40rem, 100%);
	}
	.alert-effect {
		display: flex;
		align-items: flex-start;
		gap: 0.7rem;
		min-height: var(--hit);
		padding: 0.35rem 0;
		cursor: pointer;
	}
	.alert-effect > span {
		display: flex;
		flex-direction: column;
	}
	.alert-effect input {
		flex: none;
		width: 1.1rem;
		height: 1.1rem;
		margin-top: 0.15rem;
		accent-color: var(--acc);
	}
	.notify-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 0.8rem;
		padding: 0.4rem 0;
	}
	.notify-row .row-note {
		flex: 1 1 8rem;
	}
	.notify-result {
		flex-basis: 100%;
		margin: 0;
		color: var(--color-green);
		font-size: 0.72rem;
	}
	.notify-result.failed {
		color: var(--color-red);
	}
	.narrow {
		width: min(26rem, 100%);
		margin: 12vh auto 0;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
		align-items: start;
		gap: 1rem;
	}
	.intro {
		max-width: 62ch;
		margin: 0;
		color: var(--color-ink);
		font-size: 0.95rem;
	}
	.visit {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.text {
		margin: 0;
		color: var(--color-ink);
	}
	code,
	.code {
		color: var(--acc);
		font-family: var(--font-mono);
		font-size: 0.85em;
	}
	.code {
		margin: 0;
		padding: 0.6rem 0.8rem;
		overflow-x: auto;
		background: #000;
	}
	.rows {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.rows li + li {
		border-top: 1px solid var(--color-line-soft);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		min-height: var(--hit);
		padding: 0 0.3rem;
		color: var(--color-bright);
		text-align: left;
	}
	.row:hover,
	.row[aria-expanded='true'] {
		background: rgb(255 255 255 / 0.07);
	}
	.row-name {
		flex: none;
		font-weight: 700;
		letter-spacing: 0.04em;
	}
	.row-note {
		overflow: hidden;
		margin-left: auto;
		color: var(--color-label);
		font-size: 0.72rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.login {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}
	.login-foot {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.8rem;
	}
	.message {
		flex: 1;
		margin: 0;
		color: var(--color-red);
		font-family: var(--font-mono);
		font-size: 0.75rem;
	}
	.message.ok {
		color: var(--color-green);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	.label {
		color: var(--color-label);
		font-family: var(--font-mono);
		font-size: 0.72rem;
	}
	.input {
		min-height: var(--hit);
		padding: 0 0.6rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.85rem;
	}
	.input:focus-visible {
		border-color: var(--acc);
		outline: 1px solid var(--acc);
	}
	.cmd {
		min-height: 2.2rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.72rem;
	}
	.cmd:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.2);
		color: #fff;
	}
	.cmd:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.cmd[aria-pressed='true'],
	.cmd[aria-pressed='true']:hover,
	.save,
	.save:hover:not(:disabled) {
		background: var(--acc-fill);
		color: #000;
		font-weight: 700;
	}
	@media (pointer: coarse) {
		.cmd {
			min-height: 44px;
		}
	}
</style>
