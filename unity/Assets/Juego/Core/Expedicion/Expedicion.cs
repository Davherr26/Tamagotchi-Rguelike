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
        /// <summary>Tesoro de zona: el objeto especial de la zona. Combate de evento: el objeto que da al ganar.</summary>
        public string Objeto;
        /// <summary>Solo en combates de evento: rareza del objeto al azar que da al ganar.</summary>
        public string Rareza;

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
        /// <summary>Objetos que lleva: los que sacó de casa y los encontrados (máximo balance → objetos → espaciosExpedicion).
        /// Si la derrotan o abandona, los pierde todos.</summary>
        public List<string> Objetos = new();
        /// <summary>Objetos que sacó de casa: al cobrar, la casa los quita y recibe los que sigan en Objetos.</summary>
        public List<string> Llevados = new();
        /// <summary>Objetos entre los que elegir uno ahora (cofre, jefe, evento); null si no hay. Mientras haya, no se avanza.</summary>
        public List<string> Oferta;
        /// <summary>Objetos a la venta en la tienda del nodo actual.</summary>
        public List<string> Tienda;
        /// <summary>Protección contra mala suerte de los cofres (viene de casa y vuelve a ella).</summary>
        public double MalaSuerte;
        /// <summary>Flujo de azar de cofres, tiendas y eventos; separado del mapa y del combate.</summary>
        public Rng RngRecompensas;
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

        /// <summary>condiciones, vida, objetos y mala suerte: con lo que sale de casa (por defecto, nada y vida llena).</summary>
        public static Expedicion Crear(GameData data, string ruta, string mascota, long semilla,
            List<EntradaMazo> mazo = null, Dictionary<string, int> condiciones = null, int? vida = null,
            List<string> objetos = null, double malaSuerte = 0)
        {
            objetos ??= new List<string>();
            if (objetos.Count > data.Balance.Objetos.EspaciosExpedicion) throw new ArgumentException($"Solo se pueden llevar {data.Balance.Objetos.EspaciosExpedicion} objetos");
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
                RngRecompensas = flujos.Recompensas,
                Objetos = new List<string>(objetos),
                Llevados = new List<string>(objetos),
                MalaSuerte = malaSuerte,
            };
        }

        /// <summary>Los guardados de antes del hito 9 no tienen este flujo: se crea de la semilla.</summary>
        Rng Azar => RngRecompensas ??= Flujos.Crear(Semilla).Recompensas;

        public bool Lleno(GameData data) => Objetos.Count >= data.Balance.Objetos.EspaciosExpedicion;

        public Nodo NodoPorId(string id) => Mapa.First(n => n.Id == id);
        [Newtonsoft.Json.JsonIgnore] public Nodo Actual => NodoPorId(Posicion);

        /// <summary>Nodos a los que se puede ir ahora: los unidos al actual, si no queda nada por resolver.</summary>
        public List<Nodo> Disponibles() =>
            Resultado != null || Pendiente != null || ResultadoEvento != null || Oferta != null ? new List<Nodo>() : Actual.Siguientes.Select(NodoPorId).ToList();

        public void Entrar(GameData data, Nodo destino)
        {
            if (!Disponibles().Contains(destino)) throw new InvalidOperationException("No se puede ir a ese nodo");
            Posicion = destino.Id;
            Camino.Add(destino.Id);
            var t = destino.Tipo;
            Pendiente = Nodo.EsCombate(t) ? "combate" : Nodo.EsTesoro(t) ? "tesoro" : t == "evento" || t == "tienda" || t == "progresion" ? t : null;
            if (t == "tienda") LlenarTienda(data);
        }

        /// <summary>Opciones del combate del nodo actual (también el de un evento); los estados pendientes se gastan aquí.</summary>
        public OpcionesCombate EmpezarCombate()
        {
            var n = Actual;
            if (Pendiente != "combate" || n.Enemigos.Count == 0) throw new InvalidOperationException("El nodo actual no es un combate");
            var estados = EstadosPendientes;
            EstadosPendientes = new Dictionary<string, int>();
            return new OpcionesCombate
            {
                Mascota = Mascota, Mazo = Mazo, Enemigos = n.Enemigos, Campeones = n.Campeones, SaludMascota = Salud,
                VidaMaximaMascota = VidaMaxima, Condiciones = Condiciones, EstadosMascota = estados, Rng = RngCombate,
                Objetos = new List<string>(Objetos),
            };
        }

        /// <summary>Tras el combate: con victoria cobra y sigue (y ofrece el objeto del jefe o del evento); con derrota pierde parte del dinero y termina.</summary>
        public void TerminarCombate(GameData data, string resultado, int salud)
        {
            Salud = salud;
            Pendiente = null;
            CombateEnCurso = null;
            if (resultado == "victoria")
            {
                var n = Actual;
                Dinero += n.Dinero;
                var oferta = n.Enemigos.Select(id => data.Enemigos.First(e => e.Id == id).ObjetoRecompensa).Where(o => o != null).ToList();
                if (n.Tipo == "evento" && n.Objeto != null) oferta.Add(n.Objeto);
                if (n.Rareza != null && SacarObjeto(data, n.Rareza, oferta) is string azar) oferta.Add(azar);
                if (oferta.Count > 0) Oferta = (Oferta ?? new List<string>()).Concat(oferta).ToList();
                return;
            }
            Dinero = Danio.Redondear(Dinero * (1 - data.Balance.PerdidaDineroDerrota / 100));
            Objetos.Clear();
            Oferta = null;
            Resultado = "derrota";
            if (Actual.Tipo == "miniboss" || Actual.Tipo == "jefe")
            {
                int max = data.Cuidados.Condiciones.First(c => c.Id == "herido").MaxNiveles;
                Condiciones["herido"] = Math.Min(max, (Condiciones.TryGetValue("herido", out var h) ? h : 0) + 1);
            }
        }

        public EventoMapa Evento(GameData data) => data.Eventos.FirstOrDefault(e => e.Id == Actual.Evento);

        /// <summary>Dinero que pagan los efectos (los "dinero" negativos).</summary>
        static int Coste(List<EfectoEvento> efectos) => -efectos.Where(e => e.Tipo == "dinero" && e.Cantidad < 0).Sum(e => e.Cantidad);

        /// <summary>Por qué no se puede elegir una opción de evento; null si se puede.</summary>
        public string MotivoOpcion(OpcionEvento opcion) => Coste(opcion.Efectos) > Dinero ? "No tienes dinero suficiente" : null;

        /// <summary>Aplica la opción elegida en el evento del nodo actual.</summary>
        public void ElegirOpcion(GameData data, int indice)
        {
            var evento = Evento(data);
            if (Pendiente != "evento" || evento == null || indice < 0 || indice >= evento.Opciones.Count)
                throw new InvalidOperationException("No hay esa opción en el evento actual");
            var opcion = evento.Opciones[indice];
            if (MotivoOpcion(opcion) is string motivo) throw new InvalidOperationException(motivo);
            Pendiente = null;
            ResultadoEvento = indice;
            AplicarEfectos(data, opcion.Efectos, true);
        }

        /// <summary>Bloques de efecto de eventos y productos (ver DISEÑO.md). enEvento: Deprimido y similares cambian vida perdida y curación.</summary>
        void AplicarEfectos(GameData data, List<EfectoEvento> efectos, bool enEvento)
        {
            double perdidas = 0, curaciones = 0;
            if (enEvento)
                foreach (var id in Condiciones.Keys)
                {
                    var ev = data.Cuidados.Condiciones.FirstOrDefault(c => c.Id == id)?.Eventos;
                    perdidas += ev?.Perdidas ?? 0;
                    curaciones += ev?.Curaciones ?? 0;
                }
            foreach (var ef in efectos)
                switch (ef.Tipo)
                {
                    case "curar":
                        Salud = Math.Min(VidaMaxima, Salud + Danio.Redondear(VidaMaxima * ef.Porcentaje / 100 * Math.Max(0, 1 - curaciones / 100)));
                        break;
                    case "perderVida":
                        Salud = Math.Max(1, Salud - Danio.Redondear(ef.Cantidad * (1 + perdidas / 100)));
                        break;
                    case "estado":
                        EstadosPendientes[ef.Estado] = (EstadosPendientes.TryGetValue(ef.Estado, out var n) ? n : 0) + ef.Cantidad;
                        break;
                    case "dinero":
                        Dinero = Math.Max(0, Dinero + ef.Cantidad);
                        break;
                    case "darCarta":
                        CambiarCartas(ef.Carta, Math.Max(1, ef.Cantidad));
                        break;
                    case "quitarCarta":
                        {
                            var todas = Mazo.SelectMany(e => Enumerable.Repeat(e.Carta, e.Copias)).ToList();
                            var carta = ef.Carta ?? (todas.Count > 0 ? todas[Azar.Int(0, todas.Count - 1)] : null);
                            if (carta != null) CambiarCartas(carta, -Math.Max(1, ef.Cantidad));
                            break;
                        }
                    case "darObjeto":
                        {
                            var o = ef.Objeto ?? SacarObjeto(data, ef.Rareza ?? data.Rareza.Niveles[0].Id, Oferta ?? new List<string>());
                            if (o != null) (Oferta ??= new List<string>()).Add(o);
                            break;
                        }
                    case "combate":
                        {
                            // El nodo del evento pasa a tener su combate; empieza al cerrar el resultado.
                            var nodo = Actual;
                            nodo.Enemigos = new List<string> { ef.Enemigo };
                            nodo.Campeones = ef.Campeones;
                            nodo.Dinero = ef.Dinero;
                            nodo.Objeto = ef.Objeto;
                            nodo.Rareza = ef.Rareza;
                            break;
                        }
                    case "quitarCondiciones":
                        foreach (var id in Condiciones.Keys.ToList())
                            if (ef.Condiciones?.Contains(id) ?? data.Cuidados.Condiciones.First(c => c.Id == id).Tipo == "mala") Condiciones.Remove(id);
                        // Hambriento o Herido cambian la vida máxima.
                        VidaMaxima = VidaMaximaCon(data, data.Mascotas.First(m => m.Id == Mascota).Atributos.VidaMaxima, Condiciones);
                        Salud = Math.Min(Salud, VidaMaxima);
                        break;
                    case "quitarEstadosPendientes":
                        foreach (var id in EstadosPendientes.Keys.ToList())
                            if (data.Estado(id).Tipo == "negativo") EstadosPendientes.Remove(id);
                        break;
                    default:
                        throw new InvalidOperationException($"Efecto de evento desconocido: \"{ef.Tipo}\"");
                }
        }

        /// <summary>Suma (o quita) copias de una carta al mazo de esta expedición.</summary>
        void CambiarCartas(string carta, int delta)
        {
            var e = Mazo.FirstOrDefault(x => x.Carta == carta);
            if (e == null && delta > 0) Mazo.Add(new EntradaMazo { Carta = carta, Copias = delta });
            else if (e != null) e.Copias = Math.Max(0, e.Copias + delta);
            Mazo.RemoveAll(x => x.Copias == 0);
        }

        // ---------- Objetos, cofres y tienda ----------

        static int OrdenRuta(GameData data, string id) => data.Recorridos.FindIndex(r => r.Id == id);

        /// <summary>Un objeto al azar de esa rareza que no esté en excluir. Sin especiales de zona, ni los que da un enemigo, ni los de rutas
        /// más avanzadas. Si no hay de esa rareza, prueba con la más cercana (antes la menor). Null si no queda ninguno.</summary>
        string SacarObjeto(GameData data, string rareza, List<string> excluir)
        {
            int ruta = OrdenRuta(data, Ruta), pedida = data.Rareza.Orden(rareza);
            var deEnemigos = new HashSet<string>(data.Enemigos.Select(e => e.ObjetoRecompensa).Where(o => o != null));
            var posibles = data.Objetos.Where(o => !o.EspecialDeZona && !deEnemigos.Contains(o.Id) && !excluir.Contains(o.Id)
                && (o.RutaMinima == null || OrdenRuta(data, o.RutaMinima) <= ruta)).ToList();
            foreach (var nivel in data.Rareza.Niveles.OrderBy(n => Math.Abs(data.Rareza.Orden(n.Id) - pedida)).ThenBy(n => data.Rareza.Orden(n.Id)))
            {
                var deEsa = posibles.Where(o => o.Rareza == nivel.Id).ToList();
                if (deEsa.Count > 0) return deEsa[Azar.Int(0, deEsa.Count - 1)].Id;
            }
            return null;
        }

        /// <summary>Rareza al azar: la tabla normal o la del Tesoro raro. La mala suerte suma a su rareza y lo quita de la primera (común).</summary>
        string TirarRareza(GameData data, bool tesoroRaro, bool conMalaSuerte)
        {
            var r = data.Rareza;
            var pesos = r.Niveles.Select(n => tesoroRaro && r.ProbabilidadesTesoroRaro.Count > 0 ? r.ProbabilidadesTesoroRaro.GetValueOrDefault(n.Id) : n.Probabilidad).ToList();
            if (conMalaSuerte && MalaSuerte > 0)
            {
                double extra = Math.Min(MalaSuerte, pesos[0]);
                pesos[0] -= extra;
                pesos[r.Orden(r.MalaSuerteRareza)] += extra;
            }
            double tirada = Azar.Next() * pesos.Sum();
            for (int i = 0; i < pesos.Count; i++)
                if ((tirada -= pesos[i]) < 0) return r.Niveles[i].Id;
            return r.Niveles[pesos.FindLastIndex(p => p > 0)].Id;
        }

        /// <summary>Abre el tesoro: da su dinero y ofrece objetos para elegir uno (el de zona, solo el suyo).
        /// El cofre tira su rareza, que decide cuántas opciones hay; la primera es de esa rareza y las demás se tiran sueltas.</summary>
        public void AbrirTesoro(GameData data)
        {
            if (Pendiente != "tesoro") throw new InvalidOperationException("El nodo actual no es un tesoro");
            Pendiente = null;
            Dinero += Actual.Dinero;
            if (Actual.Objeto != null) { Oferta = new List<string> { Actual.Objeto }; return; }
            bool raro = Actual.Tipo == "tesoro_raro";
            var nivel = TirarRareza(data, raro, true);
            var oferta = new List<string>();
            for (int i = 0; i < data.Rareza.Nivel(nivel).OpcionesCofre; i++)
                if (SacarObjeto(data, i == 0 ? nivel : TirarRareza(data, raro, true), oferta) is string o) oferta.Add(o);
            // Protección contra mala suerte: sube hasta que un cofre ofrezca esa rareza (o una mejor).
            int minimo = data.Rareza.Orden(data.Rareza.MalaSuerteRareza);
            MalaSuerte = oferta.Any(id => data.Rareza.Orden(data.Objeto(id).Rareza) >= minimo) ? 0 : MalaSuerte + data.Rareza.MalaSuerte;
            Oferta = oferta.Count > 0 ? oferta : null;
        }

        /// <summary>Toma el objeto indice de la oferta (null: ninguno). Con los espacios llenos hay que tirar uno de los que lleva (soltar).</summary>
        public void TomarOferta(GameData data, int? indice, int? soltar = null)
        {
            if (Oferta == null) throw new InvalidOperationException("No hay objetos para elegir");
            if (indice is int i)
            {
                if (i < 0 || i >= Oferta.Count) throw new InvalidOperationException("No hay ese objeto");
                Meter(data, Oferta[i], soltar);
            }
            Oferta = null;
        }

        void Meter(GameData data, string objeto, int? soltar)
        {
            if (Lleno(data))
            {
                if (soltar is not int s || s < 0 || s >= Objetos.Count) throw new InvalidOperationException("No caben más objetos: elige uno para tirar");
                Objetos.RemoveAt(s);
            }
            Objetos.Add(objeto);
        }

        public static int Precio(GameData data, string objeto) => data.Rareza.Nivel(data.Objeto(objeto).Rareza).Precio;
        public static int PrecioVenta(GameData data, string objeto) => Danio.Redondear(Precio(data, objeto) * data.Tienda.VentaPorcentaje / 100);

        void LlenarTienda(GameData data)
        {
            Tienda = new List<string>();
            int cuantos = Azar.Int(data.Tienda.ObjetosMin, data.Tienda.ObjetosMax);
            for (int i = 0; i < cuantos; i++)
                if (SacarObjeto(data, TirarRareza(data, false, false), Tienda) is string o) Tienda.Add(o);
        }

        void EnTienda()
        {
            if (Pendiente != "tienda" || Tienda == null) throw new InvalidOperationException("No estás en una tienda");
        }

        /// <summary>Por qué no se puede comprar el objeto i de la tienda; null si se puede.</summary>
        public string MotivoComprar(GameData data, int i) =>
            Precio(data, Tienda[i]) > Dinero ? "No tienes dinero suficiente" : Lleno(data) ? "No caben más objetos: vende uno" : null;

        public void ComprarObjeto(GameData data, int i)
        {
            EnTienda();
            if (i < 0 || i >= Tienda.Count) throw new InvalidOperationException("No hay ese objeto");
            if (MotivoComprar(data, i) is string motivo) throw new InvalidOperationException(motivo);
            Dinero -= Precio(data, Tienda[i]);
            Objetos.Add(Tienda[i]);
            Tienda.RemoveAt(i);
        }

        public void VenderObjeto(GameData data, int i)
        {
            EnTienda();
            if (i < 0 || i >= Objetos.Count) throw new InvalidOperationException("No llevas ese objeto");
            Dinero += PrecioVenta(data, Objetos[i]);
            Objetos.RemoveAt(i);
        }

        public string MotivoProducto(ProductoTienda p) => p.Precio + Coste(p.Efectos) > Dinero ? "No tienes dinero suficiente" : null;

        public void ComprarProducto(GameData data, string id)
        {
            EnTienda();
            var p = data.Tienda.Productos.FirstOrDefault(x => x.Id == id) ?? throw new InvalidOperationException($"La tienda no vende \"{id}\"");
            if (MotivoProducto(p) is string motivo) throw new InvalidOperationException(motivo);
            Dinero -= p.Precio;
            AplicarEfectos(data, p.Efectos, false);
        }

        public void SalirTienda()
        {
            if (Pendiente != "tienda") throw new InvalidOperationException("El nodo actual no es una tienda");
            Pendiente = null;
            Tienda = null;
        }

        /// <summary>Vuelve a casa sin nada: pierde el dinero ganado y todos los objetos, también los que sacó de casa.</summary>
        public void Abandonar()
        {
            Dinero = 0;
            Objetos.Clear();
            Oferta = null;
            Resultado = "abandono";
        }

        /// <summary>En la progresión: vuelve a casa conservando lo ganado.</summary>
        public void VolverACasa()
        {
            if (Pendiente != "progresion") throw new InvalidOperationException("El nodo actual no es la progresión");
            Pendiente = null;
            Resultado = "vuelta";
        }

        /// <summary>Cierra el resultado del evento (los efectos ya se aplicaron al elegir). Si el evento dio un combate, empieza ahora.</summary>
        public void CerrarResultadoEvento()
        {
            ResultadoEvento = null;
            if (Actual.Tipo == "evento" && Actual.Enemigos.Count > 0) Pendiente = "combate";
        }
    }
}
