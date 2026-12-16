import type { Rng } from '../rng';

/** Mazo circular: sin descarte, lo jugado vuelve al fondo. Guarda ids de carta. */
export interface Mazo {
  /** Cartas por robar; la primera es la de arriba. */
  robo: string[];
  mano: string[];
  /** Cartas con Agotar jugadas: fuera hasta el final del combate. */
  agotadas: string[];
}

export function crearMazo(cartas: string[], rng: Rng): Mazo {
  return { robo: rng.shuffle([...cartas]), mano: [], agotadas: [] };
}

/** Roba hasta tener `tamano` cartas en mano. Si no quedan, deja de robar. Devuelve lo robado. */
export function robarHasta(mazo: Mazo, tamano: number): string[] {
  const robadas = mazo.robo.splice(0, Math.max(0, tamano - mazo.mano.length));
  mazo.mano.push(...robadas);
  return robadas;
}

/** Saca la carta de la mano: al fondo del mazo, o a agotadas. */
export function sacarDeMano(mazo: Mazo, indice: number, agotar: boolean): string {
  const [carta] = mazo.mano.splice(indice, 1);
  (agotar ? mazo.agotadas : mazo.robo).push(carta);
  return carta;
}

/** Pasa a la mano la primera copia de `carta` que haya en el mazo. */
export function buscarCarta(mazo: Mazo, carta: string): boolean {
  const i = mazo.robo.indexOf(carta);
  if (i === -1) return false;
  mazo.mano.push(...mazo.robo.splice(i, 1));
  return true;
}
