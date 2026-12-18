import Phaser from 'phaser';
import { Combate, type Combatiente, type Evento } from '../core/combat/combat';
import { describeEffect } from '../core/effects/describe';
import { empezarCombate, terminarCombate, type Expedicion } from '../core/expedicion/expedicion';
import { guardarExpedicion } from '../core/expedicion/guardado';
import { crearFlujos } from '../core/rng';
import {
  aplicarOrden, cartaBajoPuntero, indiceTrasMover, motivoBloqueo, motivoCambioMano, moverCarta, objetivosValidos, ordenarMano,
  posicionEnMano, posicionesAbanico, soltarCarta, tocarCarta, tocarCriatura, type Accion, type EstadoMano, type Pose, type Zona,
} from '../core/ui/interaccion';
import type { Animaciones, GameData } from '../data/schemas';
import { t, type Idioma } from '../i18n/texto';
import { computeLayout, type Layout } from '../layout/layout';
import { idiomaActual, leerAjustes, type Ajustes } from '../ui/ajustes';
import { addButton } from '../ui/button';
import { dialogo, mostrarPausa } from '../ui/menus';
import { addIcono, addText, COLORS, hexToNumber } from '../ui/text';

type Container = Phaser.GameObjects.Container;
type Text = Phaser.GameObjects.Text;
type Rect = Phaser.Geom.Rectangle;
type Movimiento = Exclude<keyof Animaciones['movimientos'], '_nota'>;

/** shortcut: siempre el perro hasta que exista el menú de casa (la mascota que se cuida en casa). */
export const MASCOTA = 'perro';
const REGISTRO_MAX = 60;
const COLOR_TIPO_CARTA = { ataque: 0xd86a5a, magia: 0x6a8ad8 };
const COLOR_TIPO_ESTADO: Record<string, string> = { negativo: COLORS.error, positivo: COLORS.ok, especial: COLORS.accent };
const ACENTO = hexToNumber(COLORS.accent);

// Capas de dibujo (de atrás hacia delante).
const Z = { ui: 0, cartas: 100, tooltip: 2400, panel: 2500, arrastre: 3000, depuracion: 3500, aviso: 3700, fin: 4000 };

interface VistaCarta {
  id: string;
  cont: Container;
  bg: Phaser.GameObjects.Rectangle;
  textos: Text[];
  /** Pose a la que tienden las animaciones; update() le suma balanceo y sacudida. */
  base: { x: number; y: number; angulo: number; escala: number };
  sacudida: { x: number };
  fase: number;
  /** Amplitud del balanceo: 1 en reposo, 0 quieta (hover o seleccionada). Se anima para no dar saltos. */
  balanceo: { f: number };
  quieta: boolean;
  /** Un tween o el arrastre mueven el contenedor directamente. */
  libre: boolean;
}

interface Medidas {
  l: Layout;
  cartaW: number;
  cartaH: number;
  baseY: number;
  manoArriba: number;
  filaBotonesY: number;
  mazo: Rect;
  criaturas: Map<string, Rect>;
}

/**
 * Combate con gráficos provisionales.
 * Las decisiones (qué hace cada toque o arrastre) vienen de core/ui/interaccion.ts;
 * esta escena solo las ejecuta en el motor y las anima con los valores de data/animaciones.json.
 */
export class CombatScene extends Phaser.Scene {
  private gameData!: GameData;
  private anim!: Animaciones;
  private idioma: Idioma = 'es';
  private ajustes!: Ajustes;
  private combate: Combate | null = null;
  private semilla = 0;
  private numEnemigos = 1;
  private enExpedicion = false;
  private registro: string[] = [];
  private tiradas: string[] = [];

  private vistas: VistaCarta[] = [];
  private estado: EstadoMano = { seleccion: null };
  private hover: number | null = null;
  private panel: string | null = null;
  private ocupado = false;
  private depuracion = false;

  private m!: Medidas;
  private capaUI!: Container;
  private capaPanel: Container | null = null;
  private capaTooltip: Container | null = null;
  private capaOverlay: Container | null = null;
  private aviso: Text | null = null;
  /** Zona invisible que detecta qué carta hay bajo el puntero (hover, toque y arrastre). */
  private zonaMano: Phaser.GameObjects.Zone | null = null;
  /** Carta bajo el puntero al pulsar, y la que se está arrastrando. */
  private pulsada: number | null = null;
  private arrastrada: VistaCarta | null = null;
  private capaEfectos: Container | null = null;
  private capaSalto: Phaser.GameObjects.Rectangle | null = null;

  constructor() {
    super('Combate');
  }

  /** expedicion: el combate es el del nodo actual del mapa. seguir: volver al combate en curso (por ejemplo, desde Datos). */
  init(datos?: { expedicion?: boolean; seguir?: boolean }) {
    this.enExpedicion = !!datos?.expedicion;
    if (!datos?.seguir) this.combate = null;
    this.gameData = this.registry.get('gameData') as GameData;
    this.anim = this.gameData.animaciones;
    this.idioma = idiomaActual(this.gameData);
    this.ajustes = leerAjustes();
  }

  create() {
    this.input.dragDistanceThreshold = this.anim.arrastre.umbral;
    this.input.on('pointerup', (_p: Phaser.Input.Pointer, tocados: unknown[]) => {
      if (tocados.length === 0) this.tocarVacio();
    });
    const onResize = () => this.reconstruir(false);
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', onResize);
      this.vistas = [];
    });
    if (this.combate) this.reconstruir(false);
    else this.nuevoCombate();
  }

  update(time: number) {
    const b = this.anim.balanceo;
    const animar = !this.ajustes.reducirAnimaciones;
    for (const v of this.vistas) {
      if (v.libre) continue;
      let angulo = v.base.angulo;
      let y = v.base.y;
      if (animar) {
        const fase = (time / b.periodo) * Math.PI * 2 + v.fase;
        angulo += Math.sin(fase) * b.grados * v.balanceo.f;
        y += Math.cos(fase) * b.pixeles * v.balanceo.f;
      }
      v.cont.setPosition(v.base.x + v.sacudida.x, y).setAngle(angulo).setScale(v.base.escala);
    }
  }

  // ---------- Ciclo del combate ----------

  private nuevoCombate() {
    let opciones;
    if (this.enExpedicion) {
      const exp = this.registry.get('expedicion') as Expedicion;
      this.semilla = exp.semilla;
      if (exp.combate) return this.reanudarCombate(exp);
      opciones = empezarCombate(exp);
      this.numEnemigos = opciones.enemigos.length;
    } else {
      this.semilla = Math.floor(Math.random() * 2 ** 32);
      opciones = { mascota: MASCOTA, enemigos: Array<string>(this.numEnemigos).fill('paloma'), rng: crearFlujos(this.semilla).combate };
    }
    const { combate, eventos } = Combate.iniciar(this.gameData, opciones);
    this.combate = combate;
    // Empezar ya gasta los estados pendientes y mueve el azar: se guarda enseguida.
    this.guardarCombate();
    this.registro = [];
    this.tiradas = [];
    this.reconstruir(false);
    // Si un enemigo empieza la ronda, sus cartas se ven antes de que entre la mano.
    for (const v of this.vistas.splice(0)) v.cont.destroy();
    this.trasAccion(eventos);
  }

  /** Sigue el combate guardado de la expedición exactamente donde se dejó. */
  private reanudarCombate(exp: Expedicion) {
    this.combate = Combate.restaurar(this.gameData, exp.combate!, exp.rngCombate);
    this.numEnemigos = this.combate.combatientes.length - 1;
    this.registro = [];
    this.tiradas = [];
    this.reconstruir(false);
    if (!exp.guinoMostrado) {
      // Guiño sin efecto, una vez por expedición: la mascota se burla de la interrupción.
      exp.guinoMostrado = true;
      guardarExpedicion(exp);
      const frases = this.gameData.frases.reanudarCombate;
      this.decir(t(frases[Math.floor(Math.random() * frases.length)], this.idioma));
    }
  }

  /** Bocadillo sobre la mascota durante unos segundos. */
  private decir(texto: string) {
    const r = this.m.criaturas.get('mascota');
    const { fontSize: f, margin: m, width: W } = this.m.l;
    const x = r ? r.centerX : W / 2;
    const y = r ? r.y - m / 2 : m * 6;
    const txt = addText(this, 0, 0, texto, { size: f * 0.9, wrapWidth: Math.min(W - m * 2, f * 16) }).setOrigin(0.5, 1).setAlign('center');
    const caja = this.add.rectangle(0, 0, txt.width + m, txt.height + m / 1.5, 0xffffff, 0.95).setOrigin(0.5, 1).setStrokeStyle(2, ACENTO);
    txt.setColor('#1b1c22').setY(-m / 3);
    const cx = Phaser.Math.Clamp(x, caja.width / 2 + m / 2, W - caja.width / 2 - m / 2);
    const globo = this.add.container(cx, Math.max(caja.height + m / 2, y), [caja, txt]).setDepth(Z.tooltip + 1);
    this.time.delayedCall(4500, () => this.tweens.add({ targets: globo, alpha: 0, duration: 400, onComplete: () => globo.destroy() }));
  }

  /** Guarda el combate de la expedición tras cada acción (las del enemigo van dentro), con su azar. */
  private guardarCombate() {
    const exp = this.registry.get('expedicion') as Expedicion | undefined;
    if (!this.enExpedicion || !exp || exp.pendiente !== 'combate' || !this.combate) return;
    exp.combate = this.combate.aGuardado();
    guardarExpedicion(exp);
  }

  /** Rehace todo para el tamaño de pantalla actual. Con `desdeMazo`, la mano entra volando desde el mazo. */
  private reconstruir(desdeMazo: boolean) {
    this.tweens.killAll();
    for (const v of this.vistas) v.cont.destroy();
    this.vistas = [];
    this.estado.seleccion = null;
    this.hover = null;
    this.panel = null;
    this.ocupado = false;
    this.arrastrada = null;
    this.aviso?.destroy();
    this.capaEfectos?.destroy();
    this.capaEfectos = null;
    this.capaSalto?.destroy();
    this.capaSalto = null;
    this.capaUI?.destroy();
    this.capaUI = this.add.container(0, 0).setDepth(Z.ui);
    this.medir();
    this.refrescarUI();
    this.sincronizarMano(desdeMazo);
    this.crearZonaMano();
    this.mostrarTooltip();
    this.mostrarPanel();
  }

  private medir() {
    const l = computeLayout(this.scale.width, this.scale.height);
    const { margin: m, fontSize: f, width: W, height: H } = l;
    const filaH = f * 2.6;
    const filaBotonesY = H - m - filaH;
    const { altoMaxPantalla, anchoMaxVertical, proporcion } = this.anim.carta;
    const cartaH = Math.min(H * altoMaxPantalla, W * (l.orientation === 'vertical' ? anchoMaxVertical : 1 / 3.2) * proporcion, f * 13);
    const cartaW = cartaH / this.anim.carta.proporcion;
    // Hueco para la caída del abanico, el giro de las cartas de los extremos y el balanceo.
    const baseY = filaBotonesY - m - cartaH / 2 - cartaH * this.anim.abanico.caida - cartaW * Math.sin((this.anim.abanico.giroMaximo * Math.PI) / 180) / 2;
    const mazoW = filaH * 1.8;
    this.m = {
      l, cartaW, cartaH, baseY, filaBotonesY,
      manoArriba: baseY - cartaH / 2 - m,
      mazo: new Phaser.Geom.Rectangle(W - m - mazoW, filaBotonesY, mazoW, filaH),
      criaturas: new Map(),
    };
  }

  private duracion(nombre: Movimiento | number): number {
    if (this.ajustes.reducirAnimaciones) return 0;
    const ms = typeof nombre === 'number' ? nombre : this.anim.movimientos[nombre].duracion;
    return ms * (this.ajustes.velocidad === 'rapida' ? this.anim.velocidadRapida : 1);
  }

  private tween(objetivo: object, props: Record<string, number>, mov: Movimiento, extra: Partial<Phaser.Types.Tweens.TweenBuilderConfig> = {}) {
    this.tweens.killTweensOf(objetivo);
    const duration = this.duracion(mov);
    if (duration === 0 && !extra.delay) {
      Object.assign(objetivo, props);
      (extra.onComplete as (() => void) | undefined)?.();
      return;
    }
    const curva = this.anim.movimientos[mov].curva;
    this.tweens.add({
      targets: objetivo, ...props, duration, ease: curva,
      easeParams: curva.startsWith('Back') ? [this.anim.rebote] : undefined,
      ...extra,
    });
  }

  // ---------- Cartas ----------

  private poses(): Pose[] {
    const { l, cartaW, cartaH, baseY } = this.m;
    return posicionesAbanico(this.vistas.length,
      { ancho: l.width, margen: l.margin, baseY, cartaW, cartaH, hover: this.hover, seleccion: this.estado.seleccion }, this.anim);
  }

  /** Lleva cada carta a su sitio en el abanico. `retrasos` escalona las que acaban de robarse. */
  private recolocar(mov: Movimiento, retrasos = new Map<VistaCarta, number>()) {
    const poses = this.poses();
    this.vistas.forEach((v, i) => {
      if (v.libre) return;
      const p = poses[i];
      v.cont.setDepth(Z.cartas + p.profundidad);
      const delay = retrasos.get(v);
      this.tween(v.base, { x: p.x, y: p.y, angulo: p.angulo, escala: p.escala }, delay === undefined ? mov : 'robar', delay ? { delay } : {});
      // La carta con hover o seleccionada se queda quieta; al soltarla retoma el balanceo poco a poco.
      const quieta = i === this.hover || i === this.estado.seleccion;
      if (quieta !== v.quieta) {
        v.quieta = quieta;
        this.tweens.killTweensOf(v.balanceo);
        this.tweens.add({
          targets: v.balanceo, f: quieta ? 0 : 1, ease: 'Sine.easeInOut',
          duration: Math.max(1, this.duracion(quieta ? this.anim.balanceo.detener : this.anim.balanceo.retomar)),
        });
      }
    });
  }

  /** Poses del abanico sin hover ni selección: fijan la franja de cada carta para detectarla. */
  private reposo(): Pose[] {
    const { l, cartaW, cartaH, baseY } = this.m;
    return posicionesAbanico(this.vistas.length,
      { ancho: l.width, margen: l.margin, baseY, cartaW, cartaH, hover: null, seleccion: null }, this.anim);
  }

  /**
   * Carta bajo el puntero, o null. En la franja de la mano decide la x (la carta con el centro más cercano),
   * no lo que se dibuja encima; por arriba de la franja, solo la seleccionada, que sube más.
   */
  private cartaEn(x: number, y: number): number | null {
    if (this.vistas.length === 0) return null;
    const { cartaW, cartaH, baseY } = this.m;
    const p = this.anim.poses;
    const arriba = baseY - cartaH * (p.hoverEscala / 2 + p.hoverSubida);
    const sel = this.estado.seleccion;
    if (y < arriba) {
      return sel !== null && this.vistas[sel] && !this.vistas[sel].libre && this.vistas[sel].cont.getBounds().contains(x, y) ? sel : null;
    }
    const reposo = this.reposo();
    if (y > baseY + cartaH * (0.5 + this.anim.abanico.caida) || x < reposo[0].x - cartaW / 2 || x > reposo[reposo.length - 1].x + cartaW / 2) return null;
    return cartaBajoPuntero(reposo, x, this.hover, this.anim.hover.histeresis);
  }

  /** Una sola zona invisible sobre la mano recibe hover, toques y arrastres; las cartas solo se dibujan. */
  private crearZonaMano() {
    this.zonaMano?.destroy();
    const { width: W, height: H } = this.m.l;
    const zona = this.add.zone(0, 0, W, H).setOrigin(0).setDepth(Z.cartas + 1500);
    this.zonaMano = zona;
    zona.setInteractive({
      hitArea: new Phaser.Geom.Rectangle(0, 0, W, H),
      hitAreaCallback: (_r: Rect, x: number, y: number) => this.arrastrada !== null || this.cartaEn(x, y) !== null,
      useHandCursor: true,
    });
    this.input.setDraggable(zona);
    const indice = (v: VistaCarta) => this.vistas.indexOf(v);

    zona.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch || p.isDown || this.ocupado) return;
      const i = this.cartaEn(p.x, p.y);
      if (i !== this.hover) {
        this.hover = i;
        this.recolocar('hover');
      }
    });
    zona.on('pointerout', () => {
      if (this.hover === null || this.arrastrada) return;
      this.hover = null;
      this.recolocar('hover');
    });
    zona.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.pulsada = this.ocupado ? null : this.cartaEn(p.x, p.y);
    });
    zona.on('pointerup', () => {
      const i = this.pulsada;
      this.pulsada = null;
      if (i === null || this.ocupado || !this.vistas[i]) return;
      this.ejecutar(tocarCarta(this.estado, this.combate!, this.gameData, i), this.vistas[i]);
    });
    zona.on('dragstart', () => {
      const v = this.pulsada === null ? undefined : this.vistas[this.pulsada];
      this.pulsada = null; // ya no es un toque
      if (!v || this.ocupado) return;
      this.arrastrada = v;
      v.libre = true;
      this.hover = null;
      this.tweens.killTweensOf(v.base);
      v.cont.setDepth(Z.arrastre).setAngle(0).setScale(this.anim.poses.arrastreEscala);
      this.recolocar('hover');
    });
    zona.on('drag', (p: Phaser.Input.Pointer) => {
      const v = this.arrastrada;
      if (!v || this.ocupado) return;
      v.cont.setPosition(p.x, p.y);
      const de = indice(v);
      const destino = this.zonaEn(p.x, p.y);
      this.resaltarZona(destino, de);
      if (destino.tipo === 'mano') {
        const a = posicionEnMano(this.poses(), p.x);
        if (a !== de) {
          moverCarta(this.combate!.mazo.mano, de, a);
          moverCarta(this.vistas, de, a);
          this.estado.seleccion = indiceTrasMover(this.estado.seleccion, de, a);
          this.recolocar('reacomodar');
        }
      }
    });
    zona.on('dragend', (p: Phaser.Input.Pointer) => {
      const v = this.arrastrada;
      this.arrastrada = null;
      if (!v) return;
      Object.assign(v.base, { x: v.cont.x, y: v.cont.y, angulo: 0, escala: v.cont.scale });
      v.libre = false;
      this.resaltarZona(null, -1);
      if (this.ocupado) return this.recolocar('volver');
      this.ejecutar(soltarCarta(this.combate!, this.gameData, indice(v), this.zonaEn(p.x, p.y)), v);
    });
  }

  /** Crea las vistas que faltan para que coincidan con la mano del motor; si no coinciden, rehace la mano. */
  private sincronizarMano(desdeMazo: boolean) {
    const mano = this.combate!.mazo.mano;
    if (this.vistas.some((v, i) => v.id !== mano[i])) {
      for (const v of this.vistas) v.cont.destroy();
      this.vistas = [];
    }
    const nuevas = new Map<VistaCarta, number>();
    const mazo = this.m.mazo;
    for (let i = this.vistas.length; i < mano.length; i++) {
      const v = this.crearVista(mano[i]);
      if (desdeMazo) {
        Object.assign(v.base, { x: mazo.centerX, y: mazo.centerY, angulo: -20, escala: 0.35 });
        nuevas.set(v, this.duracion(this.anim.esperaEntreRobos) * nuevas.size);
      }
      this.vistas.push(v);
    }
    this.refrescarCartas();
    this.recolocar('reacomodar', nuevas);
    if (!desdeMazo && nuevas.size === 0) this.recolocarAlInstante();
  }

  private recolocarAlInstante() {
    const poses = this.poses();
    this.vistas.forEach((v, i) => {
      this.tweens.killTweensOf(v.base);
      Object.assign(v.base, { x: poses[i].x, y: poses[i].y, angulo: poses[i].angulo, escala: poses[i].escala });
    });
  }

  private crearVista(id: string): VistaCarta {
    const { cont, bg, textos } = this.dibujarCarta(id);
    return {
      id, cont, bg, textos,
      base: { x: 0, y: 0, angulo: 0, escala: 1 }, sacudida: { x: 0 },
      fase: Math.random() * Math.PI * 2, balanceo: { f: 1 }, quieta: false, libre: false,
    };
  }

  /** Dibujo de una carta (provisional: rectángulo y texto), centrado en su contenedor. */
  private dibujarCarta(id: string) {
    const carta = this.carta(id);
    const { cartaW: w, cartaH: h } = this.m;
    const pad = w * 0.07;
    const fs = Math.max(9, w / 9);
    const bg = this.add.rectangle(0, 0, w, h, COLORS.panelLight).setStrokeStyle(3, COLOR_TIPO_CARTA[carta.tipo]);
    const nombre = addText(this, -w / 2 + pad, -h / 2 + pad, t(carta.nombre, this.idioma), { size: fs, bold: true, wrapWidth: w - pad * 2 - fs * 1.6 });
    const coste = addText(this, w / 2 - pad, -h / 2 + pad, String(carta.coste), { size: fs * 1.1, bold: true, color: COLORS.accent }).setOrigin(1, 0);
    const iconos = this.gameData.iconos;
    const tipoY = nombre.y + nombre.height + 2;
    const iconoTipo = addIcono(this, -w / 2 + pad, tipoY, iconos.tiposCarta[carta.tipo], fs * 0.85, COLORS.textDim);
    const tipo = addText(this, iconoTipo.x + iconoTipo.width + 2, tipoY, carta.tipo === 'ataque' ? 'Ataque · fin de turno' : 'Magia',
      { size: fs * 0.7, color: COLORS.textDim, wrapWidth: w - pad * 2 - iconoTipo.width });
    // Cada efecto en su fila, con su icono (aplicarEstado usa el del estado).
    const textos: Phaser.GameObjects.Text[] = [nombre, coste, iconoTipo, tipo];
    let y = tipo.y + tipo.height + pad / 2;
    const anchoIcono = fs * 1.05;
    for (const e of carta.efectos) {
      const nombreIcono = e.tipo === 'aplicarEstado' ? this.estadoDef(e.estado)?.icono : iconos.efectos[e.tipo];
      const linea = addText(this, -w / 2 + pad + anchoIcono, y, describeEffect(e, this.gameData.estados, this.idioma), { size: fs * 0.78, wrapWidth: w - pad * 2 - anchoIcono });
      textos.push(linea);
      if (nombreIcono) textos.push(addIcono(this, -w / 2 + pad, y, nombreIcono, fs * 0.95));
      y += linea.height + 2;
    }
    const cont = this.add.container(0, 0, [bg, ...textos]).setSize(w, h);
    return { cont, bg, textos };
  }

  /** Apaga las cartas que no se pueden jugar y resalta la seleccionada. */
  private refrescarCartas() {
    this.vistas.forEach((v, i) => {
      const jugable = !motivoBloqueo(this.combate!, this.gameData, i, this.idioma);
      v.textos[1].setText(String(this.combate!.coste(this.combate!.mascota, v.id))); // Concentrado deja la Magia en 0
      v.bg.setFillStyle(jugable ? COLORS.panelLight : COLORS.panel);
      for (const txt of v.textos) txt.setAlpha(jugable ? 1 : 0.45);
      const tipo = this.carta(v.id).tipo;
      v.bg.setStrokeStyle(i === this.estado.seleccion ? 4 : 3, i === this.estado.seleccion ? ACENTO : COLOR_TIPO_CARTA[tipo]);
    });
  }

  private sacudir(v: VistaCarta) {
    const s = this.anim.sacudida;
    if (this.ajustes.reducirAnimaciones || s.veces === 0) return;
    this.tweens.killTweensOf(v.sacudida);
    v.sacudida.x = 0;
    this.tweens.add({
      targets: v.sacudida, x: s.distancia, duration: this.duracion(s.duracion), yoyo: true,
      repeat: s.veces - 1, ease: 'Sine.easeInOut', onComplete: () => { v.sacudida.x = 0; },
    });
  }

  // ---------- Gestos → acciones ----------

  private zonaEn(x: number, y: number): Zona {
    for (const [id, r] of this.m.criaturas) {
      const cb = this.combate!.combatiente(id);
      if (cb.bando === 'enemigo' && r.contains(x, y) && cb.salud > 0) return { tipo: 'enemigo', id };
    }
    return y > this.m.manoArriba ? { tipo: 'mano' } : { tipo: 'arriba' };
  }

  private resaltado: Phaser.GameObjects.Rectangle | null = null;

  /** Durante el arrastre, marca dónde caería la carta. */
  private resaltarZona(zona: Zona | null, i: number) {
    this.resaltado?.destroy();
    this.resaltado = null;
    if (!zona) return;
    let r: Rect | undefined;
    if (zona.tipo === 'enemigo') r = this.m.criaturas.get(zona.id);
    else if (zona.tipo === 'arriba' && i >= 0 && !objetivosValidos(this.combate!, this.gameData, i).length) {
      const { l } = this.m;
      r = new Phaser.Geom.Rectangle(l.margin, l.margin, l.width - l.margin * 2, this.m.manoArriba - l.margin);
    }
    if (r) this.resaltado = this.add.rectangle(r.x, r.y, r.width, r.height, ACENTO, 0.12).setOrigin(0).setStrokeStyle(3, ACENTO).setDepth(Z.arrastre - 1);
  }

  private tocarVacio() {
    if (this.ocupado) return;
    if (this.panel) { this.panel = null; this.mostrarPanel(); }
    if (this.estado.seleccion !== null) this.seleccionar(null);
  }

  private ejecutar(accion: Accion, v?: VistaCarta, porMouse = false): void {
    switch (accion.tipo) {
      case 'nada':
        if (v) this.recolocar('volver');
        return;
      case 'seleccionar':
        return this.seleccionar(accion.indice);
      case 'volver':
        return this.recolocar('volver');
      case 'rechazar':
        this.recolocar('volver');
        this.sacudir(this.vistas[accion.indice]);
        return this.avisar(accion.motivo);
      case 'panel':
        this.panel = porMouse || this.panel !== accion.id ? accion.id : null;
        return this.mostrarPanel();
      case 'jugar':
        return this.jugar(accion.indice, accion.objetivo);
    }
  }

  private seleccionar(i: number | null) {
    this.estado.seleccion = i;
    this.refrescarCartas();
    this.recolocar('seleccionar');
    this.mostrarTooltip();
    this.refrescarUI();
  }

  private jugar(i: number, objetivo?: string): void {
    const c = this.combate!;
    const carta = this.carta(c.mazo.mano[i]);
    let eventos: Evento[];
    try {
      eventos = c.jugarCarta(i, objetivo);
    } catch (e) {
      return this.ejecutar({ tipo: 'rechazar', indice: i, motivo: e instanceof Error ? e.message : String(e) });
    }
    this.guardarCombate();
    const [v] = this.vistas.splice(i, 1);
    this.estado.seleccion = null;
    this.hover = null;
    this.mostrarTooltip();
    const destino = this.m.criaturas.get(objetivo ?? (carta.objetivo === 'propio' ? 'mascota' : '')) ?? new Phaser.Geom.Rectangle(this.m.l.width / 2, this.m.manoArriba / 2, 0, 0);
    this.volarYQuitar(v, destino.centerX, destino.centerY, 'jugar');
    this.recolocar('reacomodar');
    this.ocupado = true;
    this.time.delayedCall(this.duracion('jugar'), () => {
      this.ocupado = false;
      this.trasAccion(eventos);
    });
  }

  /** Toda la mano vuela al mazo y entran las cartas nuevas. */
  private cambiarMano() {
    if (this.ocupado) return;
    const motivo = motivoCambioMano(this.combate!);
    if (motivo) return this.avisar(motivo);
    const eventos = this.combate!.cambiarMano();
    this.guardarCombate();
    for (const v of this.vistas.splice(0)) this.volarYQuitar(v, this.m.mazo.centerX, this.m.mazo.centerY, 'cambiarMano');
    this.estado.seleccion = null;
    this.hover = null;
    this.mostrarTooltip();
    this.ocupado = true;
    this.time.delayedCall(this.duracion('cambiarMano'), () => {
      this.ocupado = false;
      this.trasAccion(eventos);
    });
  }

  private volarYQuitar(v: VistaCarta, x: number, y: number, mov: Movimiento) {
    v.libre = true;
    this.tweens.killTweensOf(v.base);
    v.cont.disableInteractive().setDepth(Z.arrastre);
    this.tween(v.cont, { x, y, angle: 0, scale: 0.35, alpha: 0.3 }, mov, { onComplete: () => v.cont.destroy() });
  }

  private terminarTurno() {
    if (this.ocupado) return;
    let eventos: Evento[];
    try {
      eventos = this.combate!.terminarTurno();
    } catch (e) {
      return this.avisar(e instanceof Error ? e.message : String(e));
    }
    this.guardarCombate();
    this.estado.seleccion = null;
    this.mostrarTooltip();
    this.trasAccion(eventos);
  }

  /**
   * Tras una acción del motor: registro, efectos flotantes, cartas de los enemigos una tras otra
   * y, al final, interfaz al día, cartas robadas y fin del combate.
   */
  private trasAccion(eventos: Evento[]) {
    this.anotar(eventos);
    this.panel = null;
    this.mostrarPanel();
    const c = this.combate!;
    // Cada carta de enemigo empieza un paso con los eventos que causa; lo anterior es de la acción del jugador.
    const pasos: { carta: Evento & { tipo: 'carta' | 'cartaPerdida' }; efectos: Evento[] }[] = [];
    const propios: Evento[] = [];
    for (const e of eventos) {
      if ((e.tipo === 'carta' || e.tipo === 'cartaPerdida') && e.id !== c.mascota.id) pasos.push({ carta: e, efectos: [] });
      else (pasos.at(-1)?.efectos ?? propios).push(e);
    }
    this.flotar(propios);
    const terminar = () => {
      this.capaSalto?.destroy();
      this.capaSalto = null;
      this.ocupado = false;
      this.sincronizarMano(true);
      this.refrescarUI();
    };
    const ce = this.anim.cartaEnemiga;
    if (pasos.length === 0 || this.duracion(ce.mostrar) === 0) return terminar();

    this.ocupado = true;
    let k = 0;
    let actual: { cont: Container; cadena: Phaser.Tweens.TweenChain } | null = null;
    const { width: W, height: H } = this.m.l;
    // Tocar en cualquier sitio salta lo que queda.
    const salto = this.add.rectangle(0, 0, W, H, 0x000000, 0.001).setOrigin(0).setDepth(Z.aviso - 1).setInteractive();
    this.capaSalto = salto;
    salto.once('pointerup', () => {
      if (actual) { actual.cadena.stop(); actual.cont.destroy(); }
      k = pasos.length;
      terminar();
    });
    const siguiente = () => {
      if (this.capaSalto !== salto) return; // ya se saltó o se rehízo la escena
      if (k >= pasos.length) return terminar();
      const paso = pasos[k++];
      const origen = this.m.criaturas.get(paso.carta.id)!;
      const { cont } = this.dibujarCarta(paso.carta.carta);
      cont.setPosition(origen.centerX, origen.centerY).setScale(0.3).setAlpha(0).setDepth(Z.aviso - 2);
      if (paso.carta.tipo === 'cartaPerdida') {
        cont.add(addText(this, 0, -this.m.cartaH / 2 - 4, `Perdida: está ${this.nombreEstado(paso.carta.estado)}`,
          { size: this.m.l.fontSize * 0.7, bold: true, color: COLORS.error, wrapWidth: this.m.cartaW * 1.4 }).setOrigin(0.5, 1));
      }
      const cadena = this.tweens.chain({
        targets: cont,
        tweens: [
          { x: W / 2, y: Math.max(this.m.cartaH * ce.escala / 2 + this.m.l.margin, this.m.manoArriba * 0.5), scale: ce.escala, alpha: 1,
            duration: this.duracion(ce.entrar), ease: 'Back.easeOut', onComplete: () => this.flotar(paso.efectos) },
          { x: origen.centerX, y: origen.centerY, scale: 0.3, alpha: 0, delay: this.duracion(ce.mostrar), duration: this.duracion(ce.salir), ease: 'Quad.easeIn' },
        ],
        onComplete: () => { cont.destroy(); siguiente(); },
      });
      actual = { cont, cadena };
    };
    siguiente();
  }

  /** Números y estados que suben y se desvanecen sobre cada criatura afectada. */
  private flotar(eventos: Evento[]) {
    const dur = this.duracion(this.anim.cartaEnemiga.numeros);
    if (dur === 0) return;
    this.capaEfectos ??= this.add.container(0, 0).setDepth(Z.aviso);
    const porCriatura = new Map<string, number>();
    for (const e of eventos) {
      let id: string, texto: string, color: string;
      if (e.tipo === 'dano') [id, texto, color] = [e.objetivo, `-${e.cantidad}`, COLORS.error];
      else if (e.tipo === 'curar') [id, texto, color] = [e.id, `+${e.cantidad}`, COLORS.ok];
      else if (e.tipo === 'concentracion') [id, texto, color] = [e.id, `${e.cantidad} concentración`, '#8fb0f5'];
      else if (e.tipo === 'armadura') [id, texto, color] = [e.id, `+${e.cantidad} armadura`, COLORS.text];
      else if (e.tipo === 'estado' && e.cantidad > 0) [id, texto, color] = [e.id, `${this.nombreEstado(e.estado)} ${e.cantidad}`, COLORS.accent];
      else if (e.tipo === 'esquiva') [id, texto, color] = [e.id, 'Esquiva', COLORS.ok];
      else if (e.tipo === 'anulado') [id, texto, color] = [e.id, 'Anulado', COLORS.ok];
      else if (e.tipo === 'aturdido') [id, texto, color] = [e.id, 'Aturdido', COLORS.error];
      else if (e.tipo === 'inmune') [id, texto, color] = [e.id, `Inmune a ${this.nombreEstado(e.estado)}`, COLORS.textDim];
      else continue;
      const zona = this.m.criaturas.get(id);
      if (!zona) continue;
      const n = porCriatura.get(id) ?? 0;
      porCriatura.set(id, n + 1);
      const f = this.m.l.fontSize;
      const txt = addText(this, zona.centerX, zona.y + zona.height * 0.35 + n * f * 1.3, texto, { size: f * 1.1, bold: true, color })
        .setOrigin(0.5).setStroke('#000000', 4);
      this.capaEfectos.add(txt);
      this.tweens.add({ targets: txt, y: txt.y - f * 2, alpha: 0, delay: dur * 0.4, duration: dur * 0.6, onComplete: () => txt.destroy() });
    }
  }

  private ordenar() {
    if (this.ocupado) return;
    const c = this.combate!;
    const orden = ordenarMano(c.mazo.mano, this.gameData.cartas);
    c.mazo.mano = aplicarOrden(c.mazo.mano, orden);
    this.vistas = aplicarOrden(this.vistas, orden);
    if (this.estado.seleccion !== null) this.estado.seleccion = orden.indexOf(this.estado.seleccion);
    if (this.hover !== null) this.hover = orden.indexOf(this.hover);
    this.refrescarCartas();
    this.recolocar('ordenar');
    this.mostrarTooltip();
  }

  /** Depuración: llena la mano con N cartas del mazo de la mascota (pueden repetirse). */
  private manoDePrueba(n: number) {
    const c = this.combate!;
    const ids = this.gameData.mascotas.find((mm) => mm.id === MASCOTA)!.mazo.map((e) => e.carta);
    c.mazo.mano = Array.from({ length: n }, (_, i) => ids[i % ids.length]);
    c.tamanoMano = n;
    this.estado.seleccion = null;
    this.mostrarTooltip();
    this.sincronizarMano(true);
  }

  private avisar(texto: string) {
    this.aviso?.destroy();
    const { l } = this.m;
    // Más arriba que la carta seleccionada y su descripción, para no taparlas.
    const a = addText(this, l.width / 2, this.m.manoArriba * 0.45, texto,
      { size: l.fontSize * 0.9, bold: true, color: COLORS.accent, wrapWidth: l.width - l.margin * 4 })
      .setOrigin(0.5, 1).setDepth(Z.aviso).setStroke('#000000', 4);
    this.aviso = a;
    this.tweens.add({ targets: a, alpha: 0, delay: this.anim.aviso.duracion, duration: 300, onComplete: () => a.destroy() });
  }

  // ---------- Textos ----------

  private carta(id: string) {
    return this.gameData.cartas.find((c) => c.id === id)!;
  }

  private def(cb: Combatiente) {
    if (cb.invocador) return this.gameData.invocaciones.find((i) => i.id === cb.defId)!;
    return cb.bando === 'mascota' ? this.gameData.mascotas.find((mm) => mm.id === cb.defId)! : this.gameData.enemigos.find((e) => e.id === cb.defId)!;
  }

  private nombre(id: string): string {
    const c = this.combate!.combatiente(id);
    const base = t(this.def(c).nombre, this.idioma) + (c.campeon ? ' ★' : '');
    return c.bando === 'enemigo' && !c.invocador && this.numEnemigos > 1 ? `${base} ${Number(id.split('_').at(-1)) + 1}` : base;
  }

  private estadoDef(id: string) {
    return this.gameData.estados.find((s) => s.id === id);
  }

  private nombrePasiva(id: string, tipo: string) {
    const def = this.def(this.combate!.combatiente(id));
    const p = 'pasivas' in def ? def.pasivas.find((pp) => pp.efecto?.tipo === tipo) : undefined;
    return p ? t(p.nombre, this.idioma) : tipo;
  }

  private nombreEstado(id: string) {
    const e = this.estadoDef(id);
    return e ? t(e.nombre, this.idioma) : id;
  }

  private anotar(eventos: Evento[]) {
    for (const e of eventos) {
      if (e.tipo === 'ronda') {
        for (const tirada of e.tiradas) {
          this.tiradas.push(`Ronda ${e.ronda}: ${Object.entries(tirada.valores).map(([id, val]) => `${this.nombre(id)} 🎲${val}`).join(', ')}`);
        }
      }
      this.registro.push(this.describir(e));
    }
    this.registro = this.registro.slice(-REGISTRO_MAX);
    this.tiradas = this.tiradas.slice(-10);
  }

  private describir(e: Evento): string {
    const n = (id: string) => this.nombre(id);
    const nc = (id: string) => t(this.carta(id).nombre, this.idioma);
    switch (e.tipo) {
      case 'ronda': return `— Ronda ${e.ronda}: ${e.orden.map(n).join(' → ')}`;
      case 'turno': return `Turno de ${n(e.id)}`;
      case 'robo': return e.cartas.length ? `Roba ${e.cartas.map(nc).join(', ')}` : 'No quedan cartas para robar';
      case 'cambioMano': return `Cambia la mano: ${e.devueltas.map(nc).join(', ')} al fondo del mazo`;
      case 'carta': return `${n(e.id)} juega ${nc(e.carta)}${e.objetivo && e.objetivo !== e.id ? ` sobre ${n(e.objetivo)}` : ''}`;
      case 'cartaPerdida': return `${n(e.id)} pierde ${nc(e.carta)}: está ${this.nombreEstado(e.estado)}`;
      case 'dano': return e.estado ? `${n(e.objetivo)} pierde ${e.cantidad} de vida por ${this.nombreEstado(e.estado)}` : `${n(e.origen)} hace ${e.cantidad} de daño a ${n(e.objetivo)}`;
      case 'esquiva': return `${n(e.id)} esquiva ${nc(e.carta)}`;
      case 'anulado': return `${n(e.id)} se hace el muerto: no recibe daño`;
      case 'aturdido': return `${n(e.id)} está Aturdido y pierde el turno`;
      case 'pasiva': return `${n(e.id)} activa ${this.nombrePasiva(e.id, e.pasiva)}`;
      case 'armadura': return `${n(e.id)} gana ${e.cantidad} de armadura`;
      case 'curar': return `${n(e.id)} recupera ${e.cantidad} de vida`;
      case 'estado':
        return e.cantidad > 0 ? `${n(e.id)} recibe ${this.nombreEstado(e.estado)} ${e.cantidad}` : `${n(e.id)} pierde ${-e.cantidad} de ${this.nombreEstado(e.estado)}`;
      case 'inmune': return `${n(e.id)} es inmune a ${this.nombreEstado(e.estado)}`;
      case 'muerte': return `${n(e.id)} cae`;
      case 'invocar': return `${n(e.invocador)} invoca a ${n(e.id)}`;
      case 'concentracion': return `${n(e.id)} pierde ${-e.cantidad} de concentración`;
      case 'avisoBucle': return `⚠ ${e.acciones} acciones en un turno (¿bucle?)`;
      case 'fin': return e.resultado === 'victoria' ? '¡Victoria!' : 'Derrota';
    }
  }

  // ---------- Interfaz fija (se rehace tras cada acción) ----------

  private refrescarUI() {
    this.capaUI.removeAll(true);
    this.capaOverlay?.destroy();
    this.capaOverlay = null;
    const { l } = this.m;
    const { margin: m, fontSize: f, width: W } = l;
    const c = this.combate!;
    const ui = this.capaUI;

    // Barra superior
    const titulo = addText(this, m, m, `Ronda ${c.ronda}`, { size: f * 1.2, bold: true, color: COLORS.accent });
    ui.add(titulo);
    let bx = W - m;
    let barraAlto = titulo.height;
    const ic = this.gameData.iconos.interfaz;
    const ICONO_BARRA: Record<string, string> = { Datos: ic.datos, 'Depuración': ic.depuracion, Pausa: ic.pausa };
    for (const [label, fn] of [
      ['Datos', () => {
        this.registry.set('volver', { escena: 'Combate', datos: { expedicion: this.enExpedicion, seguir: true } });
        this.scene.start('DataDebug');
      }],
      ['Depuración', () => { this.depuracion = !this.depuracion; this.refrescarUI(); }],
      ['Pausa', () => mostrarPausa(this, () => this.guardarCombate(), () => {
        this.ajustes = leerAjustes();
        this.idioma = idiomaActual(this.gameData);
        this.reconstruir(false);
      })],
    ] as const) {
      const b = addButton(this, 0, m, label, f * 0.8, fn, true, ICONO_BARRA[label]);
      b.x = bx - b.width / 2;
      bx -= b.width + m / 2;
      barraAlto = Math.max(barraAlto, b.height);
      ui.add(b);
    }
    let y = m + barraAlto + m / 2;
    y += this.dibujarFila(m, y, W - m * 2, f) + m;

    this.dibujarCriaturas(y);
    this.dibujarFilaBotones();
    if (this.depuracion) this.dibujarDepuracion(y);
    if (c.resultado) this.dibujarFin();
  }

  private dibujarFila(x: number, y: number, ancho: number, f: number): number {
    const c = this.combate!;
    const ui = this.capaUI;
    const etiqueta = addText(this, x, y, 'Turnos:', { size: f * 0.8, color: COLORS.textDim });
    ui.add(etiqueta);
    let cx = x + etiqueta.width + f / 2;
    let fila = y;
    const alto = f * 1.5;
    for (const id of c.orden) {
      const cb = c.combatiente(id);
      const actual = id === c.actor.id;
      const texto = addText(this, 0, 0, this.nombre(id), { size: f * 0.75, bold: actual });
      const w = texto.width + f;
      if (cx + w > x + ancho) {
        cx = x;
        fila += alto + 4;
      }
      ui.add(this.add.rectangle(cx, fila, w, alto, hexToNumber(this.def(cb).color), cb.salud > 0 ? 0.35 : 0.1).setOrigin(0)
        .setStrokeStyle(actual ? 3 : 1, actual ? ACENTO : 0x555a70));
      ui.add(texto.setPosition(cx + f / 2, fila + (alto - texto.height) / 2).setAlpha(cb.salud > 0 ? 1 : 0.4));
      cx += w + 4;
    }
    return fila + alto - y;
  }

  /** Vista compacta: cuadro de color, nombre, barra de vida delgada e íconos de estado. El panel completo sale con hover o toque. */
  private dibujarCriaturas(arriba: number) {
    const { l, manoArriba } = this.m;
    const { margin: m, fontSize: f, width: W } = l;
    const c = this.combate!;
    const visibles = c.combatientes.filter((cb) => !cb.invocador || cb.salud > 0);
    const enemigos = visibles.filter((cb) => cb.bando === 'enemigo');
    const propios = visibles.filter((cb) => cb.bando === 'mascota');
    const n = Math.max(enemigos.length, propios.length);
    const altoDisponible = manoArriba - arriba - m;
    const anchoFila = l.orientation === 'vertical' ? W : W * 0.45;
    // El alto de una criatura es ~0.7 × ancho + texto, barra e íconos (~4 líneas).
    const ancho = Math.min(f * 8, (anchoFila - m * (n + 1)) / n,
      Math.max(f * 4, (altoDisponible - f * 4) / 0.7));
    this.m.criaturas.clear();
    const fila = (lista: Combatiente[], x0: number, w: number, y: number) => {
      const total = ancho * lista.length + m * (lista.length - 1);
      lista.forEach((cb, i) => this.dibujarCriatura(cb, x0 + (w - total) / 2 + i * (ancho + m), y, ancho));
    };

    if (l.orientation === 'vertical') {
      fila(enemigos, 0, W, arriba);
      const alto = Math.max(...propios.map((cb) => this.altoCriatura(cb, ancho)));
      fila(propios, 0, W, Math.max(arriba + alto + m * 2, manoArriba - alto - m * 3));
    } else {
      const desfase = Math.min(f * 2, Math.max(0, altoDisponible - this.altoCriatura(c.mascota, ancho)));
      fila(propios, m, W * 0.45 - m * 2, arriba + desfase);
      fila(enemigos, W * 0.45, W * 0.55 - m, arriba + desfase);
    }
  }

  private altoCriatura(cb: Combatiente, w: number): number {
    const f = this.m.l.fontSize;
    const lado = w * 0.7;
    const iconos = Object.keys(cb.estados).length + Object.keys(cb.inmunidades).length;
    const porFila = Math.max(1, Math.floor(w / (f * 2.4)));
    // Cuadro, nombre, barra de vida, barra de concentración y su valor, íconos.
    return lado + f * 1.3 + f * 0.6 + f * 1.1 + Math.ceil(iconos / porFila) * f * 1.6 + f * 0.5;
  }

  private dibujarCriatura(cb: Combatiente, x: number, y: number, w: number) {
    const f = this.m.l.fontSize;
    const c = this.combate!;
    const vivo = cb.salud > 0;
    const def = this.def(cb);
    const sel = this.estado.seleccion;
    const apuntable = sel !== null && objetivosValidos(c, this.gameData, sel).includes(cb.id);
    const alto = this.altoCriatura(cb, w);
    const ui = this.add.container(0, 0);
    this.capaUI.add(ui);
    const zona = new Phaser.Geom.Rectangle(x, y, w, alto);
    this.m.criaturas.set(cb.id, zona);

    const fondo = this.add.rectangle(x, y, w, alto, COLORS.panel, apuntable ? 0.9 : 0.35).setOrigin(0)
      .setStrokeStyle(apuntable ? 3 : 1, apuntable ? ACENTO : 0x444859);
    ui.add(fondo);
    const lado = w * 0.7;
    ui.add(this.add.rectangle(x + (w - lado) / 2, y + f * 0.3, lado, lado - f * 0.3, hexToNumber(def.color)).setOrigin(0));
    let cy = y + lado + f * 0.1;
    ui.add(addText(this, x + w / 2, cy, this.nombre(cb.id), { size: f * 0.8, bold: true }).setOrigin(0.5, 0));
    cy += f * 1.2;
    const barraH = Math.max(4, f * 0.35);
    ui.add(this.add.rectangle(x + f * 0.3, cy, w - f * 0.6, barraH, 0x55303a).setOrigin(0));
    ui.add(this.add.rectangle(x + f * 0.3, cy, (w - f * 0.6) * (cb.salud / cb.vidaMaxima), barraH, 0x4fae5d).setOrigin(0));
    cy += barraH + 2;
    const concMax = cb.concentracionMax;
    ui.add(this.add.rectangle(x + f * 0.3, cy, w - f * 0.6, barraH, 0x2a3350).setOrigin(0));
    if (concMax > 0) ui.add(this.add.rectangle(x + f * 0.3, cy, (w - f * 0.6) * Math.min(1, cb.concentracion / concMax), barraH, 0x5b8def).setOrigin(0));
    cy += barraH;
    // Vida a la izquierda y concentración a la derecha, cada una con su icono.
    const ic = this.gameData.iconos.interfaz;
    const vidaTxt = addText(this, x + f * 1.1, cy, `${cb.salud}/${cb.vidaMaxima}`, { size: f * 0.6, color: '#8fd99a' });
    const concTxt = addText(this, x + w - f * 0.3, cy, `${cb.concentracion}/${concMax}`, { size: f * 0.6, color: '#8fb0f5' }).setOrigin(1, 0);
    ui.add([
      addIcono(this, x + f * 0.3, cy - f * 0.05, ic.vida, f * 0.75, '#8fd99a'), vidaTxt, concTxt,
      addIcono(this, concTxt.x - concTxt.width - f * 0.1, cy - f * 0.05, ic.concentracion, f * 0.75, '#8fb0f5').setOrigin(1, 0),
    ]);
    cy += f * 0.9;

    // Íconos de estado: icono del estado y su número; las inmunidades, apagadas y sin número.
    const iconos: [string, string, number][] = [
      ...Object.entries(cb.estados).map(([id, n]) => [this.estadoDef(id)?.icono ?? 'help', COLOR_TIPO_ESTADO[this.estadoDef(id)?.tipo ?? 'especial'], n] as [string, string, number]),
      ...Object.keys(cb.inmunidades).map((id) => [this.estadoDef(id)?.icono ?? 'help', COLORS.textDim, 0] as [string, string, number]),
    ];
    const tam = f * 2.2;
    const porFila = Math.max(1, Math.floor(w / (f * 2.4)));
    iconos.forEach(([txt, color, n], k) => {
      const ix = x + f * 0.3 + (k % porFila) * (tam + f * 0.2);
      const iy = cy + Math.floor(k / porFila) * f * 1.6;
      ui.add(this.add.rectangle(ix, iy, tam, f * 1.4, COLORS.panelLight).setOrigin(0).setStrokeStyle(1, hexToNumber(color)));
      const icono = addIcono(this, ix + (n ? tam * 0.32 : tam / 2), iy + f * 0.7, txt, f * 1.05, color).setOrigin(0.5);
      ui.add(n ? [icono, addText(this, ix + tam * 0.78, iy + f * 0.7, String(n), { size: f * 0.65, bold: true, color }).setOrigin(0.5)] : [icono]);
      if (!n) ui.add(this.add.line(0, 0, ix + 3, iy + f * 1.4 - 3, ix + tam - 3, iy + 3, hexToNumber(color)).setOrigin(0));
    });

    if (!vivo) ui.setAlpha(0.3);

    fondo.setInteractive({ useHandCursor: true });
    fondo.on('pointerover', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch || p.isDown) return;
      this.panel = cb.id;
      this.mostrarPanel();
    });
    fondo.on('pointerout', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch || this.panel !== cb.id) return;
      this.panel = null;
      this.mostrarPanel();
    });
    fondo.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.ocupado) return;
      this.ejecutar(tocarCriatura(this.estado, c, this.gameData, cb.id), undefined, !p.wasTouch);
    });
  }

  private dibujarFilaBotones() {
    const { l, filaBotonesY: y, mazo } = this.m;
    const { margin: m, fontSize: f } = l;
    const c = this.combate!;
    const ui = this.capaUI;
    const s = f * 0.85;
    const ic = this.gameData.iconos.interfaz;
    const ordenar = addButton(this, m, y, 'Ordenar', s, () => this.ordenar(), true, ic.ordenar);
    // Se apaga tras usarlo y vuelve a encenderse en el siguiente turno (refrescarUI se llama tras cada acción).
    const cambiar = addButton(this, ordenar.x + ordenar.width / 2 + m / 3, y, 'Cambiar mano', s, () => this.cambiarMano(), !motivoCambioMano(c), ic.cambiarMano);
    const fin = addButton(this, 0, y, 'Terminar turno', s, () => this.terminarTurno(), !c.resultado, ic.terminarTurno);
    fin.x = mazo.x - m / 2 - fin.width / 2;
    ui.add([ordenar, cambiar, fin]);

    const icono = this.add.rectangle(mazo.x, mazo.y, mazo.width, mazo.height, COLORS.panelLight).setOrigin(0).setStrokeStyle(1, 0x555a70)
      .setInteractive({ useHandCursor: true }).on('pointerup', () => this.verMazo());
    const texto = addText(this, mazo.centerX, mazo.centerY + s * 0.55, `Mazo ${c.mazo.robo.length}`,
      { size: s * 0.8, bold: true, color: COLORS.text }).setOrigin(0.5);
    ui.add([icono, addIcono(this, mazo.centerX, mazo.centerY - s * 0.5, ic.mazo, s * 1.3).setOrigin(0.5), texto]);
  }

  /** Cartas por robar, agrupadas y en orden alfabético para no revelar el orden real. */
  private verMazo() {
    const robo = this.combate!.mazo.robo;
    const cuenta = new Map<string, number>();
    for (const id of robo) {
      const nombre = t(this.carta(id).nombre, this.idioma);
      cuenta.set(nombre, (cuenta.get(nombre) ?? 0) + 1);
    }
    const lineas = [...cuenta].sort(([a], [b]) => a.localeCompare(b)).map(([n, c]) => `${n} ×${c}`);
    dialogo(this, `Mazo (${robo.length})`, lineas.join('\n') || 'No quedan cartas por robar.', [{ texto: 'Cerrar', accion: () => {} }]);
  }

  // ---------- Paneles flotantes ----------

  /** Panel completo de una criatura, junto a su vista compacta. */
  private mostrarPanel() {
    this.capaPanel?.destroy();
    this.capaPanel = null;
    if (!this.panel || !this.combate) return;
    const zona = this.m.criaturas.get(this.panel);
    if (!zona) return;
    const cb = this.combate.combatiente(this.panel);
    const def = this.def(cb);
    const { l } = this.m;
    const f = l.fontSize;
    const w = Math.min(l.width - l.margin * 2, f * 18);
    const armadura = cb.armaduraBase + cb.armadura;
    const lineas = [
      `Vida ${cb.salud}/${cb.vidaMaxima}`,
      `Armadura ${armadura}${cb.armaduraBase && cb.armadura ? ` (base ${cb.armaduraBase} + ganada ${cb.armadura})` : ''}`,
      `Velocidad ${this.combate.velocidad(cb)}`,
      ...('pasivas' in def ? def.pasivas.map((p) => `Pasiva — ${t(p.nombre, this.idioma)}: ${t(p.descripcion, this.idioma)}`) : []),
      ...Object.entries(cb.estados).map(([id, n]) => `${this.nombreEstado(id)} ${n}: ${t(this.estadoDef(id)!.descripcion, this.idioma)}`),
      ...Object.entries(cb.inmunidades).map(([id, n]) => `Inmune a ${this.nombreEstado(id)} (${n} ${n === 1 ? 'turno' : 'turnos'})`),
    ];
    const titulo = addText(this, f * 0.6, f * 0.5, this.nombre(cb.id), { size: f, bold: true, color: COLORS.accent });
    const cuerpo = addText(this, f * 0.6, titulo.y + titulo.height + 4, lineas.join('\n'), { size: f * 0.8, wrapWidth: w - f * 1.2 });
    const h = cuerpo.y + cuerpo.height + f * 0.5;
    const bg = this.add.rectangle(0, 0, w, h, 0x14151b, 0.96).setOrigin(0).setStrokeStyle(2, hexToNumber(def.color));
    const abajo = zona.bottom + 6 + h < this.m.manoArriba || cb.bando === 'enemigo';
    const x = Phaser.Math.Clamp(zona.centerX - w / 2, l.margin, l.width - l.margin - w);
    const y = Phaser.Math.Clamp(abajo ? zona.bottom + 6 : zona.y - h - 6, l.margin, l.height - h - l.margin);
    this.capaPanel = this.add.container(x, y, [bg, titulo, cuerpo]).setDepth(Z.panel);
  }

  /** Descripción completa de la carta seleccionada, encima de ella. */
  private mostrarTooltip() {
    this.capaTooltip?.destroy();
    this.capaTooltip = null;
    const i = this.estado.seleccion;
    if (i === null || !this.combate || !this.vistas[i]) return;
    const carta = this.carta(this.vistas[i].id);
    const { l, cartaH } = this.m;
    const f = l.fontSize;
    const w = Math.min(l.width - l.margin * 2, f * 20);
    const estados = carta.efectos.flatMap((e) => (e.tipo === 'aplicarEstado' ? [e.estado] : e.tipo === 'quitarEstado' ? e.estados : []));
    const motivo = motivoBloqueo(this.combate, this.gameData, i, this.idioma);
    const lineas = [
      `${carta.tipo === 'ataque' ? 'Ataque (termina el turno)' : 'Magia'} · coste ${carta.coste}`,
      ...carta.efectos.map((e) => `• ${describeEffect(e, this.gameData.estados, this.idioma)}${e.objetivo === 'propio' ? ' (a ti)' : ''}`),
      ...[...new Set(estados)].map((id) => `${this.nombreEstado(id)}: ${t(this.estadoDef(id)!.descripcion, this.idioma)}`),
    ];
    const titulo = addText(this, f * 0.6, f * 0.5, t(carta.nombre, this.idioma), { size: f, bold: true, color: COLORS.accent });
    const cuerpo = addText(this, f * 0.6, titulo.y + titulo.height + 4, lineas.join('\n'), { size: f * 0.78, wrapWidth: w - f * 1.2 });
    const objetos: Phaser.GameObjects.GameObject[] = [titulo, cuerpo];
    let h = cuerpo.y + cuerpo.height + f * 0.4;
    if (motivo) {
      const aviso = addText(this, f * 0.6, h, motivo, { size: f * 0.78, bold: true, color: COLORS.error, wrapWidth: w - f * 1.2 });
      objetos.push(aviso);
      h = aviso.y + aviso.height + f * 0.4;
    }
    const bg = this.add.rectangle(0, 0, w, h, 0x14151b, 0.94).setOrigin(0).setStrokeStyle(2, ACENTO);
    const arribaCarta = this.m.baseY - cartaH * this.anim.poses.seleccionSubida - (cartaH * this.anim.poses.seleccionEscala) / 2;
    const pose = this.poses()[i];
    const x = Phaser.Math.Clamp(pose.x - w / 2, l.margin, l.width - l.margin - w);
    const y = Math.max(l.margin, arribaCarta - h - 6);
    this.capaTooltip = this.add.container(x, y, [bg, ...objetos]).setDepth(Z.tooltip);
  }

  private dibujarDepuracion(arriba: number) {
    const { l, manoArriba: abajo } = this.m;
    const { margin: m, fontSize: f, width: W } = l;
    const x = l.orientation === 'vertical' ? m : W * 0.4;
    const w = W - x - m;
    const panel = this.add.container(0, 0).setDepth(Z.depuracion);
    this.capaOverlay = panel;
    panel.add(this.add.rectangle(x, arriba, w, abajo - arriba, 0x14151b, 0.95).setOrigin(0).setStrokeStyle(1, 0x555a70).setInteractive());
    const s = f * 0.75;
    let y = arriba + m / 2;
    const cabecera = addText(this, x + m / 2, y, `${this.enExpedicion ? 'Semilla de la expedición' : 'Semilla de combate'}: ${this.semilla}`, { size: s, color: COLORS.accent });
    panel.add(cabecera);
    y += cabecera.height + m / 2;
    let bx = x + m / 2;
    const botones: [string, () => void][] = [
      ['Mano 5', () => this.manoDePrueba(5)], ['Mano 10', () => this.manoDePrueba(10)], ['Mano 20', () => this.manoDePrueba(20)],
      // En una expedición el combate es el del mapa: no se cambia ni se reinicia.
      ...(this.enExpedicion ? [] : [
        ...[1, 2, 3].map((n) => [`${n} enemigo${n > 1 ? 's' : ''}`, () => { this.numEnemigos = n; this.nuevoCombate(); }] as [string, () => void]),
        ['Reiniciar', () => this.nuevoCombate()] as [string, () => void],
      ]),
    ];
    let filaAlto = 0;
    for (const [label, fn] of botones) {
      const b = addButton(this, 0, 0, label, s, fn);
      if (bx + b.width > x + w - m / 2) {
        bx = x + m / 2;
        y += filaAlto + 4;
      }
      b.setPosition(bx + b.width / 2, y + b.height / 2);
      filaAlto = b.height;
      bx += b.width + 4;
      panel.add(b);
    }
    y += filaAlto + m / 2;
    const lineas = ['Dados de desempate (el jugador no los ve):', ...(this.tiradas.length ? this.tiradas : ['(ninguno todavía)']), '', 'Registro:'];
    const cabe = Math.max(0, Math.floor((abajo - y - m / 2) / (s * 1.25)) - lineas.length);
    const texto = addText(this, x + m / 2, y, [...lineas, ...this.registro.slice(-cabe)].join('\n'), { size: s, wrapWidth: w - m });
    texto.setCrop(0, 0, w, abajo - y - m / 4);
    panel.add(texto);
  }

  private dibujarFin() {
    const { l } = this.m;
    const { fontSize: f, width: W, height: H } = l;
    const victoria = this.combate!.resultado === 'victoria';
    const capa = this.add.container(0, 0).setDepth(Z.fin);
    this.capaOverlay = capa;
    capa.add(this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive());
    const titulo = addText(this, W / 2, H / 2 - f * 2, victoria ? '¡Victoria!' : 'Derrota', { size: f * 2.4, bold: true, color: victoria ? COLORS.ok : COLORS.error }).setOrigin(0.5);
    const vida = addText(this, W / 2, titulo.y + titulo.height, `Vida restante: ${this.combate!.mascota.salud}/${this.combate!.mascota.vidaMaxima}`, { size: f }).setOrigin(0.5, 0);
    const c = this.combate!;
    const exp = this.registry.get('expedicion') as Expedicion | undefined;
    // Se apunta y guarda al terminar, no al pulsar Continuar; dibujarFin se repite al redimensionar.
    if (this.enExpedicion && exp?.pendiente === 'combate') {
      terminarCombate(exp, this.gameData, c.resultado!, c.mascota.salud);
      guardarExpedicion(exp);
    }
    const b = this.enExpedicion
      ? addButton(this, 0, vida.y + vida.height + f, 'Continuar', f, () => {
        this.combate = null;
        this.scene.start('Mapa');
      })
      : addButton(this, 0, vida.y + vida.height + f, 'Otra vez', f, () => this.nuevoCombate());
    b.x = W / 2;
    capa.add([titulo, vida, b]);
  }
}
