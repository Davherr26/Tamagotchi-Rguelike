import { idiomaActual } from '../ui/ajustes';
import Phaser from 'phaser';
import { describeEffect } from '../core/effects/describe';
import type { GameData } from '../data/schemas';
import { t, type Idioma } from '../i18n/texto';
import type { Layout } from '../layout/layout';
import { ScrollScene } from '../ui/ScrollScene';
import { addButton } from '../ui/button';
import { addText, COLORS, hexToNumber } from '../ui/text';

type Container = Phaser.GameObjects.Container;
type Line = { text: string; color?: string; bold?: boolean };

const TIPO_ESTADO_COLOR: Record<string, string> = {
  negativo: COLORS.error,
  positivo: COLORS.ok,
  especial: COLORS.accent,
};

/**
 * Pantalla de depuración del hito 1: muestra todo lo cargado desde /data.
 * En vertical usa una columna; en horizontal, dos o tres.
 */
export class DataDebugScene extends ScrollScene {
  private gameData!: GameData;
  private idioma: Idioma = 'es';

  constructor() {
    super('DataDebug');
  }

  init() {
    this.gameData = this.registry.get('gameData') as GameData;
    this.idioma = idiomaActual(this.gameData);
  }

  protected buildHeader(c: Container, layout: Layout): number {
    const { margin: m, fontSize: f, width } = layout;
    const d = this.gameData;
    const title = addText(this, m, m, 'Datos del juego', { size: f * 1.4, bold: true, color: COLORS.accent });
    const volver = addButton(this, 0, m, 'Volver', f * 0.8, () => {
      const v = this.registry.get('volver') as { escena: string; datos?: object } | undefined;
      this.scene.start(v?.escena ?? 'Casa', v?.datos);
    }, true, this.gameData.iconos.interfaz.volver);
    volver.x = width - m - volver.width / 2;
    c.add(volver);
    const resumen = addText(this, m, title.y + title.height + m / 3,
      `✓ Datos válidos · ${d.cartas.length} cartas · ${d.mascotas.length} mascotas · ${d.enemigos.length} enemigos · ` +
      `${d.estados.length} estados · ${d.objetos.length} objetos · ${d.recorridos.length} recorridos`,
      { size: f * 0.85, color: COLORS.ok, wrapWidth: width - m * 2 });
    const pantalla = addText(this, m, resumen.y + resumen.height + m / 3,
      `Pantalla ${layout.orientation} · ${Math.round(width)}×${Math.round(layout.height)} · ${layout.columns} columna(s)`,
      { size: f * 0.85, color: COLORS.textDim, wrapWidth: width - m * 2 });
    const line = this.add.rectangle(0, pantalla.y + pantalla.height + m / 2, width, 2, 0x444859).setOrigin(0);
    c.add([title, resumen, pantalla, line]);
    return line.y + 2 + m / 2;
  }

  protected buildContent(c: Container, layout: Layout): number {
    const { margin: m, columns } = layout;
    const colWidth = (layout.width - m * (columns + 1)) / columns;
    const columnHeights = new Array(columns).fill(0);

    const secciones: [string, (s: Container, w: number, l: Layout) => number][] = [
      ['Mascotas', (s, w, l) => this.fillMascotas(s, w, l)],
      ['Cartas', (s, w, l) => this.fillCartas(s, w, l)],
      ['Enemigos', (s, w, l) => this.fillEnemigos(s, w, l)],
      ['Estados alterados', (s, w, l) => this.fillEstados(s, w, l)],
      ['Recorridos', (s, w, l) => this.fillRecorridos(s, w, l)],
      ['Desbloqueos', (s, w, l) => this.fillDesbloqueos(s, w, l)],
      ['Objetos', (s, w, l) => this.fillObjetos(s, w, l)],
    ];

    for (const [titulo, fill] of secciones) {
      const section = this.add.container(0, 0);
      const header = addText(this, 0, 0, titulo, { size: layout.fontSize * 1.15, bold: true });
      section.add(header);
      const inner = this.add.container(0, header.height + m / 2);
      section.add(inner);
      const height = header.height + m / 2 + fill(inner, colWidth, layout);

      const col = columnHeights.indexOf(Math.min(...columnHeights));
      section.setPosition(m + col * (colWidth + m), columnHeights[col] + m);
      columnHeights[col] += height + m * 1.5;
      c.add(section);
    }
    return Math.max(...columnHeights) + m;
  }

  /** Panel con fondo: coloca los textos en vertical y devuelve la altura total. */
  private panel(c: Container, y: number, width: number, layout: Layout, lines: Line[], swatch?: string): number {
    const { margin: m, fontSize: f } = layout;
    const pad = m * 0.6;
    const swatchSize = swatch ? f * 2.6 : 0;
    const textX = pad + (swatch ? swatchSize + pad : 0);
    const textWidth = width - textX - pad;
    const texts: Phaser.GameObjects.Text[] = [];
    let ty = y + pad;
    for (const line of lines) {
      const txt = addText(this, textX, ty, line.text, { size: line.bold ? f : f * 0.85, bold: line.bold, color: line.color, wrapWidth: textWidth });
      texts.push(txt);
      ty += txt.height + 2;
    }
    const height = Math.max(ty - y + pad - 2, swatchSize + pad * 2);
    c.add(this.add.rectangle(0, y, width, height, COLORS.panel).setOrigin(0));
    if (swatch) {
      // Rectángulo provisional en lugar del arte de la criatura.
      c.add(this.add.rectangle(pad, y + pad, swatchSize, swatchSize, hexToNumber(swatch)).setOrigin(0));
    }
    c.add(texts);
    return height;
  }

  private list(c: Container, width: number, layout: Layout, items: Line[][], swatches: (string | undefined)[] = []): number {
    let y = 0;
    items.forEach((lines, i) => {
      y += this.panel(c, y, width, layout, lines, swatches[i]) + layout.margin / 2;
    });
    if (items.length === 0) {
      const empty = addText(this, 0, 0, '(vacío)', { size: layout.fontSize * 0.85, color: COLORS.textDim });
      c.add(empty);
      return empty.height;
    }
    return y - layout.margin / 2;
  }

  private nombreCarta(id: string) {
    const carta = this.gameData.cartas.find((x) => x.id === id);
    return carta ? t(carta.nombre, this.idioma) : id;
  }

  private atributos(a: GameData['mascotas'][number]['atributos']) {
    return `Vida ${a.vidaMaxima} · Concentración ${a.concentracion} · Daño ×${a.daño} · Velocidad ${a.velocidad} · Armadura ${a.armadura}`;
  }

  private fillMascotas(c: Container, w: number, l: Layout) {
    const items = this.gameData.mascotas.map((p) => {
      const total = p.mazo.reduce((n, e) => n + e.copias, 0);
      return [
        { text: `${t(p.nombre, this.idioma)}  ${p.desbloqueadaAlInicio ? '' : '🔒'}`, bold: true },
        { text: this.atributos(p.atributos), color: COLORS.textDim },
        { text: `Categorías: ${p.categorias.join(', ')}`, color: COLORS.textDim },
        { text: `Mazo (${total}): ${p.mazo.map((e) => `${this.nombreCarta(e.carta)} ×${e.copias}`).join(', ')}` },
        { text: `Animaciones: ${p.animaciones.join(', ')}`, color: COLORS.textDim },
      ];
    });
    return this.list(c, w, l, items, this.gameData.mascotas.map((p) => p.color));
  }

  private fillCartas(c: Container, w: number, l: Layout) {
    const { margin: m, fontSize: f } = l;
    const gap = m / 2;
    const perRow = Math.max(1, Math.floor((w + gap) / (f * 10 + gap)));
    const tileW = (w - gap * (perRow - 1)) / perRow;
    let y = 0;
    let rowHeight = 0;
    this.gameData.cartas.forEach((carta, i) => {
      const col = i % perRow;
      if (col === 0 && i > 0) {
        y += rowHeight + gap;
        rowHeight = 0;
      }
      const x = col * (tileW + gap);
      const pad = m * 0.5;
      const efectos = carta.efectos.length
        ? carta.efectos.map((e) => describeEffect(e, this.gameData.estados, this.idioma)).join('\n')
        : '(efecto por definir)';
      const nombre = addText(this, x + pad, y + pad, t(carta.nombre, this.idioma), { size: f, bold: true, wrapWidth: tileW - pad * 3 - f });
      const coste = addText(this, x + tileW - pad, y + pad, String(carta.coste), { size: f, bold: true, color: COLORS.accent }).setOrigin(1, 0);
      const cuerpo = addText(this, x + pad, nombre.y + nombre.height + pad / 2,
        `${efectos}\n\n${carta.tipo} · objetivo: ${carta.objetivo}${carta.etiquetas.length ? `\n${carta.etiquetas.join(', ')}` : ''}\ncategorías: ${carta.categorias.join(', ') || '(ninguna)'}`,
        { size: f * 0.8, color: COLORS.textDim, wrapWidth: tileW - pad * 2 });
      const h = cuerpo.y + cuerpo.height + pad - y;
      c.add(this.add.rectangle(x, y, tileW, h, COLORS.panelLight).setOrigin(0).setStrokeStyle(2, 0x555a70));
      c.add([nombre, coste, cuerpo]);
      rowHeight = Math.max(rowHeight, h);
    });
    return y + rowHeight;
  }

  private fillEnemigos(c: Container, w: number, l: Layout) {
    const items = this.gameData.enemigos.map((e) => [
      { text: t(e.nombre, this.idioma), bold: true },
      { text: this.atributos(e.atributos), color: COLORS.textDim },
      ...e.prioridades.map((p) => ({
        text: `${p.prioridad}. ${t(this.gameData.cartas.find((c) => c.id === p.carta)!.nombre, this.idioma)}${
          p.condiciones.length
            ? ` — si ${p.condiciones.map((c) => (c.tipo === 'vidaMenorQue' ? `vida < ${c.porcentaje} %`
              : c.tipo === 'usadaMenosDe' ? `usada < ${c.veces} veces`
              : c.tipo === 'jugadorSinMagiaJugable' ? 'rival sin Magia jugable'
              : c.tipo === 'usadaEsteTurnoMenosDe' ? `usada < ${c.veces} veces este turno`
              : `${c.objetivo === 'propio' ? '' : 'rival '}sin ${c.estado}`)).join(' y ')}`
            : ''
        }`,
      })),
    ]);
    return this.list(c, w, l, items, this.gameData.enemigos.map((e) => e.color));
  }

  private fillEstados(c: Container, w: number, l: Layout) {
    const items = this.gameData.estados.map((s) => [
      { text: `${t(s.nombre, this.idioma)} · ${s.tipo}`, bold: true, color: TIPO_ESTADO_COLOR[s.tipo] },
      { text: t(s.descripcion, this.idioma), color: COLORS.textDim },
    ]);
    return this.list(c, w, l, items);
  }

  private fillRecorridos(c: Container, w: number, l: Layout) {
    const items = this.gameData.recorridos.map((r) => [
      { text: `${t(r.nombre, this.idioma)} · ${r.tipo}  ${r.desbloqueadaAlInicio ? '' : '🔒'}`, bold: true },
      ...(r.enemigos.length
        ? [{ text: `Enemigos: ${r.enemigos.map((id) => t(this.gameData.enemigos.find((e) => e.id === id)!.nombre, this.idioma)).join(', ')}`, color: COLORS.textDim }]
        : []),
    ]);
    return this.list(c, w, l, items);
  }

  private fillDesbloqueos(c: Container, w: number, l: Layout) {
    const items = this.gameData.desbloqueos.map((d) => {
      const premios = [
        ...d.recompensas.mascotas.map((id) => `mascota ${t(this.gameData.mascotas.find((p) => p.id === id)!.nombre, this.idioma)}`),
        ...d.recompensas.cartas.map((id) => `carta ${this.nombreCarta(id)}`),
      ];
      return [
        { text: t(d.descripcion, this.idioma), bold: true },
        { text: `Desbloquea: ${premios.join(', ') || '(nada)'}`, color: COLORS.textDim },
      ];
    });
    return this.list(c, w, l, items);
  }

  private fillObjetos(c: Container, w: number, l: Layout) {
    const items = this.gameData.objetos.map((o) => [
      { text: t(o.nombre, this.idioma), bold: true },
      { text: t(o.descripcion, this.idioma), color: COLORS.textDim },
    ]);
    return this.list(c, w, l, items);
  }
}
