/**
 * Mapa de una ruta: la forma es fija (viene de /data); lo que cambia con la semilla es el contenido
 * de cada nodo (enemigos, evento, dinero de los tesoros). Lógica pura.
 */
import { TIPOS_COMBATE, TIPOS_TESORO, type MapaRuta, type TipoNodo } from '../../data/schemas';
import type { Rng } from '../rng';

export interface Nodo {
  id: string;
  tipo: TipoNodo;
  x: number;
  y: number;
  siguientes: string[];
  /** Solo en combates. */
  enemigos: string[];
  campeones: boolean;
  /** Recompensa de un combate o de un tesoro. */
  dinero: number;
  /** Solo en eventos. */
  evento?: string;
  /** Solo en el Tesoro de zona: el objeto especial de la zona. */
  objeto?: string;
}

export const esCombate = (t: TipoNodo) => (TIPOS_COMBATE as readonly string[]).includes(t);
export const esTesoro = (t: TipoNodo) => (TIPOS_TESORO as readonly string[]).includes(t) || t === 'tesoro_zona';

export function crearMapa(cfg: MapaRuta, eventos: string[], rng: Rng): Nodo[] {
  // Eventos sin repetir hasta haberlos usado todos.
  const bolsa: string[] = [];
  const sacarEvento = () => {
    if (bolsa.length === 0) bolsa.push(...rng.shuffle([...eventos]));
    return bolsa.pop()!;
  };
  return cfg.nodos.map(({ id, tipo, x, y, siguientes }): Nodo => {
    const nodo: Nodo = { id, tipo, x, y, siguientes: [...siguientes], enemigos: [], campeones: false, dinero: 0 };
    if (esCombate(tipo)) {
      const grupos = cfg.combates[tipo as 'combate']!;
      // Al azar según el peso de cada enemigo.
      let tirada = rng.int(1, grupos.reduce((n, g) => n + g.peso, 0));
      const g = grupos.find((x) => (tirada -= x.peso) <= 0)!;
      Object.assign(nodo, { enemigos: [g.enemigo], campeones: g.campeones, dinero: g.dinero });
    } else if (tipo === 'tesoro_zona') nodo.objeto = cfg.tesoroZona!.objeto;
    else if (esTesoro(tipo)) {
      const r = cfg.tesoros[tipo as 'tesoro']!;
      nodo.dinero = rng.int(r.min, r.max);
    } else if (tipo === 'evento') nodo.evento = sacarEvento();
    return nodo;
  });
}
