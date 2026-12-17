/**
 * Tres ranuras de partida. Cada una guarda su casa, su expedición en curso y unos datos para la lista
 * (fecha de creación, último guardado, tiempo jugado). Los ajustes y la última ranura usada son globales.
 */
import { z } from 'zod';
import type { GameData } from '../../data/schemas';
import { desdeGuardadoCasa } from '../casa/guardadoCasa';
import { desdeGuardado } from '../expedicion/guardado';
import { borrar, claves, escribir, leer } from './almacen';

export const NUM_RANURAS = 3;
const PARTES = ['casa', 'expedicion', 'meta'] as const;

const metaSchema = z.object({
  version: z.literal(1),
  creada: z.number(),
  ultimoGuardado: z.number(),
  tiempoJugado: z.number().min(0),
});
type Meta = z.infer<typeof metaSchema>;

let activa: number | null = null;

export const ranuraActiva = () => activa;

const claveDe = (n: number, parte: (typeof PARTES)[number]) => `r${n}.${parte}`;

/** Clave de la ranura activa. */
export function clave(parte: 'casa' | 'expedicion'): string {
  if (!activa) throw new Error('No hay ninguna ranura activa');
  return claveDe(activa, parte);
}

export function usarRanura(n: number) {
  activa = n;
  escribir('ultimaRanura', String(n));
}

export function soltarRanura() {
  activa = null;
}

/** Última ranura usada, si sigue existiendo. */
export function ultimaRanura(): number | null {
  const n = Number(leer('ultimaRanura'));
  return n >= 1 && n <= NUM_RANURAS && leer(claveDe(n, 'casa')) !== null ? n : null;
}

function leerMeta(n: number): Meta | null {
  try {
    const r = metaSchema.safeParse(JSON.parse(leer(claveDe(n, 'meta')) ?? 'null'));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Apunta el último guardado de la ranura activa (lo llaman los guardados de casa y expedición). */
export function tocarRanura(ahora = Date.now()) {
  if (!activa) return;
  const meta = leerMeta(activa) ?? { version: 1 as const, creada: ahora, ultimoGuardado: ahora, tiempoJugado: 0 };
  meta.ultimoGuardado = ahora;
  escribir(claveDe(activa, 'meta'), JSON.stringify(meta));
}

/** Suma tiempo jugado a la ranura activa. */
export function sumarTiempo(ms: number) {
  if (!activa) return;
  const meta = leerMeta(activa);
  if (!meta) return;
  meta.tiempoJugado += ms;
  escribir(claveDe(activa, 'meta'), JSON.stringify(meta));
}

export function borrarRanura(n: number) {
  for (const p of PARTES) borrar(claveDe(n, p));
  if (Number(leer('ultimaRanura')) === n) borrar('ultimaRanura');
  if (activa === n) activa = null;
}

/** Deja la ranura vacía, activa y lista para una partida nueva. */
export function crearRanura(n: number, ahora = Date.now()) {
  borrarRanura(n);
  usarRanura(n);
  escribir(claveDe(n, 'meta'), JSON.stringify({ version: 1, creada: ahora, ultimoGuardado: ahora, tiempoJugado: 0 } satisfies Meta));
}

export type ResumenRanura =
  | { estado: 'vacia' }
  | { estado: 'danada' }
  | {
    estado: 'ok';
    mascota: string;
    expediciones: number;
    /** Zona de la expedición en curso o la más avanzada alcanzada; null si nunca salió. */
    zona: string | null;
    enExpedicion: boolean;
    tiempoJugado: number;
    ultimoGuardado: number;
  };

/** Lo que se ve en la lista de ranuras. Una parte que no se puede leer marca la ranura como dañada. */
export function resumenRanura(data: GameData, n: number): ResumenRanura {
  const crudo = (p: (typeof PARTES)[number]) => leer(claveDe(n, p));
  if (PARTES.every((p) => crudo(p) === null)) return { estado: 'vacia' };
  const parsear = (texto: string | null) => {
    try {
      return texto === null ? null : JSON.parse(texto);
    } catch {
      return undefined;
    }
  };
  const casa = desdeGuardadoCasa(data, parsear(crudo('casa')));
  const meta = leerMeta(n);
  const textoExp = crudo('expedicion');
  const exp = textoExp === null ? null : desdeGuardado(data, parsear(textoExp));
  if (!casa || !meta || (textoExp !== null && !exp)) return { estado: 'danada' };
  return {
    estado: 'ok',
    mascota: casa.mascotaActiva,
    expediciones: casa.expediciones,
    zona: exp?.ruta ?? casa.zonaMax,
    enExpedicion: !!exp && !exp.resultado,
    tiempoJugado: meta.tiempoJugado,
    ultimoGuardado: meta.ultimoGuardado,
  };
}

/** El guardado de antes de las ranuras (hito 7 y anteriores) pasa a la ranura 1, si está libre. */
export function migrarGuardadoAntiguo(ahora = Date.now()) {
  const casa = leer('antiguo.casa');
  const exp = leer('antiguo.expedicion');
  const ajustes = leer('antiguo.ajustes');
  if (casa !== null && PARTES.every((p) => leer(claveDe(1, p)) === null)) {
    escribir(claveDe(1, 'casa'), casa);
    if (exp !== null) escribir(claveDe(1, 'expedicion'), exp);
    escribir(claveDe(1, 'meta'), JSON.stringify({ version: 1, creada: ahora, ultimoGuardado: ahora, tiempoJugado: 0 } satisfies Meta));
    escribir('ultimaRanura', '1');
  }
  if (ajustes !== null && leer('ajustes') === null) escribir('ajustes', ajustes);
  // Se borra solo lo ya copiado (si la ranura 1 estaba ocupada, el antiguo se queda donde está).
  if (casa === null || leer(claveDe(1, 'casa')) === casa) {
    borrar('antiguo.casa');
    borrar('antiguo.expedicion');
  }
  if (ajustes !== null) borrar('antiguo.ajustes');
}

/** Para depurar: todas las claves guardadas. */
export const clavesGuardadas = claves;
