import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../src/data/loader';

/** Lee los JSON reales de /data, igual que hace el juego. */
function realFiles(): Record<string, string> {
  const dir = join(process.cwd(), 'data');
  const files: Record<string, string> = {};
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    files[name] = readFileSync(join(dir, name), 'utf8');
  }
  return files;
}

/** Copia de los datos reales con un archivo modificado. */
function withFile(name: string, edit: (json: any) => any): Record<string, string> {
  const files = realFiles();
  files[name] = JSON.stringify(edit(JSON.parse(files[name])));
  return files;
}

function expectError(files: Record<string, string>, ...fragments: string[]) {
  const result = loadGameData(files);
  expect(result.ok).toBe(false);
  if (result.ok) return;
  const all = result.errors.join('\n');
  for (const f of fragments) expect(all).toContain(f);
}

describe('datos reales de /data', () => {
  it('son válidos', () => {
    const result = loadGameData(realFiles());
    if (!result.ok) throw new Error(result.errors.join('\n'));
    expect(result.data.config.cartasEnMano).toBe(5);
    expect(result.data.recorridos.map((r) => r.id)).toContain('el_parque');
  });
});

describe('validación de datos', () => {
  it('avisa si falta un archivo', () => {
    const files = realFiles();
    delete files['cartas.json'];
    expectError(files, 'Falta el archivo data/cartas.json');
  });

  it('avisa de JSON mal escrito indicando la línea', () => {
    const files = realFiles();
    files['config.json'] = '{\n  "idioma": "es",\n  "cartasEnMano": 5,\n}';
    expectError(files, 'data/config.json: no es un JSON válido', 'línea 4');
  });

  it('avisa de claves mal escritas', () => {
    const files = withFile('cartas.json', (cartas) => {
      cartas[0].cost = cartas[0].coste;
      delete cartas[0].coste;
      return cartas;
    });
    expectError(files, 'data/cartas.json → [0] "golpe"', 'cost');
  });

  it('acepta comentarios en "_nota"', () => {
    const files = withFile('config.json', (c) => ({ ...c, _nota: 'cualquier cosa' }));
    expect(loadGameData(files).ok).toBe(true);
  });

  it('avisa de tipos de efecto desconocidos', () => {
    const files = withFile('cartas.json', (cartas) => {
      cartas[0].efectos = [{ tipo: 'explotar', cantidad: 3 }];
      return cartas;
    });
    expectError(files, 'tipo de efecto desconocido');
  });

  it('avisa de valores fuera de rango', () => {
    const files = withFile('cartas.json', (cartas) => {
      cartas[0].coste = -2;
      return cartas;
    });
    expectError(files, '[0] "golpe" → coste');
  });

  it('avisa de cartas inexistentes en un mazo', () => {
    const files = withFile('mascotas.json', (mascotas) => {
      mascotas[0].mazo.push({ carta: 'carta_fantasma', copias: 1 });
      return mascotas;
    });
    expectError(files, 'la carta "carta_fantasma" no existe');
  });

  it('avisa de estados inexistentes en un efecto', () => {
    const files = withFile('cartas.json', (cartas) => {
      cartas[0].efectos.push({ tipo: 'aplicarEstado', estado: 'congelado' });
      return cartas;
    });
    expectError(files, 'el estado "congelado" no existe');
  });

  it('avisa de ids repetidos', () => {
    const files = withFile('enemigos.json', (enemigos) => [...enemigos, enemigos[0]]);
    expectError(files, 'el id "paloma" está repetido');
  });

  it('avisa de ids con tildes o espacios', () => {
    const files = withFile('cartas.json', (cartas) => {
      cartas[0].id = 'Golpe fuerte';
      return cartas;
    });
    expectError(files, 'el id solo puede tener minúsculas');
  });
});
