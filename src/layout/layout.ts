/**
 * Cálculo de disposición según el tamaño de pantalla.
 * Lógica pura (sin Phaser) para poder probarla.
 */
export type Orientation = 'vertical' | 'horizontal';

export interface Layout {
  width: number;
  height: number;
  orientation: Orientation;
  /** Margen exterior y separación entre elementos, en píxeles. */
  margin: number;
  /** Tamaño de letra base, en píxeles. */
  fontSize: number;
  /** Columnas de contenido que caben cómodamente. */
  columns: number;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function computeLayout(width: number, height: number): Layout {
  const orientation: Orientation = height >= width ? 'vertical' : 'horizontal';
  const shortSide = Math.min(width, height);
  const margin = Math.round(clamp(shortSide * 0.03, 10, 28));
  const fontSize = Math.round(clamp(shortSide / 30, 13, 22));
  const columns = orientation === 'vertical' ? 1 : width >= 1300 ? 3 : 2;
  return { width, height, orientation, margin, fontSize, columns };
}
