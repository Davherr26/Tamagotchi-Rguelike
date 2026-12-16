import type { Texto } from '../data/schemas';

export type Idioma = 'es' | 'en';

/** Devuelve el texto en el idioma pedido; si no está traducido, en español. */
export function t(texto: Texto, idioma: Idioma): string {
  return (idioma === 'en' ? texto.en : undefined) ?? texto.es;
}
