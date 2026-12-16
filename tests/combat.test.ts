import { describe, expect, it } from 'vitest';
import { Combate, LIMITE_ACCIONES_TURNO, type Evento } from '../src/core/combat/combat';
import type { GameData } from '../src/data/schemas';
import { Rng } from '../src/core/rng';
import { realData } from './helpers';

const data = realData();
type Prioridad = GameData['enemigos'][number]['prioridades'][number];

function iniciar(d: GameData = data, enemigos = ['paloma'], extra: { semilla?: number; mascota?: string; saludMascota?: number } = {}) {
  return Combate.iniciar(d, { mascota: extra.mascota ?? 'perro', enemigos, saludMascota: extra.saludMascota, rng: new Rng(extra.semilla ?? 1) });
}

/** Copia de los datos con un enemigo lento y resistente ("muneco") que juega lo que se le indique. */
function conMuneco(prioridades: Prioridad[], d: GameData = data): GameData {
  const copia = structuredClone(d);
  copia.enemigos.push({
    id: 'muneco', nombre: { es: 'Muñeco' }, color: '#ffffff', estadosIniciales: {}, prioridades,
    atributos: { vidaMaxima: 100, concentracion: 40, daño: 1, velocidad: 1, armadura: 0, reduccionDaño: 0 },
  });
  return copia;
}

/** Copia de los datos con cartas extra y el mazo del perro a medida. */
function conMazo(mazo: GameData['mascotas'][number]['mazo'], cartas: GameData['cartas'] = [], d: GameData = data): GameData {
  const copia = structuredClone(d);
  copia.cartas.push(...cartas);
  copia.mascotas.find((m) => m.id === 'perro')!.mazo = mazo;
  return copia;
}

const golpea: Prioridad[] = [{ prioridad: 1, carta: 'golpe', condiciones: [] }];
const cartasDe = (eventos: Evento[], id: string) =>
  eventos.flatMap((e) => (e.tipo === 'carta' && e.id === id ? [e.carta] : []));

describe('combate', () => {
  it('empieza con la mano llena y el turno en la mascota', () => {
    const { combate, eventos } = iniciar();
    expect(combate.mazo.mano).toHaveLength(5);
    expect(combate.actor.bando).toBe('mascota');
    expect(eventos[0]).toMatchObject({ tipo: 'ronda', ronda: 1 });
  });

  it('la paloma (vel. 6) actúa antes que el perro (vel. 5): Bombardeo y, prediciendo que ya está Vulnerable, Aleteo', () => {
    const { combate, eventos } = iniciar();
    expect(combate.orden).toEqual(['paloma_0', 'mascota']);
    expect(cartasDe(eventos, 'paloma_0')).toEqual(['bombardeo', 'aleteo']);
    expect(combate.mascota.salud).toBe(37);
    expect(combate.combatiente('paloma_0').concentracion).toBe(10);
    expect(combate.mascota.estados).toMatchObject({ vulnerable: 2, debilitado: 1, confundido: 1 });
  });

  it('la paloma con menos del 50 % de vida usa Arrullo, solo una vez por combate', () => {
    const { combate } = iniciar();
    const paloma = combate.combatiente('paloma_0');
    Object.assign(paloma, { salud: 8, concentracion: 80 });
    const primero = cartasDe(combate.terminarTurno(), 'paloma_0');
    expect(primero[0]).toBe('arrullo');
    expect(primero.filter((c) => c === 'arrullo')).toHaveLength(1);
    paloma.concentracion = 80;
    expect(cartasDe(combate.terminarTurno(), 'paloma_0')).not.toContain('arrullo');
  });

  it('una carta de Ataque termina el turno del jugador; una de Magia no', () => {
    const d = conMuneco(golpea, conMazo([{ carta: 'golpe', copias: 3 }, { carta: 'ladrido', copias: 3 }]));
    const { combate } = iniciar(d, ['muneco']); // mano de 5 de un mazo de 6: siempre trae los dos tipos
    combate.jugarCarta(combate.mazo.mano.indexOf('ladrido'), 'muneco_0');
    expect(combate.ronda).toBe(1);
    const eventos = combate.jugarCarta(combate.mazo.mano.indexOf('golpe'), 'muneco_0');
    expect(eventos).toContainEqual({ tipo: 'turno', id: 'muneco_0' });
    expect(combate.ronda).toBe(2);
    expect(combate.actor.id).toBe('mascota');
  });

  it('el enemigo juega como máximo 2 magias y una carta de Ataque por turno', () => {
    const d = conMuneco([{ prioridad: 1, carta: 'ladrido', condiciones: [] }, { prioridad: 2, carta: 'golpe', condiciones: [] }]);
    const { combate } = iniciar(d, ['muneco']);
    expect(cartasDe(combate.terminarTurno(), 'muneco_0')).toEqual(['ladrido', 'ladrido', 'golpe']);
    expect(combate.combatiente('muneco_0').concentracion).toBe(20);
  });

  it('una carta de Ataque cierra el turno del enemigo; los empates de prioridad se deciden al azar', () => {
    const d = conMuneco([{ prioridad: 1, carta: 'golpe', condiciones: [] }, { prioridad: 1, carta: 'mordisco', condiciones: [] }]);
    const vistas = new Set<string>();
    for (let semilla = 1; semilla <= 20; semilla++) {
      const { combate } = iniciar(d, ['muneco'], { semilla });
      const cartas = cartasDe(combate.terminarTurno(), 'muneco_0');
      expect(cartas).toHaveLength(1);
      vistas.add(cartas[0]);
    }
    expect([...vistas].sort()).toEqual(['golpe', 'mordisco']);
  });

  it('Intimidado cancela la carta de Ataque planeada y después da inmunidad 1 ronda', () => {
    const d = conMuneco(golpea, conMazo([{ carta: 'ladrido', copias: 10 }]));
    const { combate } = iniciar(d, ['muneco']);
    const muneco = combate.combatiente('muneco_0');

    combate.jugarCarta(0, 'muneco_0');
    let eventos = combate.terminarTurno();
    expect(eventos).toContainEqual({ tipo: 'cartaPerdida', id: 'muneco_0', carta: 'golpe', estado: 'intimidado' });
    expect(combate.mascota.salud).toBe(40);
    expect(muneco.estados.intimidado).toBeUndefined();
    expect(muneco.inmunidades.intimidado).toBe(1);

    expect(combate.jugarCarta(0, 'muneco_0')).toContainEqual({ tipo: 'inmune', id: 'muneco_0', estado: 'intimidado' });
    eventos = combate.terminarTurno();
    expect(cartasDe(eventos, 'muneco_0')).toEqual(['golpe']);
    expect(muneco.inmunidades.intimidado).toBeUndefined();

    combate.jugarCarta(0, 'muneco_0');
    expect(muneco.estados.intimidado).toBe(1);
  });

  it('el jugador bloqueado no puede jugar ese tipo de carta', () => {
    const d = conMuneco(golpea, conMazo([{ carta: 'golpe', copias: 5 }]));
    const { combate } = iniciar(d, ['muneco']);
    combate.mascota.estados.intimidado = 1;
    expect(() => combate.jugarCarta(0, 'muneco_0')).toThrow('intimidado');
  });

  it('la concentración se llena al empezar el combate y no se recupera por turno', () => {
    const d = conMuneco(golpea, conMazo([{ carta: 'ladrido', copias: 10 }]));
    const { combate } = iniciar(d, ['muneco']);
    expect(combate.mascota.concentracion).toBe(60);
    combate.jugarCarta(0, 'muneco_0');
    expect(combate.mascota.concentracion).toBe(50);
    combate.terminarTurno();
    expect(combate.mascota.concentracion).toBe(50);
    expect(iniciar(d, ['muneco']).combate.mascota.concentracion).toBe(60);
  });

  it('la vida se conserva entre combates', () => {
    const d = conMuneco(golpea);
    const primero = iniciar(d, ['muneco']).combate;
    primero.terminarTurno();
    expect(primero.mascota.salud).toBe(34);
    const segundo = iniciar(d, ['muneco'], { saludMascota: primero.mascota.salud }).combate;
    expect(segundo.mascota.salud).toBe(34);
    expect(iniciar(d, ['muneco'], { saludMascota: 999 }).combate.mascota.salud).toBe(40);
  });

  it('victoria al derrotar a todos los enemigos', () => {
    const d = conMuneco(golpea, conMazo([{ carta: 'golpe', copias: 5 }]));
    const { combate } = iniciar(d, ['muneco']);
    combate.combatiente('muneco_0').salud = 6;
    expect(combate.jugarCarta(0, 'muneco_0')).toContainEqual({ tipo: 'fin', resultado: 'victoria' });
    expect(() => combate.jugarCarta(0, 'muneco_0')).toThrow();
  });

  it('derrota si la mascota se queda sin vida', () => {
    const { combate } = iniciar(conMuneco(golpea), ['muneco']);
    combate.mascota.salud = 1;
    expect(combate.terminarTurno()).toContainEqual({ tipo: 'fin', resultado: 'derrota' });
    expect(combate.resultado).toBe('derrota');
  });

  it('la armadura ganada reduce el daño y baja a la mitad al inicio del turno', () => {
    const { combate } = iniciar(conMuneco(golpea), ['muneco']);
    combate.mascota.armadura = 20; // 50 %
    combate.terminarTurno(); // 6 × 20/40 = 3
    expect(combate.mascota.salud).toBe(37);
    expect(combate.mascota.armadura).toBe(10);
  });

  it('la armadura base del hámster (Esfera) no baja', () => {
    const { combate } = iniciar(conMuneco(golpea), ['muneco'], { mascota: 'hamster' });
    combate.terminarTurno(); // 6 × 20/30 = 4
    combate.terminarTurno();
    expect(combate.mascota.salud).toBe(50 - 4 - 4);
    expect(combate.mascota.armaduraBase).toBe(10);
  });

  it('Acicalar quita 1 de Sangrado y deja Mojado; Robar migas roba 2', () => {
    const d = conMuneco(golpea, conMazo([{ carta: 'acicalar', copias: 1 }, { carta: 'robar_migas', copias: 1 }]));
    const { combate } = iniciar(d, ['muneco']);
    combate.mascota.estados.sangrado = 2;
    combate.jugarCarta(combate.mazo.mano.indexOf('acicalar'));
    expect(combate.mascota.estados).toMatchObject({ sangrado: 1, mojado: 1 });
    // Mazo de 2: Acicalar volvió al fondo, así que Robar migas lo roba de nuevo.
    combate.jugarCarta(combate.mazo.mano.indexOf('robar_migas'));
    expect(combate.mazo.mano).toEqual(['acicalar', 'robar_migas']);
  });

  it('cambiar mano: una vez por turno, la mano vuelve al fondo y roba una carta menos', () => {
    const { combate } = iniciar(conMuneco(golpea), ['muneco']);
    const mano = [...combate.mazo.mano];
    const robo = [...combate.mazo.robo];
    const eventos = combate.cambiarMano();
    expect(eventos[0]).toEqual({ tipo: 'cambioMano', devueltas: mano });
    expect(combate.mazo.mano).toEqual(robo.slice(0, 4));
    expect(combate.mazo.robo.slice(-5)).toEqual(mano);
    expect(combate.mascota.concentracion).toBe(60);
    expect(combate.ronda).toBe(1);
    expect(() => combate.cambiarMano()).toThrow('Ya cambiaste');
    combate.terminarTurno();
    expect(combate.mazo.mano).toHaveLength(5);
    expect(() => combate.cambiarMano()).not.toThrow();
  });

  it('el aumento de mano se nota al robar el turno siguiente', () => {
    const d = conMuneco(golpea, conMazo([{ carta: 'bolsillo', copias: 13 }], [
      { id: 'bolsillo', nombre: { es: 'Bolsillo' }, tipo: 'magia', coste: 0, etiquetas: [], objetivo: 'propio', efectos: [{ tipo: 'aumentarMano', cantidad: 2 }] },
    ]));
    const { combate } = iniciar(d, ['muneco']);
    combate.jugarCarta(0);
    expect(combate.mazo.mano).toHaveLength(4);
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
    const d = conMuneco(golpea, conMazo([{ carta: 'gratis', copias: 3 }], [
      { id: 'gratis', nombre: { es: 'Gratis' }, tipo: 'magia', coste: 0, etiquetas: [], objetivo: 'propio', efectos: [{ tipo: 'buscarCarta', carta: 'gratis' }] },
    ]));
    const { combate } = iniciar(d, ['muneco']);
    const avisos = [];
    for (let n = 0; n < LIMITE_ACCIONES_TURNO + 5; n++) {
      avisos.push(...combate.jugarCarta(0).filter((e) => e.tipo === 'avisoBucle'));
    }
    expect(avisos).toHaveLength(1);
  });

  it('misma semilla = mismo combate', () => {
    const jugar = () => {
      const { combate, eventos } = iniciar(data, ['paloma', 'paloma', 'paloma'], { semilla: 99 });
      const todo = [...eventos];
      for (let t = 0; t < 8 && !combate.resultado; t++) {
        const i = combate.mazo.mano.findIndex((c) => ['golpe', 'mordisco', 'rasguno', 'lanzar_polvo'].includes(c));
        const vivo = combate.combatientes.find((c) => c.bando === 'enemigo' && c.salud > 0)!;
        todo.push(...(i !== -1 ? combate.jugarCarta(i, vivo.id) : combate.terminarTurno()));
      }
      return todo;
    };
    expect(jugar()).toEqual(jugar());
  });
});
