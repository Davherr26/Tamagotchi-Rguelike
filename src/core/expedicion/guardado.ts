/**
 * Guardado mínimo de la expedición en el dispositivo. El mapa no se guarda: se rehace igual a partir
 * de la semilla. El formato lleva versión para que el guardado completo (hito 8) lo migre o amplíe.
 */
import { z } from 'zod';
import type { GameData } from '../../data/schemas';
import { Rng } from '../rng';
import { crearExpedicion, type Expedicion } from './expedicion';
import { borrar, escribir, leer } from '../guardado/almacen';
import { clave, tocarRanura } from '../guardado/ranuras';

/** 2: añade el anti trampas. 3: añade el mazo y el resultado (una expedición terminada se guarda hasta cobrarla en casa).
 * 4: añade las condiciones de expedición. 5: guarda el combate en curso; se quita el anti trampas (sus campos se ignoran). */
export const VERSION_GUARDADO = 5;

const numeros = z.record(z.string(), z.number());
const combatienteSchema = z.object({
  id: z.string(), defId: z.string(), bando: z.enum(['mascota', 'enemigo']),
  salud: z.number().min(0), vidaMaxima: z.number().positive(),
  concentracion: z.number().min(0), concentracionMax: z.number().min(0),
  dano: z.number(), velocidad: z.number(), armaduraBase: z.number(), armadura: z.number(), reduccionPasiva: z.number(),
  estados: numeros, duraciones: numeros, pasivasUsadas: z.array(z.string()), inmunidades: numeros,
  campeon: z.boolean().optional(), usos: numeros, invocador: z.string().optional(),
});
const combateSchema = z.object({
  mascota: z.string(),
  combatientes: z.array(combatienteSchema).min(2),
  mazo: z.object({ robo: z.array(z.string()), mano: z.array(z.string()), agotadas: z.array(z.string()) }),
  tamanoMano: z.number().int().min(0),
  ronda: z.number().int().min(0),
  orden: z.array(z.string()),
  turno: z.number().int().min(0),
  resultado: z.enum(['victoria', 'derrota']).nullable(),
  accionesTurno: z.number().int().min(0),
  cambioManoUsado: z.boolean(),
  bloqueaNegativo: z.boolean(),
});

const guardadoSchema = z.object({
  // Las versiones anteriores se migran: los campos que les faltan toman su valor inicial (el mazo, el original; sin condiciones).
  version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(VERSION_GUARDADO)]),
  semilla: z.number().int(),
  zona: z.string(),
  nodoActual: z.string(),
  visitados: z.array(z.string()).min(1),
  pendiente: z.enum(['combate', 'evento', 'tesoro', 'tienda', 'progresion']).nullable(),
  dinero: z.number().int().min(0),
  objetos: z.array(z.string()),
  /** Estado del azar de los combates, para que sigan igual tras continuar. */
  rngCombate: z.number().int().min(0),
  combate: combateSchema.nullable().default(null),
  guinoMostrado: z.boolean().default(false),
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
    combate: exp.combate && structuredClone(exp.combate),
    guinoMostrado: exp.guinoMostrado,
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
  if (g.combate) {
    // El combate guardado tiene que encajar con /data y con el nodo actual.
    const c = g.combate;
    const existe = (x: { defId: string; bando: string; invocador?: string }) =>
      (x.invocador ? data.invocaciones : x.bando === 'mascota' ? data.mascotas : data.enemigos).some((d) => d.id === x.defId);
    const cartas = [...c.mazo.robo, ...c.mazo.mano, ...c.mazo.agotadas];
    if (g.pendiente !== 'combate' || c.mascota !== m.id || !c.combatientes.every(existe) || c.combatientes[0].bando !== 'mascota') return null;
    if (!cartas.every((id) => data.cartas.some((x) => x.id === id))) return null;
    if (!c.orden.every((id) => c.combatientes.some((x) => x.id === id)) || c.turno > c.orden.length) return null;
  }
  return Object.assign(exp, {
    posicion: g.nodoActual,
    camino: [...g.visitados],
    pendiente: g.pendiente,
    dinero: g.dinero,
    objetos: [...g.objetos],
    salud: Math.min(m.salud, exp.vidaMaxima),
    estadosPendientes: { ...m.estadosPendientes },
    rngCombate: new Rng(g.rngCombate),
    combate: g.combate,
    guinoMostrado: g.guinoMostrado,
    resultadoEvento: g.resultadoEvento,
    resultado: g.resultado,
  });
}

// ---------- Almacenamiento (en la ranura activa) ----------

/** Una expedición terminada también se guarda: la borra la casa al cobrarla (guardadoCasa.ts). */
export function guardarExpedicion(exp: Expedicion) {
  escribir(clave('expedicion'), JSON.stringify(aGuardado(exp)));
  tocarRanura();
}

export function leerExpedicionGuardada(data: GameData): Expedicion | null {
  try {
    const texto = leer(clave('expedicion'));
    return texto ? desdeGuardado(data, JSON.parse(texto)) : null;
  } catch {
    return null;
  }
}

export function borrarExpedicionGuardada() {
  borrar(clave('expedicion'));
}
