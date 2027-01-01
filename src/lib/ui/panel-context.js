/** Clé de contexte : une carte placée dans un onglet n'affiche pas son étiquette. */
export const BARE_PANEL = Symbol('panneau sans étiquette');

/**
 * Clé de contexte : le choix de la source d'une carte et ce qu'ouvre son titre, posés par la page
 * autour de chaque carte.
 * `selected` : les sources cochées, pour une carte qui en réunit plusieurs ; `choose` écrit
 * les sources qu'on lui passe ; `taken` : une autre carte du desk la lit déjà, elle se voit sans se choisir.
 * @typedef {{
 *   choices: { name: string, kind: string, label?: string, taken?: boolean }[],
 *   selected?: string[],
 *   busy: boolean,
 *   error: string,
 *   choose: (names: string[]) => void
 * }} SourcePicker
 */
export const CARD_SOURCE = Symbol('source de la carte');

/**
 * Le rythme d'une carte, porté par le même contexte : ce que dit son titre au survol (ou à côté, avec le
 * réglage « Afficher le rythme des cartes »), et le choix de sa roue crantée quand on peut l'écrire.
 * @typedef {{
 *   seconds: number,
 *   own: number | null,
 *   fallback: number,
 *   steps: number[],
 *   show: boolean,
 *   updatedAt: () => number | null,
 *   set: ((refresh: number | null) => Promise<string>) | null
 * }} CardRhythm
 */

/**
 * Clé de contexte : écrire une modification du YAML depuis une carte, puis relire la page.
 * `save` rend le message d'erreur, ou `null`.
 * @typedef {{ enabled: boolean, save: (edits: Record<string, unknown>) => Promise<string | null> }} ConfigEdits
 */
export const CONFIG_EDITS = Symbol('écriture de la config');

/**
 * Clé de contexte : une carte du plateau est en main (tirée ou déplacée). Une carte dont la mise en page coûte cher
 * garde la sienne tant que `held` est vrai, et la refait au lâcher.
 * @typedef {{ readonly held: boolean }} PlateauGesture
 */
export const PLATEAU_GESTURE = Symbol('geste sur le plateau');

/** Clé de contexte : la page offre la détection de la topologie quand elle peut écrire le YAML. */
export const TOPOLOGY_DETECT = Symbol('détection de la topologie');
