import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = path.join(root, '.voice-runtime');
const refs = path.join(root, 'voice', 'reference');
const extension = process.platform === 'win32' ? '.exe' : '';

export class VoiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Run one local model at a time. A retry speaks the same line without scoring it again.
export function createSynthesizer() {
  let busy = false;
  return async function synthesize(stage, text, signal) {
    if (busy) throw new VoiceError(429, 'The voice engine is busy. Retry this line in a moment.');
    busy = true;
    let temp;
    try {
      const closed = stage === 1;
      const cwd = path.join(runtime, closed ? 'pocket' : 'vox');
      const exe = path.join(cwd, (closed ? 'pocket-tts' : 'audiocpp_cli') + extension);
      const files = closed ? ['model.yaml', 'model.safetensors', 'tokenizer.model', 'javert.safetensors']
        : ['voxcpm2-q8_0.gguf', path.join(refs, '06-identity.wav'), path.join(refs, '06-cue.wav')];
      try {
        await Promise.all([exe, ...files.map(file => path.resolve(cwd, file))].map(file => access(file)));
      } catch {
        throw new VoiceError(503, 'Voice files are missing. Run the voice setup in the project folder.');
      }
      temp = await mkdtemp(path.join(tmpdir(), 'debt-voice-'));
      const output = path.join(temp, 'reply.wav');
      const args = closed
        ? ['generate', '--config', 'model.yaml', '--voice', 'javert.safetensors', '--text=' + text, '--output-path', output]
        : ['--task', 'tts', '--family', 'voxcpm2', '--model', 'voxcpm2-q8_0.gguf',
           '--backend', process.env.DEBT_VOX_BACKEND || 'cpu',
           '--voice-ref', path.join(refs, '06-identity.wav'), '--audio', path.join(refs, '06-cue.wav'),
           '--request-option', 'prompt_text=Oh, you saw that?', '--num-inference-steps', '7',
           '--guidance-scale', '2', '--seed', '90306', '--max-tokens', String(Math.max(120, text.length * 2)),
           '--text', ' ' + text, '--out', output, '--out-format', 'pcm16'];
      try {
        await run(exe, args, { cwd, signal, timeout: 300_000, windowsHide: true, maxBuffer: 2 ** 20 });
      } catch (error) {
        if (signal?.aborted) throw error;
        if (error.killed) throw new VoiceError(504, 'Speech generation timed out.');
        console.error('Voice engine failed:', path.basename(exe), error.code, error.stderr?.slice(-600));
        throw new VoiceError(502, 'The voice engine could not render this line. Check the server terminal.');
      }
      const wav = await readFile(output);
      if (wav.length <= 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
        throw new VoiceError(502, 'The voice engine returned an invalid WAV.');
      }
      return wav;
    } finally {
      try {
        if (temp) await rm(temp, { recursive: true, force: true });
      } finally {
        busy = false;
      }
    }
  };
}
