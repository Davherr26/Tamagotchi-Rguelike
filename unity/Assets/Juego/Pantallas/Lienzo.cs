// Ayudas para dibujar la interfaz provisional (rectángulos y texto) por código, con coordenadas
// desde la esquina superior izquierda en píxeles lógicos (como en la versión web).
using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace Juego
{
    public static class Colores
    {
        public static readonly Color Fondo = Hex("#1d1f27"), Panel = Hex("#2a2d3a"), PanelClaro = Hex("#3a3e50"), Borde = Hex("#555a70");
        public static readonly Color Texto = Hex("#e8e8f0"), TextoTenue = Hex("#9a9cb0"), Acento = Hex("#f5c451"), Bien = Hex("#7fd88a"), Error = Hex("#ff7a7a");
        public static readonly Color Ataque = Hex("#d86a5a"), Magia = Hex("#6a8ad8"), Vida = Hex("#5fbf6a"), Concentracion = Hex("#5b8def"), Barra = Hex("#2a3350");

        public static Color Hex(string hex) => ColorUtility.TryParseHtmlString(hex, out var c) ? c : Color.magenta;

        public static Color Estado(string tipo) => tipo == "negativo" ? Error : tipo == "positivo" ? Bien : Acento;
    }

    /// <summary>Medidas según la pantalla, igual que computeLayout de la versión web.</summary>
    public struct Medidas
    {
        public float W, H, Margen, Letra;
        public bool Vertical;

        public static Medidas De(float w, float h)
        {
            float corto = Mathf.Min(w, h);
            return new Medidas
            {
                W = w, H = h, Vertical = h >= w,
                Margen = Mathf.Round(Mathf.Clamp(corto * 0.03f, 10, 28)),
                Letra = Mathf.Round(Mathf.Clamp(corto / 30, 13, 22)),
            };
        }
    }

    public class Lienzo
    {
        public RectTransform Raiz;
        static Font fuente;
        static Font Fuente => fuente ??= Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");

        /// <summary>Crea el Canvas (y el EventSystem, para ratón y toque) dentro de `padre`. Con más `orden`, se dibuja encima.</summary>
        public static Lienzo Crear(Transform padre, int orden = 0)
        {
            var go = new GameObject("Lienzo", typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            go.transform.SetParent(padre, false);
            var canvas = go.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = orden;
            if (UnityEngine.Object.FindAnyObjectByType<EventSystem>() == null)
                new GameObject("EventSystem", typeof(EventSystem), typeof(StandaloneInputModule)).transform.SetParent(padre, false);
            return new Lienzo { Raiz = (RectTransform)go.transform };
        }

        /// <summary>Escala de los píxeles lógicos: 1 en PC; en móviles, según la densidad de la pantalla.</summary>
        public static float Escala => Screen.dpi > 0 ? Mathf.Max(1, Screen.dpi / 160f) : 1;

        public void Limpiar()
        {
            Raiz.GetComponent<CanvasScaler>().scaleFactor = Escala;
            for (int i = Raiz.childCount - 1; i >= 0; i--) UnityEngine.Object.Destroy(Raiz.GetChild(i).gameObject);
        }

        static RectTransform Nuevo(string nombre, Transform padre, float x, float y, float w, float h, params Type[] componentes)
        {
            var go = new GameObject(nombre, componentes);
            var rt = go.GetComponent<RectTransform>();
            if (rt == null) rt = go.AddComponent<RectTransform>(); // (?? no sirve con objetos de Unity)
            rt.SetParent(padre, false);
            rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(0, 1);
            rt.anchoredPosition = new Vector2(x, -y);
            rt.sizeDelta = new Vector2(w, h);
            return rt;
        }

        /// <summary>Rectángulo de color. Con `alTocar`, responde a ratón y toque.</summary>
        public RectTransform Rect(float x, float y, float w, float h, Color color, Action alTocar = null, Transform padre = null)
        {
            var rt = Nuevo("Rect", padre ?? Raiz, x, y, w, h, typeof(Image));
            rt.GetComponent<Image>().color = color;
            if (alTocar != null)
            {
                var b = rt.gameObject.AddComponent<Button>();
                b.transition = Selectable.Transition.None;
                b.onClick.AddListener(() => alTocar());
            }
            return rt;
        }

        /// <summary>Línea recta de (ax, ay) a (bx, by): un rectángulo fino girado. No recibe toques.</summary>
        public void Linea(float ax, float ay, float bx, float by, float grosor, Color color)
        {
            var rt = Rect((ax + bx) / 2, (ay + by) / 2, Vector2.Distance(new Vector2(ax, ay), new Vector2(bx, by)), grosor, color);
            rt.pivot = new Vector2(0.5f, 0.5f);
            rt.localEulerAngles = new Vector3(0, 0, -Mathf.Atan2(by - ay, bx - ax) * Mathf.Rad2Deg);
            rt.GetComponent<Image>().raycastTarget = false;
        }

        /// <summary>Rectángulo con borde de color (dos rectángulos).</summary>
        public RectTransform Caja(float x, float y, float w, float h, Color relleno, Color borde, float grosor, Action alTocar = null, Transform padre = null)
        {
            var fuera = Rect(x, y, w, h, borde, alTocar, padre);
            Rect(grosor, grosor, w - grosor * 2, h - grosor * 2, relleno, null, fuera).GetComponent<Image>().raycastTarget = false;
            return fuera;
        }

        public Text Texto(float x, float y, float w, float h, string texto, float tamano, Color color, bool negrita = false,
            TextAnchor alineado = TextAnchor.UpperLeft, Transform padre = null)
        {
            var t = Nuevo("Texto", padre ?? Raiz, x, y, w, h, typeof(Text)).GetComponent<Text>();
            t.font = Fuente;
            t.text = Simbolos(texto);
            t.fontSize = Mathf.Max(1, Mathf.RoundToInt(tamano));
            t.fontStyle = negrita ? FontStyle.Bold : FontStyle.Normal;
            t.color = color;
            t.alignment = alineado;
            t.horizontalOverflow = HorizontalWrapMode.Wrap;
            t.verticalOverflow = VerticalWrapMode.Truncate;
            t.raycastTarget = false;
            return t;
        }

        /// <summary>
        /// La fuente incluida en Unity no tiene algunos símbolos que usan los textos compartidos con la web.
        /// shortcut: se cambian al dibujar; quitarlo cuando haya una fuente propia (con el arte).
        /// </summary>
        static string Simbolos(string texto) =>
            texto.Replace("→", ">").Replace("—", "-").Replace("▶", ">").Replace("★", "*").Replace("⚠", "!");

        /// <summary>Ancho que ocupa un texto de una línea.</summary>
        public static float Ancho(string texto, float tamano, bool negrita = false)
        {
            var ajustes = new TextGenerationSettings
            {
                font = Fuente, fontSize = Mathf.RoundToInt(tamano), fontStyle = negrita ? FontStyle.Bold : FontStyle.Normal,
                scaleFactor = 1, horizontalOverflow = HorizontalWrapMode.Overflow, verticalOverflow = VerticalWrapMode.Overflow,
                generationExtents = new Vector2(10000, 1000), richText = false,
            };
            return new TextGenerator().GetPreferredWidth(Simbolos(texto), ajustes);
        }

        /// <summary>Alto que ocupa un texto partido en líneas de `ancho`.</summary>
        public static float Alto(string texto, float tamano, float ancho)
        {
            var ajustes = new TextGenerationSettings
            {
                font = Fuente, fontSize = Mathf.RoundToInt(tamano), scaleFactor = 1, lineSpacing = 1,
                horizontalOverflow = HorizontalWrapMode.Wrap, verticalOverflow = VerticalWrapMode.Overflow,
                generationExtents = new Vector2(ancho, 10000), richText = false,
            };
            return new TextGenerator().GetPreferredHeight(Simbolos(texto), ajustes);
        }

        /// <summary>Botón provisional; devuelve su ancho. Apagado: se ve tenue y no responde. `peligro`: texto en rojo (borrar…).</summary>
        public float Boton(float x, float y, string texto, float tamano, Action alTocar, bool activo = true, Transform padre = null, float? ancho = null, bool marcado = false, bool peligro = false)
        {
            float w = ancho ?? Ancho(texto, tamano, true) + tamano * 1.4f;
            float h = tamano * 2.2f;
            Caja(x, y, w, h, activo ? Colores.PanelClaro : Colores.Panel, marcado ? Colores.Acento : peligro ? Colores.Error : Colores.Borde, marcado ? 3 : 2, activo ? alTocar : null, padre);
            Texto(x, y, w, h, texto, tamano, !activo ? Colores.TextoTenue : peligro ? Colores.Error : Colores.Texto, true, TextAnchor.MiddleCenter, padre);
            return w;
        }

        /// <summary>Ventana centrada sobre un fondo oscuro que tapa lo de detrás; devuelve su transform para dibujar dentro (coordenadas desde su esquina).</summary>
        public Transform Ventana(Medidas m, float w, float h)
        {
            float y = Mathf.Max(m.Margen / 2, (m.H - h) / 2);
            Rect(0, 0, m.W, m.H, new Color(0, 0, 0, 0.6f), () => { });
            return Caja((m.W - w) / 2, y, w, h, Colores.Panel, Colores.Acento, 2, () => { }).transform;
        }
    }
}
