import { describe, expect, it } from 'vitest';
import { Combate } from '../src/core/combat/combat';
import { Rng } from '../src/core/rng';
import {
  aplicarOrden, cartaBajoPuntero, indiceTrasMover, motivoCambioMano, moverCarta, ordenarMano, posicionEnMano,
  posicionesAbanico, semiAncho, soltarCarta, tocarCarta, tocarCriatura,
} from '../src/core/ui/interaccion';
import type { GameData } from '../src/data/schemas';
import { realData } from './helpers';

const data = realData();

/** Combate con el perro (mano fija) contra palomas lentas, para que empiece el jugador. */
function combate(mano: string[], enemigos = 1) {
  const d: GameData = structuredClone(data);
  d.enemigos[0].atributos.velocidad = 1;
  const { combate: c } = Combate.iniciar(d, { mascota: 'perro', enemigos: Array(enemigos).fill('paloma'), rng: new Rng(1) });
  c.mazo.mano = [...mano];
  return { c, d };
}

describe('seleccionar y jugar', () => {
  it('primer toque selecciona, tocar otra cambia la selección, tocar la seleccionada la juega', () => {
    const { c, d } = combate(['golpe', 'ladrido']);
    expect(tocarCarta({ seleccion: null }, c, d, 0)).toEqual({ tipo: 'seleccionar', indice: 0 });
    expect(tocarCarta({ seleccion: 0 }, c, d, 1)).toEqual({ tipo: 'seleccionar', indice: 1 });
    expect(tocarCarta({ seleccion: 0 }, c, d, 0)).toEqual({ tipo: 'jugar', indice: 0, objetivo: 'paloma_0' });
  });

  it('con un solo enemigo el objetivo es automático; con varios, espera que se toque uno', () => {
    const { c, d } = combate(['golpe'], 2);
    expect(tocarCarta({ seleccion: 0 }, c, d, 0)).toEqual({ tipo: 'seleccionar', indice: 0 });
    expect(tocarCriatura({ seleccion: 0 }, c, d, 'paloma_1')).toEqual({ tipo: 'jugar', indice: 0, objetivo: 'paloma_1' });
  });

  it('un enemigo muerto no es objetivo y, si queda uno solo, se elige solo', () => {
    const { c, d } = combate(['golpe'], 2);
    c.combatiente('paloma_0').salud = 0;
    expect(tocarCriatura({ seleccion: 0 }, c, d, 'paloma_0')).toEqual({ tipo: 'panel', id: 'paloma_0' });
    expect(tocarCarta({ seleccion: 0 }, c, d, 0)).toEqual({ tipo: 'jugar', indice: 0, objetivo: 'paloma_1' });
  });

  it('las cartas propias no necesitan objetivo', () => {
    const { c, d } = combate(['perseguir_cola']);
    expect(tocarCarta({ seleccion: 0 }, c, d, 0)).toEqual({ tipo: 'jugar', indice: 0 });
  });

  it('tocar una criatura sin carta que pida objetivo muestra su panel', () => {
    const { c, d } = combate(['perseguir_cola']);
    expect(tocarCriatura({ seleccion: null }, c, d, 'paloma_0')).toEqual({ tipo: 'panel', id: 'paloma_0' });
    expect(tocarCriatura({ seleccion: 0 }, c, d, 'paloma_0')).toEqual({ tipo: 'panel', id: 'paloma_0' });
    expect(tocarCriatura({ seleccion: 0 }, c, d, 'mascota')).toEqual({ tipo: 'panel', id: 'mascota' });
  });
});

describe('validación', () => {
  it('rechaza por falta de concentración, con el motivo', () => {
    const { c, d } = combate(['perseguir_cola']);
    c.mascota.concentracion = 10;
    expect(tocarCarta({ seleccion: 0 }, c, d, 0)).toEqual({ tipo: 'rechazar', indice: 0, motivo: 'Falta concentración (cuesta 30, tienes 10)' });
  });

  it('rechaza si un estado la bloquea', () => {
    const { c, d } = combate(['golpe', 'ladrido']);
    c.mascota.estados.intimidado = 1;
    c.mascota.estados.confundido = 1;
    expect(tocarCarta({ seleccion: 0 }, c, d, 0)).toMatchObject({ tipo: 'rechazar', motivo: 'Intimidado: no puedes jugar Ataques' });
    expect(tocarCarta({ seleccion: 1 }, c, d, 1)).toMatchObject({ tipo: 'rechazar', motivo: 'Confundido: no puedes jugar Magia' });
  });

  it('rechaza si el combate terminó', () => {
    const { c, d } = combate(['golpe']);
    c.resultado = 'victoria';
    expect(tocarCarta({ seleccion: 0 }, c, d, 0)).toMatchObject({ tipo: 'rechazar', motivo: 'El combate terminó' });
  });
});

describe('arrastrar y soltar', () => {
  it('sobre un enemigo lo juega contra él', () => {
    const { c, d } = combate(['golpe'], 2);
    expect(soltarCarta(c, d, 0, { tipo: 'enemigo', id: 'paloma_1' })).toEqual({ tipo: 'jugar', indice: 0, objetivo: 'paloma_1' });
  });

  it('hacia arriba juega las cartas sin objetivo; las que lo piden, solo si hay un enemigo', () => {
    const uno = combate(['perseguir_cola', 'golpe']);
    expect(soltarCarta(uno.c, uno.d, 0, { tipo: 'arriba' })).toEqual({ tipo: 'jugar', indice: 0 });
    expect(soltarCarta(uno.c, uno.d, 1, { tipo: 'arriba' })).toEqual({ tipo: 'jugar', indice: 1, objetivo: 'paloma_0' });
    const dos = combate(['golpe'], 2);
    expect(soltarCarta(dos.c, dos.d, 0, { tipo: 'arriba' })).toEqual({ tipo: 'seleccionar', indice: 0 });
  });

  it('una carta propia soltada sobre un enemigo se juega igual', () => {
    const { c, d } = combate(['perseguir_cola']);
    expect(soltarCarta(c, d, 0, { tipo: 'enemigo', id: 'paloma_0' })).toEqual({ tipo: 'jugar', indice: 0 });
  });

  it('en la mano vuelve a su sitio', () => {
    const { c, d } = combate(['golpe']);
    expect(soltarCarta(c, d, 0, { tipo: 'mano' })).toEqual({ tipo: 'volver', indice: 0 });
  });

  it('cambiar la mano: una vez por turno', () => {
    const { c } = combate(['golpe']);
    expect(motivoCambioMano(c)).toBeNull();
    c.cambioManoUsado = true;
    expect(motivoCambioMano(c)).toBe('Ya cambiaste la mano este turno');
  });
});

describe('orden de la mano', () => {
  it('mover una carta y seguir la selección', () => {
    const lista = ['a', 'b', 'c', 'd'];
    moverCarta(lista, 0, 2);
    expect(lista).toEqual(['b', 'c', 'a', 'd']);
    expect(indiceTrasMover(0, 0, 2)).toBe(2);
    expect(indiceTrasMover(1, 0, 2)).toBe(0);
    expect(indiceTrasMover(3, 0, 2)).toBe(3);
    expect(indiceTrasMover(1, 3, 0)).toBe(2);
    expect(indiceTrasMover(null, 3, 0)).toBeNull();
  });

  it('ordenar: Ataque antes que Magia, las copias juntas, y estable', () => {
    const mano = ['perseguir_cola', 'golpe', 'ladrido', 'rasguno', 'golpe', 'ladrido'];
    expect(aplicarOrden(mano, ordenarMano(mano, data.cartas))).toEqual(['golpe', 'golpe', 'rasguno', 'ladrido', 'ladrido', 'perseguir_cola']);
    expect(ordenarMano(mano, data.cartas).slice(0, 2)).toEqual([1, 4]); // las dos copias de Golpe conservan su orden
  });
});

describe('abanico', () => {
  const pantallas = [
    ['vertical', 375, 812],
    ['horizontal', 1280, 720],
  ] as const;

  for (const [nombre, ancho, alto] of pantallas) {
    for (const n of [5, 10, 20]) {
      it(`${n} cartas en ${nombre} no se salen de la pantalla (también con hover y selección en los extremos)`, () => {
        const cartaH = Math.min(alto * data.animaciones.carta.altoMaxPantalla, (ancho / 3.2) * 1.4);
        const cartaW = cartaH / data.animaciones.carta.proporcion;
        for (const [hover, seleccion] of [[null, null], [0, null], [n - 1, null], [null, 0], [1, n - 1]] as const) {
          const poses = posicionesAbanico(n, { ancho, margen: 10, baseY: alto - 200, cartaW, cartaH, hover, seleccion }, data.animaciones);
          expect(poses).toHaveLength(n);
          for (const p of poses) {
            const s = semiAncho(cartaW, cartaH, p.angulo, p.escala);
            expect(p.x - s).toBeGreaterThanOrEqual(9.99);
            expect(p.x + s).toBeLessThanOrEqual(ancho - 9.99);
          }
        }
      });
    }
  }

  it('más cartas = más superposición; la de hover y la seleccionada van al frente', () => {
    const m = { ancho: 1280, margen: 10, baseY: 500, cartaW: 120, cartaH: 168, hover: 2, seleccion: 4 };
    const paso = (n: number) => {
      const p = posicionesAbanico(n, { ...m, hover: null, seleccion: null }, data.animaciones);
      return p[1].x - p[0].x;
    };
    expect(paso(20)).toBeLessThan(paso(10));
    const poses = posicionesAbanico(5, m, data.animaciones);
    expect(poses[2].profundidad).toBeGreaterThan(poses[3].profundidad);
    expect(poses[4].profundidad).toBeGreaterThan(poses[2].profundidad);
    expect(poses[4].y).toBeLessThan(poses[2].y);
    expect(poses[1].y).toBeLessThan(posicionesAbanico(5, { ...m, hover: null }, data.animaciones)[1].y); // la vecina sube
  });

  it('hover por franjas: igual de izquierda a derecha que al revés, con histéresis en el borde', () => {
    const reposo = posicionesAbanico(5, { ancho: 1000, margen: 10, baseY: 500, cartaW: 100, cartaH: 140, hover: null, seleccion: null }, data.animaciones);
    const borde = (reposo[2].x + reposo[3].x) / 2;
    expect(cartaBajoPuntero(reposo, borde - 1, null, 6)).toBe(2);
    expect(cartaBajoPuntero(reposo, borde + 1, null, 6)).toBe(3);
    // Desde la 2 hacia la derecha y desde la 3 hacia la izquierda, la histéresis es simétrica.
    expect(cartaBajoPuntero(reposo, borde + 2, 2, 6)).toBe(2);
    expect(cartaBajoPuntero(reposo, borde + 4, 2, 6)).toBe(3);
    expect(cartaBajoPuntero(reposo, borde - 2, 3, 6)).toBe(3);
    expect(cartaBajoPuntero(reposo, borde - 4, 3, 6)).toBe(2);
    expect(cartaBajoPuntero([], 0, null, 6)).toBeNull();
  });

  it('la posición de soltar es la carta más cercana', () => {
    const poses = posicionesAbanico(5, { ancho: 1000, margen: 10, baseY: 500, cartaW: 100, cartaH: 140, hover: null, seleccion: null }, data.animaciones);
    expect(posicionEnMano(poses, 0)).toBe(0);
    expect(posicionEnMano(poses, 1000)).toBe(4);
    expect(posicionEnMano(poses, poses[2].x + 1)).toBe(2);
  });
});
