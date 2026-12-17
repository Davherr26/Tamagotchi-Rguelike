/**
 * Única puerta al almacenamiento del dispositivo. El resto del juego lee y escribe aquí sin saber
 * dónde acaba: localStorage en la web y Capacitor Preferences en Android (el sistema puede borrar el
 * localStorage del WebView).
 *
 * Al arrancar se lee todo a memoria (iniciarAlmacen); después las lecturas son inmediatas y las
 * escrituras se mandan al dispositivo en orden, una detrás de otra, para que el cobro de una
 * expedición (guardar expedición → guardar casa → borrar expedición) llegue en ese orden.
 */

/** Dónde se guarda de verdad. */
export interface Destino {
  leerTodo(): Promise<Record<string, string>>;
  escribir(clave: string, valor: string): Promise<void>;
  borrar(clave: string): Promise<void>;
}

const PREFIJO = 'tamagotchi.';

export const destinoLocalStorage: Destino = {
  async leerTodo() {
    const todo: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith(PREFIJO)) todo[k.slice(PREFIJO.length)] = localStorage.getItem(k)!;
    }
    // Claves de antes de este prefijo (hito 7 y anteriores): se migran a la ranura 1 (ranuras.ts).
    for (const k of ['casa', 'expedicion', 'ajustes']) {
      const v = localStorage.getItem(k);
      if (v !== null && !(`antiguo.${k}` in todo)) todo[`antiguo.${k}`] = v;
    }
    return todo;
  },
  async escribir(clave, valor) {
    localStorage.setItem(PREFIJO + clave, valor);
  },
  async borrar(clave) {
    if (clave.startsWith('antiguo.')) localStorage.removeItem(clave.slice('antiguo.'.length));
    else localStorage.removeItem(PREFIJO + clave);
  },
};

async function destinoCapacitor(): Promise<Destino> {
  const { Preferences } = await import('@capacitor/preferences');
  return {
    async leerTodo() {
      const { keys } = await Preferences.keys();
      const todo: Record<string, string> = {};
      for (const key of keys) {
        const { value } = await Preferences.get({ key });
        if (value !== null) todo[key] = value;
      }
      return todo;
    },
    escribir: (key, value) => Preferences.set({ key, value }),
    borrar: (key) => Preferences.remove({ key }),
  };
}

/** Destino en memoria, para las pruebas. */
export function destinoMemoria(inicial: Record<string, string> = {}): Destino & { datos: Record<string, string> } {
  const datos = { ...inicial };
  return {
    datos,
    async leerTodo() { return { ...datos }; },
    async escribir(k, v) { datos[k] = v; },
    async borrar(k) { delete datos[k]; },
  };
}

let cache: Record<string, string> = {};
let destino: Destino | null = null;
let cola: Promise<void> = Promise.resolve();
let fallos = 0;

/** Lee todo del dispositivo. Sin destino, elige Capacitor en Android y localStorage en la web. */
export async function iniciarAlmacen(d?: Destino) {
  if (!d) {
    const { Capacitor } = await import('@capacitor/core');
    d = Capacitor.isNativePlatform() ? await destinoCapacitor() : destinoLocalStorage;
  }
  destino = d;
  cola = Promise.resolve();
  fallos = 0;
  try {
    cache = await d.leerTodo();
  } catch {
    cache = {}; // sin almacenamiento (modo privado): la partida dura solo esta sesión
  }
}

export const leer = (clave: string): string | null => cache[clave] ?? null;
export const claves = () => Object.keys(cache);

function encolar(tarea: (d: Destino) => Promise<void>) {
  const d = destino;
  if (!d) return;
  cola = cola.then(() => tarea(d)).catch(() => { fallos++; });
}

export function escribir(clave: string, valor: string) {
  cache[clave] = valor;
  encolar((d) => d.escribir(clave, valor));
}

/**
 * Tras un fallo de escritura no se borra nada más en el dispositivo durante esta sesión: borrar es lo
 * que pierde datos (por ejemplo, la expedición ya cobrada si la casa no llegó a guardarse). Al abrir de
 * nuevo, el cobro se repite sin duplicar.
 */
export function borrar(clave: string) {
  delete cache[clave];
  encolar((d) => (fallos ? Promise.resolve() : d.borrar(clave)));
}

/** Espera a que todo lo escrito haya llegado al dispositivo. Devuelve cuántas escrituras fallaron. */
export async function esperarEscrituras(): Promise<number> {
  await cola;
  return fallos;
}
