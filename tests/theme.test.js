import { test } from 'node:test';
import { EditsSchema } from '#lib/config/schema.js';
import {
	scaleRefresh,
	DEFAULTS,
	appearanceQuery,
	appliedAppearance,
	cardVars,
	paceVars,
	parseAppearance
} from '#lib/theme/appearance.js';
import * as v from 'valibot';
import assert from 'node:assert/strict';
import { drawRetroScene, mix, sceneSize, sunBands } from '#lib/theme/retro-scene.js';
import { FRAME, LETTERS, parseOutline } from '#lib/theme/brand.js';
import { accentFill, themeVars, THEMES } from '#lib/theme/themes.js';
import {
	checkWallpaper,
	isWallpaperName,
	MAX_WALLPAPER_BYTES,
	MAX_WALLPAPER_SIDE,
	readImageInfo,
	sanitizeWallpaperName,
	uniqueWallpaperName,
	wallpaperType,
	wallpaperUrl
} from '#lib/theme/wallpaper.js';
import { parseConfigText } from '#lib/config/parse.js';
import { contrastOnBlack, oklabDistance } from '#lib/theme/color.js';

/** Fichiers d'essai : juste l'en-tête que lit `readImageInfo`. */
const wallpaperBytes = {
	/** @param {number} width @param {number} height @param {{ animated?: boolean }} [options] */
	png(width, height, { animated = false } = {}) {
		const u32 = (/** @type {number} */ n) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 0xff);
		/** @param {string} kind @param {number[]} data */
		const chunk = (kind, data) => [
			...u32(data.length),
			...[...kind].map((c) => c.charCodeAt(0)),
			...data,
			0,
			0,
			0,
			0
		];
		return new Uint8Array([
			...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
			...chunk('IHDR', [...u32(width), ...u32(height), 8, 6, 0, 0, 0]),
			...(animated ? chunk('acTL', [0, 0, 0, 2, 0, 0, 0, 0]) : []),
			...chunk('IDAT', [1, 2, 3])
		]);
	},
	/** @param {number} width @param {number} height */
	jpeg(width, height) {
		return new Uint8Array([
			...[0xff, 0xd8],
			...[0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0],
			...[0xff, 0xdb, 0x00, 0x04, 0, 0],
			...[0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3],
			...[1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1],
			...[0xff, 0xd9]
		]);
	},
	/** @param {'VP8 ' | 'VP8L' | 'VP8X'} kind @param {number} width @param {number} height @param {boolean} [animated] */
	webp(kind, width, height, animated = false) {
		const bytes = new Uint8Array(40);
		const text = (/** @type {string} */ s, /** @type {number} */ at) =>
			bytes.set(
				[...s].map((c) => c.charCodeAt(0)),
				at
			);
		text('RIFF', 0);
		text('WEBP', 8);
		text(kind, 12);
		if (kind === 'VP8 ') {
			bytes.set([0x9d, 0x01, 0x2a, width & 0xff, width >> 8, height & 0xff, height >> 8], 23);
		} else if (kind === 'VP8L') {
			const bits = (width - 1) | ((height - 1) << 14);
			bytes.set([0x2f, bits & 0xff, (bits >>> 8) & 0xff, (bits >>> 16) & 0xff, bits >>> 24], 20);
		} else {
			bytes[20] = animated ? 0x02 : 0;
			const [w, h] = [width - 1, height - 1];
			bytes.set([w & 0xff, (w >> 8) & 0xff, w >> 16, h & 0xff, (h >> 8) & 0xff, h >> 16], 24);
		}
		return bytes;
	}
};

test("l'apparence rejette les valeurs invalides", () => {
	const parsed = parseAppearance(
		new URLSearchParams(
			'theme=vert&background=crt&cardOpacity=500&scanlines=abc&counters=peut-être'
		)
	);
	assert.equal(parsed.theme, DEFAULTS.theme);
	assert.equal(parsed.background, 'crt');
	assert.equal(parsed.cardOpacity, 100);
	assert.equal(parsed.scanlines, DEFAULTS.scanlines);
	assert.equal(parsed.cameras, DEFAULTS.cameras);
});

test("l'apparence fait l'aller-retour avec l'adresse", () => {
	assert.equal(appearanceQuery(DEFAULTS), '');
	const custom = { ...DEFAULTS, theme: 'cyan', glow: false, glowLevel: 60, cardOpacity: 70 };
	assert.deepEqual(parseAppearance(new URLSearchParams(appearanceQuery(custom))), custom);
});

test('les cartes suivent le fond et le style', () => {
	assert.match(cardVars({ ...DEFAULTS, background: 'oled' }), /--card-bg:#000/);
	assert.match(cardVars(DEFAULTS), /--card-bg:rgba\(0,0,0,0\.85\)/);
	assert.match(cardVars({ ...DEFAULTS, cards: 'glass' }), /blur\(14px\)/);
	// Le trait : gris discret sans couleur posée (une carte touchée garde son accent), sinon celle du thème.
	assert.match(cardVars(DEFAULTS), /--edge-w:1px/);
	assert.doesNotMatch(cardVars(DEFAULTS), /--edge-c/);
	assert.match(
		cardVars({ ...DEFAULTS, cardEdge: 3, cardEdgeColor: 'second' }),
		/--edge-w:3px;--edge-c:var\(--sec\)/
	);
	assert.equal(parseAppearance(new URLSearchParams('cardEdge=9')).cardEdge, 4);
	// Cadre double bezel et titre en onglet : reconnus, sérialisés, et rejetés si inconnus.
	assert.equal(
		parseAppearance(new URLSearchParams('cardFrame=bezel&cardTitle=tab')).cardFrame,
		'bezel'
	);
	assert.equal(
		parseAppearance(new URLSearchParams('cardFrame=bezel&cardTitle=tab')).cardTitle,
		'tab'
	);
	assert.equal(
		parseAppearance(new URLSearchParams('cardFrame=autre&cardTitle=autre')).cardFrame,
		'simple'
	);
	assert.equal(
		parseAppearance(new URLSearchParams('cardFrame=autre&cardTitle=autre')).cardTitle,
		'classic'
	);
	assert.equal(
		appearanceQuery({ ...DEFAULTS, cardFrame: 'bezel', cardTitle: 'tab' }),
		'cardFrame=bezel&cardTitle=tab'
	);
});

test('les thèmes exposent leurs variables', () => {
	assert.equal(Object.keys(THEMES).length, 5);
	assert.equal(accentFill(THEMES.jaune), '#fcee0a');
	assert.match(accentFill(THEMES.signature), /linear-gradient/);
	assert.match(themeVars({ theme: 'inconnu' }), /--acc:#9a6cff/);
	// Le badge : un thème sans dégradé garde son accent partout, et sa seconde couleur pour le contour.
	assert.match(
		themeVars({ theme: 'jaune' }),
		/--brand-a:#fcee0a;--brand-b:#fcee0a;--brand-c:#fcee0a;--brand-edge:#3ad6e0/
	);
	assert.match(
		themeVars({ theme: 'signature' }),
		/--brand-a:#3ad6e0;--brand-b:#9a6cff;--brand-c:#ff55a8;--brand-edge:#ff55a8/
	);
});

test('rafraîchissement : le réglage change le rythme, sans descendre sous la seconde', () => {
	assert.equal(scaleRefresh(10), 10);
	assert.equal(scaleRefresh(10, 'normal'), 10);
	assert.equal(scaleRefresh(10, 'fast'), 5);
	assert.equal(scaleRefresh(10, 'eco'), 30);
	assert.equal(scaleRefresh(1, 'fast'), 1);
	assert.equal(scaleRefresh(10, 'inconnu'), 10);
});

test("palette des thèmes : lisible sur noir, séries distinctes, loin des couleurs d'état", () => {
	const STATES = { rouge: ['#ff1a1a', 0.15], orange: ['#ff9f1c', 0.15], vert: ['#7ad46a', 0.12] };
	for (const [name, theme] of Object.entries(THEMES)) {
		const series = [theme.acc, theme.sec, ...theme.data];
		for (const color of [...series, ...(theme.stops ?? [])]) {
			assert.ok(contrastOnBlack(color) >= 4.5, `${name} ${color} : contraste`);
			for (const [state, [value, min]] of Object.entries(STATES)) {
				const distance = oklabDistance(color, /** @type {string} */ (value));
				assert.ok(
					distance >= /** @type {number} */ (min),
					`${name} ${color} trop proche du ${state}`
				);
			}
		}
		series.forEach((a, i) =>
			series.slice(i + 1).forEach((b) => {
				assert.ok(oklabDistance(a, b) >= 0.15, `${name} : ${a} et ${b} se confondent`);
			})
		);
	}
});

test('le mode léger passe par-dessus les réglages sans toucher au reste', () => {
	const mine = /** @type {typeof DEFAULTS} */ ({
		...DEFAULTS,
		background: 'crt',
		scanlines: 25,
		refreshRate: 'fast',
		lightMode: true
	});
	const shown = appliedAppearance(mine);
	assert.equal(shown.animations, false);
	assert.equal(shown.glitches, false);
	assert.equal(shown.glow, false);
	assert.equal(shown.background, 'oled');
	assert.equal(shown.scanlines, 0);
	// Les données gardent leur rythme, et les réglages restent intacts pour la sortie du mode.
	assert.equal(shown.refreshRate, 'fast');
	assert.equal(mine.background, 'crt');
	assert.equal(mine.animations, true);
	const off = { ...DEFAULTS, lightMode: false };
	assert.equal(appliedAppearance(off), off);
});

test("le mode léger se lit dans l'adresse", () => {
	assert.equal(parseAppearance(new URLSearchParams('lightMode=1')).lightMode, true);
	assert.equal(parseAppearance(new URLSearchParams('')).lightMode, false);
});

test("le bandeau s'affiche par défaut, et se masque depuis l'adresse", () => {
	assert.equal(parseAppearance(new URLSearchParams('')).ticker, true);
	assert.equal(parseAppearance(new URLSearchParams('ticker=0')).ticker, false);
	// Le mode léger n'y touche pas : ce n'est pas lui qui décide de ce qui s'affiche.
	assert.equal(appliedAppearance({ ...DEFAULTS, lightMode: true }).ticker, true);
});

test('les traits du soleil restent dans leur zone et grossissent en descendant', () => {
	const bands = sunBands(100, 400, 10);
	assert.equal(bands.length, 10);
	assert.ok(bands.every((band) => band.y >= 100 && band.y + band.height <= 400.001));
	for (let i = 1; i < bands.length; i++) {
		assert.ok(bands[i].height > bands[i - 1].height, 'le vide s\u2019élargit');
		assert.ok(
			bands[i].y > bands[i - 1].y + bands[i - 1].height,
			'une tranche de lumière reste entre deux traits'
		);
	}
	// La tranche de lumière s'amincit d'un trait à l'autre.
	const light = bands.slice(1).map((band, i) => band.y - (bands[i].y + bands[i].height));
	for (let i = 1; i < light.length; i++) assert.ok(light[i] < light[i - 1]);
});

test('la taille du fond suit la fenêtre, avec un plafond de pixels', () => {
	assert.deepEqual(sceneSize(1920, 1080, 1), {
		pixelWidth: 1920,
		pixelHeight: 1080,
		logicalWidth: 1920
	});
	const dense = sceneSize(1600, 900, 2);
	assert.equal(dense.pixelWidth, 2560);
	assert.equal(dense.pixelHeight, 1440);
	const phone = sceneSize(375, 812, 3);
	assert.equal(phone.pixelWidth, 1125);
	assert.ok(phone.logicalWidth < 500, 'une scène étroite sur un téléphone');
	assert.equal(sceneSize(3840, 2160, 1).pixelWidth, 2560);
});

test('mix mélange deux couleurs', () => {
	assert.equal(mix('#000000', '#ffffff', 0), '#000000');
	assert.equal(mix('#000000', '#ffffff', 1), '#ffffff');
	assert.equal(mix('#102030', '#102030', 0.5), '#102030');
});

test('le fond rétro se dessine sur chaque thème et chaque largeur, à l\u2019identique', () => {
	/** Un faux contexte : il retient les appels, et refuse les valeurs qui trahiraient un calcul raté. */
	const fakeCanvas = () => {
		const calls = /** @type {string[]} */ ([]);
		const canvas = { width: 0, height: 0, calls, getContext: () => ctx };
		const ctx = new Proxy(
			{ canvas },
			{
				get(target, key) {
					if (key in target) return /** @type {any} */ (target)[key];
					if (key === 'createLinearGradient' || key === 'createRadialGradient') {
						return () => ({
							addColorStop(/** @type {number} */ at, /** @type {string} */ color) {
								assert.ok(at >= 0 && at <= 1, 'position de dégradé');
								assert.ok(!/NaN|undefined/.test(color), color);
							}
						});
					}
					return (/** @type {any[]} */ ...args) => {
						assert.ok(!args.some((arg) => Number.isNaN(arg)), String(key));
						calls.push(String(key));
					};
				},
				set(target, key, value) {
					assert.ok(!/NaN|undefined/.test(String(value)), String(key));
					/** @type {any} */ (target)[key] = value;
					return true;
				}
			}
		);
		return canvas;
	};
	for (const theme of Object.values(THEMES)) {
		const palette = { ...theme.retro, acc: theme.acc, sec: theme.sec };
		for (const logicalWidth of [499, 1920, 2580]) {
			const draw = () => {
				const canvas = fakeCanvas();
				canvas.width = 1920;
				canvas.height = 1080;
				drawRetroScene(canvas, { palette, logicalWidth, createCanvas: fakeCanvas });
				return canvas.calls;
			};
			const first = draw();
			assert.ok(first.length > 100, String(logicalWidth));
			assert.deepEqual(first, draw(), 'le même fond à chaque dessin');
		}
	}
});

test('le logo se lit en contours, creux compris', () => {
	const frame = parseOutline(FRAME);
	assert.equal(frame.length, 1);
	assert.deepEqual(frame[0][0], [-67, -34]);
	assert.deepEqual(frame[0].at(-1), [-67, 104]);
	assert.equal(LETTERS.length, 9);
	// P, R et D ont un creux : deux contours.
	assert.deepEqual(
		LETTERS.map((d) => parseOutline(d).length),
		[2, 2, 1, 1, 1, 2, 1, 1, 1]
	);
	const points = LETTERS.flatMap((d) => parseOutline(d).flat());
	assert.ok(points.every(([x, y]) => Number.isFinite(x) && y >= 0 && y <= 100));
});

test('les options de fond se lisent dans l\u2019adresse', () => {
	assert.equal(parseAppearance(new URLSearchParams('background=crt')).background, 'crt');
	// Le fond logo est retiré : dans l'adresse, il retombe sur le défaut.
	assert.equal(
		parseAppearance(new URLSearchParams('background=logo')).background,
		DEFAULTS.background
	);
	assert.equal(parseAppearance(new URLSearchParams('wallpaper=circuit')).wallpaper, 'circuit');
	assert.equal(
		parseAppearance(new URLSearchParams('wallpaper=inconnu')).wallpaper,
		DEFAULTS.wallpaper
	);
});

test('un fond se reconnaît à son contenu, pas à son nom', () => {
	assert.deepEqual(readImageInfo(wallpaperBytes.png(3840, 2160)), {
		type: 'image/png',
		width: 3840,
		height: 2160,
		animated: false
	});
	assert.deepEqual(readImageInfo(wallpaperBytes.jpeg(5120, 1440)), {
		type: 'image/jpeg',
		width: 5120,
		height: 1440,
		animated: false
	});
	for (const kind of /** @type {const} */ (['VP8 ', 'VP8L', 'VP8X'])) {
		const info = readImageInfo(wallpaperBytes.webp(kind, 1920, 1080));
		assert.equal(info?.type, 'image/webp', kind);
		assert.equal(info?.width, 1920, kind);
		assert.equal(info?.height, 1080, kind);
	}
	const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
	assert.equal(readImageInfo(svg), null);
	assert.equal(readImageInfo(new TextEncoder().encode('GIF89a' + '\0'.repeat(40))), null);
	// Une signature seule ne suffit pas.
	assert.equal(readImageInfo(new Uint8Array([0xff, 0xd8, 0xff, 0x00])), null);
});

test('un fond trop lourd, trop grand, animé ou vide est refusé', () => {
	assert.equal(checkWallpaper(wallpaperBytes.png(2560, 1440)).error, null);
	assert.match(checkWallpaper(new Uint8Array()).error ?? '', /vide/);
	assert.match(checkWallpaper(wallpaperBytes.png(MAX_WALLPAPER_SIDE + 1, 9)).error ?? '', /grande/);
	assert.match(checkWallpaper(wallpaperBytes.png(0, 100)).error ?? '', /illisible/);
	assert.match(
		checkWallpaper(wallpaperBytes.png(800, 600, { animated: true })).error ?? '',
		/animée/
	);
	assert.match(checkWallpaper(wallpaperBytes.webp('VP8X', 800, 600, true)).error ?? '', /animée/);
	assert.match(
		checkWallpaper(new TextEncoder().encode('bonjour')).error ?? '',
		/JPEG, PNG ou WebP/
	);
	const heavy = new Uint8Array(MAX_WALLPAPER_BYTES + 1);
	heavy.set(wallpaperBytes.png(100, 100));
	assert.match(checkWallpaper(heavy).error ?? '', /lourde/);
});

test('le nom d\u2019un fond est assaini et ne sort jamais de son dossier', () => {
	assert.equal(
		sanitizeWallpaperName('Nuit à Néo-Tokyo (4K).PNG', 'png'),
		'nuit-a-neo-tokyo-4k.png'
	);
	assert.equal(sanitizeWallpaperName('../../etc/passwd', 'jpg'), 'passwd.jpg');
	assert.equal(sanitizeWallpaperName('C:\\Users\\moi\\fond.jpeg', 'jpg'), 'fond.jpg');
	assert.equal(sanitizeWallpaperName('photo.svg', 'webp'), 'photo.webp');
	assert.equal(sanitizeWallpaperName('…', 'png'), 'fond.png');
	assert.equal(sanitizeWallpaperName('', 'png'), 'fond.png');
	assert.ok(isWallpaperName(sanitizeWallpaperName('a'.repeat(300), 'jpg')));
	for (const name of [
		'../fond.jpg',
		'fond.JPG',
		'fond.svg',
		'Fond.jpg',
		'.jpg',
		'a--b.png',
		'x/fond.jpg'
	]) {
		assert.equal(isWallpaperName(name), false, name);
	}
	assert.equal(isWallpaperName('nuit-a-neo-tokyo-4k.png'), true);
	assert.equal(uniqueWallpaperName('ville.jpg', []), 'ville.jpg');
	assert.equal(uniqueWallpaperName('ville.jpg', ['ville.jpg', 'ville-2.jpg']), 'ville-3.jpg');
	const long = `${'a'.repeat(60)}.jpg`;
	assert.ok(isWallpaperName(uniqueWallpaperName(long, [long])));
	assert.equal(wallpaperType('ville.webp'), 'image/webp');
	assert.equal(wallpaperUrl('ville.jpg'), '/api/wallpapers/ville.jpg');
});

test('le fond image et son fichier se lisent dans l\u2019adresse et dans le YAML', () => {
	const query = parseAppearance(new URLSearchParams('background=custom&wallpaper=ville-2.jpg'));
	assert.equal(query.background, 'custom');
	assert.equal(query.wallpaper, 'ville-2.jpg');
	assert.equal(parseAppearance(new URLSearchParams('wallpaper=../.env')).wallpaper, '');
	assert.equal(parseAppearance(new URLSearchParams('wallpaper=')).wallpaper, '');
	assert.equal(
		appearanceQuery({ ...DEFAULTS, background: 'custom', wallpaper: 'a.png' }),
		'background=custom&wallpaper=a.png'
	);
	// Le mode léger repasse en noir ; l'image retenue reste dans les réglages.
	const light = appliedAppearance({
		...DEFAULTS,
		background: 'custom',
		wallpaper: 'a.png',
		lightMode: true
	});
	assert.equal(light.background, 'oled');
	assert.equal(light.wallpaper, 'a.png');

	const yaml = (/** @type {string} */ wallpaper) =>
		`appearance:\n  background: custom\n  wallpaper: ${wallpaper}\nlayouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n`;
	const valid = parseConfigText(yaml('ville.jpg'), {});
	assert.deepEqual(valid.errors, []);
	assert.equal(valid.config.appearance.wallpaper, 'ville.jpg');
	const invalid = parseConfigText(yaml('../secret.jpg'), {});
	assert.ok(invalid.errors.some((error) => error.key === 'appearance.wallpaper'));
	assert.ok(v.safeParse(EditsSchema, { revision: 1, appearance: { wallpaper: '' } }).success);
	assert.ok(!v.safeParse(EditsSchema, { revision: 1, appearance: { wallpaper: 'x.gif' } }).success);
});

test('à 100 %, les cartes deviennent opaques, sans flou', () => {
	const glass = cardVars({ ...DEFAULTS, background: 'retro', cards: 'glass', cardOpacity: 100 });
	assert.ok(glass.startsWith('--card-bg:#0e0c1a;--card-blur:none;'));
	const holo = cardVars({ ...DEFAULTS, background: 'retro', cards: 'holo', cardOpacity: 100 });
	assert.ok(holo.startsWith('--card-bg:#000;--card-blur:none;'));
	assert.ok(
		cardVars({ ...DEFAULTS, background: 'retro', cards: 'glass', cardOpacity: 95 }).includes(
			'blur(14px)'
		)
	);
	// Le verre monte sans à-coup jusqu'au plein : plus de saut entre 95 et 100 %.
	const alpha = (/** @type {number} */ pct) =>
		Number(
			cardVars({ ...DEFAULTS, background: 'retro', cards: 'glass', cardOpacity: pct }).match(
				/rgba\(14,12,26,([\d.]+)\)/
			)?.[1]
		);
	assert.equal(alpha(30), 0.24);
	assert.ok(alpha(95) >= 0.85 && alpha(99) >= 0.96);
	for (let pct = 31; pct < 100; pct += 1) assert.ok(alpha(pct) >= alpha(pct - 1));
});

test('un ancien choix de style du fond logo ne casse pas la config', () => {
	assert.equal(
		parseAppearance(new URLSearchParams('logoStyle=neon')).background,
		DEFAULTS.background
	);
	assert.ok(!('logoStyle' in DEFAULTS));
	// Les fonds retirés : logo devient rétro, l'horizon ville ou baie est toléré, sans effet.
	const { config, errors } = parseConfigText(
		'appearance:\n  background: logo\n  horizon: city\n  wallpaper: circuit\nlayouts:\n  desktop:\n    columns: [1fr]\n    widgets: []\n',
		{}
	);
	assert.deepEqual(errors, []);
	assert.equal(config?.appearance.background, 'retro');
	assert.equal(config?.appearance.wallpaper, 'circuit');
});

test('le titre et le badge se relaient selon des durées réglables, bornées', () => {
	const shown = parseAppearance(new URLSearchParams(''));
	assert.equal(shown.titleSeconds, 12);
	assert.equal(shown.badgeSeconds, 4);
	const custom = parseAppearance(new URLSearchParams('titleSeconds=30&badgeSeconds=0'));
	assert.equal(custom.titleSeconds, 30);
	// 0 : le badge ne revient plus, le titre reste seul.
	assert.equal(custom.badgeSeconds, 0);
	const wild = parseAppearance(new URLSearchParams('titleSeconds=1&badgeSeconds=900'));
	assert.equal(wild.titleSeconds, 4);
	assert.equal(wild.badgeSeconds, 30);
});

test('le décodage du titre et le rythme du bandeau et des comètes se règlent', () => {
	const shown = parseAppearance(new URLSearchParams(''));
	assert.equal(shown.decodeMs, 900);
	assert.equal(paceVars(shown), '--ticker-pace:1;--comet-pace:1');
	const custom = parseAppearance(
		new URLSearchParams('decodeMs=0&tickerSpeed=fast&cometSpeed=slow')
	);
	assert.equal(custom.decodeMs, 0);
	// Plus rapide, l'animation dure moins longtemps.
	assert.equal(paceVars(custom), '--ticker-pace:0.6;--comet-pace:1.6');
	assert.equal(parseAppearance(new URLSearchParams('tickerSpeed=turbo')).tickerSpeed, 'normal');
	// Sans comète, rien n'est affiché.
	assert.ok(
		paceVars(parseAppearance(new URLSearchParams('cometSpeed=off'))).endsWith(
			';--comet-display:none'
		)
	);
	assert.equal(parseAppearance(new URLSearchParams('decodeMs=99999')).decodeMs, 3000);
});

test('une vignette de fond est une petite image fixe', async () => {
	const { thumbProblem, wallpaperThumb, MAX_THUMB_SIDE } = await import('#lib/theme/wallpaper.js');
	assert.equal(thumbProblem(wallpaperBytes.png(384, 216)), null);
	assert.match(thumbProblem(wallpaperBytes.png(MAX_THUMB_SIDE + 1, 9)) ?? '', /grande/);
	assert.match(thumbProblem(new TextEncoder().encode('<svg></svg>')) ?? '', /image/);
	assert.match(thumbProblem(new Uint8Array(300 * 1024)) ?? '', /lourde/);
	// Livrée, rangée, ou l'image elle-même tant qu'elle n'a pas la sienne.
	assert.equal(wallpaperThumb('circuit'), '/wallpapers/thumbs/circuit.webp');
	assert.equal(wallpaperThumb('nuit.jpg', true), '/api/wallpapers/nuit.jpg/thumb');
	assert.equal(wallpaperThumb('nuit.jpg'), '/api/wallpapers/nuit.jpg');
});

test('thème perso : une couleur claire donne un thème, une sombre est refusée', async () => {
	const { themeOf, customTheme } = await import('#lib/theme/themes.js');
	const { isReadableColor, contrastOnBlack } = await import('#lib/theme/color.js');
	const { parseConfigText } = await import('#lib/config/parse.js');
	const orange = themeOf({ theme: 'perso', accent: '#e86bff' });
	assert.equal(orange.acc, '#e86bff');
	// Secondaire et données : des couleurs de la palette, lisibles et distinctes de l'accent.
	for (const color of [orange.sec, ...orange.data]) assert.ok(contrastOnBlack(color) >= 4.5);
	assert.notEqual(orange.sec, orange.acc);
	assert.equal(customTheme('#e86bff', '#3ad6e0').sec, '#3ad6e0');
	// Trop sombre : le thème perso retombe sur signature, et le YAML le refuse en clair.
	assert.equal(isReadableColor('#202060'), false);
	assert.equal(themeOf({ theme: 'perso', accent: '#202060' }).acc, '#9a6cff');
	const { errors } = parseConfigText('appearance:\n  theme: perso\n  accent: "#202060"\n', {});
	assert.match(errors.map((e) => e.message).join(' '), /trop sombre/);
	const light = parseConfigText('appearance:\n  accent: "#e86bff"\n', {}).errors;
	assert.equal(light.filter((error) => error.key.startsWith('appearance')).length, 0);
});

test('thème perso : la palette ne propose que des couleurs lisibles, sur tout le tour des teintes', async () => {
	const { readablePalette, isReadableColor, hslHex } = await import('#lib/theme/color.js');
	assert.equal(hslHex(0, 100, 50), '#ff0000');
	assert.equal(hslHex(240, 100, 50), '#0000ff');
	const palette = readablePalette();
	const all = palette.flat();
	assert.ok(all.length >= 45);
	assert.ok(all.every(isReadableColor));
	assert.equal(new Set(all).size, all.length);
});

test('préréglages : mêmes clés, valeurs permises, Standard = défauts', async () => {
	const { PRESETS, presetOf } = await import('#lib/theme/presets.js');
	const { CHOICES, DEFAULTS, RANGES } = await import('#lib/theme/appearance.js');
	const keys = Object.keys(PRESETS[0].values).sort().join();
	for (const preset of PRESETS) {
		assert.equal(Object.keys(preset.values).sort().join(), keys, preset.id);
		for (const [key, value] of Object.entries(preset.values)) {
			assert.ok(key in DEFAULTS, key);
			if (key in CHOICES) assert.ok(CHOICES[key].includes(/** @type {string} */ (value)), key);
			if (key in RANGES)
				assert.ok(Number(value) >= RANGES[key][0] && Number(value) <= RANGES[key][1], key);
		}
	}
	assert.equal(presetOf(DEFAULTS)?.id, 'standard');
	assert.equal(presetOf({ ...DEFAULTS, glowLevel: 110 }), null);
	assert.equal(presetOf({ ...DEFAULTS, ...PRESETS[2].values })?.id, 'kiosk');
});

test('ambiances à soi : gardées à leur place, reconnues, écrites et relues par le YAML', async () => {
	const { keepAmbiance, presetOf, MAX_AMBIANCES } = await import('#lib/theme/presets.js');
	const { DEFAULTS } = await import('#lib/theme/appearance.js');
	const { applyEdits } = await import('#lib/config/write.js');
	const { ConfigSchema } = await import('#lib/config/schema.js');
	const { parse } = await import('yaml');
	const v = await import('valibot');

	const mine = { ...DEFAULTS, glowLevel: 110, scanlines: 10 };
	assert.equal(presetOf(mine), null);
	// Une place libre plus loin se remplit à la suite ; une place prise garde son nom.
	let own = keepAmbiance([], 1, mine);
	assert.deepEqual(
		own.map(({ name }) => name),
		['PERSO 1']
	);
	assert.equal(own[0].values.glowLevel, 110);
	assert.ok(!('theme' in own[0].values));
	assert.equal(presetOf(mine, own)?.name, 'PERSO 1');
	own = keepAmbiance([{ ...own[0], name: 'SOIRÉE' }], 0, { ...mine, glowLevel: 120 });
	assert.deepEqual(
		own.map(({ name }) => name),
		['SOIRÉE']
	);
	assert.equal(own[0].values.glowLevel, 120);
	own = keepAmbiance(own, 1, mine);
	assert.equal(own.length, MAX_AMBIANCES);

	const text = applyEdits('title: T # gardé' + String.fromCharCode(10), { ambiances: own });
	assert.match(text, /# gardé/);
	const Ambiances = ConfigSchema.entries.ambiances;
	assert.deepEqual(v.parse(Ambiances, parse(text).ambiances), own);
	assert.doesNotMatch(applyEdits(text, { ambiances: [] }), /ambiances/);
	// Trois, c'est une de trop.
	assert.equal(v.safeParse(Ambiances, [...own, own[0]]).success, false);
});
