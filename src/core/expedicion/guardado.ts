/**
 * Guardado mínimo de la expedición en el dispositivo. El mapa no se guarda: se rehace igual a partir
 * de la semilla. El formato lleva versión para que el guardado completo (hito 8) lo migre o amplíe.
 */
import { z } from 'zod';
import type { GameData } from '../../data/schemas';
import { Rng } from '../rng';
import { crearExpedicion, type Expedicion } from './expedicion';

/** 2: añade el anti trampas. 3: añade el mazo y el resultado (una expedición terminada se guarda hasta cobrarla en casa).
 * 4: añade las condiciones de expedición. */
export const VERSION_GUARDADO = 4;
const CLAVE = 'expedicion';

const guardadoSchema = z.object({
  // Las versiones anteriores se migran: los campos que les faltan toman su valor inicial (el mazo, el original; sin condiciones).
  version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(VERSION_GUARDADO)]),
  semilla: z.number().int(),
  zona: z.string(),
  nodoActual: z.string(),
  visitados: z.array(z.string()).min(1),
  pendiente: z.enum(['combate', 'evento', 'tesoro', 'tienda', 'progresion']).nullable(),
  dinero: z.number().int().min(0),
  objetos: z.array(z.string()),
  /** Estado del azar de los combates, para que sigan igual tras continuar. */
  rngCombate: z.number().int().min(0),
  salidas: z.number().int().min(0).default(0),
  combateEmpezado: z.boolean().default(false),
  resultadoEvento: z.number().int().min(0).nullable().default(null),
  resultado: z.enum(['vuelta', 'derrota']).nullable().default(null),
  mazo: z.array(z.object({ carta: z.string(), copias: z.number().int().positive() })).optional(),
  condiciones: z.record(z.string(), z.number().int().positive()).default({}),
  mascotas: z.array(z.object({
    id: z.string(),
    salud: z.number().int().min(0),
    estadosPendientes: z.record(z.string(), z.number()),
  })).length(1),
});
export type Guardado = z.infer<typeof guardadoSchema>;

export function aGuardado(exp: Expedicion): Guardado {
  return {
    version: VERSION_GUARDADO,
    semilla: exp.semilla,
    zona: exp.ruta,
    nodoActual: exp.posicion,
    visitados: [...exp.camino],
    pendiente: exp.pendiente,
    dinero: exp.dinero,
    objetos: [...exp.objetos],
    rngCombate: exp.rngCombate.state,
    salidas: exp.salidas,
    combateEmpezado: exp.combateEmpezado,
    resultadoEvento: exp.resultadoEvento,
    resultado: exp.resultado,
    mazo: exp.mazo.map((e) => ({ ...e })),
    condiciones: { ...exp.condiciones },
    mascotas: [{ id: exp.mascota, salud: exp.salud, estadosPendientes: { ...exp.estadosPendientes } }],
  };
}

/** Rehace la expedición; null si el guardado está roto, es de otra versión o ya no encaja con /data. */
export function desdeGuardado(data: GameData, crudo: unknown): Expedicion | null {
  const r = guardadoSchema.safeParse(crudo);
  if (!r.success) return null;
  const g = r.data;
  const [m] = g.mascotas;
  let exp: Expedicion;
  try {
    if (!Object.keys(g.condiciones).every((id) => data.cuidados.condiciones.some((c) => c.id === id))) return null;
    exp = crearExpedicion(data, g.zona, m.id, g.semilla, g.mazo, { condiciones: g.condiciones, vida: m.salud });
  } catch {
    return null;
  }
  const ids = new Set(exp.mapa.map((n) => n.id));
  if (![g.nodoActual, ...g.visitados].every((id) => ids.has(id))) return null;
  if (!g.objetos.every((id) => data.objetos.some((o) => o.id === id))) return null;
  if (!exp.mazo.every((e) => data.cartas.some((c) => c.id === e.carta))) return null;
  const evento = data.eventos.find((e) => e.id === exp.mapa.find((n) => n.id === g.nodoActual)!.evento);
  if (g.resultadoEvento !== null && !evento?.opciones[g.resultadoEvento]) return null;
  return Object.assign(exp, {
    posicion: g.nodoActual,
    camino: [...g.visitados],
    pendiente: g.pendiente,
    dinero: g.dinero,
    objetos: [...g.objetos],
    salud: Math.min(m.salud, exp.vidaMaxima),
    estadosPendientes: { ...m.estadosPendientes },
    rngCombate: new Rng(g.rngCombate),
    salidas: g.salidas,
    combateEmpezado: g.combateEmpezado,
    resultadoEvento: g.resultadoEvento,
    resultado: g.resultado,
  });
}

// ---------- Almacenamiento (puede no existir: modo privado, sin espacio…) ----------

/** Una expedición terminada también se guarda: la borra la casa al cobrarla (guardadoCasa.ts). */
export function guardarExpedicion(exp: Expedicion) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(aGuardado(exp)));
  } catch {
    // Sin almacenamiento: la expedición dura solo esta sesión.
  }
}

export function leerExpedicionGuardada(data: GameData): Expedicion | null {
  try {
    const texto = localStorage.getItem(CLAVE);
    return texto ? desdeGuardado(data, JSON.parse(texto)) : null;
  } catch {
    return null;
  }
}

export function borrarExpedicionGuardada() {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    // Nada que borrar.
  }
}
