import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadGameData } from '../src/data/loader';
import { realData, realFiles } from './helpers';
import { ARCHIVO_CASA, ARCHIVO_EXPEDICIONES, ARCHIVO_PARIDAD, generarParidad, generarParidadCasa, generarParidadExpediciones } from './paridad';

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
    expect(result.data.balance.cartasEnMano).toBe(5);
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
    files['balance.json'] = '{\n  "cartasEnMano": 5,\n  "armaduraK": 20,\n}';
    expectError(files, 'data/balance.json: no es un JSON válido', 'línea 4');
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

describe('iconos', () => {
  it('todos los iconos de /data existen en Material Symbols', () => {
    const disponibles = new Set(readFileSync(join(process.cwd(), 'node_modules/material-symbols/index.d.ts'), 'utf8').match(/"[a-z0-9_]+"/g)!.map((x) => x.slice(1, -1)));
    const d = realData();
    const usados = [
      ...d.nodos.map((n) => n.icono.simbolo), ...d.estados.map((e) => e.icono),
      ...Object.values(d.iconos.tiposCarta), ...Object.values(d.iconos.efectos), ...Object.values(d.iconos.interfaz),
    ];
    // Los .png son imágenes de /arte (solo Unity).
    expect(usados.filter((n) => !n!.endsWith('.png') && !disponibles.has(n!))).toEqual([]);
  });
});

describe('paridad con Unity', () => {
  it('tests/paridad/combates.json está al día (si falla: npm run paridad)', () => {
    expect(readFileSync(join(process.cwd(), ARCHIVO_PARIDAD), 'utf8')).toBe(generarParidad(realData()));
  });
  it('tests/paridad/expediciones.json está al día (si falla: npm run paridad)', () => {
    expect(readFileSync(join(process.cwd(), ARCHIVO_EXPEDICIONES), 'utf8')).toBe(generarParidadExpediciones(realData()));
  });
  it('tests/paridad/casa.json está al día (si falla: npm run paridad)', () => {
    expect(readFileSync(join(process.cwd(), ARCHIVO_CASA), 'utf8')).toBe(generarParidadCasa(realData()));
  });
});
