import { t } from '#lib/i18n/t.js';
import { error, json } from '@sveltejs/kit';
import { checkOrigin } from '#lib/auth/guard.server.js';
import { getConfig, isReadOnly } from '#lib/config/load.server.js';
import { forgetWidget } from '#lib/providers/index.server.js';
import { testNow } from '#lib/providers/speedtest.server.js';

/**
 * Lance un test de débit maintenant (bouton TESTER de la carte). Il consomme du débit : du réseau local
 * seulement (les écritures de l'extérieur sont refusées en amont), pas en lecture seule, et seulement si
 * `speedtest:` est dans le YAML. La réponse part tout de suite ; la carte voit le test en cours, puis son résultat.
 */
export async function POST({ request, url }) {
	checkOrigin(request, url);
	if (isReadOnly()) error(403, t('Lecture seule'));
	const options = getConfig().config.speedtest;
	if (!options) error(409, t('Test de débit non configuré (speedtest: dans le YAML)'));
	const started = testNow(options).finally(() => forgetWidget('speed'));
	forgetWidget('speed');
	void started;
	return json({ ok: true }, { status: 202 });
}
