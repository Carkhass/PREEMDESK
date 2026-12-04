/**
 * Le panneau de l'assistant, partagé entre l'en-tête (qui l'ouvre), la boîte noire (EN PARLER) et la page (qui le
 * pose) : `available` quand un modèle est déclaré et la visite locale, `ask` une question à poser à l'ouverture.
 */
export const assistantPanel = $state({ available: false, open: false, ask: '' });

/** Ouvre le panneau sur une nouvelle conversation, avec cette question. @param {string} question */
export function askAssistant(question) {
	assistantPanel.ask = question;
	assistantPanel.open = true;
}
