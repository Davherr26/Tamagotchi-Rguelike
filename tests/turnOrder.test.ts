import { describe, expect, it } from 'vitest';
import { ordenarTurnos } from '../src/core/combat/turnOrder';
import { Rng } from '../src/core/rng';

/** Rng de prueba que devuelve los d6 indicados, en orden. */
function dados(...valores: number[]): Rng {
  const rng = new Rng(1);
  rng.int = () => {
    const v = valores.shift();
    if (v === undefined) throw new Error('se tiraron más dados de los esperados');
    return v;
  };
  return rng;
}

describe('orden de turnos', () => {
  it('de mayor a menor velocidad, sin tirar dados', () => {
    const { orden, tiradas } = ordenarTurnos(
      [{ id: 'a', velocidad: 3 }, { id: 'b', velocidad: 9 }, { id: 'c', velocidad: 5 }],
      dados(),
    );
    expect(orden).toEqual(['b', 'c', 'a']);
    expect(tiradas).toEqual([]);
  });

  it('empate entre 2: va primero el número menor', () => {
    const { orden, tiradas } = ordenarTurnos([{ id: 'a', velocidad: 5 }, { id: 'b', velocidad: 5 }], dados(6, 2));
    expect(orden).toEqual(['b', 'a']);
    expect(tiradas).toEqual([{ valores: { a: 6, b: 2 } }]);
  });

  it('empate entre 3', () => {
    const { orden } = ordenarTurnos(
      [{ id: 'a', velocidad: 5 }, { id: 'b', velocidad: 5 }, { id: 'c', velocidad: 5 }, { id: 'rapido', velocidad: 8 }],
      dados(4, 1, 3),
    );
    expect(orden).toEqual(['rapido', 'b', 'c', 'a']);
  });

  it('empate repetido en el dado: se relanza solo entre los que repiten', () => {
    // a=2, b=2, c=1 → c primero; a y b relanzan: a=5, b=3 → b, a
    const { orden, tiradas } = ordenarTurnos(
      [{ id: 'a', velocidad: 5 }, { id: 'b', velocidad: 5 }, { id: 'c', velocidad: 5 }],
      dados(2, 2, 1, 5, 3),
    );
    expect(orden).toEqual(['c', 'b', 'a']);
    expect(tiradas).toEqual([{ valores: { a: 2, b: 2, c: 1 } }, { valores: { a: 5, b: 3 } }]);
  });

  it('misma semilla = mismo resultado', () => {
    const grupo = Array.from({ length: 6 }, (_, i) => ({ id: `e${i}`, velocidad: 4 }));
    expect(ordenarTurnos(grupo, new Rng(42))).toEqual(ordenarTurnos(grupo, new Rng(42)));
  });
});
