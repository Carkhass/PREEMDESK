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
		'frame.minimize': 'RÉDUIRE',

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
		'alert.node.metric': 'Nœud : alerte {label}',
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
		'alert.switch.portDown': 'Switch {name} : port {port} tombé',
		'alert.switch.portErrors': 'Switch {name} : erreurs sur {port}',
		'alert.switch.poeFault': 'Switch {name} : défaut PoE sur {port}',
		'alert.remote.expired': 'Clé de {name} expirée',
		'alert.remote.soon': 'Clé de {name} : {days} j avant expiration',
		'alert.remote.meta':
			'{source} · l’appareil sera déconnecté à expiration ; renouvelle la clé ou désactive l’expiration',

		'log.ping.downAtStart': '[ping] {name} ne répond pas',
		'log.ping.down': '[ping] {name} ne répond plus',
		'log.ping.slow': '[ping] {name} répond mal · {meta}',
		'log.ping.up': '[ping] {name} de nouveau en ligne',
		'log.ping.summary': {
			one: '[ping] {n} service en ligne sur {total}',
			other: '[ping] {n} services en ligne sur {total}'
		},
		'log.plex.watch': '[plex] {user} regarde {title}',
		'log.plex.end': '[plex] fin de {title}',
		'log.torrents.stuck': {
			one: '[{tag}] {n} téléchargement bloqué',
			other: '[{tag}] {n} téléchargements bloqués'
		},
		'log.torrents.clear': '[{tag}] plus aucun téléchargement bloqué',
		'log.torrents.summary': {
			one: '[{tag}] {n} téléchargement · {downloading} en cours',
			other: '[{tag}] {n} téléchargements · {downloading} en cours'
		},
		'log.container.ok': '[{tag}] {name} est de nouveau opérationnel',
		'log.containers.summary': {
			one: '[{tag}] {n} conteneur actif sur {total}',
			other: '[{tag}] {n} conteneurs actifs sur {total}'
		},
		'log.network.failed': '[réseau] {name} en défaut · {meta}',
		'log.network.ok': '[réseau] {name} rétabli',
		'log.admin.opened': '[admin] mode admin ouvert',
		'log.admin.closed': '[admin] mode admin refermé',
		'log.admin.refused': '[admin] mode admin refusé : mot de passe incorrect',
		'log.atx.sent': '[admin] ATX {action} envoyé à {name}',
		'log.atx.failed': '[admin] ATX {action} vers {name} en échec · {reason}',
		'log.wake.sent': '[admin] réveil envoyé à {name}',
		'log.wake.failed': '[admin] réveil de {name} impossible · {code}',
		'log.wake.allowed': '[admin] {name} peut être réveillé',
		'log.wake.removed': '[admin] {name} ne peut plus être réveillé',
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
		'notify.see': 'Voir {link}',

		'settings.outside.intro':
			'Cette page gère tes clés d’API et n’est accessible que depuis ton réseau local. Depuis l’extérieur, Preemdesk passe en lecture seule.',
		'settings.setup.intro':
			'Définis ton mot de passe administrateur : il protège ces réglages et est demandé à chaque déverrouillage du terminal. Le code de premier lancement se trouve dans les logs du conteneur (docker logs preemdesk, ou dans Portainer), sur la ligne « premier lancement ». Seule son empreinte (hash) est enregistrée dans .env.',
		'settings.admin.password.intro':
			'Il protège ces réglages et est demandé à chaque déverrouillage du terminal. Le modifier ferme les autres sessions et verrouille le terminal.',
		'settings.mcp.intro':
			'Connecte ton agent IA local à Preemdesk via MCP (lecture seule, réseau local uniquement, protégé par jeton). Compatible avec tout client MCP HTTP acceptant un en-tête d’autorisation (Claude Code, Gemini CLI, VS Code, Cursor…). Les applications web (claude.ai, ChatGPT, Gemini) ne peuvent pas s’y connecter car elles appellent depuis leurs serveurs.',
		'settings.sources.intro':
			'Le fichier YAML reste la source de vérité : tes modifications y sont écrites tout en conservant tes commentaires. Les clés secrètes sont enregistrées dans .env et ne sont jamais renvoyées au navigateur.',
		'settings.notify.empty':
			'Aucune destination configurée. Les alertes peuvent être envoyées vers Discord, Telegram, Slack, Matrix, Apprise, ntfy, Gotify, Pushover ou un webhook, même page fermée.',
		'settings.homepage.intro':
			'Colle le contenu de tes fichiers Homepage (dossier config/) ou importe-les. Aucune modification n’est enregistrée avant de cliquer sur IMPORTER. Les clés sont placées dans .env.',
		'settings.yaml.intro':
			'Le fichier complet, commentaires compris. Chaque modification est vérifiée par le serveur et rien n’est enregistré tant qu’une ligne est en erreur. Les clés restent dans .env : ici, seules leurs références ${…} apparaissent. Survole une clé pour voir son aide ; Ctrl+Espace propose les clés et valeurs possibles ; Ctrl+S enregistre ; Échap puis Tab quitte l’éditeur.',
		'settings.yaml.blocked':
			'Le fichier contient des clés écrites en clair : il ne sera pas affiché ici tant qu’elles y restent. Ressaisis chacune dans l’onglet API pour l’enregistrer dans .env.',
		'settings.backups.intro':
			'Avant chaque modification, la version actuelle est sauvegardée (les 20 dernières, plus une par jour sur 14 jours). Les sauvegardes nommées sont conservées jusqu’à ce que tu les supprimes. .env n’est jamais sauvegardé : les clés restent des références ${…}.',
		'onboarding.lang.hint':
			'Tu préfères l’anglais ? Change la langue à tout moment dans Réglages › Langue (FR / EN).'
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
		'alert.switch.portDown': 'Switch {name}: port {port} down',
		'alert.switch.portErrors': 'Switch {name}: errors on {port}',
		'alert.switch.poeFault': 'Switch {name}: PoE fault on {port}',
		'alert.remote.expired': 'Key of {name} expired',
		'alert.remote.soon': 'Key of {name}: {days} d before expiry',
		'alert.remote.meta':
			'{source} · the device will disconnect on expiry; renew the key or disable expiry',

		'log.ping.downAtStart': '[ping] {name} is not responding',
		'log.ping.down': '[ping] {name} stopped responding',
		'log.ping.slow': '[ping] {name} is responding poorly · {meta}',
		'log.ping.up': '[ping] {name} back online',
		'log.ping.summary': '[ping] {n} of {total} services online',
		'log.plex.watch': '[plex] {user} is watching {title}',
		'log.plex.end': '[plex] {title} ended',
		'log.torrents.stuck': {
			one: '[{tag}] {n} download stalled',
			other: '[{tag}] {n} downloads stalled'
		},
		'log.torrents.clear': '[{tag}] no stalled download left',
		'log.torrents.summary': {
			one: '[{tag}] {n} download · {downloading} downloading',
			other: '[{tag}] {n} downloads · {downloading} downloading'
		},
		'log.container.ok': '[{tag}] {name} is healthy again',
		'log.containers.summary': '[{tag}] {n} of {total} containers running',
		'log.network.failed': '[network] {name} failing · {meta}',
		'log.network.ok': '[network] {name} restored',
		'log.admin.opened': '[admin] admin mode opened',
		'log.admin.closed': '[admin] admin mode closed',
		'log.admin.refused': '[admin] admin mode refused: wrong password',
		'log.atx.sent': '[admin] ATX {action} sent to {name}',
		'log.atx.failed': '[admin] ATX {action} to {name} failed · {reason}',
		'log.wake.sent': '[admin] wake-up sent to {name}',
		'log.wake.failed': '[admin] could not wake {name} · {code}',
		'log.wake.allowed': '[admin] {name} can now be woken up',
		'log.wake.removed': '[admin] {name} can no longer be woken up',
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
		'notify.see': 'See {link}',

		'settings.outside.intro':
			'This page manages your API keys and is only accessible from your local network. From outside, Preemdesk switches to read-only mode.',
		'settings.setup.intro':
			'Set your admin password: it protects these settings and is required each time you unlock the terminal. The first-run code is in the container logs (docker logs preemdesk, or in Portainer), on the “first run” line. Only its hash is stored in .env.',
		'settings.admin.password.intro':
			'It protects these settings and is required each time you unlock the terminal. Changing it signs out other sessions and locks the terminal.',
		'settings.mcp.intro':
			'Connect your local AI agent to Preemdesk via MCP (read-only, local network only, token-protected). Works with any HTTP MCP client supporting an authorisation header (Claude Code, Gemini CLI, VS Code, Cursor…). Web apps (claude.ai, ChatGPT, Gemini) cannot connect because they call from their own servers.',
		'settings.sources.intro':
			'The YAML file remains the single source of truth: your changes are written there while preserving comments. Secret keys are saved in .env and never sent back to the browser.',
		'settings.notify.empty':
			'No destination configured yet. Alerts can be sent to Discord, Telegram, Slack, Matrix, Apprise, ntfy, Gotify, Pushover, or a webhook, even when the page is closed.',
		'settings.homepage.intro':
			'Paste the contents of your Homepage files (config/ folder) or load them. Nothing is saved until you click IMPORT. API keys are placed in .env.',
		'settings.yaml.intro':
			'The full configuration file, comments included. Every edit is validated by the server and nothing is saved while errors remain. Secrets stay in .env: only ${…} references appear here. Hover a key for help; Ctrl+Space suggests keys and values; Ctrl+S saves; Escape then Tab leaves the editor.',
		'settings.yaml.blocked':
			'The file contains plaintext secrets: it will not be displayed here while they remain. Re-enter each one in the API tab to store it in .env.',
		'settings.backups.intro':
			'Before every write, the current version is backed up (the last 20, plus one per day for 14 days). Named backups are kept until you delete them. .env is never backed up: keys stay as ${…} references.'
	}
};
