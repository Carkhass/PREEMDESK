import { UI_EN } from './ui.en.js';

/**
 * Les textes du serveur (alertes, journal, notifications sortantes) et, par `ui.en.js`, ceux de l'interface. Une clé par texte, ses `{valeurs}`
 * entre accolades ; `{ one, other }` selon `n`. Le français fait foi : une clé qui manque ailleurs le
 * reprend. Les étiquettes du journal (`[terminal]`, `[frigate]`) ne se traduisent pas : `screenLines`
 * les reconnaît.
 * @type {Record<string, Record<string, import('./t.js').Message>>}
 */
export const MESSAGES = {
	fr: {
		'time.s': '{n} s',
		'time.min': '{n} min',
		'time.h': '{n} h',
		'time.d': '{n} j',

		'alert.stuck': {
			one: '{n} téléchargement bloqué depuis plus de {days} j',
			other: '{n} téléchargements bloqués depuis plus de {days} j'
		},
		'alert.stuck.short': { one: '{n} bloqué', other: '{n} bloqués' },
		'alert.containers': { one: '{n} conteneur en panne', other: '{n} conteneurs en panne' },
		'alert.down.short': '{n} en panne',
		'alert.failing.short': '{n} en échec',
		'alert.service.down': '{name} ne répond plus',
		'alert.service.slow': '{name} répond lentement',
		'alert.incident': {
			one: '{name} tombé, {n} service touché',
			other: '{name} tombé, {n} services touchés'
		},
		'alert.source.down': '{name} injoignable',
		'alert.source.down.meta': 'la source ne répond plus',
		'alert.source.apiToo': 'API injoignable aussi',
		'alert.source.flaky': 'répond par intermittence',
		'alert.volume.problem': 'Stockage {name} : {problem}',
		'alert.volume.full': 'Stockage {name} à {pct} %',
		'alert.node.metric': 'Nœud : alerte sur {label}',
		'alert.check.failed': '{name} en défaut',
		'alert.disk.failed': 'Disque {name} de {source} en défaut',
		'alert.ups.low': 'Onduleur {name} : batterie faible',
		'alert.ups.battery': 'Onduleur {name} sur batterie',
		'alert.ups.overload': 'Onduleur {name} en surcharge',
		'alert.ups.load': 'charge {n} %',
		'alert.ups.replace': 'Onduleur {name} : batterie à remplacer',
		'alert.latency.down': 'Coupure : {name} injoignable',
		'alert.latency.slow': 'Réseau dégradé vers {name}',
		'alert.latency.loss': 'pertes {n} %',
		'alert.speedtest.failed': 'Test de débit impossible',
		'alert.speedtest.drop': 'Débit en baisse',
		'alert.speedtest.drop.meta': '{last} Mb/s (médiane : {median} Mb/s)',
		'alert.home.above': '{reading}, au-dessus de {limit}',
		'alert.home.below': '{reading}, en dessous de {limit}',
		'alert.home.open': '{name} : {state} depuis {elapsed}',
		'alert.probes': ({ n, label }) =>
			`${n} sonde${n > 1 ? 's' : ''} ${/^[aeiouy]/i.test(label) ? `d'${label}` : `de ${label}`} en panne`,
		'alert.indexers': { one: '{n} indexeur en échec', other: '{n} indexeurs en échec' },
		'alert.backups': {
			one: '{n} sauvegarde en retard ou en échec',
			other: '{n} sauvegardes en retard ou en échec'
		},
		'alert.backups.task': 'Dernière sauvegarde en échec',
		'alert.backups.task.meta': 'tâche : {status}',
		'alert.cert.expired': 'Certificat de {host} expiré',
		'alert.cert.soon': 'Certificat de {host} : {days} j avant expiration',
		'alert.cert.issuer': 'émis par {issuer}, non renouvelé',
		'alert.cert.notRenewed': 'non renouvelé',
		'alert.router.going': '{name} : connexion Internet en cours de rétablissement',
		'alert.router.down': '{name} : connexion Internet coupée',
		'alert.remote.expired': 'Clé de {name} expirée',
		'alert.remote.soon': 'Clé de {name} : {days} j avant expiration',
		'alert.remote.meta':
			'{source} · l’appareil sera déconnecté à expiration ; renouvelle la clé ou désactive l’expiration',

		'log.ping.downAtStart': '[ping] {name} ne répond pas',
		'log.ping.down': '[ping] {name} ne répond plus',
		'log.ping.slow': '[ping] {name} répond mal · {meta}',
		'log.ping.up': '[ping] {name} de nouveau en ligne',
		'log.ping.summary': '[ping] {up} services en ligne sur {total}',
		'log.plex.watch': '[plex] {user} regarde {title}',
		'log.plex.end': '[plex] fin de {title}',
		'log.torrents.stuck': {
			one: '[qbittorrent] {n} téléchargement bloqué',
			other: '[qbittorrent] {n} téléchargements bloqués'
		},
		'log.torrents.clear': '[qbittorrent] plus aucun téléchargement bloqué',
		'log.torrents.summary': '[qbittorrent] {total} torrents · {downloading} en cours',
		'log.container.ok': '[{tag}] {name} est de nouveau opérationnel',
		'log.containers.summary': '[{tag}] {running} conteneurs actifs sur {total}',
		'log.network.failed': '[réseau] {name} en défaut · {meta}',
		'log.network.ok': '[réseau] {name} rétabli',
		'log.terminal.opened': '[terminal] session ouverte',
		'log.terminal.closed': '[terminal] session fermée',

		'notify.worse': ' (s’aggrave)',
		'notify.ongoing': ' (en cours depuis {elapsed})',
		'notify.resolved': '{title} : rétabli',
		'notify.resolvedAfter': '{title} : rétabli après {elapsed}',
		'notify.after': 'après {elapsed}',
		'notify.test.title': 'Preemdesk : essai',
		'notify.test.text':
			'Preemdesk : essai de notification. Si tu lis ceci, les alertes arriveront ici.',
		'notify.changes': 'Preemdesk : {n} changements',
		'notify.more': '+ {n} autres changements',
		'notify.see': 'Voir {link}'
	},
	en: {
		// L'interface : son texte français est la clé (ui.en.js).
		...UI_EN,
		'time.s': '{n} s',
		'time.min': '{n} min',
		'time.h': '{n} h',
		'time.d': '{n} d',

		'alert.stuck': {
			one: '{n} download stalled for over {days} d',
			other: '{n} downloads stalled for over {days} d'
		},
		'alert.stuck.short': '{n} stalled',
		'alert.containers': { one: '{n} container down', other: '{n} containers down' },
		'alert.down.short': '{n} down',
		'alert.failing.short': '{n} failing',
		'alert.service.down': '{name} is not responding',
		'alert.service.slow': '{name} is responding slowly',
		'alert.incident': {
			one: '{name} down, {n} service affected',
			other: '{name} down, {n} services affected'
		},
		'alert.source.down': '{name} unreachable',
		'alert.source.down.meta': 'the source is not responding',
		'alert.source.apiToo': 'API unreachable too',
		'alert.source.flaky': 'answers intermittently',
		'alert.volume.problem': 'Storage {name}: {problem}',
		'alert.volume.full': 'Storage {name} at {pct}%',
		'alert.node.metric': 'Node: {label} alert',
		'alert.check.failed': '{name} failing',
		'alert.disk.failed': 'Disk {name} on {source} failing',
		'alert.ups.low': 'UPS {name}: battery low',
		'alert.ups.battery': 'UPS {name} on battery',
		'alert.ups.overload': 'UPS {name} overloaded',
		'alert.ups.load': 'load {n}%',
		'alert.ups.replace': 'UPS {name}: replace battery',
		'alert.latency.down': 'Outage: {name} unreachable',
		'alert.latency.slow': 'Degraded network to {name}',
		'alert.latency.loss': 'loss {n}%',
		'alert.speedtest.failed': 'Speed test failed',
		'alert.speedtest.drop': 'Speed dropping',
		'alert.speedtest.drop.meta': '{last} Mb/s (median: {median} Mb/s)',
		'alert.home.above': '{reading}, above {limit}',
		'alert.home.below': '{reading}, below {limit}',
		'alert.home.open': '{name}: {state} for {elapsed}',
		'alert.probes': { one: '{n} {label} monitor down', other: '{n} {label} monitors down' },
		'alert.indexers': { one: '{n} indexer failing', other: '{n} indexers failing' },
		'alert.backups': {
			one: '{n} backup late or failed',
			other: '{n} backups late or failed'
		},
		'alert.backups.task': 'Last backup failed',
		'alert.backups.task.meta': 'task: {status}',
		'alert.cert.expired': 'Certificate for {host} expired',
		'alert.cert.soon': 'Certificate for {host}: {days} d before expiry',
		'alert.cert.issuer': 'issued by {issuer}, not renewed',
		'alert.cert.notRenewed': 'not renewed',
		'alert.router.going': '{name}: Internet connection coming back',
		'alert.router.down': '{name}: Internet connection down',
		'alert.remote.expired': 'Key of {name} expired',
		'alert.remote.soon': 'Key of {name}: {days} d before expiry',
		'alert.remote.meta':
			'{source} · the device will disconnect on expiry; renew the key or disable expiry',

		'log.ping.downAtStart': '[ping] {name} is not responding',
		'log.ping.down': '[ping] {name} stopped responding',
		'log.ping.slow': '[ping] {name} is responding poorly · {meta}',
		'log.ping.up': '[ping] {name} back online',
		'log.ping.summary': '[ping] {up} of {total} services online',
		'log.plex.watch': '[plex] {user} is watching {title}',
		'log.plex.end': '[plex] {title} ended',
		'log.torrents.stuck': {
			one: '[qbittorrent] {n} download stalled',
			other: '[qbittorrent] {n} downloads stalled'
		},
		'log.torrents.clear': '[qbittorrent] no stalled download left',
		'log.torrents.summary': '[qbittorrent] {total} torrents · {downloading} downloading',
		'log.container.ok': '[{tag}] {name} is healthy again',
		'log.containers.summary': '[{tag}] {running} of {total} containers running',
		'log.network.failed': '[network] {name} failing · {meta}',
		'log.network.ok': '[network] {name} restored',
		'log.terminal.opened': '[terminal] session opened',
		'log.terminal.closed': '[terminal] session closed',

		'notify.worse': ' (getting worse)',
		'notify.ongoing': ' (ongoing for {elapsed})',
		'notify.resolved': '{title}: resolved',
		'notify.resolvedAfter': '{title}: resolved after {elapsed}',
		'notify.after': 'after {elapsed}',
		'notify.test.title': 'Preemdesk: test',
		'notify.test.text':
			'Preemdesk: test notification. If you can read this, alerts will arrive here.',
		'notify.changes': 'Preemdesk: {n} changes',
		'notify.more': '+ {n} more changes',
		'notify.see': 'See {link}'
	}
};
