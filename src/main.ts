import Phaser from 'phaser';
// Fuente de iconos empaquetada con el juego (funciona sin internet, también en Android).
import 'material-symbols/rounded.css';
import { BootScene } from './scenes/BootScene';
import { CombatScene } from './scenes/CombatScene';
import { DataDebugScene } from './scenes/DataDebugScene';
import { DataErrorScene } from './scenes/DataErrorScene';
import { CasaScene } from './scenes/CasaScene';
import { MapaScene } from './scenes/MapaScene';
import { MazoScene } from './scenes/MazoScene';
import { MenuScene } from './scenes/MenuScene';
import { COLORS } from './ui/text';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: COLORS.background,
  scale: {
    // El lienzo ocupa toda la ventana y se adapta al girar el móvil o redimensionar.
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.NO_CENTER,
  },
  input: { activePointers: 2 },
  scene: [BootScene, MenuScene, CasaScene, MazoScene, MapaScene, CombatScene, DataDebugScene, DataErrorScene],
});

// Phaser a veces detecta el nuevo tamaño del contenedor sin redimensionar el lienzo
// (pasa al girar el móvil o al emular dispositivos). Forzamos el ajuste.
const parent = document.getElementById('game')!;
let pending = false;
new ResizeObserver(() => {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const { width, height } = parent.getBoundingClientRect();
    if (Math.round(width) !== Math.round(game.scale.width) || Math.round(height) !== Math.round(game.scale.height)) {
      game.scale.getParentBounds();
      game.scale.refresh();
    }
  });
}).observe(parent);

// Solo en desarrollo: acceso desde la consola del navegador para depurar.
if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;
