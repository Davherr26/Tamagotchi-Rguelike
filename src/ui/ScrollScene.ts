import Phaser from 'phaser';
import { computeLayout, type Layout } from '../layout/layout';
import { COLORS } from './text';

/**
 * Escena base con una cabecera fija y un contenido desplazable
 * (arrastrar con dedo/ratón o rueda del ratón).
 * Se reconstruye entera al cambiar el tamaño o la orientación,
 * conservando la posición de desplazamiento.
 */
export abstract class ScrollScene extends Phaser.Scene {
  private scrollY = 0;
  private content!: Phaser.GameObjects.Container;
  private contentTop = 0;
  private contentHeight = 0;

  /** Dibuja la cabecera fija. Devuelve su altura. */
  protected abstract buildHeader(container: Phaser.GameObjects.Container, layout: Layout): number;
  /** Dibuja el contenido dentro del contenedor (y = 0 arriba). Devuelve su altura. */
  protected abstract buildContent(container: Phaser.GameObjects.Container, layout: Layout): number;

  create() {
    const layout = computeLayout(this.scale.width, this.scale.height);

    this.content = this.add.container(0, 0);
    this.contentHeight = this.buildContent(this.content, layout);

    // Fondo opaco de la cabecera, por encima del contenido que se desplaza debajo.
    const headerBg = this.add.rectangle(0, 0, layout.width, 1, COLORS.background).setOrigin(0).setDepth(10);
    const headerLayer = this.add.container(0, 0).setDepth(11);
    const headerHeight = this.buildHeader(headerLayer, layout);
    headerBg.height = headerHeight;
    this.contentTop = headerHeight;
    this.applyScroll(this.scrollY);

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.isDown) this.applyScroll(this.scrollY + (p.y - p.prevPosition.y));
    });
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      this.applyScroll(this.scrollY - dy);
    });

    const onResize = () => this.scene.restart();
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', onResize));
  }

  private applyScroll(value: number) {
    const viewHeight = this.scale.height - this.contentTop;
    const minScroll = Math.min(0, viewHeight - this.contentHeight);
    this.scrollY = Phaser.Math.Clamp(value, minScroll, 0);
    this.content.y = this.contentTop + this.scrollY;
  }
}
