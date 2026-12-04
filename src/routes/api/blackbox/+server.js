import { json } from '@sveltejs/kit';
import { latestBoxes } from '#lib/blackbox/blackbox.server.js';

/** La dernière capture de chaque alerte (`{ id d'alerte: capture }`). Du réseau local seulement (hooks.server.js). */
export const GET = () => json({ latest: latestBoxes() });
