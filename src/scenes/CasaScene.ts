import Phaser from 'phaser';
import {
  cambiarMascota, crearCasa, mascotasIniciales, mazoDe, mazoValido, totalMazo, type Casa,
} from '../core/casa/casa';
import { guardarCasa, leerCasa, terminarExpedicion } from '../core/casa/guardadoCasa';
import { crearExpedicion, type Expedicion } from '../core/expedicion/expedicion';
import { guardarExpedicion, leerExpedicionGuardada } from '../core/expedicion/guardado';
import type { GameData } from '../data/schemas';
import { t, type Idioma } from '../i18n/texto';
import { computeLayout, type Layout } from '../layout/layout';
import { addButton } from '../ui/button';
import { addText, COLORS, hexToNumber } from '../ui/text';

/**
 * Casa, con gráficos provisionales: mascota activa, dinero, objetos, cambiar de mascota, editar el mazo
 * y salir de expedición. Si no hay partida, primero se elige la mascota inicial.
 */
export class CasaScene extends Phaser.Scene {
  private gameData!: GameData;
  private idioma: Idioma = 'es';
  private casa: Casa | null = null;
  private l!: Layout;

  constructor() {
    super('Casa');
  }

  init() {
    this.gameData = this.registry.get('gameData') as GameData;
    this.idioma = this.gameData.config.idioma;
  }

  create() {
    const onResize = () => this.scene.restart();
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', onResize));
    this.l = computeLayout(this.scale.width, this.scale.height);

    this.casa = (this.registry.get('casa') as Casa | undefined) ?? leerCasa(this.gameData);
    if (!this.casa) return this.mostrarNuevaPartida();
    this.registry.set('casa', this.casa);

    const exp = (this.registry.get('expedicion') as Expedicion | undefined) ?? leerExpedicionGuardada(this.gameData);
    if (exp?.resultado) {
      // Terminada pero sin cobrar (por ejemplo, el juego se cerró justo al acabar): se cobra una sola vez.
      terminarExpedicion(exp, this.casa);
      this.registry.remove('expedicion');
    } else if (exp) {
      // Una expedición a medias: el mapa ofrece continuarla.
      this.scene.start('Mapa');
      return;
    }
    this.dibujarCasa();
  }

  private def(id: string) {
    return this.gameData.mascotas.find((m) => m.id === id)!;
  }

  // ---------- Casa ----------

  private dibujarCasa() {
    const casa = this.casa!;
    const { margin: m, fontSize: f, width: W, height: H } = this.l;
    const mascota = this.def(casa.mascotaActiva);
    addText(this, m, m, 'Casa', { size: f * 1.4, bold: true, color: COLORS.accent });
    const datos = addButton(this, 0, m, 'Datos', f * 0.8, () => {
      this.registry.set('volver', { escena: 'Casa' });
      this.scene.start('DataDebug');
    });
    datos.x = W - m - datos.width / 2;
    addText(this, m, m + f * 2.2, `Dinero ${casa.dinero}`, { size: f });

    const lado = Math.min(W, H) * 0.28;
    const horizontal = W > H;
    const cx = horizontal ? W * 0.3 : W / 2;
    const cy = horizontal ? H / 2 : m + f * 4 + lado / 2;
    this.add.rectangle(cx, cy, lado, lado, hexToNumber(mascota.color)).setStrokeStyle(3, 0xffffff, 0.3);
    addText(this, cx, cy + lado / 2 + m / 2, t(mascota.nombre, this.idioma), { size: f * 1.2, bold: true }).setOrigin(0.5, 0);
    const objetos = casa.objetos.length
      ? casa.objetos.map((id) => t(this.gameData.objetos.find((o) => o.id === id)!.nombre, this.idioma)).join(', ')
      : 'ninguno';
    addText(this, cx, cy + lado / 2 + m / 2 + f * 1.8, `Objetos: ${objetos}`, { size: f * 0.8, color: COLORS.textDim, wrapWidth: horizontal ? W * 0.5 : W - m * 2 }).setOrigin(0.5, 0).setAlign('center');

    // Botones: a la derecha en horizontal, debajo en vertical.
    const mazo = mazoDe(casa, this.gameData, casa.mascotaActiva);
    const valido = mazoValido(this.gameData, mazo);
    const rutas = this.gameData.recorridos.filter((r) => r.tipo === 'ruta' && r.desbloqueadaAlInicio && r.mapa);
    const botones: [string, () => void, boolean][] = [
      ...rutas.map((r): [string, () => void, boolean] => [`Expedición: ${t(r.nombre, this.idioma)}`, () => this.salir(r.id), valido]),
      [`Mazo (${totalMazo(mazo)}/${this.gameData.balance.mazo.tamano})`, () => this.scene.start('Mazo'), true],
      ['Cambiar mascota', () => this.mostrarCambiarMascota(), casa.desbloqueadas.length > 1],
    ];
    const bx = horizontal ? W * 0.72 : W / 2;
    let by = horizontal ? H / 2 - botones.length * f * 1.6 : cy + lado / 2 + m + f * 4.5;
    for (const [texto, accion, activo] of botones) {
      const b = addButton(this, 0, by, texto, f, accion, activo);
      b.x = bx;
      by += b.height + m / 2;
    }
    if (!valido) {
      addText(this, bx, by, `El mazo debe tener ${this.gameData.balance.mazo.tamano} cartas para salir.`, { size: f * 0.8, color: COLORS.error, wrapWidth: horizontal ? W * 0.4 : W - m * 2 }).setOrigin(0.5, 0).setAlign('center');
    }
  }

  private salir(ruta: string) {
    const casa = this.casa!;
    let semilla = Math.floor(Math.random() * 2 ** 32);
    // La semilla identifica la expedición al cobrarla: nunca la misma que la última cobrada.
    while (semilla === casa.ultimaExpedicion) semilla = Math.floor(Math.random() * 2 ** 32);
    const exp = crearExpedicion(this.gameData, ruta, casa.mascotaActiva, semilla, mazoDe(casa, this.gameData, casa.mascotaActiva));
    this.registry.set('expedicion', exp);
    guardarExpedicion(exp);
    this.scene.start('Mapa');
  }

  // ---------- Paneles ----------

  /** Panel centrado con fondo que bloquea lo de detrás; devuelve dónde escribir. */
  private panel(anchoMax: number) {
    const { width: W, height: H, margin: m } = this.l;
    const ancho = Math.min(W - m * 2, anchoMax);
    const capa = this.add.container(0, 0).setDepth(100);
    capa.add(this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive());
    const fondo = this.add.rectangle((W - ancho) / 2, 0, ancho, 10, 0x14151b, 0.98).setOrigin(0).setStrokeStyle(2, hexToNumber(COLORS.accent));
    capa.add(fondo);
    return { capa, fondo, x: (W - ancho) / 2, ancho };
  }

  private cerrarPanel(capa: Phaser.GameObjects.Container, fondo: Phaser.GameObjects.Rectangle, abajo: number) {
    const { height: H, margin: m } = this.l;
    fondo.height = abajo + m;
    fondo.setSize(fondo.width, fondo.height);
    const dy = Math.max(m / 2, (H - fondo.height) / 2);
    capa.list.slice(1).forEach((o) => { (o as unknown as { y: number }).y += dy; });
  }

  /** Una fila tocable con un cuadro del color de la mascota y su resumen. */
  private filaMascota(capa: Phaser.GameObjects.Container, x: number, y: number, ancho: number, id: string, marcada: boolean, accion: () => void) {
    const { margin: m, fontSize: f } = this.l;
    const d = this.def(id);
    const a = d.atributos;
    const lado = f * 2.6;
    const nombre = addText(this, x + lado + m * 1.5, y + m / 2, `${t(d.nombre, this.idioma)}${marcada ? '  ✓' : ''}`, { size: f, bold: true });
    const detalle = addText(this, nombre.x, nombre.y + nombre.height + 2,
      `Vida ${a.vidaMaxima} · Concentración ${a.concentracion} · Velocidad ${a.velocidad} · Armadura ${a.armadura}\n${d.pasivas.map((p) => t(p.nombre, this.idioma)).join(', ')}`,
      { size: f * 0.75, color: COLORS.textDim, wrapWidth: ancho - lado - m * 2.5 });
    const alto = Math.max(lado + m, detalle.y + detalle.height + m / 2 - y);
    const fondo = this.add.rectangle(x, y, ancho, alto, marcada ? 0x4a4e62 : COLORS.panelLight).setOrigin(0).setStrokeStyle(2, marcada ? hexToNumber(COLORS.accent) : 0x555a70)
      .setInteractive({ useHandCursor: true }).on('pointerup', accion);
    const cuadro = this.add.rectangle(x + m / 2, y + (alto - lado) / 2, lado, lado, hexToNumber(d.color)).setOrigin(0);
    capa.add([fondo, cuadro, nombre, detalle]);
    return alto;
  }

  private mostrarNuevaPartida() {
    const { margin: m, fontSize: f } = this.l;
    const { capa, fondo, x, ancho } = this.panel(f * 30);
    const titulo = addText(this, x + m, m, 'Nueva partida', { size: f * 1.3, bold: true, color: COLORS.accent });
    const texto = addText(this, x + m, titulo.y + titulo.height + m / 2, 'Elige tu mascota. Luego podrás cambiarla en casa.', { size: f * 0.9, wrapWidth: ancho - m * 2 });
    capa.add([titulo, texto]);
    let y = texto.y + texto.height + m;
    for (const id of mascotasIniciales(this.gameData)) {
      y += this.filaMascota(capa, x + m, y, ancho - m * 2, id, false, () => {
        const casa = crearCasa(this.gameData, id);
        guardarCasa(casa);
        this.registry.set('casa', casa);
        this.scene.restart();
      }) + m / 2;
    }
    this.cerrarPanel(capa, fondo, y);
  }

  private mostrarCambiarMascota() {
    const casa = this.casa!;
    const { margin: m, fontSize: f } = this.l;
    const { capa, fondo, x, ancho } = this.panel(f * 30);
    const titulo = addText(this, x + m, m, 'Cambiar mascota', { size: f * 1.3, bold: true, color: COLORS.accent });
    capa.add(titulo);
    let y = titulo.y + titulo.height + m;
    for (const id of casa.desbloqueadas) {
      y += this.filaMascota(capa, x + m, y, ancho - m * 2, id, id === casa.mascotaActiva, () => {
        cambiarMascota(casa, id);
        guardarCasa(casa);
        this.scene.restart();
      }) + m / 2;
    }
    const cerrar = addButton(this, 0, y, 'Cerrar', f * 0.9, () => capa.destroy());
    cerrar.x = x + ancho / 2;
    capa.add(cerrar);
    this.cerrarPanel(capa, fondo, y + cerrar.height);
  }
}
