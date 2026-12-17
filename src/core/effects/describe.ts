import type { Efecto, Estado } from '../../data/schemas';
import { t, type Idioma } from '../../i18n/texto';

/** Texto legible de un efecto, generado a partir de sus datos. */
export function describeEffect(ef: Efecto, estados: Estado[], idioma: Idioma): string {
  const texto = describir(ef, estados, idioma);
  if (!ef.aunqueEsquive) return texto;
  return idioma === 'en' ? `${texto} (even if dodged)` : `${texto} (aunque lo esquiven)`;
}

function describir(ef: Efecto, estados: Estado[], idioma: Idioma): string {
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
    case 'quitarEstado': {
      const nombres = ef.estados.map((id) => t(estados.find((s) => s.id === id)?.nombre ?? { es: id }, idioma)).join(en ? ' or ' : ' o ');
      return en ? `Remove ${ef.cantidad} ${nombres}` : `Quita ${ef.cantidad} de ${nombres}`;
    }
    case 'robar':
      return en ? `Draw ${ef.cantidad}` : `Roba ${ef.cantidad} cartas`;
    case 'aumentarMano':
      return en ? `+${ef.cantidad} hand size` : `+${ef.cantidad} al tamaño de mano`;
    case 'barajarMazo':
      return en ? 'Shuffle your deck' : 'Baraja el mazo';
    case 'buscarCarta':
      return en ? `Search your deck for ${ef.carta}` : `Busca ${ef.carta} en el mazo`;
    case 'invocar': {
      // shortcut: muestra el id con espacios (hormiga_invocada → hormiga invocada); pasar el nombre si se traduce al inglés.
      const quien = ef.criatura.replace(/_/g, ' ');
      const veces = ef.cantidad > 1 ? ` ×${ef.cantidad}` : '';
      return en ? `Summon ${quien}${veces}` : `Invoca ${quien}${veces}`;
    }
    case 'quitarConcentracion':
      return en ? `Remove ${ef.cantidad} focus` : `Quita ${ef.cantidad} de concentración`;
  }
}
