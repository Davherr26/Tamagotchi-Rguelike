import type { Efecto, Estado } from '../../data/schemas';
import { t, type Idioma } from '../../i18n/texto';

/** Texto legible de un efecto, generado a partir de sus datos. */
export function describeEffect(ef: Efecto, estados: Estado[], idioma: Idioma): string {
  const en = idioma === 'en';
  switch (ef.tipo) {
    case 'daño':
      return en ? `Deal ${ef.cantidad} damage` : `Inflige ${ef.cantidad} de daño`;
    case 'armadura':
      return en ? `Gain ${ef.cantidad} armor` : `Gana ${ef.cantidad} de armadura`;
    case 'curar':
      return en ? `Heal ${ef.cantidad}` : `Recupera ${ef.cantidad} de salud`;
    case 'aplicarEstado': {
      const estado = estados.find((s) => s.id === ef.estado);
      const nombre = estado ? t(estado.nombre, idioma) : ef.estado;
      const veces = ef.cantidad > 1 ? ` ×${ef.cantidad}` : '';
      return en ? `Apply ${nombre}${veces}` : `Aplica ${nombre}${veces}`;
    }
  }
}
