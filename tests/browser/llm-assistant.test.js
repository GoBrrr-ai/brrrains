// tests/browser/llm-assistant.test.js — the assistant stack, headless.
// The stream contract (sse framing, arg repair, tool accretion by index),
// the context policy, the buddy service ears. No DOM; the real kernel.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { sseParser, parseArgs, streamChat } from '../../src/llm-stream.js';
import { GAME_TOOLS, wireTools, resolveContext } from '../../src/llm-tools.js';
import { buddyState, stepBuddy, buddyWave, buddyHop } from '../../src/ui/buddy.js';
import { Kernel } from '../../src/kernel.js';

const S = {
  get: (k) => ({
    'llm.baseUrl': 'http://unit.test/v1',
    'llm.apiKey': 'sk-test',
    'llm.model': 'test-model',
  })[k],
};

const sseResp = (lines) => ({
  ok: true,
  status: 200,
  headers: { get: () => 'text/event-stream' },
  body: (() => {
    const enc = new TextEncoder();
    return new ReadableStream({
      start(c) {
        for (const l of lines) c.enqueue(enc.encode(l));
        c.close();
      },
    });
  })(),
});

const delta = (d) => 'data: ' + JSON.stringify({ choices: [{ index: 0, delta: d }] }) + '\n\n';

test('sseParser: chunk splits, torn json, the sentinel, the tail', () => {
  const seen = [];
  let done = 0;
  const feed = sseParser((o) => seen.push(o), () => done++);
  feed('data: {"a":1}\n\ndata: {"b":');
  feed('2}\n'); // the tear, completed by the next chunk
  feed('data: [DONE]');
  feed.flushTail();
  assert.deepEqual(seen, [{ a: 1 }, { b: 2 }]);
  assert.equal(done, 1);
});

test('parseArgs: clean, torn tail, junk', () => {
  assert.deepEqual(parseArgs('{"paused":true}'), { paused: true });
  assert.deepEqual(parseArgs('{"paused":true'), { paused: true });
  assert.deepEqual(parseArgs('[1,2'), [1, 2]);
  assert.deepEqual(parseArgs(''), {});
  assert.deepEqual(parseArgs('nonsense{'), {});
});

test('streamChat: the stream path — reasoning, content, tool calls by index', async () => {
  const lines = [
    delta({ role: 'assistant' }),
    delta({ reasoning_content: 'think' }),
    delta({ content: 'Hel' }),
    delta({ content: 'lo' }),
    delta({ tool_calls: [{ index: 0, id: 't1', function: { name: 'set_paused', arguments: '{"pa' } }] }),
    delta({ tool_calls: [{ index: 0, function: { name: 'set_paused', arguments: 'used":true}' } }] }),
    'data: ' + JSON.stringify({ choices: [{ index: 0, finish_reason: 'tool_calls', delta: {} }] }) + '\n\n',
    'data: [DONE]\n\n',
  ];
  let reason = '';
  const tools = [];
  const out = await streamChat({
    S,
    messages: [],
    fetchImpl: async () => sseResp(lines),
    onReason: (t) => (reason += t),
    onTool: (tc) => tools.push(tc),
  });
  assert.equal(out.content, 'Hello');
  assert.equal(out.reasoning, 'think');
  assert.equal(reason, 'think');
  assert.equal(out.finish, 'tool_calls');
  assert.equal(out.toolCalls.length, 1);
  assert.equal(out.toolCalls[0].id, 't1');
  assert.equal(out.toolCalls[0].name, 'set_paused'); // the re-sent name kept once
  assert.equal(out.toolCalls[0].arguments, '{"paused":true}');
  assert.ok(tools.length >= 2); // the deltas fired as they landed
});

test('streamChat: the json fallback — one shot, tools intact', async () => {
  const payload = {
    choices: [{
      finish_reason: 'stop',
      message: {
        content: 'plain',
        reasoning: 'r2',
        tool_calls: [{ id: 'x', function: { name: 't', arguments: '{}' } }],
      },
    }],
  };
  const resp = { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => payload };
    const out = await streamChat({ S, messages: [], fetchImpl: async () => resp });
  assert.equal(out.content, 'plain');
  assert.equal(out.reasoning, 'r2');
  assert.equal(out.toolCalls[0].name, 't');
  assert.equal(out.toolCalls[0].id, 'x');
});

test('resolveContext + wireTools: the context policy', async () => {
  const k = new Kernel();
  await k.boot();
  const rc = resolveContext(k);
  assert.equal(rc.id, 'game');
  assert.equal(rc.tools, GAME_TOOLS); // the live table, by reference
  assert.deepEqual(
    wireTools([{ name: 'a', description: 'd', parameters: { type: 'object', properties: {} } }]),
    [{ type: 'function', function: { name: 'a', description: 'd', parameters: { type: 'object', properties: {} } } }],
  );
  const fake = { context: 'map', tools: [{ name: 'set_parameter' }] };
  k.services.set('assistant', fake);
  assert.equal(resolveContext(k).id, 'map');
  assert.equal(resolveContext(k).tools.length, 1);
  fake.context = 'menu';
  assert.equal(resolveContext(k).tools.length, 0); // the menu is talk-only
  fake.context = 'genome';
  assert.equal(resolveContext(k).id, 'genome');
  fake.context = 'wat';
  assert.equal(resolveContext(k).id, 'game'); // anything else: the live sim
});
test('the buddy stepper: bounded clocks, the talk mouth, the hop decays', () => {
  const st = buddyState();
  for (let i = 0; i < 5000; i++) stepBuddy(st, 0.016);
  assert.ok(st.blink >= 0 && st.blink <= 1);
  assert.ok(Number.isFinite(st.hop) && Math.abs(st.hop) < 20);
  buddyWave(st);
  buddyHop(st);
  for (let i = 0; i < 300; i++) stepBuddy(st, 0.016, { talk: true });
  assert.ok(st.mouth >= 0 && st.mouth <= 1);
  assert.ok(st.wave >= 0 && st.wave < 2);
  for (let i = 0; i < 2000; i++) stepBuddy(st, 0.016);
  assert.ok(st.wave >= 0 && st.wave < 2);
  assert.ok(Math.abs(st.hop) < 0.5, 'the spring never settles');
});
test('the assistant service: ears, queue, context transitions — headless', async () => {
  const { settingsPlugin } = await import('../../src/plugins/settings.js');
  const { assistantPlugin } = await import('../../src/plugins/assistant.js');
  const k = new Kernel();
  k.use(settingsPlugin);
  k.use(assistantPlugin);
  await k.boot();
  const a = k.get('assistant');
  assert.ok(a, 'the service lives');
  assert.equal(a.context, 'game');
  k.emit('ui:toast', { message: 'x' });
  k.emit('ui:toast', { message: 'x' }); // the same line twice — one bubble
  assert.equal(a.pending, 1);
  k.emit('ui:toast', { message: '💯 milestone — population 100' });
  k.emit('ui:tool', { tool: 'herb' });
  k.emit('ui:toolUse', { tool: 'herb', x: 12.7, y: 300.2 });
  assert.equal(a.pending, 3);
  const tools = [{ name: 'set_parameter', run: () => 'ok' }];
  k.emit('mm:ctx', { id: 'map', tools, snapshot: () => '{}' });
  assert.equal(a.context, 'map');
  assert.equal(a.tools, tools);
  k.emit('mm:ctx', { id: null }); // no DOM headless — the derivation says game
  assert.equal(a.context, 'game');
  assert.equal(a.tools.length, 0);
  // the cap — three pending, the oldest yields; the dedupe needs a hungry queue
  assert.equal(a.pending, 3);
  k.emit('ui:toast', { message: 'cap ok' });
  assert.equal(a.pending, 3);
});

test('the r119 ears: screen dedup, the guards, the milestone verbatim, the silent dead', async () => {
  const { settingsPlugin } = await import('../../src/plugins/settings.js');
  const { assistantPlugin } = await import('../../src/plugins/assistant.js');
  const k = new Kernel();
  k.use(settingsPlugin);
  k.use(assistantPlugin);
  await k.boot();
  const a = k.get('assistant');
  // the guards: an unknown pane and a creatureless selection stay silent
  const p0 = a.pending;
  k.emit('ui:pane', { id: 'wat' });
  k.emit('ui:selection', {});
  assert.equal(a.pending, p0);
  // the pane ear speaks; the screen dedup: the same view twice, one line
  k.emit('ui:pane', { id: 'evolution' });
  assert.equal(a.pending, p0 + 1);
  k.emit('mm:ctx', { id: null }); // the close shape — view derives game
  const afterScreen = a.pending;
  k.emit('mm:ctx', { id: null }); // the same view again — the seenView dedup
  assert.equal(a.pending, afterScreen, 'the second ping of one view is silent');
  // the milestone rides verbatim into the queue; the dead pass in silence
  k.emit('ui:toast', { message: '🏆 milestone — first hunt' });
  k.emit('fa:death', { creature: { name: 'zed' }, cause: 'starved' });
  assert.equal(a.pending, afterScreen + 1, 'the trophy queues, the death does not');
});

test('the voice: scene in system, data-only user, the rotation, the caps — stubbed wire', async () => {
  const { voiceLine } = await import('../../src/llm-voice.js');
  const calls = [];
  const queue = [
    'My flesh stretches, limbs reach.', // the transform eats the trailing period
    'My flesh stretches, limbs reach.',
    'x'.repeat(121), // over the 120 cap
    '', // the empty line
    '"Petal, my dear."', // the quote-strip
  ];
  const old = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), body: JSON.parse(opts?.body ?? '{}') });
    const content = queue.length ? queue.shift() : 'ok line';
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) };
  };
  try {
    const facts = { label: 'leg length', from: '0.4', to: '0.55', dir: 'raised' };
    const a = await voiceLine(S, 'genome', facts, undefined, []);
    assert.equal(a, 'my flesh stretches, limbs reach');
    const b = await voiceLine(S, 'genome', facts, undefined, [a]);
    assert.equal(b, a);
    // the wire shape — the echo-disease was the user turn carrying instructions
    assert.ok(calls[0].url.endsWith('/chat/completions'));
    assert.equal(calls[0].body.model, 'test-model');
    assert.equal(calls[0].body.max_tokens, 48);
    const [sys, usr] = calls[0].body.messages;
    assert.equal(sys.role, 'system');
    assert.ok(sys.content.includes('Genome Studio'), 'the scene lives in the system turn');
    assert.equal(usr.role, 'user');
    assert.ok(!usr.content.includes('Scene:'), 'no scene text in the user turn');
    assert.ok(usr.content.includes('leg length') && usr.content.includes('0.4'), 'the event data rides the user turn');
    // the rotation — same facts, different ask (the anti-repeat lever)
    assert.notEqual(calls[0].body.messages[1].content, calls[1].body.messages[1].content);
    // the caps
    assert.equal(await voiceLine(S, 'genome', facts, undefined, []), null, '121 chars — over the cap');
    assert.equal(await voiceLine(S, 'genome', facts, undefined, []), null, 'empty content — null');
    // the quote/space strip
    assert.equal(await voiceLine(S, 'genome', facts, undefined, []), 'petal, my dear');
    // the bad kind — no wire call at all
    const before = calls.length;
    assert.equal(await voiceLine(S, 'nope', {}, undefined, []), null);
    assert.equal(calls.length, before);
  } finally { globalThis.fetch = old; }
});
