import * as v from 'valibot';
import { basicAuth, Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'opnsense',
	address: 'https://192.0.2.1',
	name: 'OPNsense',
	group: 'Réseau',
	help: "La ligne, son débit, les appareils, les tunnels VPN (WireGuard, OpenVPN, IPsec), l'état des services et la température, dans la carte Box. Une clé d'API (Système › Accès › Utilisateurs), d'un utilisateur aux seuls droits de lecture des diagnostics, passerelles, services et VPN.",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: 'Clé', kind: 'secret', required: true, env: 'OPNSENSE_KEY' },
		{ key: 'secret', label: 'Secret', kind: 'secret', required: true, env: 'OPNSENSE_SECRET' },
		{
			key: 'watch',
			label: 'Services ou VPN surveillés',
			kind: 'list',
			placeholder: 'unbound, kea-dhcp4, wg0',
			help: "Seuls ces services système ou tunnels VPN lèvent une alerte s'ils s'arrêtent (par nom ou identifiant)."
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: Secret,
		secret: Secret,
		watch: v.optional(
			v.pipe(v.array(v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(80))), v.maxLength(64))
		),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'OPNsense, dans la carte Box : la ligne (passerelles), son débit (compteurs WAN entre deux relevés), les appareils (table ARP), les tunnels VPN (WireGuard, OpenVPN, IPsec), les services système et la température. Ligne coupée : alerte critique.',
		key: "La clé d'API, créée avec son secret dans Système › Accès › Utilisateurs.",
		secret: "Le secret de la clé d'API.",
		watch:
			'Services système ou tunnels VPN à surveiller en alerte (ex. [unbound, wireguard, wg0]). Absents : affichés dans la carte Box sans alerte automatique.'
	},
	severity: 'critical',
	probe: (values) => ({
		url: `${values.url}/api/diagnostics/traffic/interface`,
		headers: { Authorization: basicAuth(String(values.key ?? ''), String(values.secret ?? '')) },
		insecure: values.insecure === true
	}),
	cards: ['router', 'lan'],
	metrics: ['opnsense.vpn', 'opnsense.services']
};
