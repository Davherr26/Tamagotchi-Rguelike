/**
 * Motor de combate: lógica pura, sin gráficos.
 * Cada acción devuelve la lista de eventos ocurridos; la escena solo los anima.
 */
import type { Efecto, GameData, Texto } from '../../data/schemas';
import type { Rng } from '../rng';
import { calcularDanoRecibido } from './damage';
import { buscarCarta, crearMazo, robarHasta, sacarDeMano, type Mazo } from './deck';
import { ordenarTurnos, type Tirada } from './turnOrder';

export const LIMITE_ACCIONES_TURNO = 30;

export interface Combatiente {
  id: string;
  defId: string;
  bando: 'mascota' | 'enemigo';
  salud: number;
  vidaMaxima: number;
  dano: number;
  velocidad: number;
  armaduraBase: number;
  /** Armadura ganada con cartas; baja a la mitad al inicio de cada turno propio. */
  armadura: number;
  reduccionPasiva: number;
  /** Acumulaciones por estado. Sin efecto hasta el hito 4. */
  estados: Record<string, number>;
}

export type Evento =
  | { tipo: 'ronda'; ronda: number; orden: string[]; tiradas: Tirada[] }
  | { tipo: 'turno'; id: string }
  | { tipo: 'robo'; cartas: string[] }
  | { tipo: 'carta'; carta: string; objetivo?: string }
  | { tipo: 'accionEnemigo'; id: string; nombre: Texto }
  | { tipo: 'dano'; origen: string; objetivo: string; cantidad: number }
  | { tipo: 'armadura'; id: string; cantidad: number }
  | { tipo: 'curar'; id: string; cantidad: number }
  | { tipo: 'estado'; id: string; estado: string; cantidad: number }
  | { tipo: 'muerte'; id: string }
  | { tipo: 'avisoBucle'; acciones: number }
  | { tipo: 'fin'; resultado: 'victoria' | 'derrota' };

export interface OpcionesCombate {
  mascota: string;
  enemigos: string[];
  /** Concentración disponible: viene de la expedición y se devuelve al terminar. */
  concentracion: number;
  rng: Rng;
}

export class Combate {
  combatientes: Combatiente[] = [];
  mazo: Mazo;
  tamanoMano: number;
  concentracion: number;
  ronda = 0;
  orden: string[] = [];
  turno = 0;
  resultado: 'victoria' | 'derrota' | null = null;
  private accionesTurno = 0;
  private eventos: Evento[] = [];

  private constructor(private data: GameData, private rng: Rng, opts: OpcionesCombate) {
    const mascota = data.mascotas.find((m) => m.id === opts.mascota);
    if (!mascota) throw new Error(`La mascota "${opts.mascota}" no existe`);
    this.combatientes.push(crearCombatiente('mascota', mascota, 'mascota'));
    opts.enemigos.forEach((defId, i) => {
      const enemigo = data.enemigos.find((e) => e.id === defId);
      if (!enemigo) throw new Error(`El enemigo "${defId}" no existe`);
      this.combatientes.push(crearCombatiente(`${defId}_${i}`, enemigo, 'enemigo'));
    });
    this.mazo = crearMazo(mascota.mazo.flatMap((e) => Array<string>(e.copias).fill(e.carta)), rng);
    this.tamanoMano = data.balance.cartasEnMano;
    this.concentracion = opts.concentracion;
  }

  /** Empieza el combate y avanza hasta el primer turno de la mascota. */
  static iniciar(data: GameData, opts: OpcionesCombate): { combate: Combate; eventos: Evento[] } {
    const combate = new Combate(data, opts.rng, opts);
    combate.nuevaRonda();
    return { combate, eventos: combate.sacarEventos() };
  }

  get mascota() {
    return this.combatientes[0];
  }

  get actor() {
    return this.combatiente(this.orden[this.turno]);
  }

  combatiente(id: string) {
    return this.combatientes.find((c) => c.id === id)!;
  }

  jugarCarta(indiceMano: number, objetivoId?: string): Evento[] {
    if (this.resultado || this.actor.bando !== 'mascota') throw new Error('No es el turno de la mascota');
    const cartaId = this.mazo.mano[indiceMano];
    const carta = this.data.cartas.find((c) => c.id === cartaId);
    if (!carta) throw new Error(`No hay carta en la posición ${indiceMano}`);
    if (carta.coste > this.concentracion) throw new Error('No hay concentración suficiente');
    const objetivo = objetivoId ? this.combatiente(objetivoId) : undefined;
    if (carta.objetivo === 'enemigo' && (!objetivo || objetivo.bando !== 'enemigo' || objetivo.salud <= 0)) {
      throw new Error('La carta necesita un enemigo vivo como objetivo');
    }

    this.concentracion -= carta.coste;
    sacarDeMano(this.mazo, indiceMano, carta.etiquetas.includes('agotar'));
    this.eventos.push({ tipo: 'carta', carta: cartaId, objetivo: objetivoId });
    for (const ef of carta.efectos) this.aplicarEfecto(this.mascota, ef, this.objetivos(this.mascota, carta.objetivo, objetivo));

    if (++this.accionesTurno === LIMITE_ACCIONES_TURNO + 1) {
      this.eventos.push({ tipo: 'avisoBucle', acciones: this.accionesTurno });
    }
    this.comprobarFin();
    return this.sacarEventos();
  }

  /** Termina el turno de la mascota; los enemigos actúan hasta que vuelva a tocarle. */
  terminarTurno(): Evento[] {
    if (this.resultado || this.actor.bando !== 'mascota') throw new Error('No es el turno de la mascota');
    this.siguienteTurno();
    return this.sacarEventos();
  }

  private sacarEventos() {
    const eventos = this.eventos;
    this.eventos = [];
    return eventos;
  }

  private nuevaRonda() {
    this.ronda++;
    const vivos = this.combatientes.filter((c) => c.salud > 0);
    const { orden, tiradas } = ordenarTurnos(vivos, this.rng);
    this.orden = orden;
    this.turno = 0;
    this.eventos.push({ tipo: 'ronda', ronda: this.ronda, orden, tiradas });
    this.empezarTurno();
  }

  private siguienteTurno() {
    if (this.resultado) return;
    this.turno++;
    if (this.turno >= this.orden.length) this.nuevaRonda();
    else this.empezarTurno();
  }

  private empezarTurno() {
    const actor = this.actor;
    if (actor.salud <= 0) return this.siguienteTurno();
    this.eventos.push({ tipo: 'turno', id: actor.id });
    actor.armadura = Math.floor(actor.armadura / 2);
    if (actor.bando === 'mascota') {
      this.accionesTurno = 0;
      const cartas = robarHasta(this.mazo, this.tamanoMano);
      this.eventos.push({ tipo: 'robo', cartas });
    } else {
      this.actuarEnemigo(actor);
      this.comprobarFin();
      this.siguienteTurno();
    }
  }

  private actuarEnemigo(enemigo: Combatiente) {
    const def = this.data.enemigos.find((e) => e.id === enemigo.defId)!;
    let tirada = this.rng.next() * def.acciones.reduce((n, a) => n + a.peso, 0);
    const accion = def.acciones.find((a) => (tirada -= a.peso) < 0) ?? def.acciones[def.acciones.length - 1];
    this.eventos.push({ tipo: 'accionEnemigo', id: enemigo.id, nombre: accion.nombre });
    const objetivo = accion.objetivo === 'enemigo' ? this.mascota : undefined;
    for (const ef of accion.efectos) this.aplicarEfecto(enemigo, ef, this.objetivos(enemigo, accion.objetivo, objetivo));
  }

  private objetivos(origen: Combatiente, tipo: 'enemigo' | 'todosLosEnemigos' | 'propio', elegido?: Combatiente) {
    if (tipo === 'propio') return [origen];
    if (tipo === 'enemigo') return elegido ? [elegido] : [];
    return this.combatientes.filter((c) => c.bando !== origen.bando && c.salud > 0);
  }

  private aplicarEfecto(origen: Combatiente, ef: Efecto, objetivos: Combatiente[]) {
    switch (ef.tipo) {
      case 'daño':
        for (const obj of objetivos) {
          const cantidad = calcularDanoRecibido(
            ef.cantidad * origen.dano,
            obj.armaduraBase + obj.armadura,
            this.data.balance.armaduraK,
            obj.reduccionPasiva,
          );
          obj.salud = Math.max(0, obj.salud - cantidad);
          this.eventos.push({ tipo: 'dano', origen: origen.id, objetivo: obj.id, cantidad });
          if (obj.salud === 0) this.eventos.push({ tipo: 'muerte', id: obj.id });
        }
        break;
      case 'armadura':
        for (const obj of objetivos) {
          obj.armadura += ef.cantidad;
          this.eventos.push({ tipo: 'armadura', id: obj.id, cantidad: ef.cantidad });
        }
        break;
      case 'curar':
        for (const obj of objetivos) {
          const antes = obj.salud;
          obj.salud = Math.min(obj.vidaMaxima, obj.salud + ef.cantidad);
          this.eventos.push({ tipo: 'curar', id: obj.id, cantidad: obj.salud - antes });
        }
        break;
      case 'aplicarEstado':
        for (const obj of objetivos) {
          obj.estados[ef.estado] = (obj.estados[ef.estado] ?? 0) + ef.cantidad;
          this.eventos.push({ tipo: 'estado', id: obj.id, estado: ef.estado, cantidad: ef.cantidad });
        }
        break;
      case 'aumentarMano':
        this.tamanoMano += ef.cantidad;
        break;
      case 'barajarMazo':
        this.rng.shuffle(this.mazo.robo);
        break;
      case 'buscarCarta':
        buscarCarta(this.mazo, ef.carta);
        break;
    }
  }

  private comprobarFin() {
    if (this.resultado) return;
    if (this.mascota.salud <= 0) this.resultado = 'derrota';
    else if (this.combatientes.every((c) => c.bando === 'mascota' || c.salud <= 0)) this.resultado = 'victoria';
    if (this.resultado) this.eventos.push({ tipo: 'fin', resultado: this.resultado });
  }
}

function crearCombatiente(
  id: string,
  def: { id: string; atributos: GameData['mascotas'][number]['atributos'] },
  bando: Combatiente['bando'],
): Combatiente {
  const a = def.atributos;
  return {
    id,
    defId: def.id,
    bando,
    salud: a.vidaMaxima,
    vidaMaxima: a.vidaMaxima,
    dano: a.daño,
    velocidad: a.velocidad,
    armaduraBase: a.armadura,
    armadura: 0,
    reduccionPasiva: a.reduccionDaño,
    estados: {},
  };
}
