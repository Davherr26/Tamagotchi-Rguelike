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

/** 2: añade los cuidados (necesidades, vida y heridas de cada mascota). */
export const VERSION_CASA = 2;
const CLAVE = 'casa';

const entradaSchema = z.object({ carta: z.string(), copias: z.number().int().positive() });
const nivel = z.number().min(0).max(100);
const cuidadoSchema = z.object({
  necesidades: z.object({ hambre: nivel, higiene: nivel, sueno: nivel, felicidad: nivel }),
  vida: z.number().int().min(0),
  herido: z.number().int().min(0),
  actualizado: z.number(),
});
const guardadoSchema = z.object({
  // La versión 1 se migra: sus mascotas empiezan con los cuidados llenos.
  version: z.union([z.literal(1), z.literal(VERSION_CASA)]),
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
  casa.objetos = casa.objetos.filter((id) => data.objetos.some((o) => o.id === id));
  return casa;
}

/** Devuelve false si no se pudo guardar (modo privado, sin espacio…). */
export function guardarCasa(casa: Casa): boolean {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(aGuardadoCasa(casa)));
    return true;
  } catch {
    return false;
  }
}

export function leerCasa(data: GameData): Casa | null {
  try {
    const texto = localStorage.getItem(CLAVE);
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
  if (guardarCasa(casa)) borrarExpedicionGuardada();
}
