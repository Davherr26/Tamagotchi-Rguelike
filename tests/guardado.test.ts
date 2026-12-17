import { beforeEach, describe, expect, it } from 'vitest';
import { crearCasa } from '../src/core/casa/casa';
import { guardarCasa } from '../src/core/casa/guardadoCasa';
import { crearExpedicion } from '../src/core/expedicion/expedicion';
import { guardarExpedicion } from '../src/core/expedicion/guardado';
import { borrar, destinoMemoria, escribir, esperarEscrituras, iniciarAlmacen, leer, type Destino } from '../src/core/guardado/almacen';
import {
  borrarRanura, crearRanura, migrarGuardadoAntiguo, ranuraActiva, resumenRanura, sumarTiempo, ultimaRanura, usarRanura,
} from '../src/core/guardado/ranuras';
import { leerAjustes } from '../src/ui/ajustes';
import { realData } from './helpers';

const data = realData();
let dispositivo: ReturnType<typeof destinoMemoria>;

beforeEach(async () => {
  dispositivo = destinoMemoria();
  await iniciarAlmacen(dispositivo);
});

/** Partida en la ranura n: casa del perro y, si se pide, una expedición en curso. */
function partida(n: number, conExpedicion = false) {
  crearRanura(n, 1000);
  guardarCasa(crearCasa(data, 'perro', 0));
  if (conExpedicion) guardarExpedicion(crearExpedicion(data, 'el_parque', 'perro', 3));
}

describe('almacén', () => {
  it('las escrituras llegan al dispositivo en el orden en que se hicieron', async () => {
    const orden: string[] = [];
    const lento: Destino = {
      leerTodo: async () => ({}),
      escribir: async (k) => { await new Promise((r) => setTimeout(r, k === 'a' ? 20 : 0)); orden.push(`+${k}`); },
      borrar: async (k) => { orden.push(`-${k}`); },
    };
    await iniciarAlmacen(lento);
    escribir('a', '1');
    escribir('b', '2');
    borrar('a');
    expect(leer('a')).toBeNull(); // la lectura es inmediata
    await esperarEscrituras();
    expect(orden).toEqual(['+a', '+b', '-a']);
  });

  it('tras un fallo de escritura no borra nada en el dispositivo (para no perder lo no guardado)', async () => {
    const d = destinoMemoria({ x: 'viejo' });
    await iniciarAlmacen({ ...d, escribir: async () => { throw new Error('lleno'); } });
    escribir('y', '1');
    borrar('x');
    expect(await esperarEscrituras()).toBe(1);
    expect(d.datos).toEqual({ x: 'viejo' });
  });
});

describe('ranuras', () => {
  it('vacía, con partida (mascota, expediciones, zona, tiempo, fecha) y borrar', async () => {
    expect(resumenRanura(data, 2)).toEqual({ estado: 'vacia' });
    partida(2, true);
    sumarTiempo(90_000);
    expect(resumenRanura(data, 2)).toMatchObject({ estado: 'ok', mascota: 'perro', expediciones: 0, zona: 'el_parque', enExpedicion: true, tiempoJugado: 90_000 });
    expect(ultimaRanura()).toBe(2);
    borrarRanura(2);
    expect(resumenRanura(data, 2)).toEqual({ estado: 'vacia' });
    expect(ultimaRanura()).toBeNull();
    expect(ranuraActiva()).toBeNull();
    await esperarEscrituras();
    expect(dispositivo.datos).toEqual({});
  });

  it('cada ranura guarda su propia partida', () => {
    partida(1);
    partida(3, true);
    expect(resumenRanura(data, 1)).toMatchObject({ estado: 'ok', enExpedicion: false, zona: null });
    expect(resumenRanura(data, 3)).toMatchObject({ estado: 'ok', enExpedicion: true });
    expect(resumenRanura(data, 2)).toEqual({ estado: 'vacia' });
  });

  it('un guardado dañado marca la ranura sin romper nada', () => {
    partida(1, true);
    escribir('r1.expedicion', '{ esto no es json');
    expect(resumenRanura(data, 1)).toEqual({ estado: 'danada' });
    partida(2);
    escribir('r2.casa', JSON.stringify({ version: 3, mascotaActiva: 'dragon' }));
    expect(resumenRanura(data, 2)).toEqual({ estado: 'danada' });
    partida(3);
    borrar('r3.meta');
    expect(resumenRanura(data, 3)).toEqual({ estado: 'danada' });
    borrarRanura(3);
    expect(resumenRanura(data, 3)).toEqual({ estado: 'vacia' });
  });

  it('migra el guardado de antes de las ranuras a la ranura 1 y borra el antiguo', async () => {
    const casa = JSON.stringify({ version: 2, mascotaActiva: 'gato', desbloqueadas: ['perro', 'hamster', 'gato'], mazos: {}, dinero: 12, objetos: [], ultimaExpedicion: null, tutorialHecho: false });
    // Así lo ve el almacén al leer el localStorage de antes (destinoLocalStorage).
    await iniciarAlmacen(destinoMemoria({ 'antiguo.casa': casa, 'antiguo.ajustes': '{"velocidad":"rapida"}' }));
    migrarGuardadoAntiguo(5);
    expect(resumenRanura(data, 1)).toMatchObject({ estado: 'ok', mascota: 'gato' });
    expect(ultimaRanura()).toBe(1);
    expect(leerAjustes().velocidad).toBe('rapida');
    expect(leer('antiguo.casa')).toBeNull();
    expect(leer('antiguo.ajustes')).toBeNull();
  });

  it('si la ranura 1 ya está ocupada, el guardado antiguo no la pisa', async () => {
    await iniciarAlmacen(destinoMemoria({ 'antiguo.casa': '{"version":2}' }));
    partida(1);
    migrarGuardadoAntiguo();
    expect(leer('antiguo.casa')).toBe('{"version":2}');
    expect(resumenRanura(data, 1)).toMatchObject({ estado: 'ok', mascota: 'perro' });
  });

  it('usar una ranura la recuerda como última', () => {
    partida(1);
    partida(2);
    usarRanura(1);
    expect(ultimaRanura()).toBe(1);
  });
});

describe('ajustes', () => {
  it('se guardan aparte y un valor roto vuelve a su valor por defecto sin perder los demás', () => {
    partida(1);
    escribir('ajustes', JSON.stringify({ velocidad: 'rapida', volumenMusica: 500, idioma: 'en', reducirAnimaciones: 'quizá' }));
    expect(leerAjustes()).toEqual({ velocidad: 'rapida', volumenMusica: 80, volumenEfectos: 80, idioma: 'en', reducirAnimaciones: false });
    escribir('ajustes', 'basura');
    expect(leerAjustes().velocidad).toBe('normal');
    expect(resumenRanura(data, 1).estado).toBe('ok');
  });
});
