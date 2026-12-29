import mono from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2?url';
import monoBold from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2?url';
import display from '@fontsource/rajdhani/files/rajdhani-latin-700-normal.woff2?url';

/** @type {[string, number, string][]} */
const FONTS = [
	['JetBrains Mono', 500, mono],
	['JetBrains Mono', 700, monoBold],
	['Rajdhani', 700, display]
];

/** @param {string} url */
async function base64(url) {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${response.status}`);
	const bytes = new Uint8Array(await response.arrayBuffer());
	let text = '';
	for (const byte of bytes) text += String.fromCharCode(byte);
	return btoa(text);
}

/** Les polices de la page, en `@font-face` autonomes. Une police introuvable laisse le repli du système. */
export async function fontFaces() {
	const faces = await Promise.all(
		FONTS.map(async ([family, weight, url]) => {
			try {
				return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${await base64(url)}) format('woff2')}`;
			} catch {
				return '';
			}
		})
	);
	return faces.join('');
}
