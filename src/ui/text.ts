import Phaser from 'phaser';

export const COLORS = {
  background: 0x1d1f27,
  panel: 0x2a2d3a,
  panelLight: 0x3a3e50,
  text: '#e8e8f0',
  textDim: '#9a9cb0',
  accent: '#f5c451',
  ok: '#7fd88a',
  error: '#ff7a7a',
};

export interface TextOptions {
  size: number;
  color?: string;
  bold?: boolean;
  wrapWidth?: number;
}

/** Texto nítido en pantallas de alta densidad (móviles). */
export function addText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  content: string,
  opts: TextOptions,
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, content, {
    fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
    fontSize: `${opts.size}px`,
    fontStyle: opts.bold ? 'bold' : 'normal',
    color: opts.color ?? COLORS.text,
    wordWrap: opts.wrapWidth ? { width: opts.wrapWidth, useAdvancedWrap: true } : undefined,
    resolution: Math.min(window.devicePixelRatio || 1, 3),
  });
}

export const hexToNumber = (hex: string) => parseInt(hex.replace('#', ''), 16);
