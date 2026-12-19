// Pantalla de casa provisional (rectángulos y texto). Solo dibuja: las reglas están en Juego.Core (Casa, Cuidado).
// La crea el menú con una ranura activa: nueva partida (elegir mascota), cuidados, mazo, cambiar mascota y salir
// de expedición. Guarda la casa tras cada acción; al abrir, sigue la expedición guardada o cobra la ya terminada.
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Juego
{
    public class PantallaCasa : MonoBehaviour
    {
        static readonly Dictionary<string, string> NOMBRE_NECESIDAD = new() { ["hambre"] = "Hambre", ["higiene"] = "Higiene", ["sueno"] = "Sueño", ["felicidad"] = "Felicidad" };
        /// <summary>Cada cuidado (data/cuidados.json): su animación de /arte y su sonido de /sonidos/casa.</summary>
        static readonly Dictionary<string, (string animacion, string sonido)> CUIDADO = new()
        {
            ["comer"] = ("comiendo", "comer"), ["banar"] = ("bañándose", "banarse"), ["dormir"] = ("durmiendo", "dormir"), ["jugar"] = ("jugando", "jugar"),
        };
        /// <summary>Segundos que dura la animación de un cuidado antes de volver a la del ánimo.</summary>
        const float DURA_CUIDADO = 2.5f;

        /// <summary>Puestos por el menú.</summary>
        public GameData Data;
        public System.Action AlSalirAlMenu;

        GameData data;
        string idioma => Partida.Idioma(data);
        Lienzo lienzo;
        Vector2Int tamano;
        float redibujarEn;

        Casa casa;
        PantallaMapa mapa;
        /// <summary>Panel abierto: "mascotas", "mazo", "objetos" o null.</summary>
        string panel;
        /// <summary>Al salir de expedición: ruta elegida y posiciones en casa.Objetos de los que se llevan.</summary>
        string rutaSalida;
        readonly List<int> llevar = new();
        /// <summary>Al volver con más objetos de los que caben: posiciones de los que se desechan.</summary>
        readonly List<int> desechar = new();
        /// <summary>Animación del último cuidado; y cuántas necesidades estaban mal en el último dibujo (para avisar si sube).</summary>
        EstadoAnimacion animacion;
        int malas = -1;

        static double Ahora => Partida.Ahora;
        static Ranuras R => Partida.Ranuras;

        void Start()
        {
            data = Data;
            lienzo = Lienzo.Crear(transform);
            casa = R.LeerCasa(data);
            var exp = casa == null ? null : R.LeerExpedicion(data);
            // Terminada pero sin cobrar: el juego se cerró a mitad del cobro, que se repite sin duplicar.
            if (exp?.Resultado != null) R.TerminarExpedicion(exp, casa, data);
            else if (exp != null) AbrirMapa(exp);
            Dibujar();
        }

        void OnDestroy()
        {
            if (mapa != null) Destroy(mapa);
            if (lienzo != null) Destroy(lienzo.Raiz.gameObject);
        }

        void Update()
        {
            // Las necesidades bajan con el tiempo: se redibuja cada minuto.
            if (mapa == null && (new Vector2Int(Screen.width, Screen.height) != tamano || Time.time > redibujarEn)) Dibujar();
        }

        Mascota Def(string id) => data.Mascotas.First(x => x.Id == id);

        void Hacer(System.Action accion)
        {
            accion();
            if (casa != null) R.GuardarCasa(casa);
            Dibujar();
        }

        // ---------- Acciones ----------

        /// <summary>El mapa usa su propia pantalla; al volver se cobra la expedición.</summary>
        void Salir(string ruta)
        {
            var azar = new System.Random();
            long semilla = azar.Next();
            // La semilla identifica la expedición al cobrarla: nunca la misma que la última cobrada.
            while (semilla == casa.UltimaExpedicion) semilla = azar.Next();
            var (condiciones, vida) = casa.Salida(data, semilla, Ahora);
            // Los objetos elegidos siguen en casa hasta cobrar la expedición (así un cierre a mitad no los pierde ni duplica).
            var objetos = llevar.Where(i => i < casa.Objetos.Count).Select(i => casa.Objetos[i]).ToList();
            var exp = Expedicion.Crear(data, ruta, casa.MascotaActiva, semilla, casa.MazoDe(data, casa.MascotaActiva), condiciones, vida, objetos, casa.MalaSuerte);
            llevar.Clear();
            // Se guarda enseguida: si el juego se cierra en el mapa, al abrir se sigue la expedición.
            R.GuardarCasa(casa);
            R.GuardarExpedicion(exp);
            AbrirMapa(exp);
        }

        void AbrirMapa(Expedicion exp)
        {
            lienzo.Raiz.gameObject.SetActive(false);
            mapa = gameObject.AddComponent<PantallaMapa>();
            mapa.Data = data;
            mapa.Expedicion = exp;
            mapa.AlSalirAlMenu = AlSalirAlMenu;
            mapa.AlVolver = e => CerrarMapa(() =>
            {
                if (e.Dinero > 0) Sonido.Efecto("ui/monedas");
                R.TerminarExpedicion(e, casa, data);
            });
            // Abandonar se cobra como una expedición vacía: así los objetos que se llevó salen de casa.
            mapa.AlAbandonar = () => CerrarMapa(() => { exp.Abandonar(); R.TerminarExpedicion(exp, casa, data); });
        }

        void CerrarMapa(System.Action antes)
        {
            antes();
            Destroy(mapa);
            mapa = null;
            lienzo.Raiz.gameObject.SetActive(true);
            Dibujar();
        }

        // ---------- Dibujo ----------

        void Dibujar()
        {
            tamano = new Vector2Int(Screen.width, Screen.height);
            redibujarEn = Time.time + 60;
            lienzo.Limpiar();
            var m = Medidas.De(Screen.width / Lienzo.Escala, Screen.height / Lienzo.Escala);
            lienzo.Rect(0, 0, m.W, m.H, Colores.Fondo);
            if (casa == null) { DibujarNuevaPartida(m); return; }
            DibujarCasa(m);
            // Volvió con más objetos de los que caben (o se cerró el juego antes de elegir): hay que elegir cuáles quedarse.
            if (casa.Objetos.Count > data.Balance.Objetos.EspaciosCasa && panel != "sobran") { panel = "sobran"; desechar.Clear(); }
            if (panel == "mascotas") DibujarMascotas(m);
            else if (panel == "mazo") DibujarMazo(m);
            else if (panel == "objetos") DibujarObjetos(m, false);
            else if (panel == "salida") DibujarObjetos(m, true);
            else if (panel == "sobran") DibujarSobrantes(m);
        }

        /// <summary>Fila tocable con el color de la mascota y su resumen.</summary>
        void FilaMascota(Transform t, float x, float y, float w, float h, float f, string id, bool marcada, System.Action accion)
        {
            var d = Def(id);
            var a = d.Atributos;
            var fila = lienzo.Caja(x, y, w, h, marcada ? Colores.PanelClaro : Colores.Panel, marcada ? Colores.Acento : Colores.Borde, 2, accion, t).transform;
            float lado = h - f;
            lienzo.Retrato(f / 2, f / 2, lado, lado, "mascotas", id, Colores.Hex(d.Color), fila);
            lienzo.Texto(lado + f, f * 0.4f, w - lado - f * 1.5f, f * 1.5f, d.Nombre.T(idioma) + (marcada ? "  (activa)" : ""), f, Colores.Texto, true, TextAnchor.UpperLeft, fila);
            lienzo.Texto(lado + f, f * 1.8f, w - lado - f * 1.5f, h - f * 2, $"Vida {a.VidaMaxima} · Concentración {a.Concentracion} · Velocidad {a.Velocidad} · Armadura {a.Armadura}\n" +
                string.Join(", ", d.Pasivas.Select(p => p.Nombre.T(idioma))), f * 0.75f, Colores.TextoTenue, false, TextAnchor.UpperLeft, fila);
        }

        void DibujarNuevaPartida(Medidas m)
        {
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen * 2, f * 30), fila = f * 4.6f;
            var iniciales = Casa.MascotasIniciales(data);
            var t = lienzo.Ventana(m, w, f * 6 + iniciales.Count * (fila + f / 2));
            lienzo.Texto(f, f, w - f * 2, f * 1.8f, "Nueva partida", f * 1.3f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            lienzo.Texto(f, f * 3, w - f * 2, f * 2, "Elige tu mascota. Luego podrás cambiarla en casa.", f * 0.9f, Colores.Texto, false, TextAnchor.UpperLeft, t);
            float y = f * 5.2f;
            foreach (var id in iniciales)
            {
                FilaMascota(t, f, y, w - f * 2, fila, f, id, false, () => Hacer(() => casa = Casa.Crear(data, id, Ahora)));
                y += fila + f / 2;
            }
        }

        void Cuidar(string accion)
        {
            casa.Cuidados[casa.MascotaActiva].Cuidar(data, casa.MascotaActiva, accion, Ahora);
            if (!CUIDADO.TryGetValue(accion, out var c)) return;
            animacion = new EstadoAnimacion { Nombre = c.animacion, Inicio = Time.time, Hasta = Time.time + DURA_CUIDADO };
            Sonido.Efecto("casa/" + c.sonido);
            Sonido.Efecto($"mascotas/{casa.MascotaActiva}/feliz");
        }

        /// <summary>Condiciones malas de las necesidades ahora (hambriento, enfermo...).</summary>
        List<string> Malas(Cuidado cuidado) => Cuidado.NECESIDADES.Select(n => Cuidado.CondicionDeNecesidad(data, n, cuidado.Necesidades[n]))
            .Where(c => c?.Tipo == "mala").Select(c => c.Id).ToList();

        /// <summary>Animación de la mascota en casa sin cuidados: enfermo, triste (alguna necesidad mal o sin vida) o feliz.</summary>
        string Animo(Cuidado cuidado)
        {
            var malas = Malas(cuidado);
            return malas.Contains("enfermo") ? "enfermo" : malas.Count > 0 || cuidado.Vida <= 0 ? "triste" : "feliz";
        }

        void DibujarCasa(Medidas m)
        {
            float f = m.Letra, M = m.Margen;
            var cuidado = casa.CuidadoActivo(data, Ahora);
            Sonido.Musica("casa");
            // Una necesidad acaba de ponerse mal: aviso.
            int ahora = Malas(cuidado).Count;
            if (malas >= 0 && ahora > malas)
            {
                Sonido.Efecto("casa/necesidad_baja");
                Sonido.Efecto($"mascotas/{casa.MascotaActiva}/triste");
            }
            malas = ahora;
            var mascota = Def(casa.MascotaActiva);
            int vidaBase = mascota.Atributos.VidaMaxima;
            lienzo.Texto(M, M, m.W, f * 2, "Casa", f * 1.4f, Colores.Acento, true);
            var ic = ArteJuego.Iconos;
            float wp = Lienzo.AnchoBoton("Pausa", f * 0.8f, ic["pausa"]);
            lienzo.Boton(m.W - M - wp, M, "Pausa", f * 0.8f, () => PantallaDialogo.Pausa(gameObject, () => R.GuardarCasa(casa), AlSalirAlMenu, Dibujar), true, null, wp, false, false, ic["pausa"]);
            float wd = Lienzo.AnchoBoton("Datos", f * 0.8f, ic["datos"]);
            lienzo.Boton(m.W - M - wp - M / 2 - wd, M, "Datos", f * 0.8f, () => PantallaDatos.Mostrar(gameObject), true, null, wd, false, false, ic["datos"]);
            lienzo.Icono(M, M + f * 2.1f, f * 1.3f, ic["dinero"], Colores.Acento);
            lienzo.Texto(M + f * 1.5f, M + f * 2.2f, m.W, f * 1.5f, $"Dinero {casa.Dinero}", f, Colores.Texto);

            // La mascota: a la izquierda en horizontal, arriba en vertical.
            bool h = !m.Vertical;
            float lado = Mathf.Min(m.W, m.H) * (h ? 0.28f : 0.2f);
            float cx = h ? m.W * 0.27f : m.W / 2, cy = h ? m.H / 2 - f * 2 : M + f * 4 + lado / 2;
            var img = lienzo.Retrato(cx - lado / 2, cy - lado / 2, lado, lado, "mascotas", mascota.Id, Colores.Hex(mascota.Color));
            Animador.Poner(img, "mascotas", mascota.Id, Animo(cuidado), () => animacion);
            lienzo.Texto(cx - m.W / 2, cy + lado / 2 + M / 2, m.W, f * 1.8f, mascota.Nombre.T(idioma), f * 1.2f, Colores.Texto, true, TextAnchor.UpperCenter);
            float anchoObjetos = h ? m.W * 0.45f : m.W - M * 2;
            lienzo.Texto(cx - anchoObjetos / 2, cy + lado / 2 + M / 2 + f * 1.8f, anchoObjetos, f * 2.4f, $"Objetos en casa: {casa.Objetos.Count}/{data.Balance.Objetos.EspaciosCasa}", f * 0.8f, Colores.TextoTenue, false, TextAnchor.UpperCenter);

            // Barras, cuidados y acciones: a la derecha en horizontal, debajo en vertical.
            float colW = Mathf.Min(h ? m.W * 0.44f : m.W - M * 2, f * 26);
            float x0 = (h ? m.W * 0.72f : m.W / 2) - colW / 2;
            float y = h ? M * 2 + f * 2 : cy + lado / 2 + M + f * 4.2f;
            void Barra(string icono, string etiqueta, double valor, double max, Color color, string nota, Color colorNota)
            {
                lienzo.Icono(x0, y, f * 1.2f, icono, Colores.TextoTenue);
                lienzo.Texto(x0 + f * 1.4f, y, f * 6.5f, f * 1.4f, etiqueta, f * 0.85f, Colores.Texto);
                float bx = x0 + f * 7.8f, bw = colW - f * 7.8f - f * 6, bh = f * 0.7f;
                lienzo.Rect(bx, y + f * 0.3f, bw, bh, Colores.Panel);
                lienzo.Rect(bx, y + f * 0.3f, Mathf.Max(0, (float)(bw * valor / max)), bh, color);
                lienzo.Texto(x0 + colW - f * 5.8f, y, f * 5.8f, f * 1.4f, nota, f * 0.8f, colorNota, false, TextAnchor.UpperRight);
                y += f * 1.5f;
            }
            Barra(ic["vida"], $"Vida {cuidado.Vida}/{vidaBase}", cuidado.Vida, vidaBase, cuidado.Vida > 0 ? Colores.Bien : Colores.Error, cuidado.Herido > 0 ? $"Herido {cuidado.Herido}" : "", Colores.Error);
            foreach (var n in Cuidado.NECESIDADES)
            {
                double v = cuidado.Necesidades[n];
                var cond = Cuidado.CondicionDeNecesidad(data, n, v);
                bool mala = cond?.Tipo == "mala";
                var nota = cond == null ? "" : cond.Nombre.T(idioma) + (cond.Probabilidad < 100 ? $" {cond.Probabilidad} %" : "");
                Barra(ic[n], $"{NOMBRE_NECESIDAD[n]} {Mathf.FloorToInt((float)v)}", v, 100, mala ? Colores.Error : cond != null ? Colores.Bien : Colores.Acento, nota, mala ? Colores.Error : Colores.Bien);
            }

            // Cuidados, en una fila.
            y += M / 3;
            var acciones = data.Cuidados.Acciones;
            float anchoBoton = (colW - M / 2 * (acciones.Count - 1)) / acciones.Count;
            for (int i = 0; i < acciones.Count; i++)
            {
                var a = acciones[i];
                lienzo.Boton(x0 + (anchoBoton + M / 2) * i, y, a.Nombre.T(idioma), f * 0.85f,
                    () => Hacer(() => Cuidar(a.Id)), true, null, anchoBoton, false, false, ic[a.Necesidad]);
            }
            y += f * 0.85f * 2.2f + M;

            var mazo = casa.MazoDe(data, casa.MascotaActiva);
            bool puede = casa.PuedeSalir(data, Ahora);
            foreach (var r in data.Recorridos.Where(r => r.Tipo == "ruta" && r.Mapa != null))
            {
                lienzo.Boton(x0, y, $"Expedición: {r.Nombre.T(idioma)}", f, () => { if (casa.Objetos.Count == 0) Salir(r.Id); else Hacer(() => { rutaSalida = r.Id; llevar.Clear(); panel = "salida"; }); }, puede, null, colW, false, false, ic["expedicion"]);
                y += f * 2.2f + M / 2;
            }
            // Mazo y objetos en una fila; Vet y cambiar mascota en otra.
            float mitad = (colW - M / 2) / 2;
            lienzo.Boton(x0, y, $"Mazo ({Casa.TotalMazo(mazo)}/{data.Balance.Mazo.Tamano})", f, () => Hacer(() => panel = "mazo"), true, null, mitad, false, false, ic["mazo"]);
            lienzo.Boton(x0 + mitad + M / 2, y, $"Objetos ({casa.Objetos.Count}/{data.Balance.Objetos.EspaciosCasa})", f, () => Hacer(() => panel = "objetos"), true, null, mitad, false, false, ic["objetos"]);
            y += f * 2.2f + M / 2;
            bool curable = cuidado.Vida < vidaBase || cuidado.Herido > 0;
            lienzo.Boton(x0, y, "Vet (gratis)", f, () => Hacer(() => { casa.Vet(data); Sonido.Efecto($"mascotas/{casa.MascotaActiva}/feliz"); }), curable, null, mitad, false, false, ic["vet"]);
            lienzo.Boton(x0 + mitad + M / 2, y, "Cambiar mascota", f, () => Hacer(() => panel = "mascotas"), casa.Desbloqueadas.Count > 1, null, mitad, false, false, ic["cambiarMascota"]);
            y += f * 2.2f + M / 2;
            var aviso = cuidado.Vida <= 0 ? "Sin vida: dale de comer o llévala al Vet para poder salir."
                : !Casa.MazoValido(data, mazo) ? $"El mazo debe tener {data.Balance.Mazo.Tamano} cartas para salir."
                : casa.Objetos.Count > data.Balance.Objetos.EspaciosCasa ? $"Solo caben {data.Balance.Objetos.EspaciosCasa} objetos en casa: tira alguno para salir." : "";
            lienzo.Texto(x0, y, colW, f * 2.4f, aviso, f * 0.8f, Colores.Error, false, TextAnchor.UpperCenter);
        }

        void DibujarMascotas(Medidas m)
        {
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen * 2, f * 30), fila = f * 4.6f;
            var t = lienzo.Ventana(m, w, f * 7 + casa.Desbloqueadas.Count * (fila + f / 2));
            lienzo.Texto(f, f, w - f * 2, f * 1.8f, "Cambiar mascota", f * 1.3f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            float y = f * 3.4f;
            foreach (var id in casa.Desbloqueadas)
            {
                FilaMascota(t, f, y, w - f * 2, fila, f, id, id == casa.MascotaActiva, () => Hacer(() => { casa.CambiarMascota(data, id, Ahora); panel = null; animacion = default; malas = -1; }));
                y += fila + f / 2;
            }
            lienzo.Boton(f, y + f / 2, "Cerrar", f, () => Hacer(() => panel = null), true, t);
        }

        /// <summary>Objetos de casa. Sin salida: verlos y tirarlos. Con salida (al pulsar una expedición): marcar cuáles llevar y salir.</summary>
        void DibujarObjetos(Medidas m, bool salida)
        {
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen, f * 32);
            int n = casa.Objetos.Count, max = data.Balance.Objetos.EspaciosExpedicion;
            float fila = Mathf.Clamp((m.H - m.Margen - f * 9) / Mathf.Max(1, n), f * 2, f * 3.2f);
            var t = lienzo.Ventana(m, w, f * 9 + Mathf.Max(1, n) * fila);
            var ruta = salida ? data.Recorridos.First(r => r.Id == rutaSalida).Nombre.T(idioma) : null;
            lienzo.Texto(f, f, w - f * 2, f * 1.8f, salida ? $"¿Qué objetos llevas a {ruta}?" : $"Objetos ({n}/{data.Balance.Objetos.EspaciosCasa})", f * 1.2f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            lienzo.Texto(f, f * 2.8f, w - f * 2, f * 1.4f, salida ? $"Elige hasta {max} ({llevar.Count}/{max}). Si te derrotan o abandonas, se pierden." : "Los objetos se consiguen en las expediciones.",
                f * 0.75f, Colores.TextoTenue, false, TextAnchor.UpperLeft, t);
            if (n == 0) lienzo.Texto(f, f * 4.6f, w - f * 2, fila, "Todavía no tienes objetos.", f * 0.85f, Colores.Texto, false, TextAnchor.MiddleLeft, t);
            string accion = salida ? "Llevar" : "Tirar";
            float wb = Lienzo.AnchoBoton(accion, f * 0.8f);
            for (int i = 0; i < n; i++)
            {
                int indice = i;
                var o = data.Objeto(casa.Objetos[i]);
                float y = f * 4.6f + i * fila, by = y + (fila - f * 1.8f) / 2;
                bool marcado = llevar.Contains(i);
                lienzo.Texto(f, y, w - f * 2.5f - wb, fila, $"<b>{Textos.Objeto(data, o.Id, idioma)}</b>: {o.Descripcion?.T(idioma)}", f * 0.75f, Colores.Texto, false, TextAnchor.MiddleLeft, t);
                if (salida)
                    lienzo.Boton(w - f - wb, by, accion, f * 0.8f, () => Hacer(() => { if (!llevar.Remove(indice)) llevar.Add(indice); }), marcado || llevar.Count < max, t, wb, marcado);
                else
                    lienzo.Boton(w - f - wb, by, accion, f * 0.8f, () => PantallaDialogo.Confirmar(gameObject, "Tirar objeto",
                        $"{o.Nombre.T(idioma)} se pierde para siempre.", "Tirar", () => Hacer(() => casa.TirarObjeto(indice))), true, t, wb, false, true);
            }
            float yb = f * 5.2f + Mathf.Max(1, n) * fila;
            if (!salida) { lienzo.Boton(f, yb, "Cerrar", f * 0.9f, () => Hacer(() => panel = null), true, t); return; }
            float ws = lienzo.Boton(f, yb, $"Salir a la expedición ({llevar.Count}/{max})", f * 0.9f, () => { panel = null; Salir(rutaSalida); }, true, t, null, false, false, ArteJuego.Iconos["expedicion"]);
            lienzo.Boton(f * 1.5f + ws, yb, "Cancelar", f * 0.9f, () => Hacer(() => { panel = null; llevar.Clear(); }), true, t);
        }

        /// <summary>Tras una expedición, con más objetos de los que caben en casa: marcar los que se desechan.</summary>
        void DibujarSobrantes(Medidas m)
        {
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen, f * 32);
            int n = casa.Objetos.Count, cap = data.Balance.Objetos.EspaciosCasa, quedan = n - desechar.Count;
            float fila = Mathf.Clamp((m.H - m.Margen - f * 9) / n, f * 1.8f, f * 3.2f);
            var t = lienzo.Ventana(m, w, f * 9 + n * fila);
            lienzo.Texto(f, f, w - f * 2, f * 1.8f, "No caben todos los objetos", f * 1.2f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            lienzo.Texto(f, f * 2.8f, w - f * 2, f * 1.4f, $"En casa caben {cap}. Marca los que desechas: te quedas con {quedan}/{cap}.",
                f * 0.75f, quedan > cap ? Colores.Error : Colores.TextoTenue, false, TextAnchor.UpperLeft, t);
            float wb = Lienzo.AnchoBoton("Desechar", f * 0.8f);
            for (int i = 0; i < n; i++)
            {
                int indice = i;
                var o = data.Objeto(casa.Objetos[i]);
                float y = f * 4.6f + i * fila;
                bool marcado = desechar.Contains(i);
                lienzo.Texto(f, y, w - f * 2.5f - wb, fila, $"<b>{Textos.Objeto(data, o.Id, idioma)}</b>: {o.Descripcion?.T(idioma)}", f * 0.75f, marcado ? Colores.TextoTenue : Colores.Texto, false, TextAnchor.MiddleLeft, t);
                lienzo.Boton(w - f - wb, y + (fila - f * 1.8f) / 2, "Desechar", f * 0.8f, () => Hacer(() => { if (!desechar.Remove(indice)) desechar.Add(indice); }), true, t, wb, marcado, true);
            }
            lienzo.Boton(f, f * 5.2f + n * fila, quedan > cap ? $"Desecha {quedan - cap} más" : "Confirmar", f * 0.9f,
                () => Hacer(() => { casa.TirarObjetos(desechar); desechar.Clear(); panel = null; }), quedan <= cap, t);
        }

        /// <summary>Editor del mazo: copias de cada carta disponible, con − y +.</summary>
        void DibujarMazo(Medidas m)
        {
            float f = m.Letra;
            string id = casa.MascotaActiva;
            var disponibles = casa.CartasDisponibles(data, id);
            var mazo = casa.MazoDe(data, id);
            int columnas = m.Vertical ? 1 : 2;
            int filas = Mathf.CeilToInt(disponibles.Count / (float)columnas);
            float w = Mathf.Min(m.W - m.Margen, f * (columnas == 2 ? 40 : 24));
            float fila = Mathf.Min(f * 2.4f, (m.H - m.Margen - f * 9) / Mathf.Max(1, filas));
            var t = lienzo.Ventana(m, w, f * 9 + filas * fila);
            var b = data.Balance.Mazo;
            lienzo.Texto(f, f, w - f * 2, f * 1.8f, $"Mazo de {Def(id).Nombre.T(idioma)} ({Casa.TotalMazo(mazo)}/{b.Tamano})", f * 1.2f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            lienzo.Texto(f, f * 2.8f, w - f * 2, f * 1.4f, $"Máximo {b.MaxCopias} copias por carta. Para salir debe tener {b.Tamano} cartas.", f * 0.75f, Colores.TextoTenue, false, TextAnchor.UpperLeft, t);
            float colW = (w - f * 2) / columnas, s = fila * 0.8f;
            for (int i = 0; i < disponibles.Count; i++)
            {
                string carta = disponibles[i];
                float x = f + i / filas * colW, y = f * 4.6f + i % filas * fila;
                int copias = mazo.FirstOrDefault(e => e.Carta == carta)?.Copias ?? 0;
                var def = data.Carta(carta);
                lienzo.Rect(x, y + (fila - s) / 2, f * 0.4f, s, Colores.DeCarta(def.Tipo), null, t);
                lienzo.Texto(x + f * 0.8f, y, colW - s * 2 - f * 4, fila, def.Nombre.T(idioma), f * 0.85f, copias > 0 ? Colores.Texto : Colores.TextoTenue, false, TextAnchor.MiddleLeft, t);
                float bx = x + colW - s * 2 - f * 3;
                lienzo.Boton(bx, y + (fila - s) / 2, "-", s * 0.45f, () => Hacer(() => casa.CambiarCopias(data, id, carta, -1)), casa.MotivoCopias(data, id, carta, -1) == null, t, s);
                lienzo.Texto(bx + s, y, f * 2, fila, $"×{copias}", f * 0.85f, Colores.Texto, true, TextAnchor.MiddleCenter, t);
                lienzo.Boton(bx + s + f * 2, y + (fila - s) / 2, "+", s * 0.45f, () => Hacer(() => casa.CambiarCopias(data, id, carta, 1)), casa.MotivoCopias(data, id, carta, 1) == null, t, s);
            }
            float yb = f * 5.2f + filas * fila;
            float wr = lienzo.Boton(f, yb, "Restaurar original", f * 0.9f, () => Hacer(() => casa.RestaurarMazo(id)), casa.Mazos.ContainsKey(id), t);
            lienzo.Boton(f + wr + f / 2, yb, "Cerrar", f * 0.9f, () => Hacer(() => panel = null), true, t);
        }
    }
}
