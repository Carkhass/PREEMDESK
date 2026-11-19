import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forDestination, isEmpty, notifyChanges, notifyRequest } from '#lib/notify/notify.js';

const MIN = 60_000;

test('notifications : une alerte part quand elle naît, s’aggrave ou se rétablit, une seule fois', () => {
	const disk = { id: 'disk:nas', title: 'Stockage nas à 91 %', meta: '9 To', severity: 'warning' };
	const pve = { id: 'source:proxmox', title: 'Proxmox injoignable', severity: 'critical' };
	const info = { id: 'x', title: 'Rien de grave', severity: 'info' };

	const first = notifyChanges({}, [disk, pve, info], 0);
	assert.deepEqual(
		first.opened.map((a) => a.id),
		['disk:nas', 'source:proxmox']
	);
	assert.equal(first.resolved.length, 0);

	// Rien de neuf : rien ne part.
	const same = notifyChanges(first.next, [disk, pve], MIN);
	assert.equal(isEmpty(same), true);

	// Le disque passe en critique : il repart, marqué ; Proxmox revient après 12 min.
	const worse = notifyChanges(same.next, [{ ...disk, severity: 'critical' }], 12 * MIN);
	assert.deepEqual(worse.opened, [
		{
			id: 'disk:nas',
			title: disk.title,
			meta: '9 To',
			href: undefined,
			severity: 'critical',
			worse: true
		}
	]);
	assert.deepEqual(worse.resolved, [
		{
			id: 'source:proxmox',
			title: 'Proxmox injoignable',
			severity: 'critical',
			durationMs: 12 * MIN
		}
	]);
	// L'alerte qui dure garde sa date de naissance.
	assert.equal(worse.next['disk:nas'].since, 0);
});

test('notifications : chaque destination ne reçoit que sa gravité', () => {
	const batch = {
		opened: [
			{ id: 'a', title: 'A', severity: /** @type {const} */ ('warning') },
			{ id: 'b', title: 'B', severity: /** @type {const} */ ('critical') }
		],
		resolved: [{ id: 'c', title: 'C', severity: /** @type {const} */ ('warning'), durationMs: 1 }]
	};
	assert.deepEqual(
		forDestination(batch, 'critical').opened.map((a) => a.id),
		['b']
	);
	assert.equal(forDestination(batch, 'critical').resolved.length, 0);
	assert.equal(forDestination(batch).opened.length, 2);
});

test('notifications : Discord en cartes colorées, dix au plus par message', () => {
	const opened = Array.from({ length: 12 }, (_, i) => ({
		id: `s${i}`,
		title: `Service ${i} ne répond plus`,
		href: `https://s${i}.example.org`,
		severity: /** @type {'warning' | 'critical'} */ (i ? 'warning' : 'critical')
	}));
	const { url, init } = notifyRequest(
		{ kind: 'discord', url: 'https://discord.com/api/webhooks/1/x' },
		{ opened, resolved: [] },
		'https://desk.example.org'
	);
	assert.equal(url, 'https://discord.com/api/webhooks/1/x');
	const body = JSON.parse(String(init.body));
	assert.equal(body.username, 'Preemdesk');
	assert.equal(body.embeds.length, 10);
	assert.equal(body.embeds[0].color, 0xe5484d);
	assert.equal(body.embeds[0].url, 'https://s0.example.org');
	assert.equal(body.embeds[9].title, '+ 3 autres changements');
});

test('notifications : Telegram, ntfy, Gotify et webhook ont chacun leur forme', () => {
	const batch = {
		opened: [{ id: 'a', title: 'Disque <nas> & co', severity: /** @type {const} */ ('critical') }],
		resolved: []
	};
	const telegram = notifyRequest({ kind: 'telegram', token: '123:abc', chat: '42' }, batch);
	assert.equal(telegram.url, 'https://api.telegram.org/bot123:abc/sendMessage');
	const message = JSON.parse(String(telegram.init.body));
	assert.equal(message.chat_id, '42');
	assert.match(message.text, /Disque &lt;nas&gt; &amp; co/);

	const ntfy = notifyRequest(
		{ kind: 'ntfy', url: 'https://ntfy.sh/t', token: 'tk' },
		batch,
		'https://d.example'
	);
	const headers = /** @type {Record<string, string>} */ (ntfy.init.headers);
	assert.equal(headers.Priority, '5');
	assert.equal(headers.Authorization, 'Bearer tk');
	assert.equal(headers.Click, 'https://d.example');
	assert.match(headers.Title, /^=\?UTF-8\?B\?/);

	const gotify = notifyRequest({ kind: 'gotify', url: 'https://g.example/', token: 'gt' }, batch);
	assert.equal(gotify.url, 'https://g.example/message');
	assert.equal(/** @type {Record<string, string>} */ (gotify.init.headers)['X-Gotify-Key'], 'gt');
	assert.equal(JSON.parse(String(gotify.init.body)).priority, 8);

	const hook = JSON.parse(
		String(notifyRequest({ kind: 'webhook', url: 'https://n8n.example/h' }, batch).init.body)
	);
	assert.equal(hook.source, 'preemdesk');
	assert.equal(hook.opened[0].title, 'Disque <nas> & co');

	// Un essai part partout, sans alerte.
	const essai = notifyRequest(
		{ kind: 'discord', url: 'https://d' },
		{ opened: [], resolved: [], test: true }
	);
	assert.match(JSON.parse(String(essai.init.body)).embeds[0].description, /essai/);
});

test('sourdine : une alerte en sourdine se tait, puis parle si elle dure', async () => {
	const { muteAlerts, setMute } = await import('#lib/providers/mute.js');
	const fire = { id: 'smoke', title: 'Fumée', severity: 'critical' };
	const t0 = 1_000_000;
	// Déjà envoyée, puis en sourdine : rien ne part, même rétablie pendant la sourdine.
	let known = notifyChanges({}, [fire], t0).next;
	const mutes = setMute({}, 'smoke', t0 + 60_000, t0);
	let step = notifyChanges(known, muteAlerts([fire], mutes, t0 + 1), t0 + 1);
	assert.equal(step.opened.length + step.resolved.length, 0);
	step = notifyChanges(step.next, [], t0 + 2);
	assert.deepEqual(step.resolved, []);
	// Née pendant la sourdine : silence, puis l'alerte part si elle dure après.
	step = notifyChanges({}, muteAlerts([fire], mutes, t0 + 3), t0 + 3);
	assert.deepEqual([step.opened, step.next], [[], {}]);
	step = notifyChanges(step.next, muteAlerts([fire], mutes, t0 + 70_000), t0 + 70_000);
	assert.equal(step.opened.length, 1);
	// Tout couper, puis tout réactiver : les sourdines de chaque alerte partent avec.
	let all = setMute(mutes, '*', t0 + 30_000, t0);
	assert.equal(muteAlerts([{ id: 'x' }], all, t0)[0].muted, t0 + 30_000);
	all = setMute(all, '*', null, t0);
	assert.deepEqual(all, { ids: {} });
	// Une sourdine passée ne compte plus.
	assert.equal(muteAlerts([fire], mutes, t0 + 60_001)[0].muted, undefined);
});
