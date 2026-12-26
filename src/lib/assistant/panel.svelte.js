import { t } from '#lib/i18n/t.js';

/**
 * Le panneau de l'assistant, partagé entre l'en-tête (qui l'ouvre), ENVOYER À L'IA (boîte noire, alertes, cartes), le
 * shell (MONTRER À L'IA) et la page (qui le pose) : `available` quand un modèle est déclaré et la visite
 * locale, `ask` un message à envoyer à l'ouverture, `fresh` sur une nouvelle conversation ou à la suite.
 */
export const assistantPanel = $state({ available: false, open: false, ask: '', fresh: true });

/**
 * Ouvre le panneau et envoie ce message : sur une nouvelle conversation (ENVOYER À L'IA), ou à la suite de celle en
 * cours (la sortie du shell, qui répond à ce que l'assistant a demandé).
 * @param {string} question
 * @param {boolean} [fresh]
 */
export function askAssistant(question, fresh = true) {
	assistantPanel.ask = question;
	assistantPanel.fresh = fresh;
	assistantPanel.open = true;
}

/**
 * ENVOYER À L'IA sur une alerte, avec sa capture de la boîte noire si elle en a une.
 * @param {{ title: string, meta?: string }} alert
 * @param {string} [box]
 */
export function askAboutAlert(alert, box) {
	askAssistant(
		t("Explique l'alerte « {title} »{meta}{box} : la cause probable, et quoi vérifier.", {
			title: alert.title,
			meta: alert.meta ? ` (${alert.meta})` : '',
			box: box ? t(', capture {box} de la boîte noire', { box }) : ''
		})
	);
}

/** Ce que le chat accepte d'un message (`/api/assistant/chat`), moins la phrase qui l'introduit. */
const SHELL_MAX = 3900;

/**
 * MONTRER À L'IA : la sortie choisie dans le shell, à la suite de la conversation. Trop longue, elle garde
 * sa fin, la plus récente.
 * @param {string} output
 */
export function showShellOutput(output) {
	const text = output.trim();
	const kept = text.length > SHELL_MAX ? `…${text.slice(-SHELL_MAX)}` : text;
	askAssistant(`${t('Voici la sortie de mon shell :')}\n${kept}`, false);
}
