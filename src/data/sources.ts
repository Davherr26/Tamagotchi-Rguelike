/**
 * Lee el texto de todos los JSON de /data (incluidos en el juego por Vite).
 * En desarrollo, al guardar un JSON la página se recarga sola.
 */
const modules = import.meta.glob('/data/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export function readDataFiles(): Record<string, string> {
  const files: Record<string, string> = {};
  for (const [path, text] of Object.entries(modules)) {
    files[path.split('/').pop()!] = text;
  }
  return files;
}
