/**
 * apcupsd (onduleurs APC, celui d'Unraid) : son serveur NIS (port 3551) répond à `status` par des lignes
 * « CLÉ : valeur unité ». Elles sont traduites en variables de NUT, pour que la carte Onduleur, son
 * historique et ses alertes restent les mêmes (`mapUps`, `nut.js`).
 *
 * Le protocole : chaque message est précédé de sa longueur sur deux octets (gros-boutiste) ; une longueur
 * nulle clôt la réponse.
 */

/** Les mots de `STATUS`, en drapeaux de `ups.status` de NUT. */
const FLAGS = /** @type {Record<string, string>} */ ({
	ONLINE: 'OL',
	ONBATT: 'OB',
	LOWBATT: 'LB',
	OVERLOAD: 'OVER',
	REPLACEBATT: 'RB',
	CHARGING: 'CHRG',
	TRIM: 'TRIM',
	BOOST: 'BOOST',
	CAL: 'CAL'
});

/** Clé d'apcupsd → variable de NUT, pour les valeurs chiffrées (l'unité est retirée). */
const NUMBERS = /** @type {Record<string, string>} */ ({
	BCHARGE: 'battery.charge',
	LOADPCT: 'ups.load',
	NOMPOWER: 'ups.realpower.nominal',
	LINEV: 'input.voltage',
	OUTPUTV: 'output.voltage',
	BATTV: 'battery.voltage',
	ITEMP: 'ups.temperature'
});

/**
 * Découpe une réponse NIS en messages. `done` : la longueur nulle finale est arrivée.
 * @param {Buffer} buffer
 * @returns {{ lines: string[], done: boolean }}
 */
export function decodeNis(buffer) {
	/** @type {string[]} */
	const lines = [];
	let at = 0;
	while (at + 2 <= buffer.length) {
		const size = buffer.readUInt16BE(at);
		if (size === 0) return { lines, done: true };
		if (at + 2 + size > buffer.length) break;
		lines.push(buffer.subarray(at + 2, at + 2 + size).toString('utf8'));
		at += 2 + size;
	}
	return { lines, done: false };
}

/** La commande `status`, préfixée de sa longueur. */
export const STATUS_REQUEST = Buffer.from([0, 6, ...Buffer.from('status')]);

/**
 * Les lignes de `status`, en onduleur à la manière de NUT : `{ name, vars }`.
 * @param {string[]} lines
 */
export function apcupsdVars(lines) {
	/** @type {Record<string, string>} */
	const raw = {};
	for (const line of lines) {
		const colon = line.indexOf(':');
		if (colon > 0) raw[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
	}
	/** @type {Record<string, string>} */
	const vars = {};
	for (const [key, name] of Object.entries(NUMBERS)) {
		const value = Number.parseFloat(raw[key] ?? '');
		if (Number.isFinite(value)) vars[name] = String(value);
	}
	const minutes = Number.parseFloat(raw.TIMELEFT ?? '');
	if (Number.isFinite(minutes)) vars['battery.runtime'] = String(Math.round(minutes * 60));
	if (raw.STATUS) {
		vars['ups.status'] = raw.STATUS.split(/\s+/)
			.map((word) => FLAGS[word])
			.filter(Boolean)
			.join(' ');
	}
	if (raw.MODEL) vars['device.model'] = raw.MODEL;
	vars['device.mfr'] = 'APC';
	return { name: raw.UPSNAME || 'apc', vars };
}
