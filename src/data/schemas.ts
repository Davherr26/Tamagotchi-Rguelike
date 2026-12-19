/**
 * Esquemas de validación de los archivos de /data.
 * Las claves de los JSON están en español para que se puedan editar sin programar.
 * Cualquier objeto admite una clave "_nota" con comentarios libres (JSON no permite comentarios).
 * Una clave desconocida (por ejemplo, un error de escritura) se reporta como error.
 */
import { z } from 'zod';

z.config(z.locales.es());

const nota = z.string().optional();
const obj = <T extends z.ZodRawShape>(shape: T) => z.strictObject({ ...shape, _nota: nota });

/** Nombre de un icono de Material Symbols (https://fonts.google.com/icons), por ejemplo "favorite". */
const iconoSchema = z.string().regex(/^([a-z0-9_]+|[^/\\]+\.png)$/, 'el icono es el nombre de Material Symbols en minúsculas con _ (por ejemplo "favorite") o un archivo de /arte (por ejemplo "espada.png")');
/** Imagen propia en /arte/<tipo>/ en vez de la de convención (<id>.png). Solo la usa la versión de Unity. */
const imagenSchema = z.string().regex(/^[^/\\]+\.png$/, 'la imagen es un archivo .png de /arte, por ejemplo "perro_rojo.png"').optional();
/** Sonido propio en /sonidos en vez del de convención. Solo lo usa la versión de Unity. */
const sonidoSchema = z.string().regex(/^[^/\\]+\.(wav|ogg|mp3)$/, 'el sonido es un archivo .wav, .ogg o .mp3 de /sonidos').optional();

export const idSchema = z
  .string()
  .regex(/^[a-z0-9_]+$/, 'el id solo puede tener minúsculas, números y _ (sin tildes, ñ ni espacios)');

/** Texto traducible: el español es obligatorio y el inglés opcional. */
export const textoSchema = obj({ es: z.string().min(1), en: z.string().min(1).optional() });
export type Texto = z.infer<typeof textoSchema>;

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'el color debe tener el formato #RRGGBB');
const entero = z.number().int();
const positivo = z.number().int().positive();

// ---------- Configuración ----------
export const configSchema = obj({
  idioma: z.enum(['es', 'en']),
});

// ---------- Balance (todos los valores numéricos ajustables) ----------
export const balanceSchema = obj({
  /** Tamaño de mano base. */
  cartasEnMano: positivo,
  /** Cartas exactas de un mazo y máximo de copias de una carta. */
  mazo: obj({ tamano: positivo, maxCopias: positivo }),
  /** K de la armadura: daño recibido = daño × K / (K + armadura). */
  armaduraK: z.number().positive(),
  /** Máximo de cartas de Magia que juega un enemigo por turno. */
  magiasPorTurnoEnemigo: positivo,
  /** Estado → rondas de inmunidad que da al terminarse. */
  inmunidadTrasEstado: z.record(idSchema, positivo),
  /** % del dinero ganado en la expedición que se pierde al ser derrotada. */
  perdidaDineroDerrota: z.number().min(0).max(100),
  /** % extra de vida y de daño de los enemigos campeones. */
  campeon: obj({ vida: z.number().min(0), dano: z.number().min(0) }),
  /** Máximo de invocaciones vivas a la vez por bando. */
  maxInvocaciones: positivo,
  /** Números de cada estado (los que no aparecen no tienen modificadores). */
  estados: z.record(idSchema, obj({
    dano: z.number().optional(), recibido: z.number().optional(), armadura: z.number().optional(),
    armaduraGanada: z.number().optional(), curacion: z.number().optional(), velocidad: z.number().optional(),
    perdidaPorTurno: entero.min(0).optional(), turnos: positivo.optional(),
  })),
});

// ---------- Estados alterados ----------
export const estadoSchema = obj({
  id: idSchema,
  nombre: textoSchema,
  tipo: z.enum(['negativo', 'positivo', 'especial']),
  /** turnos: N baja 1 al final de su turno. alInicio: actúa al inicio de su turno y N baja 1. fija: dura balance.estados.turnos. cargas: se gastan al usarse. */
  duracion: z.enum(['turnos', 'alInicio', 'fija', 'cargas']),
  /** Qué pasa si se aplica teniéndolo ya. */
  reaplicar: z.enum(['suma', 'sumaYReinicia', 'reinicia', 'nada']),
  descripcion: textoSchema,
  icono: iconoSchema,
});

// ---------- Efectos (piezas que combinan las cartas y los enemigos) ----------
export const TIPOS_EFECTO = ['daño', 'armadura', 'curar', 'aplicarEstado', 'quitarEstado', 'robar', 'aumentarMano', 'barajarMazo', 'buscarCarta', 'invocar', 'quitarConcentracion'] as const;

/**
 * Un efecto con "objetivo": "propio" se aplica a quien juega la carta, aunque la carta apunte a un enemigo.
 * Si el rival esquiva, la carta se anula entera, salvo los efectos con "aunqueEsquive": true.
 */
const ef = <T extends z.ZodRawShape>(shape: T) => obj({ ...shape, objetivo: z.literal('propio').optional(), aunqueEsquive: z.boolean().optional() });

export const efectoSchema = z.discriminatedUnion(
  'tipo',
  [
    ef({ tipo: z.literal('daño'), cantidad: positivo }),
    ef({ tipo: z.literal('armadura'), cantidad: positivo }),
    ef({ tipo: z.literal('curar'), cantidad: positivo }),
    ef({ tipo: z.literal('aplicarEstado'), estado: idSchema, cantidad: positivo.default(1) }),
    /** Quita cargas del primer estado de la lista que tenga el objetivo. */
    ef({ tipo: z.literal('quitarEstado'), estados: z.array(idSchema).min(1), cantidad: positivo.default(1) }),
    ef({ tipo: z.literal('robar'), cantidad: positivo }),
    ef({ tipo: z.literal('aumentarMano'), cantidad: positivo }),
    ef({ tipo: z.literal('barajarMazo') }),
    ef({ tipo: z.literal('buscarCarta'), carta: idSchema }),
    /** Pone en su bando criaturas de data/invocaciones.json. Si ya hay el máximo vivas, la carta no se puede jugar. */
    ef({ tipo: z.literal('invocar'), criatura: idSchema, cantidad: positivo.default(1), maxActivas: positivo.optional() }),
    ef({ tipo: z.literal('quitarConcentracion'), cantidad: positivo }),
  ],
  { error: () => `tipo de efecto desconocido; los válidos son: ${TIPOS_EFECTO.join(', ')}` },
);
export type Efecto = z.infer<typeof efectoSchema>;

const objetivoSchema = z.enum(['enemigo', 'todosLosEnemigos', 'propio']);

// ---------- Cartas ----------
export const cartaSchema = obj({
  id: idSchema,
  icono: imagenSchema, sonido: sonidoSchema,
  nombre: textoSchema,
  /** Ataque: termina el turno al jugarla. Magia: gasta concentración. */
  tipo: z.enum(['ataque', 'magia']),
  /** Concentración que cuesta jugarla. */
  coste: entero.min(0),
  /** Etiquetas libres, por ejemplo "agotar". */
  etiquetas: z.array(idSchema).default([]),
  /** Solo para desarrollo: compatible con las mascotas que compartan alguna categoría. */
  categorias: z.array(idSchema).default([]),
  objetivo: objetivoSchema,
  efectos: z.array(efectoSchema),
});

// ---------- Atributos de combate ----------
export const atributosSchema = obj({
  vidaMaxima: positivo,
  concentracion: entero.min(0),
  /** Multiplicador de las cartas de daño (1 = normal). */
  daño: z.number().positive(),
  velocidad: entero.min(0),
  armadura: entero.min(0),
  /** Reducción de daño pasiva (0.2 = 20 %). Se combina con la armadura multiplicando. */
  reduccionDaño: z.number().min(0).lt(1, 'la reducción debe ser menor que 1 (nunca 100 %)').default(0),
});

// ---------- Mascotas ----------
/** Texto de una pasiva para la interfaz. Su efecto lo programa el motor. */
/** Efecto de una pasiva; sin efecto, la pasiva es solo descriptiva (por ejemplo, la armadura base del hámster). */
export const efectoPasivaSchema = z.discriminatedUnion('tipo', [
  /** +X % de daño por cada carta de Ataque jugada antes en el combate. */
  obj({ tipo: z.literal('calentamiento'), danoPorAtaque: z.number().positive() }),
  /** La primera vez en el combate que la vida baja del X %, recibe la carta en la mano. */
  obj({ tipo: z.literal('hacerseElMuerto'), vidaMenorQue: z.number().positive().max(100), carta: idSchema }),
  /** Al empezar: 1 Esquiva si tiene al menos X de concentración máxima (no se acumula) y +1 de velocidad cada Y. */
  obj({ tipo: z.literal('felino'), esquivaCada: positivo, velocidadCada: positivo }),
  /** Recupera X de concentración cada vez que una Esquiva bloquea un ataque. */
  obj({ tipo: z.literal('vueloAlto'), concentracion: positivo }),
  /** +X de daño en cada carta de daño por cada otro combatiente con Colonia (las invocaciones no cuentan). */
  obj({ tipo: z.literal('colonia'), danoPorAliado: positivo }),
  /** Cada vez que aplica Envenenado, aplica X más. */
  obj({ tipo: z.literal('toxina'), envenenadoExtra: positivo }),
  /** +X de velocidad por ronda desde la ronda 2, hasta un máximo. */
  obj({ tipo: z.literal('frenesi'), velocidadPorTurno: positivo, maximo: positivo }),
  /** Cada vez que la mascota juega una Magia, le quita X de concentración. */
  obj({ tipo: z.literal('hurto'), concentracion: positivo }),
]);
const pasivaSchema = obj({ nombre: textoSchema, descripcion: textoSchema, efecto: efectoPasivaSchema.optional() });

export const mascotaSchema = obj({
  id: idSchema,
  icono: imagenSchema,
  nombre: textoSchema,
  desbloqueadaAlInicio: z.boolean(),
  /** Solo para desarrollo: qué cartas son compatibles (las que compartan alguna categoría). */
  categorias: z.array(idSchema).min(1),
  /** Horas que tarda cada necesidad en bajar de 100 a 0 (en data/cuidados.json). */
  necesidades: obj({ hambre: z.number().positive(), higiene: z.number().positive(), sueno: z.number().positive(), felicidad: z.number().positive() }),
  /** Color del rectángulo provisional hasta que exista el arte. */
  color: colorSchema,
  atributos: atributosSchema,
  pasivas: z.array(pasivaSchema).default([]),
  mazo: z.array(obj({ carta: idSchema, copias: positivo })).min(1),
  animaciones: z.array(idSchema),
});

// ---------- Enemigos ----------
/** Condiciones de la IA. "objetivo": "enemigo" es el rival del enemigo (la mascota). */
export const condicionSchema = z.discriminatedUnion('tipo', [
  obj({ tipo: z.literal('vidaMenorQue'), porcentaje: z.number().positive().max(100) }),
  /** No tiene el estado ni es inmune a él. */
  obj({ tipo: z.literal('sinEstado'), objetivo: z.enum(['propio', 'enemigo']), estado: idSchema }),
  /** La carta de esta prioridad se ha jugado menos de N veces en este combate. */
  obj({ tipo: z.literal('usadaMenosDe'), veces: positivo }),
  /** La concentración de la mascota es menor que el coste de todas sus Magias en mano (o no tiene ninguna). */
  obj({ tipo: z.literal('jugadorSinMagiaJugable') }),
  /** La carta de esta prioridad se ha jugado menos de N veces en este turno. */
  obj({ tipo: z.literal('usadaEsteTurnoMenosDe'), veces: positivo }),
]);

export const enemigoSchema = obj({
  id: idSchema,
  icono: imagenSchema, sonido: sonidoSchema,
  nombre: textoSchema,
  color: colorSchema,
  atributos: atributosSchema,
  /** Estados con los que empieza cada combate, por ejemplo { "esquiva": 1 }. */
  estadosIniciales: z.record(idSchema, positivo).default({}),
  pasivas: z.array(pasivaSchema).default([]),
  /** Revisa de menor a mayor prioridad y juega la primera carta cuyas condiciones se cumplan. Empates: al azar. */
  prioridades: z
    .array(obj({ prioridad: positivo, carta: idSchema, condiciones: z.array(condicionSchema).default([]) }))
    .min(1),
});

// ---------- Invocaciones ----------
/** Criatura que pone una carta "invocar". Solo juega su carta; su velocidad es la de sus atributos. */
export const invocacionSchema = obj({
  id: idSchema,
  icono: imagenSchema,
  nombre: textoSchema,
  color: colorSchema,
  atributos: atributosSchema,
  carta: idSchema,
});

// ---------- Objetos ----------
export const objetoSchema = obj({
  id: idSchema,
  icono: imagenSchema,
  nombre: textoSchema,
  descripcion: textoSchema,
  /** Solo sale en el Tesoro de zona de su zona. */
  especialDeZona: z.boolean().default(false),
});

// ---------- Recorridos (rutas y ubicaciones del mapa del mundo) ----------
const porcentaje = z.number().min(0).max(100);

// ---------- Mapa de las rutas ----------
/** Tipos de nodo: el juego decide qué pasa en cada uno según su id. */
export const TIPOS_NODO = ['casa', 'combate', 'combate_dificil', 'miniboss', 'jefe', 'evento', 'tesoro', 'tesoro_raro', 'tesoro_zona', 'tienda', 'progresion'] as const;
export const TIPOS_COMBATE = ['combate', 'combate_dificil', 'miniboss', 'jefe'] as const;
/** Tesoros que dan dinero; el Tesoro de zona da el objeto de su zona (mapa → tesoroZona). */
export const TIPOS_TESORO = ['tesoro', 'tesoro_raro'] as const;
const tipoNodoSchema = z.enum(TIPOS_NODO);

export const nodoTipoSchema = obj({
  id: tipoNodoSchema,
  nombre: textoSchema,
  descripcion: textoSchema,
  /** Icono provisional hasta que llegue el arte. */
  icono: obj({ simbolo: iconoSchema, color: colorSchema }),
});

/** Un combate es contra un solo enemigo; "peso" es su probabilidad relativa frente a los demás del mismo tipo. */
const grupoCombateSchema = obj({ enemigo: idSchema, peso: positivo.default(1), campeones: z.boolean().default(false), dinero: entero.min(0) });
const rangoSchema = obj({ min: entero.min(0), max: entero.min(0) });

/** Mapa fijo de una ruta: siempre el mismo; solo el contenido de cada nodo sale al azar. */
export const mapaRutaSchema = obj({
  nodos: z.array(obj({ id: idSchema, tipo: tipoNodoSchema, x: z.number().min(0), y: z.number().min(0), siguientes: z.array(idSchema) })).min(2),
  combates: obj(Object.fromEntries(TIPOS_COMBATE.map((t) => [t, z.array(grupoCombateSchema).min(1).optional()])) as Record<(typeof TIPOS_COMBATE)[number], z.ZodOptional<z.ZodArray<typeof grupoCombateSchema>>>),
  tesoroZona: obj({ objeto: idSchema }).optional(),
  tesoros: obj(Object.fromEntries(TIPOS_TESORO.map((t) => [t, rangoSchema.optional()])) as Record<(typeof TIPOS_TESORO)[number], z.ZodOptional<typeof rangoSchema>>),
});

export const recorridoSchema = obj({
  id: idSchema,
  icono: imagenSchema, musica: z.string().optional(),
  nombre: textoSchema,
  tipo: z.enum(['ruta', 'ubicacion']),
  desbloqueadaAlInicio: z.boolean(),
  enemigos: z.array(idSchema).default([]),
  mapa: mapaRutaSchema.optional(),
});

// ---------- Eventos del mapa ----------
export const efectoEventoSchema = z.discriminatedUnion('tipo', [
  obj({ tipo: z.literal('curar'), porcentaje: porcentaje }),
  obj({ tipo: z.literal('perderVida'), cantidad: positivo }),
  /** Se aplica a la mascota al empezar el próximo combate. */
  obj({ tipo: z.literal('estado'), estado: idSchema, cantidad: positivo }),
]);

export const eventoSchema = obj({
  id: idSchema,
  sonido: sonidoSchema,
  nombre: textoSchema,
  texto: textoSchema,
  /** Rutas donde puede aparecer. */
  rutas: z.array(idSchema).min(1),
  opciones: z.array(obj({ texto: textoSchema, efectos: z.array(efectoEventoSchema) })).min(1),
});

// ---------- Desbloqueos ----------
export const desbloqueoSchema = obj({
  id: idSchema,
  descripcion: textoSchema,
  condicion: obj({
    tipo: z.literal('derrotarEnemigos'),
    enemigo: idSchema,
    cantidad: positivo,
    ruta: idSchema.optional(),
    enUnaExpedicion: z.boolean(),
  }),
  recompensas: obj({
    mascotas: z.array(idSchema).default([]),
    cartas: z.array(idSchema).default([]),
  }),
});

// ---------- Animaciones de la interfaz ----------
export const CURVAS = [
  'Linear', 'Quad.easeOut', 'Cubic.easeOut', 'Quart.easeOut', 'Expo.easeOut', 'Sine.easeInOut',
  'Back.easeOut', 'Back.easeIn', 'Back.easeInOut', 'Elastic.easeOut', 'Bounce.easeOut',
] as const;
const ms = z.number().min(0);
const fraccion = z.number().min(0).max(2);
const movimiento = obj({ duracion: ms, curva: z.enum(CURVAS) });

export const animacionesSchema = obj({
  movimientos: obj({
    robar: movimiento, reacomodar: movimiento, hover: movimiento, seleccionar: movimiento,
    jugar: movimiento, volver: movimiento, cambiarMano: movimiento, ordenar: movimiento,
  }),
  rebote: z.number().min(0),
  esperaEntreRobos: ms,
  /** Multiplicador de duraciones con la velocidad "rápida". */
  velocidadRapida: z.number().positive().max(1),
  carta: obj({ altoMaxPantalla: z.number().positive().max(0.6), anchoMaxVertical: z.number().positive().max(0.6), proporcion: z.number().positive() }),
  abanico: obj({ giroPorCarta: z.number().min(0), giroMaximo: z.number().min(0).max(45), caida: fraccion, superposicionMaxima: z.number().positive().max(1.5) }),
  poses: obj({
    hoverSubida: fraccion, hoverEscala: z.number().positive(), vecinosSubida: fraccion, vecinosApartar: fraccion,
    seleccionSubida: fraccion, seleccionEscala: z.number().positive(), arrastreEscala: z.number().positive(),
  }),
  balanceo: obj({ grados: z.number().min(0), pixeles: z.number().min(0), periodo: z.number().positive(), detener: ms, retomar: ms }),
  hover: obj({ histeresis: z.number().min(0) }),
  sacudida: obj({ duracion: ms, distancia: z.number().min(0), veces: entero.min(0) }),
  arrastre: obj({ umbral: z.number().min(0) }),
  aviso: obj({ duracion: ms }),
  cartaEnemiga: obj({ entrar: ms, mostrar: ms, salir: ms, escala: z.number().positive(), numeros: ms }),
});
export type Animaciones = z.infer<typeof animacionesSchema>;

/** Iconos de la interfaz que usa el juego (data/iconos.json → interfaz). */
export const ICONOS_INTERFAZ = [
  'vida', 'concentracion', 'dinero', 'hambre', 'higiene', 'sueno', 'felicidad', 'pausa', 'datos', 'depuracion', 'leyenda', 'mazo',
  'ordenar', 'cambiarMano', 'terminarTurno', 'volver', 'configuracion', 'continuar', 'nuevaPartida', 'cargarPartida', 'expedicion', 'cambiarMascota',
] as const;

/** Archivo de /data → esquema de su contenido. */
export const NECESIDADES = ['hambre', 'higiene', 'sueno', 'felicidad'] as const;
export type Necesidad = (typeof NECESIDADES)[number];

/** Condición de expedición: sale de las necesidades al salir de casa (o de eventos, como Herido). */
const condicionExpedicionSchema = obj({
  id: idSchema,
  nombre: textoSchema,
  descripcion: textoSchema,
  necesidad: z.enum(NECESIDADES).optional(),
  tipo: z.enum(['buena', 'mala']),
  probabilidad: z.number().min(0).max(100).default(100),
  maxNiveles: positivo.default(1),
  vidaMaxima: z.number().default(0),
  concentracionMax: z.number().default(0),
  estadosAlInicio: z.record(idSchema, positivo).default({}),
  estadoAleatorioAlInicio: z.array(obj({ estado: idSchema, cantidad: positivo })).default([]),
  bloqueaPrimerNegativo: z.boolean().default(false),
  eventos: obj({ perdidas: z.number().min(0), curaciones: z.number().min(0).max(100) }).optional(),
});

const cuidadosSchema = obj({
  umbralMalo: z.number().min(0).max(100),
  umbralBueno: z.number().min(0).max(100),
  acciones: z.array(obj({ id: idSchema, nombre: textoSchema, necesidad: z.enum(NECESIDADES), sube: positivo, curaVida: z.number().min(0).max(100).default(0) })),
  condiciones: z.array(condicionExpedicionSchema),
});

export const ARCHIVOS = {
  config: { archivo: 'config.json', schema: configSchema },
  balance: { archivo: 'balance.json', schema: balanceSchema },
  estados: { archivo: 'estados.json', schema: z.array(estadoSchema) },
  cartas: { archivo: 'cartas.json', schema: z.array(cartaSchema) },
  mascotas: { archivo: 'mascotas.json', schema: z.array(mascotaSchema) },
  enemigos: { archivo: 'enemigos.json', schema: z.array(enemigoSchema) },
  invocaciones: { archivo: 'invocaciones.json', schema: z.array(invocacionSchema) },
  objetos: { archivo: 'objetos.json', schema: z.array(objetoSchema) },
  recorridos: { archivo: 'recorridos.json', schema: z.array(recorridoSchema) },
  eventos: { archivo: 'eventos.json', schema: z.array(eventoSchema) },
  nodos: { archivo: 'nodos.json', schema: z.array(nodoTipoSchema) },
  cuidados: { archivo: 'cuidados.json', schema: cuidadosSchema },
  iconos: { archivo: 'iconos.json', schema: obj({
    tiposCarta: obj({ ataque: iconoSchema, magia: iconoSchema }),
    /** Efecto de carta → icono (aplicarEstado usa el del estado). */
    efectos: z.partialRecord(z.enum(TIPOS_EFECTO), iconoSchema),
    interfaz: obj(Object.fromEntries(ICONOS_INTERFAZ.map((k) => [k, iconoSchema])) as Record<(typeof ICONOS_INTERFAZ)[number], typeof iconoSchema>),
  }) },
  frases: { archivo: 'frases.json', schema: obj({ reanudarCombate: z.array(textoSchema).min(1) }) },
  desbloqueos: { archivo: 'desbloqueos.json', schema: z.array(desbloqueoSchema) },
  animaciones: { archivo: 'animaciones.json', schema: animacionesSchema },
} as const;

type Archivos = typeof ARCHIVOS;
export type GameData = { [K in keyof Archivos]: z.infer<Archivos[K]['schema']> };
export type Carta = GameData['cartas'][number];
export type Mascota = GameData['mascotas'][number];
export type Enemigo = GameData['enemigos'][number];
export type Estado = GameData['estados'][number];
export type Condicion = z.infer<typeof condicionSchema>;
export type CondicionExpedicion = GameData['cuidados']['condiciones'][number];
export type Recorrido = GameData['recorridos'][number];
export type MapaRuta = z.infer<typeof mapaRutaSchema>;
export type TipoNodo = (typeof TIPOS_NODO)[number];
export type EventoMapa = GameData['eventos'][number];
