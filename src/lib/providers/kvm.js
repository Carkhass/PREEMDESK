import { t } from '#lib/i18n/t.js';

/**
 * Normalise l'état des KVM sur IP (PiKVM, JetKVM, NanoKVM) pour la carte `kvm`.
 */

/**
 * PiKVM (`/api/atx`, `/api/streamer`, `/api/msd`, `/api/info`).
 * @param {any} atxData
 * @param {any} streamerData
 * @param {any} msdData
 * @param {string} name
 * @param {{ href?: string | null, canControl?: boolean }} [opts]
 */
export function mapPikvm(
	atxData,
	streamerData,
	msdData,
	name,
	{ href = null, canControl = false } = {}
) {
	const atx = atxData?.result ?? atxData ?? {};
	const st = streamerData?.result?.streamer ?? streamerData?.result ?? streamerData ?? {};
	const msd = msdData?.result ?? msdData ?? {};
	const src = st.source ?? {};
	const res = src.resolution ?? st.resolution ?? {};
	const hdmiReady = Boolean(src.online ?? st.online ?? (res.width && res.height));
	const resolution =
		res.width && res.height
			? `${res.width}×${res.height}${res.fps ? ` @${Math.round(res.fps)}Hz` : ''}`
			: '';
	const atxPower =
		typeof atx?.leds?.power === 'boolean'
			? atx.leds.power
			: typeof atx?.enabled === 'boolean'
				? atx.enabled
				: null;
	const atxHdd = typeof atx?.leds?.hdd === 'boolean' ? atx.leds.hdd : null;
	const msdDrive = msd?.drive ?? {};
	const msdImage = String(msdDrive?.image?.name ?? msd?.image ?? '').trim();

	return {
		id: name,
		name,
		engine: 'PIKVM',
		online: true,
		atxPower,
		atxHdd,
		hdmiReady,
		resolution,
		clients: Number(st.clients ?? st.features?.clients ?? 0) || 0,
		msdConnected: Boolean(msdDrive?.connected),
		msdImage,
		hasSnapshot: hdmiReady,
		canControl: canControl && atx?.enabled !== false,
		href
	};
}

/**
 * JetKVM / NanoKVM (`/api/device/status` / `/api/vm/info` ou payloads JSON équivalents).
 * @param {any} data
 * @param {string} name
 * @param {{ href?: string | null, label?: 'JETKVM' | 'NANOKVM', hasSnapshot?: boolean }} [opts]
 */
export function mapJetkvm(data, name, { href = null, label = 'JETKVM', hasSnapshot = false } = {}) {
	const d = data?.data ?? data?.result ?? data ?? {};
	const video = d.video ?? d.hdmi ?? {};
	const width = Number(video.width ?? d.width ?? 0);
	const height = Number(video.height ?? d.height ?? 0);
	const resolution = width && height ? `${width}×${height}` : String(d.resolution ?? '');
	const hdmiReady = Boolean(video.ready ?? video.online ?? d.hdmiReady ?? resolution);
	const atxPower =
		typeof d.atxPower === 'boolean'
			? d.atxPower
			: typeof d.power === 'boolean'
				? d.power
				: typeof d.gpio?.power === 'boolean'
					? d.gpio.power
					: null;
	const msdImage = String(d.iso ?? d.msd?.image ?? d.virtualMedia ?? '').trim();

	return {
		id: name,
		name,
		engine: label,
		online: true,
		atxPower,
		atxHdd: typeof d.gpio?.hdd === 'boolean' ? d.gpio.hdd : null,
		hdmiReady,
		resolution,
		clients: Number(d.clients ?? 0) || 0,
		msdConnected: Boolean(msdImage || d.msdConnected),
		msdImage,
		hasSnapshot,
		canControl: false,
		href
	};
}

/**
 * Fusionne plusieurs KVM pour la carte `kvm`.
 * @param {any[]} items
 */
export function mergeKvms(items) {
	const kvms = items.filter(Boolean);
	return {
		kvms,
		online: kvms.filter((k) => k.online).length,
		total: kvms.length
	};
}

/**
 * Alertes POULS pour un KVM hors ligne.
 * @param {any[] | undefined} kvms
 */
export function kvmAlerts(kvms) {
	return (kvms ?? [])
		.filter((k) => k && k.online === false)
		.map((k) => ({
			id: `kvm:${k.id}`,
			title: `${k.name} · ${t('KVM hors ligne')}`,
			meta: k.engine,
			severity: /** @type {'warning'} */ ('warning'),
			href: k.href ?? undefined
		}));
}
