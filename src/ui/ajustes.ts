/** Preferencias del jugador, guardadas en el dispositivo. */
export interface Ajustes {
  reducirAnimaciones: boolean;
  velocidad: 'normal' | 'rapida';
}

const CLAVE = 'ajustes';
const PREDETERMINADOS: Ajustes = { reducirAnimaciones: false, velocidad: 'normal' };

export function leerAjustes(): Ajustes {
  try {
    return { ...PREDETERMINADOS, ...JSON.parse(localStorage.getItem(CLAVE) ?? '{}') };
  } catch {
    return { ...PREDETERMINADOS };
  }
}

export function guardarAjustes(a: Ajustes) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(a));
  } catch {
    // Sin almacenamiento (modo privado): los ajustes duran solo esta sesión.
  }
}
