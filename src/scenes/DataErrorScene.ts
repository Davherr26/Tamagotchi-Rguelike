import Phaser from 'phaser';
import type { Layout } from '../layout/layout';
import { ScrollScene } from '../ui/ScrollScene';
import { addText, COLORS } from '../ui/text';

/** Muestra los errores encontrados en /data. */
export class DataErrorScene extends ScrollScene {
  constructor() {
    super('DataError');
  }

  protected buildHeader(c: Phaser.GameObjects.Container, layout: Layout): number {
    const { margin: m, fontSize: f, width } = layout;
    const errors = this.registry.get('dataErrors') as string[];
    const title = addText(this, m, m, `Hay ${errors.length} error(es) en los datos`, { size: f * 1.4, bold: true, color: COLORS.error });
    const hint = addText(this, m, title.y + title.height + m / 2,
      'Corrige los archivos de la carpeta data/ y guarda: la página se recargará sola.',
      { size: f, color: COLORS.textDim, wrapWidth: width - m * 2 });
    c.add([title, hint]);
    return hint.y + hint.height + m;
  }

  protected buildContent(c: Phaser.GameObjects.Container, layout: Layout): number {
    const { margin: m, fontSize: f, width } = layout;
    const errors = this.registry.get('dataErrors') as string[];
    let y = 0;
    for (const error of errors) {
      const text = addText(this, m * 2, y + m / 2, error, { size: f, wrapWidth: width - m * 4 });
      const bg = this.add.rectangle(m, y, width - m * 2, text.height + m, COLORS.panel).setOrigin(0);
      c.add([bg, text]);
      y += text.height + m + m / 2;
    }
    return y + m;
  }
}
