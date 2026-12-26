import { t } from '#lib/i18n/t.js';
import { readBambuStatus } from '#lib/providers/bambulab-mqtt.js';

/**
 * Teste la connexion TLS MQTT 8883 vers une imprimante Bambu Lab sur le LAN.
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 */
export async function probe(values, readError) {
	try {
		const print = await readBambuStatus({
			host: String(values.host ?? ''),
			serial: String(values.serial ?? ''),
			key: String(values.key ?? ''),
			timeoutMs: 4500,
			fresh: true
		});
		const state = String(print?.gcode_state ?? 'IDLE').toUpperCase();
		return { ok: true, message: t('Bambu Lab connectée (état : {state}).', { state }) };
	} catch (error) {
		return { ok: false, message: readError(error) };
	}
}
