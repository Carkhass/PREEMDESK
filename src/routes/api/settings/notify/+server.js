import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { requireSession } from '#lib/auth/guard.server.js';
import { deleteNotify, getConfig, readNotify, saveNotify } from '#lib/config/load.server.js';
import { destinationLabel } from '#lib/notify/notify.js';
import { sendTo } from '#lib/notify/notify.server.js';

/** Envoie un message d'essai à une destination de `notify`, désignée par sa place dans la liste. */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const body = await request.json().catch(() => null);
	const index = Number(body?.index);
	const destination = (getConfig().config.notify ?? [])[index];
	if (!Number.isInteger(index) || !destination) error(404, t('Destination inconnue'));
	const problem = await sendTo(destination, { opened: [], resolved: [], test: true });
	const label = destinationLabel(destination, index);
	return json(
		problem
			? { ok: false, message: t('{name} : {message}', { name: label, message: `${problem}.` }) }
			: { ok: true, message: t('{label} : essai envoyé.', { label }) }
	);
}

const Index = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(9));
const EditSchema = v.object({
	revision: v.number(),
	index: v.nullable(Index),
	kind: v.pipe(v.string(), v.maxLength(20)),
	values: v.record(v.string(), v.union([v.string(), v.boolean()]))
});

/** @param {number} revision */
function checkRevision(revision) {
	if (revision !== getConfig().revision) {
		error(409, t('La configuration a changé depuis le chargement de la page'));
	}
}

/** Ajoute (`index: null`) ou modifie une destination. La réponse ne contient jamais de valeur. */
export async function PUT({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const parsed = v.safeParse(EditSchema, await request.json().catch(() => null));
	if (!parsed.success) error(400, t('Modification invalide'));
	const { revision, index, kind, values } = parsed.output;
	checkRevision(revision);
	if (index === null && (getConfig().config.notify ?? []).length >= 10) {
		error(400, t('Dix destinations au plus'));
	}
	const result = saveNotify(index, kind, values);
	if (result.errors.length) {
		return json({ ok: false, errors: result.errors, revision: result.revision }, { status: 422 });
	}
	return json({ ok: true, revision: result.revision, notify: readNotify() });
}

/** Retire une destination ; ses variables restent dans `.env`. */
export async function DELETE({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const parsed = v.safeParse(
		v.object({ revision: v.number(), index: Index }),
		await request.json().catch(() => null)
	);
	if (!parsed.success) error(400, t('Modification invalide'));
	checkRevision(parsed.output.revision);
	if (!(getConfig().config.notify ?? [])[parsed.output.index])
		error(404, t('Destination inconnue'));
	const result = deleteNotify(parsed.output.index);
	return json({ ok: true, revision: result.revision, notify: readNotify() });
}
