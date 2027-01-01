import { t } from '#lib/i18n/t.js';
import { KeyedService, OPEN_FIELD } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'technitium',
	address: 'http://192.0.2.10:5380',
	name: 'Technitium DNS',
	group: 'Réseau',
	help: "Requêtes DNS et blocages des dernières 24 h, additionnés à ceux d'AdGuard et de Pi-hole dans la carte Réseau. Un jeton d'API : menu de l'utilisateur › Create API Token.",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: "Jeton d'API", kind: 'secret', required: true, env: 'TECHNITIUM_TOKEN' },
		OPEN_FIELD
	],
	schema: KeyedService,
	docs: {
		'': "Technitium DNS Server (port 5380) : requêtes et blocages des dernières 24 h, état du blocage, additionnés à ceux d'AdGuard et de Pi-hole. key : un jeton d'API (menu de l'utilisateur › Create API Token), de préférence d'un utilisateur en lecture seule."
	},
	severity: 'critical',
	// Technitium répond 200 même à un mauvais jeton : c'est `status` qui le dit.
	probe: (values) => ({
		url: `${values.url}/api/dashboard/stats/get?type=LastHour&token=${encodeURIComponent(values.key)}`
	}),
	accept: (body) => {
		try {
			const status = JSON.parse(body)?.status;
			if (status === 'ok') return null;
			return {
				ok: false,
				message: status === 'invalid-token' ? t('jeton refusé') : t('refusé ({status})', { status })
			};
		} catch {
			return { ok: false, message: t("ce n'est pas Technitium à cette adresse") };
		}
	},
	cards: ['network'],
	metrics: ['technitium.queries', 'technitium.blocked']
};
