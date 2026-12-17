/**
 * Paneles compartidos por varias escenas: diálogo con opciones, configuración y pausa.
 * Quedan fijos en pantalla aunque la cámara se desplace (mapa) y tapan lo de detrás.
 */
import Phaser from 'phaser';
import { soltarRanura } from '../core/guardado/ranuras';
import { computeLayout } from '../layout/layout';
import { guardarAjustes, leerAjustes, type Ajustes } from './ajustes';
import { addButton } from './button';
import { addText, COLORS, hexToNumber } from './text';

// Por encima de todo lo de las escenas (el combate llega a 4000).
const PROFUNDIDAD = 10_000;

export interface Opcion {
  texto: string;
  accion: () => void;
  /** Botón en rojo (borrar, sobrescribir…). */
  peligro?: boolean;
}

/** Cada hijo, no solo el contenedor: los toques usan el scrollFactor del hijo. */
function fijar(c: Phaser.GameObjects.Container) {
  c.setScrollFactor(0);
  c.list.forEach((o) => (o as Phaser.GameObjects.Rectangle).setScrollFactor(0));
}

/**
 * Panel centrado. `contenido` dibuja desde (x, y) con el ancho dado y devuelve la y de abajo.
 * Devuelve la capa para poder cerrarla.
 */
export function panel(
  escena: Phaser.Scene, titulo: string, contenido: (capa: Phaser.GameObjects.Container, x: number, y: number, ancho: number) => number, anchoMax?: number,
) {
  const l = computeLayout(escena.scale.width, escena.scale.height);
  const { margin: m, fontSize: f, width: W, height: H } = l;
  const ancho = Math.min(W - m * 2, anchoMax ?? f * 26);
  const x = (W - ancho) / 2;
  const capa = escena.add.container(0, 0).setDepth(PROFUNDIDAD);
  capa.add(escena.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive());
  const fondo = escena.add.rectangle(x, 0, ancho, 10, 0x14151b, 0.98).setOrigin(0).setStrokeStyle(2, hexToNumber(COLORS.accent)).setInteractive();
  capa.add(fondo);
  const tt = addText(escena, x + m, m, titulo, { size: f * 1.3, bold: true, color: COLORS.accent, wrapWidth: ancho - m * 2 });
  capa.add(tt);
  const abajo = contenido(capa, x + m, tt.y + tt.height + m / 2, ancho - m * 2);
  fondo.height = abajo + m;
  fondo.setSize(ancho, fondo.height);
  // Centrado en vertical (o arriba si no cabe).
  const dy = Math.max(m / 2, (H - fondo.height) / 2);
  capa.list.slice(1).forEach((o) => { (o as unknown as { y: number }).y += dy; });
  fijar(capa);
  return capa;
}

/** Diálogo con un texto y una lista de botones a todo lo ancho. Cada botón cierra el diálogo antes de actuar. */
export function dialogo(escena: Phaser.Scene, titulo: string, texto: string, opciones: Opcion[], anchoMax?: number) {
  const { margin: m, fontSize: f } = computeLayout(escena.scale.width, escena.scale.height);
  const capa = panel(escena, titulo, (c, x, y, ancho) => {
    if (texto) {
      const tx = addText(escena, x, y, texto, { size: f * 0.95, wrapWidth: ancho });
      c.add(tx);
      y = tx.y + tx.height + m;
    }
    for (const o of opciones) {
      const etiqueta = addText(escena, x + ancho / 2, y + m / 2, o.texto, { size: f * 0.95, bold: true, wrapWidth: ancho - m, color: o.peligro ? COLORS.error : COLORS.text }).setOrigin(0.5, 0).setAlign('center');
      const boton = escena.add.rectangle(x, y, ancho, etiqueta.height + m, COLORS.panelLight).setOrigin(0).setStrokeStyle(2, o.peligro ? hexToNumber(COLORS.error) : 0x555a70)
        .setInteractive({ useHandCursor: true }).on('pointerup', () => { capa.destroy(); o.accion(); });
      c.add([boton, etiqueta]);
      y += boton.height + m / 2;
    }
    return y - m / 2;
  }, anchoMax);
  return capa;
}

/** Pregunta de sí o no para acciones que no se pueden deshacer. */
export function confirmar(escena: Phaser.Scene, titulo: string, texto: string, si: string, alConfirmar: () => void) {
  return dialogo(escena, titulo, texto, [
    { texto: si, accion: alConfirmar, peligro: true },
    { texto: 'Cancelar', accion: () => {} },
  ]);
}

/**
 * Configuración: volumen de música y efectos, idioma, velocidad de las animaciones (también las del
 * enemigo), reducir animaciones y pantalla completa (solo en PC). `alCerrar` permite a la escena
 * redibujarse con los ajustes nuevos.
 */
export function mostrarConfiguracion(escena: Phaser.Scene, alCerrar: () => void) {
  const { margin: m, fontSize: f } = computeLayout(escena.scale.width, escena.scale.height);
  const a = leerAjustes();
  let capa: Phaser.GameObjects.Container;
  const cambiar = (cambio: Partial<Ajustes>) => {
    guardarAjustes({ ...a, ...cambio });
    capa.destroy();
    mostrarConfiguracion(escena, alCerrar);
  };
  const vol = (v: number, d: number) => Math.max(0, Math.min(100, v + d));
  type Fila = [string, string, () => void, (() => void)?];
  const filas: Fila[] = [
    ['Música', `${a.volumenMusica} %`, () => cambiar({ volumenMusica: vol(a.volumenMusica, 10) }), () => cambiar({ volumenMusica: vol(a.volumenMusica, -10) })],
    ['Efectos', `${a.volumenEfectos} %`, () => cambiar({ volumenEfectos: vol(a.volumenEfectos, 10) }), () => cambiar({ volumenEfectos: vol(a.volumenEfectos, -10) })],
    ['Idioma', a.idioma === 'en' ? 'English' : 'Español', () => cambiar({ idioma: a.idioma === 'en' ? 'es' : 'en' })],
    ['Velocidad de animación', a.velocidad === 'rapida' ? 'Rápida' : 'Normal', () => cambiar({ velocidad: a.velocidad === 'rapida' ? 'normal' : 'rapida' })],
    ['Reducir animaciones', a.reducirAnimaciones ? 'Sí' : 'No', () => cambiar({ reducirAnimaciones: !a.reducirAnimaciones })],
  ];
  if (escena.sys.game.device.os.desktop && escena.scale.fullscreen.available) {
    filas.push(['Pantalla completa', escena.scale.isFullscreen ? 'Sí' : 'No', () => {
      if (escena.scale.isFullscreen) escena.scale.stopFullscreen();
      else escena.scale.startFullscreen();
      escena.time.delayedCall(200, () => { capa.destroy(); mostrarConfiguracion(escena, alCerrar); });
    }]);
  }
  capa = panel(escena, 'Configuración', (c, x, y, ancho) => {
    const s = f * 0.9;
    for (const [etiqueta, valor, mas, menos] of filas) {
      const txt = addText(escena, x, y, etiqueta, { size: s });
      // Con − y +: el valor en medio. Sin ellos: el valor es un botón que alterna.
      let alto: number;
      if (menos) {
        const bMas = addButton(escena, 0, y, '+', s, mas);
        bMas.x = x + ancho - bMas.width / 2;
        const v = addText(escena, bMas.x - bMas.width / 2 - m / 2, y + bMas.height / 2, valor, { size: s, bold: true }).setOrigin(1, 0.5);
        const bMenos = addButton(escena, 0, y, '−', s, menos);
        bMenos.x = v.x - f * 3.6 - m / 2 - bMenos.width / 2;
        c.add([bMas, v, bMenos]);
        alto = bMas.height;
      } else {
        const b = addButton(escena, 0, y, valor, s, mas);
        b.x = x + ancho - b.width / 2;
        c.add(b);
        alto = b.height;
      }
      txt.y = y + (alto - txt.height) / 2;
      c.add(txt);
      y += alto + m / 2;
    }
    const nota = addText(escena, x, y, 'El sonido llegará más adelante; el volumen ya se guarda.', { size: f * 0.75, color: COLORS.textDim, wrapWidth: ancho });
    const cerrar = addButton(escena, 0, nota.y + nota.height + m, 'Cerrar', s, () => { capa.destroy(); alCerrar(); });
    cerrar.x = x + ancho / 2;
    c.add([nota, cerrar]);
    return cerrar.y + cerrar.height / 2;
  });
}

/**
 * Pausa: seguir, configuración, opciones propias de la escena y "Guardar y salir al menú".
 * `guardar` deja todo guardado antes de salir.
 */
export function mostrarPausa(escena: Phaser.Scene, guardar: () => void, alCerrarConfig: () => void, extra: Opcion[] = []) {
  return dialogo(escena, 'Pausa', '', [
    { texto: 'Seguir jugando', accion: () => {} },
    { texto: 'Configuración', accion: () => mostrarConfiguracion(escena, alCerrarConfig) },
    ...extra,
    { texto: 'Guardar y salir al menú', accion: () => { guardar(); salirAlMenu(escena); } },
  ]);
}

/** Vuelve al menú principal soltando la partida cargada. */
export function salirAlMenu(escena: Phaser.Scene) {
  escena.registry.remove('casa');
  escena.registry.remove('expedicion');
  soltarRanura();
  escena.scene.start('Menu');
}
