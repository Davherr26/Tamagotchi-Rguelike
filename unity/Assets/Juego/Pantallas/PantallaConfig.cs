// Configuración, encima de cualquier pantalla: volumen de música y efectos, idioma, velocidad de las
// animaciones (también las del enemigo), reducir animaciones y pantalla completa (solo en PC).
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Juego
{
    public class PantallaConfig : MonoBehaviour
    {
        Action alCerrar;
        Lienzo lienzo;
        Vector2Int tamano;

        public static void Mostrar(GameObject host, Action alCerrar) => host.AddComponent<PantallaConfig>().alCerrar = alCerrar;

        void Start()
        {
            lienzo = Lienzo.Crear(transform, PantallaDialogo.ORDEN);
            Dibujar();
        }

        void Update()
        {
            if (new Vector2Int(Screen.width, Screen.height) != tamano) Dibujar();
        }

        void OnDestroy()
        {
            if (lienzo != null) Destroy(lienzo.Raiz.gameObject);
        }

        void Cambiar(Action cambio)
        {
            cambio();
            Partida.GuardarConfig();
            Dibujar();
        }

        void Dibujar()
        {
            tamano = new Vector2Int(Screen.width, Screen.height);
            lienzo.Limpiar();
            var a = Partida.Config;
            var m = Medidas.De(Screen.width / Lienzo.Escala, Screen.height / Lienzo.Escala);
            float f = m.Letra, s = f * 0.9f, alto = s * 2.2f, w = Mathf.Min(m.W - m.Margen * 2, f * 26), dentro = w - f * 2;
            static int Vol(int v, int d) => Mathf.Clamp(v + d, 0, 100);
            // Con − y +: el valor en medio. Sin ellos: el valor es un botón que alterna.
            var filas = new List<(string etiqueta, string valor, Action mas, Action menos)>
            {
                ("Música", $"{a.VolumenMusica} %", () => a.VolumenMusica = Vol(a.VolumenMusica, 10), () => a.VolumenMusica = Vol(a.VolumenMusica, -10)),
                ("Efectos", $"{a.VolumenEfectos} %", () => a.VolumenEfectos = Vol(a.VolumenEfectos, 10), () => a.VolumenEfectos = Vol(a.VolumenEfectos, -10)),
                ("Idioma", a.Idioma == "en" ? "English" : "Español", () => a.Idioma = a.Idioma == "en" ? "es" : "en", null),
                ("Velocidad de animación", a.Rapida ? "Rápida" : "Normal", () => a.Rapida = !a.Rapida, null),
                ("Reducir animaciones", a.ReducirAnimaciones ? "Sí" : "No", () => a.ReducirAnimaciones = !a.ReducirAnimaciones, null),
            };
            if (!Application.isMobilePlatform) filas.Add(("Pantalla completa", Screen.fullScreen ? "Sí" : "No", () => Screen.fullScreen = !Screen.fullScreen, null));

            string nota = "El sonido llegará más adelante; el volumen ya se guarda.";
            float altoNota = Lienzo.Alto(nota, f * 0.75f, dentro);
            var t = lienzo.Ventana(m, w, f * 3.4f + filas.Count * (alto + f / 2) + altoNota + f + alto + f);
            lienzo.Texto(f, f, dentro, f * 2, "Configuración", f * 1.3f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            float y = f * 3.4f;
            foreach (var (etiqueta, valor, mas, menos) in filas)
            {
                lienzo.Texto(f, y, dentro * 0.55f, alto, etiqueta, s, Colores.Texto, false, TextAnchor.MiddleLeft, t);
                if (menos != null)
                {
                    float b = alto;
                    lienzo.Boton(f + dentro - b, y, "+", s, () => Cambiar(mas), true, t, b);
                    lienzo.Texto(f + dentro - b - f * 4.5f, y, f * 4.5f, alto, valor, s, Colores.Texto, true, TextAnchor.MiddleCenter, t);
                    lienzo.Boton(f + dentro - b * 2 - f * 4.5f, y, "-", s, () => Cambiar(menos), true, t, b);
                }
                else
                {
                    float b = f * 6.5f;
                    lienzo.Boton(f + dentro - b, y, valor, s, () => Cambiar(mas), true, t, b);
                }
                y += alto + f / 2;
            }
            lienzo.Texto(f, y, dentro, altoNota, nota, f * 0.75f, Colores.TextoTenue, false, TextAnchor.UpperLeft, t);
            y += altoNota + f;
            float wc = Lienzo.Ancho("Cerrar", s, true) + s * 1.4f;
            lienzo.Boton(f + (dentro - wc) / 2, y, "Cerrar", s, () => { Destroy(this); alCerrar?.Invoke(); }, true, t);
        }
    }
}
