import { t } from '#lib/i18n/t.js';
import * as v from 'valibot';
import { Http, OPEN_FIELD, Secret, Severity } from './common.js';

/** @type {import('./common.js').Source} */
export default {
	id: 'snmp',
	name: 'Switch (SNMP)',
	group: 'Réseau',
	help: 'Ports, vitesse, débits, erreurs et PoE en lecture seule par SNMP (v2c ou v3) : Cisco, switchs Omada, MikroTik et tout matériel compatible IF-MIB.',
	fields: [
		{
			key: 'host',
			label: 'Adresse du switch',
			kind: 'text',
			required: true,
			placeholder: '192.0.2.10 ou switch.lan:161',
			help: 'IP ou nom d’hôte, port UDP 161 par défaut (sans http://).'
		},
		{
			key: 'version',
			label: 'Version SNMP',
			kind: 'select',
			placeholder: 'SNMPv2c (par défaut)',
			choices: [
				['2c', 'SNMPv2c'],
				['3', 'SNMPv3']
			]
		},
		{
			key: 'community',
			label: 'Communauté (lecture seule)',
			kind: 'secret',
			env: 'SNMP_COMMUNITY',
			help: 'Chaîne de communauté lecture seule configurée sur le switch (souvent public, mieux vaut une chaîne dédiée).',
			when: (form) => form.version !== '3'
		},
		{
			key: 'user',
			label: 'Utilisateur SNMPv3',
			kind: 'text',
			placeholder: 'preemdesk',
			when: (form) => form.version === '3'
		},
		{
			key: 'level',
			label: 'Niveau de sécurité',
			kind: 'select',
			placeholder: 'authPriv (par défaut)',
			choices: [
				['authPriv', 'authPriv (authentifié et chiffré)'],
				['authNoPriv', 'authNoPriv (authentifié)'],
				['noAuthNoPriv', 'noAuthNoPriv (sans clé)']
			],
			when: (form) => form.version === '3'
		},
		{
			key: 'authProtocol',
			label: 'Protocole d’authentification',
			kind: 'select',
			placeholder: 'SHA-256 (par défaut)',
			choices: [
				['sha256', 'SHA-256'],
				['sha', 'SHA-1'],
				['sha512', 'SHA-512'],
				['sha384', 'SHA-384'],
				['sha224', 'SHA-224'],
				['md5', 'MD5']
			],
			when: (form) => form.version === '3' && form.level !== 'noAuthNoPriv'
		},
		{
			key: 'authKey',
			label: 'Clé d’authentification',
			kind: 'secret',
			env: 'SNMP_AUTH_KEY',
			when: (form) => form.version === '3' && form.level !== 'noAuthNoPriv'
		},
		{
			key: 'privProtocol',
			label: 'Protocole de chiffrement',
			kind: 'select',
			placeholder: 'AES-128 (par défaut)',
			choices: [
				['aes', 'AES-128'],
				['aes256b', 'AES-256 (Blumenthal)'],
				['aes256r', 'AES-256 (Reeder)'],
				['des', 'DES']
			],
			when: (form) => form.version === '3' && (form.level === 'authPriv' || !form.level)
		},
		{
			key: 'privKey',
			label: 'Clé de chiffrement',
			kind: 'secret',
			env: 'SNMP_PRIV_KEY',
			when: (form) => form.version === '3' && (form.level === 'authPriv' || !form.level)
		},
		{
			key: 'watch',
			label: 'Ports surveillés',
			kind: 'list',
			placeholder: 'Gi1/0/1, ether1, sfp-sfpplus1',
			help: 'Seuls ces ports lèvent une alerte s’ils tombent. Se choisissent aussi depuis la roue crantée de la carte Switch.'
		},
		{
			key: 'allPorts',
			label: 'Inclure les interfaces virtuelles (VLAN, loopback, bridge…)',
			kind: 'bool'
		},
		OPEN_FIELD
	],
	schema: v.object({
		host: v.pipe(
			v.string(),
			v.regex(/^(\[[^\]]+\]|[^:\s/]+)(:\d{1,5})?$/, () =>
				t('attendu un hôte, ou hôte:port, sans http://')
			)
		),
		version: v.optional(v.picklist(['2c', '3']), '2c'),
		community: v.optional(Secret),
		user: v.optional(v.pipe(v.string(), v.nonEmpty())),
		level: v.optional(v.picklist(['noAuthNoPriv', 'authNoPriv', 'authPriv']), 'authPriv'),
		authProtocol: v.optional(
			v.picklist(['md5', 'sha', 'sha224', 'sha256', 'sha384', 'sha512']),
			'sha256'
		),
		authKey: v.optional(Secret),
		privProtocol: v.optional(v.picklist(['des', 'aes', 'aes256b', 'aes256r']), 'aes'),
		privKey: v.optional(Secret),
		watch: v.optional(v.array(v.pipe(v.string(), v.nonEmpty())), []),
		allPorts: v.optional(v.boolean(), false),
		href: v.optional(Http),
		severity: Severity
	}),
	docs: {
		'': 'Switch ou équipement réseau par SNMP en lecture seule (v2c ou v3) : ports, vitesse, débit, erreurs (IF-MIB) et PoE (RFC 3621).',
		host: 'Adresse du switch : hôte ou hôte:port (UDP 161 par défaut), sans http://.',
		version: 'Version SNMP : 2c (défaut) ou 3.',
		community: 'Communauté SNMPv2c en lecture seule, gardée dans .env (${SNMP_COMMUNITY}).',
		user: 'Nom d’utilisateur SNMPv3 (USM).',
		level: 'Niveau de sécurité SNMPv3 : authPriv (défaut), authNoPriv ou noAuthNoPriv.',
		authProtocol:
			'Algorithme d’authentification SNMPv3 : sha256 (défaut), sha, sha512, sha384, sha224 ou md5.',
		authKey: 'Mot de passe d’authentification SNMPv3, gardé dans .env (${SNMP_AUTH_KEY}).',
		privProtocol: 'Algorithme de chiffrement SNMPv3 : aes (défaut), aes256b, aes256r ou des.',
		privKey: 'Mot de passe de chiffrement SNMPv3, gardé dans .env (${SNMP_PRIV_KEY}).',
		watch:
			'Ports critiques qui lèvent une alerte s’ils tombent (nom de port ou alias). Un port libre n’alerte pas.',
		allPorts:
			'Inclure les interfaces virtuelles (VLAN, loopback, bridge) en plus des ports physiques. Défaut : false.'
	},
	page: false,
	severity: 'warning',
	cards: ['switch'],
	metrics: ['snmp.up', 'snmp.rate', 'snmp.poe']
};
