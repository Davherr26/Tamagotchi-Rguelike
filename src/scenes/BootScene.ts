import Phaser from 'phaser';
import { iniciarAlmacen } from '../core/guardado/almacen';
import { migrarGuardadoAntiguo, sumarTiempo } from '../core/guardado/ranuras';
import { loadGameData } from '../data/loader';
import { FUENTE_ICONOS } from '../ui/text';
import { readDataFiles } from '../data/sources';

const TICK_TIEMPO = 10_000;

/**
 * Carga y valida /data y lee el guardado del dispositivo. Si todo está bien pasa al menú principal;
 * si /data tiene errores, los muestra.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  async create() {
    const result = loadGameData(readDataFiles());
    if (!result.ok) {
      this.registry.set('dataErrors', result.errors);
      this.scene.start('DataError');
      return;
    }
    this.registry.set('gameData', result.data);
    await iniciarAlmacen();
    // El lienzo no espera a las fuentes: sin esto, los iconos saldrían como texto la primera vez.
    await document.fonts.load(`24px "${FUENTE_ICONOS}"`, 'home').catch(() => undefined);
    migrarGuardadoAntiguo();
    // Tiempo jugado de la ranura activa: solo cuenta con el juego a la vista.
    window.setInterval(() => { if (document.visibilityState === 'visible') sumarTiempo(TICK_TIEMPO); }, TICK_TIEMPO);
    this.scene.start('Menu');
  }
}
