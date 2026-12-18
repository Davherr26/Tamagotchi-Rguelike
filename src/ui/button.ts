import Phaser from 'phaser';
import { addIcono, addText, COLORS } from './text';

/** Botón provisional (rectángulo + texto, con icono opcional de Material Symbols) que funciona con toque y ratón. */
export function addButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  size: number,
  onClick: () => void,
  enabled = true,
  icono?: string,
): Phaser.GameObjects.Container {
  const color = enabled ? COLORS.text : COLORS.textDim;
  const text = addText(scene, 0, 0, label, { size, bold: true, color }).setOrigin(0.5);
  const icon = icono ? addIcono(scene, 0, 0, icono, size * 1.25, color).setOrigin(0.5) : null;
  const hueco = icon ? icon.width + size * 0.3 : 0;
  // El icono va a la izquierda del texto; el conjunto queda centrado.
  if (icon) { icon.x = -(hueco + text.width) / 2 + icon.width / 2; text.x = icon.x + icon.width / 2 + size * 0.3 + text.width / 2; }
  const w = text.width + hueco + size * 1.4;
  const h = text.height + size * 0.8;
  const bg = scene.add.rectangle(0, 0, w, h, enabled ? COLORS.panelLight : COLORS.panel).setStrokeStyle(2, 0x555a70);
  const button = scene.add.container(x + w / 2, y + h / 2, icon ? [bg, icon, text] : [bg, text]).setSize(w, h);
  if (enabled) {
    button.setInteractive({ useHandCursor: true }).on('pointerup', onClick);
  }
  return button;
}
