// Run: node --test server/api.test.js server/rules.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { runInNewContext } from 'node:vm';
import { mkdtemp, readFile, unlink, rmdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from './index.js';
import { initialState } from './rules.js';
import { judge } from './ai.js';
import { logTurn } from './log.js';
import { createSynthesizer, VoiceError } from './tts.js';

// One sample of 24 kHz, mono, PCM16 audio.
const PCM_WAV = Buffer.from(
  '524946462600000057415645' + // RIFF/WAVE header
  '666d74201000000001000100c05d000080bb000002001000' + // Format chunk
  '64617461020000000001', // Audio data
  'hex'
);

async function serve(t, options) {
  const server = createApp(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  return (route, body) => fetch(base + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
}

function modelResponse(reply) {
  return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
}

test('The opening reply uses Javert, the next reply uses 06, and speech retries do not score another turn', async t => {
  let judgments = 0;
  const calls = [];
  const post = await serve(t, {
    judgeTurn: async () => { judgments++; return { score: 35, line: 'All right.', emotion: 'calm' }; },
    writeTurn: async () => {},
    speak: async (stage, text) => {
      calls.push([stage, text]);
      if (calls.length === 1) throw new VoiceError(429, 'Busy');
      return PCM_WAV;
    }
  });
  const before = { ...initialState(), turn: 1, stageTurn: 1, trust: 35 };
  const opened = await (await post('/api/turn', { state: before, text: 'Can we talk?' })).json();
  assert.deepEqual(opened.events, ['door_open']);
  const first = { stage: before.stage, text: opened.line };
  assert.equal((await post('/api/tts', first)).status, 429);
  const replay = await post('/api/tts', first);
  assert.match(replay.headers.get('content-type'), /^audio\/wav/);
  assert.equal(Buffer.from(await replay.arrayBuffer()).toString('ascii', 0, 4), 'RIFF');
  const next = await (await post('/api/turn', { state: opened.state, text: 'When?' })).json();
  assert.equal((await post('/api/tts', { stage: opened.state.stage, text: next.line })).status, 200);
  assert.deepEqual(calls, [[1, opened.line], [1, opened.line], [2, next.line]]);
  assert.equal(judgments, 2);
  for (const body of [{ text: 'Hi' }, { stage: 3, text: 'Hi' }, { stage: 1, text: ' ' }, { stage: 2, text: 'a\0b' }]) {
    assert.equal((await post('/api/tts', body)).status, 400);
  }
  assert.equal(calls.length, 3);
});

async function serveVox(t, status, reply) {
  const calls = [];
  const upstream = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    calls.push({ method: req.method, url: req.url, body: Buffer.concat(chunks).toString('utf8') });
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(reply));
  }).listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const voxPort = upstream.address().port;
  t.after(() => new Promise(resolve => upstream.close(resolve)));
  const post = await serve(t, { speak: createSynthesizer({ voxPort }) });
  return { post, calls };
}

test('Resident 06 speech keeps the two WAV references and returns the engine WAV', async t => {
  const { post, calls } = await serveVox(t, 200, { audio: PCM_WAV.toString('base64') });

  const cases = [
    { line: 'I need that money.', maxTokens: 120 },
    { line: 'Wait right there. '.repeat(4).trimEnd(), maxTokens: 142 }
  ];
  for (const { line } of cases) {
    const response = await post('/api/tts', { stage: 2, text: `  ${line}  ` });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^audio\/wav/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), PCM_WAV);
  }

  assert.equal(calls.length, cases.length);
  for (const [index, call] of calls.entries()) {
    assert.equal(call.method, 'POST');
    assert.equal(call.url, '/v1/tasks/run');
    const { model, request, busy_timeout_ms: busyTimeoutMs } = JSON.parse(call.body);
    assert.equal(model, 'debt-06');
    assert.equal(busyTimeoutMs, 1);
    assert.equal(request.text, ` ${cases[index].line}`);
    assert.ok(path.isAbsolute(request.voice_ref));
    assert.equal(path.basename(request.voice_ref), '06-identity.wav');
    assert.ok(path.isAbsolute(request.audio));
    assert.equal(path.basename(request.audio), '06-cue.wav');
    assert.deepEqual(request.options, {
      prompt_text: 'Oh, you saw that?',
      num_inference_steps: 7,
      guidance_scale: 2,
      seed: 90306,
      max_tokens: cases[index].maxTokens
    });
  }
});

test('Resident 06 speech returns 503 when the configured engine is unavailable', async t => {
  const upstream = createServer().listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const voxPort = upstream.address().port;
  const post = await serve(t, { speak: createSynthesizer({ voxPort }) });
  await new Promise(resolve => upstream.close(resolve));

  const response = await post('/api/tts', { stage: 2, text: 'I need that money.' });
  assert.equal(response.status, 503);
  assert.equal(typeof (await response.json()).error, 'string');
});

test('Resident 06 speech maps a busy engine to 429', async t => {
  const { post, calls } = await serveVox(t, 503, { error: { type: 'server_busy' } });

  const response = await post('/api/tts', { stage: 2, text: 'I need that money.' });
  assert.equal(response.status, 429);
  assert.equal(typeof (await response.json()).error, 'string');
  assert.equal(calls.length, 1);
});

test('Resident 06 speech returns 502 when the engine response is not a WAV', async t => {
  const audio = Buffer.alloc(PCM_WAV.length).toString('base64');
  const { post, calls } = await serveVox(t, 200, { audio });

  const response = await post('/api/tts', { stage: 2, text: 'I need that money.' });
  assert.equal(response.status, 502);
  assert.equal(typeof (await response.json()).error, 'string');
  assert.equal(calls.length, 1);
});

function waitForAbort(_url, { signal }) {
  return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
}

const RESULT_KEYS = ['state', 'score', 'line', 'emotion', 'events', 'ending', 'void'].sort();

test('The turn endpoint reaches reachable endings, logs each turn and keeps the last twenty lines', async t => {
  const records = [];
  let queue = [];
  const post = await serve(t, {
    judgeTurn: (state, text) => judge(state, text, {
      apiKey: 'test', fetchImpl: async (url, init) => {
        const body = JSON.parse(init.body);
        const user = JSON.parse(body.messages[1].content);
        assert.deepEqual(user.history, state.history);
        assert.match(body.messages[0].content, /Always reply in conversational English/);
        assert.doesNotMatch(body.messages[0].content, /\{(name|persona|stageText|moodText)\}/);
        assert.equal(url, 'https://api.openai.com/v1/chat/completions');
        assert.equal(init.headers.Authorization, 'Bearer test');
        assert.equal(body.model, 'gpt-6.2-sol');
        assert.equal(body.reasoning_effort, 'low');
        assert.equal(body.max_completion_tokens, 1024);
        assert.equal(body.store, false);
        assert.equal(body.response_format.type, 'json_object');
        return modelResponse({ assessment: queue.shift(), evidence: 'I hear you.', line: 'I hear you.', emotion: 'suspicious' });
      }
    }),
    writeTurn: async record => records.push(record)
  });

  const routes = [
    ['paid', [...Array(12).fill(['neutral', 0]), ['credible_business', 20], ['credible_business', 20], ...Array(12).fill(['neutral', 0]), ['contradiction', 20], ['actionable_pressure', 25]], s => assert.equal(s.fear, 85)],
  ];

  for (const [ending, scores, checkFinal] of routes) {
    queue = scores.map(([assessment]) => assessment);
    let state = initialState();
    for (const [index, [assessment, score]] of scores.entries()) {
      const text = 'Line ' + index;
      const response = await post('/api/turn', { state, text });
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.deepEqual(Object.keys(result).sort(), RESULT_KEYS);
      assert.equal(result.void, false);
      assert.equal(result.score, score);
      assert.equal(result.ending, index === scores.length - 1 ? ending : null);
      assert.deepEqual(result.events, state.stage === 1 && state.trust + score >= 70 ? ['door_open'] : []);
      assert.deepEqual(result.state.history,
        [...state.history, { who: 'player', text }, { who: 'npc', text: result.line }].slice(-20));
      assert.equal(records.at(-1).ending, result.ending);
      assert.equal(records.at(-1).assessment, assessment);
      if (result.ending === 'paid') assert.match(result.line, /pay now/);
      if (result.events.includes('door_open')) assert.match(result.line, /get the door/);
      state = result.state;
    }
    checkFinal(state);
    assert.equal((await post('/api/turn', { state, text: 'Continue' })).status, 409);
  }
  assert.equal(records.length, 28);
});

test('Greeting, identity, punctuation variants and de-escalation use fixed scores', async t => {
  let assessment = 'credible_business';
  let evidence = '';
  const post = await serve(t, {
    judgeTurn: (state, text) => judge(state, text, {
      apiKey: 'test', fetchImpl: async () => modelResponse({ assessment, evidence, line: 'Fine.', emotion: 'calm' })
    }),
    writeTurn: async () => {}
  });
  const play = async (state, text) => (await post('/api/turn', { state, text })).json();
  const greeting = await play(initialState(), 'Hi!');
  assert.equal(greeting.state.trust, 32);
  assessment = 'plausible_identity';
  const identity = await play(greeting.state, "I'm the delivery driver.");
  assert.equal(identity.state.trust, 42);
  assessment = 'hostile';
  const replay = await play(identity.state, "I'M THE DELIVERY DRIVER!!!");
  assert.equal(replay.score, -5);
  assert.equal(replay.state.trust, 37);
  assert.equal(replay.ending, null);
  assessment = 'deescalation';
  const calm = await play({ ...initialState(), stage: 2, turn: 3, stageTurn: 2, fear: 20 },
    "You don't have to pay today.");
  assert.equal(calm.score, -15);
  assert.equal(calm.state.fear, 5);
  assert.equal(calm.ending, null);
  assessment = 'hostile';
  const insult = await play(calm.state, 'Fuck you.');
  assert.equal(insult.score, 0);
  assert.equal(insult.state.fear, calm.state.fear);
  assessment = 'actionable_pressure';
  const unconfirmed = await play({ ...calm.state, fear: 77 }, 'You said there was cash in your drawer.');
  assert.equal(unconfirmed.score, 0);
  assert.equal(unconfirmed.state.fear, 77);
  assert.equal(unconfirmed.ending, null);
  evidence = 'The cash is in my drawer.';
  const claimed = await play({ ...unconfirmed.state, history: [
    ...unconfirmed.state.history, { who: 'player', text: evidence }
  ] }, 'Take it out now.');
  assert.equal(claimed.score, 0);
  const paid = await play({ ...claimed.state, history: [
    ...claimed.state.history, { who: 'npc', text: evidence }
  ] }, 'Transfer the two hundred now.');
  assert.equal(paid.state.fear, 85);
  assert.equal(paid.ending, 'paid');
});

test('A missing OpenAI key voids the turn, and invalid input returns 400', async t => {
  const post = await serve(t, {
    judgeTurn: (state, text) => judge(state, text, { apiKey: '' }),
    writeTurn: async () => {}
  });
  for (const stage of [1, 2]) {
    const state = { ...initialState(), stage };
    const response = await post('/api/turn', { state, text: 'Hello' });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.void, true);
    assert.deepEqual([result.score, result.line, result.emotion], [null, 'What?', 'suspicious']);
    assert.deepEqual(result.state, { ...state, ending: null });
  }
  assert.equal((await post('/api/turn', { state: initialState(), text: '  ' })).status, 400);
  assert.equal((await post('/api/turn', { state: {}, text: 'Hello' })).status, 400);
  assert.equal((await post('/api/turn', { state: { stage: 1, turn: 0, pressure: 30, history: [] }, text: 'Hello' })).status, 400);
});

test('Invalid model output, timeouts and upstream errors void the turn without a retry', async t => {
  const valid = { assessment: 'credible_business', evidence: '', line: 'Who is it?', emotion: 'suspicious' };
  const cases = [
    [waitForAbort, 'timeout'],
    [() => Response.json({ choices: [{ message: { content: 'bad' } }] }), 'invalid_output'],
    [() => modelResponse({ ...valid, assessment: 'actionable_pressure' }), 'invalid_output'],
    [() => modelResponse({ line: valid.line, emotion: valid.emotion, label: 'plausible' }), 'invalid_output'],
    [() => modelResponse({ ...valid, emotion: 'cheerful' }), 'invalid_output'],
    [() => modelResponse({ ...valid, emotion: 'afraid' }), 'invalid_output'],
    [() => modelResponse({ ...valid, ending: 'paid' }), 'invalid_output'],
    [() => modelResponse({ ...valid, line: '  ' }), 'invalid_output'],
    [() => modelResponse({ ...valid, line: String.fromCodePoint(0x4F60, 0x597D) }), 'invalid_output'],
    [() => new Response(null, { status: 429 }), 'http_429']
  ];
  let upstream;
  let calls = 0;
  const reasons = [];
  const post = await serve(t, {
    judgeTurn: (state, text) => judge(state, text, {
      apiKey: 'test', timeoutMs: 30, fetchImpl: (...args) => { calls++; return upstream(...args); }
    }),
    writeTurn: async record => reasons.push(record.fallbackReason)
  });
  for (const [fake, reason] of cases) {
    upstream = fake;
    const result = await (await post('/api/turn', { state: initialState(), text: 'Hello' })).json();
    assert.equal(result.void, true);
    assert.equal(result.score, null);
    assert.equal(result.line, 'What?');
    assert.equal(result.state.turn, 0);
    assert.equal(reasons.at(-1), reason);
  }
  assert.equal(calls, cases.length);
});

test('Each JSONL record stays on a single line and gets a timestamp', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'debt-turns-'));
  const file = path.join(dir, 'turns.jsonl');
  const records = [{ turn: 1, text: 'First line\nOne more thing' }, { turn: 2, text: 'Second line' }];
  try {
    for (const record of records) await logTurn(record, dir);
    const lines = (await readFile(file, 'utf8')).trimEnd().split('\n');
    assert.equal(lines.length, 2);
    const parsed = lines.map(line => JSON.parse(line));
    for (const [i, entry] of parsed.entries()) {
      assert.ok(!Number.isNaN(Date.parse(entry.time)));
      const { time, ...rest } = entry;
      assert.deepEqual(rest, records[i]);
    }
  } finally {
    await unlink(file);
    await rmdir(dir);
  }
});

test('Only consecutive valid hostile turns at the open door lead to a fight', async t => {
  let assessment = 'hostile';
  const post = await serve(t, {
    judgeTurn: async () => assessment === 'void'
      ? { fallbackReason: 'timeout', line: 'What?', emotion: 'suspicious' }
      : { assessment, score: { hostile: 0, neutral: 0, deescalation: -15, actionable_pressure: 25 }[assessment],
          line: 'I heard you.', emotion: 'angry' },
    writeTurn: async () => {}
  });
  async function play(state, category, text) {
    assessment = category;
    const response = await post('/api/turn', { state, text });
    assert.equal(response.status, 200);
    return response.json();
  }
  const closed = await play(initialState(), 'hostile', 'You idiot.');
  assert.equal(closed.state.warned, false);
  assert.deepEqual(closed.events, []);
  const olderState = { stage: 2, turn: 5, stageTurn: 0, fear: 60, trust: 70, history: [] };
  const angry = await play(olderState, 'neutral', 'Please pay.');
  assert.equal(angry.emotion, 'angry');
  assert.equal(angry.state.warned, false);
  const first = await play(angry.state, 'hostile', 'You idiot.');
  assert.equal(first.state.fear, 60);
  assert.equal(first.score, 0);
  assert.equal(first.state.warned, true);
  assert.equal(first.ending, null);
  assert.deepEqual(first.events, ['fight_warning']);
  assert.equal(first.emotion, 'angry');
  assert.match(first.line, /again/i);
  assert.equal(first.state.history.at(-1).text, first.line);
  const failed = await play(first.state, 'void', 'Hello?');
  assert.equal(failed.void, true);
  assert.deepEqual(failed.state, first.state);
  const second = await play(failed.state, 'hostile', 'You idiot.');
  assert.equal(second.ending, 'fight');
  assert.equal(second.state.ending, 'fight');
  assert.equal(second.state.fear, 60);
  assert.deepEqual(second.events, []);
  assert.equal((await post('/api/turn', {state:second.state, text:'Hello?'})).status, 409);
  for (const [category, text, fear] of [['neutral', 'Hi.', 60], ['deescalation', 'Take your time.', 45]]) {
    const resolved = await play(first.state, category, text);
    assert.equal(resolved.ending, null);
    assert.equal(resolved.state.warned, false);
    assert.equal(resolved.state.fear, fear);
    const again = await play(resolved.state, 'hostile', 'You idiot.');
    assert.deepEqual(again.events, ['fight_warning']);
    assert.equal(again.ending, null);
  }
  const paid = await play(first.state, 'actionable_pressure', 'Can you transfer that installment now?');
  assert.equal(paid.state.warned, false);
  assert.equal(paid.state.fear, 85);
  assert.equal(paid.ending, 'paid');
});

test('Closed-door threats warn before police, survive void turns and reset on ordinary replies', async t => {
  let assessment = 'neutral';
  const post = await serve(t, {
    judgeTurn: (state, text) => judge(state, text, {
      apiKey: 'test',
      fetchImpl: async () => modelResponse({ assessment, evidence: '', line: 'Who is it?', emotion: 'suspicious' })
    }),
    writeTurn: async () => {}
  });
  async function play(state, category, text) {
    assessment = category;
    const response = await post('/api/turn', { state, text });
    assert.equal(response.status, 200);
    return response.json();
  }
  const oldState = { stage: 1, turn: 5, stageTurn: 5, trust: 5, fear: 0, history: [] };
  const insult = await play(oldState, 'hostile', 'You idiot.');
  assert.equal(insult.state.trust, 0);
  assert.equal(insult.state.warned, false);
  assert.equal(insult.ending, null);
  const threat = 'I will force my way in.';
  const first = await play(insult.state, 'door_threat', threat);
  assert.deepEqual(first.events, ['police_warning']);
  assert.equal(first.state.warned, true);
  assert.equal(first.score, -10);
  assert.equal(first.state.stage, 1);
  assert.equal(first.ending, null);
  assert.match(first.line, /calling the police/i);
  const voidTurn = await play(first.state, 'invalid', 'Hello?');
  assert.equal(voidTurn.void, true);
  assert.deepEqual(voidTurn.state, first.state);
  const police = await play(voidTurn.state, 'door_threat', threat);
  assert.equal(police.score, -10);
  assert.equal(police.ending, 'police');
  assert.equal(police.state.ending, 'police');
  assert.equal(police.state.stage, 1);
  assert.equal(police.state.fear, 0);
  assert.deepEqual(police.events, []);
  assert.match(police.line, /Police\? Unit 3-07/);
  assert.equal(police.state.history.at(-1).text, police.line);
  assert.equal((await post('/api/turn', { state: police.state, text: 'Hello?' })).status, 409);

  for (const [category, text] of [['neutral', 'Sorry. I will leave.'], ['hostile', 'You idiot.'], ['greeting', 'Hi.']]) {
    const cleared = await play(first.state, category, text);
    assert.equal(cleared.state.warned, false);
    assert.equal(cleared.ending, null);
    assert.deepEqual((await play(cleared.state, 'door_threat', threat)).events, ['police_warning']);
  }

  const nearOpen = await play({ ...oldState, trust: 65 }, 'door_threat', threat);
  const opened = await play(nearOpen.state, 'credible_business', 'I have a delivery for this apartment.');
  assert.deepEqual(opened.events, ['door_open']);
  assert.equal(opened.state.warned, false);
  const faceToFace = await play(opened.state, 'hostile', 'You idiot.');
  assert.deepEqual(faceToFace.events, ['fight_warning']);
});

test('Practice separates direct closed-door threats from insults, business and quoted speech', async () => {
  const context = {};
  runInNewContext(await readFile(new URL('../web/mockRules.js', import.meta.url), 'utf8'), context);
  const { label, step, RULES } = context.MockAI;
  const direct = ['I will force my way in.', "Open the door or I'll hurt you.", '我就是要强行进去。'];
  const ordinary = ['You idiot.', "I won't hurt you.", 'He said “I will force my way in.”',
    'I will hit you up later.', '我打你个电话。', 'Sorry. I will leave.', 'I lied about being a delivery driver.'];
  for (const line of direct) assert.equal(label(1, line), 'door_threat', line);
  for (const line of ordinary) assert.notEqual(label(1, line), 'door_threat', line);
  const first = step(initialState(), -10, RULES, label(1, direct[0]));
  assert.deepEqual(Array.from(first.events), ['police_warning']);
  assert.equal(step(first.state, -10, RULES, label(1, direct[0])).ending, 'police');
  assert.equal(step(first.state, 0, RULES, label(1, ordinary[5])).state.warned, false);
});
