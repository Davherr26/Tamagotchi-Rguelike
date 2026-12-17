/**
 * La casa: mascota activa, mascotas desbloqueadas, mazos, dinero y objetos entre expediciones.
 * Lógica pura; el guardado está en guardadoCasa.ts.
 */
import type { GameData } from '../../data/schemas';
import type { Expedicion } from '../expedicion/expedicion';
import { crearFlujos } from '../rng';
import { actualizarCuidado, condicionesAlSalir, cuidadoInicial, type Condiciones, type Cuidado } from './cuidados';

export type EntradaMazo = { carta: string; copias: number };

export interface Casa {
  mascotaActiva: string;
  desbloqueadas: string[];
  /** Necesidades, vida y heridas de cada mascota desbloqueada. Solo bajan las de la mascota activa. */
  cuidados: Record<string, Cuidado>;
  /** Solo los mazos editados; el resto usa el original de la mascota. */
  mazos: Record<string, EntradaMazo[]>;
  dinero: number;
  objetos: string[];
  /** Expediciones terminadas (vuelta o derrota). */
  expediciones: number;
  /** Zona más avanzada a la que ha ido (orden de data/recorridos.json); null si nunca salió. */
  zonaMax: string | null;
  /** Semilla de la última expedición cobrada: cobrar dos veces la misma no hace nada. */
  ultimaExpedicion: number | null;
  /** shortcut: el tutorial llega en el hito 11; hasta entonces queda pendiente y se salta. */
  tutorialHecho: boolean;
}

/** Mascotas que se pueden elegir al crear la partida: las desbloqueadas al inicio. */
export const mascotasIniciales = (data: GameData) => data.mascotas.filter((m) => m.desbloqueadaAlInicio).map((m) => m.id);

export function crearCasa(data: GameData, mascota: string, ahora: number): Casa {
  const desbloqueadas = mascotasIniciales(data);
  if (!desbloqueadas.includes(mascota)) throw new Error(`La mascota "${mascota}" no se puede elegir al empezar`);
  const cuidados = Object.fromEntries(desbloqueadas.map((id) => [id, cuidadoInicial(data, id, ahora)]));
  return { mascotaActiva: mascota, desbloqueadas, cuidados, mazos: {}, dinero: 0, objetos: [], expediciones: 0, zonaMax: null, ultimaExpedicion: null, tutorialHecho: false };
}

/**
 * shortcut: solo bajan las necesidades de la mascota activa (las demás se quedan en pausa); revisar si
 * el diseño pide que todas las mascotas necesiten cuidado a la vez.
 */
export function cambiarMascota(casa: Casa, data: GameData, mascota: string, ahora: number) {
  if (!casa.desbloqueadas.includes(mascota)) throw new Error(`La mascota "${mascota}" no está desbloqueada`);
  actualizarCuidado(casa.cuidados[casa.mascotaActiva], data, casa.mascotaActiva, ahora);
  casa.mascotaActiva = mascota;
  casa.cuidados[mascota].actualizado = ahora;
}

/** Cuidado de la mascota activa, con las necesidades al día. */
export function cuidadoActivo(casa: Casa, data: GameData, ahora: number): Cuidado {
  const c = casa.cuidados[casa.mascotaActiva];
  actualizarCuidado(c, data, casa.mascotaActiva, ahora);
  return c;
}

/** Sin vida no puede salir: hay que darle de comer. */
export function puedeSalir(casa: Casa, data: GameData, ahora: number) {
  return cuidadoActivo(casa, data, ahora).vida > 0 && mazoValido(data, mazoDe(casa, data, casa.mascotaActiva));
}

/** Condiciones y vida con las que sale la mascota activa; el azar sale de la semilla de la expedición. */
export function salidaDeCasa(casa: Casa, data: GameData, semilla: number, ahora: number): { condiciones: Condiciones; vida: number } {
  const c = cuidadoActivo(casa, data, ahora);
  return { condiciones: condicionesAlSalir(c, data, crearFlujos(semilla).condiciones), vida: c.vida };
}

const defMascota = (data: GameData, id: string) => data.mascotas.find((m) => m.id === id)!;

export function mazoDe(casa: Casa, data: GameData, mascota: string): EntradaMazo[] {
  return (casa.mazos[mascota] ?? defMascota(data, mascota).mazo).map((e) => ({ carta: e.carta, copias: e.copias }));
}

export const totalMazo = (mazo: EntradaMazo[]) => mazo.reduce((n, e) => n + e.copias, 0);
export const mazoValido = (data: GameData, mazo: EntradaMazo[]) => totalMazo(mazo) === data.balance.mazo.tamano;

/** Compatible si la carta y la mascota comparten alguna categoría (las categorías solo se ven en desarrollo). */
export function compatible(data: GameData, carta: string, mascota: string): boolean {
  const c = data.cartas.find((x) => x.id === carta);
  return !!c && c.categorias.some((k) => defMascota(data, mascota).categorias.includes(k));
}

/**
 * Cartas que el jugador puede poner en el mazo de esta mascota: las de los mazos originales de sus mascotas
 * desbloqueadas que sean compatibles. shortcut: las cartas que dan los desbloqueos se sumarán en su hito.
 */
export function cartasDisponibles(casa: Casa, data: GameData, mascota: string): string[] {
  const conseguidas = new Set(casa.desbloqueadas.flatMap((id) => defMascota(data, id).mazo.map((e) => e.carta)));
  return data.cartas.filter((c) => conseguidas.has(c.id) && compatible(data, c.id, mascota)).map((c) => c.id);
}

/** Por qué no se puede sumar (o restar) una copia; null si se puede. */
export function motivoCopias(casa: Casa, data: GameData, mascota: string, carta: string, delta: 1 | -1): string | null {
  const mazo = mazoDe(casa, data, mascota);
  const copias = mazo.find((e) => e.carta === carta)?.copias ?? 0;
  if (delta < 0) return copias > 0 ? null : 'No hay copias que quitar';
  if (!cartasDisponibles(casa, data, mascota).includes(carta)) return 'Esta carta no es compatible';
  if (copias >= data.balance.mazo.maxCopias) return `Máximo ${data.balance.mazo.maxCopias} copias por carta`;
  if (totalMazo(mazo) >= data.balance.mazo.tamano) return `El mazo ya tiene ${data.balance.mazo.tamano} cartas`;
  return null;
}

export function cambiarCopias(casa: Casa, data: GameData, mascota: string, carta: string, delta: 1 | -1) {
  const motivo = motivoCopias(casa, data, mascota, carta, delta);
  if (motivo) throw new Error(motivo);
  const mazo = mazoDe(casa, data, mascota);
  const e = mazo.find((x) => x.carta === carta);
  if (e) e.copias += delta;
  else mazo.push({ carta, copias: 1 });
  casa.mazos[mascota] = mazo.filter((x) => x.copias > 0);
}

export function restaurarMazo(casa: Casa, mascota: string) {
  delete casa.mazos[mascota];
}

/** Pasa a la casa el dinero y los objetos de una expedición terminada. Devuelve false si ya se había cobrado. */
export function cobrarExpedicion(casa: Casa, data: GameData, exp: Expedicion): boolean {
  if (!exp.resultado) throw new Error('La expedición no ha terminado');
  if (casa.ultimaExpedicion === exp.semilla) return false;
  casa.dinero += exp.dinero;
  // La vida vuelve en proporción a la vida máxima base; Herido se queda hasta el Vet.
  const c = casa.cuidados[exp.mascota];
  const base = defMascota(data, exp.mascota).atributos.vidaMaxima;
  c.vida = Math.max(0, Math.min(base, Math.round((exp.salud / exp.vidaMaxima) * base)));
  c.herido = exp.condiciones.herido ?? 0;
  casa.objetos.push(...exp.objetos);
  casa.ultimaExpedicion = exp.semilla;
  casa.expediciones++;
  const orden = (id: string | null) => data.recorridos.findIndex((r) => r.id === id);
  if (orden(exp.ruta) > orden(casa.zonaMax)) casa.zonaMax = exp.ruta;
  return true;
}
