import { idiomaActual } from '../ui/ajustes';
import Phaser from 'phaser';
import {
  cambiarMascota, crearCasa, cuidadoActivo, mascotasIniciales, mazoDe, mazoValido, puedeSalir, salidaDeCasa, totalMazo, type Casa,
} from '../core/casa/casa';
import { condicionDeNecesidad, cuidar } from '../core/casa/cuidados';
import { guardarCasa, leerCasa, terminarExpedicion } from '../core/casa/guardadoCasa';
import { crearExpedicion, type Expedicion } from '../core/expedicion/expedicion';
import { guardarExpedicion, leerExpedicionGuardada } from '../core/expedicion/guardado';
import { NECESIDADES, type GameData, type Necesidad } from '../data/schemas';
import { t, type Idioma } from '../i18n/texto';
import { computeLayout, type Layout } from '../layout/layout';
import { addButton } from '../ui/button';
import { mostrarPausa } from '../ui/menus';
import { ranuraActiva } from '../core/guardado/ranuras';
import { addIcono, addText, COLORS, hexToNumber } from '../ui/text';

const NOMBRE_NECESIDAD: Record<Necesidad, string> = { hambre: 'Hambre', higiene: 'Higiene', sueno: 'Sueño', felicidad: 'Felicidad' };

/**
 * Casa, con gráficos provisionales: mascota activa, dinero, objetos, cambiar de mascota, editar el mazo
 * y salir de expedición. Si no hay partida, primero se elige la mascota inicial.
 */
export class CasaScene extends Phaser.Scene {
  private gameData!: GameData;
  private idioma: Idioma = 'es';
  private casa: Casa | null = null;
  private l!: Layout;
  private panelAbierto = false;

  constructor() {
    super('Casa');
  }

  init() {
    this.gameData = this.registry.get('gameData') as GameData;
    this.idioma = idiomaActual(this.gameData);
    this.panelAbierto = false;
  }

  create() {
    const onResize = () => this.scene.restart();
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', onResize));
    this.l = computeLayout(this.scale.width, this.scale.height);

    if (!ranuraActiva()) {
      this.scene.start('Menu');
      return;
    }
    this.casa = (this.registry.get('casa') as Casa | undefined) ?? leerCasa(this.gameData);
    if (!this.casa) return this.mostrarNuevaPartida();
    this.registry.set('casa', this.casa);

    const exp = (this.registry.get('expedicion') as Expedicion | undefined) ?? leerExpedicionGuardada(this.gameData);
    if (exp?.resultado) {
      // Terminada pero sin cobrar (por ejemplo, el juego se cerró justo al acabar): se cobra una sola vez.
      terminarExpedicion(exp, this.casa, this.gameData);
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
    const d = this.gameData;
    const { margin: m, fontSize: f, width: W, height: H } = this.l;
    const ahora = Date.now();
    const cuidado = cuidadoActivo(casa, d, ahora);
    const mascota = this.def(casa.mascotaActiva);
    const base = mascota.atributos.vidaMaxima;
    addText(this, m, m, 'Casa', { size: f * 1.4, bold: true, color: COLORS.accent });
    const ic = d.iconos.interfaz;
    const datos = addButton(this, 0, m, 'Datos', f * 0.8, () => {
      this.registry.set('volver', { escena: 'Casa' });
      this.scene.start('DataDebug');
    }, true, ic.datos);
    datos.x = W - m - datos.width / 2;
    const pausa = addButton(this, 0, m, 'Pausa', f * 0.8, () => mostrarPausa(this, () => guardarCasa(casa), () => this.scene.restart()), true, ic.pausa);
    pausa.x = datos.x - datos.width / 2 - m / 2 - pausa.width / 2;
    const iconoDinero = addIcono(this, m, m + f * 2.1, ic.dinero, f * 1.2, COLORS.accent);
    addText(this, m + iconoDinero.width + 4, m + f * 2.2, `Dinero ${casa.dinero}`, { size: f });

    const horizontal = W > H;
    const lado = Math.min(W, H) * (horizontal ? 0.28 : 0.2);
    const cx = horizontal ? W * 0.27 : W / 2;
    const cy = horizontal ? H / 2 - f * 2 : m + f * 3.5 + lado / 2;
    this.add.rectangle(cx, cy, lado, lado, hexToNumber(mascota.color)).setStrokeStyle(3, 0xffffff, 0.3);
    const nombre = addText(this, cx, cy + lado / 2 + m / 2, t(mascota.nombre, this.idioma), { size: f * 1.2, bold: true }).setOrigin(0.5, 0);
    const objetos = casa.objetos.length
      ? casa.objetos.map((id) => t(d.objetos.find((o) => o.id === id)!.nombre, this.idioma)).join(', ')
      : 'ninguno';
    const textoObjetos = addText(this, cx, nombre.y + nombre.height + 4, `Objetos: ${objetos}`, { size: f * 0.8, color: COLORS.textDim, wrapWidth: horizontal ? W * 0.45 : W - m * 2 }).setOrigin(0.5, 0).setAlign('center');

    // Columna de la derecha (horizontal) o debajo (vertical): barras, cuidados y acciones.
    const colW = Math.min(horizontal ? W * 0.44 : W - m * 2, f * 26);
    const x0 = (horizontal ? W * 0.72 : W / 2) - colW / 2;
    let y = horizontal ? m * 2 + f * 2 : textoObjetos.y + textoObjetos.height + m;
    const rojo = hexToNumber(COLORS.error);
    const verde = hexToNumber(COLORS.ok);
    const amarillo = hexToNumber(COLORS.accent);
    const barra = (icono: string, etiqueta: string, valor: number, max: number, color: number, nota: string, colorNota: string) => {
      addIcono(this, x0, y - f * 0.05, icono, f * 1.05, COLORS.textDim);
      const txt = addText(this, x0 + f * 1.3, y, etiqueta, { size: f * 0.85 });
      const bx = x0 + f * 6.5;
      const bw = colW - f * 6.5 - f * 6;
      const bh = f * 0.7;
      this.add.rectangle(bx, y + txt.height / 2, bw, bh, 0x2a2d3a).setOrigin(0, 0.5);
      this.add.rectangle(bx, y + txt.height / 2, Math.max(0, (bw * valor) / max), bh, color).setOrigin(0, 0.5);
      addText(this, x0 + colW, y, nota, { size: f * 0.8, color: colorNota }).setOrigin(1, 0);
      y += txt.height + m / 3;
    };
    barra(ic.vida, `Vida ${cuidado.vida}/${base}`, cuidado.vida, base, cuidado.vida ? verde : rojo, cuidado.herido ? `Herido ${cuidado.herido}` : '', COLORS.error);
    for (const n of NECESIDADES) {
      const v = cuidado.necesidades[n];
      const cond = condicionDeNecesidad(d, n, v);
      const nota = cond ? `${t(cond.nombre, this.idioma)}${cond.probabilidad < 100 ? ` ${cond.probabilidad} %` : ''}` : '';
      barra(ic[n], `${NOMBRE_NECESIDAD[n]} ${Math.floor(v)}`, v, 100, cond?.tipo === 'mala' ? rojo : cond ? verde : amarillo, nota, cond?.tipo === 'mala' ? COLORS.error : COLORS.ok);
    }

    // Cuidados, en una fila.
    y += m / 3;
    const acciones = d.cuidados.acciones;
    const anchoBoton = (colW - (m / 2) * (acciones.length - 1)) / acciones.length;
    let alto = 0;
    acciones.forEach((a, i) => {
      const b = addButton(this, 0, y, t(a.nombre, this.idioma), f * 0.85, () => {
        cuidar(casa.cuidados[casa.mascotaActiva], d, casa.mascotaActiva, a.id, Date.now());
        guardarCasa(casa);
        this.scene.restart();
      }, true, ic[a.necesidad]);
      b.x = x0 + anchoBoton * i + (m / 2) * i + anchoBoton / 2;
      alto = b.height;
    });
    y += alto + m;

    const mazo = mazoDe(casa, d, casa.mascotaActiva);
    const valido = mazoValido(d, mazo);
    const puede = puedeSalir(casa, d, ahora);
    const rutas = d.recorridos.filter((r) => r.tipo === 'ruta' && r.desbloqueadaAlInicio && r.mapa);
    const botones: [string, () => void, boolean, string][] = [
      ...rutas.map((r): [string, () => void, boolean, string] => [`Expedición: ${t(r.nombre, this.idioma)}`, () => this.salir(r.id), puede, ic.expedicion]),
      [`Mazo (${totalMazo(mazo)}/${d.balance.mazo.tamano})`, () => this.scene.start('Mazo'), true, ic.mazo],
      ['Cambiar mascota', () => this.mostrarCambiarMascota(), casa.desbloqueadas.length > 1, ic.cambiarMascota],
    ];
    for (const [texto, accion, activo, icono] of botones) {
      const b = addButton(this, 0, y, texto, f, accion, activo, icono);
      b.x = x0 + colW / 2;
      y += b.height + m / 2;
    }
    const aviso = !cuidado.vida ? 'Sin vida: dale de comer para poder salir.' : !valido ? `El mazo debe tener ${d.balance.mazo.tamano} cartas para salir.` : '';
    if (aviso) addText(this, x0 + colW / 2, y, aviso, { size: f * 0.8, color: COLORS.error, wrapWidth: colW }).setOrigin(0.5, 0).setAlign('center');

    // Las necesidades bajan con el tiempo: se redibuja cada minuto si no hay un panel abierto.
    this.time.addEvent({ delay: 60_000, loop: true, callback: () => { if (!this.panelAbierto && !this.children.list.some((o) => (o as Phaser.GameObjects.Container).depth >= 10_000)) this.scene.restart(); } });
  }

  private salir(ruta: string) {
    const casa = this.casa!;
    let semilla = Math.floor(Math.random() * 2 ** 32);
    // La semilla identifica la expedición al cobrarla: nunca la misma que la última cobrada.
    while (semilla === casa.ultimaExpedicion) semilla = Math.floor(Math.random() * 2 ** 32);
    const ahora = Date.now();
    const exp = crearExpedicion(this.gameData, ruta, casa.mascotaActiva, semilla, mazoDe(casa, this.gameData, casa.mascotaActiva), salidaDeCasa(casa, this.gameData, semilla, ahora));
    guardarCasa(casa);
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
    this.panelAbierto = true;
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
        const casa = crearCasa(this.gameData, id, Date.now());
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
        cambiarMascota(casa, this.gameData, id, Date.now());
        guardarCasa(casa);
        this.scene.restart();
      }) + m / 2;
    }
    const cerrar = addButton(this, 0, y, 'Cerrar', f * 0.9, () => { capa.destroy(); this.panelAbierto = false; });
    cerrar.x = x + ancho / 2;
    capa.add(cerrar);
    this.cerrarPanel(capa, fondo, y + cerrar.height);
  }
}
