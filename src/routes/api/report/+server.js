import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { getConfig } from '#lib/config/load.server.js';
import { DEFAULT_REPORTS, REPORT_KINDS, periodOf } from '#lib/history/report.js';
import { makeReport, readReport, savedReports } from '#lib/history/report.server.js';

/**
 * Les bilans : `?period=2026-11` en lit un, gardé ; `?current=monthly` calcule la période en cours, à l'instant et
 * sans commentaire du modèle (rien ne se dépense à l'ouverture) ; sans rien, les rythmes cochés et les périodes
 * gardées. Rien que l'historique ne montre déjà : ouvert de l'extérieur aussi.
 */
export async function GET({ url }) {
	const key = url.searchParams.get('period');
	if (key) {
		const report = readReport(key);
		if (!report) error(404, t('Aucun bilan pour cette période'));
		return json(report);
	}
	const current = url.searchParams.get('current');
	if (current) {
		const kind = REPORT_KINDS.find((one) => one === current);
		if (!kind)
			error(400, t('Rythme attendu : {REPORT_KINDS}', { REPORT_KINDS: REPORT_KINDS.join(', ') }));
		const now = Date.now();
		return json(await makeReport(periodOf(kind, now, 0), now, false));
	}
	return json({ kinds: getConfig().config.reports ?? DEFAULT_REPORTS, saved: savedReports() });
}
