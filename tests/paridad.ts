/**
 * Combates de referencia para comprobar que el motor de Unity (C#) da exactamente lo mismo que este.
 * Un jugador automático simple juega cada combate; se guardan los eventos de cada paso y el estado final.
 * Regenerar con `npm run paridad` cada vez que cambie el motor o /data (una prueba avisa si quedó viejo).
 */
import { BLOQUEO, Combate, type Evento } from '../src/core/combat/combat';
import { Rng } from '../src/core/rng';
import {
  abrirTesoro, crearExpedicion, elegirOpcion, empezarCombate, entrar, nodosDisponibles, salirTienda, terminarCombate, volverACasa,
} from '../src/core/expedicion/expedicion';
import type { GameData } from '../src/data/schemas';
import type { Expedicion } from '../src/core/expedicion/expedicion';
import {
  cambiarCopias, cambiarMascota, cartasDisponibles, cobrarExpedicion, crearCasa, cuidadoActivo, mascotasIniciales, mazoDe, motivoCopias,
  puedeSalir, restaurarMazo, salidaDeCasa,
} from '../src/core/casa/casa';
import { cuidar } from '../src/core/casa/cuidados';

export const ARCHIVO_PARIDAD = 'tests/paridad/combates.json';
export const ARCHIVO_EXPEDICIONES = 'tests/paridad/expediciones.json';
export const ARCHIVO_CASA = 'tests/paridad/casa.json';

interface Escenario {
  mascota: string;
  enemigos: string[];
  semilla: number;
  campeones: boolean;
  condiciones: Record<string, number>;
  estadosMascota: Record<string, number>;
}

/** Juega la primera carta jugable de la mano (máximo 3 seguidas); si no hay, termina el turno. */
export function jugarAutomatico(data: GameData, combate: Combate, maxPasos = 80): Evento[][] {
  const pasos: Evento[][] = [];
  let seguidas = 0;
  for (let paso = 0; paso < maxPasos && !combate.resultado; paso++) {
    const m = combate.mascota;
    const objetivo = combate.combatientes.find((c) => c.bando === 'enemigo' && c.salud > 0);
    const i = combate.mazo.mano.findIndex((id) => {
      const carta = data.cartas.find((c) => c.id === id)!;
      return !m.estados[BLOQUEO[carta.tipo]] && combate.coste(m, id) <= m.concentracion && !combate.invocacionLlena(m, id)
        && (carta.objetivo !== 'enemigo' || objetivo !== undefined);
    });
    if (i !== -1 && seguidas < 3) {
      const ataque = data.cartas.find((c) => c.id === combate.mazo.mano[i])!.tipo === 'ataque';
      pasos.push(combate.jugarCarta(i, objetivo?.id));
      seguidas = ataque ? 0 : seguidas + 1;
    } else {
      pasos.push(combate.terminarTurno());
      seguidas = 0;
    }
  }
  return pasos;
}

export function generarParidad(data: GameData): string {
  const escenarios: Escenario[] = [];
  for (const mascota of data.mascotas) {
    for (const enemigo of data.enemigos) {
      escenarios.push({ mascota: mascota.id, enemigos: [enemigo.id], semilla: 1, campeones: false, condiciones: {}, estadosMascota: {} });
      escenarios.push({
        mascota: mascota.id, enemigos: [enemigo.id], semilla: 2, campeones: true,
        condiciones: { inspirado: 1, saludable: 1, herido: 1 }, estadosMascota: { envenenado: 2 },
      });
    }
  }
  escenarios.push({ mascota: 'perro', enemigos: ['paloma', 'paloma', 'paloma'], semilla: 99, campeones: false, condiciones: {}, estadosMascota: {} });

  const casos = escenarios.map((e) => {
    const { combate, eventos } = Combate.iniciar(data, { ...e, rng: new Rng(e.semilla) });
    const pasos = [eventos, ...jugarAutomatico(data, combate)];
    return { ...e, pasos, final: combate.aGuardado() };
  });
  // Un combate por línea: los cambios se leen mejor en git.
  return `[\n${casos.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`;
}

/** Recorre la expedición con decisiones fijas según el paso; ganar: gana cada combate sin jugarlo. */
export function recorrerExpedicion(data: GameData, exp: Expedicion, ganar: boolean) {
  const semilla = exp.semilla;
  const combates: { resultado: string | null; salud: number }[] = [];
  for (let paso = 0; paso < 60 && !exp.resultado; paso++) {
    if (exp.pendiente === 'combate') {
      const { combate } = Combate.iniciar(data, empezarCombate(exp));
      if (ganar) combate.resultado = 'victoria';
      else jugarAutomatico(data, combate, 400);
      combates.push({ resultado: combate.resultado, salud: combate.mascota.salud });
      if (!combate.resultado) break;
      terminarCombate(exp, data, combate.resultado, combate.mascota.salud);
    } else if (exp.pendiente === 'evento') {
      const evento = data.eventos.find((e) => e.id === exp.mapa.find((n) => n.id === exp.posicion)!.evento)!;
      elegirOpcion(exp, data, paso % evento.opciones.length);
      exp.resultadoEvento = null;
    } else if (exp.pendiente === 'tesoro') abrirTesoro(exp);
    else if (exp.pendiente === 'tienda') salirTienda(exp);
    else if (exp.pendiente === 'progresion') volverACasa(exp);
    else {
      const libres = nodosDisponibles(exp);
      if (!libres.length) break;
      entrar(exp, libres[(paso + semilla) % libres.length]);
    }
  }
  return combates;
}

/**
 * Expediciones de referencia: cada una recorre El Parque eligiendo caminos y opciones según el paso,
 * juega los combates con el jugador automático y guarda el estado final.
 */
export function generarParidadExpediciones(data: GameData): string {
  const casos = [];
  for (const mascota of data.mascotas) {
    // Semilla 4: gana cada combate sin jugarlo, para recorrer el mapa entero.
    for (const semilla of [1, 2, 3, 4]) {
      const condiciones: Record<string, number> = semilla === 3 ? { deprimido: 1, lleno: 1 } : {};
      const exp = crearExpedicion(data, 'el_parque', mascota.id, semilla, undefined, { condiciones, vida: mascota.atributos.vidaMaxima });
      const combates = recorrerExpedicion(data, exp, semilla === 4);
      const { mapa, camino, salud, vidaMaxima, dinero, objetos, estadosPendientes, resultado } = exp;
      casos.push({ mascota: mascota.id, semilla, condiciones, mapa, camino, combates, salud, vidaMaxima, dinero, objetos, estadosPendientes, condicionesFinal: exp.condiciones, resultado, rngCombate: exp.rngCombate.state });
    }
  }
  return `[\n${casos.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`;
}

const HORA = 3600_000;

/**
 * Casas de referencia: pasa el tiempo, cuida, edita el mazo, sale de expedición (con las condiciones que dan
 * las necesidades), la cobra y cambia de mascota. Guarda la casa tras cada paso.
 */
export function generarParidadCasa(data: GameData): string {
  const casos = [];
  for (const mascota of mascotasIniciales(data)) {
    for (const semilla of [1, 2]) {
      let ahora = 1_000_000;
      const casa = crearCasa(data, mascota, ahora);
      const pasos: { accion: string; casa: unknown }[] = [];
      const foto = (accion: string) => pasos.push({ accion, casa: JSON.parse(JSON.stringify(casa)) });
      // Con semilla 2 pasa más tiempo: necesidades bajas, condiciones malas.
      ahora += (semilla === 1 ? 3 : 21) * HORA;
      cuidadoActivo(casa, data, ahora);
      foto('esperar');
      cuidar(casa.cuidados[mascota], data, mascota, 'comer', ahora);
      foto('comer');
      ahora += 1.5 * HORA;
      cuidar(casa.cuidados[mascota], data, mascota, 'jugar', ahora);
      foto('jugar');
      const disponibles = cartasDisponibles(casa, data, mascota);
      const motivos = disponibles.map((c) => [motivoCopias(casa, data, mascota, c, 1), motivoCopias(casa, data, mascota, c, -1)]);
      cambiarCopias(casa, data, mascota, mazoDe(casa, data, mascota)[0].carta, -1);
      const sumar = disponibles.find((c) => !motivoCopias(casa, data, mascota, c, 1));
      if (sumar) cambiarCopias(casa, data, mascota, sumar, 1);
      foto('mazo');
      const puede = puedeSalir(casa, data, ahora);
      const salida = salidaDeCasa(casa, data, semilla, ahora);
      const exp = crearExpedicion(data, 'el_parque', mascota, semilla, mazoDe(casa, data, mascota), salida);
      recorrerExpedicion(data, exp, semilla === 1);
      const cobros = [cobrarExpedicion(casa, data, exp), cobrarExpedicion(casa, data, exp)];
      foto('cobrar');
      restaurarMazo(casa, mascota);
      const otra = casa.desbloqueadas.find((id) => id !== mascota)!;
      ahora += 2 * HORA;
      cambiarMascota(casa, data, otra, ahora);
      foto('cambiar');
      ahora += 4 * HORA;
      cuidadoActivo(casa, data, ahora);
      foto('esperar otra');
      casos.push({ mascota, semilla, motivos, puede, salida, cobros, pasos });
    }
  }
  return `[\n${casos.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`;
}
