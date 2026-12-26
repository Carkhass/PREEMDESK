import { t } from '#lib/i18n/t.js';
import { SEVERITIES } from '#lib/sources/common.js';

/**
 * Ce que Preemdesk sait, au format texte de Prometheus (`/metrics`) : l'état et la latence de chaque
 * service, les alertes en cours par gravité, les erreurs du YAML. Un Prometheus le relève, un Grafana
 * en garde l'historique. Sans données réelles (démo, relevé tombé), seules les lignes de Preemdesk.
 * @param {{
 *   configErrors: number,
 *   services?: { name: string, group?: string, state: string, spark?: number[] }[] | null,
 *   alerts?: { severity: string, muted?: number }[] | null
 * }} input
 */
export function prometheusText({ configErrors, services, alerts }) {
	/** @type {string[]} */
	const lines = [];
	/** @param {string} name @param {string} type @param {string} help */
	const head = (name, type, help) => lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`);

	head('preemdesk_up', 'gauge', t('Preemdesk répond.'));
	lines.push('preemdesk_up 1');
	head(
		'preemdesk_config_errors',
		'gauge',
		t('Erreurs du YAML ; la dernière version valide reste en service.')
	);
	lines.push(`preemdesk_config_errors ${configErrors}`);

	// Un service non surveillé n'a pas d'état, un conteneur arrêté exprès n'est pas en panne : ni l'un
	// ni l'autre ne compte. `warn` répond, mais mal (HTTP 5xx) : il n'est pas en service.
	const watched = (services ?? []).filter(
		(service) => service.state !== 'unknown' && service.state !== 'stopped'
	);
	if (watched.length) {
		head('preemdesk_service_up', 'gauge', t('Le service répond normalement (1), ou non (0).'));
		for (const service of watched) {
			lines.push(`preemdesk_service_up${labels(service)} ${service.state === 'up' ? 1 : 0}`);
		}
		head(
			'preemdesk_service_latency_seconds',
			'gauge',
			t('Durée de la dernière réponse du service.')
		);
		for (const service of watched) {
			const ms = service.spark?.at(-1);
			if (service.state !== 'off' && typeof ms === 'number' && ms > 0) {
				lines.push(`preemdesk_service_latency_seconds${labels(service)} ${ms / 1000}`);
			}
		}
	}

	if (Array.isArray(alerts)) {
		head('preemdesk_alerts', 'gauge', t('Alertes en cours, par gravité, hors sourdine.'));
		for (const severity of SEVERITIES) {
			const count = alerts.filter((alert) => alert.severity === severity && !alert.muted).length;
			lines.push(`preemdesk_alerts{severity="${severity}"} ${count}`);
		}
		head('preemdesk_alerts_muted', 'gauge', t('Alertes en cours mises en sourdine.'));
		lines.push(`preemdesk_alerts_muted ${alerts.filter((alert) => alert.muted).length}`);
	}
	return `${lines.join('\n')}\n`;
}

/** @param {{ name: string, group?: string }} service */
function labels({ name, group }) {
	return `{name="${escape(name)}"${group ? `,group="${escape(group)}"` : ''}}`;
}

/** Échappement des valeurs d'étiquette : barre oblique inverse, guillemet, saut de ligne. @param {string} text */
const escape = (text) => text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
