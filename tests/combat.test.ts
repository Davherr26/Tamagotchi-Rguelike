import { describe, expect, it } from 'vitest';
import { Combate, LIMITE_ACCIONES_TURNO } from '../src/core/combat/combat';
import type { GameData } from '../src/data/schemas';
import { Rng } from '../src/core/rng';
import { realData } from './helpers';

const data = realData();

function iniciar(d: GameData = data, semilla = 1, enemigos = ['paloma']) {
  return Combate.iniciar(d, { mascota: 'mascota_base', enemigos, concentracion: 30, rng: new Rng(semilla) });
}

/** Copia de los datos con cartas y mazo a medida. */
function conMazo(cartas: GameData['cartas'], mazo: GameData['mascotas'][number]['mazo']): GameData {
  const d = structuredClone(data);
  d.cartas.push(...cartas);
  d.mascotas[0].mazo = mazo;
  return d;
}

describe('combate', () => {
  it('empieza con la mano llena y el turno en la mascota', () => {
    const { combate, eventos } = iniciar();
    expect(combate.mazo.mano).toHaveLength(5);
    expect(combate.actor.bando).toBe('mascota');
    expect(eventos[0]).toMatchObject({ tipo: 'ronda', ronda: 1 });
  });

  it('el más rápido actúa primero: la paloma (vel. 6) ataca antes que la mascota (vel. 5)', () => {
    const { combate, eventos } = iniciar();
    expect(combate.orden).toEqual(['paloma_0', 'mascota']);
    expect(eventos.find((e) => e.tipo === 'dano')).toMatchObject({ origen: 'paloma_0', objetivo: 'mascota', cantidad: 3 });
    expect(combate.mascota.salud).toBe(47);
  });

  it('jugar Golpe hace daño, gasta concentración y la carta va al fondo', () => {
    const { combate } = iniciar();
    const i = combate.mazo.mano.indexOf('golpe');
    const eventos = combate.jugarCarta(i, 'paloma_0');
    expect(eventos).toContainEqual({ tipo: 'dano', origen: 'mascota', objetivo: 'paloma_0', cantidad: 6 });
    expect(combate.concentracion).toBe(29);
    expect(combate.mazo.robo.at(-1)).toBe('golpe');
  });

  it('victoria al derrotar a todos los enemigos', () => {
    const { combate } = iniciar(conMazo([], [{ carta: 'golpe', copias: 5 }]));
    combate.jugarCarta(0, 'paloma_0');
    const eventos = combate.jugarCarta(0, 'paloma_0');
    expect(eventos).toContainEqual({ tipo: 'fin', resultado: 'victoria' });
    expect(() => combate.jugarCarta(0, 'paloma_0')).toThrow();
  });

  it('derrota si la mascota se queda sin vida', () => {
    const { combate } = iniciar(conMazo([], [{ carta: 'defensa', copias: 5 }]));
    combate.mascota.salud = 1;
    expect(combate.terminarTurno()).toContainEqual({ tipo: 'fin', resultado: 'derrota' });
    expect(combate.resultado).toBe('derrota');
  });

  it('la armadura reduce el daño y baja a la mitad al inicio del turno', () => {
    const { combate } = iniciar(conMazo([], [{ carta: 'defensa', copias: 5 }]));
    combate.mascota.armadura = 20; // 50 % de reducción
    combate.terminarTurno(); // paloma: 3 × 20/(20+20) = 1,5 → 2; luego, en su turno, la mascota baja a 10
    expect(combate.mascota.salud).toBe(47 - 2);
    expect(combate.mascota.armadura).toBe(10);
  });

  it('el aumento de mano se nota al robar el turno siguiente', () => {
    const d = conMazo(
      [{ id: 'bolsillo', nombre: { es: 'Bolsillo' }, coste: 0, etiquetas: [], objetivo: 'propio', efectos: [{ tipo: 'aumentarMano', cantidad: 2 }] }],
      [{ carta: 'bolsillo', copias: 13 }],
    );
    const { combate } = iniciar(d);
    combate.jugarCarta(0);
    expect(combate.mazo.mano).toHaveLength(4); // no roba al momento
    combate.terminarTurno();
    expect(combate.mazo.mano).toHaveLength(7);
  });

  it('la velocidad cambiada a mitad de combate cuenta desde la ronda siguiente', () => {
    const { combate } = iniciar();
    combate.mascota.velocidad = 99;
    expect(combate.orden).toEqual(['paloma_0', 'mascota']);
    combate.terminarTurno();
    expect(combate.orden).toEqual(['mascota', 'paloma_0']);
  });

  it('avisa al desarrollador de un posible bucle, sin bloquear', () => {
    const d = conMazo(
      [{ id: 'gratis', nombre: { es: 'Gratis' }, coste: 0, etiquetas: [], objetivo: 'propio', efectos: [{ tipo: 'buscarCarta', carta: 'gratis' }] }],
      [{ carta: 'gratis', copias: 3 }],
    );
    const { combate } = iniciar(d);
    const avisos = [];
    for (let n = 0; n < LIMITE_ACCIONES_TURNO + 5; n++) {
      avisos.push(...combate.jugarCarta(0).filter((e) => e.tipo === 'avisoBucle'));
    }
    expect(avisos).toHaveLength(1);
  });

  it('misma semilla = mismo combate', () => {
    const jugar = () => {
      const { combate, eventos } = iniciar(data, 99, ['paloma', 'paloma', 'paloma']);
      const todo = [...eventos];
      for (let t = 0; t < 5 && !combate.resultado; t++) {
        const i = combate.mazo.mano.indexOf('golpe');
        const vivo = combate.combatientes.find((c) => c.bando === 'enemigo' && c.salud > 0)!;
        if (i !== -1) todo.push(...combate.jugarCarta(i, vivo.id));
        if (!combate.resultado) todo.push(...combate.terminarTurno());
      }
      return todo;
    };
    expect(jugar()).toEqual(jugar());
  });
});
