// Sonido del juego: busca en Resources/Sonidos (copia de /sonidos) el archivo de cada evento, por convención de nombres.
// Si falta, no suena nada. El azar de las variaciones es cosmético (UnityEngine.Random): no toca los flujos de la semilla.
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Juego
{
    public class Sonido : MonoBehaviour
    {
        /// <summary>Copias del mismo efecto que pueden sonar a la vez.</summary>
        const int COPIAS = 3;
        /// <summary>Segundos del fundido al cambiar de música.</summary>
        const float FUNDIDO = 1f;
        /// <summary>Variación de tono de los efectos: ±5 %.</summary>
        const float TONO = 0.05f;

        static Sonido yo;
        static Dictionary<string, List<string>> variaciones;
        static readonly Dictionary<string, AudioClip> clips = new();

        AudioSource musica, anterior;
        float fundidoDesde = -100;
        string pista;
        readonly List<AudioSource> efectos = new();
        readonly Dictionary<AudioSource, string> quien = new();

        static Sonido Yo
        {
            get
            {
                if (yo != null) return yo;
                var go = new GameObject("Sonido");
                DontDestroyOnLoad(go);
                return yo = go.AddComponent<Sonido>();
            }
        }

        /// <summary>Archivos de cada sonido: "combate/golpe" → golpe.wav o golpe_01.wav, golpe_02.wav...</summary>
        public static Dictionary<string, List<string>> Variaciones => variaciones ??=
            (Resources.Load<TextAsset>("Sonidos/indice")?.text ?? "").Split('\n').Where(l => l != "" && CatalogoSonidos.FormatoValido(l))
                .GroupBy(CatalogoSonidos.Base).ToDictionary(g => g.Key, g => g.ToList());

        public static bool Existe(string nombre) => Variaciones.ContainsKey(CatalogoSonidos.Base(nombre));

        static float Volumen(int v) => Partida.Config.Silenciar ? 0 : v / 100f;

        static AudioClip Clip(string ruta)
        {
            if (!clips.TryGetValue(ruta, out var c))
                clips[ruta] = c = Resources.Load<AudioClip>("Sonidos/" + ruta.Substring(0, ruta.Length - System.IO.Path.GetExtension(ruta).Length));
            return c;
        }

        /// <summary>Efecto por su nombre ("combate/golpe"; también "combate/espada.wav" si viene de /data). Sin archivo, nada.</summary>
        public static void Efecto(string nombre)
        {
            var b = CatalogoSonidos.Base(nombre);
            if (!Variaciones.TryGetValue(b, out var archivos) || Volumen(Partida.Config.VolumenEfectos) == 0) return;
            var clip = Clip(archivos[Random.Range(0, archivos.Count)]);
            if (clip != null) Yo.Sonar(b, clip);
        }

        /// <summary>Primero el sonido propio de /data (si hay) y, si no, el de convención.</summary>
        public static void Efecto(string propio, string convencion) => Efecto(propio != null ? propio : convencion);

        void Sonar(string b, AudioClip clip)
        {
            if (quien.Count(kv => kv.Value == b && kv.Key.isPlaying) >= COPIAS) return;
            var s = efectos.FirstOrDefault(x => !x.isPlaying);
            if (s == null) efectos.Add(s = gameObject.AddComponent<AudioSource>());
            s.clip = clip;
            s.pitch = 1 + Random.Range(-TONO, TONO);
            s.volume = Volumen(Partida.Config.VolumenEfectos);
            s.Play();
            quien[s] = b;
        }

        /// <summary>Música en bucle de /sonidos/musica; si ya suena esa, sigue. Sin archivo, se apaga la que hubiera.</summary>
        public static void Musica(string nombre)
        {
            if (nombre == null || Yo.pista == nombre) return;
            Yo.Cambiar(nombre);
        }

        public static string PistaActual => yo == null ? null : yo.pista;

        void Cambiar(string nombre)
        {
            pista = nombre;
            if (anterior != null) Destroy(anterior);
            anterior = musica;
            musica = null;
            var archivos = Variaciones.GetValueOrDefault("musica/" + nombre);
            var clip = archivos == null ? null : Clip(archivos[Random.Range(0, archivos.Count)]);
            if (clip != null)
            {
                musica = gameObject.AddComponent<AudioSource>();
                musica.clip = clip;
                musica.loop = true;
                musica.volume = 0;
                musica.Play();
            }
            fundidoDesde = Time.unscaledTime;
        }

        void Update()
        {
            float v = Volumen(Partida.Config.VolumenMusica), k = Mathf.Clamp01((Time.unscaledTime - fundidoDesde) / FUNDIDO);
            if (musica != null) musica.volume = v * k;
            if (anterior != null)
            {
                anterior.volume = v * (1 - k);
                if (k >= 1) { Destroy(anterior); anterior = null; }
            }
            float e = Volumen(Partida.Config.VolumenEfectos);
            foreach (var s in efectos) s.volume = e;
        }
    }
}
