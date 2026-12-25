import assert from 'node:assert/strict';
import test from 'node:test';
import { composeImport, parseComposeLabels, parseComposePorts } from '../src/lib/config/compose.js';

test('composeImport : extrait services, gluetun, Traefik, labels preemdesk.* et API', () => {
	const yaml = `
services:
  sonarr:
    image: lscr.io/linuxserver/sonarr:latest
    container_name: sonarr
    ports:
      - "8989:8989"
    labels:
      - preemdesk.group=Médias
      - preemdesk.meta=Séries TV
      - preemdesk.severity=warning
  gluetun:
    image: qmcgaw/gluetun:latest
    ports:
      - "8080:8080"
  qbittorrent:
    image: lscr.io/linuxserver/qbittorrent:latest
    network_mode: service:gluetun
    labels:
      traefik.enable: "true"
      traefik.http.routers.qbit.rule: "Host(\`qbit.lab.arpa\`)"
  gatus:
    image: twinproduction/gatus:latest
    ports:
      - "192.168.1.50:8085:8080"
  secret-tool:
    image: custom/app:1.0
    ports:
      - "9001:9001"
    labels:
      preemdesk.ignore: "true"
  postgres:
    image: postgres:16
`;
	const plan = composeImport(yaml, { services: [], providers: {} }, { hostBase: '192.168.1.20' });

	assert.equal(plan.services.length, 2);
	const media = plan.services.find((g) => g.group === 'Médias');
	assert.ok(media);
	assert.deepEqual(
		media.items.map((i) => ({ name: i.name, href: i.href })),
		[
			{ name: 'Sonarr', href: 'http://192.168.1.20:8989' },
			{ name: 'qBittorrent', href: 'https://qbit.lab.arpa' }
		]
	);
	assert.equal(media.items[0].meta, 'Séries TV');
	assert.equal(media.items[0].severity, 'warning');

	// Gatus n'exige pas de secret : prêt à être importé automatiquement dans providers.
	assert.equal(plan.sources.length, 1);
	assert.equal(plan.sources[0].kind, 'gatus');
	assert.equal(plan.sources[0].values.url, 'http://192.168.1.50:8085');

	// Sonarr et qBittorrent exigent un secret / login -> suggestions avec URL pour AddSourceForm.
	assert.deepEqual(
		plan.apiHints.map((h) => h.kind),
		['sonarr', 'qbittorrent']
	);
	assert.ok(plan.notes.some((n) => n.includes('secret-tool') && n.includes('preemdesk.ignore')));
});

test('composeImport : ignore les doublons et respecte la casse', () => {
	const yaml = `
services:
  radarr:
    image: lscr.io/linuxserver/radarr
    ports:
      - "7878:7878"
`;
	const plan = composeImport(
		yaml,
		{ services: ['Radarr'], providers: { radarr: { url: 'http://192.168.1.20:7878' } } },
		{ hostBase: '192.168.1.20' }
	);
	assert.equal(plan.services.length, 0);
	assert.equal(plan.apiHints[0].configured, true);
	assert.ok(plan.notes.some((n) => n.includes('déjà dans Services')));
});

test('parseComposePorts & parseComposeLabels gèrent les formes courtes et longues', () => {
	assert.deepEqual(
		parseComposePorts(['127.0.0.1:8080:80/tcp', { published: 9443, target: 9443 }]),
		[
			{ hostPort: 8080, containerPort: 80, hostIp: '127.0.0.1' },
			{ hostPort: 9443, containerPort: 9443, hostIp: '' }
		]
	);
	assert.deepEqual(parseComposeLabels(['a=1=2', 'b=ok']), { a: '1=2', b: 'ok' });
});
