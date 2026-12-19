// Lo que comparten todas las pantallas: los datos, las ranuras de partida (en PlayerPrefs, que en la web
// es el almacenamiento del navegador y en Android el del teléfono) y la configuración del jugador.
using System;
using System.IO;
using UnityEngine;

namespace Juego
{
    public static class Partida
    {
        class AlmacenPrefs : IAlmacen
        {
            public string Leer(string clave) => PlayerPrefs.HasKey(clave) ? PlayerPrefs.GetString(clave) : null;
            // Se manda al dispositivo en cada escritura: si el juego se cierra de golpe, no se pierde nada.
            public void Escribir(string clave, string valor) { PlayerPrefs.SetString(clave, valor); PlayerPrefs.Save(); }
            public void Borrar(string clave) { PlayerPrefs.DeleteKey(clave); PlayerPrefs.Save(); }
        }

        public static readonly Ranuras Ranuras = new(new AlmacenPrefs());

        static GameData datos;
        /// <summary>Datos leídos una vez, para lo que no recibe los suyos (arte, sonido).</summary>
        public static GameData Datos => datos ??= CargarDatos();

        public static GameData CargarDatos() =>
            GameData.Cargar(a => Resources.Load<TextAsset>("Datos/" + Path.GetFileNameWithoutExtension(a)).text);

        public static double Ahora => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

        /// <summary>Preferencias del jugador, aparte de las ranuras.</summary>
        [Serializable]
        public class Ajustes
        {
            public int VolumenMusica = 80, VolumenEfectos = 80;
            /// <summary>"es", "en" o "" (el de data/config.json).</summary>
            public string Idioma = "";
            /// <summary>Animaciones del combate a doble velocidad, también las del enemigo.</summary>
            public bool Rapida;
            public bool ReducirAnimaciones;
            /// <summary>Silencia música y efectos sin perder los volúmenes.</summary>
            public bool Silenciar;
        }

        static Ajustes ajustes;

        public static Ajustes Config
        {
            get
            {
                if (ajustes != null) return ajustes;
                try { ajustes = JsonUtility.FromJson<Ajustes>(PlayerPrefs.GetString("ajustes", "{}")); }
                catch (ArgumentException) { } // ajustes rotos: todos por defecto
                return ajustes ??= new Ajustes();
            }
        }

        public static void GuardarConfig()
        {
            PlayerPrefs.SetString("ajustes", JsonUtility.ToJson(Config));
            PlayerPrefs.Save();
        }

        public static string Idioma(GameData data) => Config.Idioma is "es" or "en" ? Config.Idioma : data.Config.Idioma;
    }
}
