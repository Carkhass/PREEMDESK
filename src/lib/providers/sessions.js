/**
 * Sessions ouvertes auprès des services qui en demandent une (Pi-hole, qBittorrent). Elles vivent
 * au niveau du processus, pas dans un adaptateur : la config se recharge, chaque carte qui nomme ses
 * sources a ses propres adaptateurs, le rechargement à chaud recrée les modules. Sans ce partage,
 * chaque copie ouvrait sa session, et Pi-hole, qui en limite le nombre (16 par défaut), finissait
 * par refuser tout le monde.
 */

/** @type {Map<string, { promise: Promise<any> }>} */
const sessions = /** @type {any} */ (globalThis).__preemdeskSessions ?? new Map();
/** @type {any} */ (globalThis).__preemdeskSessions = sessions;

/**
 * Une session par service et par identifiants, ouverte une seule fois même quand plusieurs
 * demandes arrivent ensemble.
 * @template T
 * @param {string} key Le service, son adresse et ses identifiants : changer de mot de passe ouvre une
 *   autre session. Reste en mémoire, jamais écrit ni journalisé.
 * @param {() => Promise<T>} open
 */
export function sharedSession(key, open) {
	return {
		/** @returns {Promise<T>} */
		get() {
			let entry = sessions.get(key);
			if (!entry) {
				const own = { promise: open() };
				// Une connexion ratée ne reste pas en mémoire : la prochaine demande réessaie.
				own.promise.catch(() => {
					if (sessions.get(key) === own) sessions.delete(key);
				});
				sessions.set(key, own);
				entry = own;
			}
			return entry.promise;
		},
		/**
		 * Le service a refusé cette session : la suivante sera neuve. Si une autre demande l'a déjà
		 * remplacée, on garde la nouvelle plutôt que d'en ouvrir une troisième.
		 * @param {T} stale
		 */
		async expire(stale) {
			const entry = sessions.get(key);
			if (!entry) return;
			const current = await entry.promise.catch(() => undefined);
			if (current === stale && sessions.get(key) === entry) sessions.delete(key);
		}
	};
}

/** Pour les tests : oublie toutes les sessions. */
export function forgetSessions() {
	sessions.clear();
}
