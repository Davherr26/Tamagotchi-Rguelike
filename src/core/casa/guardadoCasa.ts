/**
 * Guardado de la casa, en una clave distinta de la expedición. Lleva versión para que el
 * guardado completo (hito 8) lo migre o amplíe.
 */
import { z } from 'zod';
import type { GameData } from '../../data/schemas';
import type { Expedicion } from '../expedicion/expedicion';
import { borrarExpedicionGuardada, guardarExpedicion } from '../expedicion/guardado';
import { cobrarExpedicion, type Casa } from './casa';

export const VERSION_CASA = 1;
const CLAVE = 'casa';

const entradaSchema = z.object({ carta: z.string(), copias: z.number().int().positive() });
const guardadoSchema = z.object({
  version: z.literal(VERSION_CASA),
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
export function desdeGuardadoCasa(data: GameData, crudo: unknown): Casa | null {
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
export function terminarExpedicion(exp: Expedicion, casa: Casa) {
  guardarExpedicion(exp);
  cobrarExpedicion(casa, exp);
  if (guardarCasa(casa)) borrarExpedicionGuardada();
}
