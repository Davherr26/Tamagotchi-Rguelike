import Phaser from 'phaser';
import { loadGameData } from '../data/loader';
import { readDataFiles } from '../data/sources';

/** Carga y valida /data. Si todo está bien pasa a la escena siguiente; si no, muestra los errores. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create() {
    const result = loadGameData(readDataFiles());
    if (result.ok) {
      this.registry.set('gameData', result.data);
      this.scene.start('DataDebug');
    } else {
      this.registry.set('dataErrors', result.errors);
      this.scene.start('DataError');
    }
  }
}
