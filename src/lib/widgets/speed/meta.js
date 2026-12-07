import { t } from '#lib/i18n/t.js';

/** Au-delà, la latence d'une cible passe en orange, sur la carte et dans les alertes : un appel vidéo le sent. */
export const SLOW_MS = 100;
/** Des pertes à partir de ce taux, en % des connexions d'une mesure : orange aussi. */
export const LOSS_PERCENT = 5;
/** Un test sous cette part de la médiane des précédents : le débit est en baisse. */
export const DROP_RATIO = 0.5;

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'speed',
	get title() {
		return t('Débit');
	},
	category: 'network',
	family: 'probe',
	get description() {
		return t('latence, pertes et test de débit');
	},
	size: { min: { w: 1, h: 1 }, default: { w: 1, h: 1 } },
	fill: false,
	options: {}
};
