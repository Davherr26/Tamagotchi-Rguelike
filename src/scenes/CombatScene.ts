import Phaser from 'phaser';
import { BLOQUEO, Combate, type Combatiente, type Evento } from '../core/combat/combat';
import { describeEffect } from '../core/effects/describe';
import { crearFlujos } from '../core/rng';
import type { GameData } from '../data/schemas';
import { t, type Idioma } from '../i18n/texto';
import { computeLayout, type Layout } from '../layout/layout';
import { addButton } from '../ui/button';
import { addText, COLORS, hexToNumber } from '../ui/text';

type Container = Phaser.GameObjects.Container;

/** shortcut: siempre el perro hasta que exista el menú de casa (la mascota que se cuida en casa). */
const MASCOTA = 'perro';
const REGISTRO_MAX = 60;
const COLOR_TIPO_CARTA = { ataque: 0xd86a5a, magia: 0x6a8ad8 };
const COLOR_TIPO_ESTADO: Record<string, string> = { negativo: COLORS.error, positivo: COLORS.ok, especial: COLORS.accent };

/**
 * Hito 3: combate jugable con gráficos provisionales.
 * Toda la lógica está en Combate; esta escena solo dibuja su estado y le pasa los toques.
 * Se redibuja entera tras cada acción y al cambiar el tamaño de la pantalla.
 */
export class CombatScene extends Phaser.Scene {
  private gameData!: GameData;
  private idioma: Idioma = 'es';
  private combate: Combate | null = null;
  private semilla = 0;
  private numEnemigos = 1;
  private seleccion: number | null = null;
  private registro: string[] = [];
  private tiradas: string[] = [];
  private aviso = '';
  private depuracion = false;

  constructor() {
    super('Combate');
  }

  init() {
    this.gameData = this.registry.get('gameData') as GameData;
    this.idioma = this.gameData.config.idioma;
  }

  create() {
    if (this.combate) this.dibujar();
    else this.nuevoCombate();
    // Tocar un espacio vacío cancela la carta elegida.
    this.input.on('pointerup', (_p: Phaser.Input.Pointer, tocados: unknown[]) => {
      if (tocados.length === 0 && this.seleccion !== null) {
        this.seleccion = null;
        this.dibujar();
      }
    });
    const onResize = () => this.dibujar();
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', onResize));
  }

  // ---------- Acciones ----------

  private nuevoCombate() {
    this.semilla = Math.floor(Math.random() * 2 ** 32);
    const { combate, eventos } = Combate.iniciar(this.gameData, {
      mascota: MASCOTA,
      enemigos: Array<string>(this.numEnemigos).fill('paloma'),
      rng: crearFlujos(this.semilla).combate,
    });
    this.combate = combate;
    this.registro = [];
    this.tiradas = [];
    this.seleccion = null;
    this.aviso = '';
    this.anotar(eventos);
    this.dibujar();
  }

  private intentar(accion: () => Evento[]) {
    try {
      this.anotar(accion());
      this.aviso = '';
    } catch (e) {
      this.aviso = e instanceof Error ? e.message : String(e);
    }
    this.seleccion = null;
    this.dibujar();
  }

  private tocarCarta(i: number) {
    if (this.seleccion !== i) {
      this.seleccion = i;
      this.aviso = '';
      return this.dibujar();
    }
    const carta = this.carta(this.combate!.mazo.mano[i]);
    if (carta.objetivo === 'enemigo') {
      const vivos = this.enemigosVivos();
      if (vivos.length !== 1) {
        this.aviso = 'Toca un enemigo para elegir el objetivo';
        return this.dibujar();
      }
      return this.intentar(() => this.combate!.jugarCarta(i, vivos[0].id));
    }
    this.intentar(() => this.combate!.jugarCarta(i));
  }

  private tocarEnemigo(id: string) {
    const i = this.seleccion;
    if (i === null || this.carta(this.combate!.mazo.mano[i]).objetivo !== 'enemigo') return;
    this.intentar(() => this.combate!.jugarCarta(i, id));
  }

  /** Depuración: llena la mano con N cartas del mazo de la mascota (pueden repetirse). */
  private manoDePrueba(n: number) {
    const c = this.combate!;
    const ids = this.gameData.mascotas.find((m) => m.id === MASCOTA)!.mazo.map((e) => e.carta);
    c.mazo.mano = Array.from({ length: n }, (_, i) => ids[i % ids.length]);
    c.tamanoMano = n;
    this.seleccion = null;
    this.dibujar();
  }

  // ---------- Textos ----------

  private carta(id: string) {
    return this.gameData.cartas.find((c) => c.id === id)!;
  }

  private enemigosVivos() {
    return this.combate!.combatientes.filter((c) => c.bando === 'enemigo' && c.salud > 0);
  }

  private nombre(id: string): string {
    const c = this.combate!.combatiente(id);
    if (c.bando === 'mascota') return t(this.gameData.mascotas.find((m) => m.id === c.defId)!.nombre, this.idioma);
    const base = t(this.gameData.enemigos.find((e) => e.id === c.defId)!.nombre, this.idioma);
    return this.numEnemigos > 1 ? `${base} ${Number(id.split('_').at(-1)) + 1}` : base;
  }

  private nombreEstado(id: string) {
    const e = this.gameData.estados.find((s) => s.id === id);
    return e ? t(e.nombre, this.idioma) : id;
  }

  private anotar(eventos: Evento[]) {
    for (const e of eventos) {
      if (e.tipo === 'ronda') {
        for (const tirada of e.tiradas) {
          this.tiradas.push(`Ronda ${e.ronda}: ${Object.entries(tirada.valores).map(([id, v]) => `${this.nombre(id)} 🎲${v}`).join(', ')}`);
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
      case 'alFondo': return `Manda ${nc(e.carta)} al fondo del mazo`;
      case 'carta': return `${n(e.id)} juega ${nc(e.carta)}${e.objetivo && e.objetivo !== e.id ? ` sobre ${n(e.objetivo)}` : ''}`;
      case 'cartaPerdida': return `${n(e.id)} pierde ${nc(e.carta)}: está ${this.nombreEstado(e.estado)}`;
      case 'dano': return `${n(e.origen)} hace ${e.cantidad} de daño a ${n(e.objetivo)}`;
      case 'armadura': return `${n(e.id)} gana ${e.cantidad} de armadura`;
      case 'curar': return `${n(e.id)} recupera ${e.cantidad} de vida`;
      case 'estado':
        return e.cantidad > 0
          ? `${n(e.id)} recibe ${this.nombreEstado(e.estado)} ${e.cantidad}`
          : `${n(e.id)} pierde ${-e.cantidad} de ${this.nombreEstado(e.estado)}`;
      case 'inmune': return `${n(e.id)} es inmune a ${this.nombreEstado(e.estado)}`;
      case 'muerte': return `${n(e.id)} cae`;
      case 'avisoBucle': return `⚠ ${e.acciones} acciones en un turno (¿bucle?)`;
      case 'fin': return e.resultado === 'victoria' ? '¡Victoria!' : 'Derrota';
    }
  }

  // ---------- Dibujo ----------

  private dibujar() {
    this.children.removeAll(true);
    const l = computeLayout(this.scale.width, this.scale.height);
    const c = this.combate!;
    const { margin: m, fontSize: f, width: W, height: H } = l;

    // Barra superior
    const titulo = addText(this, m, m, `Ronda ${c.ronda}`, { size: f * 1.2, bold: true, color: COLORS.accent });
    let bx = W - m;
    let barraAlto = titulo.height;
    for (const [label, fn] of [
      ['Datos', () => this.scene.start('DataDebug')],
      [this.depuracion ? 'Cerrar depuración' : 'Depuración', () => { this.depuracion = !this.depuracion; this.dibujar(); }],
    ] as const) {
      const b = addButton(this, 0, m, label, f * 0.8, fn);
      b.x = bx - b.width / 2;
      bx -= b.width + m / 2;
      barraAlto = Math.max(barraAlto, b.height);
    }
    let y = m + barraAlto + m / 2;

    // Fila de turnos
    y += this.dibujarFila(m, y, W - m * 2, f) + m / 2;

    // Botones y mano (de abajo arriba)
    const botonesY = H - m - f * 2;
    const cartaH = Math.min(H * 0.27, (W / 3.2) * 1.4, f * 13);
    const cartaW = cartaH / 1.4;
    const manoCentroY = botonesY - m - cartaH / 2 - cartaH * 0.08;
    const arenaAbajo = manoCentroY - cartaH / 2 - m;

    this.dibujarArena(l, y, arenaAbajo);
    this.dibujarMano(l, manoCentroY, cartaW, cartaH);
    this.dibujarBotones(l, botonesY);
    if (this.depuracion) this.dibujarDepuracion(l, y, arenaAbajo);
    if (c.resultado) this.dibujarFin(l);
  }

  private dibujarFila(x: number, y: number, ancho: number, f: number): number {
    const c = this.combate!;
    const etiqueta = addText(this, x, y, 'Turnos:', { size: f * 0.8, color: COLORS.textDim });
    let cx = x + etiqueta.width + f / 2;
    let fila = y;
    const alto = f * 1.5;
    c.orden.forEach((id) => {
      const cb = c.combatiente(id);
      const texto = addText(this, 0, 0, this.nombre(id), { size: f * 0.75, bold: id === c.actor.id });
      const w = texto.width + f;
      if (cx + w > x + ancho) {
        cx = x;
        fila += alto + 4;
      }
      const color = cb.bando === 'mascota' ? this.gameData.mascotas.find((mm) => mm.id === cb.defId)!.color : this.gameData.enemigos.find((e) => e.id === cb.defId)!.color;
      this.add.rectangle(cx, fila, w, alto, hexToNumber(color), cb.salud > 0 ? 0.35 : 0.1).setOrigin(0)
        .setStrokeStyle(id === c.actor.id ? 3 : 1, id === c.actor.id ? hexToNumber(COLORS.accent) : 0x555a70);
      texto.setPosition(cx + f / 2, fila + (alto - texto.height) / 2).setDepth(1).setAlpha(cb.salud > 0 ? 1 : 0.4);
      cx += w + 4;
    });
    return fila + alto - y;
  }

  private dibujarArena(l: Layout, arriba: number, abajo: number) {
    const { margin: m, fontSize: f, width: W } = l;
    const c = this.combate!;
    const enemigos = c.combatientes.filter((cb) => cb.bando === 'enemigo');
    const apuntando = this.seleccion !== null && this.carta(c.mazo.mano[this.seleccion]).objetivo === 'enemigo';

    if (l.orientation === 'vertical') {
      const ancho = Math.min((W - m * (enemigos.length + 1)) / enemigos.length, f * 14);
      const total = ancho * enemigos.length + m * (enemigos.length - 1);
      enemigos.forEach((e, i) => this.dibujarCombatiente(e, (W - total) / 2 + i * (ancho + m), arriba, ancho, f, apuntando));
      const panel = this.dibujarCombatiente(c.mascota, (W - Math.min(W - m * 2, f * 16)) / 2, 0, Math.min(W - m * 2, f * 16), f, false);
      panel.y = Math.max(abajo - panel.getBounds().height, arriba + f * 9);
    } else {
      const anchoMascota = Math.min(W * 0.3, f * 16);
      this.dibujarCombatiente(c.mascota, m, arriba, anchoMascota, f, false);
      const zonaX = m * 2 + anchoMascota;
      const zonaW = W - zonaX - m;
      const ancho = Math.min((zonaW - m * (enemigos.length - 1)) / enemigos.length, f * 14);
      enemigos.forEach((e, i) => this.dibujarCombatiente(e, zonaX + zonaW - (enemigos.length - i) * (ancho + m) + m, arriba, ancho, f, apuntando));
    }
  }

  private dibujarCombatiente(cb: Combatiente, x: number, y: number, w: number, f: number, apuntando: boolean): Container {
    const vivo = cb.salud > 0;
    const def = cb.bando === 'mascota' ? this.gameData.mascotas.find((mm) => mm.id === cb.defId)! : this.gameData.enemigos.find((e) => e.id === cb.defId)!;
    const pad = f * 0.5;
    const cont = this.add.container(x, y);
    const bg = this.add.rectangle(0, 0, w, 10, COLORS.panel).setOrigin(0);
    cont.add(bg);

    const lado = Math.min(w * 0.3, f * 3.2);
    cont.add(this.add.rectangle(pad, pad, lado, lado, hexToNumber(def.color)).setOrigin(0));
    const nombre = addText(this, pad * 2 + lado, pad, this.nombre(cb.id), { size: f * 0.95, bold: true, wrapWidth: w - lado - pad * 3 });
    const vel = addText(this, pad * 2 + lado, nombre.y + nombre.height + 2, `Vel ${cb.velocidad}`, { size: f * 0.75, color: COLORS.textDim });
    cont.add([nombre, vel]);

    let cy = pad + lado + pad;
    const barraW = w - pad * 2;
    const barraH = f * 1.1;
    cont.add(this.add.rectangle(pad, cy, barraW, barraH, 0x55303a).setOrigin(0));
    cont.add(this.add.rectangle(pad, cy, barraW * (cb.salud / cb.vidaMaxima), barraH, 0x4fae5d).setOrigin(0));
    cont.add(addText(this, pad + barraW / 2, cy + barraH / 2, `Vida ${cb.salud}/${cb.vidaMaxima}`, { size: f * 0.75, bold: true }).setOrigin(0.5));
    cy += barraH + pad / 2;

    const armadura = cb.armaduraBase + cb.armadura;
    const datos = addText(this, pad, cy, `Concentración ${cb.concentracion}${armadura ? ` · Armadura ${armadura}` : ''}`,
      { size: f * 0.75, color: COLORS.textDim, wrapWidth: barraW });
    cont.add(datos);
    cy += datos.height + pad / 2;

    // Estados: tocar uno muestra su descripción.
    let ex = pad;
    let chipAlto = 0;
    const chips: [string, string, string][] = [
      ...Object.entries(cb.estados).map(([id, n]) => [id, `${this.nombreEstado(id)} ${n}`, COLOR_TIPO_ESTADO[this.gameData.estados.find((s) => s.id === id)?.tipo ?? 'especial']] as [string, string, string]),
      ...Object.keys(cb.inmunidades).map((id) => [id, `Inmune: ${this.nombreEstado(id)}`, COLORS.textDim] as [string, string, string]),
    ];
    for (const [id, texto, color] of chips) {
      const chip = addText(this, 0, 0, texto, { size: f * 0.7, color });
      const cw = chip.width + f * 0.6;
      if (ex + cw > w - pad && ex > pad) {
        ex = pad;
        cy += chip.height + f * 0.5;
      }
      const fondo = this.add.rectangle(ex, cy, cw, chip.height + f * 0.3, COLORS.panelLight).setOrigin(0)
        .setInteractive({ useHandCursor: true })
        .on('pointerup', () => {
          const estado = this.gameData.estados.find((s) => s.id === id);
          this.aviso = estado ? `${t(estado.nombre, this.idioma)}: ${t(estado.descripcion, this.idioma)}` : id;
          this.dibujar();
        });
      chip.setPosition(ex + f * 0.3, cy + f * 0.15);
      cont.add([fondo, chip]);
      ex += cw + 4;
      chipAlto = chip.height + f * 0.5;
    }
    cy += chipAlto;

    bg.height = cy + pad / 2;
    bg.setSize(w, bg.height);
    const objetivo = apuntando && vivo && cb.bando === 'enemigo';
    bg.setStrokeStyle(objetivo ? 3 : 1, objetivo ? hexToNumber(COLORS.accent) : 0x555a70);
    if (cb.bando === 'enemigo' && vivo) {
      bg.setInteractive({ useHandCursor: objetivo }).on('pointerup', () => this.tocarEnemigo(cb.id));
    }
    if (!vivo) cont.setAlpha(0.35);
    return cont;
  }

  /** Mano en abanico: las cartas se superponen más cuantas más hay; la seleccionada sube y se agranda. */
  private dibujarMano(l: Layout, centroY: number, cartaW: number, cartaH: number) {
    const c = this.combate!;
    const mano = c.mazo.mano;
    const n = mano.length;
    if (n === 0) return;
    const disponible = l.width - l.margin * 2 - cartaH * 0.25; // hueco para las esquinas giradas
    const paso = n > 1 ? Math.min(cartaW * 0.95, (disponible - cartaW) / (n - 1)) : 0;
    const medio = (n - 1) / 2;
    const giro = medio > 0 ? Math.min(6, 12 / medio) : 0; // las de los extremos giran 12° como mucho
    mano.forEach((id, i) => {
      const rel = i - medio;
      const elegida = i === this.seleccion;
      const carta = this.carta(id);
      const jugable = !c.resultado && carta.coste <= c.mascota.concentracion && !c.mascota.estados[BLOQUEO[carta.tipo]];
      const vis = this.dibujarCarta(id, cartaW, cartaH, jugable);
      vis.setPosition(l.width / 2 + rel * paso, centroY + (medio > 0 ? (rel / medio) ** 2 * cartaH * 0.08 : 0));
      vis.setAngle(rel * giro).setDepth(i);
      if (elegida) vis.setAngle(0).setScale(1.3).setDepth(100).setY(centroY - cartaH * 0.3);
      vis.setInteractive({ useHandCursor: true }).on('pointerup', () => this.tocarCarta(i));
    });
  }

  private dibujarCarta(id: string, w: number, h: number, jugable: boolean): Container {
    const carta = this.carta(id);
    const pad = w * 0.07;
    const fs = Math.max(9, w / 9);
    const bg = this.add.rectangle(0, 0, w, h, COLORS.panelLight).setStrokeStyle(3, COLOR_TIPO_CARTA[carta.tipo]);
    const nombre = addText(this, -w / 2 + pad, -h / 2 + pad, t(carta.nombre, this.idioma), { size: fs, bold: true, wrapWidth: w - pad * 2 - fs * 1.6 });
    const coste = addText(this, w / 2 - pad, -h / 2 + pad, String(carta.coste), { size: fs * 1.1, bold: true, color: COLORS.accent }).setOrigin(1, 0);
    const tipo = addText(this, -w / 2 + pad, nombre.y + nombre.height + 2, carta.tipo === 'ataque' ? 'Ataque · fin de turno' : 'Magia',
      { size: fs * 0.7, color: COLORS.textDim, wrapWidth: w - pad * 2 });
    const efectos = addText(this, -w / 2 + pad, tipo.y + tipo.height + pad / 2,
      carta.efectos.map((e) => describeEffect(e, this.gameData.estados, this.idioma)).join('\n'),
      { size: fs * 0.78, wrapWidth: w - pad * 2 });
    if (!jugable) {
      // Opaca para no transparentar las cartas de detrás; solo se apaga el contenido.
      bg.setFillStyle(COLORS.panel);
      for (const txt of [nombre, coste, tipo, efectos]) txt.setAlpha(0.45);
    }
    return this.add.container(0, 0, [bg, nombre, coste, tipo, efectos]).setSize(w, h);
  }

  private dibujarBotones(l: Layout, y: number) {
    const { margin: m, fontSize: f, width: W } = l;
    const c = this.combate!;
    const activo = !c.resultado;
    const fin = addButton(this, m, y, 'Terminar turno', f * 0.85, () => this.intentar(() => c.terminarTurno()), activo);
    const fondo = addButton(this, fin.x + fin.width / 2 + m / 2, y, c.alFondoUsado ? 'Al fondo (usado)' : 'Al fondo',
      f * 0.85, () => this.intentar(() => c.mandarAlFondo(this.seleccion!)), activo && this.seleccion !== null && !c.alFondoUsado);
    const texto = this.aviso || (this.seleccion !== null ? 'Toca otra vez la carta para jugarla' : 'Toca una carta para elegirla');
    const avisoX = fondo.x + fondo.width / 2 + m;
    const aviso = addText(this, avisoX, 0, texto, { size: f * 0.75, color: this.aviso ? COLORS.accent : COLORS.textDim, wrapWidth: Math.max(f * 6, W - avisoX - m) });
    aviso.y = y + (fin.height - aviso.height) / 2;
    if (aviso.y + aviso.height > l.height) aviso.y = l.height - aviso.height - 2;
  }

  private dibujarDepuracion(l: Layout, arriba: number, abajo: number) {
    const { margin: m, fontSize: f, width: W } = l;
    const x = l.orientation === 'vertical' ? m : W * 0.4;
    const w = W - x - m;
    const panel = this.add.container(0, 0).setDepth(200);
    panel.add(this.add.rectangle(x, arriba, w, abajo - arriba, 0x14151b, 0.95).setOrigin(0).setStrokeStyle(1, 0x555a70).setInteractive());
    const s = f * 0.75;
    let y = arriba + m / 2;
    const cabecera = addText(this, x + m / 2, y, `Semilla de combate: ${this.semilla}`, { size: s, color: COLORS.accent });
    panel.add(cabecera);
    y += cabecera.height + m / 2;

    let bx = x + m / 2;
    const botones: [string, () => void][] = [
      ['Mano 5', () => this.manoDePrueba(5)], ['Mano 10', () => this.manoDePrueba(10)], ['Mano 20', () => this.manoDePrueba(20)],
      ...[1, 2, 3].map((n) => [`${n} enemigo${n > 1 ? 's' : ''}`, () => { this.numEnemigos = n; this.nuevoCombate(); }] as [string, () => void]),
      ['Reiniciar', () => this.nuevoCombate()],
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

    const lineas = [
      'Dados de desempate (el jugador no los ve):',
      ...(this.tiradas.length ? this.tiradas : ['(ninguno todavía)']),
      '',
      'Registro:',
    ];
    const cabe = Math.max(0, Math.floor((abajo - y - m / 2) / (s * 1.25)) - lineas.length);
    const texto = addText(this, x + m / 2, y, [...lineas, ...this.registro.slice(-cabe)].join('\n'), { size: s, wrapWidth: w - m });
    texto.setCrop(0, 0, w, abajo - y - m / 4);
    panel.add(texto);
  }

  private dibujarFin(l: Layout) {
    const { fontSize: f, width: W, height: H } = l;
    const victoria = this.combate!.resultado === 'victoria';
    this.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setDepth(300).setInteractive();
    const titulo = addText(this, W / 2, H / 2 - f * 2, victoria ? '¡Victoria!' : 'Derrota', { size: f * 2.4, bold: true, color: victoria ? COLORS.ok : COLORS.error })
      .setOrigin(0.5).setDepth(301);
    const vida = addText(this, W / 2, titulo.y + titulo.height, `Vida restante: ${this.combate!.mascota.salud}/${this.combate!.mascota.vidaMaxima}`, { size: f })
      .setOrigin(0.5, 0).setDepth(301);
    const b = addButton(this, 0, vida.y + vida.height + f, 'Otra vez', f, () => this.nuevoCombate()).setDepth(301);
    b.x = W / 2;
  }
}
