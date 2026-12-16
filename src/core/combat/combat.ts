/**
 * Motor de combate: lógica pura, sin gráficos.
 * Cada acción devuelve la lista de eventos ocurridos; la escena solo los anima.
 */
import type { Carta, Condicion, Efecto, GameData } from '../../data/schemas';
import { Rng } from '../rng';
import { calcularDanoRecibido } from './damage';
import { buscarCarta, crearMazo, robarHasta, sacarDeMano, type Mazo } from './deck';
import { ordenarTurnos, type Tirada } from './turnOrder';

export const LIMITE_ACCIONES_TURNO = 30;

/** Estado que impide jugar cada tipo de carta. (Enredado bloqueará las cartas de Objeto.) */
export const BLOQUEO: Record<Carta['tipo'], string> = { ataque: 'intimidado', magia: 'confundido' };

export interface Combatiente {
  id: string;
  defId: string;
  bando: 'mascota' | 'enemigo';
  salud: number;
  vidaMaxima: number;
  /** Se llena al empezar el combate y no se recupera por turno. */
  concentracion: number;
  dano: number;
  velocidad: number;
  armaduraBase: number;
  /** Armadura ganada con cartas; baja a la mitad al inicio de cada turno propio. */
  armadura: number;
  reduccionPasiva: number;
  /** Acumulaciones por estado. */
  estados: Record<string, number>;
  /** Estado → turnos propios que le quedan de inmunidad. */
  inmunidades: Record<string, number>;
  /** Carta → veces jugada en este combate. */
  usos: Record<string, number>;
}

export type Evento =
  | { tipo: 'ronda'; ronda: number; orden: string[]; tiradas: Tirada[] }
  | { tipo: 'turno'; id: string }
  | { tipo: 'robo'; cartas: string[] }
  | { tipo: 'cambioMano'; devueltas: string[] }
  | { tipo: 'carta'; id: string; carta: string; objetivo?: string }
  | { tipo: 'cartaPerdida'; id: string; carta: string; estado: string }
  | { tipo: 'dano'; origen: string; objetivo: string; cantidad: number }
  | { tipo: 'armadura'; id: string; cantidad: number }
  | { tipo: 'curar'; id: string; cantidad: number }
  | { tipo: 'estado'; id: string; estado: string; cantidad: number }
  | { tipo: 'inmune'; id: string; estado: string }
  | { tipo: 'muerte'; id: string }
  | { tipo: 'avisoBucle'; acciones: number }
  | { tipo: 'fin'; resultado: 'victoria' | 'derrota' };

export interface OpcionesCombate {
  mascota: string;
  enemigos: string[];
  /** Vida con la que llega la mascota: se conserva entre combates de la expedición. Por defecto, la máxima. */
  saludMascota?: number;
  rng: Rng;
}

export class Combate {
  combatientes: Combatiente[] = [];
  mazo: Mazo;
  tamanoMano: number;
  ronda = 0;
  orden: string[] = [];
  turno = 0;
  resultado: 'victoria' | 'derrota' | null = null;
  private accionesTurno = 0;
  /** Ya cambió la mano este turno. */
  cambioManoUsado = false;
  private eventos: Evento[] = [];

  private constructor(private data: GameData, private rng: Rng, opts: OpcionesCombate) {
    const mascota = data.mascotas.find((m) => m.id === opts.mascota);
    if (!mascota) throw new Error(`La mascota "${opts.mascota}" no existe`);
    const m = crearCombatiente('mascota', mascota, 'mascota', {});
    if (opts.saludMascota !== undefined) m.salud = Math.min(m.vidaMaxima, opts.saludMascota);
    this.combatientes.push(m);
    opts.enemigos.forEach((defId, i) => {
      const enemigo = data.enemigos.find((e) => e.id === defId);
      if (!enemigo) throw new Error(`El enemigo "${defId}" no existe`);
      this.combatientes.push(crearCombatiente(`${defId}_${i}`, enemigo, 'enemigo', enemigo.estadosIniciales));
    });
    this.mazo = crearMazo(mascota.mazo.flatMap((e) => Array<string>(e.copias).fill(e.carta)), rng);
    this.tamanoMano = data.balance.cartasEnMano;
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

  /** Juega una carta de la mano. Una carta de Ataque termina el turno. */
  jugarCarta(indiceMano: number, objetivoId?: string): Evento[] {
    if (this.resultado || this.actor.bando !== 'mascota') throw new Error('No es el turno de la mascota');
    const cartaId = this.mazo.mano[indiceMano];
    if (cartaId === undefined) throw new Error(`No hay carta en la posición ${indiceMano}`);
    const carta = this.carta(cartaId);
    if (this.mascota.estados[BLOQUEO[carta.tipo]]) throw new Error(`Está ${BLOQUEO[carta.tipo]}: no puede jugar esa carta`);
    if (carta.coste > this.mascota.concentracion) throw new Error('No hay concentración suficiente');
    const objetivo = objetivoId ? this.combatiente(objetivoId) : undefined;
    if (carta.objetivo === 'enemigo' && (!objetivo || objetivo.bando !== 'enemigo' || objetivo.salud <= 0)) {
      throw new Error('La carta necesita un enemigo vivo como objetivo');
    }

    sacarDeMano(this.mazo, indiceMano, carta.etiquetas.includes('agotar'));
    this.ejecutarCarta(this.mascota, carta, objetivo);

    if (++this.accionesTurno === LIMITE_ACCIONES_TURNO + 1) {
      this.eventos.push({ tipo: 'avisoBucle', acciones: this.accionesTurno });
    }
    this.comprobarFin();
    if (carta.tipo === 'ataque' && !this.resultado) this.pasarTurno();
    return this.sacarEventos();
  }

  /**
   * Una vez por turno, gratis: toda la mano vuelve al fondo del mazo (no hay descarte) y roba una carta menos.
   * La mano se rellena hasta el tamaño normal al robar el turno siguiente.
   */
  cambiarMano(): Evento[] {
    if (this.resultado || this.actor.bando !== 'mascota') throw new Error('No es el turno de la mascota');
    if (this.cambioManoUsado) throw new Error('Ya cambiaste la mano este turno');
    this.cambioManoUsado = true;
    const devueltas = this.mazo.mano.splice(0);
    this.mazo.robo.push(...devueltas);
    this.eventos.push({ tipo: 'cambioMano', devueltas });
    this.eventos.push({ tipo: 'robo', cartas: robarHasta(this.mazo, this.tamanoMano - 1) });
    return this.sacarEventos();
  }

  /** Termina el turno de la mascota; los enemigos actúan hasta que vuelva a tocarle. */
  terminarTurno(): Evento[] {
    if (this.resultado || this.actor.bando !== 'mascota') throw new Error('No es el turno de la mascota');
    this.pasarTurno();
    return this.sacarEventos();
  }

  private carta(id: string) {
    return this.data.cartas.find((c) => c.id === id)!;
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

  private pasarTurno() {
    this.finDeTurno(this.actor);
    this.siguienteTurno();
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
      this.cambioManoUsado = false;
      const cartas = robarHasta(this.mazo, this.tamanoMano);
      this.eventos.push({ tipo: 'robo', cartas });
    } else {
      this.turnoEnemigo(actor);
      this.comprobarFin();
      if (!this.resultado) this.pasarTurno();
    }
  }

  /**
   * Las duraciones de los estados que bloquean cartas bajan al final del turno propio;
   * al terminarse dan inmunidad.
   * shortcut: solo estos estados bajan por ahora; el resto de duraciones llega con el hito 4.
   */
  private finDeTurno(c: Combatiente) {
    for (const estado of Object.keys(c.inmunidades)) {
      if (--c.inmunidades[estado] <= 0) delete c.inmunidades[estado];
    }
    for (const [estado, rondas] of Object.entries(this.data.balance.inmunidadTrasEstado)) {
      if (!c.estados[estado]) continue;
      this.eventos.push({ tipo: 'estado', id: c.id, estado, cantidad: -1 });
      if (--c.estados[estado] <= 0) {
        delete c.estados[estado];
        c.inmunidades[estado] = rondas;
      }
    }
  }

  /** El enemigo planea en secreto y luego juega; si un estado le bloquea una carta, pierde esa acción. */
  private turnoEnemigo(enemigo: Combatiente) {
    for (const carta of this.planear(enemigo)) {
      if (this.resultado) return;
      const bloqueo = BLOQUEO[carta.tipo];
      if (enemigo.estados[bloqueo]) {
        this.eventos.push({ tipo: 'cartaPerdida', id: enemigo.id, carta: carta.id, estado: bloqueo });
        continue;
      }
      this.ejecutarCarta(enemigo, carta, carta.objetivo === 'enemigo' ? this.mascota : undefined);
      this.comprobarFin();
    }
  }

  /**
   * Repasa sus prioridades una y otra vez: máximo N magias y una carta de Ataque, que cierra el plan.
   * Predice los efectos de lo ya planeado jugándolo en una copia del combate.
   */
  private planear(enemigo: Combatiente): Carta[] {
    const def = this.data.enemigos.find((e) => e.id === enemigo.defId)!;
    const sim = this.simulacion();
    const yo = sim.combatiente(enemigo.id);
    const plan: Carta[] = [];
    let magias = 0;
    for (;;) {
      const posibles = def.prioridades.filter((p) => {
        const carta = this.carta(p.carta);
        return (carta.tipo !== 'magia' || magias < this.data.balance.magiasPorTurnoEnemigo)
          && carta.coste <= yo.concentracion
          && p.condiciones.every((c) => sim.cumple(yo, c, p.carta));
      });
      if (posibles.length === 0) return plan;
      const mejor = Math.min(...posibles.map((p) => p.prioridad));
      const empatadas = posibles.filter((p) => p.prioridad === mejor);
      const carta = this.carta(empatadas[empatadas.length > 1 ? this.rng.int(0, empatadas.length - 1) : 0].carta);
      plan.push(carta);
      sim.ejecutarCarta(yo, carta, carta.objetivo === 'enemigo' ? sim.mascota : undefined);
      if (carta.tipo === 'ataque') return plan;
      magias++;
    }
  }

  /** Copia del combate para predecir jugadas sin tocar el real (ni su azar). */
  private simulacion(): Combate {
    return Object.assign(Object.create(Combate.prototype) as Combate, this, {
      combatientes: structuredClone(this.combatientes),
      mazo: structuredClone(this.mazo),
      rng: new Rng(this.rng.state),
      eventos: [],
    });
  }

  private cumple(yo: Combatiente, c: Condicion, carta: string): boolean {
    if (c.tipo === 'vidaMenorQue') return yo.salud < (yo.vidaMaxima * c.porcentaje) / 100;
    if (c.tipo === 'usadaMenosDe') return (yo.usos[carta] ?? 0) < c.veces;
    const quien = c.objetivo === 'propio' ? yo : this.mascota;
    return !quien.estados[c.estado] && !quien.inmunidades[c.estado];
  }

  private ejecutarCarta(origen: Combatiente, carta: Carta, objetivo?: Combatiente) {
    origen.concentracion -= carta.coste;
    origen.usos[carta.id] = (origen.usos[carta.id] ?? 0) + 1;
    this.eventos.push({ tipo: 'carta', id: origen.id, carta: carta.id, objetivo: objetivo?.id });
    for (const ef of carta.efectos) {
      const objetivos = ef.objetivo === 'propio' ? [origen] : this.objetivos(origen, carta.objetivo, objetivo);
      this.aplicarEfecto(origen, ef, objetivos);
    }
  }

  private objetivos(origen: Combatiente, tipo: Carta['objetivo'], elegido?: Combatiente) {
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
          if (obj.inmunidades[ef.estado]) {
            this.eventos.push({ tipo: 'inmune', id: obj.id, estado: ef.estado });
            continue;
          }
          obj.estados[ef.estado] = (obj.estados[ef.estado] ?? 0) + ef.cantidad;
          this.eventos.push({ tipo: 'estado', id: obj.id, estado: ef.estado, cantidad: ef.cantidad });
        }
        break;
      case 'quitarEstado':
        for (const obj of objetivos) {
          const estado = ef.estados.find((s) => obj.estados[s]);
          if (!estado) continue;
          const quitadas = Math.min(ef.cantidad, obj.estados[estado]);
          obj.estados[estado] -= quitadas;
          if (obj.estados[estado] === 0) delete obj.estados[estado];
          this.eventos.push({ tipo: 'estado', id: obj.id, estado, cantidad: -quitadas });
        }
        break;
      case 'robar':
        this.eventos.push({ tipo: 'robo', cartas: robarHasta(this.mazo, this.mazo.mano.length + ef.cantidad) });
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
  estadosIniciales: Record<string, number>,
): Combatiente {
  const a = def.atributos;
  return {
    id,
    defId: def.id,
    bando,
    salud: a.vidaMaxima,
    vidaMaxima: a.vidaMaxima,
    concentracion: a.concentracion,
    dano: a.daño,
    velocidad: a.velocidad,
    armaduraBase: a.armadura,
    armadura: 0,
    reduccionPasiva: a.reduccionDaño,
    estados: { ...estadosIniciales },
    inmunidades: {},
    usos: {},
  };
}
