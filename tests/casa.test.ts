import { beforeEach, describe, expect, it } from 'vitest';
import {
  cambiarCopias, cambiarMascota, cartasDisponibles, cobrarExpedicion, compatible, crearCasa, mascotasIniciales,
  mazoDe, mazoValido, motivoCopias, restaurarMazo, totalMazo,
} from '../src/core/casa/casa';
import { aGuardadoCasa, desdeGuardadoCasa, guardarCasa, leerCasa, terminarExpedicion } from '../src/core/casa/guardadoCasa';
import { Combate } from '../src/core/combat/combat';
import { crearExpedicion, empezarCombate, entrar, nodo, terminarCombate, volverACasa } from '../src/core/expedicion/expedicion';
import { aGuardado, desdeGuardado, guardarExpedicion, leerExpedicionGuardada } from '../src/core/expedicion/guardado';
import { realData } from './helpers';

const data = realData();

/** localStorage de mentira para las pruebas (en Node no existe). */
class Almacen {
  datos = new Map<string, string>();
  fallarAlGuardar: string | null = null;
  getItem(k: string) { return this.datos.get(k) ?? null; }
  setItem(k: string, v: string) {
    if (k === this.fallarAlGuardar) throw new Error('sin espacio');
    this.datos.set(k, v);
  }
  removeItem(k: string) { this.datos.delete(k); }
}
let almacen: Almacen;
beforeEach(() => {
  almacen = new Almacen();
  (globalThis as { localStorage?: unknown }).localStorage = almacen;
});

describe('casa', () => {
  it('se empieza con una de las tres mascotas iniciales y las tres quedan desbloqueadas', () => {
    expect(mascotasIniciales(data)).toEqual(['perro', 'hamster', 'gato']);
    const casa = crearCasa(data, 'gato', 0);
    expect(casa).toMatchObject({ mascotaActiva: 'gato', desbloqueadas: ['perro', 'hamster', 'gato'], dinero: 0, objetos: [] });
    expect(() => crearCasa(data, 'paloma', 0)).toThrow();
    cambiarMascota(casa, data, 'hamster', 0);
    expect(casa.mascotaActiva).toBe('hamster');
    expect(() => cambiarMascota(casa, data, 'paloma', 0)).toThrow();
  });

  it('compatibilidad por categorías: solo cartas desbloqueadas que comparten categoría con la mascota', () => {
    const casa = crearCasa(data, 'perro', 0);
    expect(compatible(data, 'golpe', 'hamster')).toBe(true);
    expect(compatible(data, 'ladrido', 'gato')).toBe(false);
    expect(compatible(data, 'hacerse_el_muerto', 'hamster')).toBe(false); // sin categorías
    const gato = cartasDisponibles(casa, data, 'gato');
    expect(gato).toContain('aranazo');
    expect(gato).not.toContain('ladrido');
    // Las cartas de la paloma no están desbloqueadas.
    expect(cartasDisponibles(casa, data, 'perro')).not.toContain('picotazo');
  });

  it('editar el mazo: tamaño fijo, máximo de copias y restaurar el original', () => {
    const casa = crearCasa(data, 'perro', 0);
    const { tamano, maxCopias } = data.balance.mazo;
    expect(totalMazo(mazoDe(casa, data, 'perro'))).toBe(tamano);
    expect(motivoCopias(casa, data, 'perro', 'golpe', 1)).toContain(String(tamano)); // lleno
    cambiarCopias(casa, data, 'perro', 'ladrido', -1);
    expect(mazoValido(data, mazoDe(casa, data, 'perro'))).toBe(false);
    cambiarCopias(casa, data, 'perro', 'golpe', 1); // golpe pasa a 4
    expect(motivoCopias(casa, data, 'perro', 'golpe', 1)).toContain(String(maxCopias));
    expect(motivoCopias(casa, data, 'perro', 'aranazo', 1)).toBe('Esta carta no es compatible');
    expect(() => cambiarCopias(casa, data, 'perro', 'aranazo', 1)).toThrow();
    // Quitar todas las copias borra la entrada.
    cambiarCopias(casa, data, 'perro', 'lanzar_polvo', -1);
    cambiarCopias(casa, data, 'perro', 'lanzar_polvo', -1);
    expect(mazoDe(casa, data, 'perro').some((e) => e.carta === 'lanzar_polvo')).toBe(false);
    // Los mazos de otras mascotas no cambian.
    expect(mazoDe(casa, data, 'hamster')).toEqual(data.mascotas.find((m) => m.id === 'hamster')!.mazo);
    restaurarMazo(casa, 'perro');
    expect(mazoDe(casa, data, 'perro')).toEqual(data.mascotas.find((m) => m.id === 'perro')!.mazo);
  });

  it('la expedición sale con el mazo de la casa y el combate lo usa', () => {
    const casa = crearCasa(data, 'perro', 0);
    cambiarCopias(casa, data, 'perro', 'ladrido', -1);
    cambiarCopias(casa, data, 'perro', 'golpe', 1);
    const exp = crearExpedicion(data, 'el_parque', 'perro', 9, mazoDe(casa, data, 'perro'));
    entrar(exp, nodo(exp, 'c1'));
    const { combate } = Combate.iniciar(data, empezarCombate(exp));
    const todas = [...combate.mazo.mano, ...combate.mazo.robo, ...combate.mazo.agotadas];
    expect(todas.filter((c) => c === 'golpe')).toHaveLength(4);
    expect(todas.filter((c) => c === 'ladrido')).toHaveLength(2);
    // Y se conserva al guardar y continuar.
    expect(desdeGuardado(data, JSON.parse(JSON.stringify(aGuardado(exp))))!.mazo).toEqual(exp.mazo);
  });

  it('cobrar una expedición pasa dinero y objetos una sola vez', () => {
    const casa = crearCasa(data, 'perro', 0);
    const exp = crearExpedicion(data, 'el_parque', 'perro', 9);
    exp.dinero = 50;
    exp.objetos = ['recuerdo_parque'];
    expect(() => cobrarExpedicion(casa, data, exp)).toThrow(); // aún no terminó
    exp.resultado = 'vuelta';
    expect(cobrarExpedicion(casa, data, exp)).toBe(true);
    expect(cobrarExpedicion(casa, data, exp)).toBe(false);
    expect(casa).toMatchObject({ dinero: 50, objetos: ['recuerdo_parque'], ultimaExpedicion: 9 });
  });

  it('derrota: la casa recibe lo que queda tras perder el 75 % y ningún objeto', () => {
    const casa = crearCasa(data, 'perro', 0);
    const exp = crearExpedicion(data, 'el_parque', 'perro', 9);
    entrar(exp, nodo(exp, 'c1'));
    exp.dinero = 40;
    exp.objetos = ['recuerdo_parque'];
    terminarCombate(exp, data, 'derrota', 0);
    cobrarExpedicion(casa, data, exp);
    expect(casa).toMatchObject({ dinero: 10, objetos: [] });
  });
});

describe('guardado de la casa', () => {
  it('vuelve igual, y si /data cambió descarta solo lo que ya no existe', () => {
    const casa = crearCasa(data, 'gato', 0);
    cambiarCopias(casa, data, 'gato', 'bufido', -1);
    casa.dinero = 33;
    const g = JSON.parse(JSON.stringify(aGuardadoCasa(casa)));
    expect(g.version).toBe(2);
    expect(desdeGuardadoCasa(data, g)).toEqual(casa);
    const roto = { ...g, mascotaActiva: 'dragon', desbloqueadas: [...g.desbloqueadas, 'dragon'], mazos: { gato: [{ carta: 'no_existe', copias: 1 }] } };
    expect(desdeGuardadoCasa(data, roto)).toMatchObject({ mascotaActiva: 'perro', desbloqueadas: ['perro', 'hamster', 'gato'], mazos: {}, dinero: 33 });
    expect(desdeGuardadoCasa(data, { ...g, version: 9 })).toBeNull();
    expect(desdeGuardadoCasa(data, 'basura')).toBeNull();
  });

  it('casa y expedición van en claves distintas', () => {
    const casa = crearCasa(data, 'perro', 0);
    guardarCasa(casa);
    guardarExpedicion(crearExpedicion(data, 'el_parque', 'perro', 9));
    expect([...almacen.datos.keys()].sort()).toEqual(['casa', 'expedicion']);
  });

  it('terminar la expedición cobra y la borra; si el juego se cierra a mitad no duplica ni pierde nada', () => {
    const casa = crearCasa(data, 'perro', 0);
    guardarCasa(casa);
    const exp = crearExpedicion(data, 'el_parque', 'perro', 9);
    exp.dinero = 50;
    exp.pendiente = 'progresion';
    volverACasa(exp);

    // Cierre justo después de cobrar en casa, antes de borrar la expedición (se simula guardando la casa a mano).
    const copia = structuredClone(casa);
    cobrarExpedicion(copia, data, exp);
    guardarCasa(copia);
    guardarExpedicion(exp);
    // Al volver a abrir: se repite el cierre, que no cobra dos veces.
    const casaLeida = leerCasa(data)!;
    terminarExpedicion(leerExpedicionGuardada(data)!, casaLeida, data);
    expect(leerCasa(data)!.dinero).toBe(50);
    expect(leerExpedicionGuardada(data)).toBeNull();

    // Si no se puede guardar la casa, la expedición no se borra: el cobro se reintentará.
    const exp2 = crearExpedicion(data, 'el_parque', 'perro', 10);
    exp2.dinero = 7;
    exp2.pendiente = 'progresion';
    volverACasa(exp2);
    almacen.fallarAlGuardar = 'casa';
    terminarExpedicion(exp2, leerCasa(data)!, data);
    expect(leerExpedicionGuardada(data)?.resultado).toBe('vuelta');
    almacen.fallarAlGuardar = null;
    terminarExpedicion(leerExpedicionGuardada(data)!, leerCasa(data)!, data);
    expect(leerCasa(data)!.dinero).toBe(57);
    expect(leerExpedicionGuardada(data)).toBeNull();
  });
});
