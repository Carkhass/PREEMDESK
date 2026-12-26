import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, INSECURE_FIELD, LOGIN_HELP, OPEN_FIELD, Secret, Severity } from './common.js';
import { splitLogin } from '#lib/providers/json.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'openwrt',
	address: 'http://192.0.2.1',
	name: 'OpenWrt',
	group: 'Réseau',
	help: 'La ligne, son débit, les baux DHCP, le Wi-Fi et le routeur, dans la carte Box, par ubus (paquets uhttpd-mod-ubus et luci-mod-rpc, ceux de LuCI). Un compte rpcd : root, ou un compte en lecture seule.',
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{
			key: 'login',
			label: 'Identifiants',
			kind: 'secret',
			required: true,
			env: 'OPENWRT_LOGIN',
			help: `Un compte rpcd, root ou un compte qui lit seulement. ${LOGIN_HELP}`
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		login: Secret,
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': "OpenWrt, dans la carte Box, par ubus (/ubus) : l'interface wan, son débit (compteurs, entre deux relevés), les baux DHCP, le Wi-Fi, le modèle et la durée allumée. Ligne coupée : alerte critique.",
		login:
			"utilisateur!motdepasse d'un compte rpcd : root, ou un compte limité à la lecture (/etc/config/rpcd et ses ACL)."
	},
	severity: 'critical',
	probe: (values) => {
		const { user, password } = splitLogin(String(values.login ?? ''));
		return {
			url: `${values.url}/ubus`,
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				jsonrpc: '2.0',
				id: 1,
				method: 'call',
				params: [
					'00000000000000000000000000000000',
					'session',
					'login',
					{ username: user, password }
				]
			}),
			insecure: values.insecure === true
		};
	},
	// ubus répond 200 à un refus : le corps dit si la session s'est ouverte.
	accept: (body) => {
		try {
			const [code] = JSON.parse(body).result ?? [-1];
			return code === 0
				? null
				: { ok: false, message: t('OpenWrt refuse ces identifiants (ou ubus absent)') };
		} catch {
			return {
				ok: false,
				message: t('pas de réponse ubus à cette adresse (paquet uhttpd-mod-ubus ?)')
			};
		}
	},
	cards: ['router', 'lan']
};
