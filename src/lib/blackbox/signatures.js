import { t } from '#lib/i18n/t.js';

/**
 * Les pannes qu'on reconnaît sans IA : à l'état du conteneur, ou à une ligne de son journal. La première de
 * la liste qui convient l'emporte : les plus précises d'abord. Une capture ne garde que l'identifiant et la
 * ligne citée ; les mots restent ici.
 *
 * @typedef {{ exit?: number | null, oom?: boolean, restarts?: number, running?: boolean }} Facts
 * @typedef {{ id: string, name: string, check: string[], cmd: string, state?: (facts: Facts) => boolean, line?: RegExp }} Signature
 *   `cmd` : une commande de lecture, `{name}` remplacé par le conteneur.
 */

/** @type {Signature[]} */
export const SIGNATURES = [
	{
		id: 'vpn-auth',
		name: 'Identifiants VPN refusés',
		line: /AUTH_FAILED|credentials might be wrong|peer authentication failed/i,
		check: [
			'Le mot de passe ou la clé du fournisseur a changé, ou l’abonnement est fini.',
			'Après une mise à jour : lire les notes de version, une variable a pu changer de nom.'
		],
		cmd: 'docker logs --tail 50 {name}'
	},
	{
		id: 'oom',
		name: 'Tué par manque de mémoire',
		state: ({ oom }) => oom === true,
		check: [
			'La mémoire de l’hôte ou la limite du conteneur est trop juste.',
			'Regarder la courbe de RAM avant la chute.'
		],
		cmd: 'docker stats --no-stream {name}'
	},
	{
		id: 'disk-full',
		name: 'Disque plein',
		line: /no space left on device|ENOSPC|disk quota exceeded|database or disk is full/i,
		check: [
			'Un volume ou le disque de Docker est plein.',
			'Les images et journaux inutilisés pèsent vite.'
		],
		cmd: 'df -h && docker system df'
	},
	{
		id: 'read-only',
		name: 'Disque passé en lecture seule',
		line: /read-only file system|EROFS/i,
		check: [
			'Le système de fichiers s’est protégé d’une erreur : vérifier le disque et le journal du noyau.'
		],
		cmd: 'dmesg --level=err,warn | tail -30'
	},
	{
		id: 'stale-mount',
		name: 'Partage réseau perdu',
		line: /stale (?:nfs )?file handle|ESTALE|transport endpoint is not connected|host is down/i,
		check: ['Le montage NFS ou SMB ne répond plus : le serveur a redémarré, ou l’export a changé.'],
		cmd: 'mount -t nfs,nfs4,cifs'
	},
	{
		id: 'io-error',
		name: 'Erreur d’entrée-sortie',
		line: /input\/output error|\bEIO\b|I\/O error/i,
		check: [
			'Un partage réseau dont le serveur ne répond plus (NAS éteint, montage NFS « soft »).',
			'Sinon un disque qui lâche : lire le journal du noyau et l’état SMART.'
		],
		cmd: 'mount -t nfs,nfs4,cifs; dmesg --level=err,warn | tail -30'
	},
	{
		id: 'port-taken',
		name: 'Port déjà pris',
		line: /address already in use|EADDRINUSE|port is already allocated/i,
		check: ['Un autre programme écoute sur ce port.'],
		cmd: 'ss -ltnp'
	},
	{
		id: 'db-corrupt',
		name: 'Base de données abîmée',
		line: /database disk image is malformed|file is not a database|invalid page in block/i,
		check: ['Restaurer la dernière sauvegarde saine, ou réparer la base conteneur arrêté.'],
		cmd: 'docker logs --tail 80 {name}'
	},
	{
		id: 'db-locked',
		name: 'Base de données verrouillée',
		line: /database is locked|SQLITE_BUSY|could not obtain lock/i,
		check: ['Deux programmes ouvrent la même base, ou elle est sur un partage réseau.'],
		cmd: 'docker logs --tail 80 {name}'
	},
	{
		id: 'migration',
		name: 'Migration de base échouée',
		line: /migration (?:has )?fail|failed to (?:run )?migrat|database files are incompatible/i,
		check: [
			'La nouvelle version n’a pas su reprendre les données : revenir à l’image d’avant, lire ses notes.'
		],
		cmd: 'docker logs --tail 80 {name}'
	},
	{
		id: 'cert-expired',
		name: 'Certificat expiré ou refusé',
		line: /certificate (?:has )?expired|x509: certificate|CERT_HAS_EXPIRED|certificate verify failed|self[- ]signed certificate/i,
		check: ['Vérifier la date et l’autorité du certificat, et l’heure du système.'],
		cmd: 'date'
	},
	{
		id: 'dns',
		name: 'Nom introuvable (DNS)',
		line: /no such host|ENOTFOUND|EAI_AGAIN|name or service not known|temporary failure in name resolution|could not resolve|lookup .+ i\/o timeout|name does not resolve|server misbehaving|getaddrinfo.*(?:try again|\[Errno -[23]\])/i,
		check: ['Le serveur DNS ne répond pas, ou le conteneur n’est pas sur le bon réseau.'],
		cmd: 'docker inspect --format "{{json .NetworkSettings.Networks}}" {name}'
	},
	{
		id: 'auth',
		name: 'Accès refusé par un service',
		line: /unauthori[sz]ed|invalid (?:api[ _-]?key|credentials|token)|password authentication failed|authentication failed|access denied for user/i,
		check: ['Une clé ou un mot de passe a changé d’un côté seulement.'],
		cmd: 'docker logs --tail 50 {name}'
	},
	{
		id: 'permission',
		name: 'Droits refusés',
		line: /permission denied|EACCES|operation not permitted|EPERM/i,
		check: [
			'Le propriétaire d’un dossier monté ne correspond pas à l’utilisateur du conteneur (PUID, PGID).'
		],
		cmd: 'docker inspect --format "{{json .Mounts}}" {name}'
	},
	{
		id: 'files',
		name: 'Trop de fichiers ouverts',
		line: /too many open files|EMFILE|ENFILE/i,
		check: ['Relever la limite du conteneur ou celle de l’hôte (inotify).'],
		cmd: 'sysctl fs.inotify fs.file-nr'
	},
	{
		id: 'rate-limit',
		name: 'Trop de requêtes',
		line: /too many requests|rate limit(?:ed|ing)? exceeded|toomanyrequests/i,
		check: ['Un service extérieur freine les demandes : espacer les essais, ou s’identifier.'],
		cmd: 'docker logs --tail 50 {name}'
	},
	{
		id: 'arch',
		name: 'Image d’une autre architecture',
		line: /exec format error/i,
		check: ['L’image n’est pas faite pour ce processeur.'],
		cmd: 'docker inspect --format "{{.Config.Image}}" {name}'
	},
	{
		id: 'refused',
		name: 'Connexion refusée',
		line: /connection refused|ECONNREFUSED/i,
		check: ['Le service appelé n’écoute pas : il est arrêté, ou sur un autre port.'],
		cmd: 'docker ps --format "table {{.Names}}\\t{{.Status}}\\t{{.Ports}}"'
	},
	{
		id: 'segv',
		name: 'Plantage du programme',
		state: ({ exit, running }) => running === false && exit === 139,
		check: ['Erreur de segmentation : image, processeur ou mémoire en cause.'],
		cmd: 'docker logs --tail 80 {name}'
	},
	{
		id: 'not-found',
		name: 'Commande introuvable',
		state: ({ exit, running }) => running === false && (exit === 127 || exit === 126),
		check: ['Le point d’entrée n’existe pas ou n’est pas exécutable dans cette image.'],
		cmd: 'docker inspect --format "{{json .Config.Entrypoint}} {{json .Config.Cmd}}" {name}'
	},
	{
		id: 'killed',
		name: 'Arrêt forcé',
		state: ({ exit, running }) => running === false && exit === 137,
		check: ['Arrêté de force : à la main, par une mise à jour, ou faute de mémoire sur l’hôte.'],
		cmd: 'dmesg | grep -i "killed process" | tail'
	},
	{
		id: 'loop',
		name: 'Redémarre en boucle',
		state: ({ restarts, running }) => (restarts ?? 0) >= 3 && running === false,
		check: ['Le programme quitte dès son démarrage : lire les premières lignes de son journal.'],
		cmd: 'docker logs --tail 80 {name}'
	},
	{
		id: 'unclean',
		name: 'Arrêt brutal, données reprises',
		line: /was not properly shut down|not (?:been )?shut ?down cleanly|unclean shutdown/i,
		check: ['L’hôte ou le conteneur s’est arrêté d’un coup : coupure, redémarrage, sauvegarde.'],
		cmd: 'last -x shutdown reboot | head'
	},
	{
		id: 'stopped',
		name: 'Arrêté proprement',
		state: ({ exit, running }) => running === false && (exit === 0 || exit === 143),
		check: ['Quelqu’un ou quelque chose l’a arrêté : mise à jour, sauvegarde, pile redéployée.'],
		cmd: 'docker events --since 1h --until 0s --filter container={name}'
	}
];

const NEAR_MS = 15 * 60_000;

/**
 * La signature d'une panne, cherchée dans chaque conteneur, la racine d'abord.
 * @param {{ name: string, facts?: Facts | null, rows?: import('./logs.js').Row[] }[]} containers
 * @param {number} fall
 * @returns {{ id: string, container: string, line?: string } | null}
 */
export function signatureOf(containers, fall) {
	for (const { name, facts, rows = [] } of containers) {
		const near = rows.filter((row) => row.last > fall - NEAR_MS && row.t < fall + NEAR_MS);
		for (const { id, state, line } of SIGNATURES) {
			if (state && facts && state(facts)) return { id, container: name };
			const hit = line && near.find((row) => line.test(row.text));
			if (hit) return { id, container: name, line: hit.text };
		}
	}
	return null;
}

/** @param {{ id: string, container: string } | null | undefined} found */
export function describeSignature(found) {
	const known = found && SIGNATURES.find(({ id }) => id === found.id);
	if (!known) return null;
	const { name, check, cmd } = known;
	return {
		name: t(name),
		check: check.map((line) => t(line)),
		cmd: cmd.replaceAll('{name}', found.container)
	};
}
