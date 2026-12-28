import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse } from 'yaml';
import {
	buildEnergyData,
	extractHaPowerItems,
	resolveTariff,
	tariffSettings
} from '#lib/providers/energy.js';
import { mapShellyStatus } from '#lib/providers/shelly.js';
import { applyEdits } from '#lib/config/write.js';
import { ConfigSchema } from '#lib/config/schema.js';
import * as v from 'valibot';

test('Shelly : lit Gen2/Gen3 (/rpc/Shelly.GetStatus) et Gen1 (/status)', () => {
	const gen2 = mapShellyStatus(
		{
			'switch:0': { apower: 124.6, voltage: 231.2, aenergy: { total: 4210.5 } },
			'pm1:0': { apower: 18.4, voltage: 231.0 }
		},
		'baie-shelly'
	);
	assert.equal(gen2?.watts, 143);
	assert.equal(gen2?.voltage, 231.2);
	assert.equal(gen2?.channels.length, 2);

	const gen1 = mapShellyStatus({ meters: [{ power: 88.3, total: 1200 }] }, 'prise-gen1');
	assert.equal(gen1?.watts, 88.3);
	assert.equal(gen1?.channels[0].totalWh, 20);
});

test('Énergie : priorité au tarif Home Assistant, puis heures creuses, puis tarif fixe', () => {
	const haStates = [
		{
			entity_id: 'sensor.tarif_edf',
			state: '0.1945',
			attributes: { unit_of_measurement: '€/kWh', friendly_name: 'Tempo Bleu HC' }
		},
		{
			entity_id: 'sensor.tarif_cents',
			state: '25.5',
			attributes: { unit_of_measurement: 'c€/kWh', friendly_name: 'Tarif centimes' }
		}
	];

	// 1. Entité HA prioritaire sur le YAML.
	const fromHa = resolveTariff(
		{ tariffEntity: 'sensor.tarif_edf', pricePerKwh: 0.3 },
		haStates,
		Date.now()
	);
	assert.equal(fromHa.source, 'homeassistant');
	assert.equal(fromHa.price, 0.1945);
	assert.equal(fromHa.label, 'Tempo Bleu HC');

	// Conversion centimes -> devise.
	const fromCents = resolveTariff({ tariffEntity: 'sensor.tarif_cents' }, haStates, Date.now());
	assert.equal(fromCents.price, 0.255);

	// 2. Repli heures creuses (22-6) à 23h30 locale.
	const night = new Date(2026, 11, 24, 23, 30, 0).getTime();
	const offPeak = resolveTariff(
		{ tariffEntity: 'sensor.absent', pricePerKwh: 0.27, offPeakPrice: 0.2, offPeakHours: '22-6' },
		haStates,
		night
	);
	assert.equal(offPeak.source, 'off-peak');
	assert.equal(offPeak.price, 0.2);

	// 3. En journée -> tarif fixe.
	const day = new Date(2026, 11, 24, 14, 0, 0).getTime();
	const fixed = resolveTariff(
		{ pricePerKwh: 0.27, offPeakPrice: 0.2, offPeakHours: '22-6' },
		null,
		day
	);
	assert.equal(fixed.source, 'fixed');
	assert.equal(fixed.price, 0.27);
});

test('Énergie : les réglages du tarif partent tous, et eux seuls', () => {
	const settings = {
		currency: '€',
		pricePerKwh: 0.27,
		offPeakPrice: 0.2,
		offPeakHours: '22-6',
		tariffEntity: 'sensor.tarif'
	};
	assert.deepEqual(
		tariffSettings({ ...settings, includeUps: false, entities: ['sensor.baie'] }),
		settings
	);
	assert.deepEqual(Object.values(tariffSettings()).filter(Boolean), []);
});

test('Énergie : extrait les capteurs W/kW Home Assistant et calcule les coûts', () => {
	const haStates = [
		{
			entity_id: 'sensor.baie_watts',
			state: '0.25',
			attributes: { device_class: 'power', unit_of_measurement: 'kW', friendly_name: 'Baie 19"' }
		},
		{
			entity_id: 'sensor.salon_temp',
			state: '21.5',
			attributes: { device_class: 'temperature', unit_of_measurement: '°C' }
		}
	];
	const haItems = extractHaPowerItems(haStates);
	assert.equal(haItems.length, 1);
	assert.equal(haItems[0].watts, 250);

	const data = buildEnergyData({
		items: [...haItems, { id: 'ups:eaton', name: 'Eaton', kind: 'ups', watts: 150 }],
		tariff: { price: 0.25, source: 'fixed', label: 'Tarif fixe', currency: '€' },
		totals: { todayKwh: 4.5, todayCost: 1.125, monthKwh: 100, monthCost: 25 }
	});
	assert.equal(data.totalWatts, 400);
	assert.equal(data.hourlyCost, 0.1);
	assert.equal(data.todayCost, 1.13);
	assert.equal(data.sources[0].share, 63);
});

test('Énergie : écriture YAML via applyEdits et validation ConfigSchema', () => {
	const edited = applyEdits('title: LAB\nlayouts: { desktop: { columns: [1fr], widgets: [] } }\n', {
		energy: {
			currency: '€',
			pricePerKwh: 0.2516,
			tariffEntity: 'sensor.tarif_edf_tempo',
			offPeakPrice: 0.2068,
			offPeakHours: '22-6'
		}
	});
	const parsed = parse(edited);
	assert.equal(parsed.energy.pricePerKwh, 0.2516);
	assert.equal(parsed.energy.tariffEntity, 'sensor.tarif_edf_tempo');
	const check = v.safeParse(ConfigSchema, parsed);
	assert.equal(check.success, true);
});
