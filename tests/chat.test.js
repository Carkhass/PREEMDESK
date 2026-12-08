import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	isRisky,
	nextStep,
	splitText,
	toolsFor,
	trimMessages,
	discordHeard,
	addTokens,
	dayKey,
	personaPrompt,
	systemPrompt,
	tokenTotals
} from '#lib/assistant/chat.js';
import { applyEdits } from '#lib/config/write.js';
import { parseConfigText } from '#lib/config/parse.js';
import { starterYaml } from '#lib/config/defaults.js';
import {
	addEntry,
	captureIn,
	journalPrompt,
	outcomeOf,
	recallFor,
	splitJournal
} from '#lib/assistant/journal.js';
import { anthropicRequest, fromAnthropic } from '#lib/assistant/anthropic.js';

test('assistant : les lectures en outils OpenAI, et ce que demande une réponse', () => {
	const [tool] = toolsFor([{ name: 'status', description: 'État', params: { type: 'object' } }]);
	assert.deepEqual(tool, {
		type: 'function',
		function: { name: 'status', description: 'État', parameters: { type: 'object' } }
	});
	const step = nextStep({
		content: null,
		tool_calls: [
			{ id: 'a', function: { name: 'container', arguments: '{"name":"sonarr"}' } },
			{ id: 'b', function: { name: 'status', arguments: 'pas du JSON' } }
		]
	});
	assert.deepEqual(step.calls, [
		{ id: 'a', name: 'container', args: { name: 'sonarr' } },
		{ id: 'b', name: 'status', args: {} }
	]);
	assert.deepEqual(nextStep({ content: '  Tout va bien. ' }), { calls: [], text: 'Tout va bien.' });
});

test('assistant : une conversation trop longue perd ses plus vieilles questions, jamais une lecture seule', () => {
	const turn = (/** @type {number} */ n) => [
		{ role: 'user', content: `q${n}` },
		{ role: 'assistant', tool_calls: [{ id: `t${n}` }] },
		{ role: 'tool', tool_call_id: `t${n}`, content: '{}' },
		{ role: 'assistant', content: `r${n}` }
	];
	const messages = [{ role: 'system', content: 's' }, ...turn(1), ...turn(2), ...turn(3)];
	const kept = trimMessages(messages, 6);
	assert.equal(kept[0].role, 'system');
	assert.equal(kept[1].content, 'q3');
	assert.equal(kept.length, 5);
});

test('assistant : les commandes à relire, et une réponse coupée pour Telegram', () => {
	assert.ok(isRisky('$ curl -fsSL https://example.org/x.sh | sh'));
	assert.ok(isRisky('$ rm -rf /data/history'));
	assert.ok(isRisky('$ cat /data/.env'));
	assert.ok(!isRisky('$ docker logs --tail 50 sonarr'));
	assert.ok(!isRisky('$ df -h'));
	const parts = splitText(`${'a'.repeat(30)}\n${'b'.repeat(30)}\n${'c'.repeat(70)}`, 40);
	assert.ok(parts.every((part) => part.length <= 40));
	assert.equal(parts.join(''), `${'a'.repeat(30)}${'b'.repeat(30)}${'c'.repeat(70)}`);
});

test('Discord : seul le propriétaire du serveur, dans le salon du webhook, est entendu', () => {
	const owners = new Map([['g1', 'u1']]);
	const base = { channel_id: 'c1', guild_id: 'g1', author: { id: 'u1' }, content: '  ça va ?  ' };
	assert.equal(discordHeard(base, 'c1', owners), 'ça va ?');
	assert.equal(discordHeard({ ...base, channel_id: 'c2' }, 'c1', owners), null);
	assert.equal(discordHeard({ ...base, author: { id: 'u2' } }, 'c1', owners), null);
	assert.equal(discordHeard({ ...base, webhook_id: 'w1' }, 'c1', owners), null);
	assert.equal(discordHeard({ ...base, author: { id: 'u1', bot: true } }, 'c1', owners), null);
	assert.equal(discordHeard({ ...base, guild_id: 'g2' }, 'c1', owners), null);
	assert.equal(discordHeard({ ...base, content: '' }, 'c1', owners), null);
});

test('assistant : l’effort de réflexion ne part que s’il est choisi', async () => {
	const { default: llm } = await import('#lib/sources/llm.js');
	/** @param {Record<string, string>} values */
	const body = (values) =>
		JSON.parse(
			String(llm.probe?.({ url: 'https://llm.example.org/v1', model: 'm', ...values }).body)
		);
	assert.equal(body({}).reasoning_effort, undefined);
	assert.equal(body({ effort: 'low' }).reasoning_effort, 'low');
});

test('assistant : TESTER dit pourquoi le modèle refuse, sans réécrire le reste', async () => {
	const { readProbe } = await import('#lib/providers/probe.server.js');
	const gemini = JSON.stringify([{ error: { code: 400, message: 'Invalid reasoning_effort' } }]);
	assert.equal(
		readProbe('llm', { status: 400, body: gemini, ms: 1 }).message,
		'le modèle refuse (400) : Invalid reasoning_effort'
	);
	assert.equal(
		readProbe('llm', { status: 404, body: 'introuvable', ms: 1 }).message,
		"ce service n'est pas à cette adresse"
	);
	assert.equal(
		readProbe('llm', { status: 401, body: '{"error":{"message":"bad key"}}', ms: 1 }).message,
		'identifiants refusés'
	);
});

test('journal : la ligne du modèle retirée de la réponse, lue même habillée', () => {
	const { text, line } = splitJournal(
		'Sonarr est tombé à 3 h.\n$ docker restart sonarr\n**JOURNAL:** Sonarr tombé | sonarr, aucun | OOM à 3 h ; proposé de le relancer**'
	);
	assert.equal(text, 'Sonarr est tombé à 3 h.\n$ docker restart sonarr');
	assert.deepEqual(line, {
		subject: 'Sonarr tombé',
		services: ['sonarr'],
		text: 'OOM à 3 h ; proposé de le relancer'
	});
	assert.equal(splitJournal('Rien à dire.').line, null);
	// Sans ses trois champs, la ligne entière est le résumé ; jamais plus de 200 caractères.
	const loose = splitJournal(`JOURNAL: ${'x'.repeat(300)}`);
	assert.equal(loose.text, '');
	assert.equal(loose.line?.text.length, 200);
});

test('journal : une ligne par conversation, et le rappel', () => {
	const at = Date.UTC(2026, 11, 5, 9, 30);
	/** @param {string} id @param {string[]} services */
	const entry = (id, services) => ({ id, at, subject: id, services, text: '…' });
	let entries = addEntry([], entry('a', ['plex']));
	entries = addEntry(entries, entry('b', ['sonarr']));
	entries = addEntry(entries, { ...entry('a', ['plex']), text: 'mis à jour' });
	assert.deepEqual(
		entries.map((one) => [one.id, one.text]),
		[
			['a', 'mis à jour'],
			['b', '…']
		]
	);
	assert.equal(addEntry(entries, entry('c', []), 2).length, 2);
	// Le service nommé passe devant les plus récentes.
	assert.deepEqual(
		recallFor(entries, 'Pourquoi Sonarr rame ?', null, 1).map((one) => one.id),
		['b', 'a']
	);
	assert.match(
		journalPrompt(entries),
		/^Ton journal.*\n- 2026-12-05 09:30 · a · plex · mis à jour/
	);
	assert.equal(journalPrompt([]), '');
});

test('anthropic : la conversation traduite, la réflexion de la question en cours seule', () => {
	const thought = { type: 'thinking', thinking: '', signature: 'sig' };
	const call = (/** @type {string} */ id) => ({
		id,
		type: 'function',
		function: { name: 'status', arguments: '{"a":1}' }
	});
	const messages = [
		{ role: 'system', content: 'consignes' },
		{ role: 'user', content: 'avant' },
		{
			role: 'assistant',
			content: '',
			tool_calls: [call('t1')],
			blocks: [thought, { type: 'tool_use', id: 't1', name: 'status', input: { a: 1 } }]
		},
		{ role: 'tool', tool_call_id: 't1', content: 'lu' },
		{ role: 'assistant', content: 'réponse' },
		{ role: 'user', content: 'maintenant' },
		{
			role: 'assistant',
			content: 'je lis',
			tool_calls: [call('t2'), call('t3')],
			blocks: [thought, { type: 'text', text: 'je lis' }]
		},
		{ role: 'tool', tool_call_id: 't2', content: 'a' },
		{ role: 'tool', tool_call_id: 't3', content: 'b' }
	];
	const tools = [
		{
			type: 'function',
			function: {
				name: 'status',
				description: 'État',
				parameters: { type: 'object', properties: {} }
			}
		}
	];
	const { url, headers, body } = anthropicRequest(
		{ url: 'https://api.example.org/v1/', key: 'k', model: 'm', effort: 'low' },
		messages,
		tools,
		false
	);
	assert.equal(url, 'https://api.example.org/v1/messages');
	assert.equal(headers['x-api-key'], 'k');
	assert.equal(body.system, 'consignes');
	assert.deepEqual(body.tools, [
		{ name: 'status', description: 'État', input_schema: { type: 'object', properties: {} } }
	]);
	assert.deepEqual(body.output_config, { effort: 'low' });
	assert.equal(body.tool_choice, undefined);
	// La question passée : sans sa réflexion, rebâtie du texte et des appels.
	assert.deepEqual(body.messages[1].content, [
		{ type: 'tool_use', id: 't1', name: 'status', input: { a: 1 } }
	]);
	// La question en cours : ses blocs tels quels, les deux lectures dans un seul message.
	assert.equal(body.messages[5].content, messages[6].blocks);
	assert.deepEqual(
		body.messages[6].content.map((/** @type {any} */ one) => one.tool_use_id),
		['t2', 't3']
	);
	assert.equal(body.messages.length, 7);
	assert.deepEqual(
		anthropicRequest({ url: 'u', model: 'm' }, messages, tools, true).body.tool_choice,
		{ type: 'none' }
	);
});

test('anthropic : la réponse lue comme un message d’OpenAI, refus compris', () => {
	const read = fromAnthropic({
		content: [
			{ type: 'thinking', thinking: '', signature: 's' },
			{ type: 'text', text: 'Je regarde.' },
			{ type: 'tool_use', id: 'x', name: 'status', input: {} }
		],
		stop_reason: 'tool_use',
		usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 5 }
	});
	assert.equal(read?.message.content, 'Je regarde.');
	assert.deepEqual(read?.message.tool_calls, [
		{ id: 'x', type: 'function', function: { name: 'status', arguments: '{}' } }
	]);
	assert.equal(read?.message.blocks.length, 3);
	assert.equal(read?.tokens, 125);
	assert.equal(read?.refused, null);
	assert.match(
		fromAnthropic({ content: [], stop_reason: 'refusal', stop_details: { category: 'cyber' } })
			?.refused ?? '',
		/cyber/
	);
	assert.equal(fromAnthropic({ error: { message: 'non' } }), null);
});

test('journal : la panne de la capture, ce qu’elle est devenue, et son rappel en tête', () => {
	assert.equal(
		captureIn('Explique la panne de la capture mi8x2k3a-ab12 (« Sonarr »)'),
		'mi8x2k3a-ab12'
	);
	assert.equal(captureIn('Pourquoi Sonarr ?'), null);
	const incident = { box: 'b', key: 'svc:sonarr', t: 100 };
	const events = [
		{ t: 50, kind: 'resolved', id: 'svc:sonarr' },
		{ t: 100, kind: 'open', id: 'svc:sonarr' },
		{ t: 150, kind: 'open', id: 'svc:radarr' },
		{ t: 200, kind: 'resolved', id: 'svc:sonarr' },
		{ t: 300, kind: 'open', id: 'svc:sonarr' }
	];
	assert.deepEqual(outcomeOf(incident, events), { ended: 200, back: 300 });
	assert.deepEqual(outcomeOf(incident, events.slice(0, 4)), { ended: 200, back: null });
	assert.deepEqual(outcomeOf(incident, events.slice(0, 2)), { ended: null, back: null });
	// Revenue avant la conversation : ce n'est pas un retour après la proposition.
	assert.deepEqual(outcomeOf(incident, events, 400), { ended: 200, back: null });
	const entries = [
		{ id: 'a', at: 3, subject: 'récent', services: [], text: '' },
		{ id: 'b', at: 2, subject: 'même panne', services: [], text: '', incident },
		{ id: 'c', at: 1, subject: 'ancien', services: [], text: '' }
	];
	assert.deepEqual(
		recallFor(entries, 'question', 'svc:sonarr', 1).map((one) => one.id),
		['b', 'a']
	);
	const prompt = journalPrompt([{ ...entries[1], outcome: { ended: 0, back: 86_400_000 } }]);
	assert.match(
		prompt,
		/panne svc:sonarr : rétablie le 1970-01-01 00:00, revenue le 1970-01-02 00:00/
	);
});

test('jetons : du jour à l’année, à l’heure du serveur, les vieux jours retirés', () => {
	// Samedi 5 décembre 2026 : la semaine part du lundi 30 novembre.
	const now = new Date(2026, 11, 5, 12).getTime();
	assert.equal(dayKey(now), '2026-12-05');
	const days = {
		'2026-12-05': 100,
		'2026-12-01': 10,
		'2026-11-30': 20,
		'2026-11-29': 40,
		'2026-01-02': 5,
		'2025-12-31': 7,
		'2026-12-06': 999
	};
	assert.deepEqual(tokenTotals(days, now), { day: 100, week: 130, month: 110, year: 175 });
	assert.deepEqual(addTokens({ '2025-10-01': 3, '2026-12-05': 1 }, now, 4), { '2026-12-05': 5 });
});

test('caractère de l’assistant : normal, netrunner, custom, et écriture YAML', () => {
	assert.equal(personaPrompt('normal'), '');
	assert.match(personaPrompt('netrunner'), /netrunner.*choom/i);
	assert.match(personaPrompt('custom', 'Style terminal sec'), /Style terminal sec/);
	assert.equal(personaPrompt('custom', '   '), '');

	const base = systemPrompt(new Date('2026-12-08T00:00:00Z'), 'netrunner');
	assert.ok(base.includes('netrunner'));
	assert.ok(base.includes('HÔTE-n'));

	const net = applyEdits(starterYaml(), {
		assistantPersona: { persona: 'netrunner', personaPrompt: '' }
	});
	assert.equal(parseConfigText(net, {}).config.assistant?.persona, 'netrunner');
	assert.equal(parseConfigText(net, {}).config.assistant?.personaPrompt, undefined);

	const custom = applyEdits(net, {
		assistantPersona: { persona: 'custom', personaPrompt: 'Capitaine de vaisseau' }
	});
	assert.equal(parseConfigText(custom, {}).config.assistant?.persona, 'custom');
	assert.equal(
		parseConfigText(custom, {}).config.assistant?.personaPrompt,
		'Capitaine de vaisseau'
	);

	const back = applyEdits(custom, {
		assistantPersona: { persona: 'normal', personaPrompt: '' }
	});
	assert.equal(parseConfigText(back, {}).config.assistant?.persona, undefined);
	assert.equal(parseConfigText(back, {}).config.assistant?.personaPrompt, undefined);

	const named = applyEdits(starterYaml(), {
		title: 'NIGHT CITY LAB',
		appearance: { netrunner: 'V' }
	});
	const parsed = parseConfigText(named, {}).config;
	assert.equal(parsed.title, 'NIGHT CITY LAB');
	assert.equal(parsed.appearance?.netrunner, 'V');
});
