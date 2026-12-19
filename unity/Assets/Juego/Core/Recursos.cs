// Catálogos de arte (/arte) y sonido (/sonidos): qué archivo busca cada cosa del juego, por convención de nombres.
// Lógica pura (sin Unity) para que las pruebas revisen las carpetas igual que las usa el juego.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace Juego
{
    /// <summary>Un tipo de imagen de data/arte.json.</summary>
    public class TipoArte
    {
        public int Ancho, Alto;
        public string Apoyo, Color;
        [JsonProperty("teñir")] public bool Tenir;
        public Texto Descripcion;
    }

    /// <summary>Una cosa de /data con su imagen: /arte/Tipo/Archivo. Material: icono de respaldo si no hay imagen.</summary>
    public class ElementoArte
    {
        public string Tipo, Id, Nombre, Archivo, Material;
        public string Ruta => $"{Tipo}/{Archivo}";
    }

    /// <summary>Velocidad (cuadros por segundo) y si se repite una animación.</summary>
    public class ConfigAnimacion
    {
        public double Cps;
        public bool Bucle;
    }

    public static class CatalogoArte
    {
        public static readonly string[] Tipos = { "mascotas", "enemigos", "cartas", "objetos", "iconos", "estados", "fondos", "ui" };
        /// <summary>Tipos con animaciones en cuadros: /arte/Tipo/Id/Animacion_01.png...</summary>
        public static readonly string[] TiposAnimados = { "mascotas", "enemigos" };
        public static readonly string[] AnimCombate = { "reposo", "ataque", "magia", "golpeado", "esquiva", "derrota" };
        public static readonly string[] AnimCasa = { "feliz", "triste", "comiendo", "durmiendo", "bañándose", "jugando", "enfermo" };
        public static IEnumerable<string> Animaciones => AnimCombate.Concat(AnimCasa);

        /// <summary>"algo.png" en el JSON manda; si no, la convención Id.png.</summary>
        public static string Archivo(string id, string json) => json != null && json.EndsWith(".png") ? json : id + ".png";

        static ElementoArte E(string tipo, string id, Texto nombre, string json, bool conMaterial = false) => new()
        {
            Tipo = tipo, Id = id, Nombre = nombre?.Es ?? id, Archivo = Archivo(id, json),
            Material = conMaterial && json != null && !json.EndsWith(".png") ? json : null,
        };

        /// <summary>Todo lo de /data que tiene imagen.</summary>
        public static List<ElementoArte> Elementos(GameData d)
        {
            var l = new List<ElementoArte>();
            l.AddRange(d.Mascotas.Select(x => E("mascotas", x.Id, x.Nombre, x.Icono)));
            l.AddRange(d.Enemigos.Select(x => E("enemigos", x.Id, x.Nombre, x.Icono)));
            l.AddRange(d.Invocaciones.Select(x => E("enemigos", x.Id, x.Nombre, x.Icono)));
            l.AddRange(d.Cartas.Select(x => E("cartas", x.Id, x.Nombre, x.Icono)));
            l.AddRange(d.Objetos.Select(x => E("objetos", x.Id, x.Nombre, x.Icono)));
            l.AddRange(d.Estados.Select(x => E("estados", x.Id, x.Nombre, x.Icono, true)));
            foreach (var grupo in new[] { d.Iconos.TiposCarta, d.Iconos.Efectos, d.Iconos.Interfaz })
                l.AddRange(grupo.Select(kv => E("iconos", kv.Key, null, kv.Value, true)));
            l.AddRange(d.Nodos.Select(x => E("ui", x.Id, x.Nombre, x.Icono.Simbolo, true)));
            l.AddRange(d.Recorridos.Select(x => E("fondos", x.Id, x.Nombre, x.Icono)));
            return l;
        }

        static readonly Regex Cuadro = new(@"^(.+)_(\d{2,})\.png$");

        /// <summary>Nombre de un cuadro de animación: "ataque_03.png" → ("ataque", 3).</summary>
        public static bool EsCuadro(string archivo, out string animacion, out int numero)
        {
            var m = Cuadro.Match(archivo);
            animacion = m.Success ? m.Groups[1].Value : null;
            numero = m.Success ? int.Parse(m.Groups[2].Value) : 0;
            return m.Success;
        }

        public static string RutaCuadro(string tipo, string id, string animacion, int numero) => $"{tipo}/{id}/{animacion}_{numero:00}.png";

        /// <summary>
        /// Velocidad y bucle según /arte/animaciones.json: primero "Tipo/Id", luego "porDefecto", luego las reglas fijas
        /// (reposo y las de la casa en bucle a 8 cps; las de combate una vez a 12 cps).
        /// </summary>
        public static ConfigAnimacion Config(JObject json, string tipo, string id, string animacion)
        {
            bool casa = AnimCasa.Contains(animacion);
            var r = new ConfigAnimacion { Cps = animacion == "reposo" || casa ? 8 : 12, Bucle = animacion == "reposo" || casa };
            foreach (var seccion in new[] { "porDefecto", $"{tipo}/{id}" })
            {
                if (json?[seccion]?[animacion] is not JObject a) continue;
                if (a["cps"] != null) r.Cps = (double)a["cps"];
                if (a["bucle"] != null) r.Bucle = (bool)a["bucle"];
            }
            return r;
        }

        /// <summary>Ancho y alto de un PNG (de su cabecera), o null si no es un PNG.</summary>
        public static (int ancho, int alto)? TamanoPng(byte[] b)
        {
            byte[] firma = { 137, 80, 78, 71, 13, 10, 26, 10 };
            if (b.Length < 24 || !firma.SequenceEqual(b.Take(8))) return null;
            int Int(int i) => (b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3];
            return (Int(16), Int(20));
        }
    }

    /// <summary>/arte/animaciones.json leído (sin él, valen las reglas fijas).</summary>
    public class ArchivoAnimaciones
    {
        readonly JObject json;
        public ArchivoAnimaciones(string texto) => json = string.IsNullOrEmpty(texto) ? null : JObject.Parse(texto);
        public ConfigAnimacion Config(string tipo, string id, string animacion) => CatalogoArte.Config(json, tipo, id, animacion);
        /// <summary>Secciones que no son "porDefecto" ni "Tipo/Id" de un personaje, y animaciones con nombre desconocido.</summary>
        public IEnumerable<string> Errores(IEnumerable<string> personajes)
        {
            if (json == null) yield break;
            foreach (var p in json.Properties().Where(p => p.Name != "_nota"))
            {
                if (p.Name != "porDefecto" && !personajes.Contains(p.Name)) { yield return $"sección desconocida \"{p.Name}\""; continue; }
                foreach (var a in ((JObject)p.Value).Properties().Where(a => !CatalogoArte.Animaciones.Contains(a.Name)))
                    yield return $"{p.Name}: animación desconocida \"{a.Name}\"";
            }
        }
    }

    public static class CatalogoSonidos
    {
        public static readonly string[] Formatos = { ".wav", ".ogg", ".mp3" };
        /// <summary>Sonidos de nombre fijo por carpeta. Los de cada especie van en mascotas/Id/.</summary>
        public static readonly Dictionary<string, string[]> Fijos = new()
        {
            ["musica"] = new[] { "menu", "casa", "parque", "combate", "boss", "victoria", "derrota" },
            ["combate"] = new[] { "robar_carta", "seleccionar_carta", "jugar_ataque", "jugar_magia", "golpe", "golpe_critico", "esquiva", "armadura",
                "curacion", "aplicar_estado", "estado_dano", "derrota_enemigo", "turno_jugador", "turno_enemigo", "carta_bloqueada" },
            ["ui"] = new[] { "clic", "hover", "abrir_panel", "cerrar_panel", "error", "comprar", "monedas", "desbloqueo", "guardar" },
            ["casa"] = new[] { "comer", "dormir", "banarse", "jugar", "necesidad_baja" },
        };
        public static readonly string[] DeEspecie = { "ataque", "golpeado", "feliz", "triste", "derrota" };

        /// <summary>Mascotas, enemigos e invocaciones: cada uno con su carpeta mascotas/Id/.</summary>
        public static IEnumerable<string> Especies(GameData d) =>
            d.Mascotas.Select(x => x.Id).Concat(d.Enemigos.Select(x => x.Id)).Concat(d.Invocaciones.Select(x => x.Id)).Distinct();

        /// <summary>Todos los sonidos de convención, sin extensión: "combate/golpe", "mascotas/perro/ataque"...</summary>
        public static List<string> Esperados(GameData d) =>
            Fijos.SelectMany(kv => kv.Value.Select(n => $"{kv.Key}/{n}"))
                .Concat(Especies(d).SelectMany(e => DeEspecie.Select(n => $"mascotas/{e}/{n}"))).ToList();

        /// <summary>
        /// Sonidos propios de /data ("sonido": "archivo.wav"), con su carpeta: los de cartas en combate/,
        /// los de enemigos en mascotas/Id/ (en vez de su "ataque") y los de eventos del mapa en ui/.
        /// </summary>
        public static List<string> Propios(GameData d) =>
            d.Cartas.Where(c => c.Sonido != null).Select(c => "combate/" + c.Sonido)
                .Concat(d.Enemigos.Where(e => e.Sonido != null).Select(e => $"mascotas/{e.Id}/{e.Sonido}"))
                .Concat(d.Eventos.Where(e => e.Sonido != null).Select(e => "ui/" + e.Sonido)).ToList();

        static readonly Regex Variacion = new(@"_\d{2,}$");

        /// <summary>Ruta sin extensión ni número de variación: "combate/golpe_02.wav" → "combate/golpe".</summary>
        public static string Base(string ruta)
        {
            var sinExt = ruta.Substring(0, ruta.Length - System.IO.Path.GetExtension(ruta).Length);
            return Variacion.Replace(sinExt, "");
        }

        public static bool FormatoValido(string ruta) => Formatos.Contains(System.IO.Path.GetExtension(ruta).ToLowerInvariant());
    }
}
