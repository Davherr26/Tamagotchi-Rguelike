/**
 * Juego automático de la mascota (penalización máxima del anti trampas). Lógica pura, genérica:
 * primero las magias que se puedan jugar (no terminan el turno), luego un ataque, y si no, terminar turno.
 * El objetivo es siempre el enemigo vivo con menos vida.
 */
import type { GameData } from '../../data/schemas';
import { motivoBloqueo, objetivosValidos } from '../ui/interaccion';
import type { Combate } from './combat';

export type AccionAutomatica = { tipo: 'jugar'; indice: number; objetivo?: string } | { tipo: 'terminar' };

export function accionAutomatica(combate: Combate, data: GameData): AccionAutomatica {
  const jugables = combate.mazo.mano
    .map((id, indice) => ({ indice, carta: data.cartas.find((c) => c.id === id)! }))
    .filter(({ indice }) => motivoBloqueo(combate, data, indice) === null);
  const elegida = jugables.find((j) => j.carta.tipo === 'magia') ?? jugables.find((j) => j.carta.tipo === 'ataque');
  if (!elegida) return { tipo: 'terminar' };
  const validos = objetivosValidos(combate, data, elegida.indice);
  if (!validos.length) return { tipo: 'jugar', indice: elegida.indice };
  const objetivo = validos.reduce((a, b) => (combate.combatiente(b).salud < combate.combatiente(a).salud ? b : a));
  return { tipo: 'jugar', indice: elegida.indice, objetivo };
}
