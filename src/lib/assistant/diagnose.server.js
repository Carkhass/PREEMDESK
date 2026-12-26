import { incidentIndex, noteDiagnosis } from '#lib/blackbox/blackbox.server.js';
import { getConfig } from '#lib/config/load.server.js';
import { readBlackbox } from '#lib/history/uptime.server.js';
import { language, t } from '#lib/i18n/t.js';
import { destinationLabel } from '#lib/notify/notify.js';
import { sendTo } from '#lib/notify/notify.server.js';
import { announce } from '#lib/providers/events.server.js';
import { fetchWidget } from '#lib/providers/index.server.js';
import { askOnce, assistantState } from './chat.server.js';
import { diagnosisBrief, diagnosisPrompt, dueDiagnoses } from './diagnose.js';
import { allowedAt } from './reads.js';

/**
 * La veille du diagnostic automatique, chaque minute : voir `diagnose.js`. Le diagnostic est gardé dans la capture
 * (fenêtre BOÎTE NOIRE) et envoyé à chaque destination des notifications.
 */

const TICK_MS = 60_000;

/** @type {{ __preemdeskDiagnoses?: { timer?: ReturnType<typeof setTimeout> } }} */
const holder = /** @type {any} */ (globalThis);

async function tick() {
	const { config } = getConfig();
	if (!config.assistant?.diagnose) return;
	const now = Date.now();
	const state = assistantState(now);
	if (!state.ready || state.used >= state.budget) return;
	if (!dueDiagnoses(incidentIndex(), now).length) return;
	// La sourdine vaut aussi pour lui : relue seulement quand une panne attend.
	const alerts = (await fetchWidget('alerts').catch(() => null))?.data?.alerts ?? [];
	const muted = new Set(
		alerts.filter((/** @type {any} */ one) => one.muted).map((/** @type {any} */ one) => one.id)
	);
	for (const entry of dueDiagnoses(incidentIndex(), now, muted)) {
		const box = readBlackbox(entry.id, !allowedAt({ level: 'logs' }, state.level));
		if (!box) continue;
		noteDiagnosis(entry.id, now);
		/** @type {{ at: number, level: string, text?: string, problem?: string }} */
		const diagnosis = { at: now, level: state.level };
		try {
			// Dossier texte compact non pseudonymisé : `askOnce` pose son masque réversible (et garde les vrais noms à TOUT).
			diagnosis.text = await askOnce(diagnosisPrompt(language()), diagnosisBrief(box), now);
		} catch (error) {
			diagnosis.problem = error instanceof Error ? error.message : String(error);
		}
		noteDiagnosis(entry.id, Date.now(), diagnosis);
		if (!diagnosis.text) {
			announce(
				'info',
				t('[assistant] diagnostic de « {title} » : {problem}', {
					title: entry.title,
					problem: diagnosis.problem
				})
			);
			continue;
		}
		const title = t('Diagnostic IA : {title}', { title: entry.title });
		await Promise.all(
			(config.notify ?? []).map(
				async (/** @type {any} */ destination, /** @type {number} */ index) => {
					const problem = await sendTo(destination, {
						opened: [],
						resolved: [],
						report: { title, text: diagnosis.text ?? '' }
					});
					announce(
						'notify',
						problem
							? t('[notify] {label} : diagnostic de « {title} » non envoyé, {problem}', {
									label: destinationLabel(destination, index),
									title: entry.title,
									problem
								})
							: t('[notify] {label} : diagnostic de « {title} » envoyé', {
									label: destinationLabel(destination, index),
									title: entry.title
								})
					);
				}
			)
		);
	}
}

/** Lance la veille du diagnostic automatique, une seule fois ; sans `assistant.diagnose`, chaque passage s'arrête aussitôt. */
export function startDiagnoses() {
	holder.__preemdeskDiagnoses ??= {};
	const state = holder.__preemdeskDiagnoses;
	if (state.timer) return;
	const loop = async () => {
		try {
			await tick();
		} catch (error) {
			console.error(`[assistant] diagnostic : ${error instanceof Error ? error.message : error}`);
		}
		state.timer = setTimeout(loop, TICK_MS);
		state.timer.unref?.();
	};
	state.timer = setTimeout(loop, TICK_MS);
	state.timer.unref?.();
}
