// Pantalla del mapa provisional (rectángulos y texto). Solo dibuja: las reglas están en Juego.Core (Expedicion).
// La crea PantallaCasa con la expedición; al terminar, "Volver a casa" la devuelve para cobrarla.
// Guarda la expedición tras cada acción; si se abre con un combate pendiente, entra directo a él.
// En horizontal el mapa va de izquierda a derecha, como en la web; en vertical, de arriba abajo, para que quepa sin desplazarlo.
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace Juego
{
    public class PantallaMapa : MonoBehaviour
    {
        /// <summary>Puestos por PantallaCasa al salir.</summary>
        public GameData Data;
        public Expedicion Expedicion;
        public System.Action<Expedicion> AlVolver;
        public System.Action AlAbandonar, AlSalirAlMenu;

        GameData data;
        string idioma => Partida.Idioma(data);
        Lienzo lienzo;
        Vector2Int tamano;

        Expedicion exp;
        PantallaCombate combate;
        bool leyenda;

        void Start()
        {
            data = Data;
            exp = Expedicion;
            lienzo = Lienzo.Crear(transform);
            Dibujar();
            if (exp.Pendiente == "combate" && exp.Resultado == null) EmpezarCombate();
        }

        void OnDestroy()
        {
            if (combate != null) Destroy(combate);
            if (lienzo != null) Destroy(lienzo.Raiz.gameObject);
        }

        void Update()
        {
            if (combate == null && new Vector2Int(Screen.width, Screen.height) != tamano) Dibujar();
        }

        // ---------- Acciones ----------

        void Elegir(Nodo n)
        {
            exp.Entrar(n);
            Guardar();
            if (exp.Pendiente == "evento" && exp.Evento(data).Sonido is string son) Sonido.Efecto("ui/" + son);
            if (exp.Pendiente == "combate") EmpezarCombate();
            else Dibujar();
        }

        /// <summary>El combate usa su propia pantalla; al pulsar Seguir vuelve aquí con el resultado.</summary>
        void EmpezarCombate()
        {
            lienzo.Raiz.gameObject.SetActive(false);
            combate = gameObject.AddComponent<PantallaCombate>();
            combate.Data = data;
            combate.Expedicion = exp;
            combate.AlSalirAlMenu = AlSalirAlMenu;
            combate.AlTerminar = c =>
            {
                exp.TerminarCombate(data, c.Resultado, c.Mascota.Salud);
                Guardar();
                Destroy(combate);
                combate = null;
                lienzo.Raiz.gameObject.SetActive(true);
                Dibujar();
            };
        }

        void Hacer(System.Action accion)
        {
            accion();
            Guardar();
            Dibujar();
        }

        void Guardar() => Partida.Ranuras.GuardarExpedicion(exp);

        void Pausa()
        {
            var extra = exp.Resultado != null ? new (string, System.Action, bool)[0] : new[] { ("Abandonar la expedición", (System.Action)(() =>
                PantallaDialogo.Confirmar(gameObject, "Abandonar la expedición", "Vuelves a casa sin nada de lo ganado en esta expedición.", "Abandonar", AlAbandonar)), true) };
            PantallaDialogo.Pausa(gameObject, Guardar, AlSalirAlMenu, Dibujar, extra);
        }

        // ---------- Dibujo ----------

        void Dibujar()
        {
            tamano = new Vector2Int(Screen.width, Screen.height);
            lienzo.Limpiar();
            var m = Medidas.De(Screen.width / Lienzo.Escala, Screen.height / Lienzo.Escala);
            lienzo.Rect(0, 0, m.W, m.H, Colores.Fondo);
            var ruta = data.Recorridos.First(r => r.Id == exp.Ruta);
            if (lienzo.Fondo(0, 0, m.W, m.H, ruta.Id) is RawImage fondo) fondo.color = new Color(1, 1, 1, 0.5f);
            if (combate == null) Sonido.Musica(ruta.Musica);
            DibujarMapa(m, DibujarBarra(m));
            if (leyenda) DibujarLeyenda(m);
            else if (exp.Resultado != null) DibujarFin(m);
            else if (exp.ResultadoEvento != null) DibujarResultadoEvento(m);
            else if (exp.Pendiente == "evento") DibujarEvento(m);
            else if (exp.Pendiente == "tesoro") DibujarTesoro(m);
            else if (exp.Pendiente == "tienda") Dialogo(m, NombreNodo(), "Próximamente: aquí podrás comprar objetos.", ("Seguir", () => Hacer(exp.SalirTienda)));
            else if (exp.Pendiente == "progresion") DibujarProgresion(m);
        }

        /// <summary>Ruta, vida, dinero y lo que espera en el próximo combate. Devuelve dónde empieza el mapa.</summary>
        float DibujarBarra(Medidas m)
        {
            float f = m.Letra, M = m.Margen;
            lienzo.Texto(M, M, m.W / 2, f * 1.8f, data.Recorridos.First(r => r.Id == exp.Ruta).Nombre.T(idioma), f * 1.15f, Colores.Acento, true);
            var ic = ArteJuego.Iconos;
            float w = Lienzo.AnchoBoton("Leyenda", f * 0.8f, ic["leyenda"]);
            lienzo.Boton(m.W - M - w, M, "Leyenda", f * 0.8f, () => { leyenda = true; Dibujar(); }, true, null, w, false, false, ic["leyenda"]);
            float wp = Lienzo.AnchoBoton("Pausa", f * 0.8f, ic["pausa"]);
            lienzo.Boton(m.W - M - w - M / 2 - wp, M, "Pausa", f * 0.8f, Pausa, true, null, wp, false, false, ic["pausa"]);
            float wd = Lienzo.AnchoBoton("Datos", f * 0.8f, ic["datos"]);
            lienzo.Boton(m.W - M - w - wp - M - wd, M, "Datos", f * 0.8f, () => PantallaDatos.Mostrar(gameObject), true, null, wd, false, false, ic["datos"]);
            var linea = $"Vida {exp.Salud}/{exp.VidaMaxima} · Dinero {exp.Dinero}";
            if (exp.Objetos.Count > 0) linea += $" · Objetos {exp.Objetos.Count}";
            if (exp.EstadosPendientes.Count > 0)
                linea += " · Próximo combate: " + string.Join(", ", exp.EstadosPendientes.Select(kv => $"{data.Estado(kv.Key).Nombre.T(idioma)} {kv.Value}"));
            lienzo.Texto(M, M + f * 2.2f, m.W - M * 2, f * 2.6f, linea, f * 0.9f, Colores.Texto);
            float abajo = M + f * 4.6f;
            lienzo.Rect(0, abajo, m.W, 1, Colores.Borde);
            return abajo + M;
        }

        void DibujarMapa(Medidas m, float arriba)
        {
            float f = m.Letra, M = m.Margen;
            int columnas = (int)exp.Mapa.Max(n => n.X) + 1, franjas = (int)exp.Mapa.Max(n => n.Y) + 1;
            // Eje del recorrido (columnas) y eje de las franjas, según la orientación.
            float largo = m.Vertical ? m.H - arriba - M : m.W - M * 2;
            float ancho = m.Vertical ? m.W - M * 2 : m.H - arriba - M;
            float paso = largo / columnas, franja = Mathf.Min(ancho / franjas, f * 8);
            float lado = Mathf.Min(paso * 0.72f, franja * 0.6f, f * 3);
            float inicioFranjas = (ancho - franja * franjas) / 2;
            Vector2 Pos(Nodo n)
            {
                float a = (float)(n.X + 0.5) * paso, b = inicioFranjas + (float)(n.Y + 0.5) * franja;
                return m.Vertical ? new Vector2(M + b, arriba + a) : new Vector2(M + a, arriba + b);
            }

            var disponibles = exp.Disponibles();
            var actual = exp.Actual;
            // Una unión está recorrida si sus dos nodos aparecen seguidos en el camino.
            bool Usada(string a, string b) => exp.Camino.Where((id, i) => id == a && i + 1 < exp.Camino.Count && exp.Camino[i + 1] == b).Any();
            foreach (var n in exp.Mapa)
                foreach (var id in n.Siguientes)
                {
                    Vector2 a = Pos(n), b = Pos(exp.NodoPorId(id));
                    bool u = Usada(n.Id, id);
                    lienzo.Linea(a.x, a.y, b.x, b.y, u ? 5 : 3, u ? Colores.Acento : Colores.Borde);
                }

            foreach (var n in exp.Mapa)
            {
                var p = Pos(n);
                var tipo = data.Nodos.First(t => t.Id == n.Tipo);
                bool puede = disponibles.Contains(n), esActual = n == actual;
                float s = n.Tipo == "jefe" || n.Tipo == "miniboss" ? lado * 1.2f : lado;
                var color = Colores.Hex(tipo.Icono.Color);
                if (exp.Camino.Contains(n.Id) && !esActual) color = Color.Lerp(color, Colores.Fondo, 0.55f);
                var borde = esActual ? Colores.Texto : puede ? Colores.Acento : Colores.Borde;
                lienzo.Caja(p.x - s / 2, p.y - s / 2, s, s, color, borde, esActual || puede ? 4 : 1, puede ? () => Elegir(n) : null);
                lienzo.Icono(p.x - s / 2, p.y - s / 2, s, "ui/" + tipo.Id, Colores.Texto, null, 0.6f);
            }
        }

        string NombreNodo() => data.Nodos.First(t => t.Id == exp.Actual.Tipo).Nombre.T(idioma);

        /// <summary>Ventana centrada con título, texto y opciones (cada una, un botón que ocupa todo el ancho).</summary>
        void Dialogo(Medidas m, string titulo, string texto, params (string texto, System.Action accion)[] opciones)
        {
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen * 2, f * 28);
            float altoTexto = f * 0.95f * 1.3f * Mathf.Max(2, Lineas(texto, f * 0.95f, w - f * 2));
            float altoOpcion = f * 3.4f;
            float h = f * 3.4f + altoTexto + opciones.Length * (altoOpcion + f * 0.5f) + f * 0.6f;
            float x = (m.W - w) / 2, y = Mathf.Max(m.Margen, (m.H - h) / 2);
            lienzo.Rect(0, 0, m.W, m.H, new Color(0, 0, 0, 0.6f), () => { });
            var t = lienzo.Caja(x, y, w, h, Colores.Panel, Colores.Acento, 2, () => { }).transform;
            lienzo.Texto(f, f, w - f * 2, f * 1.8f, titulo, f * 1.2f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            lienzo.Texto(f, f * 3, w - f * 2, altoTexto, texto, f * 0.95f, Colores.Texto, false, TextAnchor.UpperLeft, t);
            float oy = f * 3.4f + altoTexto;
            foreach (var (txt, accion) in opciones)
            {
                var caja = lienzo.Caja(f, oy, w - f * 2, altoOpcion, accion != null ? Colores.PanelClaro : Colores.Panel, Colores.Borde, 2, accion, t);
                lienzo.Texto(f * 0.6f, 0, w - f * 3.2f, altoOpcion, txt, f * 0.85f, accion != null ? Colores.Texto : Colores.TextoTenue, false, TextAnchor.MiddleLeft, caja.transform);
                oy += altoOpcion + f * 0.5f;
            }
        }

        /// <summary>Líneas aproximadas que ocupa un texto en ese ancho (para dar alto a la ventana).</summary>
        static int Lineas(string texto, float tamano, float ancho) =>
            texto.Split('\n').Sum(l => Mathf.Max(1, Mathf.CeilToInt(Lienzo.Ancho(l, tamano) / ancho)));

        void DibujarEvento(Medidas m)
        {
            var evento = exp.Evento(data);
            Dialogo(m, evento.Nombre.T(idioma), evento.Texto.T(idioma),
                evento.Opciones.Select((o, i) => (o.Texto.T(idioma), (System.Action)(() => Hacer(() => exp.ElegirOpcion(data, i))))).ToArray());
        }

        /// <summary>Tras elegir: qué pasó (ya está aplicado).</summary>
        void DibujarResultadoEvento(Medidas m)
        {
            var evento = exp.Evento(data);
            var opcion = evento.Opciones[exp.ResultadoEvento.Value];
            var lineas = opcion.Efectos.Select(ef => ef.Tipo == "curar" ? $"Recuperas el {ef.Porcentaje} % de la vida."
                : ef.Tipo == "perderVida" ? $"Pierdes {ef.Cantidad} de vida." : $"{data.Estado(ef.Estado).Nombre.T(idioma)} {ef.Cantidad} en el próximo combate.").ToList();
            Dialogo(m, evento.Nombre.T(idioma),
                $"Elegiste: {opcion.Texto.T(idioma)}\n\n{(lineas.Count > 0 ? string.Join("\n", lineas) : "No pasa nada.")}\nVida {exp.Salud}/{exp.VidaMaxima}",
                ("Seguir", () => Hacer(exp.CerrarResultadoEvento)));
        }

        void DibujarTesoro(Medidas m)
        {
            var n = exp.Actual;
            var objeto = data.Objetos.FirstOrDefault(o => o.Id == n.Objeto);
            var texto = objeto != null
                ? $"Encuentras: {objeto.Nombre.T(idioma)} (especial de zona).\n{objeto.Descripcion.T(idioma)}"
                : $"Encuentras {n.Dinero} de dinero.";
            Dialogo(m, NombreNodo(), texto, ("Recoger", () => Hacer(exp.AbrirTesoro)));
        }

        void DibujarProgresion(Medidas m)
        {
            var ruta = data.Recorridos.First(r => r.Id == exp.Ruta);
            Dialogo(m, NombreNodo(), $"Has superado {ruta.Nombre.T(idioma)}. Llevas {exp.Dinero} de dinero.",
                ("Seguir a la siguiente zona (próximamente)", null),
                ("Volver a casa (conservas lo ganado)", () => Hacer(exp.VolverACasa)));
        }

        void DibujarFin(Medidas m)
        {
            bool derrota = exp.Resultado == "derrota";
            var texto = derrota
                ? $"Pierdes el {data.Balance.PerdidaDineroDerrota} % del dinero ganado y todos los objetos. Te quedan: {exp.Dinero}"
                : $"Dinero conseguido: {exp.Dinero}" + (exp.Objetos.Count > 0
                    ? "\nObjetos: " + string.Join(", ", exp.Objetos.Select(id => data.Objetos.First(o => o.Id == id).Nombre.T(idioma)))
                    : "");
            Dialogo(m, derrota ? "Derrota en la expedición" : "¡De vuelta a casa!", texto, ("Volver a casa", () => AlVolver(exp)));
        }

        /// <summary>Cada tipo de nodo con su color e icono, como en el mapa.</summary>
        void DibujarLeyenda(Medidas m)
        {
            float f = m.Letra, fila = f * 2.1f, w = Mathf.Min(m.W - m.Margen * 2, f * 28);
            float h = f * 3.4f + data.Nodos.Count * fila + f * 3.4f;
            float x = (m.W - w) / 2, y = Mathf.Max(m.Margen, (m.H - h) / 2);
            lienzo.Rect(0, 0, m.W, m.H, new Color(0, 0, 0, 0.6f), () => { });
            var t = lienzo.Caja(x, y, w, h, Colores.Panel, Colores.Acento, 2, () => { }).transform;
            lienzo.Texto(f, f, w - f * 2, f * 1.8f, "Leyenda", f * 1.2f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            float fy = f * 3.2f, s = f * 1.6f;
            foreach (var tp in data.Nodos)
            {
                lienzo.Caja(f, fy, s, s, Colores.Hex(tp.Icono.Color), Colores.Borde, 1, null, t);
                lienzo.Icono(f, fy, s, "ui/" + tp.Id, Colores.Texto, t, 0.7f);
                lienzo.Texto(f * 1.6f + s, fy, w - s - f * 2.6f, fila, $"<b>{tp.Nombre.T(idioma)}</b>: {tp.Descripcion.T(idioma)}", f * 0.8f, Colores.Texto, false, TextAnchor.UpperLeft, t);
                fy += fila;
            }
            lienzo.Boton(f, h - f * 3, "Cerrar", f, () => Hacer(() => leyenda = false), true, t);
        }
    }
}
