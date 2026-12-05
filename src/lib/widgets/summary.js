/**
 * Le résumé d'une carte, pour la vue en étiquettes : son état, une phrase (`text`, la ligne d'une étiquette en
 * alerte et la fiche de survol) et un chiffre court (`short`, la puce). Lu sur les données que la carte reçoit déjà,
 * sans rien demander de plus aux sources. Une donnée absente ne donne jamais `NaN` : la phrase se tait.
 * Une proportion (`ratio`, de 0 à 1) devient une jauge sous le chiffre : `tone` dit si plus haut est pire (`use` :
 * CPU, remplissage), neutre (`neutral` : part de DNS bloquée) ou mieux (`good` : batterie). L'Hyperviseur en a deux
 * (`bars`). `idle` : une carte d'activité (lecture, demandes) sans rien en cours, que le dock ne montre pas.
 * @typedef {'ok' | 'warn' | 'down' | 'loading'} Level
 * @typedef {'use' | 'neutral' | 'good'} Tone
 * @typedef {{ ratio?: number, tone?: Tone, bars?: [string, number][], idle?: boolean }} Extra
 * @typedef {{ level: Level, text: string, short: string } & Extra} Summary
 */

const nf = new Intl.NumberFormat('fr-FR');
/** @param {unknown} n */
const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null);
/** @param {unknown} n */
const count = (n) => (num(n) === null ? '' : nf.format(/** @type {number} */ (n)));
/** Un débit en octets par seconde, à la manière des cartes. @param {unknown} bytes */
function rate(bytes) {
	const n = num(bytes);
	if (n === null) return '';
	if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1).replace('.', ',')} Mo/s`;
	if (n >= 1e3) return `${Math.round(n / 1e3)} ko/s`;
	return `${Math.round(n)} o/s`;
}
/** Un débit en bits par seconde (la box). @param {unknown} bits */
function bitrate(bits) {
	const n = num(bits);
	if (n === null) return '';
	if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace('.', ',')} Gb/s`;
	if (n >= 1e6) return `${Math.round(n / 1e6)} Mb/s`;
	return `${Math.round(n / 1e3)} kb/s`;
}
/** Une part de 0 à 1, bornée ; rien si la valeur manque. @param {unknown} n @param {number} of */
const part = (n, of = 100) =>
	num(n) === null ? undefined : Math.min(1, Math.max(0, /** @type {number} */ (n) / of));
/** @param {...(string | false | null | undefined)} parts */
const join = (...parts) => parts.filter(Boolean).join(' · ');
/** @param {number} n @param {string} one @param {string} many */
const plural = (n, one, many) => `${nf.format(n)} ${n > 1 ? many : one}`;

/**
 * Ce que chaque type sait dire de ses données. `level` relève l'état quand les données montrent un défaut
 * que la source, elle, a laissé en `ok` (un conteneur en échec, un torrent bloqué).
 * @type {Record<string, (data: any) => { text: string, short: string, level?: Level } & Extra>}
 */
const SAYS = {
	node: (d) => ({
		text: join(
			num(d.cpu) !== null && `CPU ${Math.round(d.cpu)} %`,
			num(d.ram) !== null && `RAM ${Math.round(d.ram)} %`,
			d.metrics?.find((/** @type {any} */ m) => /cpu/i.test(m.label))?.value
		),
		short: num(d.cpu) !== null ? `${Math.round(d.cpu)} %` : '',
		bars:
			num(d.cpu) !== null && num(d.ram) !== null
				? [
						['CPU', /** @type {number} */ (part(d.cpu))],
						['RAM', /** @type {number} */ (part(d.ram))]
					]
				: undefined
	}),
	guests: (d) => {
		const guests = d.guests ?? [];
		const running = guests.filter((/** @type {any} */ g) => g.status !== 'stopped').length;
		return {
			text: guests.length ? `${running} / ${guests.length} en marche` : '',
			short: guests.length ? `${running}/${guests.length}` : ''
		};
	},
	storage: (d) => {
		const volumes = d.volumes ?? [];
		const fullest = volumes.reduce(
			(/** @type {any} */ top, /** @type {any} */ v) =>
				num(v.pct) !== null && v.pct > (top?.pct ?? -1) ? v : top,
			null
		);
		const failing = (d.disks ?? []).filter(
			(/** @type {any} */ disk) => disk.health && disk.health !== 'ok'
		);
		return {
			text: join(
				fullest && `${fullest.name} ${Math.round(fullest.pct)} %`,
				failing.length ? plural(failing.length, 'disque en défaut', 'disques en défaut') : null
			),
			short: fullest ? `${Math.round(fullest.pct)} %` : '',
			ratio: part(fullest?.pct),
			tone: 'use',
			level:
				failing.length || volumes.some((/** @type {any} */ v) => v.problem) ? 'down' : undefined
		};
	},
	counters: (d) => {
		const [first] = d.items ?? [];
		return {
			text: join(
				...(d.items ?? []).slice(0, 3).map((/** @type {any} */ i) => `${i.value} ${i.label}`)
			),
			short: first ? `${first.value}` : ''
		};
	},
	services: (d) => {
		// Comme le bilan de la carte : les tuiles et les pastilles de chaque gestionnaire, par leur `state`.
		const services = [
			...(d.services ?? []),
			...(d.managers ?? []).flatMap((/** @type {any} */ m) => m.dots ?? [])
		];
		const down = services.filter((/** @type {any} */ s) => s.state === 'off').length;
		const warn = services.filter((/** @type {any} */ s) => s.state === 'warn').length;
		const up = services.filter((/** @type {any} */ s) => s.state === 'up').length;
		return {
			text: join(
				services.length ? `${up} / ${services.length} en ligne` : '',
				down ? plural(down, 'en panne', 'en panne') : null,
				warn ? plural(warn, 'en alerte', 'en alerte') : null
			),
			short: services.length ? `${up}/${services.length}` : '',
			level: down ? 'down' : warn ? 'warn' : undefined
		};
	},
	traffic: (d) => {
		const machines = d.machines ?? [];
		const first = machines[0];
		const cpu = first?.cpu?.at?.(-1);
		return {
			text: join(first?.name, num(cpu) !== null && `CPU ${Math.round(cpu)} %`),
			short: num(cpu) !== null ? `${Math.round(cpu)} %` : ''
		};
	},
	flow: (d) => ({
		text: d?.nodes?.length ? plural(d.nodes.length, 'nœud', 'nœuds') : '',
		short: d?.nodes?.length ? `${d.nodes.length}` : ''
	}),
	topology: (d) => ({
		text: d?.nodes?.length ? plural(d.nodes.length, 'machine', 'machines') : '',
		short: d?.nodes?.length ? `${d.nodes.length}` : ''
	}),
	'plex-now': (d) => {
		const n = (d.streams ?? []).length;
		return {
			text: n ? plural(n, 'lecture en cours', 'lectures en cours') : 'rien en lecture',
			short: plural(n, 'flux', 'flux'),
			idle: !n
		};
	},
	cameras: (d) => {
		const n = (d.cams ?? []).length;
		return { text: n ? plural(n, 'caméra', 'caméras') : '', short: n ? `${n}` : '' };
	},
	terminal: (d) => ({ text: d.host ?? '', short: '' }),
	alerts: (d) => {
		const n = (d.alerts ?? []).filter((/** @type {any} */ a) => !a.muted).length;
		return {
			text: n ? (d.alerts.find((/** @type {any} */ a) => !a.muted)?.title ?? '') : 'aucune alerte',
			short: `${n}`,
			level: n ? 'warn' : undefined
		};
	},
	network: (d) => {
		// La part des requêtes DNS bloquées (« 14.4% ») : un chiffre qui parle, à la différence du total du jour.
		const blocked = parseFloat(
			String(d.stats?.find((/** @type {any} */ s) => /bloqu/i.test(s.label))?.value ?? '').replace(
				',',
				'.'
			)
		);
		const pct = Number.isFinite(blocked) ? Math.round(blocked) : null;
		return {
			text: join(
				d.state === 'secure' ? 'tout est en place' : d.state,
				d.stats?.[0] && `${d.stats[0].value} ${d.stats[0].label}`
			),
			short: pct !== null ? `${pct} % bloquées` : d.state === 'secure' ? 'en place' : '',
			ratio: part(pct),
			tone: 'neutral',
			level: d.state && d.state !== 'secure' ? 'warn' : undefined
		};
	},
	calendar: (d) => {
		const [next] = d.items ?? [];
		return {
			text: next
				? `${next.day} ${d.month ?? ''} · ${next.title}`.replace(/\s+·/, ' ·')
				: 'rien à venir',
			short: `${(d.items ?? []).length}`
		};
	},
	releases: (d) => {
		const n = (d.days ?? []).reduce(
			(/** @type {number} */ sum, /** @type {any} */ day) => sum + (day.items?.length ?? 0),
			0
		);
		return { text: `${plural(n, 'sortie', 'sorties')} sur 14 jours`, short: `${n}` };
	},
	downloads: (d) => ({
		text: join(
			num(d.activeCount) !== null && plural(d.activeCount, 'actif', 'actifs'),
			d.stalledCount ? plural(d.stalledCount, 'bloqué', 'bloqués') : null,
			num(d.down) !== null && `↓ ${rate(d.down)}`
		),
		short: d.stalledCount
			? `${d.stalledCount} bloqué${d.stalledCount > 1 ? 's' : ''}`
			: rate(d.down),
		level: d.stalledCount ? 'warn' : undefined
	}),
	requests: (d) => ({
		text: join(
			num(d.counts?.pending) !== null && `${d.counts.pending} en attente`,
			num(d.counts?.processing) !== null && `${d.counts.processing} en cours`
		),
		short: num(d.counts?.pending) !== null ? `${count(d.counts.pending)} en attente` : '',
		idle: !d.counts?.pending
	}),
	updates: (d) => {
		const n = (d.updates ?? []).length;
		return {
			text: n ? plural(n, 'image en retard', 'images en retard') : 'tout est à jour',
			short: n ? `${n} à faire` : 'à jour'
		};
	},
	containers: (d) => ({
		text: join(
			num(d.running) !== null && `${d.running} / ${d.total} en marche`,
			d.failing ? plural(d.failing, 'en défaut', 'en défaut') : null
		),
		short: num(d.running) !== null ? `${d.running}/${d.total}` : '',
		level: d.failing ? 'warn' : undefined
	}),
	backups: (d) => ({
		text: join(
			d.failed ? plural(d.failed, 'en échec', 'en échec') : null,
			d.late ? plural(d.late, 'en retard', 'en retard') : null,
			!d.failed && !d.late && num(d.total) !== null && `${d.total} à jour`
		),
		short:
			num(d.total) !== null ? `${d.total - (d.failed ?? 0) - (d.late ?? 0)}/${d.total} OK` : '',
		level: d.failed ? 'down' : d.late ? 'warn' : undefined
	}),
	indexers: (d) => ({
		text: join(
			num(d.enabled) !== null && `${d.enabled - (d.failing ?? 0)} / ${d.enabled} répondent`,
			d.failing ? plural(d.failing, 'en échec', 'en échec') : null
		),
		short: num(d.enabled) !== null ? `${d.enabled - (d.failing ?? 0)}/${d.enabled}` : '',
		// Un échec passager se lit sur la carte ; seul celui qui dure fait monter la sonde.
		level: (d.rows ?? []).some((/** @type {any} */ r) => r.lasting) ? 'warn' : undefined
	}),
	certificates: (d) => {
		const next = (d.rows ?? []).find((/** @type {any} */ r) => num(r.days) !== null);
		return {
			text: join(
				d.expired ? plural(d.expired, 'expiré', 'expirés') : null,
				d.soon ? plural(d.soon, 'bientôt échu', 'bientôt échus') : null,
				next && `prochain dans ${next.days} j`
			),
			short:
				num(d.total) !== null
					? `${d.total - (d.expired ?? 0) - (d.soon ?? 0)}/${d.total} valides`
					: next
						? `${next.days} j`
						: '',
			level: d.expired ? 'down' : d.soon ? 'warn' : undefined
		};
	},
	uptime: (d) => ({
		text: join(
			num(d.up) !== null && `${d.up} / ${d.total} en ligne`,
			d.down ? plural(d.down, 'en panne', 'en panne') : null
		),
		short: num(d.up) !== null ? `${d.up}/${d.total}` : '',
		level: d.down ? 'warn' : undefined
	}),
	remote: (d) => ({
		text: join(
			num(d.online) !== null && `${d.online} / ${d.total} en ligne`,
			d.expiring ? plural(d.expiring, 'clé expire bientôt', 'clés expirent bientôt') : null
		),
		short: num(d.online) !== null ? `${d.online}/${d.total}` : '',
		level: d.expiring ? 'warn' : undefined
	}),
	security: (d) => {
		const n = num(d.total) ?? (d.rows ?? d.bans ?? []).length;
		return { text: plural(n, 'adresse bannie', 'adresses bannies'), short: `${n}` };
	},
	ai: (d) =>
		num(d.used) === null || !d.budget
			? { text: '', short: '' }
			: {
					text: `${d.used.toLocaleString('fr-FR')} / ${d.budget.toLocaleString('fr-FR')} jetons`,
					short: `${Math.round((d.used / d.budget) * 100)} %`,
					ratio: part((d.used / d.budget) * 100),
					tone: 'use',
					level: d.used >= d.budget ? 'warn' : undefined
				},
	api: (d) => {
		const [key, value] = Object.entries(d.values ?? {})[0] ?? [];
		return {
			text: key ? `${key.split('.').at(-1)} : ${value}` : '',
			short: value === undefined ? '' : String(value)
		};
	},
	frame: () => ({ text: 'page web', short: '' }),
	notes: (d) => {
		const open = (String(d.text ?? d.content ?? '').match(/^\s*[-*] \[ \]/gm) ?? []).length;
		return {
			text: open ? plural(open, 'tâche à faire', 'tâches à faire') : 'notes',
			short: open ? `${open}` : ''
		};
	},
	ups: (d) => {
		const [ups] = d.ups ?? [];
		if (!ups) return { text: '', short: '' };
		const battery = ups.state === 'battery' || ups.state === 'low';
		return {
			text: join(
				battery ? 'sur batterie' : ups.state === 'line' ? 'secteur' : ups.state,
				num(ups.charge) !== null && `${ups.charge} %`,
				num(ups.power) !== null && `${Math.round(ups.power)} W`
			),
			short: [
				num(ups.charge) !== null && `${ups.charge} %`,
				battery ? 'batterie' : ups.state === 'line' ? 'secteur' : null
			]
				.filter(Boolean)
				.join(' '),
			ratio: part(ups.charge),
			tone: 'good',
			level: battery ? 'down' : undefined
		};
	},
	ticker: (d) => {
		const n = (d.items ?? []).length;
		return { text: n ? plural(n, 'info', 'infos') : '', short: n ? `${n}` : '' };
	},
	weather: (d) => ({
		text: join(num(d.temp) !== null && `${Math.round(d.temp)} °C`, d.label, d.place),
		short: num(d.temp) !== null ? `${Math.round(d.temp)} °C` : ''
	}),
	links: (d) => {
		const n = (d.groups ?? []).reduce(
			(/** @type {number} */ sum, /** @type {any} */ g) => sum + (g.items?.length ?? 0),
			0
		);
		return { text: n ? plural(n, 'lien', 'liens') : '', short: n ? `${n}` : '' };
	},
	speed: (d) => {
		const [first] = d.targets ?? [];
		const ms = num(first?.now?.ms);
		const loss = num(first?.now?.loss);
		return {
			text: join(ms !== null && `${first.name} ${ms} ms`, loss ? `${loss} % de pertes` : null),
			short: ms !== null ? `${ms} ms` : '',
			level: loss && loss >= 100 ? 'down' : loss && loss >= 5 ? 'warn' : undefined
		};
	},
	home: (d) => {
		const s = d.summary ?? {};
		return {
			text: join(
				num(s.lights?.count) !== null && plural(s.lights.count, 'lumière', 'lumières'),
				num(s.open?.count) !== null &&
					(s.open.count ? plural(s.open.count, 'ouverture', 'ouvertures') : 'tout fermé'),
				num(s.people?.count) !== null && `${s.people.count} / ${s.people.total} présents`
			),
			short:
				num(s.lights?.count) === null
					? ''
					: s.lights.count
						? plural(s.lights.count, 'allumée', 'allumées')
						: 'tout éteint'
		};
	},
	router: (d) => ({
		text: join(
			d.state === 'up' ? `↓ ${bitrate(d.down)}` : 'ligne coupée',
			num(d.devices?.online) !== null && `${d.devices.online} appareils`
		),
		short: d.state === 'up' ? bitrate(d.down) : 'COUPÉE',
		level: d.state && d.state !== 'up' ? 'down' : undefined
	})
};

/**
 * @param {string} type
 * @param {{ data?: any, status?: string } | null | undefined} widget Ce que la carte reçoit.
 * @returns {Summary}
 */
export function summaryOf(type, widget) {
	const status = widget?.status ?? 'loading';
	if (status === 'loading') return { level: 'loading', text: '', short: '' };
	if (!widget?.data) return { level: 'down', text: 'hors ligne', short: '—' };
	/** @type {{ text: string, short: string, level?: Level } & Extra} */
	let said = { text: '', short: '' };
	try {
		said = SAYS[type]?.(widget.data) ?? said;
	} catch {
		// Une forme de données inattendue : l'étiquette garde son nom et son état, sans phrase.
	}
	const rank = { ok: 0, loading: 0, warn: 1, down: 2 };
	const from = /** @type {Level} */ (status === 'warn' || status === 'down' ? status : 'ok');
	const level = said.level && rank[said.level] > rank[from] ? said.level : from;
	const { ratio, tone, bars, idle } = said;
	/** @type {Summary} */
	const summary = { level, text: said.text ?? '', short: said.short ?? '' };
	// Les extras seulement s'ils disent quelque chose : un résumé sans jauge reste égal à lui-même.
	if (ratio !== undefined) Object.assign(summary, { ratio, tone: tone ?? 'use' });
	if (bars) summary.bars = bars;
	if (idle) summary.idle = true;
	return summary;
}

/** Les types qui savent se résumer. */
export const SUMMARY_TYPES = Object.keys(SAYS);
