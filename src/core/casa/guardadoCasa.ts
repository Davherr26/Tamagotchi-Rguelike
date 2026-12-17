/**
 * Guardado de la casa, en una clave distinta de la expedición. Lleva versión para que el
 * guardado completo (hito 8) lo migre o amplíe.
 */
import { z } from 'zod';
import type { GameData } from '../../data/schemas';
import type { Expedicion } from '../expedicion/expedicion';
import { borrarExpedicionGuardada, guardarExpedicion } from '../expedicion/guardado';
import { cobrarExpedicion, type Casa } from './casa';
import { cuidadoInicial } from './cuidados';
import { escribir, leer } from '../guardado/almacen';
import { clave, tocarRanura } from '../guardado/ranuras';

/** 2: añade los cuidados (necesidades, vida y heridas de cada mascota). 3: expediciones terminadas y zona máxima. */
export const VERSION_CASA = 3;

const entradaSchema = z.object({ carta: z.string(), copias: z.number().int().positive() });
const nivel = z.number().min(0).max(100);
const cuidadoSchema = z.object({
  necesidades: z.object({ hambre: nivel, higiene: nivel, sueno: nivel, felicidad: nivel }),
  vida: z.number().int().min(0),
  herido: z.number().int().min(0),
  actualizado: z.number(),
});
const guardadoSchema = z.object({
  // Las versiones anteriores se migran: cuidados llenos, 0 expediciones, sin zona.
  version: z.union([z.literal(1), z.literal(2), z.literal(VERSION_CASA)]),
  expediciones: z.number().int().min(0).default(0),
  zonaMax: z.string().nullable().default(null),
  cuidados: z.record(z.string(), cuidadoSchema).default({}),
  mascotaActiva: z.string(),
  desbloqueadas: z.array(z.string()).min(1),
  mazos: z.record(z.string(), z.array(entradaSchema)),
  dinero: z.number().int().min(0),
  objetos: z.array(z.string()),
  ultimaExpedicion: z.number().int().nullable(),
  tutorialHecho: z.boolean(),
});

export function aGuardadoCasa(casa: Casa) {
  return { version: VERSION_CASA, ...structuredClone(casa) };
}

/**
 * Rehace la casa; null si el guardado está roto o es de otra versión. Si /data cambió, se descarta solo
 * lo que ya no existe (un mazo con cartas borradas vuelve al original), nunca el dinero.
 */
export function desdeGuardadoCasa(data: GameData, crudo: unknown, ahora = Date.now()): Casa | null {
  const r = guardadoSchema.safeParse(crudo);
  if (!r.success) return null;
  const { version: _v, ...casa } = r.data;
  const existe = (id: string) => data.mascotas.some((m) => m.id === id);
  casa.desbloqueadas = casa.desbloqueadas.filter(existe);
  if (!casa.desbloqueadas.length) return null;
  if (!casa.desbloqueadas.includes(casa.mascotaActiva)) casa.mascotaActiva = casa.desbloqueadas[0];
  for (const [id, mazo] of Object.entries(casa.mazos)) {
    if (!existe(id) || !mazo.every((e) => data.cartas.some((c) => c.id === e.carta))) delete casa.mazos[id];
  }
  for (const id of Object.keys(casa.cuidados)) if (!casa.desbloqueadas.includes(id)) delete casa.cuidados[id];
  for (const id of casa.desbloqueadas) {
    casa.cuidados[id] ??= cuidadoInicial(data, id, ahora);
    const c = casa.cuidados[id];
    c.vida = Math.min(c.vida, data.mascotas.find((m) => m.id === id)!.atributos.vidaMaxima);
    c.herido = Math.min(c.herido, data.cuidados.condiciones.find((x) => x.id === 'herido')!.maxNiveles);
  }
  if (casa.zonaMax && !data.recorridos.some((r) => r.id === casa.zonaMax)) casa.zonaMax = null;
  casa.objetos = casa.objetos.filter((id) => data.objetos.some((o) => o.id === id));
  return casa;
}

/** Guarda la casa en la ranura activa. */
export function guardarCasa(casa: Casa) {
  escribir(clave('casa'), JSON.stringify(aGuardadoCasa(casa)));
  tocarRanura();
}

/** Casa de la ranura activa; null si no hay o está dañada. */
export function leerCasa(data: GameData): Casa | null {
  try {
    const texto = leer(clave('casa'));
    return texto ? desdeGuardadoCasa(data, JSON.parse(texto)) : null;
  } catch {
    return null;
  }
}

/**
 * Cierra una expedición terminada sin duplicar ni perder nada si el juego se cierra a mitad:
 * 1) se guarda la expedición con su resultado, 2) se cobra en la casa (que apunta su semilla) y se guarda,
 * 3) se borra la expedición. Repetirlo tras un cierre no cobra dos veces.
 */
export function terminarExpedicion(exp: Expedicion, casa: Casa, data: GameData) {
  guardarExpedicion(exp);
  cobrarExpedicion(casa, data, exp);
  guardarCasa(casa);
  // Si la casa no llegó al dispositivo, el almacén no borra (almacen.ts): al abrir se repite sin duplicar.
  borrarExpedicionGuardada();
}
