import * as v from 'valibot';
import { ZABBIX_SEVERITIES } from '#lib/providers/zabbix.js';
import { Http, INSECURE_FIELD, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'zabbix',
	address: 'http://192.0.2.10:8080',
	name: 'Zabbix',
	group: 'Infrastructure',
	help: "Les problèmes en cours, remontés dans la carte Alertes et le biomoniteur. Un jeton d'API en lecture seule (Users › API tokens ; compatible Zabbix 6.0 à 7.x).",
	fields: [
		{ key: 'url', label: 'Adresse', kind: 'url', required: true },
		{ key: 'key', label: "Jeton d'API", kind: 'secret', required: true, env: 'ZABBIX_TOKEN' },
		{
			key: 'minSeverity',
			label: 'Gravité minimale',
			kind: 'select',
			placeholder: 'Avertissement (par défaut)',
			choices: [
				['0', 'Non classée et plus'],
				['1', 'Information et plus'],
				['2', 'Avertissement et plus'],
				['3', 'Moyenne et plus'],
				['4', 'Haute et Désastre'],
				['5', 'Désastre uniquement']
			],
			help: 'Les problèmes Zabbix sous ce niveau ne remontent pas dans les alertes.'
		},
		{
			key: 'ignoreAck',
			label: 'Ignorer les problèmes acquittés',
			kind: 'bool',
			help: 'Masque les problèmes déjà acquittés dans Zabbix.'
		},
		INSECURE_FIELD,
		OPEN_FIELD
	],
	schema: v.object({
		url: Http,
		key: Secret,
		minSeverity: v.optional(
			v.pipe(
				v.union([
					v.picklist(ZABBIX_SEVERITIES),
					v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(5))
				]),
				v.transform((val) => String(val))
			),
			'2'
		),
		ignoreAck: v.optional(v.boolean(), false),
		insecure: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Zabbix : lit les problèmes actifs (problem.get) et le nom de leurs hôtes (trigger.get) via api_jsonrpc.php, en lecture seule. Haute et Désastre passent en critique (sauf si severity plafonne la source), Avertissement et Moyenne en avertissement. Plusieurs serveurs possibles avec kind: zabbix.',
		key: "Jeton d'API Zabbix en lecture seule (Users › API tokens). Compatible Authorization: Bearer (6.4 / 7.x) et repli Zabbix 6.0 LTS.",
		minSeverity:
			'Seuil de gravité Zabbix (0 Non classée à 5 Désastre). Défaut : 2 (Avertissement et plus).',
		ignoreAck: 'true : ignore les problèmes déjà acquittés dans Zabbix. Défaut : false.'
	},
	severity: 'critical',
	metrics: ['zabbix.problems']
};
