/**
 * La météo, par Open-Meteo : gratuite, sans clé ni compte. Une ville se convertit une fois en
 * coordonnées (géocodage d'Open-Meteo, lui aussi sans clé) ; des coordonnées données s'utilisent telles
 * quelles. Le serveur seul interroge le service, le navigateur ne reçoit que des valeurs prêtes.
 */

import { language, t } from '#lib/i18n/t.js';

const GEOCODING = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
/** Les prochaines heures de la carte moyenne, et l'horizon de « pluie dans 2 h ». */
const HOURS = 12;
const RAIN_AHEAD_HOURS = 6;
const RAIN_PERCENT = 50;
const DAYS = 5;

/**
 * Les codes météo de l'OMS, réunis en quelques familles, chacune son icône et son mot.
 * @param {number} code
 * @returns {{ kind: 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm', label: string }}
 */
export function weatherKind(code) {
	if (code === 0) return { kind: 'clear', label: t('dégagé') };
	if (code <= 2) return { kind: 'partly', label: t('éclaircies') };
	if (code === 3) return { kind: 'cloudy', label: t('couvert') };
	if (code === 45 || code === 48) return { kind: 'fog', label: t('brouillard') };
	if (code >= 51 && code <= 57) return { kind: 'drizzle', label: t('bruine') };
	if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
		return { kind: 'rain', label: code >= 80 ? t('averses') : t('pluie') };
	}
	if ((code >= 71 && code <= 77) || code === 85 || code === 86)
		return { kind: 'snow', label: t('neige') };
	if (code >= 95) return { kind: 'storm', label: t('orage') };
	return { kind: 'cloudy', label: t('nuageux') };
}

/** @param {unknown} value */
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
/** @param {unknown} value */
const round = (value) => {
	const n = num(value);
	return n === null ? null : Math.round(n);
};

/**
 * Ce qu'affiche la carte, à partir de la réponse d'Open-Meteo (`timeformat=unixtime`).
 * @param {any} raw
 * @param {string} place Le nom du lieu.
 * @param {number} [now] Millisecondes.
 */
export function mapWeather(raw, place, now = Date.now()) {
	const current = raw?.current ?? {};
	const code = num(current.weather_code) ?? 3;
	const hourly = raw?.hourly ?? {};
	const times = /** @type {number[]} */ (hourly.time ?? []);
	// L'heure en cours, puis les suivantes : `start` est la première qui n'est pas encore finie.
	const start = Math.max(
		0,
		times.findIndex((time) => time * 1000 + 3_600_000 > now)
	);
	const hours = times.slice(start, start + HOURS).map((time, i) => ({
		at: time * 1000,
		temp: round(hourly.temperature_2m?.[start + i]),
		rain: round(hourly.precipitation_probability?.[start + i]) ?? 0,
		kind: weatherKind(num(hourly.weather_code?.[start + i]) ?? 3).kind
	}));
	const soon = hours.slice(0, RAIN_AHEAD_HOURS).findIndex((hour) => hour.rain >= RAIN_PERCENT);
	const daily = raw?.daily ?? {};
	// Aujourd'hui est déjà dans l'heure en cours : les jours suivants, à partir de demain.
	const days = /** @type {number[]} */ (daily.time ?? []).slice(1, 1 + DAYS).map((time, i) => ({
		at: time * 1000,
		min: round(daily.temperature_2m_min?.[1 + i]),
		max: round(daily.temperature_2m_max?.[1 + i]),
		rain: round(daily.precipitation_probability_max?.[1 + i]) ?? 0,
		kind: weatherKind(num(daily.weather_code?.[1 + i]) ?? 3).kind
	}));
	return {
		place,
		temp: round(current.temperature_2m),
		feels: round(current.apparent_temperature),
		humidity: round(current.relative_humidity_2m),
		wind: round(current.wind_speed_10m),
		night: current.is_day === 0,
		...weatherKind(code),
		rainSoon: soon < 0 ? null : { inHours: soon, pct: hours[soon].rain },
		hours,
		days
	};
}

/**
 * L'adresse des prévisions d'un lieu.
 * @param {number} lat
 * @param {number} lon
 */
export function forecastUrl(lat, lon) {
	const params = new URLSearchParams({
		latitude: String(lat),
		longitude: String(lon),
		current:
			'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',
		hourly: 'temperature_2m,precipitation_probability,weather_code',
		daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
		timezone: 'auto',
		timeformat: 'unixtime',
		forecast_days: String(DAYS + 1)
	});
	return `${FORECAST}?${params}`;
}

/** @param {string} city */
export const geocodingUrl = (city) =>
	`${GEOCODING}?${new URLSearchParams({ name: city, count: '1', language: language(), format: 'json' })}`;

/**
 * Le client d'une source météo : `{ city }` ou `{ lat, lon }` (et `name` pour l'afficher).
 * @param {{ city?: string, lat?: number, lon?: number, name?: string }} config
 * @param {(url: string, options?: any) => Promise<any>} json
 */
export function createWeather(config, json) {
	/** @type {Promise<{ lat: number, lon: number, place: string }> | null} */
	let located = null;
	const locate = () => {
		if (typeof config.lat === 'number' && typeof config.lon === 'number') {
			return Promise.resolve({
				lat: config.lat,
				lon: config.lon,
				place: config.name ?? config.city ?? `${config.lat}, ${config.lon}`
			});
		}
		// Une ville se cherche une fois ; un échec se réessaie au relevé suivant.
		located ??= json(geocodingUrl(String(config.city)), { label: 'Open-Meteo' })
			.then((body) => {
				const found = body?.results?.[0];
				if (!found)
					throw new Error(
						t('Open-Meteo ne connaît pas la ville « {city} »', { city: config.city })
					);
				return { lat: found.latitude, lon: found.longitude, place: config.name ?? found.name };
			})
			.catch((error) => {
				located = null;
				throw error;
			});
		return located;
	};
	return async () => {
		const { lat, lon, place } = await locate();
		return mapWeather(await json(forecastUrl(lat, lon), { label: 'Open-Meteo' }), place);
	};
}
