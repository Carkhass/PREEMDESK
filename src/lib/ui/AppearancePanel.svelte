<script>
	import { onMount } from 'svelte';
	import { formatUptime } from '#lib/format.js';
	import { language, locale, t } from '#lib/i18n/t.js';
	import { playUi } from '#lib/fx/ui-sound.js';
	import { LIGHT_FORCED } from '#lib/theme/appearance.js';
	import { applyAppearance } from '#lib/theme/apply.js';
	import { allPresets, keepAmbiance, MAX_AMBIANCES, presetOf } from '#lib/theme/presets.js';
	import { accentFill, CUSTOM_THEME, THEMES, themeOf } from '#lib/theme/themes.js';
	import {
		darkColorMessage,
		HEX_COLOR,
		isReadableColor,
		readablePalette
	} from '#lib/theme/color.js';

	import AdminBadge from './AdminBadge.svelte';
	import AdminLogin from './AdminLogin.svelte';
	import WakeList from './WakeList.svelte';
	import { adminMode, closeAdmin } from './admin-mode.svelte.js';
	import WallpaperPicker from './WallpaperPicker.svelte';

	/**
	 * @type {{
	 *   appearance: import('#lib/theme/appearance.js').Appearance,
	 *   title?: string,
	 *   pending: number,
	 *   onsave?: () => Promise<boolean>,
	 *   ondiscard?: () => Promise<void>,
	 *   saveMessage: string,
	 *   auth?: { via: 'proxy' | 'password' | null, user: string | null },
	 *   ontest?: () => void,
	 *   ambiances?: { name: string, values: Record<string, unknown> }[],
	 *   onambiances?: (ambiances: { name: string, values: Record<string, unknown> }[]) => Promise<string | null>,
	 *   reports?: string[],
	 *   diagnose?: boolean | null,
	 *   onwrite?: (edits: { reports?: string[], diagnose?: boolean, locale?: string, title?: string, appearance?: Record<string, unknown> }) => Promise<string | null>,
	 *   version?: string,
	 *   about?: {
	 *     node: string | null,
	 *     platform: string | null,
	 *     docker: boolean | null,
	 *     readOnly: boolean,
	 *     demo: boolean,
	 *     uptime: number | null,
	 *     sources: number,
	 *     services: number,
	 *     desks: number
	 *   }
	 * }}
	 */
	let {
		appearance,
		title = '',
		pending,
		onsave,
		ondiscard,
		saveMessage,
		auth,
		ontest,
		ambiances = [],
		onambiances,
		reports = [],
		diagnose = null,
		onwrite,
		version = '',
		about
	} = $props();

	let copiedAbout = $state(false);
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let copiedTimer;

	const REPO_URL = 'https://github.com/Carkhass/PREEMDESK';

	async function copyAboutInfo() {
		const env = [
			about?.node ? `Node ${about.node}` : null,
			about?.platform,
			about?.docker === true ? 'Docker' : about?.docker === false ? 'Local' : null
		]
			.filter(Boolean)
			.join(' · ');
		const modes = [about?.demo ? 'demo' : null, about?.readOnly ? 'read-only' : null]
			.filter(Boolean)
			.join(', ');
		const lines = [
			`Preemdesk: v${version || '?'}`,
			env ? `Runtime: ${env}` : null,
			modes ? `Mode: ${modes}` : null,
			about
				? `Instance: ${about.sources} sources · ${about.services} services · ${about.desks} desks`
				: null,
			typeof navigator !== 'undefined' ? `Browser: ${navigator.userAgent}` : null
		].filter(Boolean);
		try {
			await navigator.clipboard?.writeText(lines.join('\n'));
			copiedAbout = true;
			clearTimeout(copiedTimer);
			copiedTimer = setTimeout(() => (copiedAbout = false), 2000);
		} catch {
			// presse-papiers indisponible
		}
	}

	/** Les rythmes du bilan, dans l'ordre de `REPORT_KINDS`. */
	const REPORT_WORDS = {
		weekly: t('SEMAINE'),
		monthly: t('MOIS'),
		quarterly: t('TRIMESTRE'),
		semiannual: t('SEMESTRE'),
		yearly: t('ANNÉE')
	};
	let reportError = $state('');
	/**
	 * Coche ou décoche un rythme, écrit aussitôt ; un refus remet la case comme avant.
	 * @param {string} kind
	 * @param {HTMLInputElement} input
	 */
	async function toggleReport(kind, input) {
		if (!onwrite) return;
		const next = Object.keys(REPORT_WORDS).filter((one) =>
			one === kind ? input.checked : reports.includes(one)
		);
		reportError = (await onwrite({ reports: next })) ?? '';
		if (reportError) input.checked = !input.checked;
	}
	/** Les langues qui ont leur catalogue, chacune dans la sienne. */
	const LANGUAGES = [
		['fr-FR', 'FRANÇAIS'],
		['en-GB', 'ENGLISH']
	];
	let localeError = $state('');
	/** Écrit la langue, puis recharge : les textes passent par t(), qui ne se relit pas tout seul. @param {string} locale */
	async function chooseLocale(locale) {
		if (!onwrite) return;
		localeError = (await onwrite({ locale })) ?? '';
		if (!localeError) {
			try {
				sessionStorage.setItem('preemdesk:reopen-appearance', '1');
			} catch {
				// Navigation privée ou stockage coupé.
			}
			location.reload();
		}
	}
	let diagnoseError = $state('');
	/** @param {HTMLInputElement} input */
	async function toggleDiagnose(input) {
		if (!onwrite) return;
		diagnoseError = (await onwrite({ diagnose: input.checked })) ?? '';
		if (diagnoseError) input.checked = !input.checked;
	}

	/* ---------- Titre du dashboard et pseudo Netrunner ---------- */
	let titleDraft = $state('');
	let titleError = $state('');
	let titleBusy = $state(false);
	let netrunnerDraft = $state('');
	let netrunnerError = $state('');
	let netrunnerBusy = $state(false);
	$effect(() => {
		titleDraft = title;
	});
	$effect(() => {
		netrunnerDraft = appearance.netrunner ?? '';
	});
	async function saveTitle() {
		const next = titleDraft.trim();
		if (!onwrite || titleBusy || !next || next === title) return;
		titleBusy = true;
		titleError = (await onwrite({ title: next })) ?? '';
		titleBusy = false;
	}
	async function saveNetrunner() {
		const next = netrunnerDraft.trim();
		if (!onwrite || netrunnerBusy || next === (appearance.netrunner ?? '')) return;
		netrunnerBusy = true;
		netrunnerError = (await onwrite({ appearance: { netrunner: next } })) ?? '';
		netrunnerBusy = false;
	}

	/** TESTER : le panneau se ferme pour laisser voir l'incident fictif, avec les effets en aperçu. */
	function testAlert() {
		panel?.hidePopover();
		ontest?.();
	}

	/** Le mode admin déplié sous l'en-tête du panneau. */
	let adminOpen = $state(false);

	/** Ferme l'accès de ce navigateur, puis l'écran de verrouillage s'affiche. */
	async function logout() {
		// En JSON : sans type, SvelteKit prendrait ce DELETE pour un formulaire d'un autre site.
		await fetch('/api/auth', {
			method: 'DELETE',
			headers: { 'Content-Type': 'application/json' },
			body: '{}'
		}).catch(() => null);
		location.reload();
	}

	/** Le temps de lire ENREGISTRÉ avant que le panneau se ferme. */
	const SAVED_PAUSE_MS = 500;
	let saving = $state(false);

	/** Une écriture réussie termine la tâche : le panneau se ferme. Sur un refus, il reste ouvert et dit pourquoi. */
	async function save() {
		if (!onsave || saving) return;
		saving = true;
		const saved = await onsave();
		if (saved) await new Promise((done) => setTimeout(done, SAVED_PAUSE_MS));
		saving = false;
		if (saved && panel?.matches(':popover-open')) panel.hidePopover();
	}

	const percent = (/** @type {number} */ value) => t('{n} %', { n: value });
	/** @param {string} none */
	const percentOr = (none) => (/** @type {number} */ value) =>
		value ? t('{n} %', { n: value }) : none;
	const seconds = (/** @type {number} */ value) => `${value} s`;

	/**
	 * Un sujet par section, dans l'ordre du rail. Une nouvelle option rejoint le sujet qu'elle concerne, ou
	 * en ouvre un. Chaque réglage dit en une ligne ce qu'il change à l'écran ; le détail technique reste
	 * dans key-docs. `when` : visible seulement si ce réglage est actif. `fine` : replié sous « Réglages
	 * fins », pour qui veut aller plus loin.
	 * @typedef {{ kind: 'switch', key: string, label: string, hint: string, when?: string }} Switch
	 * @typedef {{ kind: 'seg' | 'select', key: string, label: string, hint: string, options: [string, string][], when?: string }} Choice
	 * @typedef {{ kind: 'range', key: string, label: string, hint?: string, min: number, max: number, step: number, format: (value: number) => string, when?: string }} Range
	 * @typedef {{ kind: 'themes' | 'wallpapers', key: string }} Special
	 * @typedef {Switch | Choice | Range | Special} Setting
	 * @typedef {{ kind: 'fine', key: string, label: string, rows: Setting[] }} Fine
	 * @type {{ id: string, title: string, note: string, rows: (Setting | Fine)[] }[]}
	 */
	const SECTIONS = [
		{
			id: 'colors',
			title: t('Couleurs'),
			note: t('thème et couleurs perso'),
			rows: [{ kind: 'themes', key: 'theme' }]
		},
		{
			id: 'background',
			title: t('Fond'),
			note: t('derrière les cartes'),
			rows: [
				{
					kind: 'seg',
					key: 'background',
					label: t('Fond'),
					hint: t('Noir (OLED), écran CRT, néon, horizon rétro ou image personnalisée.'),
					options: [
						['oled', 'oled'],
						['crt', 'crt'],
						['neon', t('néon')],
						['retro', t('rétro')],
						['custom', 'image']
					]
				},
				{ kind: 'wallpapers', key: 'wallpaper' },
				{
					kind: 'range',
					key: 'scanlines',
					label: t('Scanlines'),
					hint: t("Les lignes d'un vieil écran, par-dessus toute la page."),
					min: 0,
					max: 100,
					step: 5,
					format: percentOr(t('aucune'))
				}
			]
		},
		{
			id: 'cards',
			title: t('Cartes'),
			note: t('leur allure'),
			rows: [
				{
					kind: 'seg',
					key: 'cards',
					label: t('Matière'),
					hint: t('Holo : un reflet en biais. Verre : le fond flouté derrière la carte.'),
					options: [
						['holo', 'holo'],
						['glass', t('verre')]
					]
				},
				{
					kind: 'range',
					key: 'cardOpacity',
					label: t('Opacité'),
					hint: t('Sous 85 %, la lisibilité baisse sur le fond rétro.'),
					min: 30,
					max: 100,
					// Au pour cent : près de 100, chaque cran compte.
					step: 1,
					format: percent
				},
				{
					kind: 'seg',
					key: 'cardEdgeColor',
					label: t('Couleur du liseré'),
					hint: t('Le trait fin autour de chaque carte.'),
					options: [
						['line', t('gris')],
						['accent', t('principale')],
						['second', t('secondaire')]
					]
				},
				{
					kind: 'range',
					key: 'cardEdge',
					label: t('Épaisseur du liseré'),
					min: 1,
					max: 4,
					step: 1,
					format: (value) => `${value} px`
				},
				{
					kind: 'seg',
					key: 'cardFrame',
					label: t('Cadre'),
					hint: t(
						'Double bezel : filet intérieur discret et équerres d’accent sur les chanfreins.'
					),
					options: [
						['simple', t('simple')],
						['bezel', t('double bezel')]
					]
				},
				{
					kind: 'seg',
					key: 'cardTitle',
					label: t('Titre des cartes'),
					hint: t(
						'Posé : deux plaques, le nom puis la source. À cheval : sur le trait du haut. Gravé : dans le trait. Onglet : dans un onglet biseauté intégré. Sauf en classique, l’heure du relevé s’inscrit en bas.'
					),
					options: [
						['classic', t('classique')],
						['placed', t('posé')],
						['straddle', t('à cheval')],
						['engraved', t('gravé')],
						['tab', t('onglet')]
					]
				},
				{
					kind: 'seg',
					key: 'gaugeStyle',
					label: t('Jauges'),
					hint: t('Des barres en crans, ou un trait lumineux continu.'),
					options: [
						['segments', t('crantées')],
						['neon', t('néon')]
					]
				},
				{
					kind: 'switch',
					key: 'serviceLogos',
					label: t('Logos des services'),
					hint: t(
						'Affiche le logo de chaque service devant son nom (aux couleurs du thème), et au survol dans Topologie.'
					)
				},
				{
					kind: 'seg',
					key: 'dotSize',
					label: t('Taille des diodes'),
					hint: t('Taille des pastilles d’état dans Services, le biomoniteur et les cartes.'),
					options: [
						['sm', t('petite')],
						['md', t('normale')],
						['lg', t('grande')]
					]
				},
				{
					kind: 'switch',
					key: 'smallCards',
					label: t('Contenu défilant'),
					hint: t(
						'Autorise à réduire une carte sous la taille de son contenu (avec barre de défilement).'
					)
				}
			]
		},
		{
			id: 'motion',
			title: t('Mouvement et effets'),
			note: t('ce qui bouge et brille'),
			rows: [
				{
					kind: 'switch',
					key: 'animations',
					label: t('Animations'),
					hint: t(
						'Active les animations de l’interface. Le réglage système « Réduire les animations » reste prioritaire.'
					)
				},
				{
					kind: 'switch',
					key: 'glitches',
					label: t('Glitchs'),
					hint: t('Les sursauts du logo et des titres.')
				},
				{
					kind: 'switch',
					key: 'glow',
					label: t('Halo'),
					hint: t('La lueur autour des chiffres et des traits.')
				},
				{
					kind: 'range',
					key: 'glowLevel',
					label: t('Intensité du halo'),
					min: 10,
					max: 200,
					step: 10,
					format: percent,
					when: 'glow'
				},
				{
					kind: 'seg',
					key: 'cometSpeed',
					label: t('Comètes'),
					hint: t(
						'Trait lumineux qui parcourt les courbes de la carte Ressources (« aucune » pour désactiver).'
					),
					options: [
						['slow', t('lentes')],
						['normal', t('normales')],
						['fast', t('rapides')],
						['off', t('aucune')]
					]
				},
				{
					kind: 'switch',
					key: 'uiSound',
					label: t('Sons d’interface'),
					hint: t(
						'Micro-sons tactiles au changement de desk, d’onglet, en mode édition et aux réponses de l’assistant.'
					)
				},
				{
					kind: 'fine',
					key: 'logo',
					label: t('logo et décodage du titre'),
					rows: [
						{
							kind: 'seg',
							key: 'effects',
							label: t('Logo animé'),
							hint: t('En continu, ou uniquement lorsqu’un incident est en cours.'),
							options: [
								['permanent', t('toujours')],
								['state', t('sur incident')]
							]
						},
						{
							kind: 'range',
							key: 'artifacts',
							label: t('Éclats du logo'),
							hint: t('Les fragments colorés qui jaillissent autour du logo.'),
							min: 0,
							max: 100,
							step: 10,
							format: percentOr(t('aucun'))
						},
						{
							kind: 'range',
							key: 'logoGlitch',
							label: t('Glitch du logo'),
							hint: t('Les rafales qui déchirent le logo en rouge et cyan.'),
							min: 0,
							max: 100,
							step: 10,
							format: percentOr(t('aucun'))
						},
						{
							kind: 'range',
							key: 'decodeMs',
							label: t('Décodage du titre'),
							hint: t('Affiche ton titre lettre par lettre au chargement.'),
							min: 0,
							max: 3000,
							step: 100,
							format: (value) =>
								value ? `${(value / 1000).toLocaleString(locale())} s` : t('d’un coup')
						}
					]
				}
			]
		},
		{
			id: 'header',
			title: t('En-tête et bandeau'),
			note: t('le haut et le bas de l’écran'),
			rows: [
				{
					kind: 'range',
					key: 'scale',
					label: t("Taille de l'interface"),
					hint: t('Grossit ou rétrécit tout : textes, cartes, plateau.'),
					min: 80,
					max: 130,
					step: 5,
					format: percent
				},
				{
					kind: 'switch',
					key: 'headerWeather',
					label: t("Météo sous l'horloge"),
					hint: t('Icône et température à côté de la date. Il faut une source météo.')
				},
				{
					kind: 'switch',
					key: 'greeting',
					label: t('Salutation'),
					hint: t('« Bonsoir, choom » à la place du titre, quelques secondes au chargement.')
				},
				{
					kind: 'switch',
					key: 'ticker',
					label: t('Bandeau NET//FEED'),
					hint: t("Une info à la fois en bas de l'écran : tes flux RSS, sinon l'état du homelab.")
				},
				{
					kind: 'seg',
					key: 'tickerSpeed',
					label: t('Rythme du bandeau'),
					hint: t('Le temps que chaque info reste affichée.'),
					options: [
						['slow', t('lent')],
						['normal', 'normal'],
						['fast', t('rapide')]
					],
					when: 'ticker'
				},
				{
					kind: 'fine',
					key: 'title',
					label: t('alternance titre / logo'),
					rows: [
						{
							kind: 'range',
							key: 'titleSeconds',
							label: t('Durée du titre'),
							hint: t('Durée d’affichage de ton titre avant de basculer sur le logo PREEMDESK.'),
							min: 4,
							max: 120,
							step: 1,
							format: seconds
						},
						{
							kind: 'range',
							key: 'badgeSeconds',
							label: t('Durée du logo'),
							hint: t(
								'Durée d’affichage du logo (« aucune » pour garder ton titre en permanence).'
							),
							min: 0,
							max: 30,
							step: 1,
							format: (value) => (value ? `${value} s` : t('aucune'))
						}
					]
				}
			]
		},
		{
			id: 'navigation',
			title: t('Navigation'),
			note: t('ouvrir et chercher'),
			rows: [
				{
					kind: 'select',
					key: 'webSearch',
					label: t('Recherche web'),
					hint: t(
						'Appuyer sur Entrée dans la recherche lance une recherche web si aucun service ne correspond. Préfixe par « ? » pour chercher directement.'
					),
					options: [
						['off', t('aucune')],
						['duckduckgo', 'DuckDuckGo'],
						['google', 'Google'],
						['qwant', 'Qwant'],
						['startpage', 'Startpage'],
						['brave', 'Brave']
					]
				},
				{
					kind: 'switch',
					key: 'frameLinks',
					label: t('Services dans la page'),
					hint: t("Un service s'ouvre dans une fenêtre sous l'en-tête. Ctrl+clic : un onglet.")
				}
			]
		},
		{
			id: 'performance',
			title: t('Performances'),
			note: t('pour une petite machine'),
			rows: [
				{
					kind: 'switch',
					key: 'lightMode',
					label: t('Mode léger'),
					hint: t('Désactive les animations, effets et fonds animés ; les données restent à jour.')
				},
				{
					kind: 'seg',
					key: 'refreshRate',
					label: t('Rafraîchissement'),
					hint: t("Pour les cartes qui n'ont pas leur propre rythme. Éco : 3 fois moins souvent."),
					options: [
						['fast', t('rapide')],
						['normal', 'normal'],
						['eco', t('éco')]
					]
				},
				{
					kind: 'switch',
					key: 'showRefresh',
					label: t('Rythme à côté des titres'),
					hint: t('Affiche « ↻ 5 s » en permanence à côté du titre, au lieu du survol uniquement.')
				},
				{
					kind: 'switch',
					key: 'cameras',
					label: t('Images des caméras'),
					hint: t('Si désactivé, la carte Caméras n’affiche aucun flux ni aperçu.')
				}
			]
		},
		{
			id: 'alerts',
			title: t('Alertes'),
			note: t('effets critiques, bilans, diagnostic IA'),
			rows: [
				{
					kind: 'switch',
					key: 'alertEcg',
					label: t('Tracé ECG'),
					hint: t("Un électrocardiogramme passe sous l'en-tête.")
				},
				{
					kind: 'switch',
					key: 'alertEdges',
					label: t('Bords rouges'),
					hint: t("Les bords de l'écran rougissent.")
				},
				{
					kind: 'switch',
					key: 'alertBeacon',
					label: t('Gyrophare'),
					hint: t('Des faisceaux tournent sur la page.')
				},
				{
					kind: 'switch',
					key: 'alertBreach',
					label: t('Intrusion'),
					hint: t('Affiche un effet d’intrusion (viseur, balayage et fragments de texte).')
				},
				{
					kind: 'switch',
					key: 'alertSlow',
					label: t('Rythme lent'),
					hint: t('Divise par deux la vitesse des effets d’alerte.')
				},
				{
					kind: 'switch',
					key: 'alertSound',
					label: t('Son'),
					hint: t("Un bip à l'arrivée de l'alerte (après un premier clic dans la page).")
				}
			]
		},
		// Sa ligne est à part (plus bas) : `locale` vit à la racine du YAML, pas sous `appearance`.
		{ id: 'language', title: t('Langue'), note: t('interface, alertes, dates'), rows: [] },
		{ id: 'about', title: t('À propos'), note: t('version, instance, liens'), rows: [] }
	];

	/** Les thèmes dont le nom se traduit ; les autres gardent le leur. @type {Record<string, string>} */
	const THEME_WORDS = { jaune: t('jaune'), rose: t('rose'), perso: t('perso') };

	/** @param {string} key */
	const read = (key) => /** @type {any} */ (appearance)[key];
	/** Une option que le mode léger impose ne se règle plus. @param {string} key */
	const forced = (key) => read('lightMode') && key in LIGHT_FORCED;
	/** Un réglage qui n'a de sens qu'avec un autre : caché sans lui. @param {Setting} row */
	const shown = (row) => !('when' in row && row.when) || (read(row.when) && !forced(row.when));

	/**
	 * @param {string} key
	 * @param {string | number | boolean} value
	 */
	function update(key, value) {
		applyAppearance(appearance, key, value);
		if (key === 'uiSound' && value) playUi('confirm', { force: true });
		else if (key !== 'uiSound') playUi('tick');
	}

	/** Un préréglage pose toutes ses valeurs d'un coup, en aperçu comme le reste. */
	const presets = $derived(allPresets(ambiances));
	const preset = $derived(presetOf(appearance, ambiances));
	/** @param {(typeof presets)[number]} chosen */
	function applyPreset(chosen) {
		const next = { ...appearance, ...chosen.values };
		applyAppearance(next, 'glow', next.glow);
	}

	/** Les places des ambiances à soi : celles prises, puis une libre s'il en reste. */
	const slots = $derived(
		Array.from({ length: Math.min(ambiances.length + 1, MAX_AMBIANCES) }, (_, slot) => slot)
	);
	let keeping = $state(false);
	let keepError = $state('');
	/** Garde l'ambiance actuelle à la place `slot` : écrite aussitôt dans le YAML. @param {number} slot */
	async function keep(slot) {
		if (!onambiances || keeping) return;
		keeping = true;
		keepError = (await onambiances(keepAmbiance(ambiances, slot, appearance))) ?? '';
		keeping = false;
	}

	/** La valeur d'un curseur pendant qu'on le tire : l'adresse ne change qu'au relâché. @type {Record<string, number>} */
	let drafts = $state({});
	/** @param {string} key */
	const sliding = (key) => drafts[key] ?? read(key);

	/**
	 * Le thème perso se choisit dans une palette de teintes toutes lisibles sur les cartes : rien de trop
	 * sombre n'y figure. Le champ `#rrggbb` prend une couleur exacte, et dit dès la frappe si elle l'est.
	 */
	const PALETTE = readablePalette();
	const COLOR_KEYS = /** @type {const} */ (['accent', 'second']);
	/** La couleur que la palette règle : l'accent, ou la secondaire. */
	let colorTarget = $state(/** @type {'accent' | 'second'} */ ('accent'));
	let hexDraft = $state('');
	const colorOf = (/** @type {'accent' | 'second'} */ key) =>
		key === 'accent' ? appearance.accent : appearance.second || themeOf(appearance).sec;
	const hexProblem = $derived(
		HEX_COLOR.test(hexDraft) && !isReadableColor(hexDraft) ? darkColorMessage() : ''
	);
	/** @param {'accent' | 'second'} key */
	function target(key) {
		colorTarget = key;
		hexDraft = colorOf(key);
	}
	/** @param {string} value */
	function pickColor(value) {
		if (!isReadableColor(value)) return;
		hexDraft = value;
		update(colorTarget, value);
	}

	/** Ouvert au moins une fois : ce qu'il charge attend jusque-là. */
	let opened = $state(false);
	/** @type {HTMLElement | undefined} */
	let panel = $state();
	/** @type {HTMLElement | undefined} */
	let scroller = $state();

	/** Réouvre le panneau après changement de langue + rechargement complet. */
	onMount(() => {
		try {
			if (sessionStorage.getItem('preemdesk:reopen-appearance') === '1') {
				sessionStorage.removeItem('preemdesk:reopen-appearance');
				requestAnimationFrame(() => panel?.showPopover?.());
			}
		} catch {
			// Stockage inaccessible.
		}
	});

	/** Le panneau s'ouvre juste sous la ligne de son bouton, aligné à droite de l'interface. */
	function place() {
		const button = document.querySelector('[popovertarget="appearance"]');
		if (!panel || !button) return;
		const box = button.getBoundingClientRect();
		panel.style.setProperty('--panel-top', `${Math.max(8, box.bottom + 8)}px`);
	}

	/** @param {ToggleEvent} event */
	function toggled(event) {
		if (event.newState !== 'open') return;
		opened = true;
		// Le clavier entre dans le panneau : Tab parcourt ses réglages, Échap le ferme.
		panel?.focus({ preventScroll: true });
	}

	/** Le sujet sous les yeux, allumé dans le rail. */
	let active = $state(SECTIONS[0].id);
	function spy() {
		if (!scroller) return;
		const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
		let current = SECTIONS[0].id;
		for (const section of SECTIONS) {
			const node = /** @type {HTMLElement | null} */ (scroller.querySelector(`#set-${section.id}`));
			if (node && node.offsetTop <= scroller.scrollTop + 24) current = section.id;
		}
		active = atEnd ? SECTIONS[SECTIONS.length - 1].id : current;
	}
	/** @param {string} id */
	function jump(id) {
		const node = /** @type {HTMLElement | null} */ (scroller?.querySelector(`#set-${id}`));
		if (!scroller || !node) return;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		scroller.scrollTo({ top: node.offsetTop, behavior: reduced ? 'auto' : 'smooth' });
		active = id;
	}
</script>

<svelte:window onresize={place} onscroll={place} />

{#snippet what(
	/** @type {string} */ id,
	/** @type {string} */ label,
	/** @type {string | undefined} */ hint,
	/** @type {string} */ key
)}
	<span class="what">
		<span class="name" {id}>{label}</span>
		{#if forced(key)}
			<span class="hint forced">{t('Imposé par le mode léger.')}</span>
		{:else if hint}
			<span class="hint">{hint}</span>
		{/if}
	</span>
{/snippet}

{#snippet setting(/** @type {Setting} */ row)}
	{#if row.kind === 'themes'}
		<div class="setting stack">
			<span class="what">
				<span class="name" id="set-theme-l">{t('Thème')}</span>
				<span class="hint"
					>{t('Cinq thèmes inclus, ou « perso » pour choisir tes deux couleurs.')}</span
				>
			</span>
			<!-- Seul endroit du panneau où la couleur parle : c'est elle qu'on choisit. -->
			<div class="themes" role="radiogroup" aria-labelledby="set-theme-l">
				{#each [...Object.keys(THEMES), CUSTOM_THEME] as name (name)}
					<label class="theme">
						<input
							class="sr-only"
							type="radio"
							name="theme"
							value={name}
							checked={read('theme') === name}
							onchange={() => update('theme', name)}
						/>
						<span
							class="swatch"
							style="background:{accentFill(
								name === CUSTOM_THEME
									? themeOf({ ...appearance, theme: CUSTOM_THEME })
									: THEMES[/** @type {keyof typeof THEMES} */ (name)]
							)}"
						></span>
						<span class="theme-name font-mono">{THEME_WORDS[name] ?? name}</span>
					</label>
				{/each}
			</div>
			{#if read('theme') === CUSTOM_THEME}
				<!-- Le thème perso : l'accent, et la secondaire si on veut la choisir. -->
				<div class="custom-colors">
					{#each COLOR_KEYS as key (key)}
						<button
							type="button"
							class="color-target font-mono"
							aria-pressed={colorTarget === key}
							onclick={() => target(key)}
						>
							<span class="chip" style="background:{colorOf(key)}"></span>
							{key === 'accent'
								? t('principale')
								: appearance.second
									? t('secondaire')
									: t('secondaire : auto')}
						</button>
					{/each}
					{#if appearance.second}
						<button type="button" class="auto font-mono" onclick={() => update('second', '')}
							>AUTO</button
						>
					{/if}
				</div>
				<div
					class="palette"
					role="group"
					aria-label={colorTarget === 'accent' ? t('Couleur principale') : t('Couleur secondaire')}
				>
					{#each PALETTE as paletteRow, r (r)}
						<div class="palette-row">
							{#each paletteRow as color (color)}
								<button
									type="button"
									class="dot"
									class:on={colorOf(colorTarget) === color}
									style="background:{color}"
									title={color}
									aria-label={color}
									onclick={() => pickColor(color)}
								></button>
							{/each}
						</div>
					{/each}
				</div>
				<label class="hex font-mono">
					<span>#rrggbb</span>
					<input
						value={hexDraft || colorOf(colorTarget)}
						maxlength="7"
						spellcheck="false"
						oninput={(e) => (hexDraft = e.currentTarget.value.trim())}
						onchange={(e) => pickColor(e.currentTarget.value.trim())}
					/>
				</label>
				{#if hexProblem}<p class="color-problem" role="alert">{hexProblem}</p>{/if}
			{/if}
		</div>
	{:else if row.kind === 'wallpapers'}
		<!-- Les vignettes ne se chargent qu'à la première ouverture du panneau, pas avec la page. -->
		{#if opened && appearance.background === 'custom' && !forced('background')}
			<div class="setting stack">
				<WallpaperPicker
					value={read('wallpaper')}
					label={t('Image')}
					onchoose={(name) => update('wallpaper', name)}
				/>
			</div>
		{/if}
	{:else if !shown(row)}
		<!-- Dépend d'un réglage coupé. -->
	{:else if row.kind === 'switch'}
		<label class="setting">
			{@render what(`set-${row.key}-l`, row.label, row.hint, row.key)}
			<input
				class="sr-only"
				type="checkbox"
				checked={read(row.key) && !forced(row.key)}
				disabled={forced(row.key)}
				onchange={(e) => update(row.key, e.currentTarget.checked)}
			/>
			<span class="switch" aria-hidden="true"></span>
		</label>
	{:else if row.kind === 'seg'}
		<div class="setting" class:off={forced(row.key)}>
			{@render what(`set-${row.key}-l`, row.label, row.hint, row.key)}
			<div class="segments" role="radiogroup" aria-labelledby="set-{row.key}-l">
				{#each row.options as [value, text] (value)}
					<label class="segment">
						<input
							class="sr-only"
							type="radio"
							name={row.key}
							{value}
							checked={read(row.key) === value}
							disabled={forced(row.key)}
							onchange={() => update(row.key, value)}
						/>
						<span class="font-mono">{text}</span>
					</label>
				{/each}
			</div>
		</div>
	{:else if row.kind === 'select'}
		<div class="setting">
			<label class="what" for="set-{row.key}">
				<span class="name">{row.label}</span>
				<span class="hint">{row.hint}</span>
			</label>
			<select
				id="set-{row.key}"
				class="select font-mono"
				value={read(row.key)}
				onchange={(e) => update(row.key, e.currentTarget.value)}
			>
				{#each row.options as [value, text] (value)}
					<option {value}>{text}</option>
				{/each}
			</select>
		</div>
	{:else if row.kind === 'range'}
		{@const value = forced(row.key) ? 0 : sliding(row.key)}
		<div class="setting" class:off={forced(row.key)}>
			<label class="what" for="set-{row.key}">
				<span class="name">{row.label}</span>
				{#if forced(row.key)}
					<span class="hint forced">{t('Imposé par le mode léger.')}</span>
				{:else if row.hint}
					<span class="hint">{row.hint}</span>
				{/if}
			</label>
			<span class="slider">
				<input
					id="set-{row.key}"
					class="range"
					type="range"
					min={row.min}
					max={row.max}
					step={row.step}
					{value}
					disabled={forced(row.key)}
					aria-valuetext={row.format(value)}
					oninput={(e) => (drafts[row.key] = Number(e.currentTarget.value))}
					onchange={(e) => {
						update(row.key, Number(e.currentTarget.value));
						delete drafts[row.key];
					}}
				/>
				<output class="value font-mono" for="set-{row.key}">{row.format(value)}</output>
			</span>
		</div>
	{/if}
{/snippet}

<div
	bind:this={panel}
	id="appearance"
	popover
	role="dialog"
	tabindex="-1"
	class="cw-panel cw-menu cw-settings appearance"
	aria-labelledby="appearance-title"
	onbeforetoggle={place}
	ontoggle={(event) => toggled(/** @type {ToggleEvent} */ (event))}
>
	<div class="panel-head flex flex-wrap items-center justify-between gap-3">
		<h2 class="cw-tag" id="appearance-title">{t('RÉGLAGES')}</h2>
		{#if onsave}
			<a
				class="connect cw-card-action"
				href="/panels"
				data-sveltekit-reload
				data-active
				aria-label={t('Panels LCD')}>{t('PANELS LCD')} →</a
			>
			<a
				class="connect cw-card-action"
				href="/settings"
				data-sveltekit-reload
				data-active
				aria-label={t('API et services')}
				>API<span class="connect-long"> {t('ET SERVICES')}</span> →</a
			>
		{/if}
		{#if adminMode.closedBy !== 'outside'}
			<button
				type="button"
				class="connect cw-card-action"
				data-active
				aria-expanded={adminOpen}
				aria-controls="appearance-admin"
				onclick={() => (adminOpen = !adminOpen)}>{t('MODE ADMIN')} {adminOpen ? '▴' : '▾'}</button
			>
		{/if}
		<button
			type="button"
			class="close cw-card-action"
			popovertarget="appearance"
			popovertargetaction="hide">{t('FERMER')} <span aria-hidden="true">✕</span></button
		>
	</div>

	<div class="admin" id="appearance-admin" hidden={!adminOpen}>
		{#if adminMode.unlocked}
			<div class="admin-badge"><AdminBadge /></div>
			<p class="admin-note">
				{t(
					'Le terminal et l’assistant sont ouverts dans ce navigateur. Le mode admin se referme après {n} min sans rien faire, ou avec LOCK.',
					{ n: adminMode.idleMinutes }
				)}
			</p>
			<button type="button" class="cw-card-action" data-active onclick={closeAdmin}>LOCK</button>
			{#if adminOpen}<WakeList />{/if}
		{:else}
			<div class="admin-login"><AdminLogin /></div>
		{/if}
	</div>

	<div class="presets">
		<span class="presets-label font-mono" id="presets-label">{t('AMBIANCE')}</span>
		<div class="preset-row" role="group" aria-labelledby="presets-label">
			{#each presets as choice (choice.id)}
				<button
					type="button"
					class="preset font-mono"
					aria-pressed={preset?.id === choice.id}
					onclick={() => applyPreset(choice)}>{choice.name}</button
				>
			{/each}
		</div>
		<p class="preset-note">
			{#if preset}
				{preset.text}
			{:else}
				<strong class="font-mono">{t('PERSONNALISÉ')}</strong> · {t(
					'Choisir un préréglage réinitialise le mouvement et les effets, sans toucher aux couleurs, au fond ni aux cartes.'
				)}
			{/if}
		</p>
		{#if !preset && onambiances}
			<div class="keep">
				<span class="keep-label font-mono" id="keep-label">{t('GARDER DANS')}</span>
				{#each slots as slot (slot)}
					<button
						type="button"
						class="keep-slot font-mono"
						aria-describedby="keep-label"
						disabled={keeping}
						onclick={() => keep(slot)}
						>{ambiances[slot]
							? t('REMPLACER {name}', { name: ambiances[slot].name })
							: t('PERSO {n}', { n: slot + 1 })}</button
					>
				{/each}
				{#if keepError}<span class="keep-error" role="alert">{keepError}</span>{/if}
			</div>
		{/if}
	</div>

	<div class="body">
		<nav class="rail" aria-label={t('Sujets des réglages')}>
			{#each SECTIONS as section (section.id)}
				<button
					type="button"
					class="rail-item"
					aria-current={active === section.id ? 'true' : undefined}
					onclick={() => jump(section.id)}
				>
					<span class="rail-title">{section.title}</span>
					<span class="rail-note">{section.note}</span>
				</button>
			{/each}
		</nav>

		<div class="scroll" bind:this={scroller} onscroll={spy}>
			{#each SECTIONS as section (section.id)}
				<section id="set-{section.id}" aria-labelledby="set-{section.id}-t">
					<h3 class="section-title font-mono" id="set-{section.id}-t">{section.title}</h3>
					{#if section.id === 'header'}
						<form
							class="setting"
							class:off={!onwrite}
							onsubmit={(event) => {
								event.preventDefault();
								saveTitle();
							}}
						>
							{@render what(
								'set-title-l',
								t('Titre du dashboard'),
								t('Affiché en haut à gauche de l’en-tête et dans l’onglet du navigateur.'),
								'title'
							)}
							<div class="inline-edit">
								<input
									id="set-title-i"
									type="text"
									class="text-input font-mono"
									maxlength="60"
									aria-labelledby="set-title-l"
									disabled={!onwrite || titleBusy}
									bind:value={titleDraft}
								/>
								<button
									type="submit"
									class="discard font-mono"
									disabled={!onwrite ||
										titleBusy ||
										!titleDraft.trim() ||
										titleDraft.trim() === title}>{t('OK')}</button
								>
							</div>
							{#if titleError}<span class="keep-error" role="alert">{titleError}</span>{/if}
						</form>
						<form
							class="setting"
							class:off={!onwrite}
							onsubmit={(event) => {
								event.preventDefault();
								saveNetrunner();
							}}
						>
							{@render what(
								'set-netrunner-l',
								t('Pseudo Netrunner'),
								t(
									'Nom affiché derrière « netrunner: » sous le titre (vide : choom). Ne change pas la salutation.'
								),
								'netrunner'
							)}
							<div class="inline-edit">
								<input
									id="set-netrunner-i"
									type="text"
									class="text-input font-mono"
									maxlength="24"
									placeholder="choom"
									aria-labelledby="set-netrunner-l"
									disabled={!onwrite || netrunnerBusy}
									bind:value={netrunnerDraft}
								/>
								<button
									type="submit"
									class="discard font-mono"
									disabled={!onwrite ||
										netrunnerBusy ||
										netrunnerDraft.trim() === (appearance.netrunner ?? '')}>{t('OK')}</button
								>
							</div>
							{#if netrunnerError}<span class="keep-error" role="alert">{netrunnerError}</span>{/if}
						</form>
					{/if}
					{#each section.rows as row (row.key)}
						{#if row.kind === 'fine'}
							<details class="fine">
								<summary class="font-mono">
									<span class="fine-title">{t('RÉGLAGES FINS')}</span>
									<span class="fine-what">{row.label}</span>
								</summary>
								{#each row.rows as inner (inner.key)}
									{@render setting(inner)}
								{/each}
							</details>
						{:else}
							{@render setting(row)}
						{/if}
					{/each}
					{#if section.id === 'alerts' && ontest}
						<div class="setting">
							{@render what(
								'set-alert-test-l',
								t('Essayer'),
								t(
									'Déclenche un incident fictif avec les effets actifs ; clique sur VU pour l’arrêter.'
								),
								'alertTest'
							)}
							<button type="button" class="discard font-mono" onclick={testAlert}
								>{t('TESTER')}</button
							>
						</div>
					{/if}
					{#if section.id === 'alerts'}
						<div class="setting" class:off={!onwrite}>
							{@render what(
								'set-reports-l',
								t('Bilans'),
								t(
									'Envoyés à 9 h vers tes destinations de notification (le lundi pour la semaine, le 1er du mois pour les autres) et consultables dans HISTORIQUE › BILANS. Tout décocher désactive l’envoi.'
								),
								'reports'
							)}
							<div class="segments" role="group" aria-labelledby="set-reports-l">
								{#each Object.entries(REPORT_WORDS) as [kind, text] (kind)}
									<label class="segment">
										<input
											class="sr-only"
											type="checkbox"
											checked={reports.includes(kind)}
											disabled={!onwrite}
											onchange={(e) => toggleReport(kind, e.currentTarget)}
										/>
										<span class="font-mono">{text}</span>
									</label>
								{/each}
							</div>
							{#if reportError}<span class="keep-error" role="alert">{reportError}</span>{/if}
						</div>
						{#if diagnose !== null}
							<!-- Sans modèle déclaré, rien à cocher : la ligne n'est pas là. -->
							<div class="setting" class:off={!onwrite}>
								{@render what(
									'set-diagnose-l',
									t('Diagnostic IA'),
									t(
										'Si une panne critique dure plus de 10 min, l’assistant l’analyse automatiquement (1 fois par panne, max. 3/jour). Le diagnostic est enregistré dans la BOÎTE NOIRE et envoyé en notification.'
									),
									'diagnose'
								)}
								<div class="segments" role="group" aria-labelledby="set-diagnose-l">
									<label class="segment">
										<input
											class="sr-only"
											type="checkbox"
											checked={diagnose}
											disabled={!onwrite}
											onchange={(e) => toggleDiagnose(e.currentTarget)}
										/>
										<span class="font-mono">{t('AUTOMATIQUE')}</span>
									</label>
								</div>
								{#if diagnoseError}<span class="keep-error" role="alert">{diagnoseError}</span>{/if}
							</div>
						{/if}
					{/if}
					{#if section.id === 'language'}
						<div class="setting" class:off={!onwrite}>
							{@render what(
								'set-locale-l',
								t('Langue'),
								t(
									'S’applique à l’interface, aux alertes, au journal, aux notifications ainsi qu’au format des dates et des nombres.'
								),
								'locale'
							)}
							<div class="segments" role="radiogroup" aria-labelledby="set-locale-l">
								{#each LANGUAGES as [tag, name] (tag)}
									<label class="segment" lang={tag.slice(0, 2)}>
										<input
											class="sr-only"
											type="radio"
											name="set-locale"
											checked={language() === tag.slice(0, 2)}
											disabled={!onwrite}
											onchange={() => chooseLocale(tag)}
										/>
										<span class="font-mono">{name}</span>
									</label>
								{/each}
							</div>
							{#if localeError}<span class="keep-error" role="alert">{localeError}</span>{/if}
						</div>
					{/if}
					{#if section.id === 'about'}
						<div class="about-card">
							<div class="about-brand">
								<div class="about-title-row">
									<span class="about-name font-display">PREEMDESK</span>
									{#if version}<span class="about-ver font-mono">v{version}</span>{/if}
								</div>
								<p class="about-tagline">A dashboard for your homelab, choom.</p>
							</div>

							{#if about}
								<dl class="about-grid font-mono">
									{#if about.node}
										<div>
											<dt>NODE</dt>
											<dd>{about.node}</dd>
										</div>
									{/if}
									{#if about.docker !== null}
										<div>
											<dt>{t('ENVIRONNEMENT')}</dt>
											<dd>
												{about.docker ? 'Docker' : 'Local'}{#if about.readOnly}{' '}
													· {t('lecture seule')}{/if}{#if about.demo}{' '}
													· {t('démo')}{/if}
											</dd>
										</div>
									{/if}
									{#if about.uptime !== null}
										<div>
											<dt>UPTIME</dt>
											<dd>{formatUptime(about.uptime)}</dd>
										</div>
									{/if}
									<div>
										<dt>{t('INSTANCE')}</dt>
										<dd>
											{about.sources}
											{t('sources')} · {about.services}
											{t('services')} · {about.desks}
											{t('desks')}
										</dd>
									</div>
								</dl>

								<div class="about-actions">
									<button type="button" class="about-copy font-mono" onclick={copyAboutInfo}>
										{copiedAbout ? t('COPIÉ ✓') : t('COPIER LES INFOS')}
									</button>
								</div>
							{/if}

							<div class="about-links font-mono">
								<a href={REPO_URL} target="_blank" rel="noopener noreferrer">GitHub ↗</a>
								<a href="{REPO_URL}/releases" target="_blank" rel="noopener noreferrer"
									>{t('Notes de version')} ↗</a
								>
								<a
									href="{REPO_URL}/blob/main/docs/{language() === 'en'
										? 'guide.en.md'
										: 'guide.md'}"
									target="_blank"
									rel="noopener noreferrer">{t('Documentation')} ↗</a
								>
								<a href="{REPO_URL}/issues" target="_blank" rel="noopener noreferrer"
									>{t('Signaler un bug')} ↗</a
								>
							</div>

							<p class="about-credits font-mono">
								<span>{t('Licence')} AGPL-3.0-or-later</span>
								<span>SvelteKit · Tailwind CSS · xterm.js · dashboard-icons</span>
							</p>
						</div>
					{/if}
				</section>
			{/each}
		</div>
	</div>

	<div class="panel-foot">
		{#if auth?.via}
			<!-- Qui est entré, et comment en sortir : seule une session par mot de passe se ferme ici. -->
			<p class="who m-0 font-mono text-micro text-label">
				{auth.via === 'proxy'
					? t('connecté : {user}', { user: auth.user ?? '' })
					: t('connecté par mot de passe')}
				{#if auth.via === 'password'}
					<button type="button" class="logout cw-card-action" onclick={logout}
						>{t('SE DÉCONNECTER')}</button
					>
				{/if}
			</p>
		{/if}
		<p class="status m-0 text-label" role="status">
			{saveMessage ||
				(onsave
					? pending
						? t(
								{
									one: '{n} réglage non enregistré : clique sur ENREGISTRER pour le conserver.',
									other: '{n} réglages non enregistrés : clique sur ENREGISTRER pour les conserver.'
								},
								{ n: pending }
							)
						: t('Tout est enregistré dans le YAML.')
					: t('Aperçu temporaire : ces choix sont conservés dans l’URL de la page uniquement.'))}
		</p>
		{#if pending && ondiscard}
			<button type="button" class="discard font-mono" disabled={saving} onclick={ondiscard}
				>{t('ANNULER')}</button
			>
		{/if}
		{#if onsave}
			<button type="button" class="save font-mono" disabled={!pending || saving} onclick={save}>
				{#if saving && pending}
					{t('ÉCRITURE…')}
				{:else}
					{pending ? t('ENREGISTRER {n}', { n: pending }) : t('ENREGISTRÉ')}
				{/if}
			</button>
		{/if}
	</div>
</div>

<style>
	.appearance {
		position: fixed;
		inset: var(--panel-top, 5.5rem) 1.25rem auto auto;
		width: min(54rem, calc(100vw - 2.5rem));
		height: min(52rem, calc(100dvh - var(--panel-top, 5.5rem) - 0.5rem));
		margin: 0;
		border: 0;
		color: var(--color-ink);
	}
	.appearance:focus {
		outline: none;
	}

	.admin:not([hidden]) {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem 1rem;
		margin-top: 0.75rem;
		padding: 0.75rem;
		border: 1px solid var(--color-line);
	}
	/* Ici, LOCK et UNLOCK sont des boutons, pas des lignes de menu. */
	.admin :global(.cw-card-action) {
		justify-content: center;
		padding: 0 1rem;
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
		background: color-mix(in srgb, var(--acc) 22%, transparent);
	}
	.admin-badge {
		width: min(21rem, 100%);
	}
	.admin-note {
		flex: 1 1 12rem;
		margin: 0;
		font-size: 0.85rem;
		line-height: 1.4;
	}
	.admin-login {
		width: min(26rem, 100%);
	}
	/* Les préréglages et les ambiances à soi sur une rangée, et ce que fait celui qui est actif. */
	.presets {
		flex: none;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: 0.4rem 1rem;
		margin-top: 0.75rem;
	}
	.presets-label {
		color: var(--color-label);
		font-size: 0.7rem;
		letter-spacing: 0.16em;
	}
	.preset-row {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		border: 1px solid var(--color-line);
	}
	.preset {
		min-height: var(--control);
		padding: 0.2rem 0.5rem;
		/* Un nom d'ambiance à soi peut être long : il passe à la ligne plutôt que de déborder. */
		overflow-wrap: anywhere;
		line-height: 1.15;
		color: var(--color-label);
		font-size: 0.72rem;
		letter-spacing: 0.1em;
	}
	.preset + .preset {
		border-left: 1px solid var(--color-line);
	}
	.preset:hover {
		color: #fff;
	}
	.preset[aria-pressed='true'] {
		background: rgb(255 255 255 / 0.1);
		color: #fff;
		font-weight: 700;
		box-shadow: inset 0 -2px 0 var(--acc);
	}
	.preset-note {
		grid-column: 2;
		margin: 0;
		color: var(--color-label);
		font-size: 0.82rem;
		line-height: 1.35;
	}
	.keep {
		grid-column: 2;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 0.6rem;
	}
	.keep-label {
		color: var(--color-label);
		font-size: 0.7rem;
		letter-spacing: 0.16em;
	}
	.keep-slot {
		min-height: var(--control);
		padding: 0 0.75rem;
		border: 1px solid var(--color-line);
		color: var(--color-bright);
		font-size: 0.72rem;
		letter-spacing: 0.1em;
	}
	.keep-slot:hover:not(:disabled) {
		border-color: var(--acc);
		color: #fff;
	}
	.keep-error {
		color: var(--color-warn);
		font-size: 0.82rem;
	}
	.preset-note strong {
		color: var(--color-bright);
		font-size: 0.72rem;
		letter-spacing: 0.1em;
	}

	/* Le rail des sujets à gauche, les réglages qui défilent à droite. */
	.body {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: 11.5rem minmax(0, 1fr);
		margin: 0 -1.1rem;
		border-top: 1px solid var(--color-line);
	}
	.rail {
		display: flex;
		flex-direction: column;
		padding: 0.4rem 0;
		border-right: 1px solid var(--color-line);
		overflow-y: auto;
	}
	.rail-item {
		/* Une note qui passe sur deux lignes allonge son sujet : le rail défile seulement si l'écran est trop bas. */
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.05rem;
		min-height: var(--hit);
		padding: 0.3rem 1.1rem;
		text-align: left;
		box-shadow: inset 2px 0 0 transparent;
	}
	.rail-title {
		color: var(--color-ink);
		font-family: var(--font-display);
		font-size: 1rem;
		font-weight: 600;
		line-height: 1.1;
	}
	.rail-note {
		color: var(--color-label);
		font-size: 0.72rem;
	}
	.rail-item:hover .rail-title {
		color: #fff;
	}
	.rail-item[aria-current='true'] {
		background: rgb(255 255 255 / 0.06);
		box-shadow: inset 2px 0 0 var(--acc);
	}
	.rail-item[aria-current='true'] .rail-title {
		color: #fff;
	}
	.rail-item:focus-visible {
		outline: 2px solid var(--sec);
		outline-offset: -2px;
	}

	.scroll {
		position: relative;
		min-height: 0;
		padding: 0 1.1rem 1rem;
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	section + section {
		margin-top: 0.6rem;
	}
	.section-title {
		position: sticky;
		top: 0;
		z-index: 1;
		margin: 0;
		padding: 0.85rem 0 0.4rem;
		background: var(--card-bg);
		color: var(--color-bright);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}

	/* Une ligne par réglage : ce qu'il fait à gauche, sa commande à droite ; trop étroit, elle passe dessous. */
	.setting {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.4rem 1.2rem;
		min-height: var(--hit);
		padding: 0.45rem 0;
		border-bottom: 1px solid rgb(255 255 255 / 0.06);
	}
	label.setting {
		cursor: pointer;
	}
	.setting.stack {
		flex-direction: column;
		align-items: stretch;
	}
	/* En colonne, la base de `.what` deviendrait une hauteur. */
	.setting.stack .what {
		flex: none;
	}
	.setting.off {
		cursor: default;
	}
	.what {
		flex: 1 1 15rem;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		min-width: 0;
	}
	.name {
		color: var(--color-bright);
		font-size: 0.92rem;
	}
	.hint {
		color: var(--color-label);
		font-size: 0.8rem;
		line-height: 1.35;
	}
	.hint.forced {
		color: var(--color-warn);
	}
	.setting .segments {
		margin-left: auto;
	}

	/* L'interrupteur : la coche reste une vraie case, cachée, et il en suit l'état. */
	.switch {
		position: relative;
		flex: none;
		width: 2.5rem;
		height: 1.35rem;
		margin-left: auto;
		border: 1px solid var(--color-line);
		background: #000;
		transition: background-color 0.15s ease-out;
	}
	.switch::after {
		content: '';
		position: absolute;
		top: 0.2rem;
		left: 0.2rem;
		width: 0.85rem;
		height: 0.85rem;
		background: var(--color-label);
		transition: transform 0.15s ease-out;
	}
	input:checked + .switch {
		border-color: var(--acc);
		background: color-mix(in srgb, var(--acc) 25%, #000);
	}
	input:checked + .switch::after {
		background: var(--acc-fill, var(--acc));
		transform: translateX(1.15rem);
	}
	input:focus-visible + .switch {
		outline: 2px solid var(--sec);
		outline-offset: 2px;
	}
	input:disabled + .switch {
		opacity: 0.4;
	}
	label.setting:hover input:not(:disabled) + .switch {
		border-color: var(--color-label);
	}
	@media (prefers-reduced-motion: reduce) {
		.switch,
		.switch::after {
			transition: none;
		}
	}

	.slider {
		flex: 0 1 16rem;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-width: 11rem;
		margin-left: auto;
	}
	.range {
		flex: 1;
		min-width: 0;
		height: var(--control);
		accent-color: var(--acc);
	}
	.range:disabled {
		opacity: 0.4;
	}
	.value {
		flex: none;
		min-width: 4.5em;
		color: var(--color-bright);
		font-size: 0.75rem;
		text-align: right;
	}
	.select {
		min-height: var(--control);
		margin-left: auto;
		padding: 0 0.5rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.75rem;
	}
	.select:focus-visible {
		outline: 2px solid var(--sec);
		outline-offset: 1px;
	}

	/* Les réglages fins : repliés, pour qui veut aller plus loin. */
	.fine {
		border-bottom: 1px solid rgb(255 255 255 / 0.06);
	}
	.fine summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.2rem 0.7rem;
		min-height: var(--hit);
		cursor: pointer;
		list-style: none;
	}
	.fine summary::-webkit-details-marker {
		display: none;
	}
	.fine summary::before {
		content: '▸';
		color: var(--color-label);
		transition: transform 0.15s ease-out;
	}
	.fine[open] summary::before {
		transform: rotate(90deg);
	}
	.fine-title {
		color: var(--color-bright);
		font-size: 0.7rem;
		letter-spacing: 0.14em;
	}
	.fine-what {
		color: var(--color-label);
		font-size: 0.8rem;
	}
	.fine summary:hover .fine-title {
		color: #fff;
	}
	.fine summary:focus-visible {
		outline: 2px solid var(--sec);
		outline-offset: -2px;
	}
	.fine .setting {
		padding-left: 1.1rem;
	}
	.fine .setting:last-child {
		border-bottom: 0;
	}

	.panel-foot {
		flex: none;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.5rem 0.8rem;
		margin: -0.75rem -1.1rem -0.4rem;
		padding: 0.6rem 1.1rem 0;
		border-top: 1px solid var(--color-line);
	}
	.status {
		flex: 1 1 14rem;
		font-size: 0.82rem;
		line-height: 1.35;
	}

	.themes {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 0.4rem;
	}
	.theme {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		cursor: pointer;
	}
	.swatch {
		display: block;
		height: 1.6rem;
		outline: 1px solid transparent;
		outline-offset: 2px;
	}
	.theme-name {
		color: var(--color-label);
		font-size: 0.68rem;
		text-align: center;
		overflow-wrap: anywhere;
	}
	.theme:hover .swatch {
		outline-color: var(--color-label);
	}
	.theme input:checked ~ .swatch {
		outline: 2px solid #fff;
	}
	.theme input:checked ~ .theme-name {
		color: #fff;
		font-weight: 700;
	}
	.theme input:focus-visible ~ .swatch {
		outline: 2px solid var(--sec);
	}
	.custom-colors {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
	}
	.color-target {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		min-height: var(--control);
		padding: 0 0.5rem;
		border: 1px solid transparent;
		color: var(--color-ink);
		font-size: 0.72rem;
	}
	.color-target[aria-pressed='true'] {
		border-color: var(--color-line);
		color: #fff;
	}
	.chip {
		width: 1.6rem;
		height: 1rem;
	}
	.palette {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}
	/* Neuf par ligne : les teintes restent alignées d'une clarté à l'autre, quelle que soit la largeur. */
	.palette-row {
		display: grid;
		grid-template-columns: repeat(9, minmax(0, 1.6rem));
		gap: 0.25rem;
	}
	.dot {
		aspect-ratio: 1;
		outline: 1px solid transparent;
		outline-offset: 1px;
	}
	.dot:hover,
	.dot:focus-visible {
		outline-color: var(--color-label);
	}
	.dot.on {
		outline: 2px solid #fff;
	}
	.hex {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: var(--color-label);
		font-size: 0.7rem;
	}
	.hex input {
		width: 6.5rem;
		min-height: var(--control);
		padding: 0 0.4rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.75rem;
	}
	@media (pointer: coarse) {
		.palette-row {
			grid-template-columns: repeat(9, minmax(0, 2.2rem));
		}
	}
	.auto {
		min-height: var(--control);
		padding: 0 0.6rem;
		background: rgb(255 255 255 / 0.13);
		color: var(--color-bright);
		font-size: 0.66rem;
	}
	.color-problem {
		margin: 0;
		color: var(--color-warn);
		font-size: 0.8rem;
	}

	.save {
		flex: none;
		min-height: var(--control);
		padding: 0 1rem;
		background: var(--acc-fill);
		color: #000;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.save:disabled {
		border: 1px solid var(--color-line);
		background: none;
		color: var(--color-label);
		cursor: default;
	}
	.discard {
		flex: none;
		min-height: var(--control);
		padding: 0 0.8rem;
		border: 1px solid var(--color-line);
		color: var(--color-bright);
		font-size: 0.75rem;
		letter-spacing: 0.08em;
	}
	.discard:hover {
		border-color: var(--color-label);
		color: #fff;
	}
	/*
	 * Ouvre une autre page, et ne ressemble à aucune option : la seconde couleur du thème le met à part,
	 * à la hauteur du titre voisin. Le panneau est un menu, où une commande perd sa forme : celle-ci la garde.
	 */
	.appearance .connect {
		justify-content: center;
		min-height: 0;
		margin-right: auto;
		padding: 0.25rem 1.1rem;
		clip-path: polygon(0.5rem 0, 100% 0, calc(100% - 0.5rem) 100%, 0 100%);
		background: color-mix(in srgb, var(--sec) 22%, transparent);
		color: var(--sec);
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.14em;
	}
	.appearance .connect:hover {
		background: var(--sec);
		color: #000;
	}
	/* Au doigt, cw-card-action garde 44 px de cible par des bords transparents : le fond ne les remplit
	   pas, le lien a la hauteur de l'étiquette RÉGLAGES. */
	@media (pointer: coarse) {
		.appearance .connect {
			min-height: 44px;
			background-clip: padding-box;
		}
	}
	.who {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		flex-basis: 100%;
		overflow-wrap: anywhere;
	}
	.logout {
		margin-left: 0.4rem;
	}

	/*
	 * Téléphone : le panneau prend tout l'écran ; plus de rail, une seule liste qui descend, le titre de
	 * chaque sujet collé en haut. Les commandes passent à la taille du doigt.
	 */
	@media (max-width: 640px) {
		.appearance {
			--control: var(--hit);
			inset: 0;
			width: 100%;
			height: 100dvh;
			padding-bottom: max(1rem, env(safe-area-inset-bottom));
		}
		/* Tout le panneau défile, l'ambiance avec le reste ; seuls le titre et FERMER restent en haut. */
		.appearance {
			overflow-y: auto;
			overscroll-behavior: contain;
		}
		.panel-head {
			position: sticky;
			top: -1rem;
			z-index: 2;
			margin-top: -1rem;
			padding-top: 1rem;
			background: var(--card-bg);
		}
		.body {
			flex: none;
		}
		.scroll {
			overflow: visible;
		}
		.section-title {
			top: var(--hit);
		}
		.presets {
			grid-template-columns: minmax(0, 1fr);
		}
		.preset-note,
		.keep {
			grid-column: 1;
		}
		/* Cinq boutons ne tiennent pas sur une ligne de téléphone : trois par ligne. */
		.preset-row {
			grid-auto-flow: row;
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.preset:nth-child(3n + 1) {
			border-left: 0;
		}
		.preset:nth-child(n + 4) {
			min-height: calc(var(--control) + 1px);
			border-top: 1px solid var(--color-line);
		}
		.body {
			grid-template-columns: minmax(0, 1fr);
		}
		.rail {
			display: none;
		}
		.themes {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.slider {
			flex-basis: 100%;
		}
	}
	.inline-edit {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}
	.text-input {
		width: 11rem;
		min-height: var(--control);
		padding: 0 0.55rem;
		border: 1px solid var(--color-line);
		background: #000;
		color: var(--color-bright);
		font-size: 0.78rem;
	}
	.text-input:focus {
		outline: none;
		border-color: var(--acc);
	}
	.about-card {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		padding: 0.85rem 0.95rem;
		border: 1px solid var(--color-line);
		background: rgb(255 255 255 / 0.02);
	}
	.about-brand {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.about-title-row {
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
	}
	.about-name {
		font-size: 1.25rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--acc);
	}
	.about-ver {
		font-size: 0.72rem;
		padding: 0.1rem 0.42rem;
		border: 1px solid color-mix(in srgb, var(--acc) 45%, var(--color-line));
		color: var(--color-bright);
	}
	.about-tagline {
		margin: 0;
		font-size: 0.85rem;
		color: var(--color-text);
		letter-spacing: 0.03em;
	}
	.about-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
		gap: 0.55rem 0.85rem;
		margin: 0;
		padding: 0.65rem 0;
		border-top: 1px solid var(--color-line-soft);
		border-bottom: 1px solid var(--color-line-soft);
	}
	.about-grid dt {
		font-size: 0.6rem;
		letter-spacing: 0.14em;
		color: var(--color-label);
	}
	.about-grid dd {
		margin: 0.15rem 0 0;
		font-size: 0.74rem;
		color: var(--color-bright);
	}
	.about-actions {
		display: flex;
		align-items: center;
	}
	.about-copy {
		padding: 0.35rem 0.7rem;
		font-size: 0.68rem;
		letter-spacing: 0.1em;
		color: var(--color-bright);
		background: rgb(255 255 255 / 0.04);
		border: 1px solid var(--color-line);
		cursor: pointer;
	}
	.about-copy:hover {
		color: var(--acc);
		border-color: var(--acc);
	}
	.about-links {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}
	.about-links a {
		padding: 0.3rem 0.6rem;
		font-size: 0.68rem;
		letter-spacing: 0.08em;
		color: var(--color-text);
		text-decoration: none;
		border: 1px solid var(--color-line);
		background: rgb(0 0 0 / 0.3);
	}
	.about-links a:hover {
		color: var(--acc);
		border-color: var(--acc);
	}
	.about-credits {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.3rem 0.8rem;
		font-size: 0.64rem;
		color: var(--color-label);
	}
	/* Trop étroit pour le libellé entier : « API → », sur la même ligne que le titre et FERMER. */
	@media (max-width: 30rem) {
		.connect-long {
			display: none;
		}
	}
</style>
