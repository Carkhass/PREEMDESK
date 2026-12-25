import { t } from '#lib/i18n/t.js';

/** @type {import('../registry.js').WidgetMeta} */
export const meta = {
	type: 'kvm',
	get title() {
		return t('KVM // IP');
	},
	category: 'infra',
	family: /** @type {const} */ ('probe'),
	get description() {
		return t('alimentation ATX, signal HDMI, ISO virtuel et console (PiKVM, JetKVM, NanoKVM)');
	},
	size: { min: { w: 2, h: 6 }, default: { w: 2, h: 7 } },
	fill: false,
	options: {}
};
