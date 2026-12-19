// Motor de combate: lógica pura, sin gráficos. Traducción directa de src/core/combat/combat.ts.
// Cada acción devuelve la lista de eventos ocurridos; la escena solo los anima.
// Debe dar exactamente lo mismo que la versión web: lo comprueban las pruebas de paridad.
using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json;

namespace Juego
{
    public class Combatiente
    {
        public string Id, DefId, Bando;
        public int Salud, VidaMaxima;
        /// <summary>Se llena al empezar el combate y no se recupera por turno.</summary>
        public int Concentracion, ConcentracionMax;
        public double Dano;
        public int Velocidad, ArmaduraBase;
        /// <summary>Armadura ganada con cartas; baja a la mitad al inicio de cada turno propio.</summary>
        public int Armadura;
        public double ReduccionPasiva;
        /// <summary>Acumulaciones (o turnos, o cargas) por estado. El orden importa: es el de aplicación.</summary>
        public Dictionary<string, int> Estados = new();
        /// <summary>Turnos que le quedan a cada estado de duración fija.</summary>
        public Dictionary<string, int> Duraciones = new();
        /// <summary>Pasivas de una vez por combate ya activadas.</summary>
        public List<string> PasivasUsadas = new();
        /// <summary>Estado → turnos propios que le quedan de inmunidad.</summary>
        public Dictionary<string, int> Inmunidades = new();
        public bool? Campeon;
        /// <summary>Carta → veces jugada en este combate.</summary>
        public Dictionary<string, int> Usos = new();
        /// <summary>Solo en invocaciones: id de quien la invocó. Juega su única carta y no cuenta para ganar.</summary>
        public string Invocador;

        /// <summary>N del estado (0 si no lo tiene).</summary>
        public int N(string estado) => Estados.TryGetValue(estado, out var n) ? n : 0;

        public Combatiente Clonar()
        {
            var c = (Combatiente)MemberwiseClone();
            c.Estados = new(Estados);
            c.Duraciones = new(Duraciones);
            c.PasivasUsadas = new(PasivasUsadas);
            c.Inmunidades = new(Inmunidades);
            c.Usos = new(Usos);
            return c;
        }

        public static Combatiente Crear(string id, string defId, Atributos a, string bando, Dictionary<string, int> estadosIniciales) => new()
        {
            Id = id, DefId = defId, Bando = bando,
            Salud = a.VidaMaxima, VidaMaxima = a.VidaMaxima,
            Concentracion = a.Concentracion, ConcentracionMax = a.Concentracion,
            Dano = a.Dano, Velocidad = a.Velocidad, ArmaduraBase = a.Armadura, ReduccionPasiva = a.ReduccionDano,
            Estados = new(estadosIniciales),
        };
    }

    public class OpcionesCombate
    {
        public string Mascota;
        public List<string> Enemigos = new();
        /// <summary>Mazo con el que juega la mascota; por defecto, su mazo original.</summary>
        public List<EntradaMazo> Mazo;
        /// <summary>Enemigos campeones: más vida y daño (data/balance.json → campeon).</summary>
        public bool Campeones;
        /// <summary>Vida con la que llega la mascota. Por defecto, la máxima.</summary>
        public int? SaludMascota;
        /// <summary>Vida máxima de la mascota en esta expedición. Por defecto, la de sus atributos.</summary>
        public int? VidaMaximaMascota;
        /// <summary>Condiciones de expedición (data/cuidados.json) → nivel.</summary>
        public Dictionary<string, int> Condiciones = new();
        /// <summary>Estados con los que empieza la mascota (por ejemplo, de un evento del mapa).</summary>
        public Dictionary<string, int> EstadosMascota = new();
        /// <summary>Objetos que lleva la mascota: suman sus cartas al mazo y aplican su pasiva al empezar.</summary>
        public List<string> Objetos = new();
        public Rng Rng;
    }

    /// <summary>Todo lo que hace falta para seguir un combate exactamente donde se dejó (el azar va aparte).</summary>
    public class CombateGuardado
    {
        public string Mascota;
        public List<Combatiente> Combatientes;
        public Mazo Mazo;
        public int TamanoMano, Ronda, Turno, AccionesTurno;
        public List<string> Orden;
        public string Resultado;
        public bool CambioManoUsado, BloqueaNegativo;
    }

    public class Combate
    {
        public const int LIMITE_ACCIONES_TURNO = 30;

        /// <summary>Estado que impide jugar cada tipo de carta.</summary>
        public static readonly Dictionary<string, string> BLOQUEO = new() { ["ataque"] = "intimidado", ["magia"] = "confundido", ["objeto"] = "enredado" };
        /// <summary>Estados que, al aplicarse, quitan otros y dan inmunidad a ellos mientras duran.</summary>
        static readonly (string activo, string[] anulados)[] ANULA = { ("mojado", new[] { "quemado" }), ("enfurecido", new[] { "asustado", "intimidado" }) };
        /// <summary>Estados que cambian N de vida al inicio de su turno (−1 quita, +1 cura).</summary>
        static readonly Dictionary<string, int> VIDA_POR_TURNO = new() { ["envenenado"] = -1, ["quemado"] = -1, ["regenerando"] = 1 };

        public List<Combatiente> Combatientes = new();
        public Mazo Mazo;
        public int TamanoMano;
        public int Ronda;
        public List<string> Orden = new();
        public int Turno;
        /// <summary>"victoria", "derrota" o null mientras sigue.</summary>
        public string Resultado;
        int accionesTurno;
        /// <summary>Ya cambió la mano este turno.</summary>
        public bool CambioManoUsado;
        List<Evento> eventos = new();
        GameData data;
        Rng rng;
        Mascota defMascota;
        /// <summary>Saludable: el próximo estado negativo de la mascota no se aplica.</summary>
        bool bloqueaNegativo;

        Combate() { }

        Combate(GameData data, Rng rng, OpcionesCombate opts)
        {
            this.data = data;
            this.rng = rng;
            defMascota = data.Mascotas.FirstOrDefault(x => x.Id == opts.Mascota) ?? throw new InvalidOperationException($"La mascota \"{opts.Mascota}\" no existe");
            var m = Juego.Combatiente.Crear("mascota", defMascota.Id, defMascota.Atributos, "mascota", new());
            var conds = opts.Condiciones ?? new();
            var defConds = conds.Keys.Select(id => data.Cuidados.Condiciones.First(c => c.Id == id)).ToList();
            if (opts.VidaMaximaMascota is int vm && vm != 0) m.Salud = m.VidaMaxima = vm;
            m.Concentracion = m.ConcentracionMax = Math.Max(0, Danio.Redondear(m.ConcentracionMax * (1 + data.SumaCondiciones(conds, "concentracionMax") / 100)));
            bloqueaNegativo = defConds.Any(c => c.BloqueaPrimerNegativo);
            if (opts.SaludMascota is int s) m.Salud = Math.Min(m.VidaMaxima, s);
            Combatientes.Add(m);
            var felino = Pasiva(m, "felino");
            if (felino != null)
            {
                // La Esquiva no se acumula: como mucho 1.
                if (m.ConcentracionMax >= felino.EsquivaCada) m.Estados["esquiva"] = 1;
                m.Velocidad += m.ConcentracionMax / felino.VelocidadCada;
                eventos.Add(new Evento { Tipo = "pasiva", Id = m.Id, Pasiva = "felino" });
            }
            foreach (var kv in opts.EstadosMascota ?? new()) PonerEstado(m, kv.Key, kv.Value);
            foreach (var c in defConds)
            {
                foreach (var kv in c.EstadosAlInicio) PonerEstado(m, kv.Key, kv.Value);
                if (c.EstadoAleatorioAlInicio.Count > 0)
                {
                    var e = c.EstadoAleatorioAlInicio[rng.Int(0, c.EstadoAleatorioAlInicio.Count - 1)];
                    PonerEstado(m, e.Estado, e.Cantidad);
                }
            }
            for (int i = 0; i < opts.Enemigos.Count; i++)
            {
                var defId = opts.Enemigos[i];
                var enemigo = data.Enemigos.FirstOrDefault(x => x.Id == defId) ?? throw new InvalidOperationException($"El enemigo \"{defId}\" no existe");
                var c = Juego.Combatiente.Crear($"{defId}_{i}", enemigo.Id, enemigo.Atributos, "enemigo", enemigo.EstadosIniciales);
                if (opts.Campeones)
                {
                    c.Salud = c.VidaMaxima = Danio.Redondear(c.VidaMaxima * (1 + data.Balance.Campeon.Vida / 100));
                    c.Dano *= 1 + data.Balance.Campeon.Dano / 100;
                    c.Campeon = true;
                }
                Combatientes.Add(c);
            }
            foreach (var c in Combatientes)
                foreach (var id in c.Estados.Keys)
                    if (DefEstado(id).Duracion == "fija") c.Duraciones[id] = data.Balance.Estados[id].Turnos.Value;
            var objetos = (opts.Objetos ?? new()).Select(data.Objeto).ToList();
            Mazo = Mazo.Crear((opts.Mazo ?? defMascota.Mazo).Concat(objetos.SelectMany(o => o.Cartas)).SelectMany(e => Enumerable.Repeat(e.Carta, e.Copias)), rng);
            TamanoMano = data.Balance.CartasEnMano;
            // Pasiva de cada objeto: sus efectos, como una carta de Objeto que la mascota juega gratis al empezar.
            foreach (var o in objetos.Where(o => o.AlInicioCombate.Count > 0))
            {
                var carta = new Carta { Id = o.Id, Tipo = "objeto", Objetivo = "propio", Efectos = o.AlInicioCombate };
                eventos.Add(new Evento { Tipo = "objeto", Id = m.Id, Carta = o.Id });
                foreach (var ef in o.AlInicioCombate)
                    AplicarEfecto(m, carta, ef, ef.Objetivo == "enemigo" ? Combatientes.Where(c => c.Bando == "enemigo").ToList() : new List<Combatiente> { m });
            }
        }

        static readonly JsonSerializerSettings jsonGuardado = new() { NullValueHandling = NullValueHandling.Ignore };

        static T CopiaProfunda<T>(T x) => JsonConvert.DeserializeObject<T>(JsonConvert.SerializeObject(x, jsonGuardado), jsonGuardado);

        /// <summary>Foto del combate para guardarlo. El generador de azar se guarda con la expedición (es el mismo).</summary>
        public CombateGuardado AGuardado() => CopiaProfunda(new CombateGuardado
        {
            Mascota = defMascota.Id, Combatientes = Combatientes, Mazo = Mazo, TamanoMano = TamanoMano, Ronda = Ronda,
            Orden = Orden, Turno = Turno, Resultado = Resultado, AccionesTurno = accionesTurno,
            CambioManoUsado = CambioManoUsado, BloqueaNegativo = bloqueaNegativo,
        });

        /// <summary>Sigue un combate guardado con el generador de azar en el estado en que se guardó.</summary>
        public static Combate Restaurar(GameData data, CombateGuardado guardado, Rng rng)
        {
            var g = CopiaProfunda(guardado);
            return new Combate
            {
                data = data, rng = rng,
                defMascota = data.Mascotas.FirstOrDefault(x => x.Id == g.Mascota) ?? throw new InvalidOperationException($"La mascota \"{g.Mascota}\" no existe"),
                Combatientes = g.Combatientes, Mazo = g.Mazo, TamanoMano = g.TamanoMano, Ronda = g.Ronda, Orden = g.Orden,
                Turno = g.Turno, Resultado = g.Resultado, accionesTurno = g.AccionesTurno,
                CambioManoUsado = g.CambioManoUsado, bloqueaNegativo = g.BloqueaNegativo,
            };
        }

        /// <summary>Empieza el combate y avanza hasta el primer turno de la mascota.</summary>
        public static (Combate combate, List<Evento> eventos) Iniciar(GameData data, OpcionesCombate opts)
        {
            var combate = new Combate(data, opts.Rng, opts);
            combate.NuevaRonda();
            return (combate, combate.SacarEventos());
        }

        /// <summary>Estado del azar del combate, para guardarlo junto con AGuardado().</summary>
        public uint RngEstado => rng.State;
        public Combatiente Mascota => Combatientes[0];
        public Combatiente Actor => Combatiente(Orden[Turno]);
        public Combatiente Combatiente(string id) => Combatientes.FirstOrDefault(c => c.Id == id);

        /// <summary>Juega una carta de la mano. Una carta de Ataque termina el turno.</summary>
        public List<Evento> JugarCarta(int indiceMano, string objetivoId = null)
        {
            if (Resultado != null || Actor != Mascota) throw new InvalidOperationException("No es el turno de la mascota");
            if (indiceMano < 0 || indiceMano >= Mazo.Mano.Count) throw new InvalidOperationException($"No hay carta en la posición {indiceMano}");
            var carta = data.Carta(Mazo.Mano[indiceMano]);
            if (Mascota.N(BLOQUEO[carta.Tipo]) != 0) throw new InvalidOperationException($"Está {BLOQUEO[carta.Tipo]}: no puede jugar esa carta");
            if (Coste(Mascota, carta) > Mascota.Concentracion) throw new InvalidOperationException("No hay concentración suficiente");
            if (InvocacionLlena(Mascota, carta)) throw new InvalidOperationException("Ya tienes el máximo de invocaciones");
            var objetivo = objetivoId != null ? Combatiente(objetivoId) : null;
            if (carta.Objetivo == "enemigo" && (objetivo == null || objetivo.Bando != "enemigo" || objetivo.Salud <= 0))
                throw new InvalidOperationException("La carta necesita un enemigo vivo como objetivo");

            Mazo.SacarDeMano(indiceMano, carta.Etiquetas.Contains("agotar"));
            EjecutarCarta(Mascota, carta, objetivo);
            if (carta.Tipo == "magia") Hurto();

            if (++accionesTurno == LIMITE_ACCIONES_TURNO + 1) eventos.Add(new Evento { Tipo = "avisoBucle", Acciones = accionesTurno });
            ComprobarFin();
            if (carta.Tipo == "ataque" && Resultado == null) PasarTurno();
            return SacarEventos();
        }

        /// <summary>Una vez por turno, gratis: toda la mano vuelve al fondo del mazo y roba una carta menos.</summary>
        public List<Evento> CambiarMano()
        {
            if (Resultado != null || Actor != Mascota) throw new InvalidOperationException("No es el turno de la mascota");
            if (CambioManoUsado) throw new InvalidOperationException("Ya cambiaste la mano este turno");
            CambioManoUsado = true;
            var devueltas = new List<string>(Mazo.Mano);
            Mazo.Mano.Clear();
            Mazo.Robo.AddRange(devueltas);
            eventos.Add(new Evento { Tipo = "cambioMano", Devueltas = devueltas });
            eventos.Add(new Evento { Tipo = "robo", Cartas = Mazo.RobarHasta(TamanoMano - 1) });
            return SacarEventos();
        }

        /// <summary>Termina el turno de la mascota; los enemigos actúan hasta que vuelva a tocarle.</summary>
        public List<Evento> TerminarTurno()
        {
            if (Resultado != null || Actor != Mascota) throw new InvalidOperationException("No es el turno de la mascota");
            PasarTurno();
            return SacarEventos();
        }

        /// <summary>Invocaciones vivas de un bando.</summary>
        public List<Combatiente> Invocaciones(string bando) => Combatientes.Where(c => c.Invocador != null && c.Bando == bando && c.Salud > 0).ToList();

        /// <summary>Una carta que invoca no se puede jugar si su bando ya tiene el máximo de invocaciones vivas.</summary>
        public bool InvocacionLlena(Combatiente c, Carta k)
        {
            int activas = Invocaciones(c.Bando).Count;
            return k.Efectos.Any(ef => ef.Tipo == "invocar" && activas >= Math.Min(data.Balance.MaxInvocaciones, ef.MaxActivas ?? int.MaxValue));
        }
        public bool InvocacionLlena(Combatiente c, string carta) => InvocacionLlena(c, data.Carta(carta));

        /// <summary>Concentración que le cuesta la carta (Concentrado deja la próxima Magia en 0).</summary>
        public int Coste(Combatiente c, Carta k) => k.Tipo == "magia" && c.N("concentrado") != 0 ? 0 : k.Coste;
        public int Coste(Combatiente c, string carta) => Coste(c, data.Carta(carta));

        /// <summary>Velocidad con los estados (decide el orden desde la ronda siguiente).</summary>
        public double Velocidad(Combatiente c)
        {
            var frenesi = Pasiva(c, "frenesi");
            int extra = frenesi != null ? Math.Min(frenesi.Maximo, Math.Max(0, Ronda - 1) * frenesi.VelocidadPorTurno) : 0;
            return c.Velocidad + extra + Suma(c, "velocidad") - c.N("embarrado");
        }

        /// <summary>Suma de un modificador de balance.estados entre todos los estados de la criatura.</summary>
        double Suma(Combatiente c, string campo)
        {
            double total = 0;
            foreach (var id in c.Estados.Keys)
                total += data.Balance.Estados.TryGetValue(id, out var b) ? b.Campo(campo) ?? 0 : 0;
            return total;
        }

        EfectoPasiva Pasiva(Combatiente c, string tipo)
        {
            if (c.Invocador != null) return null;
            var pasivas = c.Bando == "mascota" ? defMascota.Pasivas : data.Enemigos.First(e => e.Id == c.DefId).Pasivas;
            return pasivas.FirstOrDefault(p => p.Efecto?.Tipo == tipo)?.Efecto;
        }

        EstadoDef DefEstado(string id) => data.Estado(id);

        List<Evento> SacarEventos()
        {
            var e = eventos;
            eventos = new();
            return e;
        }

        void NuevaRonda()
        {
            Ronda++;
            var vivos = Combatientes.Where(c => c.Salud > 0).Select(c => (c.Id, Velocidad(c))).ToList();
            var (orden, tiradas) = OrdenTurnos.Ordenar(vivos, rng);
            Orden = orden;
            Turno = 0;
            eventos.Add(new Evento { Tipo = "ronda", Ronda = Ronda, Orden = new(orden), Tiradas = tiradas });
            EmpezarTurno();
        }

        void PasarTurno()
        {
            FinDeTurno(Actor);
            SiguienteTurno();
        }

        void SiguienteTurno()
        {
            if (Resultado != null) return;
            Turno++;
            if (Turno >= Orden.Count) NuevaRonda();
            else EmpezarTurno();
        }

        void EmpezarTurno()
        {
            var actor = Actor;
            if (actor.Salud <= 0) { SiguienteTurno(); return; }
            eventos.Add(new Evento { Tipo = "turno", Id = actor.Id });
            actor.Armadura /= 2;
            InicioDeTurno(actor);
            ComprobarFin();
            if (Resultado != null) return;
            if (actor.Salud <= 0) { SiguienteTurno(); return; }
            if (actor.N("aturdido") != 0)
            {
                eventos.Add(new Evento { Tipo = "aturdido", Id = actor.Id });
                PasarTurno();
                return;
            }
            if (actor == Mascota)
            {
                accionesTurno = 0;
                CambioManoUsado = false;
                eventos.Add(new Evento { Tipo = "robo", Cartas = Mazo.RobarHasta(TamanoMano) });
            }
            else
            {
                TurnoIA(actor);
                ComprobarFin();
                if (Resultado == null) PasarTurno();
            }
        }

        /// <summary>Daño y curación por turno de los estados; los de duración "alInicio" bajan aquí.</summary>
        void InicioDeTurno(Combatiente c)
        {
            foreach (var id in c.Estados.Keys.ToList())
            {
                if (c.Salud <= 0) return;
                if (!c.Estados.ContainsKey(id)) continue; // lo quitó un estado anterior de la lista
                int n = c.Estados[id];
                if (VIDA_POR_TURNO.TryGetValue(id, out var signo))
                {
                    if (signo == 1) Curar(c, n);
                    else RecibirDano(c, n, c.Id, id);
                }
                int? perdida = data.Balance.Estados.TryGetValue(id, out var b) ? b.PerdidaPorTurno : null;
                if (perdida is int p && p != 0) RecibirDano(c, p, c.Id, id);
                if (DefEstado(id).Duracion == "alInicio") Bajar(c, id, 1, true);
            }
        }

        /// <summary>Al final del turno propio bajan las duraciones; los que bloquean cartas dan inmunidad al terminarse.</summary>
        void FinDeTurno(Combatiente c)
        {
            foreach (var estado in c.Inmunidades.Keys.ToList())
                if (--c.Inmunidades[estado] <= 0) c.Inmunidades.Remove(estado);
            foreach (var id in c.Estados.Keys.ToList())
            {
                if (!c.Estados.ContainsKey(id)) continue;
                var duracion = DefEstado(id).Duracion;
                if (duracion == "turnos") Bajar(c, id, 1, true);
                else if (duracion == "fija" && --c.Duraciones[id] <= 0) Bajar(c, id, c.Estados[id], false);
            }
        }

        /// <summary>Baja N un estado; al llegar a 0 lo quita (y, si toca, da inmunidad).</summary>
        void Bajar(Combatiente c, string id, int n, bool inmunidad)
        {
            int quitadas = Math.Min(n, c.N(id));
            c.Estados[id] = c.N(id) - quitadas;
            eventos.Add(new Evento { Tipo = "estado", Id = c.Id, Estado = id, Cantidad = -quitadas });
            if (c.Estados[id] > 0) return;
            QuitarEstado(c, id);
            c.Duraciones.Remove(id);
            if (inmunidad && data.Balance.InmunidadTrasEstado.TryGetValue(id, out var rondas)) c.Inmunidades[id] = rondas;
        }

        /// <summary>
        /// Quita un estado conservando el orden de los demás. Un Dictionary de C# reutiliza los huecos al quitar,
        /// y entonces el siguiente estado no quedaría al final como en la versión web.
        /// </summary>
        static void QuitarEstado(Combatiente c, string id)
        {
            var resto = c.Estados.Where(kv => kv.Key != id).ToList();
            c.Estados = new Dictionary<string, int>();
            foreach (var kv in resto) c.Estados[kv.Key] = kv.Value;
        }

        bool InmuneA(Combatiente c, string estado) =>
            c.Inmunidades.TryGetValue(estado, out var n) && n != 0 || ANULA.Any(a => c.N(a.activo) != 0 && a.anulados.Contains(estado));

        void PonerEstado(Combatiente c, string estado, int cantidad)
        {
            if (c.Salud <= 0) return;
            if (InmuneA(c, estado))
            {
                eventos.Add(new Evento { Tipo = "inmune", Id = c.Id, Estado = estado });
                return;
            }
            var def = DefEstado(estado);
            if (c == Mascota && def.Tipo == "negativo" && bloqueaNegativo)
            {
                bloqueaNegativo = false;
                eventos.Add(new Evento { Tipo = "inmune", Id = c.Id, Estado = estado });
                return;
            }
            int tenia = c.N(estado);
            if (tenia != 0 && def.Reaplicar == "nada") return;
            c.Estados[estado] = tenia != 0 && def.Reaplicar == "reinicia" ? cantidad : tenia + cantidad;
            if (def.Duracion == "fija" && (tenia == 0 || def.Reaplicar != "suma")) c.Duraciones[estado] = data.Balance.Estados[estado].Turnos.Value;
            eventos.Add(new Evento { Tipo = "estado", Id = c.Id, Estado = estado, Cantidad = cantidad });
            foreach (var a in ANULA)
                if (a.activo == estado)
                    foreach (var anulado in a.anulados)
                        if (c.N(anulado) != 0) Bajar(c, anulado, c.N(anulado), false);
        }

        /// <summary>Daño ya calculado (o de un estado, que ignora la armadura). Haciéndose el muerto lo anula.</summary>
        void RecibirDano(Combatiente c, int cantidad, string origen, string estado = null)
        {
            if (cantidad <= 0 || c.Salud <= 0) return;
            if (c.N("haciendose_el_muerto") != 0)
            {
                Bajar(c, "haciendose_el_muerto", 1, false);
                eventos.Add(new Evento { Tipo = "anulado", Id = c.Id });
                return;
            }
            c.Salud = Math.Max(0, c.Salud - cantidad);
            eventos.Add(new Evento { Tipo = "dano", Origen = origen, Objetivo = c.Id, Cantidad = cantidad, Estado = estado });
            if (c.Salud == 0)
            {
                eventos.Add(new Evento { Tipo = "muerte", Id = c.Id });
                return;
            }
            var muerto = Pasiva(c, "hacerseElMuerto");
            if (muerto != null && !c.PasivasUsadas.Contains("hacerseElMuerto") && c.Salud < c.VidaMaxima * muerto.VidaMenorQue / 100)
            {
                c.PasivasUsadas.Add("hacerseElMuerto");
                Mazo.Mano.Add(muerto.Carta);
                eventos.Add(new Evento { Tipo = "pasiva", Id = c.Id, Pasiva = "hacerseElMuerto" });
                eventos.Add(new Evento { Tipo = "robo", Cartas = new() { muerto.Carta } });
            }
        }

        void Curar(Combatiente c, int cantidad)
        {
            int antes = c.Salud;
            c.Salud = Math.Min(c.VidaMaxima, c.Salud + Danio.Redondear(cantidad * Math.Max(0, 1 + Suma(c, "curacion") / 100)));
            eventos.Add(new Evento { Tipo = "curar", Id = c.Id, Cantidad = c.Salud - antes });
        }

        /// <summary>El enemigo (o una invocación) planea en secreto y luego juega; si un estado le bloquea una carta, pierde esa acción.</summary>
        void TurnoIA(Combatiente actor)
        {
            foreach (var (carta, objetivo) in Planear(actor))
            {
                if (Resultado != null) return;
                var bloqueo = BLOQUEO[carta.Tipo];
                if (actor.N(bloqueo) != 0)
                {
                    eventos.Add(new Evento { Tipo = "cartaPerdida", Id = actor.Id, Carta = carta.Id, Estado = bloqueo });
                    continue;
                }
                // Si el objetivo planeado murió entretanto, elige otro.
                var obj = objetivo != null && Combatiente(objetivo).Salud > 0 ? Combatiente(objetivo) : ElegirObjetivo(actor);
                EjecutarCarta(actor, carta, carta.Objetivo == "enemigo" ? obj : null);
                ComprobarFin();
            }
        }

        /// <summary>
        /// A quién ataca la IA. Una invocación ataca primero a las invocaciones rivales y luego al principal.
        /// Un enemigo principal elige al azar entre la mascota y sus invocaciones.
        /// </summary>
        Combatiente ElegirObjetivo(Combatiente actor)
        {
            var rivales = Combatientes.Where(c => c.Bando != actor.Bando && c.Salud > 0).ToList();
            var invocadas = rivales.Where(c => c.Invocador != null).ToList();
            var opciones = actor.Invocador != null ? (invocadas.Count > 0 ? invocadas : rivales) : rivales;
            return opciones.Count > 1 ? opciones[rng.Int(0, opciones.Count - 1)] : opciones.FirstOrDefault();
        }

        /// <summary>
        /// Repasa sus prioridades una y otra vez: máximo N magias y una carta de Ataque, que cierra el plan.
        /// Predice los efectos de lo ya planeado jugándolo en una copia del combate.
        /// </summary>
        List<(Carta carta, string objetivo)> Planear(Combatiente actor)
        {
            var sim = Simulacion();
            var yo = sim.Combatiente(actor.Id);
            // Una invocación solo juega su carta.
            if (actor.Invocador != null)
            {
                var cartaInv = data.Carta(data.Invocaciones.First(i => i.Id == actor.DefId).Carta);
                return sim.Coste(yo, cartaInv) <= yo.Concentracion
                    ? new() { (cartaInv, ElegirObjetivo(actor)?.Id) }
                    : new();
            }
            var def = data.Enemigos.First(e => e.Id == actor.DefId);
            var plan = new List<(Carta carta, string objetivo)>();
            int magias = 0;
            while (true)
            {
                var posibles = def.Prioridades.Where(p =>
                {
                    var k = data.Carta(p.Carta);
                    return (k.Tipo != "magia" || magias < data.Balance.MagiasPorTurnoEnemigo)
                        && sim.Coste(yo, k) <= yo.Concentracion
                        && !sim.InvocacionLlena(yo, k)
                        && p.Condiciones.All(c => sim.Cumple(yo, c, p.Carta, plan.Count(x => x.carta.Id == p.Carta)));
                }).ToList();
                if (posibles.Count == 0) return plan;
                int mejor = posibles.Min(p => p.Valor);
                var empatadas = posibles.Where(p => p.Valor == mejor).ToList();
                var carta = data.Carta(empatadas[empatadas.Count > 1 ? rng.Int(0, empatadas.Count - 1) : 0].Carta);
                var objetivo = carta.Objetivo == "enemigo" ? ElegirObjetivo(actor)?.Id : null;
                plan.Add((carta, objetivo));
                sim.EjecutarCarta(yo, carta, objetivo != null ? sim.Combatiente(objetivo) : null);
                if (carta.Tipo == "ataque") return plan;
                magias++;
            }
        }

        /// <summary>Copia del combate para predecir jugadas sin tocar el real (ni su azar).</summary>
        Combate Simulacion()
        {
            var c = (Combate)MemberwiseClone();
            c.Combatientes = Combatientes.Select(x => x.Clonar()).ToList();
            c.Mazo = Mazo.Clonar();
            c.rng = new Rng(rng.State);
            c.eventos = new();
            return c;
        }

        bool Cumple(Combatiente yo, Condicion c, string carta, int esteTurno)
        {
            switch (c.Tipo)
            {
                case "usadaEsteTurnoMenosDe": return esteTurno < c.Veces;
                case "vidaMenorQue": return yo.Salud < yo.VidaMaxima * c.Porcentaje / 100;
                case "usadaMenosDe": return (yo.Usos.TryGetValue(carta, out var u) ? u : 0) < c.Veces;
                case "jugadorSinMagiaJugable":
                    return Mazo.Mano.All(id => data.Carta(id).Tipo != "magia" || Coste(Mascota, id) > Mascota.Concentracion);
            }
            var quien = c.Objetivo == "propio" ? yo : Mascota;
            return quien.N(c.Estado) == 0 && !InmuneA(quien, c.Estado);
        }

        void EjecutarCarta(Combatiente origen, Carta carta, Combatiente objetivo)
        {
            origen.Concentracion -= Coste(origen, carta);
            if (carta.Tipo == "magia" && origen.N("concentrado") != 0) Bajar(origen, "concentrado", 1, false);
            origen.Usos[carta.Id] = (origen.Usos.TryGetValue(carta.Id, out var u) ? u : 0) + 1;
            eventos.Add(new Evento { Tipo = "carta", Id = origen.Id, Carta = carta.Id, Objetivo = objetivo?.Id });
            if (carta.Tipo == "ataque" && origen.N("sangrado") != 0) RecibirDano(origen, origen.N("sangrado"), origen.Id, "sangrado");
            if (origen.Salud <= 0) return;

            // Una carta de Ataque contra quien tiene Esquiva no le hace nada (gasta una carga).
            var rivales = Objetivos(origen, carta.Objetivo, objetivo).Where(c => c.Bando != origen.Bando).ToList();
            var esquivan = carta.Tipo == "ataque" ? rivales.Where(c => c.N("esquiva") != 0).ToList() : new List<Combatiente>();
            foreach (var c in esquivan)
            {
                // Tras esquivar, enfriamiento: no puede volver a tener Esquiva en sus turnos siguientes (balance → inmunidadTrasEstado).
                Bajar(c, "esquiva", 1, true);
                eventos.Add(new Evento { Tipo = "esquiva", Id = c.Id, Carta = carta.Id });
                var vuelo = Pasiva(c, "vueloAlto");
                if (vuelo != null)
                {
                    c.Concentracion = Math.Min(c.ConcentracionMax, c.Concentracion + vuelo.Concentracion);
                    eventos.Add(new Evento { Tipo = "pasiva", Id = c.Id, Pasiva = "vueloAlto" });
                }
            }
            // Si todos los rivales esquivan, la carta se anula entera, también lo que da a quien la juega (salvo "aunqueEsquive").
            bool anulada = esquivan.Count > 0 && esquivan.Count == rivales.Count;
            foreach (var ef in carta.Efectos)
            {
                if (anulada && !ef.AunqueEsquive) continue;
                var objetivos = ef.Objetivo == "propio"
                    ? new List<Combatiente> { origen }
                    : Objetivos(origen, carta.Objetivo, objetivo).Where(c => !esquivan.Contains(c)).ToList();
                AplicarEfecto(origen, carta, ef, objetivos);
            }
            if (carta.Tipo != "ataque") return;
            foreach (var c in rivales)
                if (!esquivan.Contains(c) && c.N("espinas") != 0) RecibirDano(origen, c.N("espinas"), c.Id, "espinas");
        }

        /// <summary>% de daño extra de quien ataca: sus estados y Calentamiento (Ataques jugados antes en el combate).</summary>
        double BonusDano(Combatiente origen, Carta carta)
        {
            double pct = Suma(origen, "dano");
            var calentamiento = Pasiva(origen, "calentamiento");
            if (calentamiento != null)
            {
                int ataques = origen.Usos.Sum(kv => data.Carta(kv.Key).Tipo == "ataque" ? kv.Value : 0);
                pct += calentamiento.DanoPorAtaque * (ataques - (carta.Tipo == "ataque" ? 1 : 0));
            }
            return pct;
        }

        List<Combatiente> Objetivos(Combatiente origen, string tipo, Combatiente elegido)
        {
            if (tipo == "propio") return new() { origen };
            if (tipo == "enemigo") return elegido != null ? new() { elegido } : new();
            return Combatientes.Where(c => c.Bando != origen.Bando && c.Salud > 0).ToList();
        }

        void AplicarEfecto(Combatiente origen, Carta carta, Efecto ef, List<Combatiente> objetivos)
        {
            switch (ef.Tipo)
            {
                case "daño":
                    foreach (var obj in objetivos)
                    {
                        // Los porcentajes se suman: los de quien ataca y Vulnerable de quien recibe.
                        double pct = BonusDano(origen, carta) + Suma(obj, "recibido");
                        double armadura = (obj.ArmaduraBase + obj.Armadura) * Math.Max(0, 1 + Suma(obj, "armadura") / 100);
                        RecibirDano(obj, Danio.Recibido(
                            (ef.Cantidad + BonusColonia(origen)) * origen.Dano * Math.Max(0, 1 + pct / 100), armadura, data.Balance.ArmaduraK, obj.ReduccionPasiva), origen.Id);
                    }
                    break;
                case "armadura":
                    foreach (var obj in objetivos)
                    {
                        int cantidad = Danio.Redondear(ef.Cantidad * Math.Max(0, 1 + Suma(obj, "armaduraGanada") / 100));
                        obj.Armadura += cantidad;
                        eventos.Add(new Evento { Tipo = "armadura", Id = obj.Id, Cantidad = cantidad });
                    }
                    break;
                case "curar":
                    foreach (var obj in objetivos) Curar(obj, ef.Cantidad);
                    break;
                case "aplicarEstado":
                    {
                        var toxina = ef.Estado == "envenenado" ? Pasiva(origen, "toxina") : null;
                        if (toxina != null) eventos.Add(new Evento { Tipo = "pasiva", Id = origen.Id, Pasiva = "toxina" });
                        foreach (var obj in objetivos) PonerEstado(obj, ef.Estado, ef.Cantidad + (toxina?.EnvenenadoExtra ?? 0));
                        break;
                    }
                case "quitarConcentracion":
                    foreach (var obj in objetivos) QuitarConcentracion(obj, ef.Cantidad);
                    break;
                case "invocar":
                    for (int i = 0; i < ef.Cantidad && !InvocacionLlena(origen, carta); i++) Invocar(origen, ef.Criatura);
                    break;
                case "quitarEstado":
                    foreach (var obj in objetivos)
                    {
                        var estado = ef.Estados.FirstOrDefault(s => obj.N(s) != 0);
                        if (estado != null) Bajar(obj, estado, ef.Cantidad, false);
                    }
                    break;
                case "robar":
                    eventos.Add(new Evento { Tipo = "robo", Cartas = Mazo.RobarHasta(Mazo.Mano.Count + ef.Cantidad) });
                    break;
                case "aumentarMano":
                    TamanoMano += ef.Cantidad;
                    break;
                case "barajarMazo":
                    rng.Shuffle(Mazo.Robo);
                    break;
                case "buscarCarta":
                    Mazo.BuscarCarta(ef.Carta);
                    break;
            }
        }

        void Invocar(Combatiente origen, string criatura)
        {
            var def = data.Invocaciones.First(i => i.Id == criatura);
            var c = Juego.Combatiente.Crear($"{criatura}_{Combatientes.Count}", def.Id, def.Atributos, origen.Bando, new());
            c.Invocador = origen.Id;
            Combatientes.Add(c);
            eventos.Add(new Evento { Tipo = "invocar", Id = c.Id, Invocador = origen.Id });
        }

        void QuitarConcentracion(Combatiente c, int cantidad)
        {
            int quitada = Math.Min(c.Concentracion, cantidad);
            c.Concentracion -= quitada;
            if (quitada != 0) eventos.Add(new Evento { Tipo = "concentracion", Id = c.Id, Cantidad = -quitada });
        }

        /// <summary>Hurto: cada enemigo vivo con la pasiva le quita concentración a la mascota cuando juega una Magia.</summary>
        void Hurto()
        {
            foreach (var c in Combatientes.ToList())
            {
                var hurto = c.Salud > 0 ? Pasiva(c, "hurto") : null;
                if (hurto == null) continue;
                eventos.Add(new Evento { Tipo = "pasiva", Id = c.Id, Pasiva = "hurto" });
                QuitarConcentracion(Mascota, hurto.Concentracion);
            }
        }

        /// <summary>Colonia: daño extra por cada otro combatiente con Colonia (las invocaciones no cuentan).</summary>
        int BonusColonia(Combatiente origen)
        {
            var colonia = Pasiva(origen, "colonia");
            if (colonia == null) return 0;
            return colonia.DanoPorAliado * Combatientes.Count(c => c != origen && c.Salud > 0 && Pasiva(c, "colonia") != null);
        }

        void ComprobarFin()
        {
            if (Resultado != null) return;
            if (Mascota.Salud <= 0) Resultado = "derrota";
            // Basta con derrotar a los enemigos principales: las invocaciones no cuentan.
            else if (Combatientes.All(c => c.Bando == "mascota" || c.Invocador != null || c.Salud <= 0)) Resultado = "victoria";
            if (Resultado != null) eventos.Add(new Evento { Tipo = "fin", Resultado = Resultado });
        }
    }
}
