/**
 * Necesidades de la mascota (0–100), que bajan en tiempo real, los cuidados de casa y las condiciones
 * de expedición que salen de ellas. Lógica pura: el tiempo llega siempre como parámetro (milisegundos).
 */
import { NECESIDADES, type CondicionExpedicion, type GameData, type Necesidad } from '../../data/schemas';
import type { Rng } from '../rng';

export interface Cuidado {
  necesidades: Record<Necesidad, number>;
  /** Vida en casa, sobre la vida máxima base de la mascota. Solo la sube comer. */
  vida: number;
  /** Niveles de Herido: se quedan hasta curarlo con el Vet. */
  herido: number;
  /** Hasta cuándo se ha calculado la bajada de las necesidades. */
  actualizado: number;
}

/** Condición → nivel (1 salvo Herido). */
export type Condiciones = Record<string, number>;

const HORA = 3600_000;
const defMascota = (data: GameData, id: string) => data.mascotas.find((m) => m.id === id)!;
const condicion = (data: GameData, id: string) => data.cuidados.condiciones.find((c) => c.id === id)!;

export function cuidadoInicial(data: GameData, mascota: string, ahora: number): Cuidado {
  return {
    necesidades: { hambre: 100, higiene: 100, sueno: 100, felicidad: 100 },
    vida: defMascota(data, mascota).atributos.vidaMaxima,
    herido: 0,
    actualizado: ahora,
  };
}

/** Baja las necesidades por el tiempo pasado desde la última vez (también con el juego cerrado). */
export function actualizarCuidado(c: Cuidado, data: GameData, mascota: string, ahora: number) {
  const horas = (ahora - c.actualizado) / HORA;
  if (horas <= 0) return; // reloj atrasado: no sube nada
  const ritmo = defMascota(data, mascota).necesidades;
  for (const n of NECESIDADES) c.necesidades[n] = Math.max(0, c.necesidades[n] - (100 / ritmo[n]) * horas);
  c.actualizado = ahora;
}

export function cuidar(c: Cuidado, data: GameData, mascota: string, accion: string, ahora: number) {
  const a = data.cuidados.acciones.find((x) => x.id === accion);
  if (!a) throw new Error(`El cuidado "${accion}" no existe`);
  actualizarCuidado(c, data, mascota, ahora);
  c.necesidades[a.necesidad] = Math.min(100, c.necesidades[a.necesidad] + a.sube);
  const base = defMascota(data, mascota).atributos.vidaMaxima;
  c.vida = Math.min(base, c.vida + Math.round((base * a.curaVida) / 100));
}

/** Condición que daría ahora cada necesidad (sin tirar el azar), para mostrarla en casa. */
export function condicionDeNecesidad(data: GameData, n: Necesidad, valor: number): CondicionExpedicion | null {
  const { umbralMalo, umbralBueno, condiciones } = data.cuidados;
  const tipo = valor < umbralMalo ? 'mala' : valor > umbralBueno ? 'buena' : null;
  return tipo ? condiciones.find((c) => c.necesidad === n && c.tipo === tipo)! : null;
}

/** Condiciones con las que sale de casa; la probabilidad (por ejemplo, enfermarse) se tira con la semilla. */
export function condicionesAlSalir(c: Cuidado, data: GameData, rng: Rng): Condiciones {
  const out: Condiciones = {};
  for (const n of NECESIDADES) {
    const cond = condicionDeNecesidad(data, n, c.necesidades[n]);
    if (cond && rng.next() * 100 < cond.probabilidad) out[cond.id] = 1;
  }
  if (c.herido) out.herido = c.herido;
  return out;
}

/** Suma el campo de todas las condiciones, multiplicado por su nivel. */
export function sumaCondiciones(data: GameData, conds: Condiciones, campo: 'vidaMaxima' | 'concentracionMax'): number {
  return Object.entries(conds).reduce((s, [id, nivel]) => s + condicion(data, id)[campo] * nivel, 0);
}

export function vidaMaximaCon(data: GameData, base: number, conds: Condiciones): number {
  return Math.max(1, Math.round(base * (1 + sumaCondiciones(data, conds, 'vidaMaxima') / 100)));
}
