<script>
	import { onMount, tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { sourceById, SOURCES } from '#lib/config/sources.js';
	import { t } from '#lib/i18n/t.js';
	import Background from '#lib/theme/Background.svelte';
	import { cardVars } from '#lib/theme/appearance.js';
	import { themeVars } from '#lib/theme/themes.js';
	import { dashboardReturnHref } from '#lib/ui/last-desk.js';
	import Panel from '#lib/ui/Panel.svelte';
	import ServiceLogo from '#lib/ui/ServiceLogo.svelte';
	import AddSourceForm from '#lib/ui/settings/AddSourceForm.svelte';
	import ServiceForm from '#lib/ui/settings/ServiceForm.svelte';
	import SourceForm from '#lib/ui/settings/SourceForm.svelte';
	import YamlEditor from '#lib/ui/settings/YamlEditor.svelte';
	import HomepageImport from '#lib/ui/settings/HomepageImport.svelte';
	import ComposeImport from '#lib/ui/settings/ComposeImport.svelte';
	import NetworkScan from '#lib/ui/settings/NetworkScan.svelte';
	import NotifyForm from '#lib/ui/settings/NotifyForm.svelte';
	import { logoOf } from '#lib/widgets/services/logos.js';

	let { data } = $props();
	let backHref = $state('/');
	/** Raccourci d'ouverture (?tab=sources&open=scan), appliqué une fois la session ouverte. */
	let pendingDeepLink = $state(
		/** @type {{ tab: string | null, open: string | null } | null} */ (null)
	);
	onMount(() => {
		backHref = dashboardReturnHref();
		const params = new URLSearchParams(location.search);
		const targetTab = params.get('tab');
		const targetOpen = params.get('open');
		if (targetTab || targetOpen) {
			pendingDeepLink = { tab: targetTab, open: targetOpen };
		}
	});

	/** Pourquoi la visite est locale ou extérieure, en clair. */
	const REASONS = {
		cloudflare: t('requête passée par Cloudflare (externe)'),
		unreadable: t('adresse illisible (externe)'),
		'silent-proxy': t('reçue via un proxy déclaré sans en-tête X-Forwarded-For (externe)'),
		lan: t('dans zones.lan'),
		'outside-lan': t('hors de zones.lan')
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

	$effect(() => {
		if (data.state !== 'open' || !pendingDeepLink) return;
		const { tab: targetTab, open: targetOpen } = pendingDeepLink;
		pendingDeepLink = null;
		if (
			targetTab === 'sources' ||
			targetTab === 'services' ||
			targetTab === 'yaml' ||
			targetTab === 'admin'
		) {
			tab = targetTab;
			if (targetTab === 'yaml') yamlOpened = true;
		}
		if (
			targetOpen === 'scan' ||
			targetOpen === 'compose' ||
			targetOpen === 'import' ||
			targetOpen === 'add-source' ||
			targetOpen === 'new'
		) {
			opened = targetOpen;
		}
	});

	/** Ce que le formulaire d'ajout reprend d'une tuile : son service, son adresse, son hôte, son nom. */
	let preset = $state(
		/** @type {{ kind: string, url?: string, href?: string, host?: string, name?: string } | null} */ (
			null
		)
	);
	let copiedCode = $state('');

	/** @param {string} key @param {string} value */
	async function copyCode(key, value) {
		try {
			await navigator.clipboard.writeText(value);
			copiedCode = key;
			setTimeout(() => {
				if (copiedCode === key) copiedCode = '';
			}, 1800);
		} catch {
			// Sur HTTP sans presse-papiers, `.code.select` reste sélectionnable au clic.
		}
	}

	/**
	 * Depuis la fiche d'un service : sa source dans l'onglet API, ou le formulaire d'ajout prérempli.
	 * @param {string} kind
	 * @param {{ url?: string, href?: string, name?: string }} [from]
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
				: { ok: false, message: t('Essai impossible.') }
		};
		testing = null;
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
		if (result?.ok) {
			await invalidateAll();
			if (data.state === 'login') {
				loginMessage = t(
					'Le navigateur n’a pas conservé le cookie de session : vérifie ORIGIN (http vs https) et que les cookies sont autorisés.'
				);
			}
		} else loginMessage = result?.message ?? t('Connexion impossible.');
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
			setupMessage = t('Les deux mots de passe ne correspondent pas.');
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
			if (data.state === 'login') {
				loginMessage = t(
					'Le navigateur n’a pas conservé le cookie de session : vérifie ORIGIN (http vs https) et que les cookies sont autorisés.'
				);
			}
		} else setupMessage = result?.message ?? t('Création impossible.');
	}

	// Définir, changer ou retirer le mot de passe d'accès à la page (empreinte scrypt dans `.env`).
	let pagePass = $state('');
	let pagePassConfirm = $state('');
	let pagePassMessage = $state(/** @type {{ ok: boolean, text: string } | null} */ (null));
	/** @param {SubmitEvent} event */
	async function savePagePassword(event) {
		event.preventDefault();
		if (pagePass !== pagePassConfirm) {
			pagePassMessage = {
				ok: false,
				text: t('Les deux mots de passe ne correspondent pas.')
			};
			return;
		}
		busy = true;
		pagePassMessage = null;
		const response = await fetch('/api/settings/page-password', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ password: pagePass })
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		busy = false;
		if (result?.ok) {
			pagePass = pagePassConfirm = '';
			pagePassMessage = {
				ok: true,
				text: t('Mot de passe de page enregistré en empreinte scrypt.')
			};
			await invalidateAll();
		} else {
			pagePassMessage = {
				ok: false,
				text: result?.message ?? t('Enregistrement impossible.')
			};
		}
	}
	async function removePagePassword() {
		busy = true;
		pagePassMessage = null;
		const response = await fetch('/api/settings/page-password', {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		busy = false;
		if (result?.ok) {
			pagePass = pagePassConfirm = '';
			pagePassMessage = { ok: true, text: t('Mot de passe de page retiré.') };
			await invalidateAll();
		} else {
			pagePassMessage = {
				ok: false,
				text: result?.message ?? t('Suppression impossible.')
			};
		}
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
				text: t('Les deux nouveaux mots de passe ne correspondent pas.')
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
				text: t(
					'Mot de passe modifié. Les autres sessions ont été fermées et le terminal verrouillé.'
				)
			};
		} else passwordMessage = { ok: false, text: result?.message ?? t('Changement impossible.') };
	}

	/* ---------- Le jeton MCP de l'assistant ---------- */
	let mcpToken = $state('');
	let mcpMessage = $state(/** @type {{ ok: boolean, text: string } | null} */ (null));
	/** @type {Record<string, string>} */
	const MCP_LEVELS = {
		facts: t('FAITS : l’état, les mesures et les captures de la boîte noire sans leurs journaux.'),
		logs: t('JOURNAUX : les journaux des conteneurs en plus, masqués.'),
		all: t('TOUT : les vrais noms du réseau, pour un modèle qui tourne chez toi.')
	};
	/** Crée (POST) ou retire (DELETE) le jeton. @param {'POST' | 'DELETE'} method */
	async function setMcp(method) {
		const replaced = data.mcp?.active;
		busy = true;
		mcpMessage = null;
		const response = await fetch('/api/settings/mcp', {
			method,
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		busy = false;
		if (!result?.ok) {
			mcpMessage = { ok: false, text: result?.message ?? t('Impossible pour l’instant.') };
			return;
		}
		mcpToken = result.token ?? '';
		mcpMessage = {
			ok: true,
			text:
				method === 'POST'
					? replaced
						? t(
								'Jeton créé : copie-le maintenant, il ne sera plus affiché. L’ancien jeton est révoqué.'
							)
						: t('Jeton créé : copie-le maintenant, il ne sera plus affiché.')
					: t('Jeton révoqué : le serveur MCP est désactivé.')
		};
		await invalidateAll();
	}

	/* ---------- Le jeton du webhook d'événements (/api/events) ---------- */
	let eventsToken = $state('');
	let eventsTokenMessage = $state(/** @type {{ ok: boolean, text: string } | null} */ (null));
	/** Crée (POST) ou retire (DELETE) le jeton /api/events. @param {'POST' | 'DELETE'} method */
	async function setEventsToken(method) {
		const replaced = data.eventsWebhook?.active;
		busy = true;
		eventsTokenMessage = null;
		const response = await fetch('/api/settings/events-token', {
			method,
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		busy = false;
		if (!result?.ok) {
			eventsTokenMessage = { ok: false, text: result?.message ?? t('Impossible pour l’instant.') };
			return;
		}
		eventsToken = result.token ?? '';
		eventsTokenMessage = {
			ok: true,
			text:
				method === 'POST'
					? replaced
						? t(
								'Jeton créé : copie-le maintenant, il ne sera plus affiché. L’ancien jeton est révoqué.'
							)
						: t('Jeton créé : copie-le maintenant, il ne sera plus affiché.')
					: t('Jeton révoqué : le webhook /api/events est fermé.')
		};
		await invalidateAll();
	}

	/* ---------- Nettoyage des variables .env inutilisées ---------- */
	let envMessage = $state(/** @type {{ ok: boolean, text: string } | null} */ (null));
	/** Un double-clic, même lent, ne confirme pas. */
	const PRUNE_GUARD_MS = 600;
	const PRUNE_DISARM_MS = 8000;
	/** Les variables qui attendent CONFIRMER, figées au premier clic. @type {{ names: string[], at: number } | null} */
	let pruning = $state.raw(null);
	$effect(() => {
		if (!pruning) return;
		const timer = setTimeout(() => (pruning = null), PRUNE_DISARM_MS);
		return () => clearTimeout(timer);
	});
	/** Premier clic : le bouton devient CONFIRMER, sans bouger ; le second retire. @param {MouseEvent} event */
	function pressPrune(event) {
		if (!pruning) {
			envMessage = null;
			pruning = { names: data.unusedEnv ?? [], at: Date.now() };
		} else if (event.detail <= 1 && Date.now() - pruning.at >= PRUNE_GUARD_MS) {
			const { names } = pruning;
			pruning = null;
			pruneEnv(names);
		}
	}
	/** @param {string[]} names */
	async function pruneEnv(names) {
		busy = true;
		envMessage = null;
		const response = await fetch('/api/settings/env', {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ names })
		}).catch(() => null);
		const result = await response?.json().catch(() => null);
		busy = false;
		if (!result?.ok) {
			envMessage = { ok: false, text: result?.message ?? t('Impossible pour l’instant.') };
			return;
		}
		const n = result.removed?.length ?? 0;
		envMessage = {
			ok: true,
			text: n
				? t('{n} variable(s) retirée(s) de .env.', { n })
				: t('Aucune variable inutilisée dans .env.')
		};
		await invalidateAll();
	}

	async function logout() {
		// En JSON : sans type, SvelteKit prendrait ce DELETE pour un formulaire d'un autre site, et le
		// refuserait en http sur le réseau local ; la session resterait ouverte.
		await fetch('/api/admin', {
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

{#snippet codeText(/** @type {string} */ text)}
	<pre class="code select">{#each text.split(' ') as word, i (i)}{i ? ' ' : ''}<span
				>{#each word.split(/(?<=[^/]\/|,)(?!\/)/) as part, j (j)}{part}<wbr />{/each}</span
			>{/each}</pre>
{/snippet}

<svelte:head>
	<title>{t('API et services')} · {data.title} · Preemdesk</title>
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
			<h1 class="cw-tag">{t('API ET SERVICES')}</h1>
			<div class="ml-auto cw-chain">
				{#if data.state === 'open'}
					<button type="button" class="cmd cw-chain-item" onclick={logout}
						>{t('SE DÉCONNECTER')}</button
					>
				{/if}
				<a class="cmd cw-chain-item" href={backHref} data-sveltekit-reload
					>← {t('TABLEAU DE BORD')}</a
				>
			</div>
		</header>

		{#if data.state === 'outside'}
			<Panel tag={t('HORS DU RÉSEAU LOCAL')}>
				<p class="text">{t('settings.outside.intro')}</p>
				{#if data.visit.preview}
					<p class="text">
						{t('C’est un aperçu :')}
						<a href="/settings?zone=lan" data-sveltekit-reload>?zone=lan</a>
						{t('revient à la zone détectée.')}
					</p>
				{:else if data.visit.reason === 'outside-lan'}
					<p class="text">
						{t(
							'Si cette adresse est l’un de tes appareils (Tailscale, VPN, second réseau), ajoute sa plage à'
						)}
						<code>zones.lan</code>
						{t('dans le YAML, puis recharge la page :')}
					</p>
					<pre class="code font-mono">zones:
  lan: [10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 127.0.0.0/8, "::1/128", "fc00::/7", "fe80::/10", 100.64.0.0/10]</pre>
				{/if}
			</Panel>
		{:else if data.state === 'readonly'}
			<Panel tag={t('LECTURE SEULE')}>
				{#if data.readonlyReason === 'permission'}
					<p class="text">
						{t(
							'Impossible d’écrire la configuration dans /data (permission refusée pour l’utilisateur UID 1000).'
						)}
					</p>
					<p class="text">
						{t('Utilise un volume Docker nommé')} (<code>preemdesk_data:/data</code>)
						{t('ou donne les droits au dossier hôte puis recharge :')}
						<code>sudo chown -R 1000:1000 ./data</code>
					</p>
				{:else if data.readonlyReason === 'readonly'}
					<p class="text">
						{t('La modification de la configuration est désactivée :')}
						<code>PREEMDESK_READONLY</code>
						{t('est actif.')}
					</p>
				{:else}
					<p class="text">
						{t('La modification de la configuration est désactivée :')}
						<code>PREEMDESK_READONLY</code>
						{t('est actif, ou aucun fichier de configuration n’existe.')}
					</p>
				{/if}
			</Panel>
		{:else if data.state === 'unset'}
			<div class="narrow">
				<Panel tag={t('PREMIER LANCEMENT')}>
					<p class="text">{t('settings.setup.intro')}</p>
					<form class="login" onsubmit={setup}>
						<label class="field">
							<span class="label">{t('Code du journal')}</span>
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
							<span class="label">{t('Mot de passe admin (8 caractères au moins)')}</span>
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
							<span class="label">{t('Confirmer le mot de passe')}</span>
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
									disabled={busy || !setupCode || !setupPassword || !setupConfirm}
									>{t('CRÉER')}</button
								>
							</div>
						</div>
					</form>
					<p class="text">
						{t('Alternative : définir la variable d’environnement')}
						<code>PREEMDESK_PASSWORD</code>
						{t('sur le conteneur (elle reste prioritaire).')}
					</p>
				</Panel>
			</div>
		{:else if data.state === 'login'}
			<div class="narrow">
				<Panel tag={t('ACCÈS')}>
					<form class="login" onsubmit={login}>
						<label class="field">
							<span class="label">{t('Mot de passe')}</span>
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
									>{t('ENTRER')}</button
								>
							</div>
						</div>
					</form>
				</Panel>
			</div>
		{:else}
			<div class="cw-chain" role="group" aria-label={t('Rubrique')}>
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

			{#if data.state === 'open' && configuredCount > 0 && !data.boardReady}
				<div class="ready-banner font-mono">
					<span>
						{t(
							{
								one: '{n} source configurée — retourne sur le tableau de bord pour poser tes cartes ou générer ton plateau.',
								other:
									'{n} sources configurées — retourne sur le tableau de bord pour poser tes cartes ou générer ton plateau.'
							},
							{ n: configuredCount }
						)}
					</span>
					<a class="cmd save cw-chain-item" href={backHref} data-sveltekit-reload
						>{t('ALLER AU TABLEAU DE BORD')} →</a
					>
				</div>
			{/if}

			{#if tab === 'admin'}
				<div class="grid">
					<Panel tag={t('MOT DE PASSE ADMIN')}>
						<p class="text">{t('settings.admin.password.intro')}</p>
						{#if data.state === 'open' && data.adminFixed}
							<p class="text">
								{t('Il est défini par la variable d’environnement')}
								<code>PREEMDESK_PASSWORD</code> : {t(
									'modifie cette variable puis redéploie le conteneur.'
								)}
							</p>
						{:else}
							<form class="login" onsubmit={changePassword}>
								<label class="field">
									<span class="label">{t('Mot de passe actuel')}</span>
									<input
										class="input font-mono"
										type="password"
										autocomplete="current-password"
										required
										bind:value={currentPassword}
									/>
								</label>
								<label class="field">
									<span class="label">{t('Nouveau mot de passe (8 caractères au moins)')}</span>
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
									<span class="label">{t('Confirmer le nouveau mot de passe')}</span>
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
											>{t('CHANGER')}</button
										>
									</div>
								</div>
							</form>
						{/if}
					</Panel>
					<Panel tag={t('MOT DE PASSE DE PAGE')}>
						<p class="text">
							{t(
								'Protège l’affichage du tableau de bord (par défaut depuis l’extérieur, ou partout avec auth.zones: all). Gardé en empreinte scrypt dans .env.'
							)}
						</p>
						<p class="text">
							{#if data.state === 'open' && data.pageAuth?.active}
								{data.pageAuth.kind === 'plain'
									? t('Actif (en clair — enregistre ici pour passer en empreinte scrypt).')
									: t('Actif (empreinte scrypt).')}
							{:else}
								{t('Aucun mot de passe de page : la page reste ouverte (hors proxy d’auth).')}
							{/if}
						</p>
						{#if data.state === 'open' && data.pageAuth?.fixed}
							<p class="text">
								{t('Il est défini par la variable d’environnement')}
								<code>PREEMDESK_AUTH_PASSWORD</code> / <code>PREEMDESK_AUTH_PASSWORD_HASH</code> :
								{t('modifie cette variable puis redéploie le conteneur.')}
							</p>
						{:else}
							<form class="login" onsubmit={savePagePassword}>
								<label class="field">
									<span class="label">{t('Nouveau mot de passe (8 caractères au moins)')}</span>
									<input
										class="input font-mono"
										type="password"
										autocomplete="new-password"
										minlength="8"
										required
										bind:value={pagePass}
									/>
								</label>
								<label class="field">
									<span class="label">{t('Confirmer le nouveau mot de passe')}</span>
									<input
										class="input font-mono"
										type="password"
										autocomplete="new-password"
										minlength="8"
										required
										bind:value={pagePassConfirm}
									/>
								</label>
								<div class="login-foot">
									<p class="message" class:ok={pagePassMessage?.ok} role="status">
										{pagePassMessage?.text ?? ''}
									</p>
									<div class="cw-chain">
										{#if data.state === 'open' && data.pageAuth?.active}
											<button
												type="button"
												class="cmd cw-chain-item"
												disabled={busy}
												onclick={removePagePassword}>{t('RETIRER')}</button
											>
										{/if}
										<button
											type="submit"
											class="cmd save cw-chain-item"
											disabled={busy || !pagePass || !pagePassConfirm}>{t('ENREGISTRER')}</button
										>
									</div>
								</div>
							</form>
						{/if}
					</Panel>
					<Panel tag="ASSISTANT//MCP">
						<p class="text">{t('settings.mcp.intro')}</p>
						<p class="text">
							{MCP_LEVELS[data.mcp?.level ?? 'facts']}
							{t('Le niveau se règle dans le YAML')} (<code>assistant.mcp.level</code>).
						</p>
						{#if mcpToken}
							{@const mcpUrl = `${location.origin}/mcp`}
							{@const mcpHeader = `Authorization: Bearer ${mcpToken}`}
							<p class="text">{t('L’adresse et l’en-tête à donner à ton agent :')}</p>
							<div class="code-row">
								{@render codeText(mcpUrl)}
								<button
									type="button"
									class="cmd copy-btn"
									onclick={() => copyCode('mcp-url', mcpUrl)}
									>{copiedCode === 'mcp-url' ? t('COPIÉ') : t('COPIER')}</button
								>
							</div>
							<div class="code-row">
								{@render codeText(mcpHeader)}
								<button
									type="button"
									class="cmd copy-btn"
									onclick={() => copyCode('mcp-hdr', mcpHeader)}
									>{copiedCode === 'mcp-hdr' ? t('COPIÉ') : t('COPIER')}</button
								>
							</div>
							<details class="text">
								<summary>{t('Commande prête à l’emploi pour Claude Code ou Gemini CLI')}</summary>
								{#each ['claude', 'gemini'] as agent (agent)}
									{@const cmd = `${agent} mcp add --transport http preemdesk ${mcpUrl} --header "${mcpHeader}"`}
									<div class="code-row">
										{@render codeText(cmd)}
										<button
											type="button"
											class="cmd copy-btn"
											onclick={() => copyCode(`mcp-${agent}`, cmd)}
											>{copiedCode === `mcp-${agent}` ? t('COPIÉ') : t('COPIER')}</button
										>
									</div>
								{/each}
							</details>
						{/if}
						<div class="login-foot">
							<p class="message" class:ok={mcpMessage?.ok} role="status">
								{mcpMessage?.text ??
									(data.mcp?.active
										? t('Un jeton est actif.')
										: t('Aucun jeton actif : le serveur MCP est désactivé.'))}
							</p>
							<div class="cw-chain">
								{#if data.mcp?.active}
									<button
										type="button"
										class="cmd cw-chain-item"
										disabled={busy}
										onclick={() => setMcp('DELETE')}>{t('RETIRER')}</button
									>
								{/if}
								<button
									type="button"
									class="cmd save cw-chain-item"
									disabled={busy}
									onclick={() => setMcp('POST')}
									>{data.mcp?.active ? t('REMPLACER') : t('CRÉER UN JETON')}</button
								>
							</div>
						</div>
					</Panel>
					<Panel tag={t('WEBHOOK//ÉVÉNEMENTS')}>
						<p class="text">
							{t(
								'Reçoit des événements externes (Watchtower, Restic, Home Assistant, script cron…) vers le Terminal, les alertes POULS et la boîte noire sur incident critique.'
							)}
						</p>
						{#if eventsToken}
							{@const eventsUrl = `${location.origin}/api/events`}
							{@const eventsHeader = `Authorization: Bearer ${eventsToken}`}
							{@const eventsCurl = `curl -X POST ${eventsUrl} -H "${eventsHeader}" -H "Content-Type: application/json" -d '{"source":"restic","level":"warning","title":"Backup NAS","message":"${t('Vérifier le dépôt')}"}'`}
							<p class="text">{t('L’adresse et l’en-tête à donner à tes scripts :')}</p>
							<div class="code-row">
								{@render codeText(eventsUrl)}
								<button
									type="button"
									class="cmd copy-btn"
									onclick={() => copyCode('ev-url', eventsUrl)}
									>{copiedCode === 'ev-url' ? t('COPIÉ') : t('COPIER')}</button
								>
							</div>
							<div class="code-row">
								{@render codeText(eventsHeader)}
								<button
									type="button"
									class="cmd copy-btn"
									onclick={() => copyCode('ev-hdr', eventsHeader)}
									>{copiedCode === 'ev-hdr' ? t('COPIÉ') : t('COPIER')}</button
								>
							</div>
							<details class="text">
								<summary>{t('Exemple curl prêt à l’emploi')}</summary>
								<div class="code-row">
									{@render codeText(eventsCurl)}
									<button
										type="button"
										class="cmd copy-btn"
										onclick={() => copyCode('ev-curl', eventsCurl)}
										>{copiedCode === 'ev-curl' ? t('COPIÉ') : t('COPIER')}</button
									>
								</div>
							</details>
						{/if}
						<div class="login-foot">
							<p class="message" class:ok={eventsTokenMessage?.ok} role="status">
								{eventsTokenMessage?.text ??
									(data.eventsWebhook?.active
										? t('Un jeton est actif : POST /api/events est ouvert.')
										: t('Aucun jeton actif : POST /api/events est fermé.'))}
							</p>
							<div class="cw-chain">
								{#if data.eventsWebhook?.active}
									<button
										type="button"
										class="cmd cw-chain-item"
										disabled={busy}
										onclick={() => setEventsToken('DELETE')}>{t('RETIRER')}</button
									>
								{/if}
								<button
									type="button"
									class="cmd save cw-chain-item"
									disabled={busy}
									onclick={() => setEventsToken('POST')}
									>{data.eventsWebhook?.active ? t('REMPLACER') : t('CRÉER UN JETON')}</button
								>
							</div>
						</div>
					</Panel>
					<Panel tag={t('VARIABLES .ENV')}>
						<p class="text">
							{t(
								'Quand tu supprimes une source, sa clé reste dans .env par sécurité. Tu peux retirer ici les variables qui ne sont plus référencées dans preemdesk.yaml.'
							)}
						</p>
						{#if data.unusedEnv?.length}
							<ul class="env-list">
								{#each data.unusedEnv as name (name)}
									<li><code>{name}</code></li>
								{/each}
							</ul>
						{/if}
						<div class="login-foot">
							<p
								class="message stacked"
								class:ok={envMessage?.ok}
								class:neutral={!envMessage && !data.unusedEnv?.length}
								id="prune-env"
								role="status"
							>
								<span class:off={pruning}
									>{envMessage?.text ??
										(data.unusedEnv?.length
											? t('{n} variable(s) inutilisée(s) détectée(s).', {
													n: data.unusedEnv.length
												})
											: t('Aucune variable inutilisée dans .env.'))}</span
								>
								{#if data.unusedEnv?.length}
									<span class:off={!pruning}
										>{t('Retirer {n} variable(s) de .env ? Leurs valeurs seront perdues.', {
											n: pruning?.names.length ?? data.unusedEnv.length
										})}</span
									>
								{/if}
							</p>
							{#if data.unusedEnv?.length}
								<div class="cw-chain">
									<button
										type="button"
										class="cmd cw-chain-item prune"
										class:save={!pruning}
										class:danger={pruning}
										disabled={busy}
										aria-describedby="prune-env"
										onclick={pressPrune}
										onblur={() => (pruning = null)}
										onkeydown={(event) => {
											if (event.key === 'Escape') pruning = null;
											// Entrée tenue enfoncée répète le clic : elle ne confirme pas.
											if (event.repeat) event.preventDefault();
										}}
									>
										<span class:off={pruning}
											>{t('NETTOYER ({n})', { n: data.unusedEnv.length })}</span
										><span class:off={!pruning}
											>{t('CONFIRMER ({n})', {
												n: pruning?.names.length ?? data.unusedEnv.length
											})}</span
										>
									</button>
								</div>
							{/if}
						</div>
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
				<p class="intro">{t('settings.sources.intro')}</p>
				<div class="cw-chain">
					<button
						type="button"
						class="cmd cw-chain-item"
						id="add-source"
						aria-expanded={opened === 'add-source'}
						onclick={() => ((preset = null), toggle('add-source'))}>{t('+ AJOUTER UNE API')}</button
					>
					<button
						type="button"
						class="cmd cw-chain-item"
						id="scan-network"
						aria-expanded={opened === 'scan'}
						onclick={() => toggle('scan')}>{t('SCANNER LE RÉSEAU')}</button
					>
				</div>
				{#if opened === 'scan'}
					<div class="new wide">
						<Panel tag={t('SCAN RÉSEAU')}>
							<NetworkScan
								logos={data.appearance.serviceLogos}
								revision={data.revision}
								groups={services}
								onpick={(kind, from) => {
									preset = { kind, ...from };
									opened = 'add-source';
								}}
								onclose={() => (opened = null)}
							/>
						</Panel>
					</div>
				{/if}
				{#if opened === 'add-source'}
					<div class="new">
						<Panel tag={t('NOUVELLE API')}>
							<AddSourceForm
								logos={data.appearance.serviceLogos}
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
											{#if data.appearance.serviceLogos}<ServiceLogo id={source.id} />{/if}
											<span class="row-name"
												>{source.name}{state.id !== state.kind ? ` · ${state.id}` : ''}</span
											>
											<span class="row-note font-mono">
												{hostOf(state.values.url) || state.values.host || t('configurée')}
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
					<p class="text">{t('Aucune API connectée pour l’instant.')}</p>
				{/if}
				<!-- Où partent les alertes : écrites sous notify: dans le YAML, leurs secrets dans .env. -->
				<div class="grid">
					<Panel tag="NOTIFICATIONS">
						{#if data.notify?.length}
							<ul class="rows">
								{#each data.notify as destination (destination.index)}
									{@const result = notifyResults[destination.index]}
									{@const id = `notify-${destination.index}`}
									<li class="notify-row">
										<span class="row-name">{destination.label}</span>
										<span class="row-note font-mono"
											>{destination.kind} · {destination.min === 'critical'
												? t('alertes critiques')
												: t('toutes les alertes')}</span
										>
										<div class="cw-chain">
											<button
												type="button"
												class="cmd cw-chain-item"
												disabled={testing !== null}
												onclick={() => testNotify(destination.index)}
												>{testing === destination.index
													? t('ENVOI…')
													: t('ENVOYER UN ESSAI')}</button
											>
											{#if destination.known}
												<button
													type="button"
													class="cmd cw-chain-item"
													aria-expanded={opened === id}
													aria-label={t('Modifier {name}', { name: destination.label })}
													onclick={() => toggle(id)}>{t('MODIFIER')}</button
												>
											{/if}
										</div>
										{#if result}
											<p class="notify-result font-mono" class:failed={!result.ok} role="status">
												{result.message}
											</p>
										{/if}
										{#if opened === id}
											<div class="notify-form">
												<NotifyForm
													stored={destination}
													revision={data.revision}
													onclose={() => (opened = null)}
												/>
											</div>
										{/if}
									</li>
								{/each}
							</ul>
						{:else}
							<p class="text">{t('settings.notify.empty')}</p>
						{/if}
						{#if (data.notify?.length ?? 0) < 10}
							<div class="cw-chain">
								<button
									type="button"
									class="cmd cw-chain-item"
									aria-expanded={opened === 'notify-new'}
									onclick={() => toggle('notify-new')}>{t('+ AJOUTER UNE DESTINATION')}</button
								>
							</div>
						{/if}
						{#if opened === 'notify-new'}
							<NotifyForm revision={data.revision} onclose={() => (opened = null)} />
						{/if}
					</Panel>
				</div>
			{:else if tab === 'services'}
				<p class="intro">
					{t(
						'Les services de la carte Services. Chacun est surveillé à son adresse, sauf indication contraire.'
					)}
				</p>
				<div class="cw-chain">
					<button
						type="button"
						class="cmd cw-chain-item"
						aria-expanded={opened === 'new'}
						onclick={() => toggle('new')}>{t('+ AJOUTER UN SERVICE')}</button
					>
					<button
						type="button"
						class="cmd cw-chain-item"
						aria-expanded={opened === 'compose'}
						onclick={() => toggle('compose')}>{t('IMPORTER DOCKER COMPOSE')}</button
					>
					<button
						type="button"
						class="cmd cw-chain-item"
						aria-expanded={opened === 'import'}
						onclick={() => toggle('import')}>{t('IMPORTER DEPUIS HOMEPAGE')}</button
					>
				</div>
				{#if opened === 'compose'}
					<div class="new">
						<Panel tag="DOCKER COMPOSE">
							<ComposeImport
								revision={data.revision}
								onsource={openSource}
								onclose={() => (opened = null)}
							/>
						</Panel>
					</div>
				{/if}
				{#if opened === 'import'}
					<div class="new">
						<Panel tag={t('IMPORT HOMEPAGE')}>
							<HomepageImport revision={data.revision} onclose={() => (opened = null)} />
						</Panel>
					</div>
				{/if}
				{#if opened === 'new'}
					<div class="new">
						<Panel tag={t('NOUVEAU SERVICE')}>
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
											{#if data.appearance.serviceLogos}<ServiceLogo
													id={logoOf(/** @type {any} */ (item))}
												/>{/if}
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
					<p class="text">{t('Aucun service pour l’instant.')}</p>
				{/if}
			{/if}
		{/if}
		<p class="visit cw-label">
			{t('Ta visite :')}
			<span class="font-mono">{data.visit.address ?? t('adresse inconnue')}</span>{data.visit
				.proxied
				? t(', transmise par le proxy')
				: ''}, {data.visit.preview ? t('aperçu ?zone=outside') : REASONS[data.visit.reason]} · {t(
				'zone {zone}',
				{ zone: data.visit.zone === 'lan' ? t('locale') : t('extérieure') }
			)}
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
		width: min(48rem, 100%);
	}
	.new.wide {
		width: min(62rem, 100%);
	}
	.ready-banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem 1rem;
		padding: 0.65rem 0.9rem;
		border: 1px solid color-mix(in srgb, var(--acc) 55%, var(--color-line));
		background: color-mix(in srgb, var(--acc) 8%, rgb(0 0 0 / 0.75));
		color: var(--color-bright);
		font-size: 0.8rem;
	}
	.ready-banner a {
		display: inline-flex;
		align-items: center;
		padding: 0 0.75rem;
		text-decoration: none;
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
	.notify-form {
		flex-basis: 100%;
	}
	.notify-result.failed {
		color: var(--color-red);
	}
	.narrow {
		display: grid;
		gap: 1rem;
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
	/* Un jeton à copier : entier, à la ligne entre deux mots ; un mot plus long que la
	   ligne se coupe après un `/` ou une virgule, sinon où il faut. Sélectionnable en entier au clic. */
	.code.select {
		flex: 1;
		min-width: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		user-select: all;
	}
	.code.select span {
		display: inline-block;
		max-width: 100%;
	}
	.code-row {
		display: flex;
		align-items: flex-start;
		gap: 0.4rem;
		margin-top: 0.35rem;
	}
	.copy-btn {
		flex: none;
		min-height: 2rem;
		padding: 0 0.55rem;
		font-size: 0.68rem;
	}
	details .code {
		margin-top: 0.5rem;
	}
	summary {
		padding-block: 0.75rem;
		cursor: pointer;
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
	.env-list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem 0.5rem;
		margin: 0.5rem 0;
		padding: 0;
		list-style: none;
	}
	.env-list li {
		padding: 0.15rem 0.45rem;
		border: 1px solid var(--color-line);
		background: rgb(0 0 0 / 0.6);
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
		min-width: 0;
		max-width: 78%;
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
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.6rem 0.8rem;
	}
	.message {
		flex: 1 1 14rem;
		margin: 0;
		color: var(--color-red);
		font-family: var(--font-mono);
		font-size: 0.75rem;
	}
	.message.neutral {
		color: var(--color-label);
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
	.danger,
	.danger:hover:not(:disabled) {
		background: var(--color-red);
		color: #fff;
		font-weight: 700;
	}
	/* Les libellés l'un sur l'autre, et le message avec sa question : CONFIRMER tombe sous le pointeur. */
	.prune {
		display: inline-grid;
		justify-items: center;
	}
	.stacked {
		display: grid;
		align-items: end;
	}
	.prune > span,
	.stacked > span {
		grid-area: 1 / 1;
	}
	.prune .off,
	.stacked .off {
		visibility: hidden;
	}
	@media (pointer: coarse) {
		.cmd {
			min-height: 44px;
		}
	}
</style>
