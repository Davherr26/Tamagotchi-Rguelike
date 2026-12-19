// Lógica de interacción con la mano y las criaturas, sin gráficos (traducción de src/core/ui/interaccion.ts).
// Cada toque se traduce en una Accion; la pantalla solo la ejecuta.
using System;
using System.Collections.Generic;
using System.Linq;

namespace Juego
{
    /// <summary>nada, seleccionar, jugar, rechazar, panel o volver (soltada en la mano). Solo se llenan los campos de su tipo.</summary>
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
                return $"{(def != null ? def.Nombre.T(idioma) : estado)}: no puedes jugar {(c.Tipo == "ataque" ? "Ataques" : c.Tipo == "objeto" ? "Objetos" : "Magia")}";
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
        /// Nuevo orden de la mano (lista de índices antiguos): Ataque, Magia y Objeto, después coste, después id,
        /// así las copias de una misma carta quedan juntas. Estable: las copias conservan su orden.
        /// </summary>
        public static List<int> OrdenarMano(List<string> mano, GameData data)
        {
            var info = mano.Select(id => data.Carta(id)).ToList();
            return Enumerable.Range(0, mano.Count)
                .OrderBy(i => info[i].Tipo == "ataque" ? 0 : info[i].Tipo == "magia" ? 1 : 2)
                .ThenBy(i => info[i].Coste)
                .ThenBy(i => mano[i], System.StringComparer.Ordinal)
                .ToList(); // OrderBy de LINQ es estable: las copias quedan en su orden.
        }

        // ---------- Arrastrar y soltar ----------

        /// <summary>Qué pasa al soltar una carta arrastrada: en "enemigo" (con su id), "arriba" o "mano".</summary>
        public static Accion SoltarCarta(Combate combate, GameData data, int i, string zona, string id = null) => zona switch
        {
            "enemigo" => ObjetivosValidos(combate, data, i).Count > 0 ? IntentarJugar(combate, data, i, id) : IntentarJugar(combate, data, i),
            // Con varios enemigos y lejos de ellos, vuelve a la mano seleccionada, esperando objetivo.
            "arriba" => IntentarJugar(combate, data, i),
            _ => new Accion { Tipo = "volver", Indice = i },
        };

        /// <summary>Mueve un elemento de la posición `de` a la posición `a`.</summary>
        public static void MoverCarta<T>(List<T> lista, int de, int a)
        {
            var x = lista[de];
            lista.RemoveAt(de);
            lista.Insert(a, x);
        }

        /// <summary>Dónde queda el índice `i` después de mover `de` → `a`.</summary>
        public static int? IndiceTrasMover(int? i, int de, int a)
        {
            if (i == null) return null;
            if (i == de) return a;
            if (de < i && a >= i) return i - 1;
            if (de > i && a <= i) return i + 1;
            return i;
        }

        // ---------- Abanico ----------

        public struct Pose { public float X, Y, Angulo, Escala; public int Profundidad; }

        /// <summary>Media anchura horizontal que ocupa una carta girada y escalada.</summary>
        public static float SemiAncho(float w, float h, float angulo, float escala)
        {
            double r = Math.Abs(angulo) * Math.PI / 180;
            return (float)((w / 2 * Math.Cos(r) + h / 2 * Math.Sin(r)) * escala);
        }

        /// <summary>
        /// Posición de cada carta en el abanico: ligeramente giradas, más superpuestas cuantas más hay,
        /// y nunca fuera de la pantalla (ni la que está en hover ni la seleccionada). baseY: centro de la fila en reposo.
        /// </summary>
        public static List<Pose> PosicionesAbanico(int n, float ancho, float margen, float baseY, float cartaW, float cartaH, int? hover, int? seleccion, Animaciones cfg)
        {
            var poses = new List<Pose>();
            if (n == 0) return poses;
            var a = cfg.Abanico;
            var p = cfg.Poses;
            float medio = (n - 1) / 2f;
            float giro = medio > 0 ? Math.Min(a.GiroPorCarta, a.GiroMaximo / medio) : 0;
            float borde = SemiAncho(cartaW, cartaH, giro * medio, 1);
            float paso = n > 1 ? Math.Min(cartaW * a.SuperposicionMaxima, (ancho - 2 * margen - 2 * borde) / (n - 1)) : 0;
            for (int i = 0; i < n; i++)
            {
                float rel = i - medio;
                float x = ancho / 2 + rel * paso;
                float y = baseY + (medio > 0 ? rel / medio * (rel / medio) * cartaH * a.Caida : 0);
                float angulo = rel * giro, escala = 1;
                int profundidad = i;
                if (hover != null && hover != seleccion && i != hover)
                {
                    int d = i - hover.Value;
                    if (Math.Abs(d) <= 2)
                    {
                        float fuerza = Math.Abs(d) == 1 ? 1 : 0.5f;
                        x += Math.Sign(d) * cartaW * p.VecinosApartar * fuerza;
                        y -= cartaH * p.VecinosSubida * fuerza;
                    }
                }
                if (i == hover && i != seleccion)
                {
                    y -= cartaH * p.HoverSubida;
                    escala = p.HoverEscala;
                    angulo = 0;
                    profundidad = 1000;
                }
                if (i == seleccion)
                {
                    y = baseY - cartaH * p.SeleccionSubida;
                    escala = p.SeleccionEscala;
                    angulo = 0;
                    profundidad = 1001;
                }
                float lim = SemiAncho(cartaW, cartaH, angulo, escala) + margen;
                x = Math.Min(ancho - lim, Math.Max(lim, x));
                poses.Add(new Pose { X = x, Y = y, Angulo = angulo, Escala = escala, Profundidad = profundidad });
            }
            return poses;
        }

        /// <summary>Posición de la mano en la que caería una carta soltada en `x` (la más cercana).</summary>
        public static int PosicionEnMano(List<Pose> poses, float x)
        {
            int mejor = 0;
            for (int i = 1; i < poses.Count; i++)
                if (Math.Abs(poses[i].X - x) < Math.Abs(poses[mejor].X - x)) mejor = i;
            return mejor;
        }

        /// <summary>
        /// Carta bajo el puntero según su x: cada carta tiene una franja alrededor de su pose en reposo, así el hover no
        /// depende del orden de dibujo ni de la escala. Con `actual`, solo cambia si otra está más cerca por más de `histeresis`.
        /// </summary>
        public static int? CartaBajoPuntero(List<Pose> reposo, float x, int? actual, float histeresis)
        {
            if (reposo.Count == 0) return null;
            int mejor = PosicionEnMano(reposo, x);
            if (actual == null || actual >= reposo.Count || actual == mejor) return mejor;
            return Math.Abs(reposo[actual.Value].X - x) - Math.Abs(reposo[mejor].X - x) > histeresis ? mejor : actual;
        }
    }
}
