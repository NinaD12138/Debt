import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = path.join(root, '.voice-runtime');
const refs = path.join(root, 'voice', 'reference');
const extension = process.platform === 'win32' ? '.exe' : '';
const identity = path.join(refs, '06-identity.wav');
const cue = path.join(refs, '06-cue.wav');
const timeoutMs = 300_000;

export class VoiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function voxOptions(text) {
  return {
    prompt_text: 'Oh, you saw that?',
    num_inference_steps: 7,
    guidance_scale: 2,
    seed: 90306,
    max_tokens: Math.max(120, text.length * 2)
  };
}

function busyError() {
  return new VoiceError(429, 'The voice engine is busy. Retry this line in a moment.');
}

async function renderResidentVox(port, text, signal) {
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new VoiceError(503, 'DEBT_VOX_SERVER_PORT must be a valid loopback port.');
  }
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal?.throwIfAborted();
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`http://127.0.0.1:${Number(port)}/v1/tasks/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: controller.signal,
      body: JSON.stringify({
        model: 'debt-06',
        busy_timeout_ms: 1,
        request: { text: ' ' + text, voice_ref: identity, audio: cue, options: voxOptions(text) }
      })
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      if (response.status === 429 || result?.error?.type === 'server_busy') throw busyError();
      console.error('Resident voice engine failed:', response.status, result?.error?.type);
      const status = response.status === 503 ? 503 : 502;
      throw new VoiceError(status, 'The resident voice engine could not render this line. Check its terminal.');
    }
    const result = await response.json().catch(() => null);
    if (typeof result?.audio !== 'string') {
      throw new VoiceError(502, 'The voice engine returned an invalid WAV.');
    }
    return Buffer.from(result.audio, 'base64');
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    if (controller.signal.aborted) throw new VoiceError(504, 'Speech generation timed out.');
    if (error instanceof VoiceError) throw error;
    throw new VoiceError(503, 'Could not reach the resident voice engine. Start audiocpp_server and try again.');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

async function renderMacVoice(closed, text, signal) {
  const temp = await mkdtemp(path.join(tmpdir(), 'debt-system-voice-'));
  try {
    const input = path.join(temp, 'line.txt');
    const output = path.join(temp, 'reply.wav');
    await writeFile(input, text, { mode: 0o600, signal });
    await run('/usr/bin/say', [
      '-v', closed ? 'Daniel' : 'com.apple.eloquence.en-GB.Flo', '-r', closed ? '158' : '180',
      '--file-format=WAVE', '--data-format=LEI16@22050', '-f', input, '-o', output
    ], { signal, timeout: 5000 });
    return await readFile(output);
  } catch (error) {
    if (signal?.aborted) throw signal.reason;
    throw new VoiceError(503, 'The system English voice is unavailable.');
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function renderCli(closed, text, signal) {
  const cwd = path.join(runtime, closed ? 'pocket' : 'vox');
  const exe = path.join(cwd, (closed ? 'pocket-tts' : 'audiocpp_cli') + extension);
  const files = closed ? ['model.yaml', 'model.safetensors', 'tokenizer.model', 'javert.safetensors']
    : ['voxcpm2-q8_0.gguf', identity, cue];
  try {
    await Promise.all([exe, ...files.map(file => path.resolve(cwd, file))].map(file => access(file)));
  } catch {
    if (process.platform === 'darwin') return renderMacVoice(closed, text, signal);
    throw new VoiceError(503, 'Voice files are missing. Run the voice setup in the project folder.');
  }
  const temp = await mkdtemp(path.join(tmpdir(), 'debt-voice-'));
  try {
    const output = path.join(temp, 'reply.wav');
    const options = voxOptions(text);
    const args = closed
      ? ['generate', '--config', 'model.yaml', '--voice', 'javert.safetensors', '--text=' + text, '--output-path', output]
      : ['--task', 'tts', '--family', 'voxcpm2', '--model', 'voxcpm2-q8_0.gguf',
         '--backend', process.env.DEBT_VOX_BACKEND || 'cpu',
         '--voice-ref', identity, '--audio', cue,
         '--request-option', 'prompt_text=' + options.prompt_text, '--num-inference-steps', String(options.num_inference_steps),
         '--guidance-scale', String(options.guidance_scale), '--seed', String(options.seed), '--max-tokens', String(options.max_tokens),
         '--text', ' ' + text, '--out', output, '--out-format', 'pcm16'];
    try {
      await run(exe, args, { cwd, signal, timeout: timeoutMs, windowsHide: true, maxBuffer: 2 ** 20 });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error.killed) throw new VoiceError(504, 'Speech generation timed out.');
      console.error('Voice engine failed:', path.basename(exe), error.code, error.stderr?.slice(-600));
      throw new VoiceError(502, 'The voice engine could not render this line. Check the server terminal.');
    }
    return await readFile(output);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

// Run one local model at a time. A retry speaks the same line without scoring it again.
export function createSynthesizer({ voxPort = process.env.DEBT_VOX_SERVER_PORT } = {}) {
  let busy = false;
  return async function synthesize(stage, text, signal) {
    if (busy) throw busyError();
    busy = true;
    try {
      const closed = stage === 1;
      const wav = !closed && voxPort ? await renderResidentVox(voxPort, text, signal)
        : await renderCli(closed, text, signal);
      if (wav.length <= 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
        throw new VoiceError(502, 'The voice engine returned an invalid WAV.');
      }
      return wav;
    } finally {
      busy = false;
    }
  };
}
