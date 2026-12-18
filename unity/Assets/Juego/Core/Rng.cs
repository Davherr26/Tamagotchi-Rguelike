using System.Collections.Generic;

namespace Juego
{
    /// <summary>
    /// Generador aleatorio con semilla (mulberry32), idéntico al de la versión web: misma semilla, mismos números.
    /// Su estado es un solo número, así que se guarda con la partida y se restaura exactamente.
    /// </summary>
    public class Rng
    {
        public uint State;

        public Rng(uint state) { State = state; }

        /// <summary>Número en [0, 1).</summary>
        public double Next()
        {
            unchecked
            {
                uint t = State += 0x6d2b79f5;
                t = (t ^ (t >> 15)) * (t | 1);
                t ^= t + (t ^ (t >> 7)) * (t | 61);
                return (t ^ (t >> 14)) / 4294967296.0;
            }
        }

        /// <summary>Entero entre min y max, ambos incluidos.</summary>
        public virtual int Int(int min, int max) => min + (int)System.Math.Floor(Next() * (max - min + 1));

        /// <summary>Baraja la lista en el sitio y la devuelve.</summary>
        public List<T> Shuffle<T>(List<T> list)
        {
            for (int i = list.Count - 1; i > 0; i--)
            {
                int j = Int(0, i);
                (list[i], list[j]) = (list[j], list[i]);
            }
            return list;
        }
    }

    /// <summary>Flujos independientes: usar uno nunca cambia lo que sale de los otros.</summary>
    public class Flujos
    {
        public Rng Mapa, Combate, Recompensas, Condiciones;

        public static Flujos Crear(long semilla) => new()
        {
            Mapa = new Rng(Hash($"{semilla}:mapa")),
            Combate = new Rng(Hash($"{semilla}:combate")),
            Recompensas = new Rng(Hash($"{semilla}:recompensas")),
            Condiciones = new Rng(Hash($"{semilla}:condiciones")),
        };

        /// <summary>Hash FNV-1a: convierte un texto en una semilla.</summary>
        static uint Hash(string text)
        {
            unchecked
            {
                uint h = 0x811c9dc5;
                foreach (char ch in text) h = (h ^ ch) * 0x01000193;
                return h;
            }
        }
    }
}
