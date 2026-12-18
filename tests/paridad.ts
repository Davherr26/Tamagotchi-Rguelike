/**
 * Combates de referencia para comprobar que el motor de Unity (C#) da exactamente lo mismo que este.
 * Un jugador automático simple juega cada combate; se guardan los eventos de cada paso y el estado final.
 * Regenerar con `npm run paridad` cada vez que cambie el motor o /data (una prueba avisa si quedó viejo).
 */
import { BLOQUEO, Combate, type Evento } from '../src/core/combat/combat';
import { Rng } from '../src/core/rng';
import type { GameData } from '../src/data/schemas';

export const ARCHIVO_PARIDAD = 'tests/paridad/combates.json';

interface Escenario {
  mascota: string;
  enemigos: string[];
  semilla: number;
  campeones: boolean;
  condiciones: Record<string, number>;
  estadosMascota: Record<string, number>;
}

/** Juega la primera carta jugable de la mano (máximo 3 seguidas); si no hay, termina el turno. */
export function jugarAutomatico(data: GameData, combate: Combate, maxPasos = 80): Evento[][] {
  const pasos: Evento[][] = [];
  let seguidas = 0;
  for (let paso = 0; paso < maxPasos && !combate.resultado; paso++) {
    const m = combate.mascota;
    const objetivo = combate.combatientes.find((c) => c.bando === 'enemigo' && c.salud > 0);
    const i = combate.mazo.mano.findIndex((id) => {
      const carta = data.cartas.find((c) => c.id === id)!;
      return !m.estados[BLOQUEO[carta.tipo]] && combate.coste(m, id) <= m.concentracion && !combate.invocacionLlena(m, id)
        && (carta.objetivo !== 'enemigo' || objetivo !== undefined);
    });
    if (i !== -1 && seguidas < 3) {
      const ataque = data.cartas.find((c) => c.id === combate.mazo.mano[i])!.tipo === 'ataque';
      pasos.push(combate.jugarCarta(i, objetivo?.id));
      seguidas = ataque ? 0 : seguidas + 1;
    } else {
      pasos.push(combate.terminarTurno());
      seguidas = 0;
    }
  }
  return pasos;
}

export function generarParidad(data: GameData): string {
  const escenarios: Escenario[] = [];
  for (const mascota of data.mascotas) {
    for (const enemigo of data.enemigos) {
      escenarios.push({ mascota: mascota.id, enemigos: [enemigo.id], semilla: 1, campeones: false, condiciones: {}, estadosMascota: {} });
      escenarios.push({
        mascota: mascota.id, enemigos: [enemigo.id], semilla: 2, campeones: true,
        condiciones: { inspirado: 1, saludable: 1, herido: 1 }, estadosMascota: { envenenado: 2 },
      });
    }
  }
  escenarios.push({ mascota: 'perro', enemigos: ['paloma', 'paloma', 'paloma'], semilla: 99, campeones: false, condiciones: {}, estadosMascota: {} });

  const casos = escenarios.map((e) => {
    const { combate, eventos } = Combate.iniciar(data, { ...e, rng: new Rng(e.semilla) });
    const pasos = [eventos, ...jugarAutomatico(data, combate)];
    return { ...e, pasos, final: combate.aGuardado() };
  });
  // Un combate por línea: los cambios se leen mejor en git.
  return `[\n${casos.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`;
}
