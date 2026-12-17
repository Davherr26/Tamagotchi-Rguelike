import { describe, expect, it } from 'vitest';
import { cambiarMascota, cobrarExpedicion, crearCasa, cuidadoActivo, puedeSalir, salidaDeCasa } from '../src/core/casa/casa';
import { actualizarCuidado, condicionesAlSalir, cuidadoInicial, cuidar, vidaMaximaCon } from '../src/core/casa/cuidados';
import { desdeGuardadoCasa } from '../src/core/casa/guardadoCasa';
import { Combate } from '../src/core/combat/combat';
import { crearExpedicion, elegirOpcion, empezarCombate, entrar, nodo, terminarCombate } from '../src/core/expedicion/expedicion';
import { aGuardado, desdeGuardado } from '../src/core/expedicion/guardado';
import { Rng } from '../src/core/rng';
import { realData } from './helpers';

const data = realData();
const HORA = 3600_000;

describe('necesidades y cuidados', () => {
  it('bajan en tiempo real (de lleno a vacío en las horas de la mascota) y nunca suben si el reloj va atrás', () => {
    const c = cuidadoInicial(data, 'perro', 0);
    actualizarCuidado(c, data, 'perro', 12 * HORA);
    expect(c.necesidades.hambre).toBeCloseTo(50);
    actualizarCuidado(c, data, 'perro', 6 * HORA);
    expect(c.necesidades.hambre).toBeCloseTo(50);
    actualizarCuidado(c, data, 'perro', 48 * HORA);
    expect(c.necesidades).toEqual({ hambre: 0, higiene: 0, sueno: 0, felicidad: 0 });
  });

  it('comer sube el hambre y cura; los demás cuidados no curan', () => {
    const c = cuidadoInicial(data, 'perro', 0);
    c.vida = 0;
    c.necesidades.hambre = 10;
    c.necesidades.higiene = 90;
    cuidar(c, data, 'perro', 'comer', 0);
    expect(c.necesidades.hambre).toBe(40);
    expect(c.vida).toBe(11); // 20 % de 55
    cuidar(c, data, 'perro', 'banar', 0);
    expect(c.necesidades.higiene).toBe(100);
    expect(c.vida).toBe(11);
  });

  it('solo bajan las necesidades de la mascota activa', () => {
    const casa = crearCasa(data, 'perro', 0);
    cambiarMascota(casa, data, 'gato', 12 * HORA);
    expect(casa.cuidados.perro.necesidades.hambre).toBeCloseTo(50);
    cambiarMascota(casa, data, 'perro', 36 * HORA);
    expect(casa.cuidados.gato.necesidades.hambre).toBe(0);
    expect(casa.cuidados.perro.necesidades.hambre).toBeCloseTo(50); // estuvo en pausa
  });
});

describe('condiciones de expedición', () => {
  it('salen de los umbrales; Enfermo depende del azar y Herido se suma', () => {
    const c = cuidadoInicial(data, 'perro', 0);
    c.necesidades = { hambre: 90, higiene: 10, sueno: 20, felicidad: 50 };
    c.herido = 2;
    const resultados = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => condicionesAlSalir(c, data, new Rng(s)));
    for (const r of resultados) expect(r).toMatchObject({ lleno: 1, cansado: 1, herido: 2 });
    expect(resultados.some((r) => r.enfermo)).toBe(true);
    expect(resultados.some((r) => !r.enfermo)).toBe(true);
    c.necesidades = { hambre: 50, higiene: 95, sueno: 95, felicidad: 5 };
    c.herido = 0;
    expect(condicionesAlSalir(c, data, new Rng(1))).toEqual({ saludable: 1, inspirado: 1, deprimido: 1 });
  });

  it('vida máxima: Lleno +20 %, Hambriento −15 %, Herido −10 % por nivel; la vida de casa pasa en proporción', () => {
    expect(vidaMaximaCon(data, 40, { lleno: 1 })).toBe(48);
    expect(vidaMaximaCon(data, 40, { hambriento: 1, herido: 2 })).toBe(26);
    const exp = crearExpedicion(data, 'el_parque', 'perro', 9, undefined, { condiciones: { lleno: 1 }, vida: 20 });
    expect([exp.salud, exp.vidaMaxima]).toEqual([24, 66]);
  });

  it('en combate: Inspirado sube la concentración, Animado da Energizado, Saludable bloquea el primer negativo', () => {
    const exp = crearExpedicion(data, 'el_parque', 'gato', 9, undefined, { condiciones: { inspirado: 1, animado: 1, saludable: 1, lleno: 1 }, vida: 30 });
    exp.estadosPendientes = { debilitado: 2, vulnerable: 2 };
    entrar(exp, nodo(exp, 'c1'));
    const { combate, eventos } = Combate.iniciar(data, empezarCombate(exp));
    const m = combate.mascota;
    expect(m.concentracionMax).toBe(125);
    expect([m.salud, m.vidaMaxima]).toEqual([36, 36]);
    expect(m.estados.energizado).toBeGreaterThan(0);
    expect(m.estados.debilitado).toBeUndefined();
    expect(m.estados.vulnerable).toBe(2);
    expect(eventos).toContainEqual({ tipo: 'inmune', id: 'mascota', estado: 'debilitado' });
  });

  it('Enfermo da uno de sus estados negativos al empezar cada combate; Cansado baja la concentración', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 9, undefined, { condiciones: { enfermo: 1, cansado: 1 }, vida: 40 });
    entrar(exp, nodo(exp, 'c1'));
    const { combate, eventos } = Combate.iniciar(data, empezarCombate(exp));
    expect(combate.mascota.concentracionMax).toBe(45);
    // Antes de la primera ronda (luego la paloma también puede poner estados).
    const antes = eventos.slice(0, eventos.findIndex((e) => e.tipo === 'ronda'));
    const estados = antes.flatMap((e) => (e.tipo === 'estado' && e.id === 'mascota' ? [e.estado] : []));
    expect(estados).toHaveLength(1);
    expect(['envenenado', 'debilitado', 'vulnerable']).toContain(estados[0]);
  });

  it('Deprimido: en los eventos pierde un 50 % más de vida y se cura un 50 % menos', () => {
    const evento = (id: string, deprimido: boolean, opcion: number, salud: number) => {
      const exp = crearExpedicion(data, 'el_parque', 'perro', 9, undefined, { condiciones: deprimido ? { deprimido: 1 } : {}, vida: 40 });
      exp.salud = salud;
      const n = nodo(exp, 'e1');
      n.evento = id;
      exp.posicion = 'e1';
      exp.pendiente = 'evento';
      elegirOpcion(exp, data, opcion);
      return exp.salud;
    };
    expect(evento('charco_lodo', false, 1, 40)).toBe(36);
    expect(evento('charco_lodo', true, 1, 40)).toBe(34);
    expect(evento('fuente', false, 0, 10)).toBe(24);
    expect(evento('fuente', true, 0, 10)).toBe(17);
  });

  it('perder contra el Jefe deja Herido; vuelve a casa sin vida y solo comer le deja salir', () => {
    const casa = crearCasa(data, 'perro', 0);
    const exp = crearExpedicion(data, 'el_parque', 'perro', 9, undefined, salidaDeCasa(casa, data, 9, 0));
    exp.posicion = 'jefe';
    exp.pendiente = 'combate';
    terminarCombate(exp, data, 'derrota', 0);
    expect(exp.condiciones.herido).toBe(1);
    cobrarExpedicion(casa, data, exp);
    expect(casa.cuidados.perro).toMatchObject({ vida: 0, herido: 1 });
    expect(puedeSalir(casa, data, 0)).toBe(false);
    cuidar(cuidadoActivo(casa, data, 0), data, 'perro', 'comer', 0);
    expect(puedeSalir(casa, data, 0)).toBe(true);
    // La próxima expedición sale herida.
    expect(salidaDeCasa(casa, data, 10, 0).condiciones.herido).toBe(1);
    // Herido no pasa de 3 niveles.
    const exp2 = crearExpedicion(data, 'el_parque', 'perro', 11, undefined, { condiciones: { herido: 3 }, vida: 40 });
    exp2.posicion = 'mb';
    exp2.pendiente = 'combate';
    terminarCombate(exp2, data, 'derrota', 0);
    expect(exp2.condiciones.herido).toBe(3);
  });

  it('las condiciones se guardan con la expedición, y la casa de la versión 1 se migra con cuidados llenos', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 9, undefined, { condiciones: { lleno: 1, herido: 1 }, vida: 30 });
    const vuelta = desdeGuardado(data, JSON.parse(JSON.stringify(aGuardado(exp))))!;
    expect([vuelta.condiciones, vuelta.salud, vuelta.vidaMaxima]).toEqual([{ lleno: 1, herido: 1 }, exp.salud, exp.vidaMaxima]);
    const v1 = { version: 1, mascotaActiva: 'gato', desbloqueadas: ['perro', 'hamster', 'gato'], mazos: {}, dinero: 5, objetos: [], ultimaExpedicion: null, tutorialHecho: false };
    const casa = desdeGuardadoCasa(data, v1, 7)!;
    expect(casa.cuidados.gato).toEqual(cuidadoInicial(data, 'gato', 7));
  });
});
