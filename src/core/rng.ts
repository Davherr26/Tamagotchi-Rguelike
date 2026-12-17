/**
 * Generador aleatorio con semilla (mulberry32). Su estado es un solo número,
 * así que se guarda con la partida y se restaura exactamente.
 */
export class Rng {
  state: number;

  constructor(state: number) {
    this.state = state >>> 0;
  }

  /** Número en [0, 1). */
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Entero entre min y max, ambos incluidos. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Baraja la lista en el sitio y la devuelve. */
  shuffle<T>(list: T[]): T[] {
    for (let i = list.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
}

/** Hash FNV-1a: convierte un texto en una semilla. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Flujos independientes: usar uno nunca cambia lo que sale de los otros. */
export interface Flujos {
  mapa: Rng;
  combate: Rng;
  recompensas: Rng;
  /** Condiciones al salir de casa (por ejemplo, si se enferma). */
  condiciones: Rng;
}

export function crearFlujos(semilla: number): Flujos {
  return {
    mapa: new Rng(hash(`${semilla}:mapa`)),
    combate: new Rng(hash(`${semilla}:combate`)),
    recompensas: new Rng(hash(`${semilla}:recompensas`)),
    condiciones: new Rng(hash(`${semilla}:condiciones`)),
  };
}
