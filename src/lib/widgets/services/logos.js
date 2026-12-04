/**
 * Les logos des services, redessinés pour Preemdesk : un cadre de 24 × 24, deux tons, ceux du thème. Chaque
 * tracé commence par sa forme. À l'accent : `a` verre (contour et fond teinté), `s` plein, `l` trait. À la
 * secondaire : `b` verre, `t` plein, `m` trait, `f` plein effacé, `g` trait effacé. Les marques restent à
 * leurs projets.
 */
/**
 * Un cercle.
 * @param {number} x
 * @param {number} y
 * @param {number} r
 */
const o = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
/**
 * Un polygone tourné autour du centre.
 * @param {number[][]} points
 * @param {number} angle
 */
const turn = (points, angle) => {
	const [c, s] = [Math.cos(angle), Math.sin(angle)];
	const at = (/** @type {number} */ v) => Math.round((12 + v) * 100) / 100;
	return `M${points.map(([x, y]) => `${at(x * c - y * s)} ${at(x * s + y * c)}`).join('L')}Z`;
};
const COG = (() => {
	const points = Array.from({ length: 8 }, (_, i) =>
		[
			[-0.29, 8.6],
			[-0.2, 10.9],
			[0.2, 10.9],
			[0.29, 8.6]
		].map(([d, r]) => [r * Math.sin((i * Math.PI) / 4 + d), -r * Math.cos((i * Math.PI) / 4 + d)])
	).flat();
	return turn(points, 0);
})();
const PLATE = 'M5 1.8H19L22.2 5V19L19 22.2H5L1.8 19V5Z';
const RING = o(12, 12, 10.2);
const HULL = 'M1.8 12.8H17.4L19.6 9.6L22.4 12L19.6 15L15.6 20.4H6.6L2.8 17Z';

/** @type {Record<string, string[]>} */
export const LOGOS = {
	proxmox: [
		'a M1.6 4.4H6.2L11.1 12L6.2 19.6H1.6L6.5 12Z',
		'b M22.4 4.4H17.8L12.9 12L17.8 19.6H22.4L17.5 12Z',
		't M8.8 3h6.4L12 8.2z',
		's M8.8 21h6.4L12 15.8z'
	],
	unraid: [
		's M1.6 7H4.2V17H1.6Z',
		's M6.2 13.6H8.8V21.4H6.2Z',
		's M10.7 7H13.3V17H10.7Z',
		't M15.2 2.6H17.8V10.4H15.2Z',
		't M19.8 7H22.4V17H19.8Z'
	],
	'node-exporter': [
		'a M12 1.8L14.6 6.4L17 5L19.4 10.4L17.6 15H6.4L4.6 10.4L7 5L9.4 6.4Z',
		'm M5.4 18.4H18.6',
		'm M8 22H16'
	],
	glances: [
		'l M20.6 6.8L16.4 2.6H7.6L2.6 7.6V16.4L7.6 21.4H16.4L21.4 16.6V12.4H18.4',
		't M7.4 7L10.6 9.2H13.4L16.6 7V13L12 17.6L7.4 13Z'
	],
	truenas: [
		'a M2 7L10.6 2.6V7.2L2 11.6Z',
		'b M22 7L13.4 2.6V7.2L22 11.6Z',
		'b M2 12.4L10.6 16.8V21.4L2 17Z',
		'a M22 12.4L13.4 16.8V21.4L22 17Z',
		't M12 9.4L17 12L12 14.6L7 12Z'
	],
	synology: [
		'a M3 2H18.8L21 4.2V22H3Z',
		'm M7.6 6V15.4',
		'm M12 6V15.4',
		'm M16.4 6V15.4',
		's M6.6 18H12.6V19.8H6.6Z'
	],
	pbs: [
		'a M2 2.4H6.4L10.8 8.6L6.4 14.8H2L6.4 8.6Z',
		'b M22 2.4H17.6L13.2 8.6L17.6 14.8H22L17.6 8.6Z',
		'l M2.4 17.4V21.6H21.6V17.4'
	],
	uptimekuma: [
		'a M2 14.8L3.6 8L8.4 3.2H15.6L20.4 8L22 14.8L18.8 20.8H5.2Z',
		't M7.4 15L8.6 11L10.6 9H13.4L15.4 11L16.6 15L14.8 17H9.2Z'
	],
	gatus: [`a ${COG}`, 'm M12 7.4V16.6M7.4 12H16.6'],
	scrutiny: [
		'a M1.6 6.6H10.4V13L8 17.4H4.6L1.6 13Z',
		'b M22.4 6.6H13.6V13L16 17.4H19.4L22.4 13Z',
		'l M10.4 8.6H13.6'
	],
	beszel: [
		'a M3.6 2H15.2L19.4 6V9L16.8 11.8L21 15.2V18.4L17.2 22H3.6Z',
		'm M8 7.2H14.4',
		'm M8 16.6H15.6'
	],
	portainer: [
		'a M3.6 2H15.6L20.4 6.6V10.8L16 14.8H9.8V22H3.6Z',
		'l M9.4 8.4H14.6',
		't M15.6 17.4H20.8V22.6H15.6Z'
	],
	docker: [
		`a ${HULL}`,
		't M3.6 8.2H6.4V11H3.6Z',
		't M7.6 8.2H10.4V11H7.6Z',
		't M11.6 8.2H14.4V11H11.6Z',
		't M7.6 4.2H10.4V7H7.6Z',
		't M11.6 4.2H14.4V7H11.6Z'
	],
	wud: [`a ${HULL}`, 't M9 1.6L14.4 7H10.6V11H7.4V7H3.6Z'],
	cup: ['a M2.4 9H17V16L13.6 21H5.8L2.4 16Z', 'l M17 11H21.6V15.6H17', 'm M7 2V6M12.4 2V6'],
	sensors: [
		'a M9 1.8H15V12.6L18 15.6V19.4L15.2 22.2H8.8L6 19.4V15.6L9 12.6Z',
		'm M12 6V16',
		`t ${o(12, 17.4, 2.3)}`
	],
	sonarr: [`a ${RING}`, 'l M5 5L9 9M19 5L15 9M5 19L9 15M19 19L15 15', `t ${o(12, 12, 3.6)}`],
	radarr: ['a M2.6 2H6.4L21.8 10.2V13.8L6.4 22H2.6Z', 't M8 7L17 12L8 17Z'],
	lidarr: [
		`a ${RING}`,
		'm M12 2L9.4 9M22 12L15 9.4M12 22L14.6 15M2 12L9 14.6',
		`t ${o(12, 12, 2.9)}`
	],
	overseerr: [
		'a M1.4 12L6.3 5.2H17.7L22.6 12L17.7 18.8H6.3Z',
		`b ${o(12, 12, 3.8)}`,
		't M12 10.4L13.6 12L12 13.6L10.4 12Z'
	],
	audiobookshelf: [
		'l M3.4 14V9.6L9 3H15L20.6 9.6V14',
		's M1.4 13H5.4V21H1.4Z',
		's M18.6 13H22.6V21H18.6Z',
		'm M8.4 11V21M12 9.4V21M15.6 11V21'
	],
	immich: [0, 1, 2, 3, 4].map(
		(i) =>
			`${i % 2 ? 'b' : 'a'} ${turn(
				[
					[0, -1.9],
					[3.1, -4.6],
					[2.3, -10.2],
					[-2.3, -10.2],
					[-3.1, -4.6]
				],
				i * Math.PI * 0.4
			)}`
	),
	nextcloud: [`a ${o(12, 12, 4.8)}`, `b ${o(3.9, 12, 2.4)}`, `b ${o(20.1, 12, 2.4)}`],
	paperless: [
		'a M21 2L22 8.8L18 16L10.2 19.4L9.2 12.8L13 6.4Z',
		'b M2.4 9.4L6.6 12.4L7.4 18.6L3.4 15.6Z',
		'l M8.4 22.6L10 18.4L16 9.8'
	],
	prowlarr: [
		'a M2.6 3L7.6 5.4H16.4L21.4 3V13L16.6 20.6H7.4L2.6 13Z',
		'm M12 5V9.4',
		't M5.8 10.6L10.4 12V14.4H8Z',
		't M18.2 10.6L13.6 12V14.4H16Z',
		't M10.2 16.6H13.8L12 18.6Z'
	],
	tautulli: [
		'l M4.6 19.4L12 12.6L19.4 4.6',
		'm M5 6L9 15.6L19 18.6',
		`s ${o(4.6, 19.4, 2.6)}`,
		`s ${o(19.4, 4.6, 2.6)}`,
		`s ${o(12.4, 12, 2.4)}`,
		`t ${o(5, 6, 2.6)}`,
		`t ${o(19, 18.6, 2.6)}`
	],
	jellyfin: ['a M12 1.8L22.4 19.6L20.8 22H3.2L1.6 19.6Z', 't M12 10L16.6 17.6L16 18.6H8L7.4 17.6Z'],
	emby: ['a M12 1.5L22.5 12L12 22.5L1.5 12Z', 't M9.4 7L17 12L9.4 17Z'],
	navidrome: [
		`a ${RING}`,
		'm M6 9.2A6.6 6.6 0 0 1 9.2 6M18 14.8A6.6 6.6 0 0 1 14.8 18',
		`t ${o(12, 12, 2.6)}`
	],
	plex: [`a ${PLATE}`, 't M7.6 5H12.2L17 12L12.2 19H7.6L12.2 12Z'],
	qbittorrent: [
		'a M6.8 1.5H17.2L22.5 6.8V17.2L17.2 22.5H6.8L1.5 17.2V6.8Z',
		'l M10.5 9.2H7.2L5.9 10.5V14L7.2 15.3H10.5M10.5 8.2V19.2',
		'm M13.5 4.8V15.3H16.8L18.1 14V10.5L16.8 9.2H13.5'
	],
	transmission: [
		'a M4 11.6H20L22.4 22H1.6Z',
		't M5 1.8H19V5.6H5Z',
		'm M12 5V15',
		't M7.8 13.8H16.2L12 19Z'
	],
	deluge: [
		'a M12 1.6L20 12.6V17.6L16.4 22H7.6L4 17.6V12.6Z',
		'm M8 14.6V16.2L9.8 18.2H13.8L16 16V13.4L13.8 11.8'
	],
	sabnzbd: ['a M6.4 1.8H17.6V9.4H22L12 22.2L2 9.4H6.4Z', 't M3.6 10.8H20.4V14.8H3.6Z'],
	nzbget: [`a ${RING}`, 't M9.4 5.4H14.6V11.4H18.6L12 18.8L5.4 11.4H9.4Z'],
	cloudflare: [
		'a M5.4 19L1.8 16.4V13.4L5 10.8L7.8 6.2L12.6 4.6L17 7.8L18.2 11.6H20.4L22.4 14V19Z',
		'm M1.8 15.2H14.4L16.8 12.8'
	],
	tailscale: [
		`s ${o(4.4, 12, 2.6)}`,
		`s ${o(12, 12, 2.6)}`,
		`s ${o(19.6, 12, 2.6)}`,
		`t ${o(12, 19.6, 2.6)}`,
		...[
			[4.4, 4.4],
			[12, 4.4],
			[19.6, 4.4],
			[4.4, 19.6],
			[19.6, 19.6]
		].map(([x, y]) => `f ${o(x, y, 2.6)}`)
	],
	headscale: [
		`s ${o(3.4, 12, 2.6)}`,
		`f ${o(8.2, 9.2, 1.3)}`,
		`f ${o(8.2, 14.8, 1.3)}`,
		'l M14 5.6H11.4V18.4H14M20 5.6H22.6V18.4H20',
		`t ${o(14.8, 12, 1.7)}`,
		`t ${o(19.2, 12, 1.7)}`
	],
	freebox: [`a ${PLATE}`, 'm M16 5.6H13.4L11.2 7.8V19.4M7.6 11.6H15'],
	opnsense: ['a M6.2 1.8H17L22.2 7V17H17V22.2H12L6.2 17H1.8V6.2H6.2Z', 'm M7.8 7.8H16.2V16.2H7.8Z'],
	unifi: [
		'a M2.8 2H8.2V12.8L10.4 15.2H13.6L15.8 12.8V8.4H21.2V15.6L16.4 22H8.8L2.8 16Z',
		't M15.2 3.8H17.6V6.2H15.2Z',
		't M18.8 1.4H21.2V3.8H18.8Z'
	],
	openwrt: [
		'l M1.8 8.6L7.4 3H16.6L22.2 8.6',
		'm M5.8 12L9.2 8.6H14.8L18.2 12',
		`t ${o(12, 14.8, 2.2)}`,
		'l M3.6 14.6V16.8L8.4 21.6H15.6L20.4 16.8V14.6'
	],
	adguard: [
		'a M12 1.6L21.4 4.6V12.6L17.8 18.2L12 22.4L6.2 18.2L2.6 12.6V4.6Z',
		'm M7.2 11.6L11 15.4L17.2 8'
	],
	pihole: [
		'a M12 7.6L20.2 12.2V17.4L12 22.6L3.8 17.4V12.2Z',
		't M11.6 6.6L5.6 1.4H10.4L12.4 4.4L14.2 2.2L18.8 1.4L16 6Z',
		'm M7.6 13H16.4M10.2 13V18.6M13.8 13V18.6'
	],
	technitium: [
		`a ${PLATE}`,
		'm M6 7.4H18M12 7.4V18.6',
		's M5.2 14.4H8.4V17.6H5.2Z',
		's M15.6 14.4H18.8V17.6H15.6Z'
	],
	caddy: [
		`l ${o(12, 12, 10)}`,
		'b M7.4 11.2H16.6V17.6H7.4Z',
		'm M9.4 11V8.4L11 6.6H13L14.6 8.4V11',
		`s ${o(19.6, 5.6, 2.9)}`,
		`s ${o(5, 19, 2.9)}`
	],
	crowdsec: [
		'f M0.8 22.6V13.6L3 10.6L5.6 13.6V22.6Z',
		'f M23.2 22.6V13.6L21 10.6L18.4 13.6V22.6Z',
		'a M7.8 22.2V13L6 9.6V4.8L8 1.6L10.4 4.8H13.6L16 1.6L18 4.8V9.6L16.2 13V22.2Z',
		't M6 7.2H18V10.6H13.4L12 9.4L10.6 10.6H6Z'
	],
	npm: ['a M12 1.5L21.6 6.8V17.2L12 22.5L2.4 17.2V6.8Z', 'm M8.2 17V7L15.8 17V7'],
	traefik: [
		'l M22.2 16.8H18L7 7.2H4.4L1.8 9.8V14.2L4.4 16.8H7L11 13.4',
		'm M13.2 11.4L18 7.2H19.6L22.2 9.8V12.6H14'
	],
	nut: [
		'a M12 1.6L20.6 7.6V14.6L12 22.4L3.4 14.6V7.6Z',
		't M13.8 4.6L7 13H11.2L10 19.4L17 10.8H12.8Z'
	],
	apcupsd: [
		'a M1.8 5.4H19V18.6H1.8Z',
		's M20.4 9H23V15H20.4Z',
		't M11.4 7L6.6 12.8H9.8L8.8 17.2L14.2 11.2H11Z'
	],
	frigate: [
		'a M1.4 8L7.4 3.6L12 9.4L16.6 3.6L22.6 8L16.8 8.8L12 17L7.2 8.8Z',
		`t ${o(12, 20.6, 2.2)}`
	],
	homeassistant: [
		'a M12 1.6L22.4 12V21.8H1.6V12Z',
		'm M12 22V9.6M12 18.4L7.4 14M12 19.6L16.6 15.2',
		`t ${o(12, 8.8, 2)}`,
		`t ${o(7, 13.6, 1.8)}`,
		`t ${o(17, 14.8, 1.8)}`
	],
	weather: [
		`t ${o(8, 8, 3.4)}`,
		'm M8 1V2.8M1 8H2.8M3 3L4.4 4.4M13 3L11.6 4.4',
		'a M5.8 21.6L2.8 19V16.4L5.8 14L9 11H14L17 14H19.4L22.2 16.6V19L20 21.6Z'
	],
	miniflux: ['l M3.4 20.4V4.6M3.4 8L6.2 5.2H9.2L12 8V20.4', 'm M12 8L14.8 5.2H17.8L20.6 8V20.4'],
	freshrss: [
		`s ${o(12, 12, 3)}`,
		'l M12 1.8A10.2 10.2 0 0 1 22.2 12',
		'm M12 6.4A5.6 5.6 0 0 1 17.6 12',
		'g M12 22.2A10.2 10.2 0 0 1 12 1.8M12 17.6A5.6 5.6 0 0 1 12 6.4'
	],
	api: [
		'l M8.6 2.6H6L4.4 4.2V9.8L2.2 12L4.4 14.2V19.8L6 21.4H8.6',
		'm M15.4 2.6H18L19.6 4.2V9.8L21.8 12L19.6 14.2V19.8L18 21.4H15.4',
		't M10.8 10.8H13.2V13.2H10.8Z'
	],
	// Le modèle de l'assistant : une bulle, une étincelle.
	llm: [
		'a M3 4H21V16H11L6 20.5V16H3Z',
		't M12 6.2L13.1 8.9L15.8 10L13.1 11.1L12 13.8L10.9 11.1L8.2 10L10.9 8.9Z'
	],
	ical: [
		'a M2 4.4H22V22H2Z',
		'l M7.2 1.4V6.4M16.8 1.4V6.4',
		'm M2 10H22',
		't M13.2 13.2H18.2V18.2H13.2Z'
	],
	'speedtest-tracker': [
		'a M7 10.4L5 1.8H9.2L11.2 9H12.8L14.8 1.8H19L17 10.4L20 13.6V18L16.4 22.2H7.6L4 18V13.6Z',
		't M7.6 13.6H10.2V16.2H7.6Z',
		't M13.8 13.6H16.4V16.2H13.8Z',
		't M10.6 18.2H13.4L12 20Z'
	],
	myspeed: [
		'a M4.2 20L1.8 15.4V10L7.2 3.6H16.8L22.2 10V15.4L19.8 20Z',
		'm M12 15L17 8.6',
		`t ${o(12, 15.4, 2.4)}`,
		'l M5 13H7.4M12 6V8.4'
	],
	gitea: [
		'a M7 5.6H22L20.6 15.6L17 20.6H10.8L7 14.8Z',
		'l M7 8H2L4 14L8 15.6',
		't M14.4 8.2L18.6 12.4L14.4 16.6L10.2 12.4Z'
	],
	forgejo: [
		'l M7 18V10.6L12 5.2H16',
		'm M7 16.6L11.4 12.4H16',
		`a ${o(18.8, 5.2, 2.5)}`,
		`b ${o(18.8, 12.4, 2.5)}`,
		`a ${o(7, 19.4, 2.5)}`
	],
	bazarr: [
		'a M4.6 3.6H19.4L22.2 6.4V17.6L19.4 20.4H4.6L1.8 17.6V6.4Z',
		'm M5.6 15.8H11M13.4 15.8H18.4',
		'm M8 11.8H16'
	],
	healthchecks: ['l M1.4 14H5.6L10 2.8L12.6 15', 'm M12 13.6L14.6 21.4L17.4 10.2L18.8 14H22.6'],
	syncthing: [
		`a ${RING}`,
		'm M13.2 13.2L18 7.6M13.2 13.2L5.6 12.4M13.2 13.2L16 18.4',
		`t ${o(13.2, 13.2, 2)}`,
		`t ${o(17.8, 7.8, 1.9)}`,
		`t ${o(6, 12.4, 1.9)}`,
		`t ${o(15.8, 18.2, 1.9)}`
	],
	slskd: [
		'a M22.4 2L13.4 3.8L6.2 9.4L3.6 16.8L7.6 15.8L8.6 18L14.4 14.4L14.8 11.4L18.6 9.6Z',
		'm M1.8 22.4L13.4 9.6'
	],
	minecraft: [
		'b M12 1.8L21.8 7L12 12.2L2.2 7Z',
		'a M2.2 7L12 12.2V22.2L2.2 17Z',
		'a M21.8 7L12 12.2V22.2L21.8 17Z'
	],
	n8n: [
		'l M6 12H7.6M12.2 11.4L17.4 7.4M12.2 12.6L17.4 16.6',
		`a ${o(3.8, 12, 2.3)}`,
		`a ${o(10, 12, 2.3)}`,
		`b ${o(19.6, 6, 2.5)}`,
		`b ${o(19.6, 18, 2.5)}`
	],
	metube: [
		'a M4.6 3.2H19.4L22.2 6V18L19.4 20.8H4.6L1.8 18V6Z',
		't M7.4 6.8H16.6L12 13.6Z',
		'm M7.4 16.8H16.6'
	],
	droppedneedle: [`a ${o(10.2, 13.2, 8.6)}`, `t ${o(10.2, 13.2, 2.4)}`, 'm M21 1.6V9.4L15.2 15.2'],
	fitness: [
		'm M8 12H16',
		'a M1.8 8.6H4.6V15.4H1.8Z',
		'a M22.2 8.6H19.4V15.4H22.2Z',
		'a M5 5.4H8.6V18.6H5Z',
		'a M19 5.4H15.4V18.6H19Z'
	],
	vaultwarden: [`a ${COG}`, 'm M7.4 7.6L12 17L16.6 7.6'],
	grafana: [
		`a ${COG}`,
		'm M16.6 12.6L14.8 8.6L11 7.2L7.4 10V14L10.4 16.8L13.6 15.6L13.4 12.6L11.4 12.4'
	],
	readarr: [`a ${RING}`, 'b M5.8 8.4L12 10.4L18.2 8.4V15.4L12 17.6L5.8 15.4Z', 'm M12 10V17.6'],
	calibre: [
		'a M2 5.2L3.8 3.4H8V20.6H2Z',
		'b M10.3 9.2L11.8 7.6H14.3V20.6H10.3Z',
		'a M16.3 8.1L19.3 7.2L22.4 19.5L19.3 20.4Z',
		'm M2 7.8H8'
	],
	github: [
		`a ${RING}`,
		't M7 6.4L10 8H14L17 6.4V12.8L14.8 15.4H14.4V20H9.6V15.4H9.2L7 12.8Z',
		'm M9.8 18.4H7.8L6.2 16.4'
	],
	internet: [`a ${RING}`, 'm M2 12H22M12 2L7.4 7.4V16.6L12 22L16.6 16.6V7.4Z'],
	house: ['a M12 2L22.4 11.4V22H1.6V11.4Z', 't M9 14H15V22H9Z'],
	machine: [
		'a M2.4 2.6H21.6V10.6H2.4Z',
		'a M2.4 13.4H21.6V21.4H2.4Z',
		't M5 5.3H7.6V7.9H5Z',
		't M5 16.1H7.6V18.7H5Z',
		'm M11.4 6.6H18.6M11.4 17.4H18.6'
	],
	nas: [
		'a M3.4 1.8H20.6V22.2H3.4Z',
		'b M7 5.2H17V9H7Z',
		'b M7 11.8H17V15.6H7Z',
		's M6.4 18H11V19.8H6.4Z'
	],
	vpn: [
		'a M3 10.4H21V22H3Z',
		'l M7 10.4V6L10 2.4H14L17 6V10.4',
		't M10.2 13.2H13.8V15.8L14.8 19.2H9.2L10.2 15.8Z'
	],
	mqtt: [`s ${o(4.8, 19.2, 2.8)}`, 'l M2 11.4A10.6 10.6 0 0 1 12.6 22', 'm M2 4A18 18 0 0 1 20 22'],
	router: [
		'a M1.8 13H22.2V21H1.8Z',
		'l M5.8 13V3.6M18.2 13V3.6',
		't M5 15.8H7.4V18.2H5Z',
		't M9.4 15.8H11.8V18.2H9.4Z',
		'm M9 7.6A4.6 4.6 0 0 1 15 7.6'
	],
	camera: [
		'a M1.8 6H14.6L16.8 8.2V15.8L14.6 18H1.8Z',
		'b M16.8 10.4L22.4 7V17L16.8 13.6Z',
		`t ${o(8.8, 12, 2.7)}`
	],
	service: [
		'a M5.2 5.2H18.8V18.8H5.2Z',
		'l M9 1.4V5M15 1.4V5M9 19V22.6M15 19V22.6M1.4 9H5M1.4 15H5M19 9H22.6M19 15H22.6',
		't M9.4 9.4H14.6V14.6H9.4Z'
	]
};

/** Les autres façons de nommer un service. @type {Record<string, string>} */
const ALIASES = {
	abs: 'audiobookshelf',
	agenda: 'ical',
	apc: 'apcupsd',
	calendrier: 'ical',
	cameras: 'camera',
	cloudflared: 'cloudflare',
	diskstation: 'synology',
	dsm: 'synology',
	gluetun: 'vpn',
	haos: 'homeassistant',
	hass: 'homeassistant',
	jellyseerr: 'overseerr',
	kuma: 'uptimekuma',
	meteo: 'weather',
	mosquitto: 'mqtt',
	nginx: 'npm',
	nginxproxymanager: 'npm',
	onduleur: 'nut',
	prometheus: 'node-exporter',
	proxmoxbackup: 'pbs',
	proxmoxbackupserver: 'pbs',
	pve: 'proxmox',
	qbit: 'qbittorrent',
	sab: 'sabnzbd',
	seerr: 'overseerr',
	sondes: 'sensors',
	soulseek: 'slskd',
	speedtest: 'speedtest-tracker',
	ubiquiti: 'unifi',
	whatsupdocker: 'wud',
	wireguard: 'vpn'
};

/** Des noms de choses, pas de services : « NAS Synology » est un Synology. */
const GENERIC = new Set([
	'api',
	'camera',
	'cameras',
	'house',
	'internet',
	'machine',
	'nas',
	'router',
	'service',
	'vpn'
]);

const BY_NAME = new Map([
	...Object.keys(LOGOS).map((id) => /** @type {const} */ ([id.replace('-', ''), id])),
	...Object.entries(ALIASES)
]);

/**
 * Le logo qu'un nom désigne : ses mots entiers, les plus longs d'abord (« Proxmox Backup » avant « Proxmox »),
 * un numéro final en moins (« pve2 »), un service avant un nom de chose. Jamais un bout de mot : « Backup »
 * n'est pas Cup.
 * @param {string} name
 * @returns {string | undefined}
 */
function named(name) {
	const words = name
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
	/** @type {string | undefined} */
	let generic;
	for (let length = words.length; length > 0; length--) {
		for (let start = 0; start + length <= words.length; start++) {
			const word = words.slice(start, start + length).join('');
			const key = BY_NAME.has(word) ? word : word.replace(/\d+$/, '');
			const id = BY_NAME.get(key);
			if (id && !GENERIC.has(key)) return id;
			generic ??= id;
		}
	}
	return generic;
}

/**
 * Le logo d'une tuile : `icon` du YAML, sinon son nom, sinon l'hôte de son adresse (sonarr.example.org), sinon
 * `fallback` (une puce ; vide, aucun).
 * @param {{ name: string, href?: string, icon?: string }} service
 * @param {string} [fallback]
 */
export const logoOf = ({ name, href = '', icon }, fallback = 'service') =>
	icon ?? named(name) ?? named(/^https?:\/\/([^.:/]+)/i.exec(href)?.[1] ?? '') ?? fallback;

/** Le symbole d'un nœud du graphe dont le nom n'est pas celui d'un service, par genre. @type {Record<string, string>} */
export const KIND_LOGOS = {
	internet: 'internet',
	router: 'router',
	tunnel: 'vpn',
	clients: 'house',
	host: 'machine',
	guest: 'machine',
	nas: 'nas',
	vpn: 'vpn',
	broker: 'mqtt'
};
