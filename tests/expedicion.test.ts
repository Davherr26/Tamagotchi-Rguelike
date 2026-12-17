import { describe, expect, it } from 'vitest';
import { Combate } from '../src/core/combat/combat';
import {
  abrirTesoro, cerrarResultadoEvento, crearExpedicion, elegirOpcion, empezarCombate, entrar, nodo, nodoActual, nodosDisponibles,
  salirTienda, terminarCombate, volverACasa, type Expedicion,
} from '../src/core/expedicion/expedicion';
import { aGuardado, desdeGuardado, VERSION_GUARDADO } from '../src/core/expedicion/guardado';
import { crearMapa } from '../src/core/expedicion/mapa';
import { Rng } from '../src/core/rng';
import { loadGameData } from '../src/data/loader';
import { realData, realFiles } from './helpers';

const data = realData();
const parque = data.recorridos.find((r) => r.id === 'el_parque')!.mapa!;
const eventos = data.eventos.map((e) => e.id);

/** Resuelve lo pendiente en el nodo actual como si se ganara / eligiera la primera opción. */
function resolver(exp: Expedicion) {
  if (exp.pendiente === 'combate') terminarCombate(exp, data, 'victoria', exp.salud);
  else if (exp.pendiente === 'evento') {
    elegirOpcion(exp, data, 0);
    cerrarResultadoEvento(exp);
  }
  else if (exp.pendiente === 'tesoro') abrirTesoro(exp);
  else if (exp.pendiente === 'tienda') salirTienda(exp);
}

/** Recorre la expedición tomando siempre la rama n (0 = la primera de la lista) en cada bifurcación. */
function recorrer(exp: Expedicion, rama: number) {
  while (nodosDisponibles(exp).length) {
    const d = nodosDisponibles(exp);
    entrar(exp, d[Math.min(rama, d.length - 1)]);
    if (exp.pendiente !== 'progresion') resolver(exp);
  }
}

describe('mapa fijo', () => {
  it('la forma es siempre la misma; el contenido cambia con la semilla pero no de sitio', () => {
    const a = crearMapa(parque, eventos, new Rng(1));
    const b = crearMapa(parque, eventos, new Rng(2));
    const forma = (m: typeof a) => m.map(({ id, tipo, x, y, siguientes }) => ({ id, tipo, x, y, siguientes }));
    expect(forma(a)).toEqual(forma(b));
    expect(crearMapa(parque, eventos, new Rng(1))).toEqual(a);
    const contenidos = Array.from({ length: 10 }, (_, s) => JSON.stringify(crearMapa(parque, eventos, new Rng(s))));
    expect(new Set(contenidos).size).toBeGreaterThan(1);
  });

  it('cada nodo tiene el contenido de su tipo', () => {
    for (const n of crearMapa(parque, eventos, new Rng(3))) {
      if (['combate', 'combate_dificil', 'miniboss', 'jefe'].includes(n.tipo)) expect(n.enemigos.length).toBeGreaterThan(0);
      else expect(n.enemigos).toEqual([]);
      if (n.tipo === 'combate_dificil') expect(n.campeones).toBe(true);
      if (n.tipo === 'evento') expect(eventos).toContain(n.evento);
      if (n.tipo === 'tesoro') expect(n.dinero).toBeGreaterThanOrEqual(parque.tesoros.tesoro!.min);
    }
  });

  it('El Parque: tras el miniboss hay dos rutas que se juntan en la tienda, y luego jefe y progresión', () => {
    const mb = parque.nodos.find((n) => n.tipo === 'miniboss')!;
    expect(mb.siguientes).toHaveLength(2);
    const llegan = parque.nodos.filter((n) => n.siguientes.includes('tienda'));
    expect(llegan).toHaveLength(2);
    expect(parque.nodos.find((n) => n.id === 'tienda')!.siguientes).toEqual(['jefe']);
    expect(parque.nodos.find((n) => n.id === 'jefe')!.siguientes).toEqual(['progresion']);
  });

  it('el cargador rechaza mapas rotos', () => {
    const romper = (cambio: (nodos: { id: string; x: number; siguientes: string[] }[]) => void) => {
      const files = realFiles();
      const rec = JSON.parse(files['recorridos.json']);
      cambio(rec.find((r: { id: string }) => r.id === 'el_parque').mapa.nodos);
      files['recorridos.json'] = JSON.stringify(rec);
      const r = loadGameData(files);
      return r.ok ? [] : r.errors;
    };
    expect(romper((n) => { n[0].siguientes = ['nada']; }).join()).toContain('no existe');
    expect(romper((n) => { n.find((x) => x.id === 'c2')!.siguientes = ['c1']; }).join()).toContain('más a la derecha');
    expect(romper((n) => { n.find((x) => x.id === 'mb')!.siguientes = ['n1']; }).join()).toContain('no se puede llegar');
    expect(romper((n) => { (n.find((x) => x.id === 'd5') as { tipo?: string }).tipo = 'tesoro_zona'; }).join()).toContain('solo puede haber un Tesoro de zona');
  });
});

describe('expedición', () => {
  it('empieza en casa y solo se avanza por caminos unidos, resolviendo cada nodo', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 5);
    expect(nodoActual(exp).tipo).toBe('casa');
    expect(nodosDisponibles(exp).map((n) => n.id)).toEqual(['c1']);
    expect(() => entrar(exp, nodo(exp, 'e1'))).toThrow();
    entrar(exp, nodo(exp, 'c1'));
    expect(exp.pendiente).toBe('combate');
    expect(nodosDisponibles(exp)).toEqual([]);
    terminarCombate(exp, data, 'victoria', 30);
    expect(nodosDisponibles(exp).map((n) => n.id)).toEqual(['e1']);
  });

  for (const [rama, nombre] of [[0, 'normal'], [1, 'difícil']] as const) {
    it(`ruta ${nombre}: se llega a la progresión y volver a casa conserva el dinero`, () => {
      const exp = crearExpedicion(data, 'el_parque', 'perro', 5);
      recorrer(exp, rama);
      expect(exp.camino).toContain(rama === 0 ? 'n4' : 'd5');
      expect(exp.camino).not.toContain(rama === 0 ? 'd1' : 'n1');
      expect(exp.pendiente).toBe('progresion');
      const dinero = exp.dinero;
      expect(dinero).toBeGreaterThan(0);
      volverACasa(exp);
      expect(exp).toMatchObject({ resultado: 'vuelta', dinero });
      // El Tesoro de zona está en la ruta difícil y da el objeto especial de la zona.
      expect(exp.objetos).toEqual(rama === 0 ? [] : [parque.tesoroZona!.objeto]);
    });
  }

  it('tesoro: suma su dinero una sola vez', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 5);
    exp.posicion = 'c2';
    entrar(exp, nodo(exp, 't1'));
    abrirTesoro(exp);
    expect(exp.dinero).toBe(nodo(exp, 't1').dinero);
    expect(() => abrirTesoro(exp)).toThrow();
  });

  it('combate: conserva la vida, gasta los estados pendientes y los campeones tienen más vida', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 5);
    exp.posicion = 'd2';
    exp.camino.push('mb', 'd1', 'd2', 'd3');
    exp.posicion = 'd3';
    entrar(exp, nodo(exp, 'd4'));
    exp.estadosPendientes = { potenciado: 2 };
    exp.salud = 30;
    const opts = empezarCombate(exp);
    expect(exp.estadosPendientes).toEqual({});
    const { combate } = Combate.iniciar(data, opts);
    expect(combate.mascota.estados.potenciado).toBe(2);
    const enemigo = combate.combatientes.find((c) => c.bando === 'enemigo')!;
    const base = data.enemigos.find((e) => e.id === enemigo.defId)!.atributos.vidaMaxima;
    expect(enemigo.vidaMaxima).toBe(Math.round(base * (1 + data.balance.campeon.vida / 100)));
    expect(enemigo.campeon).toBe(true);
  });

  it('el Tesoro de zona es uno solo, está en la ruta difícil y su objeto es especial de zona', () => {
    const zonas = parque.nodos.filter((n) => n.tipo === 'tesoro_zona');
    expect(zonas.map((n) => n.y)).toEqual([2]);
    expect(data.objetos.find((o) => o.id === parque.tesoroZona!.objeto)!.especialDeZona).toBe(true);
  });

  it('cada combate es contra un solo enemigo y sale según su peso (jefe: Abeja reina 70 %, Mapache 30 %)', () => {
    const veces: Record<string, number> = {};
    for (let semilla = 0; semilla < 2000; semilla++) {
      const jefe = crearExpedicion(data, 'el_parque', 'perro', semilla).mapa.find((n) => n.tipo === 'jefe')!;
      expect(jefe.enemigos).toHaveLength(1);
      veces[jefe.enemigos[0]] = (veces[jefe.enemigos[0]] ?? 0) + 1;
    }
    expect(Object.keys(veces).sort()).toEqual(['abeja_reina', 'mapache']);
    expect(veces.abeja_reina / 2000).toBeCloseTo(0.7, 1);
  });

  it(`derrota: pierde el ${data.balance.perdidaDineroDerrota} % del dinero y termina`, () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 5);
    entrar(exp, nodo(exp, 'c1'));
    exp.dinero = 40;
    exp.objetos = ['recuerdo_parque'];
    terminarCombate(exp, data, 'derrota', 0);
    expect(exp.dinero).toBe(10);
    expect(exp.objetos).toEqual([]);
    expect(exp.resultado).toBe('derrota');
    expect(nodosDisponibles(exp)).toEqual([]);
  });

  it('eventos: curar con tope, perder vida sin bajar de 1, y estados para el próximo combate', () => {
    const d = structuredClone(data);
    d.eventos.splice(0, d.eventos.length, {
      id: 'prueba', rutas: ['el_parque'], nombre: { es: 'Prueba' }, texto: { es: '' },
      opciones: [
        { texto: { es: 'curar' }, efectos: [{ tipo: 'curar', porcentaje: 50 }] },
        { texto: { es: 'dolor' }, efectos: [{ tipo: 'perderVida', cantidad: 100 }, { tipo: 'estado', estado: 'envenenado', cantidad: 2 }] },
      ],
    });
    const exp = crearExpedicion(d, 'el_parque', 'perro', 5);
    exp.posicion = 'c1';
    entrar(exp, nodo(exp, 'e1'));
    exp.salud = 10;
    elegirOpcion(exp, d, 0);
    expect(exp.salud).toBe(38);
    exp.pendiente = 'evento';
    elegirOpcion(exp, d, 1);
    exp.pendiente = 'evento';
    elegirOpcion(exp, d, 1);
    expect(exp.salud).toBe(1);
    expect(exp.estadosPendientes).toEqual({ envenenado: 4 });
  });
});

describe('guardado de la expedición', () => {
  function aMedias() {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 77);
    entrar(exp, nodo(exp, 'c1'));
    Combate.iniciar(data, empezarCombate(exp)); // gasta azar de combate
    terminarCombate(exp, data, 'victoria', 29);
    entrar(exp, nodo(exp, 'e1'));
    exp.estadosPendientes = { potenciado: 2 };
    exp.objetos = ['recuerdo_parque'];
    return exp;
  }

  it('lleva versión y vuelve igual: mapa, posición, mascotas, dinero, objetos y azar de combate', () => {
    const exp = aMedias();
    const g = JSON.parse(JSON.stringify(aGuardado(exp)));
    expect(g.version).toBe(VERSION_GUARDADO);
    expect(g).toMatchObject({ semilla: 77, zona: 'el_parque', nodoActual: 'e1', visitados: ['casa', 'c1', 'e1'], pendiente: 'evento' });
    expect(g.mascotas).toEqual([{ id: 'perro', salud: 29, estadosPendientes: { potenciado: 2 } }]);
    const vuelta = desdeGuardado(data, g)!;
    expect(vuelta.mapa).toEqual(exp.mapa);
    const { rngCombate: a, ...resto } = vuelta;
    const { rngCombate: b, ...original } = exp;
    expect(resto).toEqual(original);
    expect(a.next()).toBe(b.next());
  });

  it('descarta guardados rotos, de otra versión o que ya no encajan con /data', () => {
    const g = aGuardado(aMedias());
    expect(desdeGuardado(data, { ...g, version: 99 })).toBeNull();
    expect(desdeGuardado(data, { ...g, nodoActual: 'no_existe' })).toBeNull();
    expect(desdeGuardado(data, { ...g, zona: 'no_existe' })).toBeNull();
    expect(desdeGuardado(data, { ...g, objetos: ['no_existe'] })).toBeNull();
    expect(desdeGuardado(data, 'basura')).toBeNull();
    expect(desdeGuardado(data, null)).toBeNull();
  });
});

describe('combate guardado', () => {
  /** Juega la primera carta posible contra el primer enemigo vivo; si no hay, termina el turno. */
  function jugarAlgo(c: Combate) {
    const enemigo = c.combatientes.find((x) => x.bando === 'enemigo' && x.salud > 0)!;
    for (let i = 0; i < c.mazo.mano.length; i++) {
      try {
        return c.jugarCarta(i, enemigo.id);
      } catch {
        // esa carta no se puede jugar ahora
      }
    }
    return c.terminarTurno();
  }

  /** Guarda la expedición con el combate y la lee de nuevo, como al cerrar y abrir el juego. */
  function cerrarYAbrir(exp: Expedicion, c: Combate) {
    exp.combate = c.aGuardado();
    const vuelta = desdeGuardado(data, JSON.parse(JSON.stringify(aGuardado(exp))))!;
    return { vuelta, combate: Combate.restaurar(data, vuelta.combate!, vuelta.rngCombate) };
  }

  it('cerrar tras cualquier acción y volver sigue exactamente igual, azar incluido', () => {
    for (const semilla of [1, 2, 3]) {
      const exp = crearExpedicion(data, 'el_parque', 'gato', semilla);
      entrar(exp, nodo(exp, 'c1'));
      const original = Combate.iniciar(data, empezarCombate(exp)).combate;
      // Se cierra y abre a mitad de cada turno; el original sigue sin cerrar.
      let { vuelta, combate: copia } = cerrarYAbrir(exp, original);
      for (let i = 0; i < 400 && !original.resultado; i++) {
        const a = jugarAlgo(original);
        const b = jugarAlgo(copia);
        expect(b).toEqual(a);
        ({ vuelta, combate: copia } = cerrarYAbrir(vuelta, copia));
      }
      expect(original.resultado).not.toBeNull();
      expect(copia.aGuardado()).toEqual(original.aGuardado());
    }
  });

  it('un combate con invocaciones en mesa se guarda y sigue igual', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 7);
    entrar(exp, nodo(exp, 'c1'));
    const original = Combate.iniciar(data, { ...empezarCombate(exp), enemigos: ['abeja_reina'] }).combate;
    jugarAlgo(original);
    expect(original.invocaciones('enemigo').length).toBeGreaterThan(0);
    let { vuelta, combate: copia } = cerrarYAbrir(exp, original);
    expect(vuelta).not.toBeNull();
    for (let i = 0; i < 400 && !original.resultado; i++) {
      expect(jugarAlgo(copia)).toEqual(jugarAlgo(original));
      ({ vuelta, combate: copia } = cerrarYAbrir(vuelta, copia));
    }
    expect(copia.aGuardado()).toEqual(original.aGuardado());
  });

  it('se guarda al empezar (con los estados pendientes ya gastados) y se borra al terminar', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 4);
    entrar(exp, nodo(exp, 'c1'));
    exp.estadosPendientes = { potenciado: 2 };
    const { combate } = Combate.iniciar(data, empezarCombate(exp));
    const { vuelta } = cerrarYAbrir(exp, combate);
    expect(vuelta.estadosPendientes).toEqual({});
    expect(vuelta.combate!.combatientes[0].estados.potenciado).toBe(2);
    terminarCombate(exp, data, 'victoria', 30);
    expect(exp.combate).toBeNull();
  });

  it('un combate guardado que no encaja con /data o con el nodo marca el guardado como dañado', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 4);
    entrar(exp, nodo(exp, 'c1'));
    exp.combate = Combate.iniciar(data, empezarCombate(exp)).combate.aGuardado();
    const g = JSON.parse(JSON.stringify(aGuardado(exp)));
    expect(desdeGuardado(data, g)).not.toBeNull();
    expect(desdeGuardado(data, { ...g, combate: { ...g.combate, mazo: { ...g.combate.mazo, mano: ['no_existe'] } } })).toBeNull();
    expect(desdeGuardado(data, { ...g, pendiente: null })).toBeNull();
    expect(desdeGuardado(data, { ...g, combate: { ...g.combate, combatientes: 'basura' } })).toBeNull();
  });

  it('el resultado de un evento ya está aplicado y guardado: cerrar ahí no lo deshace', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 5);
    exp.posicion = 'c1';
    entrar(exp, nodo(exp, 'e1'));
    nodo(exp, 'e1').evento = 'charco_lodo';
    elegirOpcion(exp, data, 1);
    expect(nodosDisponibles(exp)).toEqual([]); // hay que pulsar Seguir
    const vuelta = desdeGuardado(data, JSON.parse(JSON.stringify(aGuardado(exp))))!;
    expect([vuelta.salud, vuelta.resultadoEvento]).toEqual([exp.salud, 1]);
    cerrarResultadoEvento(vuelta);
    expect(nodosDisponibles(vuelta).length).toBeGreaterThan(0);
  });

  it('los guardados antiguos (con campos del anti trampas) se migran sin combate', () => {
    const exp = crearExpedicion(data, 'el_parque', 'perro', 5);
    const { combate: _c, guinoMostrado: _g, ...resto } = aGuardado(exp);
    const v4 = { ...resto, version: 4, salidas: 3, combateEmpezado: true };
    const vuelta = desdeGuardado(data, v4)!;
    expect(vuelta).toMatchObject({ combate: null, guinoMostrado: false });
    expect(aGuardado(vuelta).version).toBe(VERSION_GUARDADO);
  });
});
