/** Preferencias del jugador, guardadas en el dispositivo aparte de las ranuras de partida. */
import { z } from 'zod';
import { escribir, leer } from '../core/guardado/almacen';
import type { GameData } from '../data/schemas';
import type { Idioma } from '../i18n/texto';

const volumen = z.number().int().min(0).max(100);
// Cada campo se valida por separado: uno roto toma su valor por defecto sin perder los demás.
const ajustesSchema = z.object({
  reducirAnimaciones: z.boolean().catch(false),
  /** Velocidad de todas las animaciones del combate, también las del enemigo. */
  velocidad: z.enum(['normal', 'rapida']).catch('normal'),
  /** shortcut: aún no hay sonido; los volúmenes se guardan para cuando llegue el audio. */
  volumenMusica: volumen.catch(80),
  volumenEfectos: volumen.catch(80),
  /** null: el de data/config.json. */
  idioma: z.enum(['es', 'en']).nullable().catch(null),
});
export type Ajustes = z.infer<typeof ajustesSchema>;

const CLAVE = 'ajustes';

export function leerAjustes(): Ajustes {
  let crudo: unknown = {};
  try {
    crudo = JSON.parse(leer(CLAVE) ?? '{}');
  } catch {
    // Ajustes rotos: todos por defecto.
  }
  return ajustesSchema.parse(typeof crudo === 'object' && crudo ? crudo : {});
}

export function guardarAjustes(a: Ajustes) {
  escribir(CLAVE, JSON.stringify(a));
}

export function idiomaActual(data: GameData): Idioma {
  return leerAjustes().idioma ?? data.config.idioma;
}
