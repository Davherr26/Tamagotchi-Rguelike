// Pantalla de combate provisional (rectángulos y texto). Solo dibuja: las reglas están en Juego.Core.
// Se redibuja entera tras cada acción y al cambiar el tamaño o la orientación de la pantalla.
// Sola (escena Combate) empieza con una elección de mascota y enemigo, como el combate de prueba de la web.
// Dentro de una expedición la crea PantallaMapa con el combate del nodo actual.
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;

namespace Juego
{
    public class PantallaCombate : MonoBehaviour
    {
        const int REGISTRO_MAX = 60;
        const float DURACION_AVISO = 2.5f;

        /// <summary>Si la crea el mapa: datos, expedición y qué hacer al pulsar Seguir al terminar.</summary>
        public GameData Data;
        public Expedicion Expedicion;
        public System.Action<Combate> AlTerminar;

        GameData data;
        string idioma;
        Lienzo lienzo;
        Vector2Int tamano;

        // Elección del combate de prueba.
        string mascota = "perro", enemigo = "paloma";
        bool campeon;

        Combate combate;
        int? seleccion;
        readonly List<string> registro = new();
        string aviso;
        float avisoHasta;
        /// <summary>Panel abierto: id de criatura, "mazo" o null.</summary>
        string panel;

        void Start()
        {
            data = Data ?? GameData.Cargar(a => Resources.Load<TextAsset>("Datos/" + Path.GetFileNameWithoutExtension(a)).text);
            idioma = data.Config.Idioma;
            lienzo = Lienzo.Crear(transform);
            if (Expedicion != null) Empezar();
            Dibujar();
        }

        void OnDestroy()
        {
            if (lienzo != null) Destroy(lienzo.Raiz.gameObject);
        }

        void Update()
        {
            var actual = new Vector2Int(Screen.width, Screen.height);
            bool avisoVencido = aviso != null && Time.time > avisoHasta;
            if (avisoVencido) aviso = null;
            if (actual != tamano || avisoVencido) Dibujar();
        }

        // ---------- Acciones ----------

        void Empezar()
        {
            var inicio = Combate.Iniciar(data, Expedicion?.EmpezarCombate() ?? new OpcionesCombate
            {
                Mascota = mascota,
                Enemigos = new() { enemigo },
                Campeones = campeon,
                Rng = new Rng((uint)System.Environment.TickCount),
            });
            combate = inicio.combate;
            var eventos = inicio.eventos;
            registro.Clear();
            seleccion = null;
            panel = null;
            Registrar(eventos);
        }

        void Registrar(List<Evento> eventos)
        {
            foreach (var e in eventos) registro.Add(Textos.Evento(e, combate, data, idioma));
            if (registro.Count > REGISTRO_MAX) registro.RemoveRange(0, registro.Count - REGISTRO_MAX);
            Dibujar();
        }

        void Avisar(string texto)
        {
            aviso = texto;
            avisoHasta = Time.time + DURACION_AVISO;
            Dibujar();
        }

        void Ejecutar(Accion a)
        {
            switch (a.Tipo)
            {
                case "seleccionar": seleccion = a.Indice; Dibujar(); break;
                case "jugar": seleccion = null; Registrar(combate.JugarCarta(a.Indice.Value, a.Objetivo)); break;
                case "rechazar": Avisar(a.Motivo); break;
                case "panel": panel = a.Id; Dibujar(); break;
            }
        }

        void Ordenar()
        {
            var orden = Interaccion.OrdenarMano(combate.Mazo.Mano, data);
            var mano = combate.Mazo.Mano;
            combate.Mazo.Mano = orden.Select(i => mano[i]).ToList();
            if (seleccion is int s) seleccion = orden.IndexOf(s);
            Dibujar();
        }

        void CambiarMano()
        {
            seleccion = null;
            Registrar(combate.CambiarMano());
        }

        void TerminarTurno()
        {
            seleccion = null;
            Registrar(combate.TerminarTurno());
        }

        // ---------- Dibujo ----------

        void Dibujar()
        {
            tamano = new Vector2Int(Screen.width, Screen.height);
            lienzo.Limpiar();
            var m = Medidas.De(Screen.width / Lienzo.Escala, Screen.height / Lienzo.Escala);
            lienzo.Rect(0, 0, m.W, m.H, Colores.Fondo, () => { seleccion = null; panel = null; Dibujar(); });
            if (combate == null) DibujarEleccion(m);
            else DibujarCombate(m);
        }

        /// <summary>Fila de botones que salta de línea si no cabe. Devuelve la y siguiente.</summary>
        float FilaBotones(Medidas m, float y, IEnumerable<(string texto, System.Action accion, bool marcado)> botones)
        {
            float x = m.Margen, alto = m.Letra * 2.2f;
            foreach (var (texto, accion, marcado) in botones)
            {
                float w = Lienzo.Ancho(texto, m.Letra, true) + m.Letra * 1.4f;
                if (x + w > m.W - m.Margen && x > m.Margen) { x = m.Margen; y += alto + m.Margen / 2; }
                x += lienzo.Boton(x, y, texto, m.Letra, accion, true, null, null, marcado) + m.Margen / 2;
            }
            return y + alto + m.Margen;
        }

        void DibujarEleccion(Medidas m)
        {
            float f = m.Letra, y = m.Margen;
            lienzo.Texto(m.Margen, y, m.W, f * 2, "Combate de prueba", f * 1.4f, Colores.Acento, true);
            y += f * 2.5f;
            lienzo.Texto(m.Margen, y, m.W, f * 1.6f, "Mascota", f, Colores.TextoTenue);
            y = FilaBotones(m, y + f * 1.5f, data.Mascotas.Select(x => (x.Nombre.T(idioma), (System.Action)(() => { mascota = x.Id; Dibujar(); }), x.Id == mascota)));
            lienzo.Texto(m.Margen, y, m.W, f * 1.6f, "Enemigo", f, Colores.TextoTenue);
            y = FilaBotones(m, y + f * 1.5f, data.Enemigos.Select(x => (x.Nombre.T(idioma), (System.Action)(() => { enemigo = x.Id; Dibujar(); }), x.Id == enemigo)));
            y = FilaBotones(m, y, new[] { (campeon ? "Campeón: sí" : "Campeón: no", (System.Action)(() => { campeon = !campeon; Dibujar(); }), campeon) });
            lienzo.Boton(m.Margen, y + m.Margen, "Empezar combate", f * 1.2f, () => { Empezar(); Dibujar(); });
        }

        void DibujarCombate(Medidas m)
        {
            float f = m.Letra, M = m.Margen;

            // Barra superior: ronda, orden de turnos y salir.
            lienzo.Texto(M, M, m.W / 2, f * 1.8f, $"Ronda {combate.Ronda}", f * 1.2f, Colores.Acento, true);
            float wSalir = Lienzo.Ancho("Elegir otro combate", f * 0.8f, true) + f * 1.2f;
            if (Expedicion == null) lienzo.Boton(m.W - M - wSalir, M, "Elegir otro combate", f * 0.8f, () => { combate = null; Dibujar(); }, true, null, wSalir);
            var turnos = string.Join(" → ", combate.Orden.Select((id, i) => i == combate.Turno ? $"[{Textos.Nombre(combate, data, id, idioma)}]" : Textos.Nombre(combate, data, id, idioma)));
            lienzo.Texto(M, M + f * 2.2f, m.W - M * 2, f * 1.4f, "Turnos: " + turnos, f * 0.8f, Colores.TextoTenue);
            float arriba = M + f * 3.8f;

            // Abajo: botones, mano y registro.
            float altoBoton = f * 0.9f * 2.2f;
            float yBotones = m.H - M - altoBoton;
            var cfg = data.Animaciones.Carta;
            float cartaH = m.H * cfg.AltoMaxPantalla, cartaW = cartaH / cfg.Proporcion;
            if (m.Vertical && cartaW > m.W * cfg.AnchoMaxVertical) { cartaW = m.W * cfg.AnchoMaxVertical; cartaH = cartaW * cfg.Proporcion; }
            float yMano = yBotones - M - cartaH;
            float altoRegistro = (m.Vertical ? 5 : 4) * f * 0.8f * 1.25f;
            float yRegistro = yMano - cartaH * 0.25f - M - altoRegistro;

            DibujarCriaturas(m, arriba, yRegistro - M);
            DibujarRegistro(m, yRegistro, altoRegistro);
            DibujarMano(m, yMano, cartaW, cartaH);
            DibujarBotones(m, yBotones);

            if (aviso != null)
                lienzo.Texto(M, yMano - cartaH * 0.25f - f * 2, m.W - M * 2, f * 1.6f, aviso, f, Colores.Error, true, TextAnchor.MiddleCenter);
            if (panel == "mazo") DibujarMazo(m);
            else if (panel != null) DibujarPanelCriatura(m, panel);
            if (combate.Resultado != null) DibujarFin(m);
        }

        void DibujarCriaturas(Medidas m, float arriba, float abajo)
        {
            var vivas = combate.Combatientes.Where(c => c.Invocador == null || c.Salud > 0).ToList();
            var lado = vivas.Where(c => c.Bando == "mascota").ToList();
            var enemigos = vivas.Where(c => c.Bando == "enemigo").ToList();
            if (m.Vertical)
            {
                float medio = (arriba + abajo) / 2;
                Fila(m, enemigos, 0, m.W, arriba, medio - m.Margen / 2);
                Fila(m, lado, 0, m.W, medio + m.Margen / 2, abajo);
            }
            else
            {
                Fila(m, lado, 0, m.W * 0.45f, arriba, abajo);
                Fila(m, enemigos, m.W * 0.45f, m.W, arriba, abajo);
            }
        }

        /// <summary>Una fila de criaturas centrada en la zona [x0, x1] × [y0, y1].</summary>
        void Fila(Medidas m, List<Combatiente> criaturas, float x0, float x1, float y0, float y1)
        {
            if (criaturas.Count == 0) return;
            float M = m.Margen, n = criaturas.Count;
            float w = Mathf.Min(m.Letra * 11, (x1 - x0 - M * (n + 1)) / n);
            float h = y1 - y0;
            float x = (x0 + x1) / 2 - (w * n + M * (n - 1)) / 2;
            foreach (var c in criaturas)
            {
                DibujarCriatura(m, c, x, y0, w, h);
                x += w + M;
            }
        }

        void DibujarCriatura(Medidas m, Combatiente c, float x, float y, float w, float h)
        {
            float f = m.Letra, pad = f * 0.4f;
            bool esObjetivo = seleccion is int s && Interaccion.ObjetivosValidos(combate, data, s).Contains(c.Id);
            bool actua = combate.Resultado == null && combate.Actor == c;
            var borde = esObjetivo ? Colores.Acento : actua ? Colores.Texto : Colores.Borde;
            var caja = lienzo.Caja(x, y, w, h, Colores.Panel, borde, esObjetivo ? 4 : 2, () => Ejecutar(Interaccion.TocarCriatura(seleccion, combate, data, c.Id)));
            var t = caja.transform;
            var (_, color, _) = Textos.Def(data, c);

            // Lo de abajo tiene alto fijo; el cuadro de color usa lo que sobra.
            var estados = c.Estados.Select(kv => $"{data.Estado(kv.Key).Nombre.T(idioma)} {kv.Value}")
                .Concat(c.Inmunidades.Select(kv => $"inmune a {data.Estado(kv.Key).Nombre.T(idioma)} ({kv.Value})")).ToList();
            float altoEstados = estados.Count > 0 ? f * 0.75f * 1.2f * Mathf.Min(4, estados.Count) : 0;
            float altoTextos = f * 1.4f + (f * 0.6f + f * 0.9f) * 2 + f * 0.9f + altoEstados;
            float lado = Mathf.Max(f, Mathf.Min(w - pad * 2, h - pad * 3 - altoTextos));
            lienzo.Rect((w - lado) / 2, pad, lado, lado, c.Salud > 0 ? Colores.Hex(color) : Colores.Borde, null, t).GetComponent<UnityEngine.UI.Image>().raycastTarget = false;
            float cy = pad * 2 + lado;
            lienzo.Texto(pad, cy, w - pad * 2, f * 1.4f, Textos.Nombre(combate, data, c.Id, idioma), f, Colores.Texto, true, TextAnchor.UpperCenter, t);
            cy += f * 1.4f;
            cy = Barra(t, pad, cy, w - pad * 2, f, c.Salud, c.VidaMaxima, Colores.Vida, $"Vida {c.Salud}/{c.VidaMaxima}");
            cy = Barra(t, pad, cy, w - pad * 2, f, c.Concentracion, c.ConcentracionMax, Colores.Concentracion, $"Concentración {c.Concentracion}/{c.ConcentracionMax}");
            int armadura = c.ArmaduraBase + c.Armadura;
            lienzo.Texto(pad, cy, w - pad * 2, f * 0.9f, armadura > 0 ? $"Armadura {armadura}" : "", f * 0.7f, Colores.TextoTenue, false, TextAnchor.UpperLeft, t);
            cy += f * 0.9f;
            if (estados.Count > 0)
                lienzo.Texto(pad, cy, w - pad * 2, altoEstados, string.Join(", ", estados), f * 0.7f, Colores.Acento, false, TextAnchor.UpperLeft, t);
            if (c.Salud <= 0) lienzo.Texto(0, 0, w, h, "Fuera de combate", f, Colores.Error, true, TextAnchor.MiddleCenter, t);
        }

        float Barra(Transform padre, float x, float y, float w, float f, int valor, int max, Color color, string texto)
        {
            float alto = f * 0.6f;
            lienzo.Rect(x, y, w, alto, Colores.Barra, null, padre).GetComponent<UnityEngine.UI.Image>().raycastTarget = false;
            if (max > 0 && valor > 0) lienzo.Rect(x, y, w * Mathf.Min(1, (float)valor / max), alto, color, null, padre).GetComponent<UnityEngine.UI.Image>().raycastTarget = false;
            lienzo.Texto(x, y + alto, w, f * 0.9f, texto, f * 0.65f, Colores.TextoTenue, false, TextAnchor.UpperRight, padre);
            return y + alto + f * 0.9f;
        }

        void DibujarRegistro(Medidas m, float y, float alto)
        {
            float f = m.Letra * 0.8f;
            int caben = Mathf.Max(1, Mathf.FloorToInt(alto / (f * 1.25f)));
            lienzo.Rect(m.Margen, y, m.W - m.Margen * 2, alto, Colores.Panel).GetComponent<UnityEngine.UI.Image>().raycastTarget = false;
            lienzo.Texto(m.Margen * 1.5f, y, m.W - m.Margen * 3, alto, string.Join("\n", registro.Skip(Mathf.Max(0, registro.Count - caben))), f, Colores.TextoTenue);
        }

        void DibujarMano(Medidas m, float y, float w, float h)
        {
            var mano = combate.Mazo.Mano;
            int n = mano.Count;
            if (n == 0) return;
            float paso = n > 1 ? Mathf.Min(w + m.Margen / 2, (m.W - m.Margen * 2 - w) / (n - 1)) : 0;
            float x0 = m.W / 2 - (w + paso * (n - 1)) / 2;
            // La seleccionada se dibuja la última (encima) y sube un poco.
            var orden = Enumerable.Range(0, n).OrderBy(i => i == seleccion ? 1 : 0).ToList();
            foreach (int i in orden) DibujarCarta(m, i, x0 + paso * i, i == seleccion ? y - h * 0.25f : y, w, h);
        }

        void DibujarCarta(Medidas m, int i, float x, float y, float w, float h)
        {
            var carta = data.Carta(combate.Mazo.Mano[i]);
            bool jugable = Interaccion.MotivoBloqueo(combate, data, i, idioma) == null;
            var color = carta.Tipo == "ataque" ? Colores.Ataque : Colores.Magia;
            var caja = lienzo.Caja(x, y, w, h, jugable ? Colores.PanelClaro : Colores.Panel, i == seleccion ? Colores.Acento : color, i == seleccion ? 4 : 3,
                () => Ejecutar(Interaccion.TocarCarta(seleccion, combate, data, i)));
            // Sin transparencia: las cartas se superponen y no debe verse la de detrás.
            var tinta = jugable ? Colores.Texto : Colores.TextoTenue;
            var t = caja.transform;
            float pad = w * 0.07f, fs = Mathf.Max(9, w / 9);
            lienzo.Texto(w - pad - fs * 1.5f, pad, fs * 1.5f, fs * 1.4f, combate.Coste(combate.Mascota, carta).ToString(), fs * 1.1f, jugable ? Colores.Acento : Colores.TextoTenue, true, TextAnchor.UpperRight, t);
            var nombre = lienzo.Texto(pad, pad, w - pad * 2 - fs * 1.6f, fs * 2.6f, carta.Nombre.T(idioma), fs, tinta, true, TextAnchor.UpperLeft, t);
            float cy = pad + Mathf.Min(fs * 2.6f, nombre.preferredHeight) + 2;
            lienzo.Texto(pad, cy, w - pad * 2, fs * 1.1f, carta.Tipo == "ataque" ? "Ataque · fin de turno" : "Magia", fs * 0.7f, Colores.TextoTenue, false, TextAnchor.UpperLeft, t);
            cy += fs * 1.1f;
            var efectos = string.Join("\n", carta.Efectos.Select(e => Textos.Efecto(e, data, idioma)));
            lienzo.Texto(pad, cy, w - pad * 2, h - cy - pad, efectos, fs * 0.78f, tinta, false, TextAnchor.UpperLeft, t);
        }

        void DibujarBotones(Medidas m, float y)
        {
            float s = m.Letra * 0.9f, x = m.Margen;
            x += lienzo.Boton(x, y, "Ordenar", s, Ordenar) + m.Margen / 2;
            lienzo.Boton(x, y, "Cambiar mano", s, CambiarMano, Interaccion.MotivoCambioMano(combate) == null);
            string mazo = $"Mazo {combate.Mazo.Robo.Count}";
            float wMazo = Lienzo.Ancho(mazo, s, true) + s * 1.4f;
            lienzo.Boton(m.W - m.Margen - wMazo, y, mazo, s, () => { panel = "mazo"; Dibujar(); });
            float wFin = Lienzo.Ancho("Terminar turno", s, true) + s * 1.4f;
            lienzo.Boton(m.W - m.Margen - wMazo - m.Margen / 2 - wFin, y, "Terminar turno", s, TerminarTurno, combate.Resultado == null && combate.Actor == combate.Mascota);
        }

        /// <summary>Ventana centrada con título, texto y un botón Cerrar.</summary>
        void Dialogo(Medidas m, string titulo, string texto)
        {
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen * 2, f * 26), h = Mathf.Min(m.H - m.Margen * 2, f * 24);
            float x = (m.W - w) / 2, y = (m.H - h) / 2;
            lienzo.Rect(0, 0, m.W, m.H, new Color(0, 0, 0, 0.6f), () => { panel = null; Dibujar(); });
            var t = lienzo.Caja(x, y, w, h, Colores.Panel, Colores.Borde, 2, () => { }).transform;
            lienzo.Texto(f, f, w - f * 2, f * 1.8f, titulo, f * 1.2f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            lienzo.Texto(f, f * 3, w - f * 2, h - f * 6.5f, texto, f * 0.85f, Colores.Texto, false, TextAnchor.UpperLeft, t);
            lienzo.Boton(f, h - f * 3.2f, "Cerrar", f, () => { panel = null; Dibujar(); }, true, t);
        }

        void DibujarMazo(Medidas m)
        {
            // Solo qué cartas quedan, no su orden.
            var robo = combate.Mazo.Robo;
            var lineas = robo.GroupBy(id => data.Carta(id).Nombre.T(idioma)).OrderBy(g => g.Key).Select(g => $"{g.Key} ×{g.Count()}");
            Dialogo(m, $"Mazo ({robo.Count})", robo.Count > 0 ? string.Join("\n", lineas) : "No quedan cartas por robar.");
        }

        void DibujarPanelCriatura(Medidas m, string id)
        {
            var c = combate.Combatiente(id);
            var (_, _, pasivas) = Textos.Def(data, c);
            var lineas = new List<string>
            {
                $"Vida {c.Salud}/{c.VidaMaxima} · Concentración {c.Concentracion}/{c.ConcentracionMax}",
                $"Velocidad {combate.Velocidad(c)} · Armadura {c.ArmaduraBase + c.Armadura}",
            };
            if (pasivas.Count > 0) lineas.Add("\nPasivas:\n" + string.Join("\n", pasivas.Select(p => $"• {p.Nombre.T(idioma)}: {p.Descripcion.T(idioma)}")));
            if (c.Estados.Count > 0)
                lineas.Add("\nEstados:\n" + string.Join("\n", c.Estados.Select(kv => { var e = data.Estado(kv.Key); return $"• {e.Nombre.T(idioma)} {kv.Value}: {e.Descripcion.T(idioma)}"; })));
            if (c.Inmunidades.Count > 0)
                lineas.Add("\nInmune a:\n" + string.Join("\n", c.Inmunidades.Select(kv => $"• {data.Estado(kv.Key).Nombre.T(idioma)} ({kv.Value} turnos)")));
            Dialogo(m, Textos.Nombre(combate, data, id, idioma), string.Join("\n", lineas));
        }

        void DibujarFin(Medidas m)
        {
            float f = m.Letra;
            lienzo.Rect(0, 0, m.W, m.H, new Color(0, 0, 0, 0.65f), () => { });
            bool victoria = combate.Resultado == "victoria";
            float y = m.H * 0.35f;
            lienzo.Texto(0, y, m.W, f * 3, victoria ? "¡Victoria!" : "Derrota", f * 2.2f, victoria ? Colores.Bien : Colores.Error, true, TextAnchor.MiddleCenter);
            lienzo.Texto(0, y + f * 3, m.W, f * 1.6f, $"Vida: {combate.Mascota.Salud}/{combate.Mascota.VidaMaxima}", f, Colores.Texto, false, TextAnchor.MiddleCenter);
            float w = Lienzo.Ancho("Elegir otro combate", f, true) + f * 1.4f;
            if (Expedicion != null)
            {
                lienzo.Boton((m.W - w) / 2, y + f * 5.5f, "Seguir", f, () => AlTerminar(combate), true, null, w);
                return;
            }
            lienzo.Boton((m.W - w) / 2, y + f * 5.5f, "Otra vez", f, () => { Empezar(); Dibujar(); }, true, null, w);
            lienzo.Boton((m.W - w) / 2, y + f * 8.5f, "Elegir otro combate", f, () => { combate = null; Dibujar(); }, true, null, w);
        }
    }
}
