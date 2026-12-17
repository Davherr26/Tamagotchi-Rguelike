import Phaser from 'phaser';
import {
  abrirTesoro, cerrarResultadoEvento, penalizacion, registrarSalida, elegirOpcion, entrar, nodo, nodoActual, nodosDisponibles, salirTienda, volverACasa,
  type Expedicion,
} from '../core/expedicion/expedicion';
import { borrarExpedicionGuardada, guardarExpedicion, leerExpedicionGuardada } from '../core/expedicion/guardado';
import { terminarExpedicion } from '../core/casa/guardadoCasa';
import type { Casa } from '../core/casa/casa';
import type { Nodo } from '../core/expedicion/mapa';
import type { GameData, TipoNodo } from '../data/schemas';
import { t, type Idioma } from '../i18n/texto';
import { computeLayout, type Layout } from '../layout/layout';
import { addButton } from '../ui/button';
import { addText, COLORS, hexToNumber } from '../ui/text';

const ACENTO = hexToNumber(COLORS.accent);
// Capas: el mapa se desplaza; la barra superior y los paneles quedan fijos.
const Z = { mapa: 0, barra: 100, panel: 200 };
// Cada hijo, no solo el contenedor: los toques usan el scrollFactor del hijo.
const fijar = (c: Phaser.GameObjects.Container) => {
  c.setScrollFactor(0);
  c.list.forEach((o) => (o as Phaser.GameObjects.Rectangle).setScrollFactor(0));
};

/**
 * Mapa de la expedición: recorrido horizontal fijo, con gráficos provisionales. La lógica
 * (qué nodos se pueden elegir, qué pasa en cada uno) está en core/expedicion; esta escena la dibuja.
 */
export class MapaScene extends Phaser.Scene {
  private gameData!: GameData;
  private idioma: Idioma = 'es';
  private exp!: Expedicion;
  private l!: Layout;
  private arrastrado = 0;

  constructor() {
    super('Mapa');
  }

  init() {
    this.gameData = this.registry.get('gameData') as GameData;
    this.idioma = this.gameData.config.idioma;
  }

  create() {
    const onResize = () => this.scene.restart();
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', onResize));
    let exp = this.registry.get('expedicion') as Expedicion | undefined;
    if (!exp) {
      // Al abrir el juego: si hay una expedición guardada, se ofrece continuarla.
      const guardada = leerExpedicionGuardada(this.gameData);
      if (guardada) {
        this.mostrarInicio(guardada, registrarSalida(guardada, this.gameData));
        return;
      }
      // Sin expedición: se sale desde casa.
      this.scene.start('Casa');
      return;
    }
    this.exp = exp;
    // Un combate a medias (tras ver Datos o al continuar) se retoma desde el principio.
    if (exp.pendiente === 'combate') {
      guardarExpedicion(exp);
      this.scene.start('Combate', { expedicion: true });
      return;
    }
    this.input.on('pointerdown', () => { this.arrastrado = 0; });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown) return;
      const cam = this.cameras.main;
      this.arrastrado += Math.abs(p.x - p.prevPosition.x) + Math.abs(p.y - p.prevPosition.y);
      cam.scrollX -= p.x - p.prevPosition.x;
      cam.scrollY -= p.y - p.prevPosition.y;
    });
    // La rueda avanza en horizontal, que es hacia donde va el mapa.
    this.input.on('wheel', (_p: unknown, _o: unknown, dx: number, dy: number) => { this.cameras.main.scrollX += dx + dy; });
    this.dibujar();
  }

  private mostrarInicio(guardada: Expedicion, salida: 'combate' | 'evento' | null) {
    this.l = computeLayout(this.scale.width, this.scale.height);
    const ruta = this.gameData.recorridos.find((r) => r.id === guardada.ruta)!;
    let texto = `Tienes una expedición a medias en ${t(ruta.nombre, this.idioma)}.\nVida ${guardada.salud}/${guardada.vidaMaxima} · Dinero ${guardada.dinero}`;
    if (salida) {
      texto += `\n\n⚠ Saliste del juego ${salida === 'combate' ? 'en mitad de un combate' : 'tras un resultado negativo de un evento'}. `
        + `Salidas en esta expedición: ${guardada.salidas}.\n${t(penalizacion(guardada, this.gameData)!.nombre, this.idioma)}.`;
    }
    this.dialogo('Expedición guardada', texto, [
      { texto: 'Continuar', accion: () => { this.registry.set('expedicion', guardada); this.scene.restart(); } },
      { texto: 'Abandonarla y volver a casa (se pierde lo ganado)', accion: () => { borrarExpedicionGuardada(); this.scene.start('Casa'); } },
    ], this.l.fontSize * 24);
  }

  private dibujar() {
    // Terminada: se cobra en casa y se borra (una sola vez aunque se redibuje). Si no, se guarda.
    if (this.exp.resultado) terminarExpedicion(this.exp, this.registry.get('casa') as Casa, this.gameData);
    else guardarExpedicion(this.exp);
    this.children.removeAll(true);
    this.tweens.killAll();
    this.l = computeLayout(this.scale.width, this.scale.height);
    this.dibujarMapa(this.dibujarBarra());
    const p = this.exp.pendiente;
    if (this.exp.resultado) this.mostrarFin();
    else if (this.exp.resultadoEvento !== null) this.mostrarResultadoEvento();
    else if (p === 'evento') this.mostrarEvento();
    else if (p === 'tesoro') this.mostrarTesoro();
    else if (p === 'tienda') this.mostrarTienda();
    else if (p === 'progresion') this.mostrarProgresion();
  }

  private tipo(id: TipoNodo) {
    return this.gameData.nodos.find((n) => n.id === id)!;
  }

  // ---------- Barra superior (fija) ----------

  private dibujarBarra(): number {
    const { margin: m, fontSize: f, width: W } = this.l;
    const exp = this.exp;
    const ruta = this.gameData.recorridos.find((r) => r.id === exp.ruta)!;
    const barra = this.add.container(0, 0).setDepth(Z.barra);
    const titulo = addText(this, m, m, t(ruta.nombre, this.idioma), { size: f * 1.15, bold: true, color: COLORS.accent });
    const datos = addButton(this, 0, m, 'Datos', f * 0.8, () => {
      this.registry.set('volver', { escena: 'Mapa' });
      this.scene.start('DataDebug');
    });
    datos.x = W - m - datos.width / 2;
    const leyenda = addButton(this, 0, m, 'Leyenda', f * 0.8, () => this.mostrarLeyenda());
    leyenda.x = datos.x - datos.width / 2 - m / 2 - leyenda.width / 2;
    let linea = `Vida ${exp.salud}/${exp.vidaMaxima} · Dinero ${exp.dinero}`;
    if (exp.objetos.length) linea += ` · Objetos ${exp.objetos.length}`;
    const conds = Object.entries(exp.condiciones).map(([id, n]) => {
      const c = this.gameData.cuidados.condiciones.find((x) => x.id === id)!;
      return `${t(c.nombre, this.idioma)}${c.maxNiveles > 1 ? ` ${n}` : ''}`;
    });
    if (conds.length) linea += ` · ${conds.join(', ')}`;
    const pena = penalizacion(exp, this.gameData);
    if (pena) linea += ` · Salidas ${exp.salidas}: ${t(pena.nombre, this.idioma)}`;
    const pendientes = Object.entries(exp.estadosPendientes);
    if (pendientes.length) linea += ` · Próximo combate: ${pendientes.map(([id, n]) => `${this.nombreEstado(id)} ${n}`).join(', ')}`;
    const estado = addText(this, m, titulo.y + titulo.height + 4, linea, { size: f * 0.9, wrapWidth: W - m * 2 });
    const alto = estado.y + estado.height + m / 2;
    barra.add([this.add.rectangle(0, 0, W, alto, COLORS.background, 0.96).setOrigin(0).setInteractive(), titulo, leyenda, datos, estado]);
    barra.add(this.add.rectangle(0, alto - 1, W, 1, 0x444859).setOrigin(0));
    fijar(barra);
    return alto;
  }

  // ---------- Mapa (se arrastra) ----------

  private dibujarMapa(arriba: number) {
    const { margin: m, fontSize: f, width: W, height: H } = this.l;
    const mapa = this.exp.mapa;
    const columnas = Math.max(...mapa.map((n) => n.x)) + 1;
    const franjas = Math.max(...mapa.map((n) => n.y)) + 1;
    const colAncho = Math.max(64, f * 4.6);
    const franjaAlto = Phaser.Math.Clamp((H - arriba - m * 2) / franjas, Math.max(70, f * 4.4), f * 8);
    const radio = Math.min(f * 1.5, colAncho * 0.34, franjaAlto * 0.3);
    const ancho = colAncho * columnas + m * 2;
    const alto = franjaAlto * franjas;
    const izq = Math.max(0, (W - ancho) / 2) + m;
    const top = arriba + Math.max(m, (H - arriba - alto) / 2);
    const pos = (n: Nodo) => ({ x: izq + (n.x + 0.5) * colAncho, y: top + (n.y + 0.5) * franjaAlto });

    const disponibles = nodosDisponibles(this.exp);
    const actual = nodoActual(this.exp);
    const recorrido = new Set(this.exp.camino);
    // Una unión está recorrida si sus dos nodos aparecen seguidos en el camino.
    const usada = (a: string, b: string) => this.exp.camino.some((id, i) => id === a && this.exp.camino[i + 1] === b);

    const lineas = this.add.graphics().setDepth(Z.mapa);
    for (const n of mapa) {
      const a = pos(n);
      for (const id of n.siguientes) {
        const b = pos(nodo(this.exp, id));
        const u = usada(n.id, id);
        lineas.lineStyle(u ? 5 : 3, u ? ACENTO : 0x555a70, u ? 0.95 : 0.8).lineBetween(a.x, a.y, b.x, b.y);
      }
    }

    for (const n of mapa) {
      const { x, y } = pos(n);
      const estilo = this.tipo(n.tipo).icono;
      const puede = disponibles.includes(n);
      const r = n.tipo === 'jefe' || n.tipo === 'miniboss' ? radio * 1.2 : radio;
      const circulo = this.add.circle(x, y, r, hexToNumber(estilo.color)).setDepth(Z.mapa + 1)
        .setStrokeStyle(puede || n === actual ? 3 : 1, puede || n === actual ? ACENTO : 0x8a8ea0)
        .setAlpha(recorrido.has(n.id) && n !== actual ? 0.5 : 1);
      addText(this, x, y, estilo.letra, { size: r * (estilo.letra.length > 1 ? 0.7 : 0.95), bold: true }).setOrigin(0.5).setDepth(Z.mapa + 2);
      if (n === actual) addText(this, x, y + r + 2, '▲', { size: f * 0.8, color: COLORS.accent }).setOrigin(0.5, 0).setDepth(Z.mapa + 2);
      if (puede) {
        this.tweens.add({ targets: circulo, scale: 1.12, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        circulo.setInteractive({ useHandCursor: true }).on('pointerup', () => {
          if (this.arrastrado < 10) this.elegir(n);
        });
      }
    }

    const cam = this.cameras.main;
    cam.setBounds(0, 0, Math.max(W, ancho), Math.max(H, top + alto + m));
    cam.scrollX = pos(actual).x - W * 0.3;
    cam.scrollY = 0;
  }

  private elegir(n: Nodo) {
    entrar(this.exp, n);
    if (this.exp.pendiente === 'combate') {
      guardarExpedicion(this.exp);
      this.scene.start('Combate', { expedicion: true });
    }
    else this.dibujar();
  }

  // ---------- Paneles (fijos) ----------

  /** Panel centrado con fondo que bloquea el mapa. */
  private panel(anchoMax: number) {
    const { width: W, height: H, margin: m } = this.l;
    const ancho = Math.min(W - m * 2, anchoMax);
    const capa = this.add.container(0, 0).setDepth(Z.panel);
    capa.add(this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive());
    const fondo = this.add.rectangle((W - ancho) / 2, 0, ancho, 10, 0x14151b, 0.98).setOrigin(0).setStrokeStyle(2, ACENTO);
    capa.add(fondo);
    return { capa, fondo, x: (W - ancho) / 2, ancho };
  }

  /** Ajusta el alto del panel al contenido y lo centra en vertical. */
  private cerrarPanel(capa: Phaser.GameObjects.Container, fondo: Phaser.GameObjects.Rectangle, abajo: number) {
    const { height: H, margin: m } = this.l;
    fondo.height = abajo + m;
    fondo.setSize(fondo.width, fondo.height);
    const dy = Math.max(m / 2, (H - fondo.height) / 2);
    capa.list.slice(1).forEach((o) => { (o as unknown as { y: number }).y += dy; });
    fijar(capa);
  }

  /** Panel con título, texto y una lista de botones (texto largo que se parte en líneas). */
  private dialogo(titulo: string, texto: string, opciones: { texto: string; accion?: () => void }[], anchoMax?: number) {
    const { margin: m, fontSize: f } = this.l;
    const { capa, fondo, x, ancho } = this.panel(anchoMax ?? f * 28);
    const dentro = ancho - m * 2;
    const tt = addText(this, x + m, m, titulo, { size: f * 1.3, bold: true, color: COLORS.accent, wrapWidth: dentro });
    const tx = addText(this, x + m, tt.y + tt.height + m / 2, texto, { size: f, wrapWidth: dentro });
    capa.add([tt, tx]);
    let y = tx.y + tx.height + m;
    for (const o of opciones) {
      const etiqueta = addText(this, x + m * 1.5, y + m / 2, o.texto, { size: f * 0.9, wrapWidth: dentro - m, color: o.accion ? COLORS.text : COLORS.textDim });
      const boton = this.add.rectangle(x + m, y, dentro, etiqueta.height + m, o.accion ? COLORS.panelLight : COLORS.panel).setOrigin(0).setStrokeStyle(2, 0x555a70);
      if (o.accion) boton.setInteractive({ useHandCursor: true }).on('pointerup', o.accion);
      capa.add([boton, etiqueta]);
      y += boton.height + m / 2;
    }
    this.cerrarPanel(capa, fondo, y);
    return capa;
  }

  private nombreNodo() {
    return t(this.tipo(nodoActual(this.exp).tipo).nombre, this.idioma);
  }

  private mostrarEvento() {
    const evento = this.gameData.eventos.find((e) => e.id === nodoActual(this.exp).evento)!;
    this.dialogo(t(evento.nombre, this.idioma), t(evento.texto, this.idioma), evento.opciones.map((o, i) => ({
      texto: t(o.texto, this.idioma),
      accion: () => { elegirOpcion(this.exp, this.gameData, i); this.dibujar(); },
    })));
  }

  /** Tras elegir: qué pasó. Cerrar el juego aquí con un resultado negativo cuenta como salida. */
  private mostrarResultadoEvento() {
    const evento = this.gameData.eventos.find((e) => e.id === nodoActual(this.exp).evento)!;
    const opcion = evento.opciones[this.exp.resultadoEvento!];
    const lineas = opcion.efectos.map((ef) => (ef.tipo === 'curar'
      ? `Recuperas el ${ef.porcentaje} % de la vida.`
      : ef.tipo === 'perderVida' ? `Pierdes ${ef.cantidad} de vida.` : `${this.nombreEstado(ef.estado)} ${ef.cantidad} en el próximo combate.`));
    this.dialogo(t(evento.nombre, this.idioma), `Elegiste: ${t(opcion.texto, this.idioma)}\n\n${lineas.join('\n') || 'No pasa nada.'}\nVida ${this.exp.salud}/${this.exp.vidaMaxima}`, [
      { texto: 'Seguir', accion: () => { cerrarResultadoEvento(this.exp); this.dibujar(); } },
    ]);
  }

  private mostrarTesoro() {
    const n = nodoActual(this.exp);
    const objeto = this.gameData.objetos.find((o) => o.id === n.objeto);
    const texto = objeto
      ? `Encuentras: ${t(objeto.nombre, this.idioma)} (especial de zona).\n${t(objeto.descripcion, this.idioma)}`
      : `Encuentras ${n.dinero} de dinero.`;
    this.dialogo(this.nombreNodo(), texto, [
      { texto: 'Recoger', accion: () => { abrirTesoro(this.exp); this.dibujar(); } },
    ]);
  }

  private mostrarTienda() {
    this.dialogo(this.nombreNodo(), 'Próximamente: aquí podrás comprar objetos.', [
      { texto: 'Seguir', accion: () => { salirTienda(this.exp); this.dibujar(); } },
    ]);
  }

  private mostrarProgresion() {
    const ruta = this.gameData.recorridos.find((r) => r.id === this.exp.ruta)!;
    this.dialogo(this.nombreNodo(), `Has superado ${t(ruta.nombre, this.idioma)}. Llevas ${this.exp.dinero} de dinero.`, [
      { texto: 'Seguir a la siguiente zona (próximamente)' },
      { texto: 'Volver a casa (conservas lo ganado)', accion: () => { volverACasa(this.exp); this.dibujar(); } },
    ]);
  }

  private mostrarFin() {
    const derrota = this.exp.resultado === 'derrota';
    this.dialogo(
      derrota ? 'Derrota en la expedición' : '¡De vuelta a casa!',
      derrota
        ? `Pierdes el ${this.gameData.balance.perdidaDineroDerrota} % del dinero ganado y todos los objetos. Te quedan: ${this.exp.dinero}`
        : `Dinero conseguido: ${this.exp.dinero}` + (this.exp.objetos.length
          ? `\nObjetos: ${this.exp.objetos.map((id) => t(this.gameData.objetos.find((o) => o.id === id)!.nombre, this.idioma)).join(', ')}`
          : ''),
      [{ texto: 'Volver a casa', accion: () => { this.registry.remove('expedicion'); this.scene.start('Casa'); } }],
      this.l.fontSize * 24,
    );
  }

  private mostrarLeyenda() {
    const { margin: m, fontSize: f, width: W, height: H } = this.l;
    const tipos = this.gameData.nodos;
    const columnas = W > H ? 2 : 1;
    const { capa, fondo, x, ancho } = this.panel(f * (columnas === 2 ? 40 : 24));
    const filaAlto = f * 2.4;
    const colAncho = (ancho - m * 2) / columnas;
    const titulo = addText(this, x + m, m, 'Leyenda', { size: f * 1.2, bold: true, color: COLORS.accent });
    capa.add(titulo);
    const y0 = titulo.y + titulo.height + m / 2;
    tipos.forEach((tp, i) => {
      const cx = x + m + Math.floor(i / Math.ceil(tipos.length / columnas)) * colAncho;
      const cy = y0 + (i % Math.ceil(tipos.length / columnas)) * filaAlto;
      const r = f * 0.9;
      capa.add(this.add.circle(cx + r, cy + filaAlto / 2, r, hexToNumber(tp.icono.color)).setStrokeStyle(1, 0x8a8ea0));
      capa.add(addText(this, cx + r, cy + filaAlto / 2, tp.icono.letra, { size: r * (tp.icono.letra.length > 1 ? 0.7 : 0.95), bold: true }).setOrigin(0.5));
      capa.add(addText(this, cx + r * 2 + m / 2, cy + f * 0.2, t(tp.nombre, this.idioma), { size: f * 0.85, bold: true }));
      capa.add(addText(this, cx + r * 2 + m / 2, cy + f * 1.25, t(tp.descripcion, this.idioma), { size: f * 0.7, color: COLORS.textDim, wrapWidth: colAncho - r * 2 - m }));
    });
    const y = y0 + Math.ceil(tipos.length / columnas) * filaAlto + m / 2;
    const cerrar = addButton(this, 0, y, 'Cerrar', f * 0.9, () => capa.destroy());
    cerrar.x = x + ancho / 2;
    capa.add(cerrar);
    this.cerrarPanel(capa, fondo, y + cerrar.height);
  }

  private nombreEstado(id: string) {
    const e = this.gameData.estados.find((s) => s.id === id);
    return e ? t(e.nombre, this.idioma) : id;
  }
}
