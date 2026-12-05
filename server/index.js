import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { judge } from './ai.js';
import { step } from './rules.js';
import { logTurn } from './log.js';
import { createSynthesizer, VoiceError } from './tts.js';

const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rules = JSON.parse(readFileSync(path.join(projectDir, 'data/rules.json'), 'utf8'));
const transitions = {
  paid: { line: "All right, I get it. I'll pay now. Just keep your voice down, will you?", emotion: 'scared' },
  police_warning: { line: "Back off. I've got my phone. Threaten me again and I'm calling the police.", emotion: 'angry' },
  police: { line: "Police? Unit 3-07. Someone's threatening me at my door.", emotion: 'scared' },
  fight_warning: { line: "Watch your mouth. Talk to me like that again and I'll swing.", emotion: 'angry' },
  fight: { line: "I warned you!", emotion: 'angry' },
  door_open: { line: "All right, hang on. Let me get the door. This latch always sticks.", emotion: 'calm' }
};
const normalizeDialogue = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const ENDINGS = ['police', 'slammed', 'paid', 'kicked', 'fight'];

function validText(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 1000;
}

// Returns a clean copy of the state, or null if it is malformed.
function readState(value) {
  if (!value || ![1, 2].includes(value.stage)) return null;
  const { stage, turn, stageTurn, trust, fear, history, ending = null } = value;
  if (![turn, stageTurn, trust, fear].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  if (stage === 1 && fear !== 0) return null;
  if ('warned' in value && typeof value.warned !== 'boolean') return null;
  if (ending !== null && !ENDINGS.includes(ending)) return null;
  if (!Array.isArray(history) || !history.every(entry => entry &&
      ['player', 'npc'].includes(entry.who) && validText(entry.text))) return null;
  return {
    stage, turn, stageTurn, trust, fear, ending,
    ...(value.warned === undefined ? {} : { warned: value.warned }),
    history: history.slice(-rules.historyLines).map(({ who, text }) => ({ who, text }))
  };
}

export function createApp({ judgeTurn = judge, writeTurn = logTurn, speak = createSynthesizer() } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/rules', (_req, res) => res.json(rules));

  app.post('/api/turn', async (req, res) => {
    const before = readState(req.body?.state);
    if (!before || !validText(req.body?.text)) {
      return res.status(400).json({ error: 'Provide a valid state and 1 to 1000 characters of text.' });
    }
    if (before.ending) return res.status(409).json({ error: 'This game has ended. Start a new game.' });

    const start = Date.now();
    const text = req.body.text.trim();
    const judgment = await judgeTurn(before, text);
    const { score, assessment, fallbackReason } = judgment;

    // Model failed: the turn is void and the state is returned unchanged.
    if (fallbackReason) {
      res.set('X-Debt-Dialogue-Status', fallbackReason);
      await writeTurn({ stage: before.stage, turn: before.turn, text, fallbackReason, elapsedMs: Date.now() - start });
      return res.json({ state: before, score: null, line: judgment.line, emotion: judgment.emotion, events: [], ending: null, void: true });
    }

    const openingGreeting = before.stage === 1 && before.turn === 0 && /^(hi|hello)[.!?]*$/i.test(text);
    const normalized = normalizeDialogue(text);
    const repeated = before.stage === 1 && assessment !== 'door_threat' && normalized && before.history.some(entry =>
      entry.who === 'player' && normalizeDialogue(entry.text) === normalized);
    const result = step(before, openingGreeting ? 2 : repeated ? -5 : score, rules, assessment);
    const { line, emotion } = transitions[result.ending ?? result.events[0]] ?? judgment;
    const state = { ...result.state, ending: result.ending };
    state.history = [...before.history, { who: 'player', text }, { who: 'npc', text: line }]
      .slice(-rules.historyLines);

    await writeTurn({
      stage: before.stage, turn: state.turn, text, assessment, rawScore: score, score: result.score,
      trustBefore: before.trust, trustAfter: state.trust, fearBefore: before.fear, fearAfter: state.fear,
      line, emotion, events: result.events, ending: result.ending, elapsedMs: Date.now() - start
    });

    res.json({ state, score: result.score, line, emotion, events: result.events, ending: result.ending, void: false });
  });

  app.post('/api/tts', async (req, res) => {
    const { stage, text } = req.body ?? {};
    if (![1, 2].includes(stage) || !validText(text) || text.includes('\0')) {
      return res.status(400).json({ error: 'Provide stage 1 or 2 and 1 to 1000 characters of dialogue.' });
    }
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      const wav = await speak(stage, text.trim(), controller.signal);
      res.set('Cache-Control', 'no-store').type('audio/wav').send(wav);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof VoiceError) return res.status(error.status).json({ error: error.message });
      throw error;
    }
  });

  app.use(express.static(path.join(projectDir, 'web')));
  app.get('/', (_req, res) => res.json({ service: 'Debt', message: 'The server is ready. Add the frontend to web/ to play here.' }));
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request body must be valid JSON.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'The request body is too large.' });
    console.error('The request failed.', error.code || error.name);
    res.status(500).json({ error: 'The request failed.' });
  });
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  dotenv.config({ path: path.join(projectDir, '.env') });
  const port = Number(process.env.PORT || 3000);
  const server = createApp().listen(port, '127.0.0.1', () => {
    console.log('Debt is running at http://localhost:' + port);
    if (!process.env.OPENAI_API_KEY) console.warn('No OpenAI key is configured. Set OPENAI_API_KEY and restart to enable dialogue.');
  });
  server.on('error', error => {
    console.error('Could not start the server.', error.code || error.message);
    process.exitCode = 1;
  });
}
