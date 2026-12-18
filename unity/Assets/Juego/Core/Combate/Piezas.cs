using System.Collections.Generic;
using System.Linq;

namespace Juego
{
    public static class Danio
    {
        /// <summary>Math.round de JavaScript (x.5 sube), no el redondeo bancario de C#.</summary>
        public static int Redondear(double x) => (int)System.Math.Floor(x + 0.5);

        /// <summary>
        /// Daño que recibe un combatiente: armadura con rendimientos decrecientes,
        /// combinada con otras reducciones multiplicando. Redondeado, mínimo 1.
        /// </summary>
        public static int Recibido(double dano, double armadura, double k, double reduccionPasiva = 0)
        {
            if (dano <= 0) return 0;
            double factor = k / (k + System.Math.Max(0, armadura)) * (1 - reduccionPasiva);
            return System.Math.Max(1, Redondear(dano * factor));
        }
    }

    /// <summary>Mazo circular: sin descarte, lo jugado vuelve al fondo. Guarda ids de carta.</summary>
    public class Mazo
    {
        /// <summary>Cartas por robar; la primera es la de arriba.</summary>
        public List<string> Robo = new();
        public List<string> Mano = new();
        /// <summary>Cartas con Agotar jugadas: fuera hasta el final del combate.</summary>
        public List<string> Agotadas = new();

        public static Mazo Crear(IEnumerable<string> cartas, Rng rng) => new() { Robo = rng.Shuffle(cartas.ToList()) };

        /// <summary>Roba hasta tener `tamano` cartas en mano. Si no quedan, deja de robar. Devuelve lo robado.</summary>
        public List<string> RobarHasta(int tamano)
        {
            int n = System.Math.Min(Robo.Count, System.Math.Max(0, tamano - Mano.Count));
            var robadas = Robo.GetRange(0, n);
            Robo.RemoveRange(0, n);
            Mano.AddRange(robadas);
            return robadas;
        }

        /// <summary>Saca la carta de la mano: al fondo del mazo, o a agotadas.</summary>
        public string SacarDeMano(int indice, bool agotar)
        {
            var carta = Mano[indice];
            Mano.RemoveAt(indice);
            (agotar ? Agotadas : Robo).Add(carta);
            return carta;
        }

        /// <summary>Pasa a la mano la primera copia de `carta` que haya en el mazo.</summary>
        public bool BuscarCarta(string carta)
        {
            int i = Robo.IndexOf(carta);
            if (i == -1) return false;
            Robo.RemoveAt(i);
            Mano.Add(carta);
            return true;
        }

        public Mazo Clonar() => new() { Robo = new(Robo), Mano = new(Mano), Agotadas = new(Agotadas) };
    }

    /// <summary>Una tirada de d6 entre combatientes empatados (para la pantalla de depuración).</summary>
    public class Tirada
    {
        public Dictionary<string, int> Valores = new();
    }

    public static class OrdenTurnos
    {
        /// <summary>
        /// Fila de turnos de una ronda: de mayor a menor velocidad.
        /// Empates: cada empatado tira un d6 y va primero el menor; si repiten, se relanza solo entre ellos.
        /// </summary>
        public static (List<string> orden, List<Tirada> tiradas) Ordenar(List<(string id, double velocidad)> combatientes, Rng rng)
        {
            var tiradas = new List<Tirada>();
            var orden = combatientes.Select(c => c.velocidad).Distinct().OrderByDescending(v => v)
                .SelectMany(v => Desempatar(combatientes.Where(c => c.velocidad == v).Select(c => c.id).ToList(), rng, tiradas))
                .ToList();
            return (orden, tiradas);
        }

        static List<string> Desempatar(List<string> ids, Rng rng, List<Tirada> tiradas)
        {
            if (ids.Count == 1) return ids;
            var valores = new Dictionary<string, int>();
            foreach (var id in ids) valores[id] = rng.Int(1, 6);
            tiradas.Add(new Tirada { Valores = valores });
            return valores.Values.Distinct().OrderBy(v => v)
                .SelectMany(v => Desempatar(ids.Where(id => valores[id] == v).ToList(), rng, tiradas)).ToList();
        }
    }

    /// <summary>Lo que pasó en el combate; la escena solo lo anima. Solo se llenan los campos de su tipo.</summary>
    public class Evento
    {
        public string Tipo;
        public int? Ronda;
        public List<string> Orden;
        public List<Tirada> Tiradas;
        public string Id, Carta, Objetivo, Estado, Origen, Invocador, Pasiva, Resultado;
        public List<string> Cartas, Devueltas;
        public int? Cantidad, Acciones;
    }
}
