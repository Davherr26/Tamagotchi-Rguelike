// Arte en el juego: busca en Resources/Arte (copia de /arte) la imagen de cada cosa de /data, por convención de nombres.
// Si no está, quien dibuja usa su respaldo (icono de Material Symbols o rectángulo de color).
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Juego
{
    public static class ArteJuego
    {
        static HashSet<string> indice;
        static Dictionary<string, ElementoArte> elementos;
        static ArchivoAnimaciones animaciones;
        static readonly Dictionary<string, Texture2D> texturas = new();
        static readonly Dictionary<string, List<Texture2D>> cuadros = new();

        /// <summary>Archivos copiados ("mascotas/perro.png", "mascotas/perro/ataque_01.png"...).</summary>
        public static HashSet<string> Indice => indice ??= new HashSet<string>(
            (Resources.Load<TextAsset>("Arte/indice")?.text ?? "").Split('\n').Where(l => l != ""));

        static Dictionary<string, ElementoArte> Elementos => elementos ??=
            CatalogoArte.Elementos(Partida.Datos).GroupBy(e => $"{e.Tipo}/{e.Id}").ToDictionary(g => g.Key, g => g.First());

        /// <summary>Iconos de data/iconos.json por su clave: Iconos["vida"] es "iconos/vida" (ver Lienzo.Icono).</summary>
        public static readonly ClavesIconos Iconos = new();
        public class ClavesIconos { public string this[string clave] => "iconos/" + clave; }

        public static ElementoArte Elemento(string tipo, string id) => Elementos.GetValueOrDefault($"{tipo}/{id}");

        public static TipoArte Tipo(string tipo) => Partida.Datos.Arte.GetValueOrDefault(tipo);

        /// <summary>Textura de un archivo de /arte, o null si no existe.</summary>
        public static Texture2D Textura(string ruta)
        {
            if (!Indice.Contains(ruta)) return null;
            if (!texturas.TryGetValue(ruta, out var t))
                texturas[ruta] = t = Resources.Load<Texture2D>("Arte/" + ruta.Substring(0, ruta.Length - 4));
            return t;
        }

        /// <summary>Imagen de una cosa de /data (por ejemplo "mascotas", "perro"), o null.</summary>
        public static Texture2D De(string tipo, string id) => Elemento(tipo, id) is ElementoArte e ? Textura(e.Ruta) : null;

        /// <summary>Cuadros de una animación, en orden (_01, _02...); vacío si no tiene.</summary>
        public static List<Texture2D> Cuadros(string tipo, string id, string animacion)
        {
            var clave = $"{tipo}/{id}/{animacion}";
            if (cuadros.TryGetValue(clave, out var l)) return l;
            l = new List<Texture2D>();
            for (int n = 1; Textura(CatalogoArte.RutaCuadro(tipo, id, animacion, n)) is Texture2D t; n++) l.Add(t);
            return cuadros[clave] = l;
        }

        public static ConfigAnimacion Config(string tipo, string id, string animacion) =>
            (animaciones ??= new ArchivoAnimaciones(Resources.Load<TextAsset>("Arte/animaciones")?.text)).Config(tipo, id, animacion);
    }
}
