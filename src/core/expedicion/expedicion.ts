/**
 * Estado de una expedición: mapa, posición, vida y dinero de la mascota, y estados pendientes de eventos.
 * Lógica pura: la escena del mapa y la de combate solo la leen y le avisan de lo que pasa.
 */
import type { GameData } from '../../data/schemas';
import type { OpcionesCombate } from '../combat/combat';
import { vidaMaximaCon, type Condiciones } from '../casa/cuidados';
import { crearFlujos, type Rng } from '../rng';
import { crearMapa, esCombate, esTesoro, type Nodo } from './mapa';

/** Lo que hay que resolver en el nodo actual antes de seguir. */
export type Pendiente = 'combate' | 'evento' | 'tesoro' | 'tienda' | 'progresion';

export interface Expedicion {
  ruta: string;
  semilla: number;
  mascota: string;
  /** Mazo con el que salió de casa. */
  mazo: { carta: string; copias: number }[];
  mapa: Nodo[];
  /** Id del nodo actual; empieza en la casa. */
  posicion: string;
  /** Ids de los nodos recorridos, en orden. */
  camino: string[];
  pendiente: Pendiente | null;
  salud: number;
  vidaMaxima: number;
  /** Condiciones con las que salió de casa (y Herido si lo ganó aquí). */
  condiciones: Condiciones;
  /** Dinero ganado en esta expedición. */
  dinero: number;
  /** Objetos conseguidos en esta expedición (se pierden si la derrotan). */
  objetos: string[];
  /** Estados de eventos que se aplicarán al empezar el próximo combate. */
  estadosPendientes: Record<string, number>;
  /** Veces que salió del juego en mitad de un combate empezado o de un resultado de evento negativo. */
  salidas: number;
  /** El jugador ya hizo alguna acción en el combate actual: salir ahora cuenta como salida. */
  combateEmpezado: boolean;
  /** Opción elegida en el evento actual, cuyo resultado se está mostrando (hasta pulsar Seguir). */
  resultadoEvento: number | null;
  /** vuelta: volvió a casa conservando lo ganado. */
  resultado: 'vuelta' | 'derrota' | null;
  /** Flujo de azar de los combates; sigue de un combate al siguiente. */
  rngCombate: Rng;
}

/** salida: condiciones y vida con las que sale de casa (por defecto, ninguna y vida llena). */
export function crearExpedicion(
  data: GameData, ruta: string, mascota: string, semilla: number,
  mazo?: { carta: string; copias: number }[], salida?: { condiciones: Condiciones; vida: number },
): Expedicion {
  const r = data.recorridos.find((x) => x.id === ruta);
  if (!r?.mapa) throw new Error(`La ruta "${ruta}" no existe o no tiene mapa`);
  const def = data.mascotas.find((m) => m.id === mascota);
  if (!def) throw new Error(`La mascota "${mascota}" no existe`);
  const flujos = crearFlujos(semilla);
  const eventos = data.eventos.filter((e) => e.rutas.includes(ruta)).map((e) => e.id);
  const mapa = crearMapa(r.mapa, eventos, flujos.mapa);
  const casa = mapa.find((n) => n.tipo === 'casa')!.id;
  const base = def.atributos.vidaMaxima;
  const condiciones = { ...salida?.condiciones };
  const vidaMaxima = vidaMaximaCon(data, base, condiciones);
  return {
    ruta, semilla, mascota, mapa,
    mazo: (mazo ?? def.mazo).map((e) => ({ carta: e.carta, copias: e.copias })),
    posicion: casa,
    camino: [casa],
    pendiente: null,
    // La vida de casa se pasa en proporción: con Lleno, una mascota sana sale con la vida (mayor) llena.
    salud: Math.min(vidaMaxima, Math.round(((salida?.vida ?? base) / base) * vidaMaxima)),
    vidaMaxima,
    condiciones,
    dinero: 0,
    objetos: [],
    estadosPendientes: {},
    salidas: 0,
    combateEmpezado: false,
    resultadoEvento: null,
    resultado: null,
    rngCombate: flujos.combate,
  };
}

export const nodo = (exp: Expedicion, id: string) => exp.mapa.find((n) => n.id === id)!;
export const nodoActual = (exp: Expedicion) => nodo(exp, exp.posicion);

/** Nodos a los que se puede ir ahora: los unidos al actual, si no queda nada por resolver. */
export function nodosDisponibles(exp: Expedicion): Nodo[] {
  if (exp.resultado || exp.pendiente || exp.resultadoEvento !== null) return [];
  return nodoActual(exp).siguientes.map((id) => nodo(exp, id));
}

export function entrar(exp: Expedicion, destino: Nodo) {
  if (!nodosDisponibles(exp).includes(destino)) throw new Error('No se puede ir a ese nodo');
  exp.posicion = destino.id;
  exp.camino.push(destino.id);
  const t = destino.tipo;
  exp.pendiente = esCombate(t) ? 'combate' : esTesoro(t) ? 'tesoro' : t === 'evento' || t === 'tienda' || t === 'progresion' ? t : null;
}

/** Opciones para el combate del nodo actual; los estados pendientes se gastan aquí. */
export function empezarCombate(exp: Expedicion): OpcionesCombate {
  const n = nodoActual(exp);
  if (!esCombate(n.tipo)) throw new Error('El nodo actual no es un combate');
  const estadosMascota = exp.estadosPendientes;
  exp.estadosPendientes = {};
  return { mascota: exp.mascota, mazo: exp.mazo, enemigos: n.enemigos, campeones: n.campeones, saludMascota: exp.salud, vidaMaximaMascota: exp.vidaMaxima, condiciones: exp.condiciones, estadosMascota, rng: exp.rngCombate };
}

/** Tras el combate: con victoria cobra y sigue; con derrota pierde parte del dinero y termina. */
export function terminarCombate(exp: Expedicion, data: GameData, resultado: 'victoria' | 'derrota', salud: number) {
  exp.salud = salud;
  exp.pendiente = null;
  exp.combateEmpezado = false;
  if (resultado === 'victoria') exp.dinero += nodoActual(exp).dinero;
  else {
    exp.dinero = Math.round(exp.dinero * (1 - data.balance.perdidaDineroDerrota / 100));
    exp.objetos = [];
    exp.resultado = 'derrota';
    const t = nodoActual(exp).tipo;
    if (t === 'miniboss' || t === 'jefe') {
      const max = data.cuidados.condiciones.find((c) => c.id === 'herido')!.maxNiveles;
      exp.condiciones.herido = Math.min(max, (exp.condiciones.herido ?? 0) + 1);
    }
  }
}

/** Aplica la opción elegida en el evento del nodo actual. */
export function elegirOpcion(exp: Expedicion, data: GameData, indice: number) {
  const evento = data.eventos.find((e) => e.id === nodoActual(exp).evento);
  const opcion = evento?.opciones[indice];
  if (exp.pendiente !== 'evento' || !opcion) throw new Error('No hay esa opción en el evento actual');
  exp.pendiente = null;
  exp.resultadoEvento = indice;
  // Deprimido (y similares): más vida perdida y menos curación en los eventos.
  let perdidas = 0;
  let curaciones = 0;
  for (const id of Object.keys(exp.condiciones)) {
    const ev = data.cuidados.condiciones.find((c) => c.id === id)?.eventos;
    perdidas += ev?.perdidas ?? 0;
    curaciones += ev?.curaciones ?? 0;
  }
  for (const ef of opcion.efectos) {
    if (ef.tipo === 'curar') {
      const cura = Math.round(((exp.vidaMaxima * ef.porcentaje) / 100) * Math.max(0, 1 - curaciones / 100));
      exp.salud = Math.min(exp.vidaMaxima, exp.salud + cura);
    } else if (ef.tipo === 'perderVida') exp.salud = Math.max(1, exp.salud - Math.round(ef.cantidad * (1 + perdidas / 100)));
    else exp.estadosPendientes[ef.estado] = (exp.estadosPendientes[ef.estado] ?? 0) + ef.cantidad;
  }
}

/** Abre el tesoro del nodo actual. shortcut: los tesoros normales dan dinero; cuando existan los objetos (hito 9), darán un objeto. */
export function abrirTesoro(exp: Expedicion) {
  if (exp.pendiente !== 'tesoro') throw new Error('El nodo actual no es un tesoro');
  const n = nodoActual(exp);
  exp.dinero += n.dinero;
  if (n.objeto) exp.objetos.push(n.objeto);
  exp.pendiente = null;
}

/** Sale de la tienda. shortcut: la tienda aún no vende nada; llega con los objetos (hito 9). */
export function salirTienda(exp: Expedicion) {
  if (exp.pendiente !== 'tienda') throw new Error('El nodo actual no es una tienda');
  exp.pendiente = null;
}

/** En la progresión: vuelve a casa conservando lo ganado. Seguir a otra zona llegará cuando haya más zonas. */
export function volverACasa(exp: Expedicion) {
  if (exp.pendiente !== 'progresion') throw new Error('El nodo actual no es la progresión');
  exp.pendiente = null;
  exp.resultado = 'vuelta';
}

/** Cierra la pantalla de resultado del evento (los efectos ya se aplicaron al elegir). */
export function cerrarResultadoEvento(exp: Expedicion) {
  exp.resultadoEvento = null;
}

/** El jugador hizo su primera acción en el combate actual. */
export function marcarCombateEmpezado(exp: Expedicion) {
  exp.combateEmpezado = true;
}

/** Una opción es negativa si quita vida o da un estado negativo. */
export function opcionNegativa(data: GameData, evento: string | undefined, indice: number): boolean {
  const opcion = data.eventos.find((e) => e.id === evento)?.opciones[indice];
  return !!opcion?.efectos.some((ef) => ef.tipo === 'perderVida' || (ef.tipo === 'estado' && data.estados.find((s) => s.id === ef.estado)?.tipo === 'negativo'));
}

/**
 * Al continuar una expedición guardada: si se salió en mitad de un combate empezado, o en el resultado
 * de un evento con efecto negativo, cuenta una salida. Devuelve qué se detectó.
 */
export function registrarSalida(exp: Expedicion, data: GameData): 'combate' | 'evento' | null {
  if (exp.resultado) return null;
  let motivo: 'combate' | 'evento' | null = null;
  if (exp.pendiente === 'combate' && exp.combateEmpezado) motivo = 'combate';
  else if (exp.resultadoEvento !== null && opcionNegativa(data, nodoActual(exp).evento, exp.resultadoEvento)) motivo = 'evento';
  if (motivo) exp.salidas++;
  exp.combateEmpezado = false;
  return motivo;
}

/** Nivel de penalización según las salidas (null si no hay ninguna). */
export function penalizacion(exp: Expedicion, data: GameData) {
  const niveles = data.balance.antiTrampas.niveles;
  return exp.salidas ? niveles[Math.min(exp.salidas, niveles.length) - 1] : null;
}
