import { json } from '@sveltejs/kit';
import { configJsonSchema } from '#lib/config/json-schema.js';

/** Le schéma ne change qu'avec le code : calculé une fois par démarrage. */
let cached;

/**
 * Le schéma JSON de la config, pour un éditeur : en tête du YAML,
 * `# yaml-language-server: $schema=http://<preemdesk>/preemdesk.schema.json`. Rien de propre à ce
 * homelab : il décrit le format, pas les valeurs.
 */
export function GET() {
	cached ??= configJsonSchema();
	return json(cached, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
