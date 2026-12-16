/**
 * Carga y valida los datos del juego a partir del texto de cada archivo de /data.
 * Lógica pura: no depende de Vite ni de Phaser, así se puede probar.
 */
import { ARCHIVOS, type Efecto, type GameData } from './schemas';

export type LoadResult = { ok: true; data: GameData } | { ok: false; errors: string[] };

export function loadGameData(files: Record<string, string>): LoadResult {
  const errors: string[] = [];
  const parsed: Record<string, unknown> = {};

  for (const [clave, { archivo, schema }] of Object.entries(ARCHIVOS)) {
    const texto = files[archivo];
    if (texto === undefined) {
      errors.push(`Falta el archivo data/${archivo}`);
      continue;
    }
    let json: unknown;
    try {
      json = JSON.parse(texto);
    } catch (e) {
      errors.push(`data/${archivo}: no es un JSON válido${lineaDelError(texto, e)}. Revisa comas, comillas y llaves.`);
      continue;
    }
    const result = schema.safeParse(json);
    if (!result.success) {
      for (const issue of result.error.issues) {
        errors.push(`data/${archivo} → ${formatPath(issue.path, json)}: ${issue.message}`);
      }
    } else {
      parsed[clave] = result.data;
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  const data = parsed as GameData;
  errors.push(...checkReferences(data));
  return errors.length > 0 ? { ok: false, errors } : { ok: true, data };
}

/** Comprueba que los ids sean únicos y que todo lo que se menciona exista. */
export function checkReferences(data: GameData): string[] {
  const errors: string[] = [];

  const ids = (archivo: string, lista: { id: string }[]) => {
    const vistos = new Set<string>();
    for (const item of lista) {
      if (vistos.has(item.id)) errors.push(`data/${archivo}: el id "${item.id}" está repetido`);
      vistos.add(item.id);
    }
    return vistos;
  };
  const estados = ids('estados.json', data.estados);
  const cartas = ids('cartas.json', data.cartas);
  const mascotas = ids('mascotas.json', data.mascotas);
  const enemigos = ids('enemigos.json', data.enemigos);
  ids('objetos.json', data.objetos);
  const recorridos = ids('recorridos.json', data.recorridos);
  ids('desbloqueos.json', data.desbloqueos);

  const existe = (conjunto: Set<string>, id: string, queEs: string, donde: string) => {
    if (!conjunto.has(id)) errors.push(`${donde}: ${queEs} "${id}" no existe`);
  };
  const revisarEfectos = (efectos: Efecto[], donde: string) => {
    for (const ef of efectos) {
      if (ef.tipo === 'aplicarEstado') existe(estados, ef.estado, 'el estado', donde);
      if (ef.tipo === 'quitarEstado') for (const id of ef.estados) existe(estados, id, 'el estado', donde);
      if (ef.tipo === 'buscarCarta') existe(cartas, ef.carta, 'la carta', donde);
    }
  };

  for (const c of data.cartas) revisarEfectos(c.efectos, `data/cartas.json → "${c.id}"`);
  for (const m of data.mascotas) {
    for (const entrada of m.mazo) existe(cartas, entrada.carta, 'la carta', `data/mascotas.json → "${m.id}" → mazo`);
  }
  for (const e of data.enemigos) {
    const donde = `data/enemigos.json → "${e.id}"`;
    for (const id of Object.keys(e.estadosIniciales)) existe(estados, id, 'el estado', donde);
    for (const p of e.prioridades) {
      existe(cartas, p.carta, 'la carta', `${donde} → prioridades`);
      for (const c of p.condiciones) if (c.tipo === 'sinEstado') existe(estados, c.estado, 'el estado', `${donde} → prioridades`);
    }
  }
  for (const id of Object.keys(data.balance.estados)) existe(estados, id, 'el estado', 'data/balance.json → estados');
  for (const m of data.mascotas) {
    for (const p of m.pasivas) if (p.efecto?.tipo === 'hacerseElMuerto') existe(cartas, p.efecto.carta, 'la carta', `data/mascotas.json → "${m.id}" → pasivas`);
  }
  for (const e of data.estados) {
    if (e.duracion === 'fija' && !data.balance.estados[e.id]?.turnos) errors.push(`data/estados.json → ${e.id}: su duración es fija, pero falta "turnos" en data/balance.json → estados → ${e.id}`);
  }
  for (const id of Object.keys(data.balance.inmunidadTrasEstado)) {
    existe(estados, id, 'el estado', 'data/balance.json → inmunidadTrasEstado');
  }
  for (const r of data.recorridos) {
    for (const id of r.enemigos) existe(enemigos, id, 'el enemigo', `data/recorridos.json → "${r.id}"`);
  }
  for (const d of data.desbloqueos) {
    const donde = `data/desbloqueos.json → "${d.id}"`;
    existe(enemigos, d.condicion.enemigo, 'el enemigo', donde);
    if (d.condicion.ruta) existe(recorridos, d.condicion.ruta, 'la ruta', donde);
    for (const id of d.recompensas.mascotas) existe(mascotas, id, 'la mascota', donde);
    for (const id of d.recompensas.cartas) existe(cartas, id, 'la carta', donde);
  }

  if (!data.mascotas.some((m) => m.desbloqueadaAlInicio)) {
    errors.push('data/mascotas.json: al menos una mascota debe tener "desbloqueadaAlInicio": true');
  }
  return errors;
}

/** Convierte la ruta del error en algo legible, mostrando el id del elemento si lo tiene. */
function formatPath(path: PropertyKey[], root: unknown): string {
  if (path.length === 0) return '(archivo completo)';
  const partes: string[] = [];
  let actual: unknown = root;
  for (const paso of path) {
    actual = actual != null && typeof actual === 'object' ? (actual as Record<PropertyKey, unknown>)[paso] : undefined;
    if (typeof paso === 'number') {
      const id = actual && typeof actual === 'object' ? (actual as { id?: unknown }).id : undefined;
      partes.push(typeof id === 'string' ? `[${paso}] "${id}"` : `[${paso}]`);
    } else {
      partes.push(String(paso));
    }
  }
  return partes.join(' → ');
}

function lineaDelError(texto: string, e: unknown): string {
  const msg = e instanceof Error ? e.message : '';
  const linea = /line (\d+)/.exec(msg);
  if (linea) return ` (línea ${linea[1]})`;
  const pos = /position (\d+)/.exec(msg);
  if (pos) return ` (línea ${texto.slice(0, Number(pos[1])).split('\n').length})`;
  return '';
}
