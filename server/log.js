import { mkdir, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../logs');

// Appends one turn as a single JSON line to logs/turns.jsonl.
// A timestamp is added automatically. Logging errors never stop the game.
export async function logTurn(record, directory = defaultDir) {
  try {
    await mkdir(directory, { recursive: true });
    const line = JSON.stringify({ time: new Date().toISOString(), ...record });
    await appendFile(path.join(directory, 'turns.jsonl'), line + '\n', 'utf8');
  } catch (err) {
    console.error('logTurn failed:', err.message);
  }
}
