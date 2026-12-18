import { idiomaActual } from '../ui/ajustes';
import type Phaser from 'phaser';
import {
  cambiarCopias, cartasDisponibles, mazoDe, mazoValido, motivoCopias, restaurarMazo, totalMazo, type Casa,
} from '../core/casa/casa';
import { guardarCasa } from '../core/casa/guardadoCasa';
import { describeEffect } from '../core/effects/describe';
import type { GameData } from '../data/schemas';
import { t, type Idioma } from '../i18n/texto';
import type { Layout } from '../layout/layout';
import { addButton } from '../ui/button';
import { ScrollScene } from '../ui/ScrollScene';
import { addText, COLORS } from '../ui/text';

type Container = Phaser.GameObjects.Container;

/** Editor del mazo de la mascota activa: copias de las cartas compatibles, con tamaño fijo. */
export class MazoScene extends ScrollScene {
  private gameData!: GameData;
  private idioma: Idioma = 'es';
  private casa!: Casa;

  constructor() {
    super('Mazo');
  }

  init() {
    this.gameData = this.registry.get('gameData') as GameData;
    this.idioma = idiomaActual(this.gameData);
    this.casa = this.registry.get('casa') as Casa;
  }

  private get mascota() {
    return this.casa.mascotaActiva;
  }

  protected buildHeader(c: Container, l: Layout): number {
    const { margin: m, fontSize: f, width: W } = l;
    const d = this.gameData;
    const mazo = mazoDe(this.casa, d, this.mascota);
    const nombre = t(d.mascotas.find((x) => x.id === this.mascota)!.nombre, this.idioma);
    const titulo = addText(this, m, m, `Mazo de ${nombre}`, { size: f * 1.3, bold: true, color: COLORS.accent });
    const valido = mazoValido(d, mazo);
    const total = addText(this, m, titulo.y + titulo.height + 4,
      `${totalMazo(mazo)}/${d.balance.mazo.tamano} cartas · máximo ${d.balance.mazo.maxCopias} copias por carta${valido ? '' : ' · completa el mazo para salir de expedición'}`,
      { size: f * 0.85, color: valido ? COLORS.ok : COLORS.error, wrapWidth: W - m * 2 });
    const volver = addButton(this, 0, m, 'Volver', f * 0.8, () => this.scene.start('Casa'), true, this.gameData.iconos.interfaz.volver);
    volver.x = W - m - volver.width / 2;
    const restaurar = addButton(this, 0, m, 'Restaurar original', f * 0.8, () => {
      restaurarMazo(this.casa, this.mascota);
      guardarCasa(this.casa);
      this.scene.restart();
    }, !!this.casa.mazos[this.mascota]);
    restaurar.x = volver.x - volver.width / 2 - m / 2 - restaurar.width / 2;
    const linea = this.add.rectangle(0, total.y + total.height + m / 2, W, 2, 0x444859).setOrigin(0);
    c.add([titulo, total, volver, restaurar, linea]);
    return linea.y + 2;
  }

  protected buildContent(c: Container, l: Layout): number {
    const { margin: m, fontSize: f, width: W } = l;
    const d = this.gameData;
    const mazo = mazoDe(this.casa, d, this.mascota);
    let y = m;
    for (const id of cartasDisponibles(this.casa, d, this.mascota)) {
      const carta = d.cartas.find((x) => x.id === id)!;
      const copias = mazo.find((e) => e.carta === id)?.copias ?? 0;
      const ancho = W - m * 2;
      // Botones a la derecha: − ×N +
      const mas = addButton(this, 0, y + m / 2, '+', f, () => this.cambiar(id, 1), !motivoCopias(this.casa, d, this.mascota, id, 1));
      mas.x = W - m * 1.5 - mas.width / 2;
      const cuenta = addText(this, mas.x - mas.width / 2 - m / 2, mas.y, `×${copias}`, { size: f * 1.1, bold: true, color: copias ? COLORS.accent : COLORS.textDim }).setOrigin(1, 0.5);
      const menos = addButton(this, 0, y + m / 2, '−', f, () => this.cambiar(id, -1), copias > 0);
      menos.x = cuenta.x - f * 2.2 - m / 2 - menos.width / 2;
      const izq = menos.x - menos.width / 2 - m;
      const nombre = addText(this, m * 1.5, y + m / 2, `${t(carta.nombre, this.idioma)}  ·  ${carta.tipo === 'ataque' ? 'Ataque' : 'Magia'} · coste ${carta.coste}`, { size: f * 0.95, bold: true, wrapWidth: izq - m * 1.5 });
      const efectos = carta.efectos.map((e) => describeEffect(e, d.estados, this.idioma)).join(' · ') || '(efecto por definir)';
      const texto = addText(this, m * 1.5, nombre.y + nombre.height + 2, efectos, { size: f * 0.75, color: COLORS.textDim, wrapWidth: izq - m * 1.5 });
      const alto = Math.max(texto.y + texto.height + m / 2 - y, mas.height + m);
      c.add(this.add.rectangle(m, y, ancho, alto, copias ? 0x34384a : COLORS.panel).setOrigin(0).setStrokeStyle(1, 0x555a70));
      c.add([nombre, texto, menos, cuenta, mas]);
      y += alto + m / 3;
    }
    return y + m;
  }

  private cambiar(carta: string, delta: 1 | -1) {
    cambiarCopias(this.casa, this.gameData, this.mascota, carta, delta);
    guardarCasa(this.casa);
    this.scene.restart();
  }
}
