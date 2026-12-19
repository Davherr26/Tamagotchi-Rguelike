// Tres ranuras de partida, como en la web (src/core/guardado). Cada una guarda su casa, su expedición en
// curso y unos datos para la lista (creada, último guardado, tiempo jugado). Todo se guarda como texto JSON
// en un almacén de claves: PlayerPrefs en el juego, memoria en las pruebas.
using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json;

namespace Juego
{
    public interface IAlmacen
    {
        string Leer(string clave);
        void Escribir(string clave, string valor);
        void Borrar(string clave);
    }

    /// <summary>Almacén en memoria, para las pruebas.</summary>
    public class AlmacenMemoria : IAlmacen
    {
        public readonly Dictionary<string, string> Datos = new();
        public string Leer(string clave) => Datos.TryGetValue(clave, out var v) ? v : null;
        public void Escribir(string clave, string valor) => Datos[clave] = valor;
        public void Borrar(string clave) => Datos.Remove(clave);
    }

    public class ResumenRanura
    {
        /// <summary>"vacia", "danada" u "ok".</summary>
        public string Estado;
        public string Mascota, Zona;
        public int Expediciones;
        public bool EnExpedicion;
        public double TiempoJugado, UltimoGuardado;
    }

    public class Ranuras
    {
        public const int NUM = 3;
        static readonly string[] PARTES = { "casa", "expedicion", "meta" };
        static readonly JsonSerializerSettings json = new() { NullValueHandling = NullValueHandling.Ignore };

        class Meta
        {
            public int Version = 1;
            public double Creada, UltimoGuardado, TiempoJugado;
        }

        readonly IAlmacen almacen;
        public int? Activa { get; private set; }

        public Ranuras(IAlmacen almacen) { this.almacen = almacen; }

        static double Ahora => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        static string Clave(int n, string parte) => $"r{n}.{parte}";
        string ClaveActiva(string parte) => Clave(Activa ?? throw new InvalidOperationException("No hay ninguna ranura activa"), parte);

        static T Parsear<T>(string texto) where T : class
        {
            try { return texto == null ? null : JsonConvert.DeserializeObject<T>(texto, json); }
            catch (JsonException) { return null; }
        }

        public void Usar(int n)
        {
            Activa = n;
            almacen.Escribir("ultimaRanura", n.ToString());
        }

        public void Soltar() => Activa = null;

        /// <summary>Última ranura usada, si sigue existiendo.</summary>
        public int? Ultima() =>
            int.TryParse(almacen.Leer("ultimaRanura"), out var n) && n >= 1 && n <= NUM && almacen.Leer(Clave(n, "casa")) != null ? n : null;

        Meta LeerMeta(int n) => Parsear<Meta>(almacen.Leer(Clave(n, "meta")));

        /// <summary>Apunta el último guardado de la ranura activa.</summary>
        void Tocar(double ahora)
        {
            var meta = LeerMeta(Activa.Value) ?? new Meta { Creada = ahora };
            meta.UltimoGuardado = ahora;
            almacen.Escribir(ClaveActiva("meta"), JsonConvert.SerializeObject(meta));
        }

        /// <summary>Suma tiempo jugado a la ranura activa.</summary>
        public void SumarTiempo(double ms)
        {
            if (Activa == null) return;
            var meta = LeerMeta(Activa.Value);
            if (meta == null) return;
            meta.TiempoJugado += ms;
            almacen.Escribir(ClaveActiva("meta"), JsonConvert.SerializeObject(meta));
        }

        public void Borrar(int n)
        {
            foreach (var p in PARTES) almacen.Borrar(Clave(n, p));
            if (almacen.Leer("ultimaRanura") == n.ToString()) almacen.Borrar("ultimaRanura");
            if (Activa == n) Activa = null;
        }

        /// <summary>Deja la ranura vacía, activa y lista para una partida nueva.</summary>
        public void Crear(int n, double? ahora = null)
        {
            Borrar(n);
            Usar(n);
            double t = ahora ?? Ahora;
            almacen.Escribir(Clave(n, "meta"), JsonConvert.SerializeObject(new Meta { Creada = t, UltimoGuardado = t }));
        }

        /// <summary>Lo que se ve en la lista de ranuras. Una parte que no se puede leer marca la ranura como dañada.</summary>
        public ResumenRanura Resumen(GameData data, int n)
        {
            if (PARTES.All(p => almacen.Leer(Clave(n, p)) == null)) return new ResumenRanura { Estado = "vacia" };
            var casa = DesdeTextoCasa(data, almacen.Leer(Clave(n, "casa")));
            var meta = LeerMeta(n);
            var textoExp = almacen.Leer(Clave(n, "expedicion"));
            var exp = textoExp == null ? null : DesdeTextoExpedicion(data, textoExp);
            if (casa == null || meta == null || (textoExp != null && exp == null)) return new ResumenRanura { Estado = "danada" };
            return new ResumenRanura
            {
                Estado = "ok", Mascota = casa.MascotaActiva, Expediciones = casa.Expediciones,
                Zona = exp?.Ruta ?? casa.ZonaMax, EnExpedicion = exp != null && exp.Resultado == null,
                TiempoJugado = meta.TiempoJugado, UltimoGuardado = meta.UltimoGuardado,
            };
        }

        // ---------- Casa ----------

        public void GuardarCasa(Casa casa, double? ahora = null)
        {
            almacen.Escribir(ClaveActiva("casa"), JsonConvert.SerializeObject(casa, json));
            Tocar(ahora ?? Ahora);
        }

        /// <summary>Casa de la ranura activa; null si no hay o está dañada.</summary>
        public Casa LeerCasa(GameData data) => DesdeTextoCasa(data, almacen.Leer(ClaveActiva("casa")));

        /// <summary>
        /// Si /data cambió, se descarta solo lo que ya no existe (un mazo con cartas borradas vuelve al original),
        /// nunca el dinero. Como en desdeGuardadoCasa de la web.
        /// </summary>
        static Casa DesdeTextoCasa(GameData data, string texto)
        {
            var casa = Parsear<Casa>(texto);
            if (casa?.Desbloqueadas == null || casa.Cuidados == null || casa.Mazos == null || casa.Objetos == null) return null;
            bool Existe(string id) => data.Mascotas.Any(m => m.Id == id);
            casa.Desbloqueadas = casa.Desbloqueadas.Where(Existe).ToList();
            if (casa.Desbloqueadas.Count == 0) return null;
            if (!casa.Desbloqueadas.Contains(casa.MascotaActiva)) casa.MascotaActiva = casa.Desbloqueadas[0];
            foreach (var id in casa.Mazos.Keys.ToList())
                if (!Existe(id) || !casa.Mazos[id].All(e => data.Cartas.Any(c => c.Id == e.Carta))) casa.Mazos.Remove(id);
            foreach (var id in casa.Cuidados.Keys.ToList())
                if (!casa.Desbloqueadas.Contains(id)) casa.Cuidados.Remove(id);
            int maxHerido = data.Cuidados.Condiciones.First(x => x.Id == "herido").MaxNiveles;
            foreach (var id in casa.Desbloqueadas)
            {
                if (!casa.Cuidados.TryGetValue(id, out var c)) casa.Cuidados[id] = c = Cuidado.Inicial(data, id, Ahora);
                c.Vida = Math.Min(c.Vida, data.Mascotas.First(m => m.Id == id).Atributos.VidaMaxima);
                c.Herido = Math.Min(c.Herido, maxHerido);
            }
            if (casa.ZonaMax != null && !data.Recorridos.Any(r => r.Id == casa.ZonaMax)) casa.ZonaMax = null;
            casa.Objetos = casa.Objetos.Where(id => data.Objetos.Any(o => o.Id == id)).ToList();
            return casa;
        }

        // ---------- Expedición ----------

        /// <summary>Una expedición terminada también se guarda: la borra la casa al cobrarla (TerminarExpedicion).</summary>
        public void GuardarExpedicion(Expedicion exp, double? ahora = null)
        {
            almacen.Escribir(ClaveActiva("expedicion"), JsonConvert.SerializeObject(exp, json));
            Tocar(ahora ?? Ahora);
        }

        public Expedicion LeerExpedicion(GameData data) => DesdeTextoExpedicion(data, almacen.Leer(ClaveActiva("expedicion")));

        public void BorrarExpedicion() => almacen.Borrar(ClaveActiva("expedicion"));

        /// <summary>Null si el guardado está roto o ya no encaja con /data.</summary>
        static Expedicion DesdeTextoExpedicion(GameData data, string texto)
        {
            var exp = Parsear<Expedicion>(texto);
            if (exp?.Mapa == null || exp.Camino == null || exp.Mazo == null || exp.Condiciones == null || exp.RngCombate == null) return null;
            if (!data.Recorridos.Any(r => r.Id == exp.Ruta) || !data.Mascotas.Any(m => m.Id == exp.Mascota)) return null;
            var ids = new HashSet<string>(exp.Mapa.Select(n => n.Id));
            bool CartaExiste(string id) => data.Cartas.Any(c => c.Id == id);
            if (!ids.Contains(exp.Posicion) || !exp.Camino.All(ids.Contains)) return null;
            bool ObjetosExisten(List<string> l) => l == null || l.All(id => data.Objetos.Any(o => o.Id == id));
            exp.Llevados ??= new List<string>(); // guardados de antes del hito 9
            if (!exp.Mazo.All(e => CartaExiste(e.Carta)) || !ObjetosExisten(exp.Objetos) || !ObjetosExisten(exp.Llevados)
                || !ObjetosExisten(exp.Oferta) || !ObjetosExisten(exp.Tienda)) return null;
            if (!exp.Condiciones.Keys.All(id => data.Cuidados.Condiciones.Any(c => c.Id == id))) return null;
            var c = exp.CombateEnCurso;
            if (c != null)
            {
                if (exp.Pendiente != "combate" || c.Mascota != exp.Mascota) return null;
                bool Existe(Combatiente x) =>
                    x.Invocador != null ? data.Invocaciones.Any(d => d.Id == x.DefId)
                    : x.Bando == "mascota" ? data.Mascotas.Any(d => d.Id == x.DefId) : data.Enemigos.Any(d => d.Id == x.DefId);
                if (!c.Combatientes.All(Existe) || !c.Mazo.Robo.Concat(c.Mazo.Mano).Concat(c.Mazo.Agotadas).All(CartaExiste)) return null;
            }
            return exp;
        }

        /// <summary>
        /// Cierra una expedición terminada sin duplicar ni perder nada si el juego se cierra a mitad:
        /// 1) se guarda la expedición con su resultado, 2) se cobra en la casa y se guarda, 3) se borra la expedición.
        /// Repetirlo tras un cierre no cobra dos veces (la casa apunta la semilla cobrada).
        /// </summary>
        public void TerminarExpedicion(Expedicion exp, Casa casa, GameData data)
        {
            GuardarExpedicion(exp);
            casa.CobrarExpedicion(data, exp);
            GuardarCasa(casa);
            BorrarExpedicion();
        }
    }
}
