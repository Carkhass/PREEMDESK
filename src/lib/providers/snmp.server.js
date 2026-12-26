import { t } from '#lib/i18n/t.js';
import rawSnmp from 'net-snmp';
import { fdbPorts, mapSwitch, parseHostPort, toBigCounter } from './snmp.js';

/** `net-snmp` exporte des enums bidirectionnels mal inférés en JSDoc. @type {any} */
const snmp = rawSnmp;

const DEFAULT_TIMEOUT_MS = 2500;

/** OIDs standardisés : SNMPv2-MIB, IF-MIB, IF-MIB::ifXTable, POWER-ETHERNET-MIB (RFC 3621). */
const OID_SYS_DESCR = '1.3.6.1.2.1.1.1.0';
const OID_SYS_UPTIME = '1.3.6.1.2.1.1.3.0';
const OID_SYS_NAME = '1.3.6.1.2.1.1.5.0';
const OID_IF_TABLE = '1.3.6.1.2.1.2.2';
const OID_IFX_TABLE = '1.3.6.1.2.1.31.1.1';
const OID_POE_MAIN_TABLE = '1.3.6.1.2.1.105.1.3.1';
const OID_POE_PORT_TABLE = '1.3.6.1.2.1.105.1.1';
// BRIDGE-MIB et Q-BRIDGE-MIB : port du pont → ifIndex, puis les adresses apprises derrière chaque port.
const OID_BASE_PORT_TABLE = '1.3.6.1.2.1.17.1.4';
const OID_DOT1D_FDB_TABLE = '1.3.6.1.2.1.17.4.3';
const OID_DOT1Q_FDB_TABLE = '1.3.6.1.2.1.17.7.1.2.2';

/** Colonnes de `ifTable` (1.3.6.1.2.1.2.2.1.<col>). */
const IF_COLS = [2, 3, 5, 7, 8, 10, 13, 14, 16, 19, 20];
/** Colonnes de `ifXTable` (1.3.6.1.2.1.31.1.1.1.<col>). */
const IFX_COLS = [1, 6, 10, 15, 18];

/** @type {Record<string, number>} */
const SECURITY_LEVELS = {
	noAuthNoPriv: snmp.SecurityLevel.noAuthNoPriv,
	authNoPriv: snmp.SecurityLevel.authNoPriv,
	authPriv: snmp.SecurityLevel.authPriv
};

/** @type {Record<string, number>} */
const AUTH_PROTOCOLS = {
	md5: snmp.AuthProtocols.md5,
	sha: snmp.AuthProtocols.sha,
	sha224: snmp.AuthProtocols.sha224,
	sha256: snmp.AuthProtocols.sha256,
	sha384: snmp.AuthProtocols.sha384,
	sha512: snmp.AuthProtocols.sha512
};

/** @type {Record<string, number>} */
const PRIV_PROTOCOLS = {
	des: snmp.PrivProtocols.des,
	aes: snmp.PrivProtocols.aes,
	aes256b: snmp.PrivProtocols.aes256b,
	aes256r: snmp.PrivProtocols.aes256r
};

/**
 * Jamais de communauté ou clé SNMP dans un message d'erreur.
 * @param {unknown} error
 */
function sanitizeSnmpError(error) {
	const text = error instanceof Error ? error.message : String(error ?? '');
	if (/timed out/i.test(text)) return new Error(t('délai SNMP dépassé (port UDP 161)'));
	if (/ECONNREFUSED/i.test(text)) return new Error(t('connexion SNMP refusée'));
	if (/ENOTFOUND|EAI_AGAIN/i.test(text)) return new Error(t('hôte SNMP introuvable'));
	if (
		/auth|usm|digest|decryption|wrongDigest|unknownUserName|unsupportedSecurityLevel/i.test(text)
	) {
		return new Error(t('authentification SNMPv3 refusée (utilisateur ou clés)'));
	}
	if (/NoAccess|AuthorizationError/i.test(text)) {
		return new Error(t('accès SNMP refusé par l’équipement'));
	}
	if (text === t('adresse invalide')) return new Error(t('adresse invalide'));
	return new Error(t('erreur SNMP'));
}

/**
 * Ouvre une session SNMP en lecture seule (v2c ou v3).
 * @param {Record<string, any>} config
 * @param {number} [timeout]
 */
function openSession(config, timeout = DEFAULT_TIMEOUT_MS) {
	const { host, port } = parseHostPort(config.host, 161);
	const version = config.version === '3' ? '3' : '2c';
	const transport = host.includes(':') ? 'udp6' : 'udp4';
	const common = { port, retries: 1, timeout, transport };

	if (version === '3') {
		const userName = String(config.user ?? '').trim();
		if (!userName) throw new Error(t('utilisateur SNMPv3 requis'));
		const levelName = String(config.level ?? 'authPriv');
		const level = SECURITY_LEVELS[levelName] ?? snmp.SecurityLevel.authPriv;
		/** @type {Record<string, any>} */
		const user = { name: userName, level };
		if (level !== snmp.SecurityLevel.noAuthNoPriv) {
			const authKey = String(config.authKey ?? '');
			if (!authKey) throw new Error(t('clé d’authentification SNMPv3 requise'));
			user.authProtocol =
				AUTH_PROTOCOLS[String(config.authProtocol ?? 'sha256')] ?? snmp.AuthProtocols.sha256;
			user.authKey = authKey;
		}
		if (level === snmp.SecurityLevel.authPriv) {
			const privKey = String(config.privKey ?? '');
			if (!privKey) throw new Error(t('clé de chiffrement SNMPv3 requise'));
			user.privProtocol =
				PRIV_PROTOCOLS[String(config.privProtocol ?? 'aes')] ?? snmp.PrivProtocols.aes;
			user.privKey = privKey;
		}
		return snmp.createV3Session(host, user, { ...common, version: snmp.Version3 });
	}

	const community = String(config.community ?? '').trim();
	if (!community) throw new Error(t('communauté SNMPv2c requise'));
	return snmp.createSession(host, community, { ...common, version: snmp.Version2c });
}

/**
 * @param {any} session
 * @param {string[]} oids
 * @returns {Promise<any[]>}
 */
function snmpGet(session, oids) {
	return new Promise((resolve, reject) => {
		session.get(oids, (/** @type {unknown} */ err, /** @type {any[]} */ varbinds) => {
			if (err) reject(err);
			else resolve(varbinds ?? []);
		});
	});
}

/**
 * @param {any} session
 * @param {string} oid
 * @param {number[]} columns
 * @returns {Promise<Record<string, Record<string, any>>>}
 */
function snmpTableColumns(session, oid, columns) {
	return new Promise((resolve, reject) => {
		session.tableColumns(
			oid,
			columns,
			20,
			(/** @type {unknown} */ err, /** @type {any} */ table) => {
				if (err) reject(err);
				else resolve(table ?? {});
			}
		);
	});
}

/**
 * @param {any} session
 * @param {string} oid
 * @returns {Promise<Record<string, Record<string, any>>>}
 */
function snmpTable(session, oid) {
	return new Promise((resolve, reject) => {
		session.table(oid, 20, (/** @type {unknown} */ err, /** @type {any} */ table) => {
			if (err) reject(err);
			else resolve(table ?? {});
		});
	});
}

/** @param {unknown} value */
const textOf = (value) => {
	if (value === undefined || value === null) return '';
	if (Buffer.isBuffer(value)) return value.toString('utf8').replace(/\0+$/g, '').trim();
	return String(value).trim();
};

/** @param {unknown} value */
const numOf = (value) => {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'bigint') return Number(value);
	return null;
};

/**
 * Lit l'identité système, les ports (`IF-MIB` + `ifXTable` 64 bits) et le PoE (best-effort) d'un switch.
 * @param {Record<string, any>} config
 * @param {number} [timeoutMs]
 * @returns {Promise<import('./snmp.js').RawSwitch>}
 */
export async function readSwitch(config, timeoutMs = DEFAULT_TIMEOUT_MS) {
	const session = openSession(config, timeoutMs);
	try {
		const [sysVars, ifTable] = await Promise.all([
			snmpGet(session, [OID_SYS_DESCR, OID_SYS_UPTIME, OID_SYS_NAME]),
			snmpTableColumns(session, OID_IF_TABLE, IF_COLS)
		]);

		/** @param {number} i */
		const sysVal = (i) =>
			sysVars[i] && !snmp.isVarbindError(sysVars[i]) ? sysVars[i].value : undefined;
		const sysDescr = textOf(sysVal(0));
		const ticks = numOf(sysVal(1));
		const uptimeSeconds = ticks !== null && ticks >= 0 ? Math.floor(ticks / 100) : null;
		const sysName = textOf(sysVal(2));

		// Extensions 64 bits + alias + PoE standard + table d'adresses : facultatives (ignorées si le matériel ne les
		// expose pas).
		const [ifXRes, poeMainRes, poePortRes, baseRes, dot1dRes, dot1qRes] = await Promise.allSettled([
			snmpTableColumns(session, OID_IFX_TABLE, IFX_COLS),
			snmpTable(session, OID_POE_MAIN_TABLE),
			snmpTableColumns(session, OID_POE_PORT_TABLE, [6]),
			snmpTableColumns(session, OID_BASE_PORT_TABLE, [2]),
			snmpTableColumns(session, OID_DOT1D_FDB_TABLE, [2, 3]),
			snmpTableColumns(session, OID_DOT1Q_FDB_TABLE, [2, 3])
		]);
		/** @param {PromiseSettledResult<Record<string, any>>} result */
		const rowsOf = (result) => (result.status === 'fulfilled' ? result.value : {});

		const ifXTable = ifXRes.status === 'fulfilled' ? ifXRes.value : {};
		const poeMainTable = poeMainRes.status === 'fulfilled' ? poeMainRes.value : {};
		const poePortTable = poePortRes.status === 'fulfilled' ? poePortRes.value : {};

		// Budget PoE global (`pethMainPseTable` : col 2 = puissance nominale W, col 4 = consommée W).
		let poeMax = 0;
		let poeUsed = 0;
		let hasPoeMain = false;
		for (const row of Object.values(poeMainTable)) {
			const nom = numOf(row?.[2]);
			const cur = numOf(row?.[4]);
			if (nom !== null && nom > 0) {
				poeMax += nom;
				hasPoeMain = true;
			}
			if (cur !== null && cur >= 0) {
				poeUsed += cur;
				hasPoeMain = true;
			}
		}

		// État PoE par port (`pethPsePortTable`, clé `group.port`, col 6 = detectionStatus).
		/** @type {Map<number, number>} */
		const poeByPort = new Map();
		for (const [key, row] of Object.entries(poePortTable)) {
			const portNum = Number(key.split('.').at(-1));
			const status = numOf(row?.[6]);
			if (Number.isInteger(portNum) && portNum > 0 && status !== null) {
				poeByPort.set(portNum, status);
			}
		}

		/** @type {import('./snmp.js').RawPort[]} */
		const ports = [];
		const indices = Object.keys(ifTable)
			.map((key) => Number(key))
			.filter((n) => Number.isInteger(n) && n > 0)
			.sort((a, b) => a - b);

		let physicalOrdinal = 0;
		for (const index of indices) {
			const row = ifTable[String(index)] ?? {};
			const ext = ifXTable[String(index)] ?? {};
			const type = numOf(row[3]) ?? undefined;
			if (type === 6 || type === 62 || type === 69 || type === 117) physicalOrdinal += 1;

			const hcIn = toBigCounter(ext[6]);
			const hcOut = toBigCounter(ext[10]);
			const use64 = hcIn !== null && hcOut !== null;
			const highSpeed = numOf(ext[15]);
			const lowSpeed = numOf(row[5]);
			const speedMbps =
				highSpeed !== null && highSpeed > 0
					? highSpeed
					: lowSpeed !== null && lowSpeed > 0
						? Math.round(lowSpeed / 1e6)
						: 0;

			// Les switchs indexent PoE soit par ifIndex, soit par numéro séquentiel du port cuivre (1..N).
			const poeStatus =
				poeByPort.get(index) ??
				(physicalOrdinal ? poeByPort.get(physicalOrdinal) : undefined) ??
				null;

			ports.push({
				index,
				name: textOf(ext[1]) || textOf(row[2]) || `if${index}`,
				descr: textOf(row[2]),
				alias: textOf(ext[18]),
				type,
				adminStatus: numOf(row[7]) ?? undefined,
				operStatus: numOf(row[8]) ?? undefined,
				speedMbps,
				inOctets: use64 ? hcIn : toBigCounter(row[10]),
				outOctets: use64 ? hcOut : toBigCounter(row[16]),
				counterBits: use64 ? 64 : 32,
				inDiscards: numOf(row[13]),
				inErrors: numOf(row[14]),
				outDiscards: numOf(row[19]),
				outErrors: numOf(row[20]),
				poeStatus
			});
		}

		return {
			sysName,
			sysDescr,
			uptimeSeconds,
			poe: hasPoeMain ? { maxW: poeMax > 0 ? poeMax : null, usedW: poeUsed } : null,
			ports,
			fdb: fdbPorts({ base: rowsOf(baseRes), dot1d: rowsOf(dot1dRes), dot1q: rowsOf(dot1qRes) })
		};
	} catch (error) {
		throw sanitizeSnmpError(error);
	} finally {
		try {
			session.close();
		} catch {
			// Déjà fermé.
		}
	}
}

/**
 * Lecteur persistant par source SNMP : conserve le relevé précédent pour calculer les débits
 * et les erreurs récentes sans pic après un redémarrage.
 * @param {Record<string, any>} config
 * @param {string} sourceName
 * @param {(cfg: Record<string, any>) => Promise<import('./snmp.js').RawSwitch>} [reader]
 */
export function createSnmp(config, sourceName, reader = readSwitch) {
	/** @type {import('./snmp.js').SwitchSnapshot | null} */
	let previous = null;
	return async () => {
		const raw = await reader(config);
		const mapped = mapSwitch(raw, {
			sourceName,
			version: config.version === '3' ? '3' : '2c',
			watch: config.watch ?? [],
			allPorts: config.allPorts === true,
			previous
		});
		previous = mapped.snapshot;
		return mapped.data;
	};
}
