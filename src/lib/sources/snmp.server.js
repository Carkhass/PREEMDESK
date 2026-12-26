import { t } from '#lib/i18n/t.js';
import { mapSwitch } from '#lib/providers/snmp.js';
import { readSwitch } from '#lib/providers/snmp.server.js';

/**
 * SNMP ne parle pas HTTP : le test lit l'identité système et la table des ports (IF-MIB).
 * @param {Record<string, unknown>} values
 * @param {(error: unknown) => string} readError
 * @returns {Promise<{ ok: boolean, message: string }>}
 */
export async function probe(values, readError) {
	const started = Date.now();
	try {
		const raw = await readSwitch(values);
		const { data } = mapSwitch(raw, {
			sourceName: String(values.host ?? 'switch'),
			version: values.version === '3' ? '3' : '2c',
			allPorts: values.allPorts === true
		});
		const label = data.name || data.model || String(values.host ?? '');
		const poe = data.poe ? ` · PoE ${Math.round(data.poe.usedW)} W` : '';
		return {
			ok: true,
			message: t('connecté en {ms} ms · {label} · {up}/{total} ports actifs{poe}', {
				ms: Date.now() - started,
				label,
				up: data.summary.up,
				total: data.summary.total,
				poe
			})
		};
	} catch (error) {
		const message = error instanceof Error ? error.message : '';
		if (
			/adresse invalide|invalid address|^SNMP|communauté|utilisateur|authentification|chiffrement|délai SNMP|refusée|introuvable/i.test(
				message
			)
		) {
			return { ok: false, message };
		}
		return { ok: false, message: readError(error) };
	}
}
