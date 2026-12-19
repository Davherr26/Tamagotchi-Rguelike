// Anima la imagen de una mascota o enemigo. Con cuadros en /arte/<tipo>/<id>/<animacion>_01.png... los reproduce a su
// velocidad (/arte/animaciones.json); sin cuadros, mueve la imagen fija (rebote, sacudida...), así nada se rompe.
// El estado (qué animación y desde cuándo) lo guarda la pantalla: la imagen se vuelve a crear en cada redibujo.
using System;
using UnityEngine;
using UnityEngine.UI;

namespace Juego
{
    /// <summary>Qué animación lleva un personaje: empezó en Inicio; las que se repiten paran en Hasta (si no, siguen).</summary>
    public struct EstadoAnimacion
    {
        public string Nombre;
        public float Inicio, Hasta;
    }

    public class Animador : MonoBehaviour
    {
        /// <summary>Lo que se mueve sin cuadros dura esto (s).</summary>
        const float MOVIMIENTO = 0.4f;

        string tipo, id, reposo;
        Func<EstadoAnimacion> estado;
        RawImage imagen;
        Texture fija;
        Vector2 pos0;
        Color color0;

        /// <summary>Anima `img` (ya colocada). `reposo`: la animación a la que vuelve ("reposo" en combate, o la de su ánimo en casa). `estado`: la que pidió la pantalla.</summary>
        public static Animador Poner(RawImage img, string tipo, string id, string reposo, Func<EstadoAnimacion> estado)
        {
            var a = img.gameObject.AddComponent<Animador>();
            (a.imagen, a.tipo, a.id, a.reposo, a.estado, a.fija) = (img, tipo, id, reposo, estado, img.texture);
            a.pos0 = img.rectTransform.anchoredPosition;
            a.color0 = img.color;
            a.Update();
            return a;
        }

        /// <summary>La animación que toca ahora: la pedida o, si ya terminó, la de reposo.</summary>
        public static (string nombre, float inicio) Actual(string tipo, string id, string reposo, EstadoAnimacion e, float ahora)
        {
            if (e.Nombre == null || e.Nombre == reposo) return (reposo, e.Nombre == reposo ? e.Inicio : 0);
            if (e.Hasta > 0 && ahora >= e.Hasta) return (reposo, e.Hasta);
            var cfg = ArteJuego.Config(tipo, id, e.Nombre);
            if (cfg.Bucle) return (e.Nombre, e.Inicio);
            int n = ArteJuego.Cuadros(tipo, id, e.Nombre).Count;
            float dura = n > 0 ? n / (float)cfg.Cps : MOVIMIENTO;
            // La derrota se queda en su último cuadro.
            return ahora - e.Inicio < dura || e.Nombre == "derrota" ? (e.Nombre, e.Inicio) : (reposo, e.Inicio + dura);
        }

        void Update()
        {
            if (imagen == null) return;
            var (nombre, inicio) = Actual(tipo, id, reposo, estado(), Time.time);
            float t = Time.time - inicio;
            var lista = ArteJuego.Cuadros(tipo, id, nombre);
            var rt = imagen.rectTransform;
            rt.anchoredPosition = pos0;
            rt.localEulerAngles = Vector3.zero;
            rt.localScale = Vector3.one;
            imagen.color = color0;
            if (lista.Count > 0)
            {
                var cfg = ArteJuego.Config(tipo, id, nombre);
                int i = Mathf.FloorToInt(t * (float)cfg.Cps);
                imagen.texture = lista[cfg.Bucle ? i % lista.Count : Mathf.Min(i, lista.Count - 1)];
                return;
            }
            imagen.texture = fija;
            if (!Partida.Config.ReducirAnimaciones) Mover(nombre, t, rt);
        }

        /// <summary>Movimiento de la imagen fija, para las animaciones que no tienen cuadros.</summary>
        void Mover(string nombre, float t, RectTransform rt)
        {
            float h = rt.rect.height, k = Mathf.Clamp01(t / MOVIMIENTO), dir = tipo == "enemigos" ? -1 : 1;
            switch (nombre)
            {
                case "reposo":
                case "feliz":
                    rt.anchoredPosition += new Vector2(0, Mathf.Abs(Mathf.Sin(t * Mathf.PI / (nombre == "feliz" ? 0.6f : 1.2f))) * h * 0.02f);
                    break;
                case "ataque":
                case "magia": // rebote hacia delante
                    rt.anchoredPosition += new Vector2(dir * Mathf.Sin(k * Mathf.PI) * h * 0.08f, Mathf.Sin(k * Mathf.PI) * h * 0.1f);
                    if (nombre == "magia") rt.localScale = Vector3.one * (1 + Mathf.Sin(k * Mathf.PI) * 0.08f);
                    break;
                case "golpeado": // sacudida
                    rt.anchoredPosition += new Vector2(Mathf.Sin(k * Mathf.PI * 6) * (1 - k) * h * 0.04f, 0);
                    imagen.color = Color.Lerp(new Color(1, 0.5f, 0.5f, color0.a), color0, k);
                    break;
                case "esquiva":
                    rt.anchoredPosition += new Vector2(-dir * Mathf.Sin(k * Mathf.PI) * h * 0.15f, 0);
                    break;
                case "derrota":
                    rt.localEulerAngles = new Vector3(0, 0, dir * 80 * k);
                    imagen.color = new Color(0.5f, 0.5f, 0.5f, Mathf.Lerp(color0.a, 0.5f, k));
                    break;
                case "triste":
                    rt.anchoredPosition += new Vector2(0, -h * 0.02f);
                    rt.localScale = new Vector3(1, 0.97f, 1);
                    break;
                case "comiendo":
                case "jugando":
                    rt.anchoredPosition += new Vector2(0, Mathf.Abs(Mathf.Sin(t * Mathf.PI * 2.5f)) * h * 0.05f);
                    break;
                case "durmiendo":
                    rt.localScale = new Vector3(1, 1 + Mathf.Sin(t * Mathf.PI * 0.8f) * 0.03f, 1);
                    break;
                case "bañándose":
                    rt.localEulerAngles = new Vector3(0, 0, Mathf.Sin(t * Mathf.PI * 2) * 6);
                    break;
                case "enfermo":
                    rt.anchoredPosition += new Vector2(Mathf.Sin(t * Mathf.PI * 4) * h * 0.008f, 0);
                    imagen.color = new Color(0.75f, 0.85f, 0.7f, color0.a);
                    break;
            }
        }
    }
}
