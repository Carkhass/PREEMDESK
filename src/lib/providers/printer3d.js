import { t } from '#lib/i18n/t.js';

/**
 * Normalise l'état des imprimantes 3D (Bambu Lab, Moonraker/Klipper, OctoPrint) vers la carte
 * `printer3d`, le panneau POULS et les alertes.
 */

const numOrNull = (/** @type {unknown} */ v) =>
	typeof v === 'number' && Number.isFinite(v)
		? v
		: Number.isFinite(Number(v)) && v !== '' && v !== null
			? Number(v)
			: null;

/**
 * Traduit le code `gcode_state` Bambu Lab vers un état Preemdesk.
 * @param {string | undefined} code
 * @returns {'printing' | 'paused' | 'error' | 'idle'}
 */
function bambuState(code) {
	const up = String(code ?? '').toUpperCase();
	if (up === 'RUNNING' || up === 'PREPARE') return 'printing';
	if (up === 'PAUSE') return 'paused';
	if (up === 'FAILED') return 'error';
	return 'idle';
}

/**
 * Formate un nom de fichier gcode/3mf lisible (sans chemin ni extension `.gcode.3mf`).
 * @param {string | undefined} raw
 */
export function cleanPrintFile(raw) {
	const base = String(raw ?? '')
		.split(/[/\\]/)
		.pop()
		?.replace(/\.(gcode(\.3mf)?|3mf)$/i, '')
		.trim();
	return base || '';
}

/**
 * @param {Record<string, any>} print Objet `print` reçu en MQTT depuis Bambu Lab.
 * @param {string} name
 * @param {{ href?: string | null, hasSnapshot?: boolean }} [opts]
 */
export function mapBambuReport(print, name, { href = null, hasSnapshot = false } = {}) {
	const state = bambuState(print?.gcode_state);
	const rawPct = numOrNull(print?.mc_percent);
	const progress =
		state === 'idle' && (rawPct === null || rawPct === 100)
			? rawPct === 100
				? 100
				: 0
			: rawPct !== null
				? Math.max(0, Math.min(100, Math.round(rawPct)))
				: null;

	const fanRaw = numOrNull(print?.cooling_fan_speed);
	const fanPct = fanRaw !== null ? Math.round((fanRaw / 15) * 100) : null;

	/** @type {{ slot: string, material: string, color: string }[]} */
	const filaments = [];
	const amsUnits = Array.isArray(print?.ams?.ams) ? print.ams.ams : [];
	for (const unit of amsUnits) {
		for (const tray of Array.isArray(unit?.tray) ? unit.tray : []) {
			const mat = String(tray?.tray_type ?? '').trim();
			if (!mat) continue;
			const hex = String(tray?.tray_color ?? '').slice(0, 6);
			filaments.push({
				slot: `${Number(unit?.id ?? 0) + 1}-${Number(tray?.id ?? 0) + 1}`,
				material: mat,
				color: /^[0-9a-fA-F]{6}$/.test(hex) ? `#${hex}` : '#8a8a8a'
			});
		}
	}
	if (!filaments.length && print?.vt_tray?.tray_type) {
		const hex = String(print.vt_tray.tray_color ?? '').slice(0, 6);
		filaments.push({
			slot: 'EXT',
			material: String(print.vt_tray.tray_type),
			color: /^[0-9a-fA-F]{6}$/.test(hex) ? `#${hex}` : '#8a8a8a'
		});
	}

	const remMin = numOrNull(print?.mc_remaining_time);
	const layer = numOrNull(print?.layer_num);
	const totalLayers = numOrNull(print?.total_layer_num);

	return {
		id: name,
		name,
		engine: 'BAMBU',
		state,
		online: true,
		file: cleanPrintFile(print?.subtask_name || print?.gcode_file),
		progress,
		layer,
		totalLayers,
		remainingMin: remMin !== null && remMin > 0 ? Math.round(remMin) : null,
		nozzle:
			numOrNull(print?.nozzle_temper) !== null ? Math.round(Number(print.nozzle_temper)) : null,
		nozzleTarget:
			numOrNull(print?.nozzle_target_temper) !== null
				? Math.round(Number(print.nozzle_target_temper))
				: null,
		bed: numOrNull(print?.bed_temper) !== null ? Math.round(Number(print.bed_temper)) : null,
		bedTarget:
			numOrNull(print?.bed_target_temper) !== null
				? Math.round(Number(print.bed_target_temper))
				: null,
		chamber:
			numOrNull(print?.chamber_temper) !== null ? Math.round(Number(print.chamber_temper)) : null,
		fanPct,
		filaments: filaments.slice(0, 8),
		error:
			state === 'error'
				? String(print?.print_error || print?.fail_reason || t('Erreur d’impression'))
				: '',
		hasSnapshot,
		href
	};
}

/**
 * Moonraker / Klipper (`/printer/objects/query?print_stats&virtual_sdcard&extruder&heater_bed&display_status&fan`).
 * @param {any} queryData
 * @param {any} webcamsData
 * @param {string} name
 * @param {{ href?: string | null }} [opts]
 */
export function mapMoonraker(queryData, webcamsData, name, { href = null } = {}) {
	const st = queryData?.result?.status ?? queryData?.status ?? {};
	const ps = st.print_stats ?? {};
	const sd = st.virtual_sdcard ?? {};
	const ext = st.extruder ?? {};
	const bed = st.heater_bed ?? {};
	const fan = st.fan ?? {};

	const rawState = String(ps.state ?? '').toLowerCase();
	const state =
		rawState === 'printing'
			? 'printing'
			: rawState === 'paused'
				? 'paused'
				: rawState === 'error'
					? 'error'
					: 'idle';

	const sdProg = numOrNull(sd.progress ?? st.display_status?.progress);
	const progress = sdProg !== null ? Math.round(sdProg * 100) : state === 'idle' ? 0 : null;
	const printDur = numOrNull(ps.print_duration);
	let remainingMin = null;
	if (state === 'printing' && printDur !== null && sdProg !== null && sdProg > 0.03 && sdProg < 1) {
		remainingMin = Math.max(1, Math.round((printDur / sdProg - printDur) / 60));
	}

	const cams = Array.isArray(webcamsData?.result?.webcams) ? webcamsData.result.webcams : [];
	const hasSnapshot = Boolean(cams[0]?.snapshot_url);

	return {
		id: name,
		name,
		engine: 'KLIPPER',
		state,
		online: true,
		file: cleanPrintFile(ps.filename),
		progress,
		layer: numOrNull(ps.info?.current_layer),
		totalLayers: numOrNull(ps.info?.total_layer),
		remainingMin,
		nozzle: numOrNull(ext.temperature) !== null ? Math.round(Number(ext.temperature)) : null,
		nozzleTarget: numOrNull(ext.target) !== null ? Math.round(Number(ext.target)) : null,
		bed: numOrNull(bed.temperature) !== null ? Math.round(Number(bed.temperature)) : null,
		bedTarget: numOrNull(bed.target) !== null ? Math.round(Number(bed.target)) : null,
		chamber: null,
		fanPct: numOrNull(fan.speed) !== null ? Math.round(Number(fan.speed) * 100) : null,
		filaments: [],
		error: state === 'error' ? String(ps.message || t('Erreur Klipper')) : '',
		hasSnapshot,
		href
	};
}

/**
 * OctoPrint (`/api/job` + `/api/printer`).
 * @param {any} jobData
 * @param {any} printerData
 * @param {string} name
 * @param {{ href?: string | null, hasSnapshot?: boolean }} [opts]
 */
export function mapOctoprint(
	jobData,
	printerData,
	name,
	{ href = null, hasSnapshot = false } = {}
) {
	const rawState = String(jobData?.state ?? '').toLowerCase();
	const state = rawState.includes('error')
		? 'error'
		: rawState.includes('paus')
			? 'paused'
			: rawState.includes('printing')
				? 'printing'
				: 'idle';

	const comp = numOrNull(jobData?.progress?.completion);
	const leftSec = numOrNull(jobData?.progress?.printTimeLeft);
	const temps = printerData?.temperature ?? {};
	const tool0 = temps.tool0 ?? {};
	const bed = temps.bed ?? {};

	return {
		id: name,
		name,
		engine: 'OCTOPRINT',
		state,
		online: true,
		file: cleanPrintFile(jobData?.job?.file?.display || jobData?.job?.file?.name),
		progress: comp !== null ? Math.round(comp) : state === 'idle' ? 0 : null,
		layer: null,
		totalLayers: null,
		remainingMin: leftSec !== null && leftSec > 0 ? Math.max(1, Math.round(leftSec / 60)) : null,
		nozzle: numOrNull(tool0.actual) !== null ? Math.round(Number(tool0.actual)) : null,
		nozzleTarget: numOrNull(tool0.target) !== null ? Math.round(Number(tool0.target)) : null,
		bed: numOrNull(bed.actual) !== null ? Math.round(Number(bed.actual)) : null,
		bedTarget: numOrNull(bed.target) !== null ? Math.round(Number(bed.target)) : null,
		chamber: null,
		fanPct: null,
		filaments: [],
		error: state === 'error' ? String(jobData?.state || t('Erreur OctoPrint')) : '',
		hasSnapshot,
		href
	};
}

/**
 * Fusionne plusieurs imprimantes 3D pour la carte `printer3d`.
 * @param {any[]} items
 */
export function mergePrinters(items) {
	const printers = items.filter(Boolean);
	return {
		printers,
		printing: printers.filter((p) => p.state === 'printing').length,
		errors: printers.filter((p) => p.state === 'error' || !p.online).length
	};
}

/**
 * Alertes POULS pour les imprimantes 3D en erreur ou hors ligne.
 * @param {any[] | undefined} printers
 */
export function printerAlerts(printers) {
	return (printers ?? [])
		.filter((p) => p && (p.state === 'error' || p.online === false))
		.map((p) => ({
			id: `printer3d:${p.id}`,
			title: `${p.name} · ${p.online === false ? t('hors ligne') : t('erreur d’impression')}`,
			meta: p.error || p.file || p.engine,
			severity: /** @type {'warning' | 'critical'} */ ('warning'),
			href: p.href ?? undefined
		}));
}
