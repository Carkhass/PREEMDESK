import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUpdates, mapCup, mapWud } from '#lib/providers/updates.js';
import { wudHeaders } from '#lib/sources/wud.js';

test("What's Up Docker : les conteneurs en retard, les plus lourds d'abord, une image refaite en dernier", () => {
	const { watched, updates } = mapWud([
		{ name: 'a', updateAvailable: false, image: { name: 'nginx', tag: { value: '1.27' } } },
		{
			name: 'sonarr',
			updateAvailable: true,
			image: { name: 'linuxserver/sonarr', tag: { value: '4.0.14' } },
			updateKind: { kind: 'tag', localValue: '4.0.14', remoteValue: '4.0.15', semverDiff: 'patch' }
		},
		{
			name: 'adguard',
			updateAvailable: true,
			image: { name: 'adguard/adguardhome', tag: { value: 'latest' } },
			updateKind: { kind: 'digest', localValue: 'sha256:aaa', remoteValue: 'sha256:bbb' }
		},
		{
			displayName: 'Immich',
			name: 'immich_server',
			updateAvailable: true,
			image: { name: 'immich-app/immich-server', tag: { value: 'v1.140.0' } },
			updateKind: {
				kind: 'tag',
				localValue: 'v1.140.0',
				remoteValue: 'v2.0.1',
				semverDiff: 'major'
			}
		}
	]);
	assert.equal(watched, 4);
	assert.deepEqual(
		updates.map((item) => [item.name, item.current, item.latest, item.kind]),
		[
			['Immich', 'v1.140.0', 'v2.0.1', 'major'],
			['sonarr', '4.0.14', '4.0.15', 'patch'],
			['adguard', 'latest', 'image refaite', 'digest']
		]
	);
	assert.deepEqual(mapWud(null), { watched: 0, updates: [] });
});

test('Cup : les images en retard, et le nombre surveillé de ses métriques', () => {
	const { watched, updates } = mapCup({
		metrics: { monitored_images: 30 },
		images: [
			{
				reference: 'ghcr.io/home-assistant/home-assistant:2025.10.1',
				parts: { repository: 'home-assistant/home-assistant', tag: '2025.10.1' },
				result: {
					has_update: true,
					info: {
						type: 'version',
						version_update_type: 'minor',
						current_version: '2025.10.1',
						new_version: '2025.11.0'
					}
				}
			},
			{ reference: 'redis:7', result: { has_update: true, info: { type: 'digest' } } },
			{ reference: 'postgres:16', result: { has_update: false } }
		]
	});
	assert.equal(watched, 30);
	assert.deepEqual(
		updates.map((item) => [item.name, item.current, item.latest, item.kind]),
		[
			['home-assistant', '2025.10.1', '2025.11.0', 'minor'],
			['redis', '7', 'image refaite', 'digest']
		]
	);
});

test("What's Up Docker : identifiants en en-tête seulement s'il y en a ; chaque outil à son adresse", async () => {
	assert.deepEqual(wudHeaders(undefined), {});
	assert.match(wudHeaders('ana!secret').Authorization, /^Basic /);
	/** @type {string[]} */
	const asked = [];
	const json = async (/** @type {string} */ url) => (
		asked.push(url),
		url.includes('v3') ? { images: [] } : []
	);
	await createUpdates('wud', { url: 'http://192.0.2.10:3000/' }, json)();
	await createUpdates('cup', { url: 'http://192.0.2.10:8000' }, json)();
	assert.deepEqual(asked, [
		'http://192.0.2.10:3000/api/containers',
		'http://192.0.2.10:8000/api/v3/json'
	]);
});
