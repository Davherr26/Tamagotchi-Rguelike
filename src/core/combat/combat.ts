/**
 * Motor de combate: lógica pura, sin gráficos.
 * Cada acción devuelve la lista de eventos ocurridos; la escena solo los anima.
 */
import type { Carta, Condicion, Efecto, GameData } from '../../data/schemas';
import { sumaCondiciones } from '../casa/cuidados';
type EfectoPasiva = NonNullable<GameData['mascotas'][number]['pasivas'][number]['efecto']>;
import { Rng } from '../rng';
import { calcularDanoRecibido } from './damage';
import { buscarCarta, crearMazo, robarHasta, sacarDeMano, type Mazo } from './deck';
import { ordenarTurnos, type Tirada } from './turnOrder';

export const LIMITE_ACCIONES_TURNO = 30;

/** Estado que impide jugar cada tipo de carta. (Enredado bloqueará las cartas de Objeto.) */
export const BLOQUEO: Record<Carta['tipo'], string> = { ataque: 'intimidado', magia: 'confundido' };

/** Estados que, al aplicarse, quitan otros y dan inmunidad a ellos mientras duran. */
const ANULA: Record<string, string[]> = { mojado: ['quemado'], enfurecido: ['asustado', 'intimidado'] };
/** Estados que cambian N de vida al inicio de su turno (−1 quita, +1 cura). */
const VIDA_POR_TURNO: Record<string, 1 | -1> = { envenenado: -1, quemado: -1, regenerando: 1 };

export interface Combatiente {
  id: string;
  defId: string;
  bando: 'mascota' | 'enemigo';
  salud: number;
  vidaMaxima: number;
  /** Se llena al empezar el combate y no se recupera por turno. */
  concentracion: number;
  concentracionMax: number;
  dano: number;
  velocidad: number;
  armaduraBase: number;
  /** Armadura ganada con cartas; baja a la mitad al inicio de cada turno propio. */
  armadura: number;
  reduccionPasiva: number;
  /** Acumulaciones (o turnos, o cargas) por estado. */
  estados: Record<string, number>;
  /** Turnos que le quedan a cada estado de duración fija. */
  duraciones: Record<string, number>;
  /** Pasivas de una vez por combate ya activadas. */
  pasivasUsadas: string[];
  /** Estado → turnos propios que le quedan de inmunidad. */
  inmunidades: Record<string, number>;
  campeon?: boolean;
  /** Carta → veces jugada en este combate. */
  usos: Record<string, number>;
  /** Solo en invocaciones: id de quien la invocó. Juega su única carta y no cuenta para ganar. */
  invocador?: string;
}

export type Evento =
  | { tipo: 'ronda'; ronda: number; orden: string[]; tiradas: Tirada[] }
  | { tipo: 'turno'; id: string }
  | { tipo: 'robo'; cartas: string[] }
  | { tipo: 'cambioMano'; devueltas: string[] }
  | { tipo: 'carta'; id: string; carta: string; objetivo?: string }
  | { tipo: 'cartaPerdida'; id: string; carta: string; estado: string }
  | { tipo: 'dano'; origen: string; objetivo: string; cantidad: number; estado?: string }
  | { tipo: 'esquiva'; id: string; carta: string }
  | { tipo: 'anulado'; id: string }
  | { tipo: 'aturdido'; id: string }
  | { tipo: 'pasiva'; id: string; pasiva: EfectoPasiva['tipo'] }
  | { tipo: 'armadura'; id: string; cantidad: number }
  | { tipo: 'curar'; id: string; cantidad: number }
  | { tipo: 'estado'; id: string; estado: string; cantidad: number }
  | { tipo: 'inmune'; id: string; estado: string }
  | { tipo: 'muerte'; id: string }
  | { tipo: 'invocar'; id: string; invocador: string }
  | { tipo: 'concentracion'; id: string; cantidad: number }
  | { tipo: 'avisoBucle'; acciones: number }
  | { tipo: 'fin'; resultado: 'victoria' | 'derrota' };

export interface OpcionesCombate {
  mascota: string;
  enemigos: string[];
  /** Mazo con el que juega la mascota; por defecto, su mazo original. */
  mazo?: { carta: string; copias: number }[];
  /** Enemigos campeones: más vida y daño (data/balance.json → campeon). */
  campeones?: boolean;
  /** Vida con la que llega la mascota: se conserva entre combates de la expedición. Por defecto, la máxima. */
  saludMascota?: number;
  /** Vida máxima de la mascota en esta expedición (cambia con las condiciones). Por defecto, la de sus atributos. */
  vidaMaximaMascota?: number;
  /** Condiciones de expedición (data/cuidados.json) → nivel. */
  condiciones?: Record<string, number>;
  /** Estados con los que empieza la mascota (por ejemplo, de un evento del mapa). */
  estadosMascota?: Record<string, number>;
  rng: Rng;
}

/** Todo lo que hace falta para seguir un combate exactamente donde se dejó (el azar va aparte). */
export interface CombateGuardado {
  mascota: string;
  combatientes: Combatiente[];
  mazo: Mazo;
  tamanoMano: number;
  ronda: number;
  orden: string[];
  turno: number;
  resultado: 'victoria' | 'derrota' | null;
  accionesTurno: number;
  cambioManoUsado: boolean;
  bloqueaNegativo: boolean;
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
  private defMascota: GameData['mascotas'][number];
  /** Saludable: el próximo estado negativo de la mascota no se aplica. */
  private bloqueaNegativo = false;

  private constructor(private data: GameData, private rng: Rng, opts: OpcionesCombate) {
    const mascota = data.mascotas.find((m) => m.id === opts.mascota);
    if (!mascota) throw new Error(`La mascota "${opts.mascota}" no existe`);
    this.defMascota = mascota;
    const m = crearCombatiente('mascota', mascota, 'mascota', {});
    const conds = opts.condiciones ?? {};
    const defConds = Object.keys(conds).map((id) => data.cuidados.condiciones.find((c) => c.id === id)!);
    if (opts.vidaMaximaMascota) m.salud = m.vidaMaxima = opts.vidaMaximaMascota;
    m.concentracion = m.concentracionMax = Math.max(0, Math.round(m.concentracionMax * (1 + sumaCondiciones(data, conds, 'concentracionMax') / 100)));
    this.bloqueaNegativo = defConds.some((c) => c.bloqueaPrimerNegativo);
    if (opts.saludMascota !== undefined) m.salud = Math.min(m.vidaMaxima, opts.saludMascota);
    this.combatientes.push(m);
    const felino = this.pasiva(m, 'felino');
    if (felino) {
      // La Esquiva no se acumula: como mucho 1.
      if (m.concentracionMax >= felino.esquivaCada) m.estados.esquiva = 1;
      m.velocidad += Math.floor(m.concentracionMax / felino.velocidadCada);
      this.eventos.push({ tipo: 'pasiva', id: m.id, pasiva: 'felino' });
    }
    for (const [estado, n] of Object.entries(opts.estadosMascota ?? {})) this.ponerEstado(m, estado, n);
    for (const c of defConds) {
      for (const [estado, n] of Object.entries(c.estadosAlInicio)) this.ponerEstado(m, estado, n);
      if (c.estadoAleatorioAlInicio.length) {
        const e = c.estadoAleatorioAlInicio[rng.int(0, c.estadoAleatorioAlInicio.length - 1)];
        this.ponerEstado(m, e.estado, e.cantidad);
      }
    }
    opts.enemigos.forEach((defId, i) => {
      const enemigo = data.enemigos.find((e) => e.id === defId);
      if (!enemigo) throw new Error(`El enemigo "${defId}" no existe`);
      const c = crearCombatiente(`${defId}_${i}`, enemigo, 'enemigo', enemigo.estadosIniciales);
      if (opts.campeones) {
        c.salud = c.vidaMaxima = Math.round(c.vidaMaxima * (1 + data.balance.campeon.vida / 100));
        c.dano *= 1 + data.balance.campeon.dano / 100;
        c.campeon = true;
      }
      this.combatientes.push(c);
    });
    for (const c of this.combatientes) {
      for (const id of Object.keys(c.estados)) if (this.defEstado(id).duracion === 'fija') c.duraciones[id] = data.balance.estados[id]!.turnos!;
    }
    this.mazo = crearMazo((opts.mazo ?? mascota.mazo).flatMap((e) => Array<string>(e.copias).fill(e.carta)), rng);
    this.tamanoMano = data.balance.cartasEnMano;
  }

  /** Foto del combate para guardarlo. El generador de azar se guarda con la expedición (es el mismo). */
  aGuardado(): CombateGuardado {
    return structuredClone({
      mascota: this.defMascota.id,
      combatientes: this.combatientes,
      mazo: this.mazo,
      tamanoMano: this.tamanoMano,
      ronda: this.ronda,
      orden: this.orden,
      turno: this.turno,
      resultado: this.resultado,
      accionesTurno: this.accionesTurno,
      cambioManoUsado: this.cambioManoUsado,
      bloqueaNegativo: this.bloqueaNegativo,
    });
  }

  /** Sigue un combate guardado con el generador de azar en el estado en que se guardó. */
  static restaurar(data: GameData, g: CombateGuardado, rng: Rng): Combate {
    const mascota = data.mascotas.find((m) => m.id === g.mascota);
    if (!mascota) throw new Error(`La mascota "${g.mascota}" no existe`);
    const c = Object.create(Combate.prototype) as Combate;
    const copia = structuredClone(g);
    Object.assign(c, {
      data, rng, eventos: [], defMascota: mascota,
      combatientes: copia.combatientes, mazo: copia.mazo, tamanoMano: copia.tamanoMano, ronda: copia.ronda,
      orden: copia.orden, turno: copia.turno, resultado: copia.resultado, accionesTurno: copia.accionesTurno,
      cambioManoUsado: copia.cambioManoUsado, bloqueaNegativo: copia.bloqueaNegativo,
    });
    return c;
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
    if (this.resultado || this.actor !== this.mascota) throw new Error('No es el turno de la mascota');
    const cartaId = this.mazo.mano[indiceMano];
    if (cartaId === undefined) throw new Error(`No hay carta en la posición ${indiceMano}`);
    const carta = this.carta(cartaId);
    if (this.mascota.estados[BLOQUEO[carta.tipo]]) throw new Error(`Está ${BLOQUEO[carta.tipo]}: no puede jugar esa carta`);
    if (this.coste(this.mascota, carta) > this.mascota.concentracion) throw new Error('No hay concentración suficiente');
    if (this.invocacionLlena(this.mascota, carta)) throw new Error('Ya tienes el máximo de invocaciones');
    const objetivo = objetivoId ? this.combatiente(objetivoId) : undefined;
    if (carta.objetivo === 'enemigo' && (!objetivo || objetivo.bando !== 'enemigo' || objetivo.salud <= 0)) {
      throw new Error('La carta necesita un enemigo vivo como objetivo');
    }

    sacarDeMano(this.mazo, indiceMano, carta.etiquetas.includes('agotar'));
    this.ejecutarCarta(this.mascota, carta, objetivo);
    if (carta.tipo === 'magia') this.hurto();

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
    if (this.resultado || this.actor !== this.mascota) throw new Error('No es el turno de la mascota');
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
    if (this.resultado || this.actor !== this.mascota) throw new Error('No es el turno de la mascota');
    this.pasarTurno();
    return this.sacarEventos();
  }

  private carta(id: string) {
    return this.data.cartas.find((c) => c.id === id)!;
  }

  /** Invocaciones vivas de un bando. */
  invocaciones(bando: Combatiente['bando']) {
    return this.combatientes.filter((c) => c.invocador && c.bando === bando && c.salud > 0);
  }

  /** Una carta que invoca no se puede jugar si su bando ya tiene el máximo de invocaciones vivas. */
  invocacionLlena(c: Combatiente, carta: Carta | string): boolean {
    const k = typeof carta === 'string' ? this.carta(carta) : carta;
    const activas = this.invocaciones(c.bando).length;
    return k.efectos.some((ef) => ef.tipo === 'invocar' && activas >= Math.min(this.data.balance.maxInvocaciones, ef.maxActivas ?? Infinity));
  }

  /** Concentración que le cuesta la carta (Concentrado deja la próxima Magia en 0). */
  coste(c: Combatiente, carta: Carta | string): number {
    const k = typeof carta === 'string' ? this.carta(carta) : carta;
    return k.tipo === 'magia' && c.estados.concentrado ? 0 : k.coste;
  }

  /** Velocidad con los estados (decide el orden desde la ronda siguiente). */
  velocidad(c: Combatiente): number {
    const frenesi = this.pasiva(c, 'frenesi');
    const extra = frenesi ? Math.min(frenesi.maximo, Math.max(0, this.ronda - 1) * frenesi.velocidadPorTurno) : 0;
    return c.velocidad + extra + this.suma(c, 'velocidad') - (c.estados.embarrado ?? 0);
  }

  /** Suma de un modificador de balance.estados entre todos los estados de la criatura. */
  private suma(c: Combatiente, campo: 'dano' | 'recibido' | 'armadura' | 'armaduraGanada' | 'curacion' | 'velocidad'): number {
    let total = 0;
    for (const id of Object.keys(c.estados)) total += this.data.balance.estados[id]?.[campo] ?? 0;
    return total;
  }

  private pasiva<K extends EfectoPasiva['tipo']>(c: Combatiente, tipo: K): Extract<EfectoPasiva, { tipo: K }> | undefined {
    if (c.invocador) return undefined;
    const pasivas = c.bando === 'mascota' ? this.defMascota.pasivas : this.data.enemigos.find((e) => e.id === c.defId)!.pasivas;
    return pasivas.find((p) => p.efecto?.tipo === tipo)?.efecto as Extract<EfectoPasiva, { tipo: K }> | undefined;
  }

  private defEstado(id: string) {
    return this.data.estados.find((e) => e.id === id)!;
  }

  private sacarEventos() {
    const eventos = this.eventos;
    this.eventos = [];
    return eventos;
  }

  private nuevaRonda() {
    this.ronda++;
    const vivos = this.combatientes.filter((c) => c.salud > 0);
    const { orden, tiradas } = ordenarTurnos(vivos.map((c) => ({ id: c.id, velocidad: this.velocidad(c) })), this.rng);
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
    this.inicioDeTurno(actor);
    this.comprobarFin();
    if (this.resultado) return;
    if (actor.salud <= 0) return this.siguienteTurno();
    if (actor.estados.aturdido) {
      this.eventos.push({ tipo: 'aturdido', id: actor.id });
      return this.pasarTurno();
    }
    if (actor === this.mascota) {
      this.accionesTurno = 0;
      this.cambioManoUsado = false;
      const cartas = robarHasta(this.mazo, this.tamanoMano);
      this.eventos.push({ tipo: 'robo', cartas });
    } else {
      this.turnoIA(actor);
      this.comprobarFin();
      if (!this.resultado) this.pasarTurno();
    }
  }

  /** Daño y curación por turno de los estados; los de duración "alInicio" bajan aquí. */
  private inicioDeTurno(c: Combatiente) {
    for (const id of Object.keys(c.estados)) {
      if (c.salud <= 0) return;
      const n = c.estados[id];
      if (VIDA_POR_TURNO[id] === 1) this.curar(c, n);
      else if (VIDA_POR_TURNO[id] === -1) this.recibirDano(c, n, c.id, id);
      const perdida = this.data.balance.estados[id]?.perdidaPorTurno;
      if (perdida) this.recibirDano(c, perdida, c.id, id);
      if (this.defEstado(id).duracion === 'alInicio') this.bajar(c, id, 1, true);
    }
  }

  /** Al final del turno propio bajan las duraciones; los que bloquean cartas dan inmunidad al terminarse. */
  private finDeTurno(c: Combatiente) {
    for (const estado of Object.keys(c.inmunidades)) {
      if (--c.inmunidades[estado] <= 0) delete c.inmunidades[estado];
    }
    for (const id of Object.keys(c.estados)) {
      const duracion = this.defEstado(id).duracion;
      if (duracion === 'turnos') this.bajar(c, id, 1, true);
      else if (duracion === 'fija' && --c.duraciones[id] <= 0) this.bajar(c, id, c.estados[id], false);
    }
  }

  /** Baja N un estado; al llegar a 0 lo quita (y, si toca, da inmunidad). */
  private bajar(c: Combatiente, id: string, n: number, inmunidad: boolean) {
    const quitadas = Math.min(n, c.estados[id]);
    c.estados[id] -= quitadas;
    this.eventos.push({ tipo: 'estado', id: c.id, estado: id, cantidad: -quitadas });
    if (c.estados[id] > 0) return;
    delete c.estados[id];
    delete c.duraciones[id];
    const rondas = this.data.balance.inmunidadTrasEstado[id];
    if (inmunidad && rondas) c.inmunidades[id] = rondas;
  }

  private inmuneA(c: Combatiente, estado: string): boolean {
    return !!c.inmunidades[estado] || Object.entries(ANULA).some(([activo, anulados]) => c.estados[activo] && anulados.includes(estado));
  }

  private ponerEstado(c: Combatiente, estado: string, cantidad: number) {
    if (c.salud <= 0) return;
    if (this.inmuneA(c, estado)) {
      this.eventos.push({ tipo: 'inmune', id: c.id, estado });
      return;
    }
    const def = this.defEstado(estado);
    if (c === this.mascota && def.tipo === 'negativo' && this.bloqueaNegativo) {
      this.bloqueaNegativo = false;
      this.eventos.push({ tipo: 'inmune', id: c.id, estado });
      return;
    }
    const tenia = c.estados[estado] ?? 0;
    if (tenia && def.reaplicar === 'nada') return;
    c.estados[estado] = tenia && def.reaplicar === 'reinicia' ? cantidad : tenia + cantidad;
    if (def.duracion === 'fija' && (!tenia || def.reaplicar !== 'suma')) c.duraciones[estado] = this.data.balance.estados[estado]!.turnos!;
    this.eventos.push({ tipo: 'estado', id: c.id, estado, cantidad });
    for (const anulado of ANULA[estado] ?? []) if (c.estados[anulado]) this.bajar(c, anulado, c.estados[anulado], false);
  }

  /** Daño ya calculado (o de un estado, que ignora la armadura). Haciéndose el muerto lo anula. */
  private recibirDano(c: Combatiente, cantidad: number, origen: string, estado?: string) {
    if (cantidad <= 0 || c.salud <= 0) return;
    if (c.estados.haciendose_el_muerto) {
      this.bajar(c, 'haciendose_el_muerto', 1, false);
      this.eventos.push({ tipo: 'anulado', id: c.id });
      return;
    }
    c.salud = Math.max(0, c.salud - cantidad);
    this.eventos.push({ tipo: 'dano', origen, objetivo: c.id, cantidad, ...(estado ? { estado } : {}) });
    if (c.salud === 0) {
      this.eventos.push({ tipo: 'muerte', id: c.id });
      return;
    }
    const muerto = this.pasiva(c, 'hacerseElMuerto');
    if (muerto && !c.pasivasUsadas.includes('hacerseElMuerto') && c.salud < (c.vidaMaxima * muerto.vidaMenorQue) / 100) {
      c.pasivasUsadas.push('hacerseElMuerto');
      this.mazo.mano.push(muerto.carta);
      this.eventos.push({ tipo: 'pasiva', id: c.id, pasiva: 'hacerseElMuerto' }, { tipo: 'robo', cartas: [muerto.carta] });
    }
  }

  private curar(c: Combatiente, cantidad: number) {
    const antes = c.salud;
    c.salud = Math.min(c.vidaMaxima, c.salud + Math.round(cantidad * Math.max(0, 1 + this.suma(c, 'curacion') / 100)));
    this.eventos.push({ tipo: 'curar', id: c.id, cantidad: c.salud - antes });
  }

  /** El enemigo (o una invocación) planea en secreto y luego juega; si un estado le bloquea una carta, pierde esa acción. */
  private turnoIA(actor: Combatiente) {
    for (const { carta, objetivo } of this.planear(actor)) {
      if (this.resultado) return;
      const bloqueo = BLOQUEO[carta.tipo];
      if (actor.estados[bloqueo]) {
        this.eventos.push({ tipo: 'cartaPerdida', id: actor.id, carta: carta.id, estado: bloqueo });
        continue;
      }
      // Si el objetivo planeado murió entretanto, elige otro.
      const obj = objetivo && this.combatiente(objetivo).salud > 0 ? this.combatiente(objetivo) : this.elegirObjetivo(actor);
      this.ejecutarCarta(actor, carta, carta.objetivo === 'enemigo' ? obj : undefined);
      this.comprobarFin();
    }
  }

  /**
   * A quién ataca la IA. Una invocación ataca primero a las invocaciones rivales y luego al principal.
   * Un enemigo principal elige al azar entre la mascota y sus invocaciones.
   */
  private elegirObjetivo(actor: Combatiente): Combatiente | undefined {
    const rivales = this.combatientes.filter((c) => c.bando !== actor.bando && c.salud > 0);
    const invocadas = rivales.filter((c) => c.invocador);
    const opciones = actor.invocador ? (invocadas.length ? invocadas : rivales) : rivales;
    return opciones.length > 1 ? opciones[this.rng.int(0, opciones.length - 1)] : opciones[0];
  }

  /**
   * Repasa sus prioridades una y otra vez: máximo N magias y una carta de Ataque, que cierra el plan.
   * Predice los efectos de lo ya planeado jugándolo en una copia del combate.
   */
  private planear(actor: Combatiente): { carta: Carta; objetivo?: string }[] {
    const sim = this.simulacion();
    const yo = sim.combatiente(actor.id);
    // Una invocación solo juega su carta.
    if (actor.invocador) {
      const carta = this.carta(this.data.invocaciones.find((i) => i.id === actor.defId)!.carta);
      return sim.coste(yo, carta) <= yo.concentracion ? [{ carta, objetivo: this.elegirObjetivo(actor)?.id }] : [];
    }
    const def = this.data.enemigos.find((e) => e.id === actor.defId)!;
    const plan: { carta: Carta; objetivo?: string }[] = [];
    let magias = 0;
    for (;;) {
      const posibles = def.prioridades.filter((p) => {
        const carta = this.carta(p.carta);
        return (carta.tipo !== 'magia' || magias < this.data.balance.magiasPorTurnoEnemigo)
          && sim.coste(yo, carta) <= yo.concentracion
          && !sim.invocacionLlena(yo, carta)
          && p.condiciones.every((c) => sim.cumple(yo, c, p.carta, plan.filter((x) => x.carta.id === p.carta).length));
      });
      if (posibles.length === 0) return plan;
      const mejor = Math.min(...posibles.map((p) => p.prioridad));
      const empatadas = posibles.filter((p) => p.prioridad === mejor);
      const carta = this.carta(empatadas[empatadas.length > 1 ? this.rng.int(0, empatadas.length - 1) : 0].carta);
      const objetivo = carta.objetivo === 'enemigo' ? this.elegirObjetivo(actor)?.id : undefined;
      plan.push({ carta, objetivo });
      sim.ejecutarCarta(yo, carta, objetivo ? sim.combatiente(objetivo) : undefined);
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

  private cumple(yo: Combatiente, c: Condicion, carta: string, esteTurno: number): boolean {
    if (c.tipo === 'usadaEsteTurnoMenosDe') return esteTurno < c.veces;
    if (c.tipo === 'vidaMenorQue') return yo.salud < (yo.vidaMaxima * c.porcentaje) / 100;
    if (c.tipo === 'usadaMenosDe') return (yo.usos[carta] ?? 0) < c.veces;
    if (c.tipo === 'jugadorSinMagiaJugable') {
      return this.mazo.mano.every((id) => this.carta(id).tipo !== 'magia' || this.coste(this.mascota, id) > this.mascota.concentracion);
    }
    const quien = c.objetivo === 'propio' ? yo : this.mascota;
    return !quien.estados[c.estado] && !this.inmuneA(quien, c.estado);
  }

  private ejecutarCarta(origen: Combatiente, carta: Carta, objetivo?: Combatiente) {
    origen.concentracion -= this.coste(origen, carta);
    if (carta.tipo === 'magia' && origen.estados.concentrado) this.bajar(origen, 'concentrado', 1, false);
    origen.usos[carta.id] = (origen.usos[carta.id] ?? 0) + 1;
    this.eventos.push({ tipo: 'carta', id: origen.id, carta: carta.id, objetivo: objetivo?.id });
    if (carta.tipo === 'ataque' && origen.estados.sangrado) this.recibirDano(origen, origen.estados.sangrado, origen.id, 'sangrado');
    if (origen.salud <= 0) return;

    // Una carta de Ataque contra quien tiene Esquiva no le hace nada (gasta una carga).
    const rivales = this.objetivos(origen, carta.objetivo, objetivo).filter((c) => c.bando !== origen.bando);
    const esquivan = carta.tipo === 'ataque' ? rivales.filter((c) => c.estados.esquiva) : [];
    for (const c of esquivan) {
      // Tras esquivar, enfriamiento: no puede volver a tener Esquiva en sus turnos siguientes (balance → inmunidadTrasEstado).
      this.bajar(c, 'esquiva', 1, true);
      this.eventos.push({ tipo: 'esquiva', id: c.id, carta: carta.id });
      const vuelo = this.pasiva(c, 'vueloAlto');
      if (vuelo) {
        c.concentracion = Math.min(c.concentracionMax, c.concentracion + vuelo.concentracion);
        this.eventos.push({ tipo: 'pasiva', id: c.id, pasiva: 'vueloAlto' });
      }
    }
    // Si todos los rivales esquivan, la carta se anula entera, también lo que da a quien la juega (salvo "aunqueEsquive").
    const anulada = esquivan.length > 0 && esquivan.length === rivales.length;
    for (const ef of carta.efectos) {
      if (anulada && !ef.aunqueEsquive) continue;
      const objetivos = ef.objetivo === 'propio' ? [origen] : this.objetivos(origen, carta.objetivo, objetivo).filter((c) => !esquivan.includes(c));
      this.aplicarEfecto(origen, carta, ef, objetivos);
    }
    if (carta.tipo !== 'ataque') return;
    for (const c of rivales) {
      if (!esquivan.includes(c) && c.estados.espinas) this.recibirDano(origen, c.estados.espinas, c.id, 'espinas');
    }
  }

  /** % de daño extra de quien ataca: sus estados y Calentamiento (Ataques jugados antes en el combate). */
  private bonusDano(origen: Combatiente, carta: Carta): number {
    let pct = this.suma(origen, 'dano');
    const calentamiento = this.pasiva(origen, 'calentamiento');
    if (calentamiento) {
      const ataques = Object.entries(origen.usos).reduce((n, [id, veces]) => n + (this.carta(id).tipo === 'ataque' ? veces : 0), 0);
      pct += calentamiento.danoPorAtaque * (ataques - (carta.tipo === 'ataque' ? 1 : 0));
    }
    return pct;
  }

  private objetivos(origen: Combatiente, tipo: Carta['objetivo'], elegido?: Combatiente) {
    if (tipo === 'propio') return [origen];
    if (tipo === 'enemigo') return elegido ? [elegido] : [];
    return this.combatientes.filter((c) => c.bando !== origen.bando && c.salud > 0);
  }

  private aplicarEfecto(origen: Combatiente, carta: Carta, ef: Efecto, objetivos: Combatiente[]) {
    switch (ef.tipo) {
      case 'daño':
        for (const obj of objetivos) {
          // Los porcentajes se suman: los de quien ataca y Vulnerable de quien recibe.
          const pct = this.bonusDano(origen, carta) + this.suma(obj, 'recibido');
          const armadura = (obj.armaduraBase + obj.armadura) * Math.max(0, 1 + this.suma(obj, 'armadura') / 100);
          this.recibirDano(obj, calcularDanoRecibido(
            (ef.cantidad + this.bonusColonia(origen)) * origen.dano * Math.max(0, 1 + pct / 100), armadura, this.data.balance.armaduraK, obj.reduccionPasiva,
          ), origen.id);
        }
        break;
      case 'armadura':
        for (const obj of objetivos) {
          const cantidad = Math.round(ef.cantidad * Math.max(0, 1 + this.suma(obj, 'armaduraGanada') / 100));
          obj.armadura += cantidad;
          this.eventos.push({ tipo: 'armadura', id: obj.id, cantidad });
        }
        break;
      case 'curar':
        for (const obj of objetivos) this.curar(obj, ef.cantidad);
        break;
      case 'aplicarEstado': {
        const toxina = ef.estado === 'envenenado' ? this.pasiva(origen, 'toxina') : undefined;
        if (toxina) this.eventos.push({ tipo: 'pasiva', id: origen.id, pasiva: 'toxina' });
        for (const obj of objetivos) this.ponerEstado(obj, ef.estado, ef.cantidad + (toxina?.envenenadoExtra ?? 0));
        break;
      }
      case 'quitarConcentracion':
        for (const obj of objetivos) this.quitarConcentracion(obj, ef.cantidad);
        break;
      case 'invocar':
        for (let i = 0; i < ef.cantidad && !this.invocacionLlena(origen, carta); i++) this.invocar(origen, ef.criatura);
        break;
      case 'quitarEstado':
        for (const obj of objetivos) {
          const estado = ef.estados.find((s) => obj.estados[s]);
          if (estado) this.bajar(obj, estado, ef.cantidad, false);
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

  private invocar(origen: Combatiente, criatura: string) {
    const def = this.data.invocaciones.find((i) => i.id === criatura)!;
    const c = crearCombatiente(`${criatura}_${this.combatientes.length}`, def, origen.bando, {});
    c.invocador = origen.id;
    this.combatientes.push(c);
    this.eventos.push({ tipo: 'invocar', id: c.id, invocador: origen.id });
  }

  private quitarConcentracion(c: Combatiente, cantidad: number) {
    const quitada = Math.min(c.concentracion, cantidad);
    c.concentracion -= quitada;
    if (quitada) this.eventos.push({ tipo: 'concentracion', id: c.id, cantidad: -quitada });
  }

  /** Hurto: cada enemigo vivo con la pasiva le quita concentración a la mascota cuando juega una Magia. */
  private hurto() {
    for (const c of this.combatientes) {
      const hurto = c.salud > 0 ? this.pasiva(c, 'hurto') : undefined;
      if (!hurto) continue;
      this.eventos.push({ tipo: 'pasiva', id: c.id, pasiva: 'hurto' });
      this.quitarConcentracion(this.mascota, hurto.concentracion);
    }
  }

  /** Colonia: daño extra por cada otro combatiente con Colonia (las invocaciones no cuentan). */
  private bonusColonia(origen: Combatiente): number {
    const colonia = this.pasiva(origen, 'colonia');
    if (!colonia) return 0;
    return colonia.danoPorAliado * this.combatientes.filter((c) => c !== origen && c.salud > 0 && this.pasiva(c, 'colonia')).length;
  }

  private comprobarFin() {
    if (this.resultado) return;
    if (this.mascota.salud <= 0) this.resultado = 'derrota';
    // Basta con derrotar a los enemigos principales: las invocaciones no cuentan.
    else if (this.combatientes.every((c) => c.bando === 'mascota' || c.invocador || c.salud <= 0)) this.resultado = 'victoria';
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
    concentracionMax: a.concentracion,
    dano: a.daño,
    velocidad: a.velocidad,
    armaduraBase: a.armadura,
    armadura: 0,
    reduccionPasiva: a.reduccionDaño,
    estados: { ...estadosIniciales },
    duraciones: {},
    pasivasUsadas: [],
    inmunidades: {},
    usos: {},
  };
}
