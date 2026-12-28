import { t } from '#lib/i18n/t.js';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { maskSecrets } from '#lib/blackbox/logs.js';
import { secretValues } from '#lib/config/load.server.js';
import { HISTORY_DIR } from '#lib/history/recorder.server.js';
import { alertEvents } from '#lib/history/uptime.server.js';
import { addEntry, outcomeOf } from './journal.js';

/**
 * Le journal de l'assistant sur le disque, à côté de l'historique : lisible et effaçable depuis le chat. Les vrais
 * noms y sont gardés (chaque conversation a ses pseudonymes, le rappel repasse par le masque de la nouvelle), les
 * secrets jamais.
 */

const PATH = join(HISTORY_DIR, 'assistant.json');

/** @returns {import('./journal.js').JournalEntry[]} Les plus récentes d'abord. */
export function readJournal() {
	try {
		const entries = JSON.parse(readFileSync(PATH, 'utf8'));
		// Un fichier retouché à la main ne doit pas faire tomber le chat.
		return Array.isArray(entries)
			? entries.filter((one) => typeof one?.id === 'string' && Array.isArray(one.services))
			: [];
	} catch {
		return [];
	}
}

/**
 * Les lignes, avec ce que leur panne est devenue depuis : relu à chaque fois, jamais écrit.
 * @param {import('./journal.js').JournalEntry[]} entries
 */
export function withOutcomes(entries) {
	if (!entries.some((entry) => entry.incident)) return entries;
	const events = alertEvents();
	return entries.map((entry) =>
		entry.incident ? { ...entry, outcome: outcomeOf(entry.incident, events, entry.at) } : entry
	);
}

/** @param {import('./journal.js').JournalEntry[]} entries @returns {boolean} Écrit ou non. */
function save(entries) {
	try {
		mkdirSync(HISTORY_DIR, { recursive: true });
		writeFileSync(`${PATH}.tmp`, JSON.stringify(entries));
		renameSync(`${PATH}.tmp`, PATH);
		return true;
	} catch (error) {
		console.error(
			t('[assistant] journal : écriture impossible dans {HISTORY_DIR} ({error})', {
				HISTORY_DIR,
				error: error instanceof Error ? error.message : error
			})
		);
		return false;
	}
}

/** La ligne d'une conversation, à la place de la précédente. @param {import('./journal.js').JournalEntry} entry */
export function noteJournal(entry) {
	const secrets = secretValues();
	/** @param {string} text */
	const masked = (text) => maskSecrets(text, secrets);
	save(
		addEntry(readJournal(), {
			...entry,
			subject: masked(entry.subject),
			services: entry.services.map(masked),
			text: masked(entry.text)
		})
	);
}

/** Efface une ligne, ou tout le journal (`null`). @param {string | null} id @returns {boolean} Fait ou non. */
export const eraseJournal = (id) => save(id ? readJournal().filter((one) => one.id !== id) : []);
