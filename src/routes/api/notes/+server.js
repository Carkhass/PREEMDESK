import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { checkWriteRequest, readLimitedBody } from '#lib/auth/guard.server.js';
import { getConfig } from '#lib/config/load.server.js';
import { MAX_NOTE_CHARS, noteFilesOf } from '#lib/notes.js';
import { forgetWidget } from '#lib/providers/index.server.js';
import { NoteConflict, notesDir, writeNote } from '#lib/providers/notes.server.js';

/** Un caractère UTF-8 pèse au plus 4 octets, plus l'enveloppe JSON. */
const MAX_BODY_BYTES = MAX_NOTE_CHARS * 4 + 1024;

const NoteWrite = v.object({
	file: v.string(),
	text: v.pipe(v.string(), v.maxLength(MAX_NOTE_CHARS)),
	mtime: v.number(),
	force: v.optional(v.boolean(), false)
});

/**
 * Écrit une note. Seuls les fichiers nommés par les cartes de la config sont acceptés : cette route
 * ne peut ni lire ni écrire le reste d'un coffre Obsidian.
 */
export async function POST({ request, url }) {
	checkWriteRequest(request, url, { maxBytes: MAX_BODY_BYTES });
	const bytes = await readLimitedBody(request, MAX_BODY_BYTES);
	if (!bytes) error(413, t('Note trop lourde'));

	let body = null;
	try {
		body = JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		error(400, t('Note invalide'));
	}
	const parsed = v.safeParse(NoteWrite, body);
	if (!parsed.success) error(400, t('Note invalide'));

	const { file, text, mtime, force } = parsed.output;
	const { config } = getConfig();
	if (!noteFilesOf(config).includes(file)) error(403, t("Cette note n'est lue par aucune carte"));

	try {
		const written = writeNote(notesDir(config), file, text, mtime, force);
		// La page rechargée juste après doit lire la note telle qu'elle vient d'être écrite.
		forgetWidget('notes');
		return json({ ok: true, mtime: written.mtime });
	} catch (problem) {
		if (problem instanceof NoteConflict)
			return json({ ok: false, conflict: true }, { status: 409 });
		throw problem;
	}
}
