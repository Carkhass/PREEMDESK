/**
 * Les sources que la page de réglages sait configurer : leurs fiches (src/lib/sources). Le catalogue
 * suit le schéma de la config : le YAML reste la source de vérité, et un secret vit dans `.env`, sous
 * le nom que donne la fiche.
 *
 * @typedef {import('#lib/sources/common.js').FieldKind} FieldKind
 * @typedef {import('#lib/sources/common.js').SourceField} SourceField
 * @typedef {import('#lib/sources/common.js').Source} Source
 */
export { SOURCES, sourceById } from '#lib/sources/index.js';
