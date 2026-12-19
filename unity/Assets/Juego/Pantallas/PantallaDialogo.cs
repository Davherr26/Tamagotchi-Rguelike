// Ventana con un texto y botones, encima de cualquier pantalla (su propio lienzo). Cada botón cierra la
// ventana antes de actuar. También la pausa y la pregunta de confirmar, como src/ui/menus.ts de la web.
using System;
using System.Linq;
using UnityEngine;

namespace Juego
{
    public class PantallaDialogo : MonoBehaviour
    {
        public const int ORDEN = 100;

        string titulo, texto;
        (string texto, Action accion, bool peligro)[] opciones;
        Lienzo lienzo;
        Vector2Int tamano;

        public static void Mostrar(GameObject host, string titulo, string texto, params (string, Action, bool)[] opciones)
        {
            var d = host.AddComponent<PantallaDialogo>();
            d.titulo = titulo;
            d.texto = texto;
            d.opciones = opciones;
        }

        /// <summary>Pregunta de sí o no para lo que no se puede deshacer.</summary>
        public static void Confirmar(GameObject host, string titulo, string texto, string si, Action alConfirmar) =>
            Mostrar(host, titulo, texto, (si, alConfirmar, true), ("Cancelar", null, false));

        /// <summary>
        /// Pausa: seguir, configuración, opciones propias de la pantalla y, si hay `alSalir`, "Guardar y salir al menú".
        /// `alCerrarConfig` deja que la pantalla se redibuje con los ajustes nuevos.
        /// </summary>
        public static void Pausa(GameObject host, Action guardar, Action alSalir, Action alCerrarConfig, params (string, Action, bool)[] extra)
        {
            var lista = new[] { ("Seguir jugando", (Action)null, false), ("Configuración", () => PantallaConfig.Mostrar(host, alCerrarConfig), false) }.Concat(extra);
            if (alSalir != null) lista = lista.Append(("Guardar y salir al menú", () => { guardar?.Invoke(); Sonido.Efecto("ui/guardar"); alSalir(); }, false));
            Mostrar(host, "Pausa", "", lista.ToArray());
        }

        void Start()
        {
            Sonido.Efecto("ui/abrir_panel");
            lienzo = Lienzo.Crear(transform, ORDEN);
            Dibujar();
        }

        void Update()
        {
            if (new Vector2Int(Screen.width, Screen.height) != tamano) Dibujar();
        }

        void OnDestroy()
        {
            Sonido.Efecto("ui/cerrar_panel");
            if (lienzo != null) Destroy(lienzo.Raiz.gameObject);
        }

        void Dibujar()
        {
            tamano = new Vector2Int(Screen.width, Screen.height);
            lienzo.Limpiar();
            var m = Medidas.De(Screen.width / Lienzo.Escala, Screen.height / Lienzo.Escala);
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen * 2, f * 26), dentro = w - f * 2;
            float altoTexto = string.IsNullOrEmpty(texto) ? 0 : Lienzo.Alto(texto, f * 0.95f, dentro) + f;
            float altoBoton = f * 0.95f * 2.2f;
            var t = lienzo.Ventana(m, w, f * 3.4f + altoTexto + opciones.Length * (altoBoton + f / 2) + f / 2);
            lienzo.Texto(f, f, dentro, f * 2, titulo, f * 1.3f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            float y = f * 3.4f;
            if (altoTexto > 0) lienzo.Texto(f, y, dentro, altoTexto, texto, f * 0.95f, Colores.Texto, false, TextAnchor.UpperLeft, t);
            y += altoTexto;
            foreach (var (etiqueta, accion, peligro) in opciones)
            {
                lienzo.Boton(f, y, etiqueta, f * 0.95f, () => { Destroy(this); accion?.Invoke(); }, true, t, dentro, false, peligro);
                y += altoBoton + f / 2;
            }
        }
    }
}
