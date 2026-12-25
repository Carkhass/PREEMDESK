import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEmpty, notifyChanges, notifyRequest, planDestination } from '#lib/notify/notify.js';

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
	const alerts = [
		{ id: 'a', title: 'A', severity: 'warning' },
		{ id: 'b', title: 'B', severity: 'critical' }
	];
	const step = notifyChanges({}, alerts, 0);
	const plan = (/** @type {any} */ destination) =>
		planDestination(
			step,
			step.next,
			{},
			destination,
			{ sent: {}, held: [] },
			{ now: 0, quiet: false }
		);
	assert.deepEqual(
		plan({ kind: 'ntfy', min: 'critical' }).batch.opened.map((a) => a.id),
		['b']
	);
	assert.equal(plan({ kind: 'ntfy' }).batch.opened.length, 2);
});

test('notifications : rappel d’une alerte qui dure, heures calmes et leur récapitulatif', () => {
	const HOUR = 60 * MIN;
	const disk = { id: 'disk', title: 'Disque plein', severity: 'warning' };
	const pve = { id: 'pve', title: 'Proxmox injoignable', severity: 'critical' };
	const destination = { kind: 'ntfy', remind: 6 };
	/** @type {any} */
	let known = {};
	/** @type {any} */
	let memo = { sent: {}, held: [] };
	const pass = (/** @type {any[]} */ alerts, /** @type {number} */ now, quiet = false) => {
		const { next, ...changes } = notifyChanges(known, alerts, now);
		const plan = planDestination(changes, next, known, destination, memo, { now, quiet });
		known = next;
		memo = plan.memo;
		return plan.batch;
	};

	// La nuit, le disque attend ; Proxmox, critique, part tout de suite.
	const night = pass([disk, pve], 0, true);
	assert.deepEqual(
		night.opened.map((a) => a.id),
		['pve']
	);
	// Proxmox revient pendant la nuit : critique, son retour part aussi.
	assert.deepEqual(
		pass([disk], 1 * HOUR, true).resolved.map((a) => a.id),
		['pve']
	);
	// Fin des heures calmes : le disque part, avec sa durée.
	const morning = pass([disk], 2 * HOUR);
	assert.equal(morning.opened[0].id, 'disk');
	assert.equal(morning.opened[0].ongoingMs, 2 * HOUR);
	assert.equal(isEmpty(pass([disk], 3 * HOUR)), true);
	// Six heures après son annonce, il est rappelé.
	assert.equal(pass([disk], 8 * HOUR).opened[0].ongoingMs, 8 * HOUR);
	assert.equal(isEmpty(pass([disk], 9 * HOUR)), true);
	// Rétabli la nuit suivante : le retour attend le matin.
	assert.equal(isEmpty(pass([], 20 * HOUR, true)), true);
	assert.deepEqual(
		pass([], 28 * HOUR).resolved.map((a) => a.id),
		['disk']
	);
});

test('notifications : une mémoire neuve ne renvoie pas les alertes déjà connues', () => {
	const disk = { id: 'disk', title: 'Disque plein', severity: 'warning' };
	const known = notifyChanges({}, [disk], 0).next;
	const { next, ...changes } = notifyChanges(known, [disk], MIN);
	const plan = planDestination(changes, next, known, { kind: 'ntfy' }, undefined, {
		now: MIN,
		quiet: false
	});
	assert.equal(isEmpty(plan.batch), true);
	assert.ok('disk' in plan.memo.sent);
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

	const pushover = notifyRequest(
		{ kind: 'pushover', token: 'app-tok', user: 'usr-key', device: 'iphone', sound: 'siren' },
		batch,
		'https://d.example'
	);
	assert.equal(pushover.url, 'https://api.pushover.net/1/messages.json');
	const poBody = JSON.parse(String(pushover.init.body));
	assert.equal(poBody.token, 'app-tok');
	assert.equal(poBody.user, 'usr-key');
	assert.equal(poBody.device, 'iphone');
	assert.equal(poBody.sound, 'siren');
	assert.equal(poBody.priority, 1);
	assert.equal(poBody.retry, undefined);
	assert.equal(poBody.url, 'https://d.example');
	assert.equal(poBody.url_title, 'Preemdesk');

	// Pushover en mode urgence sur critique : priorité 2 + retry/expire requis par l'API.
	const poUrgent = JSON.parse(
		String(
			notifyRequest({ kind: 'pushover', token: 'app-tok', user: 'usr-key', emergency: true }, batch)
				.init.body
		)
	);
	assert.equal(poUrgent.priority, 2);
	assert.equal(poUrgent.retry, 60);
	assert.equal(poUrgent.expire, 3600);

	// Pushover : essai (0), rétablissement (-1), bilan long plafonné à 1 024 car.
	const poTest = JSON.parse(
		String(
			notifyRequest(
				{ kind: 'pushover', token: 'app-tok', user: 'usr-key' },
				{ opened: [], resolved: [], test: true }
			).init.body
		)
	);
	assert.equal(poTest.priority, 0);
	const poResolved = JSON.parse(
		String(
			notifyRequest(
				{ kind: 'pushover', token: 'app-tok', user: 'usr-key' },
				{
					opened: [],
					resolved: [{ id: 'a', title: 'NAS', severity: 'critical', durationMs: 60_000 }]
				}
			).init.body
		)
	);
	assert.equal(poResolved.priority, -1);
	const poLong = JSON.parse(
		String(
			notifyRequest(
				{ kind: 'pushover', token: 'app-tok', user: 'usr-key' },
				{ opened: [], resolved: [], report: { title: 'x'.repeat(300), text: 'y'.repeat(1500) } }
			).init.body
		)
	);
	assert.equal(poLong.priority, -1);
	assert.equal(poLong.title.length, 250);
	assert.equal(poLong.message.length, 1024);
	assert.ok(poLong.message.endsWith('…'));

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

test('notifications : Slack, Matrix et Apprise produisent les bonnes requêtes', () => {
	const batch = {
		opened: [
			{
				id: 'a',
				title: 'Disque <nas> & co',
				severity: /** @type {const} */ ('critical'),
				meta: '98 %'
			}
		],
		resolved: []
	};

	const slack = notifyRequest(
		{ kind: 'slack', url: 'https://hooks.slack.com/x' },
		batch,
		'https://desk.lan'
	);
	assert.equal(slack.url, 'https://hooks.slack.com/x');
	const slackBody = JSON.parse(String(slack.init.body));
	assert.equal(slackBody.attachments[0].color, '#e5484d');
	assert.equal(slackBody.attachments[0].title_link, 'https://desk.lan');

	const matrix = notifyRequest(
		{ kind: 'matrix', url: 'https://matrix.example.org/', room: '!ops:example.org', token: 'tok' },
		batch,
		'https://desk.lan'
	);
	assert.match(
		matrix.url,
		/^https:\/\/matrix\.example\.org\/_matrix\/client\/v3\/rooms\/!ops%3Aexample\.org\/send\/m\.room\.message\//
	);
	assert.equal(matrix.init.method, 'PUT');
	assert.equal(/** @type {any} */ (matrix.init.headers).Authorization, 'Bearer tok');
	const matrixBody = JSON.parse(String(matrix.init.body));
	assert.equal(matrixBody.msgtype, 'm.text');
	assert.match(matrixBody.formatted_body, /&lt;nas&gt; &amp; co/);

	const apprise = notifyRequest(
		{ kind: 'apprise', url: 'https://apprise.lan/notify/lab', tag: 'homelab', token: 'sec' },
		batch,
		'https://desk.lan'
	);
	assert.equal(apprise.url, 'https://apprise.lan/notify/lab');
	assert.equal(/** @type {any} */ (apprise.init.headers).Authorization, 'Bearer sec');
	const appriseBody = JSON.parse(String(apprise.init.body));
	assert.equal(appriseBody.type, 'failure');
	assert.equal(appriseBody.tag, 'homelab');
	assert.match(appriseBody.body, /https:\/\/desk\.lan/);

	const appriseResolved = notifyRequest(
		{ kind: 'apprise', url: 'https://apprise.lan' },
		{
			opened: [],
			resolved: [{ id: 'a', title: 'Disque', severity: 'warning', durationMs: 60_000 }]
		}
	);
	assert.equal(appriseResolved.url, 'https://apprise.lan/notify');
	assert.equal(JSON.parse(String(appriseResolved.init.body)).type, 'success');
});
