/**
 * Le diagnostic automatique (`assistant.diagnose`) : une panne critique encore ouverte au bout de 10 minutes, la
 * racine (les tuiles tombées avec elle n'ont pas de capture à elles), reçoit un seul appel au modèle de
 * l'assistant. Une fois par capture, même si l'appel échoue, et 3 par jour au plus, à l'heure du serveur.
 * `diagnose.server.js` relève, appelle et envoie.
 */

export const DIAGNOSE_AFTER_MS = 10 * 60_000;
export const DIAGNOSES_PER_DAY = 3;

/**
 * Les captures à diagnostiquer maintenant, les plus anciennes d'abord.
 * @param {import('#lib/blackbox/blackbox.js').Entry[]} entries L'index de la boîte noire.
 * @param {number} now
 * @param {Set<string>} [muted] Les alertes en sourdine : elles se taisent, leur diagnostic aussi.
 */
export function dueDiagnoses(entries, now, muted = new Set()) {
	const today = new Date(now).setHours(0, 0, 0, 0);
	const left = DIAGNOSES_PER_DAY - entries.filter((entry) => (entry.diag ?? 0) >= today).length;
	if (left <= 0) return [];
	return entries
		.filter(
			(entry) =>
				entry.severity === 'critical' &&
				entry.file &&
				!entry.closed &&
				!entry.end &&
				!entry.diag &&
				!muted.has(entry.key) &&
				now - entry.t >= DIAGNOSE_AFTER_MS
		)
		.sort((a, b) => a.t - b.t)
		.slice(0, left);
}
