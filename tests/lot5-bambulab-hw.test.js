import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	decodeMqttPackets,
	encodeMqttConnect,
	encodeMqttPublish,
	encodeMqttSubscribe,
	mergeBambuPrint
} from '#lib/providers/bambulab-mqtt.js';
import { encodeBambuCamAuth, extractBambuJpegFrames } from '#lib/providers/bambulab-cam.js';
import bambulabSource from '#lib/sources/bambulab.js';
import { probe as probeBambulab } from '#lib/sources/bambulab.server.js';
import { readProbeError } from '#lib/providers/probe.server.js';
import {
	cleanPrintFile,
	mapBambuReport,
	mapMoonraker,
	mapOctoprint,
	mergePrinters,
	printerAlerts
} from '#lib/providers/printer3d.js';
import { kvmAlerts, mapJetkvm, mapPikvm, mergeKvms } from '#lib/providers/kvm.js';
import { mergeKvmsCard, mergePrintersCard } from '#lib/providers/merge.js';

test('bambulab-mqtt : encode CONNECT / SUBSCRIBE / PUBLISH et décode PUBLISH multi-octets', () => {
	const conn = encodeMqttConnect({
		clientId: 'preem-test',
		username: 'bblp',
		password: '12345678'
	});
	assert.equal(conn[0], 0x10);
	assert.ok(conn.toString('utf8').includes('MQTT'));
	assert.ok(conn.toString('utf8').includes('bblp'));

	const sub = encodeMqttSubscribe(1, 'device/01P00A/report');
	assert.equal(sub[0], 0x82);

	const payload = JSON.stringify({
		print: { gcode_state: 'RUNNING', mc_percent: 62, data: 'x'.repeat(200) }
	});
	const pub = encodeMqttPublish('device/01P00A/report', payload);
	assert.equal(pub[0], 0x30);

	// Découpage en deux morceaux pour valider l'accumulation TCP/TLS
	const part1 = pub.subarray(0, 15);
	const part2 = pub.subarray(15);
	const first = decodeMqttPackets(part1);
	assert.equal(first.packets.length, 0);
	assert.equal(first.rest.length, 15);

	const second = decodeMqttPackets(Buffer.concat([first.rest, part2]));
	assert.equal(second.packets.length, 1);
	assert.equal(second.rest.length, 0);
	assert.equal(second.packets[0].topic, 'device/01P00A/report');
	assert.equal(JSON.parse(String(second.packets[0].payload ?? '')).print.mc_percent, 62);
});

test('bambulab-mqtt : mergeBambuPrint fusionne les deltas partiels', () => {
	/** @type {Record<string, any>} */
	let acc = {};
	acc = mergeBambuPrint(acc, {
		gcode_state: 'RUNNING',
		subtask_name: 'cache/rack_bracket.gcode.3mf',
		nozzle_temper: 219.6,
		nozzle_target_temper: 220,
		ams: { ams: [{ id: '0', tray: [{ id: '0', tray_type: 'PETG', tray_color: '3AD6E0FF' }] }] }
	});
	acc = mergeBambuPrint(acc, {
		mc_percent: 71,
		layer_num: 88,
		total_layer_num: 120,
		mc_remaining_time: 18
	});
	assert.equal(cleanPrintFile(acc.subtask_name), 'rack_bracket');
	const mapped = mapBambuReport(acc, 'bambu-p1s');
	assert.equal(mapped.engine, 'BAMBU');
	assert.equal(mapped.state, 'printing');
	assert.equal(mapped.progress, 71);
	assert.equal(mapped.nozzle, 220);
	assert.equal(mapped.filaments[0].material, 'PETG');
	assert.equal(mapped.filaments[0].color, '#3AD6E0');
});

test('printer3d : Moonraker, OctoPrint, merge et alertes POULS', () => {
	const moon = mapMoonraker(
		{
			result: {
				status: {
					print_stats: { state: 'printing', filename: 'spool_holder.gcode', print_duration: 600 },
					virtual_sdcard: { progress: 0.5 },
					extruder: { temperature: 210.4, target: 210 },
					heater_bed: { temperature: 60.1, target: 60 },
					fan: { speed: 0.8 }
				}
			}
		},
		{ result: { webcams: [{ snapshot_url: '/webcam/?action=snapshot' }] } },
		'voron-v0',
		{ href: 'http://192.168.1.81:7125' }
	);
	assert.equal(moon.engine, 'KLIPPER');
	assert.equal(moon.progress, 50);
	assert.equal(moon.remainingMin, 10);
	assert.equal(moon.hasSnapshot, true);

	const octo = mapOctoprint(
		{
			state: 'Error: Thermal runaway',
			job: { file: { display: 'test.gcode' } },
			progress: { completion: 12 }
		},
		{ temperature: { tool0: { actual: 185, target: 0 }, bed: { actual: 55, target: 0 } } },
		'prusa-mk3'
	);
	assert.equal(octo.state, 'error');

	const card = mergePrinters([moon, octo]);
	assert.equal(card.printing, 1);
	assert.equal(card.errors, 1);

	const alerts = printerAlerts(card.printers);
	assert.equal(alerts.length, 1);
	assert.equal(alerts[0].id, 'printer3d:prusa-mk3');

	const merged = mergePrintersCard(
		[
			{ status: 'fulfilled', value: { printers: [moon] } },
			{ status: 'rejected', reason: new Error('timeout') }
		],
		['voron-v0', 'bambu-x1c']
	);
	assert.equal(merged.printers.length, 2);
	assert.equal(merged.printers[1].online, false);
});

test('kvm : PiKVM, JetKVM/NanoKVM, merge et alertes', () => {
	const pi = mapPikvm(
		{ ok: true, result: { enabled: true, leds: { power: true, hdd: false } } },
		{
			result: {
				streamer: {
					source: { online: true, resolution: { width: 1920, height: 1080, fps: 60 } },
					clients: 1
				}
			}
		},
		{ result: { drive: { connected: true, image: { name: 'debian-12.iso' } } } },
		'pikvm-nas',
		{ href: 'https://192.168.1.30', canControl: true }
	);
	assert.equal(pi.engine, 'PIKVM');
	assert.equal(pi.atxPower, true);
	assert.equal(pi.msdImage, 'debian-12.iso');
	assert.equal(pi.canControl, true);

	const nano = mapJetkvm(
		{ data: { video: { ready: true, width: 1280, height: 720 }, gpio: { power: false } } },
		'nanokvm-lab',
		{ label: 'NANOKVM', hasSnapshot: true }
	);
	assert.equal(nano.engine, 'NANOKVM');
	assert.equal(nano.atxPower, false);
	assert.equal(nano.resolution, '1280×720');

	const summary = mergeKvms([pi, nano]);
	assert.equal(summary.online, 2);

	const merged = mergeKvmsCard(
		[
			{ status: 'fulfilled', value: { kvms: [pi] } },
			{ status: 'rejected', reason: new Error('offline') }
		],
		['pikvm-nas', 'jetkvm-box']
	);
	assert.equal(merged.online, 1);
	assert.equal(merged.total, 2);
	assert.equal(kvmAlerts(merged.kvms).length, 1);
});

test('bambulab : pas de champ OPEN_FIELD obligatoire et message explicite au probe', async () => {
	assert.equal(
		bambulabSource.fields.some((f) => f.key === 'href'),
		false
	);
	assert.equal(bambulabSource.page, false);
	const res = await probeBambulab(
		{ host: '127.0.0.1', serial: '', key: '12345678' },
		readProbeError
	);
	assert.equal(res.ok, false);
	assert.match(res.message, /série|serial/i);
});

test('bambulab-cam : paquet auth 80 octets et décodage multi-morceaux des frames JPEG', () => {
	const auth = encodeBambuCamAuth('87654321');
	assert.equal(auth.length, 80);
	assert.equal(auth.readUInt32LE(0), 0x40);
	assert.equal(auth.readUInt32LE(4), 0x3000);
	assert.equal(auth.subarray(16, 20).toString('ascii'), 'bblp');
	assert.equal(auth.subarray(48, 56).toString('ascii'), '87654321');

	const fakeJpeg = Buffer.concat([
		Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
		Buffer.alloc(200, 0x42),
		Buffer.from([0xff, 0xd9])
	]);
	const header = Buffer.alloc(16);
	header.writeUInt32LE(fakeJpeg.length, 0);
	const packet = Buffer.concat([header, fakeJpeg]);

	const split = packet.subarray(0, 50);
	const p1 = extractBambuJpegFrames(split);
	assert.equal(p1.frames.length, 0);

	const p2 = extractBambuJpegFrames(Buffer.concat([p1.rest, packet.subarray(50)]));
	assert.equal(p2.frames.length, 1);
	assert.equal(p2.rest.length, 0);
	assert.deepEqual(p2.frames[0], fakeJpeg);

	const mapped = mapBambuReport({ gcode_state: 'IDLE' }, 'a1-mini', { hasSnapshot: true });
	assert.equal(mapped.hasSnapshot, true);
});
