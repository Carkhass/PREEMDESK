import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'remote',
	get title() {
		return t('Accès distant');
	},
	category: 'network',
	family: 'probe',
	get description() {
		return t(
			'les appareils du réseau Tailscale ou Headscale, en ligne ou non, et leurs clés qui expirent'
		);
	},
	size: { min: { w: 1, h: 2 }, default: { w: 2, h: 3 } },
	fill: true,
	options: {}
};
