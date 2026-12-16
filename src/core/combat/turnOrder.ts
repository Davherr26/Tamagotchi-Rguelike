import type { Rng } from '../rng';

/** Una tirada de d6 entre combatientes empatados (para la pantalla de depuración). */
export interface Tirada {
  valores: Record<string, number>;
}

/**
 * Fila de turnos de una ronda: de mayor a menor velocidad.
 * Empates: cada empatado tira un d6 y va primero el menor; si repiten, se relanza solo entre ellos.
 */
export function ordenarTurnos(combatientes: { id: string; velocidad: number }[], rng: Rng) {
  const tiradas: Tirada[] = [];
  const velocidades = [...new Set(combatientes.map((c) => c.velocidad))].sort((a, b) => b - a);
  const orden = velocidades.flatMap((v) =>
    desempatar(combatientes.filter((c) => c.velocidad === v).map((c) => c.id), rng, tiradas),
  );
  return { orden, tiradas };
}

function desempatar(ids: string[], rng: Rng, tiradas: Tirada[]): string[] {
  if (ids.length === 1) return ids;
  const valores: Record<string, number> = {};
  for (const id of ids) valores[id] = rng.int(1, 6);
  tiradas.push({ valores });
  const distintos = [...new Set(Object.values(valores))].sort((a, b) => a - b);
  return distintos.flatMap((v) => desempatar(ids.filter((id) => valores[id] === v), rng, tiradas));
}
