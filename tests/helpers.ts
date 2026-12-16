import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadGameData } from '../src/data/loader';

/** Lee los JSON reales de /data, igual que hace el juego. */
export function realFiles(): Record<string, string> {
  const dir = join(process.cwd(), 'data');
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    files[name] = readFileSync(join(dir, name), 'utf8');
  }
  return files;
}

export function realData() {
  const result = loadGameData(realFiles());
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.data;
}
