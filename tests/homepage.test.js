import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'yaml';
import { homepageImport } from '#lib/config/homepage.js';

const SERVICES = parse(`
- Médias:
    - Sonarr:
        href: https://sonarr.example.com
        siteMonitor: http://192.0.2.20:8989
        widget: { type: sonarr, url: http://192.0.2.20:8989, key: abc123 }
    - Plex:
        href: https://plex.example.com
        container: plex
        widget: { type: gotify, url: http://192.0.2.40:32400, key: x }
    - Radarr:
        href: https://radarr.example.com
        widget: { type: radarr, url: http://192.0.2.20:7878, key: "{{HOMEPAGE_VAR_RADARR}}" }
- Infra:
    - Proxmox:
        href: https://pve.example.com
        widget: { type: proxmox, url: https://192.0.2.10:8006, username: "api@pam!home", password: s3cret }
    - Réseau:
        - qBit:
            href: http://192.0.2.20:8080
            widget: { type: qbittorrent, url: http://192.0.2.20:8080, username: admin, password: pw }
    - Sans lien:
        description: rien
`);

const BOOKMARKS = parse(`
- Dev:
    - GitHub:
        - abbr: GHUB
          href: https://github.com
    - Cassé:
        - href: pas une adresse
`);

test('import Homepage : services, sources, favoris et ce qui reste à faire', () => {
	const plan = homepageImport(
		{ services: SERVICES, bookmarks: BOOKMARKS },
		{ services: ['Plex'], bookmarks: [], providers: { sonarr: { url: 'http://192.0.2.99:8989' } } }
	);
	assert.deepEqual(plan.services, [
		{
			group: 'Médias',
			items: [
				{ name: 'Sonarr', href: 'https://sonarr.example.com', ping: 'http://192.0.2.20:8989' },
				{ name: 'Radarr', href: 'https://radarr.example.com' }
			]
		},
		{ group: 'Infra', items: [{ name: 'Proxmox', href: 'https://pve.example.com' }] },
		{ group: 'Réseau', items: [{ name: 'qBit', href: 'http://192.0.2.20:8080' }] }
	]);
	// Sonarr existe déjà à une autre adresse : le second prend un nom ; la clé part telle quelle vers `.env`.
	assert.deepEqual(plan.sources, [
		{
			id: 'sonarr-2',
			kind: 'sonarr',
			from: 'Sonarr',
			values: { url: 'http://192.0.2.20:8989', key: 'abc123', href: 'https://sonarr.example.com' }
		},
		{
			id: 'qbittorrent',
			kind: 'qbittorrent',
			from: 'qBit',
			values: { url: 'http://192.0.2.20:8080', login: 'admin!pw' }
		}
	]);
	assert.deepEqual(plan.bookmarks, [
		{ group: 'Dev', items: [{ name: 'GitHub', href: 'https://github.com', abbr: 'GHU' }] }
	]);
	assert.deepEqual(plan.notes, [
		"Plex : la carte gotify n'a pas de source ici",
		'Plex : déjà dans Services, gardé tel quel',
		'Radarr : clé dans les variables de Homepage ({{HOMEPAGE_VAR_…}}), à saisir dans API',
		'Proxmox : nœud à préciser, source à ajouter depuis API',
		'Sans lien : sans adresse lisible, non importé',
		'Favori Cassé : sans adresse lisible, non importé'
	]);
});

test('import Homepage : un proxmox avec son nœud donne un jeton complet ; fichiers vides', () => {
	const plan = homepageImport(
		{
			services: parse(`
- Infra:
    - PVE:
        href: https://pve.example.com
        widget: { type: proxmox, url: https://192.0.2.10:8006, node: pve, username: "api@pam!home", password: s3cret }
`)
		},
		{ services: [], bookmarks: [], providers: {} }
	);
	assert.deepEqual(plan.sources[0].values, {
		url: 'https://192.0.2.10:8006',
		node: 'pve',
		token: 'api@pam!home=s3cret',
		href: 'https://pve.example.com'
	});
	assert.deepEqual(homepageImport({}, { services: [], bookmarks: [], providers: {} }), {
		services: [],
		bookmarks: [],
		sources: [],
		notes: []
	});
});
