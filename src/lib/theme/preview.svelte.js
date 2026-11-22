/**
 * L'aperçu du panneau Réglages, pour qui peut enregistrer : gardé dans la mémoire de l'onglet, jamais dans
 * l'adresse, qu'un favori figerait. Un rechargement l'oublie ; ENREGISTRER l'écrit dans le YAML.
 * @type {{ values: Record<string, unknown> }}
 */
export const preview = $state({ values: {} });
