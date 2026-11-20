import { getConfig } from '#lib/config/load.server.js';
import { fetchWidget } from '#lib/providers/index.server.js';
import { prometheusText } from '#lib/providers/metrics.js';

/**
 * Les mesures de Preemdesk pour Prometheus. Du réseau local seulement : elles nomment les services.
 * Elles passent par le cache des cartes : relevées souvent, elles n'interrogent pas plus les services.
 */
export async function GET() {
	const live = async (/** @type {string} */ key) => {
		try {
			const result = await fetchWidget(key);
			return result?.source === 'live' ? result.data : null;
		} catch {
			return null;
		}
	};
	const [services, alerts] = await Promise.all([live('services'), live('alerts')]);
	const text = prometheusText({
		configErrors: getConfig().errors.length,
		services: services?.services,
		alerts: alerts?.alerts
	});
	return new Response(text, {
		headers: { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' }
	});
}
