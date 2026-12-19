// Casa y cuidados: traducción de src/core/casa/casa.ts y cuidados.ts (lo comprueban las pruebas de paridad).
// Lógica pura: el tiempo llega siempre como parámetro (milisegundos).
using System;
using System.Collections.Generic;
using System.Linq;

namespace Juego
{
    /// <summary>Necesidades (0–100), vida en casa y heridas de una mascota.</summary>
    public class Cuidado
    {
        public static readonly string[] NECESIDADES = { "hambre", "higiene", "sueno", "felicidad" };
        const double HORA = 3600_000;

        public Dictionary<string, double> Necesidades;
        /// <summary>Vida en casa, sobre la vida máxima base de la mascota. Solo la sube comer.</summary>
        public int Vida;
        /// <summary>Niveles de Herido: se quedan hasta curarlo con el Vet.</summary>
        public int Herido;
        /// <summary>Hasta cuándo se ha calculado la bajada de las necesidades.</summary>
        public double Actualizado;

        public static Cuidado Inicial(GameData data, string mascota, double ahora) => new()
        {
            Necesidades = NECESIDADES.ToDictionary(n => n, _ => 100.0),
            Vida = data.Mascotas.First(m => m.Id == mascota).Atributos.VidaMaxima,
            Actualizado = ahora,
        };

        /// <summary>Baja las necesidades por el tiempo pasado desde la última vez (también con el juego cerrado).</summary>
        public void Actualizar(GameData data, string mascota, double ahora)
        {
            double horas = (ahora - Actualizado) / HORA;
            if (horas <= 0) return; // reloj atrasado: no sube nada
            var ritmo = data.Mascotas.First(m => m.Id == mascota).Necesidades;
            foreach (var n in NECESIDADES) Necesidades[n] = Math.Max(0, Necesidades[n] - 100 / ritmo[n] * horas);
            Actualizado = ahora;
        }

        public void Cuidar(GameData data, string mascota, string accion, double ahora)
        {
            var a = data.Cuidados.Acciones.FirstOrDefault(x => x.Id == accion) ?? throw new ArgumentException($"El cuidado \"{accion}\" no existe");
            Actualizar(data, mascota, ahora);
            Necesidades[a.Necesidad] = Math.Min(100, Necesidades[a.Necesidad] + a.Sube);
            int vidaBase = data.Mascotas.First(m => m.Id == mascota).Atributos.VidaMaxima;
            Vida = Math.Min(vidaBase, Vida + Danio.Redondear(vidaBase * a.CuraVida / 100));
        }

        /// <summary>Condición que daría ahora una necesidad (sin tirar el azar), para mostrarla en casa.</summary>
        public static CondicionExpedicion CondicionDeNecesidad(GameData data, string necesidad, double valor)
        {
            var c = data.Cuidados;
            string tipo = valor < c.UmbralMalo ? "mala" : valor > c.UmbralBueno ? "buena" : null;
            return tipo == null ? null : c.Condiciones.First(x => x.Necesidad == necesidad && x.Tipo == tipo);
        }

        /// <summary>Condiciones con las que sale de casa; la probabilidad (por ejemplo, enfermarse) se tira con la semilla.</summary>
        public Dictionary<string, int> CondicionesAlSalir(GameData data, Rng rng)
        {
            var salida = new Dictionary<string, int>();
            foreach (var n in NECESIDADES)
            {
                var cond = CondicionDeNecesidad(data, n, Necesidades[n]);
                if (cond != null && rng.Next() * 100 < cond.Probabilidad) salida[cond.Id] = 1;
            }
            if (Herido > 0) salida["herido"] = Herido;
            return salida;
        }
    }

    /// <summary>La casa: mascota activa, mascotas desbloqueadas, mazos, dinero y objetos entre expediciones.</summary>
    public class Casa
    {
        public string MascotaActiva;
        public List<string> Desbloqueadas;
        /// <summary>Solo bajan las necesidades de la mascota activa.</summary>
        public Dictionary<string, Cuidado> Cuidados;
        /// <summary>Solo los mazos editados; el resto usa el original de la mascota.</summary>
        public Dictionary<string, List<EntradaMazo>> Mazos = new();
        public int Dinero;
        /// <summary>Objetos guardados (máximo balance → objetos → espaciosCasa; con más, hay que tirar antes de salir).
        /// Los que se llevan a una expedición siguen aquí hasta cobrarla.</summary>
        public List<string> Objetos = new();
        /// <summary>Protección contra mala suerte de los cofres: se guarda con la partida.</summary>
        public double MalaSuerte;
        /// <summary>Expediciones terminadas (vuelta o derrota).</summary>
        public int Expediciones;
        /// <summary>Zona más avanzada a la que ha ido (orden de data/recorridos.json); null si nunca salió.</summary>
        public string ZonaMax;
        /// <summary>Semilla de la última expedición cobrada: cobrar dos veces la misma no hace nada.</summary>
        public long? UltimaExpedicion;
        /// <summary>shortcut: el tutorial llega en el hito 11; hasta entonces queda pendiente y se salta.</summary>
        public bool TutorialHecho;

        static Mascota Def(GameData data, string id) => data.Mascotas.First(m => m.Id == id);

        /// <summary>Mascotas que se pueden elegir al crear la partida: las desbloqueadas al inicio.</summary>
        public static List<string> MascotasIniciales(GameData data) => data.Mascotas.Where(m => m.DesbloqueadaAlInicio).Select(m => m.Id).ToList();

        public static Casa Crear(GameData data, string mascota, double ahora)
        {
            var desbloqueadas = MascotasIniciales(data);
            if (!desbloqueadas.Contains(mascota)) throw new ArgumentException($"La mascota \"{mascota}\" no se puede elegir al empezar");
            return new Casa
            {
                MascotaActiva = mascota, Desbloqueadas = desbloqueadas,
                Cuidados = desbloqueadas.ToDictionary(id => id, id => Cuidado.Inicial(data, id, ahora)),
            };
        }

        /// <summary>shortcut: solo bajan las necesidades de la mascota activa (las demás se quedan en pausa).</summary>
        public void CambiarMascota(GameData data, string mascota, double ahora)
        {
            if (!Desbloqueadas.Contains(mascota)) throw new ArgumentException($"La mascota \"{mascota}\" no está desbloqueada");
            Cuidados[MascotaActiva].Actualizar(data, MascotaActiva, ahora);
            MascotaActiva = mascota;
            Cuidados[mascota].Actualizado = ahora;
        }

        /// <summary>Cuidado de la mascota activa, con las necesidades al día.</summary>
        public Cuidado CuidadoActivo(GameData data, double ahora)
        {
            var c = Cuidados[MascotaActiva];
            c.Actualizar(data, MascotaActiva, ahora);
            return c;
        }

        /// <summary>Sin vida no puede salir: hay que darle de comer. El mazo debe estar completo y los objetos caber en casa.</summary>
        public bool PuedeSalir(GameData data, double ahora) =>
            CuidadoActivo(data, ahora).Vida > 0 && MazoValido(data, MazoDe(data, MascotaActiva)) && Objetos.Count <= data.Balance.Objetos.EspaciosCasa;

        /// <summary>Vet de casa: gratis, cura toda la vida y las heridas de la mascota activa.</summary>
        public void Vet(GameData data)
        {
            var c = Cuidados[MascotaActiva];
            c.Vida = Def(data, MascotaActiva).Atributos.VidaMaxima;
            c.Herido = 0;
        }

        public void TirarObjeto(int i)
        {
            if (i < 0 || i >= Objetos.Count) throw new InvalidOperationException("No hay ese objeto");
            Objetos.RemoveAt(i);
        }

        /// <summary>Tira varios a la vez (posiciones en Objetos), por ejemplo los que no caben al volver de una expedición.</summary>
        public void TirarObjetos(IEnumerable<int> indices)
        {
            foreach (var i in indices.Distinct().OrderByDescending(i => i)) TirarObjeto(i);
        }

        /// <summary>Condiciones y vida con las que sale la mascota activa; el azar sale de la semilla de la expedición.</summary>
        public (Dictionary<string, int> condiciones, int vida) Salida(GameData data, long semilla, double ahora)
        {
            var c = CuidadoActivo(data, ahora);
            return (c.CondicionesAlSalir(data, Flujos.Crear(semilla).Condiciones), c.Vida);
        }

        public List<EntradaMazo> MazoDe(GameData data, string mascota) =>
            (Mazos.TryGetValue(mascota, out var m) ? m : Def(data, mascota).Mazo).Select(e => new EntradaMazo { Carta = e.Carta, Copias = e.Copias }).ToList();

        public static int TotalMazo(List<EntradaMazo> mazo) => mazo.Sum(e => e.Copias);
        public static bool MazoValido(GameData data, List<EntradaMazo> mazo) => TotalMazo(mazo) == data.Balance.Mazo.Tamano;

        /// <summary>Compatible si la carta y la mascota comparten alguna categoría.</summary>
        public static bool Compatible(GameData data, string carta, string mascota)
        {
            var c = data.Cartas.FirstOrDefault(x => x.Id == carta);
            return c != null && c.Categorias.Any(k => Def(data, mascota).Categorias.Contains(k));
        }

        /// <summary>Cartas que se pueden poner en el mazo: las de los mazos originales de las mascotas desbloqueadas que sean compatibles.</summary>
        public List<string> CartasDisponibles(GameData data, string mascota)
        {
            var conseguidas = new HashSet<string>(Desbloqueadas.SelectMany(id => Def(data, id).Mazo.Select(e => e.Carta)));
            return data.Cartas.Where(c => conseguidas.Contains(c.Id) && Compatible(data, c.Id, mascota)).Select(c => c.Id).ToList();
        }

        /// <summary>Por qué no se puede sumar (o restar) una copia; null si se puede.</summary>
        public string MotivoCopias(GameData data, string mascota, string carta, int delta)
        {
            var mazo = MazoDe(data, mascota);
            int copias = mazo.FirstOrDefault(e => e.Carta == carta)?.Copias ?? 0;
            if (delta < 0) return copias > 0 ? null : "No hay copias que quitar";
            if (!CartasDisponibles(data, mascota).Contains(carta)) return "Esta carta no es compatible";
            var b = data.Balance.Mazo;
            if (copias >= b.MaxCopias) return $"Máximo {b.MaxCopias} copias por carta";
            if (TotalMazo(mazo) >= b.Tamano) return $"El mazo ya tiene {b.Tamano} cartas";
            return null;
        }

        public void CambiarCopias(GameData data, string mascota, string carta, int delta)
        {
            var motivo = MotivoCopias(data, mascota, carta, delta);
            if (motivo != null) throw new InvalidOperationException(motivo);
            var mazo = MazoDe(data, mascota);
            var e = mazo.FirstOrDefault(x => x.Carta == carta);
            if (e != null) e.Copias += delta;
            else mazo.Add(new EntradaMazo { Carta = carta, Copias = 1 });
            Mazos[mascota] = mazo.Where(x => x.Copias > 0).ToList();
        }

        public void RestaurarMazo(string mascota) => Mazos.Remove(mascota);

        /// <summary>Pasa a la casa el dinero y los objetos de una expedición terminada. Devuelve false si ya se había cobrado.</summary>
        public bool CobrarExpedicion(GameData data, Expedicion exp)
        {
            if (exp.Resultado == null) throw new InvalidOperationException("La expedición no ha terminado");
            if (UltimaExpedicion == exp.Semilla) return false;
            UltimaExpedicion = exp.Semilla;
            // Los objetos que se llevó salen de casa; vuelven los que aún tenga (ninguno si la derrotaron o abandonó).
            foreach (var o in exp.Llevados) Objetos.Remove(o);
            Objetos.AddRange(exp.Objetos);
            MalaSuerte = exp.MalaSuerte;
            if (exp.Resultado == "abandono") return true; // sin nada más: ni dinero, ni vida, ni cuenta como expedición
            Dinero += exp.Dinero;
            // La vida vuelve en proporción a la vida máxima base; Herido se queda hasta el Vet.
            var c = Cuidados[exp.Mascota];
            int vidaBase = Def(data, exp.Mascota).Atributos.VidaMaxima;
            c.Vida = Math.Max(0, Math.Min(vidaBase, Danio.Redondear((double)exp.Salud / exp.VidaMaxima * vidaBase)));
            c.Herido = exp.Condiciones.TryGetValue("herido", out var h) ? h : 0;
            Expediciones++;
            int Orden(string id) => data.Recorridos.FindIndex(r => r.Id == id);
            if (Orden(exp.Ruta) > Orden(ZonaMax)) ZonaMax = exp.Ruta;
            return true;
        }
    }
}
