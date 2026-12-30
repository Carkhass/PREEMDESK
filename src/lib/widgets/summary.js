/**
 * Le résumé d'une carte, pour la vue en étiquettes : son état, une phrase (`text`, la ligne d'une étiquette en
 * alerte et la fiche de survol) et un chiffre court (`short`, la puce). Lu sur les données que la carte reçoit déjà,
 * sans rien demander de plus aux sources. Une donnée absente ne donne jamais `NaN` : la phrase se tait.
 * Une proportion (`ratio`, de 0 à 1) devient une jauge sous le chiffre : `tone` dit si plus haut est pire (`use` :
 * CPU, remplissage), neutre (`neutral` : part de DNS bloquée) ou mieux (`good` : batterie). L'Hyperviseur en a deux
 * (`bars`). `idle` : une carte d'activité (lecture, demandes) sans rien en cours, que le dock ne montre pas.
 * @typedef {'ok' | 'warn' | 'down' | 'loading'} Level
 * @typedef {'use' | 'neutral' | 'good'} Tone
 * @typedef {{ ratio?: number, tone?: Tone, bars?: [string, number][], idle?: boolean, muted?: boolean, critical?: boolean }} Extra
 * @typedef {{ level: Level, text: string, short: string } & Extra} Summary
 */

import { locale, t } from '#lib/i18n/t.js';

/** @param {number} n */
const fmt = (n) => n.toLocaleString(locale());
/** @param {unknown} n */
const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null);
/** @param {unknown} n */
const count = (n) => (num(n) === null ? '' : fmt(/** @type {number} */ (n)));
/** @param {number} value @param {number} digits */
const fixed = (value, digits) =>
	value.toLocaleString(locale(), {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits
	});
/** Un débit en octets par seconde, à la manière des cartes. @param {unknown} bytes */
function rate(bytes) {
	const n = num(bytes);
	if (n === null) return '';
	if (n >= 1e6) return t('{n} Mo/s', { n: fixed(n / 1e6, n >= 1e8 ? 0 : 1) });
	if (n >= 1e3) return t('{n} ko/s', { n: Math.round(n / 1e3) });
	return t('{n} o/s', { n: Math.round(n) });
}
/** Un débit en bits par seconde (la box). @param {unknown} bits */
function bitrate(bits) {
	const n = num(bits);
	if (n === null) return '';
	if (n >= 1e9) return t('{n} Gb/s', { n: fixed(n / 1e9, 1) });
	if (n >= 1e6) return t('{n} Mb/s', { n: Math.round(n / 1e6) });
	return t('{n} kb/s', { n: Math.round(n / 1e3) });
}
/** Une part de 0 à 1, bornée ; rien si la valeur manque. @param {unknown} n @param {number} of */
const part = (n, of = 100) =>
	num(n) === null ? undefined : Math.min(1, Math.max(0, /** @type {number} */ (n) / of));
/** @param {...(string | false | null | undefined)} parts */
const join = (...parts) => parts.filter(Boolean).join(' · ');

/**
 * Ce que chaque type sait dire de ses données. `level` relève l'état quand les données montrent un défaut
 * que la source, elle, a laissé en `ok` (un conteneur en échec, un torrent bloqué).
 * @type {Record<string, (data: any) => { text: string, short: string, level?: Level } & Extra>}
 */
const SAYS = {
	node: (d) => {
		if (d.multi && Array.isArray(d.nodes)) {
			const total = d.totalCount ?? d.nodes.length;
			const up =
				d.onlineCount ??
				d.nodes.filter((/** @type {any} */ n) => n.status !== 'down' && n.status !== 'off').length;
			const downCount =
				d.downCount ?? d.nodes.filter((/** @type {any} */ n) => n.status === 'down').length;
			const hasWarn = d.nodes.some((/** @type {any} */ n) => n.status === 'warn');
			return {
				level: d.quorumLost || downCount > 0 ? 'down' : hasWarn ? 'warn' : undefined,
				...(d.quorumLost ? { critical: true } : {}),
				text: join(
					d.quorumLost ? t('QUORUM PERDU') : `${up}/${total} ${t('en ligne')}`,
					num(d.cpu) !== null && `CPU ${Math.round(d.cpu)} %`,
					num(d.ram) !== null && `RAM ${Math.round(d.ram)} %`
				),
				short: d.quorumLost ? t('QUORUM PERDU') : `${up}/${total}`,
				bars:
					num(d.cpu) !== null && num(d.ram) !== null
						? [
								['CPU', /** @type {number} */ (part(d.cpu))],
								['RAM', /** @type {number} */ (part(d.ram))]
							]
						: undefined
			};
		}
		return {
			level: d.cluster && !d.cluster.quorate ? 'down' : undefined,
			...(d.cluster && !d.cluster.quorate ? { critical: true } : {}),
			text: join(
				d.cluster && !d.cluster.quorate && t('QUORUM PERDU'),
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
		};
	},
	guests: (d) => {
		const guests = d.guests ?? [];
		const running = guests.filter((/** @type {any} */ g) => g.status !== 'stopped').length;
		return {
			text: guests.length
				? t('{up} / {total} en marche', { up: running, total: guests.length })
				: '',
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
		const hasDiskOrVolFault =
			failing.length > 0 || volumes.some((/** @type {any} */ v) => v.problem);
		return {
			text: join(
				fullest && `${fullest.name} ${Math.round(fullest.pct)} %`,
				failing.length
					? t(
							{ one: '{n} disque en défaut', other: '{n} disques en défaut' },
							{ n: failing.length }
						)
					: null
			),
			short: fullest ? `${Math.round(fullest.pct)} %` : '',
			ratio: part(fullest?.pct),
			tone: 'use',
			level: hasDiskOrVolFault ? 'down' : undefined,
			...(hasDiskOrVolFault ? { critical: true } : {})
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
		const critDown = services.filter(
			(/** @type {any} */ s) => s.state === 'off' && (s.severity ?? 'warning') === 'critical'
		).length;
		const warnDown = services.filter(
			(/** @type {any} */ s) => s.state === 'off' && (s.severity ?? 'warning') === 'warning'
		).length;
		const down = critDown + warnDown;
		const warn = services.filter(
			(/** @type {any} */ s) => s.state === 'warn' && s.severity !== 'info'
		).length;
		const up = services.filter((/** @type {any} */ s) => s.state === 'up').length;
		return {
			text: join(
				services.length ? t('{up} / {total} en ligne', { up, total: services.length }) : '',
				down ? t('{n} en panne', { n: down }) : null,
				warn ? t('{n} en avertissement', { n: warn }) : null
			),
			short: services.length ? `${up}/${services.length}` : '',
			level: critDown ? 'down' : warnDown || warn ? 'warn' : undefined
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
		text: d?.nodes?.length ? t({ one: '{n} nœud', other: '{n} nœuds' }, { n: d.nodes.length }) : '',
		short: d?.nodes?.length ? `${d.nodes.length}` : ''
	}),
	topology: (d) => ({
		text: d?.nodes?.length
			? t({ one: '{n} machine', other: '{n} machines' }, { n: d.nodes.length })
			: '',
		short: d?.nodes?.length ? `${d.nodes.length}` : ''
	}),
	lan: (d) => ({
		text:
			num(d?.online) !== null
				? t({ one: '{n} appareil en ligne', other: '{n} appareils en ligne' }, { n: d.online })
				: '',
		short: num(d?.online) !== null ? `${d.online}` : ''
	}),
	'plex-now': (d) => {
		const n = (d.streams ?? []).length;
		return {
			text: n
				? t({ one: '{n} lecture en cours', other: '{n} lectures en cours' }, { n })
				: t('rien en lecture'),
			short: t({ one: '{n} flux', other: '{n} flux' }, { n }),
			idle: !n
		};
	},
	cameras: (d) => {
		const n = (d.cams ?? []).length;
		return {
			text: n ? t({ one: '{n} caméra', other: '{n} caméras' }, { n }) : '',
			short: n ? `${n}` : ''
		};
	},
	terminal: (d) => ({ text: d.host ?? '', short: '' }),
	alerts: (d) => {
		const n = (d.alerts ?? []).filter((/** @type {any} */ a) => !a.muted).length;
		return {
			text: n
				? (d.alerts.find((/** @type {any} */ a) => !a.muted)?.title ?? '')
				: t('aucune alerte'),
			short: `${n}`,
			level: n ? 'warn' : undefined
		};
	},
	energy: (d) => {
		if (num(d.totalWatts) === null) return { text: '', short: '' };
		const w = `${Math.round(d.totalWatts)} W`;
		const cost = num(d.todayCost) !== null ? `${fixed(d.todayCost, 2)} ${d.currency || '€'}` : null;
		return {
			text: join(w, num(d.todayKwh) !== null && `${fixed(d.todayKwh, 1)} kWh`, cost),
			short: join(w, cost)
		};
	},
	network: (d) => {
		// La part des requêtes DNS bloquées (« 14.4% ») : un chiffre qui parle, à la différence du total du jour.
		const blocked = parseFloat(
			String(
				d.stats?.find((/** @type {any} */ s) => /bloqu|block/i.test(s.label))?.value ?? ''
			).replace(',', '.')
		);
		const pct = Number.isFinite(blocked) ? Math.round(blocked) : null;
		return {
			text: join(
				d.state === 'secure' ? t('protégé') : d.state,
				d.stats?.[0] && `${d.stats[0].value} ${d.stats[0].label}`
			),
			short:
				pct !== null ? t('{n} % bloquées', { n: pct }) : d.state === 'secure' ? t('protégé') : '',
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
				: t('rien à venir'),
			short: `${(d.items ?? []).length}`
		};
	},
	releases: (d) => {
		const n = (d.days ?? []).reduce(
			(/** @type {number} */ sum, /** @type {any} */ day) => sum + (day.items?.length ?? 0),
			0
		);
		return {
			text: t({ one: '{n} sortie sur 14 jours', other: '{n} sorties sur 14 jours' }, { n }),
			short: `${n}`
		};
	},
	downloads: (d) => ({
		text: join(
			num(d.activeCount) !== null &&
				t({ one: '{n} actif', other: '{n} actifs' }, { n: d.activeCount }),
			d.stalledCount ? t({ one: '{n} bloqué', other: '{n} bloqués' }, { n: d.stalledCount }) : null,
			num(d.down) !== null && `↓ ${rate(d.down)}`
		),
		short: d.stalledCount
			? t({ one: '{n} bloqué', other: '{n} bloqués' }, { n: d.stalledCount })
			: rate(d.down),
		level: d.stalledCount ? 'warn' : undefined
	}),
	requests: (d) => ({
		text: join(
			num(d.counts?.pending) !== null && t('{n} en attente', { n: d.counts.pending }),
			num(d.counts?.processing) !== null && t('{n} en cours', { n: d.counts.processing })
		),
		short:
			num(d.counts?.pending) !== null ? t('{n} en attente', { n: count(d.counts.pending) }) : '',
		idle: !d.counts?.pending
	}),
	updates: (d) => {
		const n = (d.updates ?? []).length;
		return {
			text: n
				? t({ one: '{n} mise à jour disponible', other: '{n} mises à jour disponibles' }, { n })
				: t('tout est à jour'),
			short: n ? t('{n} à faire', { n }) : t('à jour')
		};
	},
	containers: (d) => ({
		text: join(
			num(d.running) !== null && t('{up} / {total} en marche', { up: d.running, total: d.total }),
			d.failing ? t('{n} en défaut', { n: d.failing }) : null
		),
		short: num(d.running) !== null ? `${d.running}/${d.total}` : '',
		level: d.failing ? 'warn' : undefined
	}),
	backups: (d) => ({
		text: join(
			d.failed ? t('{n} en échec', { n: d.failed }) : null,
			d.late ? t('{n} en retard', { n: d.late }) : null,
			!d.failed && !d.late && num(d.total) !== null && t('{n} à jour', { n: d.total })
		),
		short:
			num(d.total) !== null ? `${d.total - (d.failed ?? 0) - (d.late ?? 0)}/${d.total} OK` : '',
		level: d.failed ? 'down' : d.late ? 'warn' : undefined
	}),
	indexers: (d) => ({
		text: join(
			num(d.enabled) !== null &&
				t('{up} / {total} actifs', { up: d.enabled - (d.failing ?? 0), total: d.enabled }),
			d.failing ? t('{n} en échec', { n: d.failing }) : null
		),
		short: num(d.enabled) !== null ? `${d.enabled - (d.failing ?? 0)}/${d.enabled}` : '',
		// Un échec passager se lit sur la carte ; seul celui qui dure fait monter la sonde.
		level: (d.rows ?? []).some((/** @type {any} */ r) => r.lasting) ? 'warn' : undefined
	}),
	certificates: (d) => {
		const next = (d.rows ?? []).find((/** @type {any} */ r) => num(r.days) !== null);
		return {
			text: join(
				d.expired ? t({ one: '{n} expiré', other: '{n} expirés' }, { n: d.expired }) : null,
				d.soon
					? t({ one: '{n} expire bientôt', other: '{n} expirent bientôt' }, { n: d.soon })
					: null,
				next && t('prochain dans {days} j', { days: next.days })
			),
			short:
				num(d.total) !== null
					? t('{ok}/{total} valides', {
							ok: d.total - (d.expired ?? 0) - (d.soon ?? 0),
							total: d.total
						})
					: next
						? t('{days} j', { days: next.days })
						: '',
			level: d.expired ? 'down' : d.soon ? 'warn' : undefined
		};
	},
	uptime: (d) => ({
		text: join(
			num(d.up) !== null && t('{up} / {total} en ligne', { up: d.up, total: d.total }),
			d.down ? t('{n} en panne', { n: d.down }) : null
		),
		short: num(d.up) !== null ? `${d.up}/${d.total}` : '',
		level: d.down ? 'warn' : undefined
	}),
	remote: (d) => ({
		text: join(
			num(d.online) !== null && t('{up} / {total} en ligne', { up: d.online, total: d.total }),
			d.expiring
				? t(
						{ one: '{n} clé expire bientôt', other: '{n} clés expirent bientôt' },
						{ n: d.expiring }
					)
				: null
		),
		short: num(d.online) !== null ? `${d.online}/${d.total}` : '',
		level: d.expiring ? 'warn' : undefined
	}),
	security: (d) => {
		const n = num(d.total) ?? (d.rows ?? d.bans ?? []).length;
		return {
			text: t({ one: '{n} adresse bannie', other: '{n} adresses bannies' }, { n }),
			short: `${n}`
		};
	},
	ai: (d) =>
		num(d.used) === null || !d.budget
			? { text: '', short: '' }
			: {
					text: t('{used} / {budget} jetons', { used: fmt(d.used), budget: fmt(d.budget) }),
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
	frame: () => ({ text: t('page web'), short: '' }),
	notes: (d) => {
		const open = (String(d.text ?? d.content ?? '').match(/^\s*[-*] \[ \]/gm) ?? []).length;
		return {
			text: open
				? t({ one: '{n} tâche à faire', other: '{n} tâches à faire' }, { n: open })
				: t('notes'),
			short: open ? `${open}` : ''
		};
	},
	ups: (d) => {
		const [ups] = d.ups ?? [];
		if (!ups) return { text: '', short: '' };
		const battery = ups.state === 'battery' || ups.state === 'low';
		return {
			text: join(
				battery ? t('sur batterie') : ups.state === 'line' ? t('secteur') : ups.state,
				num(ups.charge) !== null && `${ups.charge} %`,
				num(ups.power) !== null && `${Math.round(ups.power)} W`
			),
			short: [
				num(ups.charge) !== null && `${ups.charge} %`,
				battery ? t('batterie') : ups.state === 'line' ? t('secteur') : null
			]
				.filter(Boolean)
				.join(' '),
			ratio: part(ups.charge),
			tone: 'good',
			level: battery ? 'down' : undefined,
			...(battery ? { critical: true } : {})
		};
	},
	ticker: (d) => {
		const n = (d.items ?? []).length;
		return {
			text: n ? t({ one: '{n} info', other: '{n} infos' }, { n }) : '',
			short: n ? `${n}` : ''
		};
	},
	weather: (d) => ({
		text: join(num(d.temp) !== null && `${Math.round(d.temp)} °C`, d.label, d.place),
		short: num(d.temp) !== null ? `${Math.round(d.temp)} °C` : ''
	}),
	facts: (d) => {
		const n = d.items?.length ?? 0;
		return {
			text: n ? t({ one: '{n} anecdote', other: '{n} anecdotes' }, { n }) : '',
			short: n ? `${n}` : ''
		};
	},
	gallery: (d) => {
		const n = d.images?.length ?? 0;
		return {
			text: n ? t({ one: '{n} image', other: '{n} images' }, { n }) : '',
			short: n ? `${n}` : ''
		};
	},
	links: (d) => {
		const n = (d.groups ?? []).reduce(
			(/** @type {number} */ sum, /** @type {any} */ g) => sum + (g.items?.length ?? 0),
			0
		);
		return {
			text: n ? t({ one: '{n} lien', other: '{n} liens' }, { n }) : '',
			short: n ? `${n}` : ''
		};
	},
	speed: (d) => {
		const [first] = d.targets ?? [];
		const ms = num(first?.now?.ms);
		const loss = num(first?.now?.loss);
		return {
			text: join(
				ms !== null && `${first.name} ${ms} ms`,
				loss ? t('{n} % de pertes', { n: loss }) : null
			),
			short: ms !== null ? `${ms} ms` : '',
			level: loss && loss >= 100 ? 'down' : loss && loss >= 5 ? 'warn' : undefined
		};
	},
	home: (d) => {
		const s = d.summary ?? {};
		return {
			text: join(
				num(s.lights?.count) !== null &&
					t({ one: '{n} lumière', other: '{n} lumières' }, { n: s.lights.count }),
				num(s.open?.count) !== null &&
					(s.open.count
						? t({ one: '{n} ouverture', other: '{n} ouvertures' }, { n: s.open.count })
						: t('tout fermé')),
				num(s.people?.count) !== null &&
					t('{present} / {total} présents', { present: s.people.count, total: s.people.total })
			),
			short:
				num(s.lights?.count) === null
					? ''
					: s.lights.count
						? t({ one: '{n} allumée', other: '{n} allumées' }, { n: s.lights.count })
						: t('tout éteint')
		};
	},
	router: (d) => ({
		text: join(
			d.state === 'up' ? `↓ ${bitrate(d.down)}` : t('ligne coupée'),
			num(d.devices?.online) !== null &&
				t({ one: '{n} appareil', other: '{n} appareils' }, { n: d.devices.online })
		),
		short: d.state === 'up' ? bitrate(d.down) : t('COUPÉE'),
		level: d.state && d.state !== 'up' ? 'down' : undefined
	}),
	switch: (d) => {
		const s = d.summary ?? {};
		const down = (d.ports ?? []).find((/** @type {any} */ p) => p.state === 'down' && p.watched);
		const totalBits = (num(s.rx) ?? 0) * 8 + (num(s.tx) ?? 0) * 8;
		return {
			text: join(
				num(s.up) !== null && num(s.total) !== null && `${s.up}/${s.total} UP`,
				down && t('{port} tombé', { port: down.name }),
				!down && s.errors
					? t({ one: '{n} port en erreur', other: '{n} ports en erreur' }, { n: s.errors })
					: null,
				totalBits > 0 && bitrate(totalBits)
			),
			short: down
				? t('{port} tombé', { port: down.name })
				: num(s.up) !== null && num(s.total) !== null
					? `${s.up}/${s.total}`
					: '',
			level: s.watchedDown > 0 ? 'down' : s.errors > 0 ? 'warn' : undefined
		};
	},
	printer3d: (d) => {
		const printers = d.printers ?? [];
		const printing = printers.filter((/** @type {any} */ p) => p.state === 'printing');
		const errs = printers.filter(
			(/** @type {any} */ p) => p.state === 'error' || p.online === false
		).length;
		const lead = printing[0];
		return {
			level: errs > 0 ? 'warn' : undefined,
			idle: printing.length === 0 && errs === 0,
			text: join(
				lead && `${lead.name} ${num(lead.progress) !== null ? `${lead.progress}%` : ''}`.trim(),
				errs > 0 && t('{n} en erreur', { n: errs }),
				!lead && !errs && `${printers.length} ${t('PRÊTE').toLowerCase()}`
			),
			short:
				lead && num(lead.progress) !== null
					? `${lead.progress}%`
					: errs > 0
						? t('{n} en erreur', { n: errs })
						: `${printers.length}`,
			ratio: lead && num(lead.progress) !== null ? part(lead.progress) : undefined,
			tone: 'neutral'
		};
	},
	kvm: (d) => {
		const online = num(d.online) ?? 0;
		const total = num(d.total) ?? (d.kvms ?? []).length;
		const down = Math.max(0, total - online);
		return {
			level: down > 0 ? 'warn' : undefined,
			text: total ? `${online}/${total} ${t('en ligne')}` : '',
			short: total ? `${online}/${total}` : ''
		};
	},
	sync: (d) => {
		const errs = num(d.errorCount) ?? 0;
		const syncing = num(d.syncingCount) ?? 0;
		const folders = (d.folders ?? []).length;
		const s3 = (d.s3 ?? []).length;
		return {
			level: errs > 0 ? 'warn' : undefined,
			text: join(
				errs > 0 && t('{n} erreur(s)', { n: errs }),
				syncing > 0 && `${syncing} sync`,
				folders > 0 && `${folders} ${t('dossiers')}`,
				s3 > 0 && `${s3} S3`
			),
			short: errs > 0 ? t('{n} err.', { n: errs }) : folders ? `${folders}` : s3 ? `${s3} S3` : ''
		};
	},
	automations: (d) => {
		const fails = num(d.failures24h) ?? 0;
		const total = num(d.total) ?? (d.runs ?? []).length;
		const running = num(d.runningCount) ?? 0;
		return {
			level: fails > 0 ? 'warn' : undefined,
			text: join(
				fails > 0 && t('{n} échec(s)', { n: fails }),
				running > 0 && `${running} ${t('EN COURS').toLowerCase()}`,
				`${total} ${t('flux')}`
			),
			short: fails > 0 ? t('{n} échec(s)', { n: fails }) : running > 0 ? `${running}` : `${total}`
		};
	},
	git: (d) => {
		const repos = Array.isArray(d.repos) ? d.repos : [];
		const fails =
			num(d.summary?.failCount) ??
			repos.filter((/** @type {any} */ r) => r.mainCi === 'fail').length;
		const reviews = num(d.summary?.reviewCount) ?? 0;
		const conflicts = num(d.summary?.conflictCount) ?? 0;
		const total = num(d.summary?.total) ?? repos.length;
		return {
			level: fails > 0 ? 'down' : conflicts > 0 || reviews > 0 ? 'warn' : undefined,
			text: join(
				fails > 0 && t({ one: '{n} échec', other: '{n} échecs' }, { n: fails }),
				conflicts > 0 && t({ one: '{n} conflit', other: '{n} conflits' }, { n: conflicts }),
				reviews > 0 && t('{n} à relire', { n: reviews }),
				total > 0 && t({ one: '{n} dépôt', other: '{n} dépôts' }, { n: total })
			),
			short:
				fails > 0
					? t({ one: '{n} échec', other: '{n} échecs' }, { n: fails })
					: reviews > 0
						? t('{n} à relire', { n: reviews })
						: total > 0
							? `${total}`
							: ''
		};
	}
};

/**
 * @param {string} type
 * @param {{ data?: any, status?: string, severity?: import('#lib/sources/common.js').Severity } | null | undefined} widget Ce que la carte reçoit.
 * @param {import('#lib/sources/common.js').Severity | null} [severity] Gravité de la source (`info` ne remonte pas en alerte dans le POULS).
 * @returns {Summary}
 */
export function summaryOf(type, widget, severity) {
	const status = widget?.status ?? 'loading';
	const sev = severity ?? widget?.severity;
	if (status === 'loading') return { level: 'loading', text: '', short: '' };
	if (!widget?.data) {
		if (sev === 'info') return { level: 'ok', text: t('hors ligne'), short: '—', muted: true };
		if (sev === 'warning') return { level: 'warn', text: t('hors ligne'), short: '—' };
		return { level: 'down', text: t('hors ligne'), short: '—' };
	}
	/** @type {{ text: string, short: string, level?: Level } & Extra} */
	let said = { text: '', short: '' };
	try {
		said = SAYS[type]?.(widget.data) ?? said;
	} catch {
		// Une forme de données inattendue : l'étiquette garde son nom et son état, sans phrase.
	}
	const rank = { ok: 0, loading: 0, warn: 1, down: 2 };
	const from = /** @type {Level} */ (status === 'warn' || status === 'down' ? status : 'ok');
	const rawLevel = said.level && rank[said.level] > rank[from] ? said.level : from;
	// Ce qui est critique par nature (quorum perdu, disque/volume en défaut, batterie) reste rouge quelle que soit la source.
	const level = said.critical
		? 'down'
		: sev === 'info' && (rawLevel === 'down' || rawLevel === 'warn')
			? 'ok'
			: sev === 'warning' && rawLevel === 'down'
				? 'warn'
				: rawLevel;
	const { ratio, tone, bars, idle } = said;
	/** @type {Summary} */
	const summary = { level, text: said.text ?? '', short: said.short ?? '' };
	if (!said.critical && sev === 'info' && (rawLevel === 'down' || rawLevel === 'warn')) {
		summary.muted = true;
	}
	// Les extras seulement s'ils disent quelque chose : un résumé sans jauge reste égal à lui-même.
	if (ratio !== undefined) Object.assign(summary, { ratio, tone: tone ?? 'use' });
	if (bars) summary.bars = bars;
	if (idle) summary.idle = true;
	return summary;
}

/** Les types qui savent se résumer. */
export const SUMMARY_TYPES = Object.keys(SAYS);
