// Mapa y expedición: traducción de src/core/expedicion/mapa.ts y expedicion.ts (mismos resultados con la misma semilla,
// lo comprueban las pruebas de paridad). Lógica pura: la pantalla del mapa y la de combate solo la leen y le avisan.
using System;
using System.Collections.Generic;
using System.Linq;

namespace Juego
{
    public class Nodo
    {
        public string Id, Tipo;
        public double X, Y;
        public List<string> Siguientes = new();
        /// <summary>Solo en combates.</summary>
        public List<string> Enemigos = new();
        public bool Campeones;
        /// <summary>Recompensa de un combate o de un tesoro.</summary>
        public int Dinero;
        /// <summary>Solo en eventos.</summary>
        public string Evento;
        /// <summary>Solo en el Tesoro de zona: el objeto especial de la zona.</summary>
        public string Objeto;

        public static readonly string[] TiposCombate = { "combate", "combate_dificil", "miniboss", "jefe" };
        public static readonly string[] TiposTesoro = { "tesoro", "tesoro_raro" };
        public static bool EsCombate(string t) => TiposCombate.Contains(t);
        public static bool EsTesoro(string t) => TiposTesoro.Contains(t) || t == "tesoro_zona";

        /// <summary>La forma del mapa es fija (viene de /data); la semilla decide el contenido de cada nodo.</summary>
        public static List<Nodo> CrearMapa(MapaRuta cfg, List<string> eventos, Rng rng)
        {
            // Eventos sin repetir hasta haberlos usado todos.
            var bolsa = new List<string>();
            string SacarEvento()
            {
                if (bolsa.Count == 0) bolsa.AddRange(rng.Shuffle(new List<string>(eventos)));
                var e = bolsa[^1];
                bolsa.RemoveAt(bolsa.Count - 1);
                return e;
            }
            return cfg.Nodos.Select(n =>
            {
                var nodo = new Nodo { Id = n.Id, Tipo = n.Tipo, X = n.X, Y = n.Y, Siguientes = new List<string>(n.Siguientes) };
                if (EsCombate(n.Tipo))
                {
                    var grupos = cfg.Combates[n.Tipo].ToObject<List<GrupoCombate>>();
                    // Al azar según el peso de cada enemigo.
                    int tirada = rng.Int(1, grupos.Sum(g => g.Peso));
                    var g = grupos.First(x => (tirada -= x.Peso) <= 0);
                    nodo.Enemigos = new List<string> { g.Enemigo };
                    nodo.Campeones = g.Campeones;
                    nodo.Dinero = g.Dinero;
                }
                else if (n.Tipo == "tesoro_zona") nodo.Objeto = cfg.TesoroZona.Objeto;
                else if (EsTesoro(n.Tipo))
                {
                    var r = cfg.Tesoros[n.Tipo].ToObject<Rango>();
                    nodo.Dinero = rng.Int(r.Min, r.Max);
                }
                else if (n.Tipo == "evento") nodo.Evento = SacarEvento();
                return nodo;
            }).ToList();
        }
    }

    /// <summary>Estado de una expedición: mapa, posición, vida y dinero de la mascota, y estados pendientes de eventos.</summary>
    public class Expedicion
    {
        public string Ruta, Mascota;
        public long Semilla;
        /// <summary>Mazo con el que salió de casa.</summary>
        public List<EntradaMazo> Mazo;
        public List<Nodo> Mapa;
        /// <summary>Id del nodo actual; empieza en la casa.</summary>
        public string Posicion;
        /// <summary>Ids de los nodos recorridos, en orden.</summary>
        public List<string> Camino;
        /// <summary>Lo que hay que resolver en el nodo actual antes de seguir: combate, evento, tesoro, tienda, progresion o null.</summary>
        public string Pendiente;
        public int Salud, VidaMaxima;
        /// <summary>Condiciones con las que salió de casa (y Herido si lo ganó aquí).</summary>
        public Dictionary<string, int> Condiciones;
        /// <summary>Dinero ganado en esta expedición.</summary>
        public int Dinero;
        /// <summary>Objetos conseguidos en esta expedición (se pierden si la derrotan).</summary>
        public List<string> Objetos = new();
        /// <summary>Estados de eventos que se aplicarán al empezar el próximo combate.</summary>
        public Dictionary<string, int> EstadosPendientes = new();
        /// <summary>Opción elegida en el evento actual, cuyo resultado se está mostrando (hasta pulsar Seguir).</summary>
        public int? ResultadoEvento;
        /// <summary>"vuelta" (volvió a casa conservando lo ganado), "derrota" o null.</summary>
        public string Resultado;
        /// <summary>Flujo de azar de los combates; sigue de un combate al siguiente.</summary>
        public Rng RngCombate;
        /// <summary>Combate del nodo actual a medias, para seguirlo tras cerrar el juego (lo pone la pantalla de combate).</summary>
        public CombateGuardado CombateEnCurso;
        /// <summary>La frase de la mascota al reanudar un combate sale una vez por expedición.</summary>
        public bool GuinoMostrado;

        public static int VidaMaximaCon(GameData data, int vidaBase, Dictionary<string, int> conds) =>
            Math.Max(1, Danio.Redondear(vidaBase * (1 + data.SumaCondiciones(conds, "vidaMaxima") / 100)));

        /// <summary>condiciones y vida: con las que sale de casa (por defecto, ninguna y vida llena).</summary>
        public static Expedicion Crear(GameData data, string ruta, string mascota, long semilla,
            List<EntradaMazo> mazo = null, Dictionary<string, int> condiciones = null, int? vida = null)
        {
            var r = data.Recorridos.FirstOrDefault(x => x.Id == ruta);
            if (r?.Mapa == null) throw new ArgumentException($"La ruta \"{ruta}\" no existe o no tiene mapa");
            var def = data.Mascotas.FirstOrDefault(m => m.Id == mascota) ?? throw new ArgumentException($"La mascota \"{mascota}\" no existe");
            var flujos = Flujos.Crear(semilla);
            var eventos = data.Eventos.Where(e => e.Rutas.Contains(ruta)).Select(e => e.Id).ToList();
            var mapa = Nodo.CrearMapa(r.Mapa, eventos, flujos.Mapa);
            var casa = mapa.First(n => n.Tipo == "casa").Id;
            int vidaBase = def.Atributos.VidaMaxima;
            var conds = new Dictionary<string, int>(condiciones ?? new Dictionary<string, int>());
            int vidaMaxima = VidaMaximaCon(data, vidaBase, conds);
            return new Expedicion
            {
                Ruta = ruta, Semilla = semilla, Mascota = mascota, Mapa = mapa,
                Mazo = (mazo ?? def.Mazo).Select(e => new EntradaMazo { Carta = e.Carta, Copias = e.Copias }).ToList(),
                Posicion = casa,
                Camino = new List<string> { casa },
                // La vida de casa se pasa en proporción: con Lleno, una mascota sana sale con la vida (mayor) llena.
                Salud = Math.Min(vidaMaxima, Danio.Redondear((double)(vida ?? vidaBase) / vidaBase * vidaMaxima)),
                VidaMaxima = vidaMaxima,
                Condiciones = conds,
                RngCombate = flujos.Combate,
            };
        }

        public Nodo NodoPorId(string id) => Mapa.First(n => n.Id == id);
        [Newtonsoft.Json.JsonIgnore] public Nodo Actual => NodoPorId(Posicion);

        /// <summary>Nodos a los que se puede ir ahora: los unidos al actual, si no queda nada por resolver.</summary>
        public List<Nodo> Disponibles() =>
            Resultado != null || Pendiente != null || ResultadoEvento != null ? new List<Nodo>() : Actual.Siguientes.Select(NodoPorId).ToList();

        public void Entrar(Nodo destino)
        {
            if (!Disponibles().Contains(destino)) throw new InvalidOperationException("No se puede ir a ese nodo");
            Posicion = destino.Id;
            Camino.Add(destino.Id);
            var t = destino.Tipo;
            Pendiente = Nodo.EsCombate(t) ? "combate" : Nodo.EsTesoro(t) ? "tesoro" : t == "evento" || t == "tienda" || t == "progresion" ? t : null;
        }

        /// <summary>Opciones del combate del nodo actual; los estados pendientes se gastan aquí.</summary>
        public OpcionesCombate EmpezarCombate()
        {
            var n = Actual;
            if (!Nodo.EsCombate(n.Tipo)) throw new InvalidOperationException("El nodo actual no es un combate");
            var estados = EstadosPendientes;
            EstadosPendientes = new Dictionary<string, int>();
            return new OpcionesCombate
            {
                Mascota = Mascota, Mazo = Mazo, Enemigos = n.Enemigos, Campeones = n.Campeones, SaludMascota = Salud,
                VidaMaximaMascota = VidaMaxima, Condiciones = Condiciones, EstadosMascota = estados, Rng = RngCombate,
            };
        }

        /// <summary>Tras el combate: con victoria cobra y sigue; con derrota pierde parte del dinero y termina.</summary>
        public void TerminarCombate(GameData data, string resultado, int salud)
        {
            Salud = salud;
            Pendiente = null;
            CombateEnCurso = null;
            if (resultado == "victoria") { Dinero += Actual.Dinero; return; }
            Dinero = Danio.Redondear(Dinero * (1 - data.Balance.PerdidaDineroDerrota / 100));
            Objetos.Clear();
            Resultado = "derrota";
            if (Actual.Tipo == "miniboss" || Actual.Tipo == "jefe")
            {
                int max = data.Cuidados.Condiciones.First(c => c.Id == "herido").MaxNiveles;
                Condiciones["herido"] = Math.Min(max, (Condiciones.TryGetValue("herido", out var h) ? h : 0) + 1);
            }
        }

        public EventoMapa Evento(GameData data) => data.Eventos.FirstOrDefault(e => e.Id == Actual.Evento);

        /// <summary>Aplica la opción elegida en el evento del nodo actual.</summary>
        public void ElegirOpcion(GameData data, int indice)
        {
            var evento = Evento(data);
            if (Pendiente != "evento" || evento == null || indice < 0 || indice >= evento.Opciones.Count)
                throw new InvalidOperationException("No hay esa opción en el evento actual");
            Pendiente = null;
            ResultadoEvento = indice;
            // Deprimido (y similares): más vida perdida y menos curación en los eventos.
            double perdidas = 0, curaciones = 0;
            foreach (var id in Condiciones.Keys)
            {
                var ev = data.Cuidados.Condiciones.FirstOrDefault(c => c.Id == id)?.Eventos;
                perdidas += ev?.Perdidas ?? 0;
                curaciones += ev?.Curaciones ?? 0;
            }
            foreach (var ef in evento.Opciones[indice].Efectos)
            {
                if (ef.Tipo == "curar")
                {
                    int cura = Danio.Redondear(VidaMaxima * ef.Porcentaje / 100 * Math.Max(0, 1 - curaciones / 100));
                    Salud = Math.Min(VidaMaxima, Salud + cura);
                }
                else if (ef.Tipo == "perderVida") Salud = Math.Max(1, Salud - Danio.Redondear(ef.Cantidad * (1 + perdidas / 100)));
                else EstadosPendientes[ef.Estado] = (EstadosPendientes.TryGetValue(ef.Estado, out var n) ? n : 0) + ef.Cantidad;
            }
        }

        /// <summary>shortcut: los tesoros normales dan dinero; cuando existan los objetos (hito 9), darán un objeto.</summary>
        public void AbrirTesoro()
        {
            if (Pendiente != "tesoro") throw new InvalidOperationException("El nodo actual no es un tesoro");
            Dinero += Actual.Dinero;
            if (Actual.Objeto != null) Objetos.Add(Actual.Objeto);
            Pendiente = null;
        }

        /// <summary>shortcut: la tienda aún no vende nada; llega con los objetos (hito 9).</summary>
        public void SalirTienda()
        {
            if (Pendiente != "tienda") throw new InvalidOperationException("El nodo actual no es una tienda");
            Pendiente = null;
        }

        /// <summary>En la progresión: vuelve a casa conservando lo ganado.</summary>
        public void VolverACasa()
        {
            if (Pendiente != "progresion") throw new InvalidOperationException("El nodo actual no es la progresión");
            Pendiente = null;
            Resultado = "vuelta";
        }

        /// <summary>Cierra el resultado del evento (los efectos ya se aplicaron al elegir).</summary>
        public void CerrarResultadoEvento() => ResultadoEvento = null;
    }
}
