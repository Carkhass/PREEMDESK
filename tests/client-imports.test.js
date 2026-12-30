import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const SRC = join(ROOT, 'src');

/** Collecte récursivement les fichiers correspondant au prédicat. @param {string} dir @param {(p: string) => boolean} match */
function walk(dir, match) {
	/** @type {string[]} */
	const out = [];
	if (!existsSync(dir)) return out;
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		const st = statSync(full);
		if (st.isDirectory()) out.push(...walk(full, match));
		else if (match(full)) out.push(full);
	}
	return out;
}

/** Cache par fichier pour que la traversée complète reste quasi instantanée. @type {Map<string, string[]>} */
const specCache = new Map();

/**
 * Extrait les spécificateurs d'imports statiques (`import ... from 'x'`, `export ... from 'x'`, `import 'x'`)
 * en ignorant les commentaires et les imports purement `import type`.
 * @param {string} file
 */
function staticSpecifiers(file) {
	const cached = specCache.get(file);
	if (cached) return cached;
	let text = readFileSync(file, 'utf8');
	if (file.endsWith('.svelte')) {
		const scripts = [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
		text = scripts.join('\n');
	}
	// Retire les commentaires blocs et lignes pour éviter les faux positifs dans la JSDoc
	text = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
	/** @type {string[]} */
	const specs = [];
	const re =
		/(?:^|[\n;])[ \t]*(?:import|export)[ \t]+(?!type\b)(?:[^;'"]*?\bfrom[ \t]+)?['"]([^'"]+)['"]/g;
	for (const m of text.matchAll(re)) specs.push(m[1]);
	specCache.set(file, specs);
	return specs;
}

/** Résout un spécificateur relatif ou `#lib/...` en chemin de fichier local. @param {string} fromFile @param {string} spec */
function resolveLocal(fromFile, spec) {
	let candidate = '';
	if (spec.startsWith('#lib/')) candidate = join(SRC, 'lib', spec.slice('#lib/'.length));
	else if (spec.startsWith('$lib/')) candidate = join(SRC, 'lib', spec.slice('$lib/'.length));
	else if (spec.startsWith('.')) candidate = resolve(dirname(fromFile), spec);
	else return null;

	for (const ext of ['', '.js', '.svelte', '.ts', '/index.js']) {
		const p = candidate + ext;
		if (existsSync(p) && statSync(p).isFile()) return p;
	}
	return null;
}

const rel = (/** @type {string} */ p) => relative(ROOT, p).replace(/\\/g, '/');

test('imports navigateur : aucun fichier client ne tire statiquement node:* ni *.server.js', () => {
	const entries = [
		...walk(join(SRC, 'routes'), (p) => p.endsWith('.svelte')),
		...walk(join(SRC, 'lib'), (p) => p.endsWith('.svelte')),
		...(existsSync(join(SRC, 'hooks.client.js')) ? [join(SRC, 'hooks.client.js')] : [])
	];

	/** @type {string[]} */
	const violations = [];

	for (const entry of entries) {
		/** @type {Set<string>} */
		const visited = new Set([entry]);
		/** @type {{ file: string, chain: string[] }[]} */
		const queue = [{ file: entry, chain: [rel(entry)] }];

		while (queue.length) {
			const cur = /** @type {{ file: string, chain: string[] }} */ (queue.shift());
			for (const spec of staticSpecifiers(cur.file)) {
				if (spec.startsWith('node:')) {
					violations.push([...cur.chain, spec].join(' → '));
					continue;
				}
				const target = resolveLocal(cur.file, spec);
				if (!target) continue;
				if (/\.server\.[jt]s$/.test(target)) {
					violations.push([...cur.chain, rel(target)].join(' → '));
					continue;
				}
				if (!visited.has(target)) {
					visited.add(target);
					queue.push({ file: target, chain: [...cur.chain, rel(target)] });
				}
			}
		}
	}

	assert.deepEqual(
		violations,
		[],
		`Imports serveur/node:* atteints depuis le navigateur :\n${violations.join('\n')}`
	);
});
