import Phaser from 'phaser';
import { addText, COLORS } from './text';

/** Botón provisional (rectángulo + texto) que funciona con toque y ratón. */
export function addButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  size: number,
  onClick: () => void,
  enabled = true,
): Phaser.GameObjects.Container {
  const text = addText(scene, 0, 0, label, { size, bold: true, color: enabled ? COLORS.text : COLORS.textDim }).setOrigin(0.5);
  const w = text.width + size * 1.4;
  const h = text.height + size * 0.8;
  const bg = scene.add.rectangle(0, 0, w, h, enabled ? COLORS.panelLight : COLORS.panel).setStrokeStyle(2, 0x555a70);
  const button = scene.add.container(x + w / 2, y + h / 2, [bg, text]).setSize(w, h);
  if (enabled) {
    button.setInteractive({ useHandCursor: true }).on('pointerup', onClick);
  }
  return button;
}
