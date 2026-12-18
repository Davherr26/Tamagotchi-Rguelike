// Lógica de interacción con la mano y las criaturas, sin gráficos (traducción de src/core/ui/interaccion.ts).
// Cada toque se traduce en una Accion; la pantalla solo la ejecuta.
using System.Collections.Generic;
using System.Linq;

namespace Juego
{
    /// <summary>nada, seleccionar, jugar, rechazar o panel. Solo se llenan los campos de su tipo.</summary>
    public class Accion
    {
        public string Tipo;
        public int? Indice;
        public string Objetivo, Motivo, Id;
    }

    public static class Interaccion
    {
        static Carta CartaEn(GameData data, Combate combate, int i) => data.Carta(combate.Mazo.Mano[i]);

        /// <summary>Por qué no se puede jugar la carta ahora mismo, o null si se puede.</summary>
        public static string MotivoBloqueo(Combate combate, GameData data, int i, string idioma = "es")
        {
            if (combate.Resultado != null) return "El combate terminó";
            if (combate.Actor != combate.Mascota) return "No es tu turno";
            var c = CartaEn(data, combate, i);
            var estado = Combate.BLOQUEO[c.Tipo];
            if (combate.Mascota.N(estado) != 0)
            {
                var def = data.Estados.FirstOrDefault(s => s.Id == estado);
                return $"{(def != null ? def.Nombre.T(idioma) : estado)}: no puedes jugar {(c.Tipo == "ataque" ? "Ataques" : "Magia")}";
            }
            int coste = combate.Coste(combate.Mascota, c);
            if (coste > combate.Mascota.Concentracion) return $"Falta concentración (cuesta {coste}, tienes {combate.Mascota.Concentracion})";
            if (combate.InvocacionLlena(combate.Mascota, c)) return "Ya tienes el máximo de invocaciones";
            return null;
        }

        /// <summary>Enemigos sobre los que se puede jugar la carta (vacío si no necesita objetivo).</summary>
        public static List<string> ObjetivosValidos(Combate combate, GameData data, int i) =>
            CartaEn(data, combate, i).Objetivo != "enemigo"
                ? new List<string>()
                : combate.Combatientes.Where(c => c.Bando == "enemigo" && c.Salud > 0).Select(c => c.Id).ToList();

        /// <summary>Intenta jugar: rechaza con motivo, elige objetivo solo si hay uno, o deja la carta seleccionada esperando objetivo.</summary>
        public static Accion IntentarJugar(Combate combate, GameData data, int i, string objetivo = null)
        {
            var motivo = MotivoBloqueo(combate, data, i);
            if (motivo != null) return new Accion { Tipo = "rechazar", Indice = i, Motivo = motivo };
            if (CartaEn(data, combate, i).Objetivo != "enemigo") return new Accion { Tipo = "jugar", Indice = i };
            var validos = ObjetivosValidos(combate, data, i);
            if (objetivo != null)
                return validos.Contains(objetivo)
                    ? new Accion { Tipo = "jugar", Indice = i, Objetivo = objetivo }
                    : new Accion { Tipo = "rechazar", Indice = i, Motivo = "Ese objetivo no es válido" };
            if (validos.Count == 1) return new Accion { Tipo = "jugar", Indice = i, Objetivo = validos[0] };
            return new Accion { Tipo = "seleccionar", Indice = i };
        }

        /// <summary>Primer toque selecciona; tocar la seleccionada la juega.</summary>
        public static Accion TocarCarta(int? seleccion, Combate combate, GameData data, int i) =>
            seleccion != i ? new Accion { Tipo = "seleccionar", Indice = i } : IntentarJugar(combate, data, i);

        /// <summary>Con una carta que pide objetivo seleccionada, tocar un enemigo válido lo ataca; si no, muestra su panel.</summary>
        public static Accion TocarCriatura(int? seleccion, Combate combate, GameData data, string id) =>
            seleccion is int i && ObjetivosValidos(combate, data, i).Contains(id)
                ? IntentarJugar(combate, data, i, id)
                : new Accion { Tipo = "panel", Id = id };

        /// <summary>Por qué no se puede cambiar la mano ahora, o null si se puede.</summary>
        public static string MotivoCambioMano(Combate combate)
        {
            if (combate.Resultado != null || combate.Actor != combate.Mascota) return "No es tu turno";
            if (combate.CambioManoUsado) return "Ya cambiaste la mano este turno";
            return null;
        }

        /// <summary>
        /// Nuevo orden de la mano (lista de índices antiguos): Ataque y luego Magia, después coste, después id,
        /// así las copias de una misma carta quedan juntas. Estable: las copias conservan su orden.
        /// </summary>
        public static List<int> OrdenarMano(List<string> mano, GameData data)
        {
            var info = mano.Select(id => data.Carta(id)).ToList();
            return Enumerable.Range(0, mano.Count)
                .OrderBy(i => info[i].Tipo == "ataque" ? 0 : 1)
                .ThenBy(i => info[i].Coste)
                .ThenBy(i => mano[i], System.StringComparer.Ordinal)
                .ToList(); // OrderBy de LINQ es estable: las copias quedan en su orden.
        }
    }
}
