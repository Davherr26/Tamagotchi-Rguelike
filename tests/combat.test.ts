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
    id: 'muneco', nombre: { es: 'Muñeco' }, color: '#ffffff', estadosIniciales: {}, pasivas: [], prioridades,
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
    expect(combate.mascota.salud).toBe(51); // Aleteo: 3 × 1,25 (Vulnerable) = 4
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
    expect(combate.mascota.salud).toBe(55);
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
    expect(primero.mascota.salud).toBe(49);
    const segundo = iniciar(d, ['muneco'], { saludMascota: primero.mascota.salud }).combate;
    expect(segundo.mascota.salud).toBe(49);
    expect(iniciar(d, ['muneco'], { saludMascota: 999 }).combate.mascota.salud).toBe(55);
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
    expect(combate.mascota.salud).toBe(52);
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
      { id: 'bolsillo', nombre: { es: 'Bolsillo' }, tipo: 'magia', coste: 0, etiquetas: [], categorias: [], objetivo: 'propio', efectos: [{ tipo: 'aumentarMano', cantidad: 2 }] },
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
      { id: 'gratis', nombre: { es: 'Gratis' }, tipo: 'magia', coste: 0, etiquetas: [], categorias: [], objetivo: 'propio', efectos: [{ tipo: 'buscarCarta', carta: 'gratis' }] },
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

describe('estados y pasivas (hito 4)', () => {
  /** Perro (vel. 5) contra un muñeco lento que golpea: el perro juega primero, con la mano indicada. */
  const contraMuneco = (mano: string[], extra: Parameters<typeof iniciar>[2] = {}) => {
    const { combate } = iniciar(conMuneco(golpea), ['muneco'], extra);
    combate.mazo.mano = [...mano];
    return { combate, muneco: combate.combatiente('muneco_0') };
  };
  const danos = (eventos: Evento[], objetivo: string) =>
    eventos.flatMap((e) => (e.tipo === 'dano' && e.objetivo === objetivo ? [e.estado ? `${e.estado} ${e.cantidad}` : e.cantidad] : []));

  it('los porcentajes de daño se suman: Vulnerable +25 % y Debilitado −25 % = 0 %', () => {
    const solo = contraMuneco(['golpe']);
    solo.muneco.estados.vulnerable = 1;
    expect(danos(solo.combate.jugarCarta(0, 'muneco_0'), 'muneco_0')[0]).toBe(8); // 6 × 1,25 = 7,5
    const ambos = contraMuneco(['golpe']);
    ambos.muneco.estados.vulnerable = 1;
    ambos.combate.mascota.estados.debilitado = 1;
    expect(danos(ambos.combate.jugarCarta(0, 'muneco_0'), 'muneco_0')[0]).toBe(6);
  });

  it('Envenenado quita N al inicio del turno y baja 1; Regenerando cura igual', () => {
    const { combate } = contraMuneco(['ladrido']);
    combate.mascota.estados.envenenado = 3;
    combate.mascota.estados.regenerando = 2;
    const eventos = combate.terminarTurno();
    expect(danos(eventos, 'mascota')).toContain('envenenado 3');
    expect(eventos).toContainEqual({ tipo: 'curar', id: 'mascota', cantidad: 2 });
    expect(combate.mascota.estados).toMatchObject({ envenenado: 2, regenerando: 1 });
  });

  it('Esquiva anula la carta de Ataque entera (daño y estados) y gasta una carga; la Magia no la gasta', () => {
    const { combate, muneco } = contraMuneco(['ladrido', 'lanzar_polvo']);
    muneco.estados.esquiva = 1;
    combate.jugarCarta(0, 'muneco_0'); // Ladrido es Magia: le aplica Intimidado
    expect(muneco.estados).toMatchObject({ esquiva: 1, intimidado: 1 });
    const eventos = combate.jugarCarta(0, 'muneco_0');
    expect(eventos).toContainEqual({ tipo: 'esquiva', id: 'muneco_0', carta: 'lanzar_polvo' });
    expect(danos(eventos, 'muneco_0')).toEqual([]);
    expect(muneco.estados.vulnerable).toBeUndefined();
    expect(muneco.estados.esquiva).toBeUndefined();
  });

  it('la Esquiva anula también lo que la carta da a quien la juega, salvo los efectos con aunqueEsquive', () => {
    const sinMarca = contraMuneco(['mordisco']);
    sinMarca.muneco.estados.esquiva = 1;
    sinMarca.combate.mascota.salud = 30;
    const curas = (ev: Evento[]) => ev.filter((e) => e.tipo === 'curar' && e.id === 'mascota');
    expect(curas(sinMarca.combate.jugarCarta(0, 'muneco_0'))).toEqual([]); // Mordisco no cura
    const d = conMuneco(golpea);
    d.cartas.find((c) => c.id === 'mordisco')!.efectos.find((e) => e.tipo === 'curar')!.aunqueEsquive = true;
    const { combate } = iniciar(d, ['muneco']);
    combate.mazo.mano = ['mordisco'];
    combate.combatiente('muneco_0').estados.esquiva = 1;
    combate.mascota.salud = 30;
    const eventos = combate.jugarCarta(0, 'muneco_0');
    expect(curas(eventos)).toEqual([{ tipo: 'curar', id: 'mascota', cantidad: 3 }]);
    expect(eventos.some((e) => e.tipo === 'dano' && e.objetivo === 'muneco_0')).toBe(false);
  });

  it('Espinas devuelve N a quien ataca; Sangrado quita N al jugar un Ataque', () => {
    const { combate, muneco } = contraMuneco(['golpe']);
    muneco.estados.espinas = 2;
    combate.mascota.estados.sangrado = 3;
    const eventos = combate.jugarCarta(0, 'muneco_0');
    expect(danos(eventos, 'mascota').slice(0, 2)).toEqual(['sangrado 3', 'espinas 2']);
  });

  it('Aturdido pierde el turno y luego queda inmune a Aturdido', () => {
    const { combate, muneco } = contraMuneco(['ladrido']);
    muneco.estados.aturdido = 1;
    const eventos = combate.terminarTurno();
    expect(eventos).toContainEqual({ tipo: 'aturdido', id: 'muneco_0' });
    expect(cartasDe(eventos, 'muneco_0')).toEqual([]);
    expect(muneco.inmunidades.aturdido).toBe(1);
  });

  it('Quemado dura 3 turnos y reduce la curación a la mitad; Mojado lo quita y da inmunidad a él', () => {
    const { combate } = contraMuneco(['ladrido']);
    const m = combate.mascota;
    combate['ponerEstado'](m, 'quemado', 2);
    expect(m.duraciones.quemado).toBe(3);
    m.salud = 20;
    combate['curar'](m, 4);
    expect(m.salud).toBe(22);
    combate['ponerEstado'](m, 'mojado', 1);
    expect(m.estados.quemado).toBeUndefined();
    const eventos: Evento[] = combate['eventos'];
    combate['ponerEstado'](m, 'quemado', 1);
    expect(eventos.at(-1)).toEqual({ tipo: 'inmune', id: 'mascota', estado: 'quemado' });
  });

  it('Concentrado deja la próxima Magia en 0', () => {
    const { combate } = contraMuneco(['ladrido']);
    combate.mascota.estados.concentrado = 1;
    expect(combate.coste(combate.mascota, 'ladrido')).toBe(0);
    combate.jugarCarta(0, 'muneco_0');
    expect(combate.mascota.concentracion).toBe(60);
    expect(combate.mascota.estados.concentrado).toBeUndefined();
  });

  it('la velocidad con estados cambia el orden desde la ronda siguiente', () => {
    const { combate } = contraMuneco(['ladrido']);
    combate.mascota.estados.embarrado = 5;
    expect(combate.velocidad(combate.mascota)).toBe(0);
    expect(combate.orden).toEqual(['mascota', 'muneco_0']);
    combate.terminarTurno();
    expect(combate.orden).toEqual(['muneco_0', 'mascota']);
  });

  it('Calentamiento: cada Ataque jugado antes en el combate suma +10 % al siguiente', () => {
    const { combate } = contraMuneco(['golpe']);
    expect(danos(combate.jugarCarta(0, 'muneco_0'), 'muneco_0')[0]).toBe(6);
    combate.mazo.mano = ['golpe'];
    expect(danos(combate.jugarCarta(0, 'muneco_0'), 'muneco_0')[0]).toBe(7); // 6 × 1,1 = 6,6
  });

  it('Felino: el gato empieza con 1 Esquiva (no se acumula) y +1 de velocidad cada 25 de concentración', () => {
    const { combate } = iniciar(conMuneco(golpea), ['muneco'], { mascota: 'gato' });
    expect(combate.mascota.estados.esquiva).toBe(1);
    expect(combate.velocidad(combate.mascota)).toBe(11);
  });

  it('Vuelo alto: al esquivar, la paloma recupera 10 de concentración', () => {
    const { combate } = iniciar(conMuneco(golpea), ['muneco'], { mascota: 'paloma' });
    Object.assign(combate.mascota, { concentracion: 5 });
    combate.mascota.estados.esquiva = 1;
    const eventos = combate.terminarTurno();
    expect(eventos).toContainEqual({ tipo: 'pasiva', id: 'mascota', pasiva: 'vueloAlto' });
    expect(combate.mascota.concentracion).toBe(15);
  });

  it('Hacerse el muerto: bajo el 30 % recibe la carta (una vez por combate) y anula el siguiente daño de cualquier origen', () => {
    const { combate } = iniciar(conMuneco(golpea), ['muneco'], { mascota: 'hamster', saludMascota: 16 });
    combate.terminarTurno(); // el muñeco golpea: 6 contra 10 de armadura = 4
    expect(combate.mascota.salud).toBe(12);
    expect(combate.mazo.mano).toContain('hacerse_el_muerto');
    combate.jugarCarta(combate.mazo.mano.indexOf('hacerse_el_muerto'));
    expect(combate.mazo.agotadas).toContain('hacerse_el_muerto');
    combate.mascota.estados.envenenado = 1;
    const eventos = combate.terminarTurno();
    expect(eventos).toContainEqual({ tipo: 'anulado', id: 'mascota' });
    expect(combate.mascota.salud).toBe(11); // anuló el golpe; luego el veneno, al inicio de su turno, quita 1
    combate.mascota.salud = 9;
    combate.terminarTurno();
    expect(combate.mazo.mano.filter((c) => c === 'hacerse_el_muerto')).toHaveLength(0);
  });
});

describe('invocaciones y criaturas de El Parque', () => {
  const feromonas = conMazo([{ carta: 'rastro_de_feromonas', copias: 4 }, { carta: 'golpe', copias: 4 }]);
  const indice = (c: Combate, carta: string) => c.mazo.mano.indexOf(carta);

  it('la mascota invoca hasta 2; con 2 vivas la carta no se puede jugar', () => {
    const { combate } = iniciar(conMuneco(golpea, feromonas), ['muneco'], { semilla: 3 });
    combate.mazo.mano = ['rastro_de_feromonas', 'rastro_de_feromonas', 'rastro_de_feromonas'];
    combate.mascota.concentracion = 100;
    const eventos = combate.jugarCarta(0);
    expect(eventos).toContainEqual(expect.objectContaining({ tipo: 'invocar', invocador: 'mascota' }));
    combate.jugarCarta(0);
    expect(combate.invocaciones('mascota')).toHaveLength(2);
    expect(combate.invocacionLlena(combate.mascota, 'rastro_de_feromonas')).toBe(true);
    expect(() => combate.jugarCarta(0)).toThrow('máximo de invocaciones');
  });

  it('la invocación juega su carta en la ronda siguiente, ataca primero a las invocaciones rivales y no cuenta para ganar', () => {
    const d = conMuneco([{ prioridad: 1, carta: 'mente_colmena', condiciones: [] }], feromonas);
    d.enemigos.find((e) => e.id === 'muneco')!.atributos.concentracion = 200;
    const { combate } = iniciar(d, ['muneco'], { semilla: 3 });
    combate.mazo.mano = ['rastro_de_feromonas'];
    combate.jugarCarta(0);
    const eventos = combate.terminarTurno();
    // El muñeco invoca abejas; en la ronda 2 la hormiga ataca a una abeja, no al muñeco.
    const abejas = combate.invocaciones('enemigo').map((c) => c.id);
    expect(abejas.length).toBeGreaterThan(0);
    const hormiga = combate.invocaciones('mascota')[0];
    const ataque = eventos.find((e) => e.tipo === 'carta' && e.id === hormiga.id);
    expect(ataque).toMatchObject({ carta: 'golpe' });
    expect(abejas).toContain((ataque as { objetivo: string }).objetivo);
    // Matar al principal gana aunque queden invocaciones vivas.
    combate.combatiente('muneco_0').salud = 1;
    combate.mazo.mano = ['golpe'];
    if (combate.actor === combate.mascota) combate.jugarCarta(indice(combate, 'golpe'), 'muneco_0');
    expect(combate.resultado).toBe('victoria');
  });

  it('Abeja reina: invoca abejas con Mente colmena, como máximo 2 a la vez', () => {
    const { combate } = iniciar(data, ['abeja_reina'], { semilla: 5, saludMascota: 999 });
    combate.mascota.vidaMaxima = combate.mascota.salud = 999;
    for (let i = 0; i < 12 && !combate.resultado; i++) {
      combate.terminarTurno();
      expect(combate.invocaciones('enemigo').length).toBeLessThanOrEqual(2);
    }
    expect(combate.combatientes.filter((c) => c.invocador).length).toBeGreaterThan(0);
  });

  it('Hurto: el Mapache quita 5 de concentración cada vez que la mascota juega una Magia', () => {
    const { combate } = iniciar(data, ['mapache'], { semilla: 2 });
    combate.mazo.mano = ['ladrido'];
    const antes = combate.mascota.concentracion;
    const eventos = combate.jugarCarta(0, 'mapache_0');
    expect(eventos).toContainEqual({ tipo: 'pasiva', id: 'mapache_0', pasiva: 'hurto' });
    expect(combate.mascota.concentracion).toBe(antes - 10 - 5);
  });

  it('jugadorSinMagiaJugable: se cumple si la concentración no alcanza para ninguna Magia de la mano', () => {
    const d = conMuneco([{ prioridad: 1, carta: 'ladrido', condiciones: [{ tipo: 'jugadorSinMagiaJugable' }] }, { prioridad: 2, carta: 'golpe', condiciones: [] }]);
    const prueba = (concentracion: number) => {
      const { combate } = iniciar(d, ['muneco'], { semilla: 1 });
      combate.mazo.mano = ['ladrido', 'golpe'];
      combate.mascota.concentracion = concentracion;
      return cartasDe(combate.terminarTurno(), 'muneco_0')[0];
    };
    expect(prueba(5)).toBe('ladrido');
    expect(prueba(50)).toBe('golpe');
  });

  it('Saqueo quita concentración; Frenesí suma velocidad por ronda desde la 2 hasta +3', () => {
    const { combate } = iniciar(data, ['ardilla'], { semilla: 1, saludMascota: 40 });
    const ardilla = combate.combatiente('ardilla_0');
    expect(combate.velocidad(ardilla)).toBe(10);
    combate.ronda = 2;
    expect(combate.velocidad(ardilla)).toBe(11);
    combate.ronda = 9;
    expect(combate.velocidad(ardilla)).toBe(13);
    const mapache = iniciar(conMuneco([{ prioridad: 1, carta: 'saqueo', condiciones: [] }]), ['muneco'], { semilla: 1 }).combate;
    const conc = mapache.mascota.concentracion;
    mapache.terminarTurno();
    expect(mapache.mascota.concentracion).toBe(conc - 5);
  });

  it('Toxina aplica 1 de Envenenado extra; Colonia suma daño por cada otro combatiente con Colonia', () => {
    const d = conMuneco(golpea, conMazo([{ carta: 'aguijonazo', copias: 4 }, { carta: 'golpe', copias: 4 }]));
    const perro = d.mascotas.find((m) => m.id === 'perro')!;
    perro.pasivas = [{ nombre: { es: 'Toxina' }, descripcion: { es: '' }, efecto: { tipo: 'toxina', envenenadoExtra: 1 } }];
    const { combate } = iniciar(d, ['muneco'], { semilla: 1 });
    combate.mazo.mano = ['aguijonazo'];
    expect(combate.jugarCarta(0, 'muneco_0')).toContainEqual({ tipo: 'estado', id: 'muneco_0', estado: 'envenenado', cantidad: 3 });

    const colonia = { nombre: { es: 'Colonia' }, descripcion: { es: '' }, efecto: { tipo: 'colonia' as const, danoPorAliado: 1 } };
    const dano = (conAliado: boolean) => {
      const d2 = conMuneco(golpea);
      d2.mascotas.find((m) => m.id === 'perro')!.pasivas = [colonia];
      if (conAliado) d2.enemigos.find((e) => e.id === 'muneco')!.pasivas = [colonia];
      const c = iniciar(d2, ['muneco'], { semilla: 1 }).combate;
      c.mazo.mano = ['golpe'];
      return c.jugarCarta(0, 'muneco_0').find((e) => e.tipo === 'dano' && e.objetivo === 'muneco_0') as { cantidad: number };
    };
    expect(dano(true).cantidad).toBeGreaterThan(dano(false).cantidad);
  });
});

describe('Esquiva con enfriamiento', () => {
  it('no se acumula y, tras esquivar, no se puede volver a tener Esquiva en los 2 turnos siguientes', () => {
    const d = conMuneco([{ prioridad: 1, carta: 'golpe', condiciones: [] }], conMazo([{ carta: 'golpe', copias: 4 }, { carta: 'vuelo', copias: 4 }], [], data));
    d.mascotas.find((m) => m.id === 'perro')!.categorias.push('evasivo');
    const { combate } = iniciar(d, ['muneco'], { semilla: 1 });
    const yo = combate.mascota;
    yo.estados.esquiva = 1;
    yo.concentracion = 100;
    combate.mazo.mano = ['vuelo'];
    combate.jugarCarta(0);
    expect(yo.estados.esquiva).toBe(1);
    // El muñeco golpea: esquiva y empieza el enfriamiento.
    const eventos = combate.terminarTurno();
    expect(eventos).toContainEqual(expect.objectContaining({ tipo: 'esquiva', id: 'mascota' }));
    expect(yo.inmunidades.esquiva).toBe(2);
    combate.mazo.mano = ['vuelo'];
    expect(combate.jugarCarta(0)).toContainEqual({ tipo: 'inmune', id: 'mascota', estado: 'esquiva' });
    expect(yo.estados.esquiva).toBeUndefined();
  });

  it('la Abeja reina invoca una sola abeja por turno y las invocadas no envenenan', () => {
    const { combate, eventos } = iniciar(data, ['abeja_reina'], { semilla: 5 });
    expect(eventos.filter((e) => e.tipo === 'invocar')).toHaveLength(eventos.some((e) => e.tipo === 'invocar') ? 1 : 0);
    combate.mascota.vidaMaxima = combate.mascota.salud = 999;
    for (let i = 0; i < 6 && !combate.resultado; i++) {
      const ev = combate.terminarTurno();
      const invocadas = new Set(combate.combatientes.filter((c) => c.invocador).map((c) => c.id));
      expect(ev.filter((e) => e.tipo === 'invocar').length).toBeLessThanOrEqual(1);
      const cartasInvocadas = ev.flatMap((e) => (e.tipo === 'carta' && invocadas.has(e.id) ? [e.carta] : []));
      expect(cartasInvocadas.every((c) => c === 'picadura')).toBe(true);
    }
  });
});
