import Phaser from 'phaser';
import {
  borrarRanura, crearRanura, NUM_RANURAS, resumenRanura, ultimaRanura, usarRanura, type ResumenRanura,
} from '../core/guardado/ranuras';
import type { GameData } from '../data/schemas';
import { t, type Idioma } from '../i18n/texto';
import { computeLayout, type Layout } from '../layout/layout';
import { idiomaActual } from '../ui/ajustes';
import { addButton } from '../ui/button';
import { confirmar, mostrarConfiguracion } from '../ui/menus';
import { addText, COLORS, hexToNumber } from '../ui/text';

type Modo = 'inicio' | 'nueva' | 'cargar';

/** Menú principal: continuar, nueva partida, cargar partida y configuración, con 3 ranuras. */
export class MenuScene extends Phaser.Scene {
  private gameData!: GameData;
  private idioma: Idioma = 'es';
  private l!: Layout;
  private modo: Modo = 'inicio';

  constructor() {
    super('Menu');
  }

  init(datos?: { modo?: Modo }) {
    this.gameData = this.registry.get('gameData') as GameData;
    this.idioma = idiomaActual(this.gameData);
    this.modo = datos?.modo ?? 'inicio';
  }

  create() {
    const onResize = () => this.scene.restart({ modo: this.modo });
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', onResize));
    this.l = computeLayout(this.scale.width, this.scale.height);
    if (this.modo === 'inicio') this.dibujarInicio();
    else this.dibujarRanuras(this.modo);
  }

  private dibujarInicio() {
    const { margin: m, fontSize: f, width: W, height: H } = this.l;
    const titulo = addText(this, W / 2, H * 0.18, 'Tamagotchi Roguelike', { size: f * 2, bold: true, color: COLORS.accent }).setOrigin(0.5);
    addText(this, W / 2, titulo.y + titulo.height / 2 + m / 2, '(nombre provisional)', { size: f * 0.8, color: COLORS.textDim }).setOrigin(0.5, 0);
    const ultima = ultimaRanura();
    const puedeContinuar = ultima !== null && resumenRanura(this.gameData, ultima).estado === 'ok';
    const ic = this.gameData.iconos.interfaz;
    const botones: [string, () => void, string][] = [
      ...(puedeContinuar ? [['Continuar', () => this.jugar(ultima!), ic.continuar] as [string, () => void, string]] : []),
      ['Nueva partida', () => this.scene.restart({ modo: 'nueva' }), ic.nuevaPartida],
      ['Cargar partida', () => this.scene.restart({ modo: 'cargar' }), ic.cargarPartida],
      ['Configuración', () => mostrarConfiguracion(this, () => this.scene.restart()), ic.configuracion],
    ];
    let y = H * 0.38;
    for (const [texto, accion, icono] of botones) {
      const b = addButton(this, 0, y, texto, f * 1.15, accion, true, icono);
      b.x = W / 2;
      y += b.height + m;
    }
  }

  /** Lista de ranuras. En «nueva», una libre empieza partida y una ocupada pide confirmar para sobrescribir. */
  private dibujarRanuras(modo: 'nueva' | 'cargar') {
    const { margin: m, fontSize: f, width: W } = this.l;
    addText(this, m, m, modo === 'nueva' ? 'Nueva partida: elige ranura' : 'Cargar partida', { size: f * 1.3, bold: true, color: COLORS.accent });
    const volver = addButton(this, 0, m, 'Volver', f * 0.85, () => this.scene.restart({ modo: 'inicio' }), true, this.gameData.iconos.interfaz.volver);
    volver.x = W - m - volver.width / 2;
    const ancho = Math.min(W - m * 2, f * 30);
    const x = (W - ancho) / 2;
    let y = m * 2 + f * 2.5;
    for (let n = 1; n <= NUM_RANURAS; n++) y += this.dibujarRanura(n, resumenRanura(this.gameData, n), modo, x, y, ancho) + m / 2;
  }

  private dibujarRanura(n: number, r: ResumenRanura, modo: 'nueva' | 'cargar', x: number, y: number, ancho: number): number {
    const { margin: m, fontSize: f } = this.l;
    const lado = f * 3;
    const izq = x + m + lado + m;
    let lineas: string[];
    let titulo = `Ranura ${n}`;
    if (r.estado === 'vacia') lineas = ['Vacía'];
    else if (r.estado === 'danada') lineas = ['⚠ Guardado dañado: no se puede cargar.'];
    else {
      const mascota = this.gameData.mascotas.find((p) => p.id === r.mascota)!;
      const zona = r.zona ? t(this.gameData.recorridos.find((z) => z.id === r.zona)!.nombre, this.idioma) : '—';
      titulo += ` · ${t(mascota.nombre, this.idioma)}`;
      lineas = [
        `Expediciones: ${r.expediciones} · Zona: ${zona}${r.enExpedicion ? ' (en expedición)' : ''}`,
        `Jugado: ${tiempo(r.tiempoJugado)} · Guardado: ${fecha(r.ultimoGuardado)}`,
      ];
    }
    // Botones a la derecha.
    const botones: [string, () => void, boolean?][] = [];
    if (r.estado === 'ok') {
      if (modo === 'cargar') botones.push(['Cargar', () => this.jugar(n)]);
      else botones.push(['Sobrescribir', () => confirmar(this, `Sobrescribir la ranura ${n}`, 'Se borra esta partida para siempre y empiezas una nueva en su lugar.', 'Sobrescribir', () => this.nueva(n)), true]);
    } else if (r.estado === 'vacia' && modo === 'nueva') botones.push(['Empezar', () => this.nueva(n)]);
    if (r.estado !== 'vacia') {
      botones.push(['Borrar', () => confirmar(this, `Borrar la ranura ${n}`, 'La partida se borra para siempre.', 'Borrar', () => {
        borrarRanura(n);
        this.scene.restart({ modo });
      }), true]);
    }
    let derecha = x + ancho - m;
    let altoBotones = 0;
    for (const [texto, accion, peligro] of botones.reverse()) {
      const b = addButton(this, 0, y + m, texto, f * 0.85, accion);
      if (peligro) ((b.list[1] as Phaser.GameObjects.Text).setColor(COLORS.error));
      b.x = derecha - b.width / 2;
      derecha -= b.width + m / 2;
      altoBotones = Math.max(altoBotones, b.height);
    }
    const anchoTexto = derecha - izq - m / 2;
    const tt = addText(this, izq, y + m * 0.7, titulo, { size: f, bold: true, wrapWidth: anchoTexto });
    const det = addText(this, izq, tt.y + tt.height + 2, lineas.join('\n'), { size: f * 0.8, color: r.estado === 'danada' ? COLORS.error : COLORS.textDim, wrapWidth: anchoTexto });
    const alto = Math.max(det.y + det.height + m * 0.7 - y, altoBotones + m * 2, lado + m * 1.4);
    const fondo = this.add.rectangle(x, y, ancho, alto, COLORS.panelLight).setOrigin(0).setStrokeStyle(2, r.estado === 'danada' ? hexToNumber(COLORS.error) : 0x555a70);
    fondo.setDepth(-1);
    // Icono provisional: el color de la mascota activa.
    const icono = r.estado === 'ok' ? hexToNumber(this.gameData.mascotas.find((p) => p.id === r.mascota)!.color) : 0x2a2d3a;
    this.add.rectangle(x + m, y + (alto - lado) / 2, lado, lado, icono).setOrigin(0);
    return alto;
  }

  private jugar(n: number) {
    usarRanura(n);
    this.limpiarPartida();
    this.scene.start('Casa');
  }

  private nueva(n: number) {
    crearRanura(n);
    this.limpiarPartida();
    this.scene.start('Casa');
  }

  private limpiarPartida() {
    this.registry.remove('casa');
    this.registry.remove('expedicion');
  }
}

function tiempo(ms: number) {
  const min = Math.floor(ms / 60_000);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

function fecha(ms: number) {
  const d = new Date(ms);
  const dos = (x: number) => String(x).padStart(2, '0');
  return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

