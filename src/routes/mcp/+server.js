import { closeMcp, handleMcp } from '#lib/assistant/mcp.server.js';

/**
 * Le serveur MCP de l'assistant (`src/lib/assistant/mcp.server.js`) : du réseau local seulement
 * (hooks.server.js), avec son propre jeton, hors de l'identification de la page.
 */
export const POST = ({ request, url }) => handleMcp(request, url);
export const DELETE = ({ request, url }) => closeMcp(request, url);
// Pas de flux ouvert par le serveur : tout passe par les réponses aux POST.
export const GET = () => new Response(null, { status: 405, headers: { Allow: 'POST, DELETE' } });
