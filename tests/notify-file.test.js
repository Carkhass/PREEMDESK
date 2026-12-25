import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { describeNotify, planNotifyEdit, removeNotify } from '#lib/config/notify-file.js';

const BASE = `title: LAB # le nom
# où partent les alertes
notify:
  - { kind: ntfy, url: https://ntfy.example.org/lab, token: "\${NTFY_TOKEN}", min: critical }
`;

test('notifications : une destination ajoutée garde son secret dans .env, et le reste du fichier', () => {
	const plan = planNotifyEdit(
		'title: LAB # le nom\n',
		null,
		'discord',
		{ url: 'https://discord.com/api/webhooks/1/abc', remind: '6', quiet: '23-7', critical: false },
		{},
		{}
	);
	assert.deepEqual(plan.errors, []);
	assert.deepEqual(plan.env, { NOTIFY_DISCORD_URL: 'https://discord.com/api/webhooks/1/abc' });
	assert.ok(plan.text.startsWith('title: LAB # le nom\n'));
	assert.ok(!plan.text.includes('discord.com'), 'le webhook ne va pas dans le YAML');
	assert.deepEqual(parse(plan.text).notify, [
		{ kind: 'discord', url: '${NOTIFY_DISCORD_URL}', remind: 6, quiet: '23-7' }
	]);
	// Une deuxième prend un autre nom ; le commentaire de la première reste.
	const second = planNotifyEdit(plan.text, null, 'discord', { url: 'https://x/2' }, plan.env, {});
	assert.deepEqual(Object.keys(second.env), ['NOTIFY_DISCORD_2_URL']);
});

test('notifications : la page apprend si un secret est défini, jamais sa valeur', () => {
	const [ntfy] = describeNotify(BASE, { NTFY_TOKEN: 'tk_secret' }, {});
	assert.equal(ntfy.kind, 'ntfy');
	assert.deepEqual(ntfy.secrets.token, { set: true, env: 'NTFY_TOKEN', locked: false });
	assert.equal(ntfy.values.url, 'https://ntfy.example.org/lab');
	assert.equal(ntfy.values.critical, true);
	assert.ok(!JSON.stringify(ntfy).includes('tk_secret'));
});

test('notifications : un jeton ne part pas vers une autre adresse sans être retapé', () => {
	const env = { NTFY_TOKEN: 'tk_secret' };
	const moved = planNotifyEdit(BASE, 0, 'ntfy', { url: 'https://evil.example.com/x' }, env, {});
	assert.equal(moved.errors[0]?.field, 'token');
	// Même adresse : le jeton reste tel quel. Retapé : il reprend sa variable.
	const same = planNotifyEdit(BASE, 0, 'ntfy', { url: 'https://ntfy.example.org/lab' }, env, {});
	assert.deepEqual(same.errors, []);
	assert.equal(parse(same.text).notify[0].min, undefined, 'critique décoché : min retiré');
	const typed = planNotifyEdit(
		BASE,
		0,
		'ntfy',
		{ url: 'https://other.example.org/lab', token: 'tk_new' },
		env,
		{}
	);
	assert.deepEqual(typed.env, { NTFY_TOKEN: 'tk_new' });
});

test('notifications : Slack, Matrix et Apprise gardent leurs secrets dans .env', () => {
	const slack = planNotifyEdit(
		'title: LAB\n',
		null,
		'slack',
		{ url: 'https://hooks.slack.com/services/T00/B00/XXX', name: 'Ops' },
		{},
		{}
	);
	assert.deepEqual(slack.errors, []);
	assert.deepEqual(slack.env, { NOTIFY_SLACK_URL: 'https://hooks.slack.com/services/T00/B00/XXX' });
	assert.deepEqual(parse(slack.text).notify, [
		{ kind: 'slack', name: 'Ops', url: '${NOTIFY_SLACK_URL}' }
	]);

	const matrix = planNotifyEdit(
		slack.text,
		null,
		'matrix',
		{ url: 'https://matrix.example.org', room: '!lab:example.org', token: 'syt_secret' },
		slack.env,
		{}
	);
	assert.deepEqual(matrix.errors, []);
	assert.deepEqual(matrix.env, { NOTIFY_MATRIX_TOKEN: 'syt_secret' });

	const apprise = planNotifyEdit(
		matrix.text,
		null,
		'apprise',
		{ url: 'https://apprise.lan/notify/homelab', tag: 'crit', urls: 'mailto://u:p@example.org' },
		{ ...slack.env, ...matrix.env },
		{}
	);
	assert.deepEqual(apprise.errors, []);
	assert.deepEqual(apprise.env, { NOTIFY_APPRISE_URLS: 'mailto://u:p@example.org' });
});

test('notifications : références, variables imposées, service changé et rappel invalide refusés', () => {
	const ask = (/** @type {Record<string, unknown>} */ typed, kind = 'gotify', index = null) =>
		planNotifyEdit(BASE, index, kind, typed, {}, { NOTIFY_GOTIFY_TOKEN: 'from-compose' }).errors;
	assert.match(ask({ url: 'https://g.example.org', token: '${OTHER}' })[0].message, /YAML/);
	// Une variable posée par le conteneur n'est pas reprise par une destination neuve.
	assert.deepEqual(
		Object.keys(
			planNotifyEdit(
				BASE,
				null,
				'gotify',
				{ url: 'https://g.example.org', token: 'x' },
				{},
				{
					NOTIFY_GOTIFY_TOKEN: 'from-compose'
				}
			).env
		),
		['NOTIFY_GOTIFY_2_TOKEN']
	);
	// Celle qu'une destination cite déjà ne se réécrit pas d'ici.
	const imposed = planNotifyEdit(
		BASE,
		0,
		'ntfy',
		{ url: 'https://ntfy.example.org/lab', token: 'x' },
		{},
		{ NTFY_TOKEN: 'from-compose' }
	);
	assert.match(imposed.errors[0].message, /imposée/);
	assert.equal(
		ask({ url: 'https://ntfy.example.org/lab' }, 'gotify', /** @type {any} */ (0))[0].field,
		'kind'
	);
	assert.equal(
		planNotifyEdit(BASE, null, 'webhook', { url: 'https://h/x', remind: '0' }, {}, {}).errors[0]
			.field,
		'remind'
	);
	assert.equal(planNotifyEdit(BASE, null, 'pigeon', {}, {}, {}).errors[0].field, 'kind');
});

test('notifications : retirer la dernière retire la section', () => {
	const text = removeNotify(BASE, 0);
	assert.equal(parse(text).notify, undefined);
	assert.ok(text.startsWith('title: LAB # le nom'));
});

test('notifications : la case « parler à l’assistant » de Telegram s’écrit et se relit', () => {
	const plan = planNotifyEdit(
		'title: LAB\n',
		null,
		'telegram',
		{ token: '123:abc', chat: '42', assistant: true },
		{},
		{}
	);
	assert.deepEqual(plan.errors, []);
	assert.equal(parse(plan.text).notify[0].assistant, true);
	assert.equal(describeNotify(plan.text, plan.env, {})[0].values.assistant, true);
	const off = planNotifyEdit(
		plan.text,
		0,
		'telegram',
		{ chat: '42', assistant: false },
		plan.env,
		{}
	);
	assert.equal(parse(off.text).notify[0].assistant, undefined);
});

test('notifications : le bot Discord de l’assistant va dans .env, sa case se relit', () => {
	const plan = planNotifyEdit(
		'title: LAB\n',
		null,
		'discord',
		{
			url: 'https://discord.example.org/api/webhooks/1/abc',
			bot: 'bot.jeton.secret',
			assistant: true
		},
		{},
		{}
	);
	assert.deepEqual(plan.errors, []);
	const stored = parse(plan.text).notify[0];
	assert.equal(stored.assistant, true);
	assert.match(stored.bot, /^\$\{NOTIFY_DISCORD_BOT\}$/);
	assert.ok(!plan.text.includes('bot.jeton.secret'));
	assert.equal(plan.env.NOTIFY_DISCORD_BOT, 'bot.jeton.secret');
	assert.equal(describeNotify(plan.text, plan.env, {})[0].values.assistant, true);
});

test('notifications : Pushover range token et user dans .env, et relit device, sound et emergency', async () => {
	const { safeParse } = await import('valibot');
	const { ConfigSchema } = await import('#lib/config/schema.js');
	const plan = planNotifyEdit(
		'title: LAB\n',
		null,
		'pushover',
		{
			token: 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5',
			user: 'u1v2w3x4y5z6a7b8c9d0e1f2g3h4i5',
			device: 'iphone-yann',
			sound: 'siren',
			emergency: true
		},
		{},
		{}
	);
	assert.deepEqual(plan.errors, []);
	assert.ok(!plan.text.includes('a1b2c3d4'));
	assert.ok(!plan.text.includes('u1v2w3x4'));
	assert.deepEqual(plan.env, {
		NOTIFY_PUSHOVER_TOKEN: 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5',
		NOTIFY_PUSHOVER_USER: 'u1v2w3x4y5z6a7b8c9d0e1f2g3h4i5'
	});
	const stored = parse(plan.text).notify[0];
	assert.deepEqual(stored, {
		kind: 'pushover',
		token: '${NOTIFY_PUSHOVER_TOKEN}',
		user: '${NOTIFY_PUSHOVER_USER}',
		device: 'iphone-yann',
		sound: 'siren',
		emergency: true
	});
	const [shown] = describeNotify(plan.text, plan.env, {});
	assert.equal(shown.kind, 'pushover');
	assert.equal(shown.secrets.token.set, true);
	assert.equal(shown.secrets.user.set, true);
	assert.equal(shown.values.device, 'iphone-yann');
	assert.equal(shown.values.sound, 'siren');
	assert.equal(shown.values.emergency, true);
	assert.ok(!JSON.stringify(shown).includes('u1v2w3x4'));

	const validated = safeParse(ConfigSchema.entries.notify, [
		{
			kind: 'pushover',
			token: plan.env.NOTIFY_PUSHOVER_TOKEN,
			user: plan.env.NOTIFY_PUSHOVER_USER,
			device: 'iphone-yann',
			sound: 'siren',
			emergency: true
		}
	]);
	assert.equal(validated.success, true);
	assert.equal(
		safeParse(ConfigSchema.entries.notify, [{ kind: 'pushover', token: 'only-token' }]).success,
		false
	);
});
