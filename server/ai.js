import { readFileSync } from 'node:fs';
import { moodText, stageText } from './rules.js';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const npc = readJson('../data/npc.json');
const rules = readJson('../data/rules.json');
const template = readFileSync(new URL('../data/prompt.txt', import.meta.url), 'utf8');

export const DIALOGUE_MODEL = process.env.DIALOGUE_MODEL || 'gpt-6.2-sol';
const emotions = ['suspicious', 'calm', 'scared', 'angry'];

function validSpokenLine(text) {
  // The prompt sets the language. Catch wrong-script replies before they reach the subtitles.
  const nonLatinLetter = /(?=\p{Letter})\P{Script_Extensions=Latin}/u;
  return typeof text === 'string' && text.trim().length > 0 && text.length <= 1000 &&
    !nonLatinLetter.test(text);
}

// score is null on failure: index.js treats the turn as void and leaves the state unchanged.
function fallback(reason) {
  return { score: null, line: 'What?', emotion: 'suspicious', fallbackReason: reason };
}

export async function judge(state, text, {
  apiKey = process.env.OPENAI_API_KEY,
  fetchImpl = fetch,
  timeoutMs = 8000
} = {}) {
  if (!apiKey) return fallback('missing_key');
  const fields = {
    name: npc.name,
    persona: npc.persona,
    stageText: stageText(state),
    moodText: moodText(state)
  };
  const system = template.replace(/\{(name|persona|stageText|moodText)\}/g, (_, field) => fields[field]);
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetchImpl('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        model: DIALOGUE_MODEL, reasoning_effort: 'low', store: false,
        response_format: { type: 'json_object' }, max_completion_tokens: 1024,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: JSON.stringify({ history: state.history.slice(-rules.historyLines), text }) }
        ]
      })
    });
    if (!response.ok) {
      await response.body?.cancel();
      return fallback('http_' + response.status);
    }
    const payload = await response.json();
    const reply = JSON.parse(payload?.choices?.[0]?.message?.content);
    // rules.js clamps the score to the stage's range; here we only require a number.
    if (!reply || Object.keys(reply).length !== 3 || typeof reply.score !== 'number' || !Number.isFinite(reply.score) ||
        !emotions.includes(reply.emotion) || !validSpokenLine(reply.line)) {
      return fallback('invalid_output');
    }
    return { score: reply.score, line: reply.line.trim(), emotion: reply.emotion, fallbackReason: null };
  } catch (error) {
    if (signal.aborted) return fallback('timeout');
    return fallback(error instanceof SyntaxError ? 'invalid_output' : 'request_failed');
  }
}
