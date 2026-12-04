import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { hasSession, requireSession } from '#lib/auth/guard.server.js';
import { AssistantError, assistantState, converse, forget } from '#lib/assistant/chat.server.js';

/**
 * Le chat de l'assistant, dans la page : du réseau local (hooks.server.js), avec la session admin. Le navigateur
 * ne reçoit que du texte : ni la clé du modèle, ni ce que les lectures lui ont envoyé.
 */

/** L'état de l'assistant, pour le panneau. */
export function GET({ cookies }) {
	if (!hasSession(cookies)) error(401, 'Session admin requise');
	const { ready, message, level, used, budget, name } = assistantState();
	return json({ ready, message, level, used, budget, name: name ?? null });
}

const Ask = v.object({
	id: v.nullable(v.pipe(v.string(), v.maxLength(64))),
	text: v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(4000))
});

/** Une question ; la réponse arrive une fois les lectures du modèle faites. */
export async function POST({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const parsed = v.safeParse(Ask, await request.json().catch(() => null));
	if (!parsed.success) error(400, 'Question invalide');
	try {
		return json({ ok: true, ...(await converse(parsed.output.id, parsed.output.text)) });
	} catch (failure) {
		if (failure instanceof AssistantError) return json({ ok: false, message: failure.message });
		throw failure;
	}
}

/** Oublie une conversation. */
export async function DELETE({ request, url, cookies }) {
	requireSession(request, url, cookies);
	const body = await request.json().catch(() => null);
	if (typeof body?.id === 'string') forget(body.id);
	return new Response(null, { status: 204 });
}
