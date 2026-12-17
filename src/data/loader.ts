/**
 * Carga y valida los datos del juego a partir del texto de cada archivo de /data.
 * Lógica pura: no depende de Vite ni de Phaser, así se puede probar.
 */
import { ARCHIVOS, TIPOS_COMBATE, TIPOS_NODO, TIPOS_TESORO, type Efecto, type GameData, type MapaRuta } from './schemas';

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
  const invocaciones = ids('invocaciones.json', data.invocaciones);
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
      if (ef.tipo === 'invocar') existe(invocaciones, ef.criatura, 'la invocación', donde);
    }
  };

  for (const c of data.cartas) revisarEfectos(c.efectos, `data/cartas.json → "${c.id}"`);
  for (const i of data.invocaciones) existe(cartas, i.carta, 'la carta', `data/invocaciones.json → "${i.id}"`);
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
    const donde = `data/recorridos.json → "${r.id}"`;
    if (r.tipo === 'ruta' && !r.mapa) errors.push(`${donde}: una ruta necesita "mapa"`);
    if (r.mapa) errors.push(...revisarMapa(r.mapa, `${donde} → mapa`, enemigos, data.eventos.some((e) => e.rutas.includes(r.id))));
    const zona = r.mapa?.tesoroZona;
    if (zona) {
      const objeto = data.objetos.find((o) => o.id === zona.objeto);
      if (!objeto) errors.push(`${donde} → mapa → tesoroZona: el objeto "${zona.objeto}" no existe en data/objetos.json`);
      else if (!objeto.especialDeZona) errors.push(`${donde} → mapa → tesoroZona: el objeto "${zona.objeto}" debe tener "especialDeZona": true`);
    }
  }
  const cu = data.cuidados;
  if (cu.umbralMalo >= cu.umbralBueno) errors.push('data/cuidados.json: umbralMalo debe ser menor que umbralBueno');
  for (const c of cu.condiciones) {
    for (const e of [...Object.keys(c.estadosAlInicio), ...c.estadoAleatorioAlInicio.map((x) => x.estado)]) {
      if (!data.estados.some((s) => s.id === e)) errors.push(`data/cuidados.json → condiciones → "${c.id}": el estado "${e}" no existe`);
    }
  }
  for (const n of ['hambre', 'higiene', 'sueno', 'felicidad'] as const) {
    for (const tipo of ['buena', 'mala'] as const) {
      if (cu.condiciones.filter((c) => c.necesidad === n && c.tipo === tipo).length !== 1) errors.push(`data/cuidados.json: la necesidad "${n}" debe tener exactamente una condición ${tipo}`);
    }
  }
  if (!cu.condiciones.some((c) => c.id === 'herido')) errors.push('data/cuidados.json: falta la condición "herido"');
  // Los mazos originales deben cumplir las reglas del editor de mazos.
  for (const m of data.mascotas) {
    const donde = `data/mascotas.json → "${m.id}" → mazo`;
    const total = m.mazo.reduce((n, e) => n + e.copias, 0);
    if (total !== data.balance.mazo.tamano) errors.push(`${donde}: tiene ${total} cartas y debe tener ${data.balance.mazo.tamano} (balance.json → mazo → tamano)`);
    for (const e of m.mazo) {
      const c = data.cartas.find((x) => x.id === e.carta);
      if (e.copias > data.balance.mazo.maxCopias) errors.push(`${donde}: ${e.carta} tiene más de ${data.balance.mazo.maxCopias} copias`);
      if (c && !c.categorias.some((k) => m.categorias.includes(k))) errors.push(`${donde}: ${e.carta} no comparte ninguna categoría con la mascota`);
    }
  }
  const tiposNodo = new Set(data.nodos.map((n) => n.id));
  for (const t of TIPOS_NODO) if (!tiposNodo.has(t)) errors.push(`data/nodos.json: falta el tipo de nodo "${t}"`);
  for (const e of data.eventos) {
    const donde = `data/eventos.json → "${e.id}"`;
    for (const r of e.rutas) existe(recorridos, r, 'la ruta', donde);
    for (const o of e.opciones) for (const ef of o.efectos) if (ef.tipo === 'estado') existe(estados, ef.estado, 'el estado', donde);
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

/** Un mapa fijo es válido si empieza en una sola Casa, todo se alcanza, todo lleva a una Progresión y va de izquierda a derecha. */
function revisarMapa(mapa: MapaRuta, donde: string, enemigos: Set<string>, hayEventos: boolean): string[] {
  const errores: string[] = [];
  const porId = new Map(mapa.nodos.map((n) => [n.id, n]));
  if (porId.size !== mapa.nodos.length) errores.push(`${donde}: hay ids de nodo repetidos`);
  const casas = mapa.nodos.filter((n) => n.tipo === 'casa');
  if (casas.length !== 1) errores.push(`${donde}: debe haber exactamente un nodo "casa" (hay ${casas.length})`);
  for (const n of mapa.nodos) {
    for (const id of n.siguientes) {
      const sig = porId.get(id);
      if (!sig) errores.push(`${donde} → ${n.id}: lleva a "${id}", que no existe`);
      else if (sig.x <= n.x) errores.push(`${donde} → ${n.id}: "${id}" debe estar más a la derecha (x mayor)`);
    }
    if (n.tipo === 'progresion' && n.siguientes.length) errores.push(`${donde} → ${n.id}: la progresión es el final, no lleva a ningún nodo`);
    if (n.tipo !== 'progresion' && !n.siguientes.length) errores.push(`${donde} → ${n.id}: no lleva a ningún nodo (solo la progresión puede ser el final)`);
    if ((TIPOS_COMBATE as readonly string[]).includes(n.tipo) && !mapa.combates[n.tipo as 'combate']) errores.push(`${donde} → combates: falta "${n.tipo}"`);
    if ((TIPOS_TESORO as readonly string[]).includes(n.tipo) && !mapa.tesoros[n.tipo as 'tesoro']) errores.push(`${donde} → tesoros: falta "${n.tipo}"`);
    if (n.tipo === 'evento' && !hayEventos) errores.push(`${donde} → ${n.id}: ningún evento de data/eventos.json tiene esta ruta`);
  }
  const zonas = mapa.nodos.filter((n) => n.tipo === 'tesoro_zona').length;
  if (zonas > 1) errores.push(`${donde}: solo puede haber un Tesoro de zona (hay ${zonas})`);
  if (zonas && !mapa.tesoroZona) errores.push(`${donde}: hay un Tesoro de zona pero falta "tesoroZona"`);
  if (errores.length) return errores;
  const vistos = new Set<string>();
  const pendientes = [casas[0].id];
  while (pendientes.length) {
    const id = pendientes.pop()!;
    if (vistos.has(id)) continue;
    vistos.add(id);
    pendientes.push(...porId.get(id)!.siguientes);
  }
  for (const n of mapa.nodos) if (!vistos.has(n.id)) errores.push(`${donde} → ${n.id}: no se puede llegar desde la casa`);
  for (const t of TIPOS_COMBATE) {
    for (const g of mapa.combates[t] ?? []) if (!enemigos.has(g.enemigo)) errores.push(`${donde} → combates: el enemigo "${g.enemigo}" no existe en data/enemigos.json`);
  }
  for (const t of TIPOS_TESORO) if ((mapa.tesoros[t]?.min ?? 0) > (mapa.tesoros[t]?.max ?? 0)) errores.push(`${donde} → tesoros → ${t}: min no puede ser mayor que max`);
  return errores;
}
