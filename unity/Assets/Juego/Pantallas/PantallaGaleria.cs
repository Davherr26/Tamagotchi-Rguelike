// Depuración: todo el arte de /arte (con las animaciones a su velocidad) o todos los sonidos de /sonidos,
// marcando lo que falta. Se abre desde el panel de depuración del combate.
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace Juego
{
    public class PantallaGaleria : MonoBehaviour
    {
        Lienzo lienzo;
        Vector2Int tamano;
        GameData data;
        /// <summary>"arte" o "sonidos".</summary>
        string modo;
        float desplazado = 1;

        public static void Mostrar(GameObject host, string modo) => host.AddComponent<PantallaGaleria>().modo = modo;

        void Start()
        {
            Sonido.Efecto("ui/abrir_panel");
            data = Partida.Datos;
            lienzo = Lienzo.Crear(transform, PantallaDialogo.ORDEN);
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

        void Cambiar(string nuevo)
        {
            modo = nuevo;
            desplazado = 1;
            Dibujar();
        }

        void Dibujar()
        {
            tamano = new Vector2Int(Screen.width, Screen.height);
            var m = Medidas.De(Screen.width / Lienzo.Escala, Screen.height / Lienzo.Escala);
            lienzo.Limpiar();
            float f = m.Letra, M = m.Margen;
            lienzo.Rect(0, 0, m.W, m.H, Colores.Fondo, () => { });
            float bx = M;
            bx += lienzo.Boton(bx, M, "Arte", f * 0.8f, () => Cambiar("arte"), true, null, null, modo == "arte") + M / 2;
            lienzo.Boton(bx, M, "Sonidos", f * 0.8f, () => Cambiar("sonidos"), true, null, null, modo == "sonidos");
            float wVolver = Lienzo.AnchoBoton("Volver", f * 0.8f, "iconos/volver");
            lienzo.Boton(m.W - M - wVolver, M, "Volver", f * 0.8f, () => Destroy(this), true, null, wVolver, false, false, "iconos/volver");

            float arriba = M * 2 + f * 2, w = m.W - M * 2;
            var vista = lienzo.Rect(M, arriba, w, m.H - arriba - M, Color.clear);
            vista.gameObject.AddComponent<RectMask2D>();
            var contenido = lienzo.Rect(0, 0, w, 1, Color.clear, null, vista);
            float alto = modo == "arte" ? Arte(contenido, w, f) : Sonidos(contenido, w, f);
            contenido.sizeDelta = new Vector2(w, alto);
            var scroll = vista.gameObject.AddComponent<ScrollRect>();
            scroll.content = contenido;
            scroll.viewport = vista;
            scroll.horizontal = false;
            scroll.movementType = ScrollRect.MovementType.Clamped;
            scroll.scrollSensitivity = f * 5;
            // Al redibujar (por ejemplo, al girar la pantalla) se queda donde estaba.
            scroll.verticalNormalizedPosition = desplazado;
            scroll.onValueChanged.AddListener(v => desplazado = v.y);
        }

        // ---------- Arte ----------

        /// <summary>Rejilla de celdas de `cw`×`ch` que salta de línea; devuelve la posición de cada una.</summary>
        static List<Vector2> Rejilla(int n, float w, float cw, float ch, float y0, out float y)
        {
            int porFila = Mathf.Max(1, Mathf.FloorToInt(w / cw));
            var l = Enumerable.Range(0, n).Select(i => new Vector2(i % porFila * cw, y0 + i / porFila * ch)).ToList();
            y = y0 + Mathf.CeilToInt(n / (float)porFila) * ch;
            return l;
        }

        float Arte(Transform c, float w, float f)
        {
            float y = 0;
            var elementos = CatalogoArte.Elementos(data);
            // Primero las animaciones (lo que más se mira); luego todas las imágenes por tipo.
            // Animaciones: cada personaje con todas las suyas (las de casa, solo mascotas). Sin cuadros, el movimiento de respaldo.
            lienzo.Texto(0, y, w, f * 1.6f, "Animaciones (en bucle aquí; las de una vez se repiten tras una pausa)", f, Colores.Acento, true, TextAnchor.UpperLeft, c);
            y += f * 1.8f;
            foreach (var e in elementos.Where(e => CatalogoArte.TiposAnimados.Contains(e.Tipo)))
            {
                lienzo.Texto(0, y, w, f * 1.4f, $"{e.Nombre} ({e.Tipo}/{e.Id}/)", f * 0.85f, Colores.Texto, true, TextAnchor.UpperLeft, c);
                y += f * 1.5f;
                var anims = (e.Tipo == "mascotas" ? CatalogoArte.Animaciones : CatalogoArte.AnimCombate).ToList();
                float lado = f * 4.5f, cw = f * 6, ch = lado + f * 2.4f;
                var pos = Rejilla(anims.Count, w, cw, ch, y, out y);
                for (int i = 0; i < anims.Count; i++)
                {
                    string a = anims[i];
                    var cuadros = ArteJuego.Cuadros(e.Tipo, e.Id, a);
                    var cfg = ArteJuego.Config(e.Tipo, e.Id, a);
                    float x = pos[i].x + (cw - lado) / 2, yy = pos[i].y;
                    lienzo.Rect(x, yy, lado, lado, Colores.Panel, null, c);
                    var img = lienzo.Retrato(x, yy, lado, lado, e.Tipo, e.Id, Colores.Borde, c);
                    float ciclo = (cuadros.Count > 0 ? cuadros.Count / (float)cfg.Cps : 0.4f) + 0.6f;
                    Animador.Poner(img, e.Tipo, e.Id, a, () => new EstadoAnimacion { Nombre = a, Inicio = cfg.Bucle ? 0 : Time.time - Time.time % ciclo });
                    lienzo.Texto(pos[i].x, yy + lado + f * 0.1f, cw, f * 1.1f, a, f * 0.65f, Colores.Texto, true, TextAnchor.UpperCenter, c);
                    var nota = cuadros.Count > 0 ? $"{cuadros.Count} cuadros · {cfg.Cps:0.#} cps · {(cfg.Bucle ? "bucle" : "una vez")}" : "sin cuadros";
                    lienzo.Texto(pos[i].x, yy + lado + f * 1.1f, cw, f * 1.1f, nota, f * 0.55f, cuadros.Count > 0 ? Colores.Bien : Colores.TextoTenue, false, TextAnchor.UpperCenter, c);
                }
                y += f * 0.5f;
            }
            y += f;
            foreach (var tipo in CatalogoArte.Tipos)
            {
                var t = ArteJuego.Tipo(tipo);
                var lista = elementos.Where(e => e.Tipo == tipo).ToList();
                int faltan = lista.Count(e => ArteJuego.Textura(e.Ruta) == null);
                lienzo.Texto(0, y, w, f * 1.6f, $"{tipo} · {t.Ancho}×{t.Alto} · apoyo {t.Apoyo}" + (faltan > 0 ? $" · faltan {faltan}" : ""), f, faltan > 0 ? Colores.Error : Colores.Acento, true, TextAnchor.UpperLeft, c);
                y += f * 1.8f;
                bool icono = t.Tenir;
                float lado = icono ? f * 2.4f : f * 5, cw = Mathf.Max(lado, f * 5.5f) + f * 0.5f, ch = lado + f * 2.4f;
                var pos = Rejilla(lista.Count, w, cw, ch, y, out y);
                for (int i = 0; i < lista.Count; i++)
                {
                    var e = lista[i];
                    var tex = ArteJuego.Textura(e.Ruta);
                    float x = pos[i].x + (cw - f * 0.5f - lado) / 2, yy = pos[i].y;
                    lienzo.Rect(x, yy, lado, lado, Colores.Panel, null, c);
                    if (icono) lienzo.Icono(x, yy, lado, $"{e.Tipo}/{e.Id}", Colores.Texto, c);
                    else lienzo.Retrato(x, yy, lado, lado, e.Tipo, e.Id, Colores.Borde, c);
                    bool malTamano = tex != null && (tex.width != t.Ancho || tex.height != t.Alto);
                    string estado = tex == null ? "falta" : malTamano ? $"{tex.width}×{tex.height}" : "";
                    lienzo.Texto(pos[i].x, yy + lado + f * 0.1f, cw - f * 0.5f, f * 1.1f, e.Archivo, f * 0.6f, Colores.Texto, false, TextAnchor.UpperCenter, c);
                    lienzo.Texto(pos[i].x, yy + lado + f * 1.1f, cw - f * 0.5f, f * 1.1f, estado, f * 0.6f, Colores.Error, true, TextAnchor.UpperCenter, c);
                }
                y += f;
            }

            return y;
        }

        // ---------- Sonidos ----------

        float Sonidos(Transform c, float w, float f)
        {
            float y = 0, fila = f * 2;
            var esperados = CatalogoSonidos.Esperados(data).Concat(CatalogoSonidos.Propios(data).Select(CatalogoSonidos.Base)).Distinct().ToList();
            var sobran = Sonido.Variaciones.Keys.Where(k => !esperados.Contains(k)).ToList();
            int faltan = esperados.Count(n => !Sonido.Existe(n));
            lienzo.Texto(0, y, w, f * 2.6f, $"{esperados.Count - faltan} de {esperados.Count} sonidos. Faltan {faltan}: el juego sigue sin ellos." +
                (sobran.Count > 0 ? $" {sobran.Count} archivo(s) no corresponden a ningún evento." : ""), f * 0.8f, Colores.TextoTenue, false, TextAnchor.UpperLeft, c);
            y += f * 2.6f;
            if (Sonido.PistaActual is string pista && Sonido.Existe("musica/" + pista))
            {
                lienzo.Boton(0, y, "Parar la música", f * 0.75f, () => Sonido.Musica(""), true, c);
                y += f * 2.4f;
            }
            string carpeta = null;
            foreach (var n in esperados.Concat(sobran))
            {
                var dir = n.Substring(0, n.LastIndexOf('/'));
                if (dir != carpeta)
                {
                    carpeta = dir;
                    lienzo.Texto(0, y + f * 0.3f, w, f * 1.6f, "/sonidos/" + dir, f * 0.95f, Colores.Acento, true, TextAnchor.UpperLeft, c);
                    y += f * 2;
                }
                bool existe = Sonido.Existe(n), sobra = sobran.Contains(n);
                string nombre = n.Substring(n.LastIndexOf('/') + 1);
                string estado = sobra ? "no corresponde a ningún evento" : existe ? $"{Sonido.Variaciones[n].Count} archivo(s)" : "falta";
                string ruta = n;
                lienzo.Boton(0, y, "", f * 0.7f, () => { if (ruta.StartsWith("musica/")) Sonido.Musica(ruta.Substring(7)); else Sonido.Efecto(ruta); Dibujar(); },
                    existe, c, null, false, false, "iconos/continuar");
                lienzo.Texto(f * 3, y, w * 0.45f, fila, nombre, f * 0.8f, existe ? Colores.Texto : Colores.TextoTenue, existe, TextAnchor.MiddleLeft, c);
                lienzo.Texto(f * 3 + w * 0.45f, y, w * 0.5f - f * 3, fila, estado, f * 0.75f, sobra || !existe ? Colores.Error : Colores.Bien, false, TextAnchor.MiddleLeft, c);
                y += fila;
            }
            return y;
        }
    }
}
