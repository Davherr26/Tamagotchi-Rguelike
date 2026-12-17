/**
 * La casa: mascota activa, mascotas desbloqueadas, mazos, dinero y objetos entre expediciones.
 * Lógica pura; el guardado está en guardadoCasa.ts.
 */
import type { GameData } from '../../data/schemas';
import type { Expedicion } from '../expedicion/expedicion';

export type EntradaMazo = { carta: string; copias: number };

export interface Casa {
  mascotaActiva: string;
  desbloqueadas: string[];
  /** Solo los mazos editados; el resto usa el original de la mascota. */
  mazos: Record<string, EntradaMazo[]>;
  dinero: number;
  objetos: string[];
  /** Semilla de la última expedición cobrada: cobrar dos veces la misma no hace nada. */
  ultimaExpedicion: number | null;
  /** shortcut: el tutorial llega en el hito 11; hasta entonces queda pendiente y se salta. */
  tutorialHecho: boolean;
}

/** Mascotas que se pueden elegir al crear la partida: las desbloqueadas al inicio. */
export const mascotasIniciales = (data: GameData) => data.mascotas.filter((m) => m.desbloqueadaAlInicio).map((m) => m.id);

export function crearCasa(data: GameData, mascota: string): Casa {
  const desbloqueadas = mascotasIniciales(data);
  if (!desbloqueadas.includes(mascota)) throw new Error(`La mascota "${mascota}" no se puede elegir al empezar`);
  return { mascotaActiva: mascota, desbloqueadas, mazos: {}, dinero: 0, objetos: [], ultimaExpedicion: null, tutorialHecho: false };
}

export function cambiarMascota(casa: Casa, mascota: string) {
  if (!casa.desbloqueadas.includes(mascota)) throw new Error(`La mascota "${mascota}" no está desbloqueada`);
  casa.mascotaActiva = mascota;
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
export function cobrarExpedicion(casa: Casa, exp: Expedicion): boolean {
  if (!exp.resultado) throw new Error('La expedición no ha terminado');
  if (casa.ultimaExpedicion === exp.semilla) return false;
  casa.dinero += exp.dinero;
  casa.objetos.push(...exp.objetos);
  casa.ultimaExpedicion = exp.semilla;
  return true;
}
