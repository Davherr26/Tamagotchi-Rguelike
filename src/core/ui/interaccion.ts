/**
 * Lógica de interacción con la mano y las criaturas, sin gráficos ni animaciones.
 * Cada gesto (tocar, soltar una carta arrastrada…) se traduce en una Accion;
 * la escena solo la ejecuta y la anima.
 */
import { BLOQUEO, type Combate } from '../combat/combat';
import type { Animaciones, Carta, GameData } from '../../data/schemas';
import { t, type Idioma } from '../../i18n/texto';

export interface EstadoMano {
  seleccion: number | null;
}

export type Accion =
  | { tipo: 'nada' }
  | { tipo: 'seleccionar'; indice: number | null }
  | { tipo: 'jugar'; indice: number; objetivo?: string }
  | { tipo: 'rechazar'; indice: number; motivo: string }
  | { tipo: 'volver'; indice: number }
  | { tipo: 'panel'; id: string };

/** Dónde se soltó una carta arrastrada. */
export type Zona =
  | { tipo: 'enemigo'; id: string }
  | { tipo: 'arriba' }
  | { tipo: 'mano' };

const carta = (data: GameData, combate: Combate, i: number): Carta =>
  data.cartas.find((c) => c.id === combate.mazo.mano[i])!;

/** Por qué no se puede jugar la carta ahora mismo, o null si se puede. */
export function motivoBloqueo(combate: Combate, data: GameData, i: number, idioma: Idioma = 'es'): string | null {
  if (combate.resultado) return 'El combate terminó';
  if (combate.actor !== combate.mascota) return 'No es tu turno';
  const c = carta(data, combate, i);
  const estado = BLOQUEO[c.tipo];
  if (combate.mascota.estados[estado]) {
    const nombre = data.estados.find((s) => s.id === estado);
    return `${nombre ? t(nombre.nombre, idioma) : estado}: no puedes jugar ${c.tipo === 'ataque' ? 'Ataques' : 'Magia'}`;
  }
  const coste = combate.coste(combate.mascota, c);
  if (coste > combate.mascota.concentracion) return `Falta concentración (cuesta ${coste}, tienes ${combate.mascota.concentracion})`;
  if (combate.invocacionLlena(combate.mascota, c)) return 'Ya tienes el máximo de invocaciones';
  return null;
}

/** Enemigos sobre los que se puede jugar la carta (vacío si no necesita objetivo). */
export function objetivosValidos(combate: Combate, data: GameData, i: number): string[] {
  if (carta(data, combate, i).objetivo !== 'enemigo') return [];
  return combate.combatientes.filter((c) => c.bando === 'enemigo' && c.salud > 0).map((c) => c.id);
}

/** Intenta jugar: rechaza con motivo, elige objetivo solo si hay uno, o deja la carta seleccionada esperando objetivo. */
export function intentarJugar(combate: Combate, data: GameData, i: number, objetivo?: string): Accion {
  const motivo = motivoBloqueo(combate, data, i);
  if (motivo) return { tipo: 'rechazar', indice: i, motivo };
  if (carta(data, combate, i).objetivo !== 'enemigo') return { tipo: 'jugar', indice: i };
  const validos = objetivosValidos(combate, data, i);
  if (objetivo) return validos.includes(objetivo) ? { tipo: 'jugar', indice: i, objetivo } : { tipo: 'rechazar', indice: i, motivo: 'Ese objetivo no es válido' };
  if (validos.length === 1) return { tipo: 'jugar', indice: i, objetivo: validos[0] };
  return { tipo: 'seleccionar', indice: i };
}

/** Primer toque selecciona; tocar la seleccionada la juega. */
export function tocarCarta(estado: EstadoMano, combate: Combate, data: GameData, i: number): Accion {
  if (estado.seleccion !== i) return { tipo: 'seleccionar', indice: i };
  return intentarJugar(combate, data, i);
}

/** Con una carta que pide objetivo seleccionada, tocar un enemigo válido lo ataca; si no, muestra su panel. */
export function tocarCriatura(estado: EstadoMano, combate: Combate, data: GameData, id: string): Accion {
  const i = estado.seleccion;
  if (i !== null && objetivosValidos(combate, data, i).includes(id)) return intentarJugar(combate, data, i, id);
  return { tipo: 'panel', id };
}

/** Por qué no se puede cambiar la mano ahora, o null si se puede. */
export function motivoCambioMano(combate: Combate): string | null {
  if (combate.resultado || combate.actor !== combate.mascota) return 'No es tu turno';
  if (combate.cambioManoUsado) return 'Ya cambiaste la mano este turno';
  return null;
}

/** Qué pasa al soltar una carta arrastrada. */
export function soltarCarta(combate: Combate, data: GameData, i: number, zona: Zona): Accion {
  switch (zona.tipo) {
    case 'enemigo':
      return objetivosValidos(combate, data, i).length ? intentarJugar(combate, data, i, zona.id) : intentarJugar(combate, data, i);
    case 'arriba':
      // Con varios enemigos y lejos de ellos, vuelve a la mano seleccionada, esperando objetivo.
      return intentarJugar(combate, data, i);
    case 'mano':
      return { tipo: 'volver', indice: i };
  }
}

// ---------- Orden de la mano ----------

/** Mueve un elemento de la posición `de` a la posición `a`. */
export function moverCarta<T>(lista: T[], de: number, a: number): void {
  const [x] = lista.splice(de, 1);
  lista.splice(a, 0, x);
}

/** Dónde queda el índice `i` después de mover `de` → `a`. */
export function indiceTrasMover(i: number | null, de: number, a: number): number | null {
  if (i === null) return null;
  if (i === de) return a;
  if (de < i && a >= i) return i - 1;
  if (de > i && a <= i) return i + 1;
  return i;
}

/** Ataque, después Magia (después irá Objeto, cuando exista ese tipo). */
const ORDEN_TIPO: Record<Carta['tipo'], number> = { ataque: 0, magia: 1 };

/**
 * Nuevo orden de la mano (lista de índices antiguos): por tipo, luego coste, luego id,
 * así las copias de una misma carta quedan juntas. Estable: las copias conservan su orden.
 */
export function ordenarMano(mano: string[], cartas: Carta[]): number[] {
  const info = mano.map((id) => cartas.find((c) => c.id === id)!);
  return mano.map((_, i) => i).sort((a, b) =>
    ORDEN_TIPO[info[a].tipo] - ORDEN_TIPO[info[b].tipo] || info[a].coste - info[b].coste
    || (mano[a] < mano[b] ? -1 : mano[a] > mano[b] ? 1 : a - b));
}

export function aplicarOrden<T>(lista: T[], orden: number[]): T[] {
  return orden.map((i) => lista[i]);
}

// ---------- Abanico ----------

export interface Pose {
  x: number;
  y: number;
  angulo: number;
  escala: number;
  profundidad: number;
}

export interface MedidasMano {
  /** Ancho de la pantalla y margen lateral. */
  ancho: number;
  margen: number;
  /** Centro vertical de la fila de cartas en reposo. */
  baseY: number;
  cartaW: number;
  cartaH: number;
  hover: number | null;
  seleccion: number | null;
}

/** Media anchura horizontal que ocupa una carta girada y escalada. */
export function semiAncho(w: number, h: number, angulo: number, escala: number): number {
  const r = (Math.abs(angulo) * Math.PI) / 180;
  return ((w / 2) * Math.cos(r) + (h / 2) * Math.sin(r)) * escala;
}

/**
 * Posición de cada carta en el abanico: ligeramente giradas, más superpuestas cuantas más hay,
 * y nunca fuera de la pantalla (ni la que está en hover ni la seleccionada).
 */
export function posicionesAbanico(n: number, m: MedidasMano, cfg: Pick<Animaciones, 'abanico' | 'poses'>): Pose[] {
  if (n === 0) return [];
  const { abanico: a, poses: p } = cfg;
  const medio = (n - 1) / 2;
  const giro = medio > 0 ? Math.min(a.giroPorCarta, a.giroMaximo / medio) : 0;
  const borde = semiAncho(m.cartaW, m.cartaH, giro * medio, 1);
  const paso = n > 1 ? Math.min(m.cartaW * a.superposicionMaxima, (m.ancho - 2 * m.margen - 2 * borde) / (n - 1)) : 0;
  const centro = m.ancho / 2;

  return Array.from({ length: n }, (_, i) => {
    const rel = i - medio;
    let x = centro + rel * paso;
    let y = m.baseY + (medio > 0 ? (rel / medio) ** 2 * m.cartaH * a.caida : 0);
    let angulo = rel * giro;
    let escala = 1;
    let profundidad = i;

    if (m.hover !== null && m.hover !== m.seleccion && i !== m.hover) {
      const d = i - m.hover;
      if (Math.abs(d) <= 2) {
        const fuerza = Math.abs(d) === 1 ? 1 : 0.5;
        x += Math.sign(d) * m.cartaW * p.vecinosApartar * fuerza;
        y -= m.cartaH * p.vecinosSubida * fuerza;
      }
    }
    if (i === m.hover && i !== m.seleccion) {
      y -= m.cartaH * p.hoverSubida;
      escala = p.hoverEscala;
      angulo = 0;
      profundidad = 1000;
    }
    if (i === m.seleccion) {
      y = m.baseY - m.cartaH * p.seleccionSubida;
      escala = p.seleccionEscala;
      angulo = 0;
      profundidad = 1001;
    }
    const lim = semiAncho(m.cartaW, m.cartaH, angulo, escala) + m.margen;
    x = Math.min(m.ancho - lim, Math.max(lim, x));
    return { x, y, angulo, escala, profundidad };
  });
}

/** Posición de la mano en la que caería una carta soltada en `x` (la más cercana). */
export function posicionEnMano(poses: Pose[], x: number): number {
  let mejor = 0;
  poses.forEach((p, i) => {
    if (Math.abs(p.x - x) < Math.abs(poses[mejor].x - x)) mejor = i;
  });
  return mejor;
}

/**
 * Carta bajo el puntero según su x: cada carta tiene una franja alrededor del centro de su pose en reposo,
 * así el hover no depende del orden de dibujo, la escala ni lo que suba la carta.
 * Con `actual`, solo cambia si otra carta está más cerca por más de `histeresis` píxeles (no parpadea en el borde).
 */
export function cartaBajoPuntero(reposo: Pose[], x: number, actual: number | null, histeresis: number): number | null {
  if (reposo.length === 0) return null;
  const mejor = posicionEnMano(reposo, x);
  if (actual === null || actual >= reposo.length || actual === mejor) return mejor;
  return Math.abs(reposo[actual].x - x) - Math.abs(reposo[mejor].x - x) > histeresis ? mejor : actual;
}
