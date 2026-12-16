import { describe, expect, it } from 'vitest';
import { buscarCarta, crearMazo, robarHasta, sacarDeMano } from '../src/core/combat/deck';
import { crearFlujos, Rng } from '../src/core/rng';

const CARTAS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

describe('mazo circular', () => {
  it('misma semilla = mismo orden de robo', () => {
    const m1 = crearMazo(CARTAS, new Rng(7));
    const m2 = crearMazo(CARTAS, new Rng(7));
    expect(robarHasta(m1, 5)).toEqual(robarHasta(m2, 5));
  });

  it('la carta jugada vuelve al fondo del mazo', () => {
    const mazo = crearMazo(CARTAS, new Rng(1));
    robarHasta(mazo, 5);
    const jugada = sacarDeMano(mazo, 0, false);
    expect(mazo.robo.at(-1)).toBe(jugada);
    expect(mazo.mano).toHaveLength(4);
  });

  it('las no jugadas se quedan en la mano y solo se roba lo que falta', () => {
    const mazo = crearMazo(CARTAS, new Rng(1));
    robarHasta(mazo, 5);
    const quedan = mazo.mano.slice(1);
    sacarDeMano(mazo, 0, false);
    expect(robarHasta(mazo, 5)).toHaveLength(1);
    expect(mazo.mano.slice(0, 4)).toEqual(quedan);
  });

  it('agotar saca la carta del mazo hasta el final del combate', () => {
    const mazo = crearMazo(CARTAS, new Rng(1));
    robarHasta(mazo, 5);
    const agotada = sacarDeMano(mazo, 0, true);
    expect(mazo.agotadas).toEqual([agotada]);
    expect(mazo.robo).not.toContain(agotada);
  });

  it('sin cartas por robar: no roba y no falla', () => {
    const mazo = crearMazo(['a', 'b'], new Rng(1));
    expect(robarHasta(mazo, 5)).toHaveLength(2);
    expect(robarHasta(mazo, 5)).toEqual([]);
  });

  it('aumento del tamaño de mano y toda la baraja en la mano', () => {
    const mazo = crearMazo(CARTAS, new Rng(1));
    robarHasta(mazo, 5);
    robarHasta(mazo, 20);
    expect(mazo.mano).toHaveLength(CARTAS.length);
    expect(mazo.robo).toEqual([]);
    expect([...mazo.mano].sort()).toEqual(CARTAS);
  });

  it('buscar una carta la pasa del mazo a la mano', () => {
    const mazo = crearMazo(CARTAS, new Rng(1));
    const objetivo = mazo.robo.at(-1)!;
    expect(buscarCarta(mazo, objetivo)).toBe(true);
    expect(mazo.mano).toEqual([objetivo]);
    expect(buscarCarta(mazo, 'no_existe')).toBe(false);
  });
});

describe('flujos de azar', () => {
  it('usar el flujo de combate no cambia el mapa ni las recompensas', () => {
    const tranquilo = crearFlujos(123);
    const ajetreado = crearFlujos(123);
    for (let i = 0; i < 500; i++) ajetreado.combate.next();
    expect(ajetreado.mapa.next()).toBe(tranquilo.mapa.next());
    expect(ajetreado.recompensas.next()).toBe(tranquilo.recompensas.next());
  });
});
