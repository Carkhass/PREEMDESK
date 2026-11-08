/** Clé de contexte : une carte placée dans un onglet n'affiche pas son étiquette. */
export const BARE_PANEL = Symbol('panneau sans étiquette');

/**
 * Clé de contexte : le choix de la source d'une carte et ce qu'ouvre son titre, posés par la page
 * autour de chaque carte.
 * @typedef {{
 *   choices: { name: string, kind: string }[],
 *   busy: boolean,
 *   error: string,
 *   choose: (name: string) => void
 * }} SourcePicker
 */
export const CARD_SOURCE = Symbol('source de la carte');

/** Clé de contexte : la page offre la détection de la topologie quand elle peut écrire le YAML. */
export const TOPOLOGY_DETECT = Symbol('détection de la topologie');
