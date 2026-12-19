// Pantalla de combate provisional (rectángulos y texto). Solo dibuja y anima: las reglas están en Juego.Core.
// Tres lienzos: el de abajo (fondo, criaturas, registro, botones) y el de arriba (avisos, paneles, fin) se rehacen
// enteros; el del medio guarda las cartas de la mano, que se mueven en abanico como en la web (data/animaciones.json):
// hover, selección, arrastrar para jugar o reordenar, robar desde el mazo, la carta del enemigo y números que flotan.
// Sola (escena Combate) empieza con una elección de mascota y enemigo, como el combate de prueba de la web.
// Dentro de una expedición la crea PantallaMapa con el combate del nodo actual, que se guarda tras cada acción
// y, al volver a abrir el juego, sigue exactamente donde se dejó.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;
using Random = UnityEngine.Random;

namespace Juego
{
    public class PantallaCombate : MonoBehaviour
    {
        const int REGISTRO_MAX = 60;
        static readonly Color FondoPanel = new(0.08f, 0.08f, 0.11f, 0.95f);

        /// <summary>Si la crea el mapa: datos, expedición y qué hacer al pulsar Seguir al terminar.</summary>
        public GameData Data;
        public Expedicion Expedicion;
        public Action<Combate> AlTerminar;
        public Action AlSalirAlMenu;

        GameData data;
        Animaciones anim;
        string idioma => Partida.Idioma(data);
        Lienzo lienzo, lienzoCartas, lienzoArriba;
        Vector2Int tamano;

        // Elección del combate de prueba.
        string mascota = "perro", enemigo = "paloma";
        bool campeon;
        int numEnemigos = 1;
        string semilla = "";

        Combate combate;
        int? seleccion, hover;
        readonly List<string> registro = new(), tiradas = new();
        string aviso, globo;
        float avisoHasta, globoHasta;
        /// <summary>Panel abierto: id de criatura, "mazo" o null.</summary>
        string panel;
        bool depuracion;
        /// <summary>Mientras vuela una carta jugada, se cambia la mano o se ven las cartas del enemigo.</summary>
        bool ocupado;

        // Medidas del último dibujo.
        Medidas m;
        float cartaW, cartaH, baseY, manoArriba, anchoVistas;
        Rect rectMazo;
        readonly Dictionary<string, Rect> criaturas = new();
        /// <summary>Animación pedida para cada criatura (por su id en el combate); sin entrada, reposo.</summary>
        readonly Dictionary<string, EstadoAnimacion> animando = new();

        /// <summary>Una carta de la mano: su pose base (que se anima), el balanceo y la sacudida van aparte.</summary>
        class Vista
        {
            public string Id;
            public RectTransform Rt;
            public CanvasGroup Grupo;
            public float X, Y, Angulo, Escala = 1;
            public float X0, Y0, A0, E0, X1, Y1, A1, E1, Inicio, Dur;
            public string Curva;
            public bool Moviendo, Quieta, Libre;
            public float Fase, Balanceo = 1, Sacudida = -1;
        }

        readonly List<Vista> vistas = new();
        Vista arrastrada;
        int? pulsada;
        Vector2 pulsadaEn;
        RectTransform resaltado, salto, cartaEnemiga;
        Coroutine secuencia;

        void Start()
        {
            data = Data ?? Partida.CargarDatos();
            anim = data.Animaciones;
            lienzo = Lienzo.Crear(transform);
            lienzoCartas = Lienzo.Crear(transform, 1);
            lienzoArriba = Lienzo.Crear(transform, 2);
            if (Expedicion?.CombateEnCurso != null)
            {
                Reanudar();
                Dibujar();
                SincronizarMano(false);
            }
            else if (Expedicion != null) Empezar();
            else Dibujar();
        }

        void OnDestroy()
        {
            foreach (var l in new[] { lienzo, lienzoCartas, lienzoArriba })
                if (l != null) Destroy(l.Raiz.gameObject);
        }

        void Update()
        {
            bool avisoVencido = aviso != null && Time.time > avisoHasta;
            if (avisoVencido) aviso = null;
            bool globoVencido = globo != null && Time.time > globoHasta;
            if (globoVencido) globo = null;
            if (new Vector2Int(Screen.width, Screen.height) != tamano || avisoVencido || globoVencido) Dibujar();
            if (combate == null) return;
            Puntero();
            foreach (var v in vistas) Colocar(v);
        }

        // ---------- Ciclo del combate ----------

        void Empezar()
        {
            animando.Clear();
            OpcionesCombate opts;
            if (Expedicion != null)
            {
                semilla = $"Semilla de la expedición: {Expedicion.Semilla}";
                opts = Expedicion.EmpezarCombate();
            }
            else
            {
                uint s = (uint)Random.Range(int.MinValue, int.MaxValue);
                semilla = $"Semilla de combate: {s}";
                opts = new OpcionesCombate { Mascota = mascota, Enemigos = Enumerable.Repeat(enemigo, numEnemigos).ToList(), Campeones = campeon, Rng = new Rng(s) };
            }
            var (c, eventos) = Combate.Iniciar(data, opts);
            combate = c;
            registro.Clear();
            tiradas.Clear();
            seleccion = hover = null;
            panel = null;
            BorrarVistas();
            Registrar(eventos);
            Dibujar();
            // Si un enemigo empieza la ronda, sus cartas se ven antes de que entre la mano.
            TrasAccion(eventos);
        }

        /// <summary>Sigue el combate guardado de la expedición con su azar.</summary>
        void Reanudar()
        {
            animando.Clear();
            combate = Combate.Restaurar(data, Expedicion.CombateEnCurso, Expedicion.RngCombate);
            semilla = $"Semilla de la expedición: {Expedicion.Semilla}";
            if (Expedicion.GuinoMostrado) return;
            // Guiño sin efecto, una vez por expedición: la mascota se burla de la interrupción.
            Expedicion.GuinoMostrado = true;
            Partida.Ranuras.GuardarExpedicion(Expedicion);
            var frases = data.Frases.ReanudarCombate;
            globo = frases[Random.Range(0, frases.Count)].T(idioma);
            globoHasta = Time.time + 4.5f;
        }

        /// <summary>Apunta los eventos en el registro y guarda el combate de la expedición (con su azar).</summary>
        void Registrar(List<Evento> eventos)
        {
            foreach (var e in eventos)
            {
                registro.Add(Textos.Evento(e, combate, data, idioma));
                foreach (var t in e.Tiradas ?? new List<Tirada>())
                    tiradas.Add($"Ronda {e.Ronda}: " + string.Join(", ", t.Valores.Select(kv => $"{Textos.Nombre(combate, data, kv.Key, idioma)} dado {kv.Value}")));
            }
            if (registro.Count > REGISTRO_MAX) registro.RemoveRange(0, registro.Count - REGISTRO_MAX);
            if (tiradas.Count > 10) tiradas.RemoveRange(0, tiradas.Count - 10);
            if (Expedicion == null) return;
            Expedicion.CombateEnCurso = combate.AGuardado();
            Partida.Ranuras.GuardarExpedicion(Expedicion);
        }

        void Avisar(string texto)
        {
            aviso = texto;
            avisoHasta = Time.time + anim.Aviso.Duracion / 1000;
            Dibujar();
        }

        /// <summary>Segundos que dura una animación, según los ajustes (0 con "Reducir animaciones").</summary>
        float Duracion(float ms) => Partida.Config.ReducirAnimaciones ? 0 : ms / 1000 * (Partida.Config.Rapida ? anim.VelocidadRapida : 1);
        float Duracion(string movimiento) => Duracion(anim.Movimientos[movimiento].Duracion);

        // ---------- Acciones ----------

        void Ejecutar(Accion a)
        {
            switch (a.Tipo)
            {
                case "seleccionar": Seleccionar(a.Indice); break;
                case "jugar": Jugar(a.Indice.Value, a.Objetivo); break;
                case "rechazar":
                    Recolocar("volver");
                    if (a.Indice is int r && r < vistas.Count) vistas[r].Sacudida = Time.time;
                    Sonido.Efecto("ui/error");
                    Avisar(a.Motivo);
                    break;
                case "panel": panel = a.Id; Dibujar(); break;
                default: Recolocar("volver"); break; // nada o volver (soltada en la mano)
            }
        }

        void Seleccionar(int? i)
        {
            if (i != null && i != seleccion) Sonido.Efecto("combate/seleccionar_carta");
            seleccion = i;
            Recolocar("seleccionar");
            Dibujar();
        }

        void TocarVacio()
        {
            if (ocupado) return;
            panel = null;
            if (seleccion != null) Seleccionar(null);
            else Dibujar();
        }

        void Jugar(int i, string objetivo)
        {
            var carta = data.Carta(combate.Mazo.Mano[i]);
            List<Evento> eventos;
            try { eventos = combate.JugarCarta(i, objetivo); }
            catch (InvalidOperationException e)
            {
                Ejecutar(new Accion { Tipo = "rechazar", Indice = i, Motivo = e.Message });
                return;
            }
            Registrar(eventos);
            AlJugar(combate.Mascota.Id, carta);
            var v = vistas[i];
            vistas.RemoveAt(i);
            seleccion = hover = null;
            var destino = criaturas.TryGetValue(objetivo ?? (carta.Objetivo == "propio" ? combate.Mascota.Id : ""), out var r) ? r.center : new Vector2(m.W / 2, manoArriba / 2);
            VolarYQuitar(v, destino, "jugar");
            Recolocar("reacomodar");
            lienzoArriba.Limpiar();
            Despues(Duracion("jugar"), () => TrasAccion(eventos));
        }

        /// <summary>Toda la mano vuela al mazo y entran las cartas nuevas.</summary>
        void CambiarMano()
        {
            if (ocupado) return;
            var motivo = Interaccion.MotivoCambioMano(combate);
            if (motivo != null) { Avisar(motivo); return; }
            var eventos = combate.CambiarMano();
            Registrar(eventos);
            foreach (var v in vistas) VolarYQuitar(v, rectMazo.center, "cambiarMano");
            vistas.Clear();
            seleccion = hover = null;
            lienzoArriba.Limpiar();
            Despues(Duracion("cambiarMano"), () => TrasAccion(eventos));
        }

        void TerminarTurno()
        {
            if (ocupado) return;
            List<Evento> eventos;
            try { eventos = combate.TerminarTurno(); }
            catch (InvalidOperationException e) { Avisar(e.Message); return; }
            Registrar(eventos);
            // Sin redibujar: la ronda nueva y el registro se ven después de las cartas del enemigo.
            seleccion = null;
            Recolocar("seleccionar");
            lienzoArriba.Limpiar();
            TrasAccion(eventos);
        }

        void Ordenar()
        {
            if (ocupado) return;
            var orden = Interaccion.OrdenarMano(combate.Mazo.Mano, data);
            var mano = combate.Mazo.Mano;
            combate.Mazo.Mano = orden.Select(i => mano[i]).ToList();
            var antes = vistas.ToList();
            vistas.Clear();
            vistas.AddRange(orden.Select(i => antes[i]));
            if (seleccion is int s) seleccion = orden.IndexOf(s);
            if (hover is int h) hover = orden.IndexOf(h);
            Recolocar("ordenar");
            Dibujar();
        }

        /// <summary>Depuración: llena la mano con N cartas del mazo de la mascota (pueden repetirse).</summary>
        void ManoDePrueba(int n)
        {
            if (ocupado) return;
            var ids = data.Mascotas.First(x => x.Id == combate.Mascota.DefId).Mazo.Select(e => e.Carta).ToList();
            combate.Mazo.Mano = Enumerable.Range(0, n).Select(i => ids[i % ids.Count]).ToList();
            combate.TamanoMano = n;
            seleccion = hover = null;
            Dibujar();
            SincronizarMano(true);
        }

        void Despues(float segundos, Action accion)
        {
            ocupado = true;
            StartCoroutine(Esperar());
            IEnumerator Esperar()
            {
                if (segundos > 0) yield return new WaitForSeconds(segundos);
                ocupado = false;
                accion();
            }
        }

        // ---------- Tras una acción: cartas del enemigo y números ----------

        /// <summary>
        /// Efectos flotantes, cartas de los enemigos una tras otra y, al final, la pantalla al día y las cartas robadas.
        /// Tocar en cualquier sitio salta lo que queda.
        /// </summary>
        void TrasAccion(List<Evento> eventos)
        {
            var pasos = new List<(Evento carta, List<Evento> efectos)>();
            var propios = new List<Evento>();
            foreach (var e in eventos)
            {
                if ((e.Tipo == "carta" || e.Tipo == "cartaPerdida") && e.Id != combate.Mascota.Id) pasos.Add((e, new List<Evento>()));
                else (pasos.Count > 0 ? pasos[^1].efectos : propios).Add(e);
            }
            Flotar(propios);
            if (pasos.Count == 0 || Duracion(anim.CartaEnemiga.Mostrar) == 0) { Terminar(); return; }
            ocupado = true;
            salto = lienzoCartas.Rect(0, 0, m.W, m.H, new Color(0, 0, 0, 0.001f), Saltar);
            secuencia = StartCoroutine(CartasEnemigas(pasos));
        }

        IEnumerator CartasEnemigas(List<(Evento carta, List<Evento> efectos)> pasos)
        {
            var ce = anim.CartaEnemiga;
            foreach (var (carta, efectos) in pasos)
            {
                var origen = criaturas.TryGetValue(carta.Id, out var r) ? r.center : new Vector2(m.W / 2, m.Margen);
                var destino = new Vector2(m.W / 2, Mathf.Max(cartaH * ce.Escala / 2 + m.Margen, manoArriba * 0.5f));
                cartaEnemiga = CrearCartaSuelta(carta.Carta, carta.Tipo == "cartaPerdida" ? carta.Estado : null);
                if (carta.Tipo == "carta") AlJugar(carta.Id, data.Carta(carta.Carta));
                else Sonido.Efecto("combate/carta_bloqueada");
                var g = cartaEnemiga.GetComponent<CanvasGroup>();
                yield return Animar(cartaEnemiga, g, origen, destino, 0, 0, 0.3f, ce.Escala, 0, 1, Duracion(ce.Entrar), "Back.easeOut");
                Flotar(efectos);
                yield return new WaitForSeconds(Duracion(ce.Mostrar));
                yield return Animar(cartaEnemiga, g, destino, origen, 0, 0, ce.Escala, 0.3f, 1, 0, Duracion(ce.Salir), "Quad.easeIn");
                Destroy(cartaEnemiga.gameObject);
                cartaEnemiga = null;
            }
            Terminar();
        }

        void Saltar()
        {
            if (secuencia != null) StopCoroutine(secuencia);
            if (cartaEnemiga != null) Destroy(cartaEnemiga.gameObject);
            Terminar();
        }

        void Terminar()
        {
            if (salto != null) Destroy(salto.gameObject);
            salto = cartaEnemiga = null;
            secuencia = null;
            ocupado = false;
            Dibujar();
            SincronizarMano(true);
        }

        /// <summary>Números y estados que suben y se desvanecen sobre cada criatura afectada.</summary>
        void Flotar(List<Evento> eventos)
        {
            Reaccionar(eventos);
            float dur = Duracion(anim.CartaEnemiga.Numeros);
            if (dur == 0) return;
            float f = m.Letra;
            var porCriatura = new Dictionary<string, int>();
            foreach (var e in eventos)
            {
                (string id, string texto, Color color) x = e.Tipo switch
                {
                    "dano" => (e.Objetivo, $"-{e.Cantidad}", Colores.Error),
                    "curar" => (e.Id, $"+{e.Cantidad}", Colores.Bien),
                    "concentracion" => (e.Id, $"{e.Cantidad} concentración", Colores.Hex("#8fb0f5")),
                    "armadura" => (e.Id, $"+{e.Cantidad} armadura", Colores.Texto),
                    "estado" when e.Cantidad > 0 => (e.Id, $"{NombreEstado(e.Estado)} {e.Cantidad}", Colores.Acento),
                    "esquiva" => (e.Id, "Esquiva", Colores.Bien),
                    "anulado" => (e.Id, "Anulado", Colores.Bien),
                    "aturdido" => (e.Id, "Aturdido", Colores.Error),
                    "inmune" => (e.Id, $"Inmune a {NombreEstado(e.Estado)}", Colores.TextoTenue),
                    _ => (null, null, default),
                };
                if (x.id == null || !criaturas.TryGetValue(x.id, out var r)) continue;
                int n = porCriatura.TryGetValue(x.id, out var k) ? k : 0;
                porCriatura[x.id] = n + 1;
                var txt = lienzoCartas.Texto(r.center.x - m.W / 2, r.y + r.height * 0.35f + n * f * 1.3f - f, m.W, f * 2, x.texto, f * 1.1f, x.color, true, TextAnchor.MiddleCenter);
                txt.raycastTarget = false;
                var borde = txt.gameObject.AddComponent<Outline>();
                borde.effectColor = Color.black;
                borde.effectDistance = new Vector2(2, -2);
                StartCoroutine(Subir(txt, dur, f * 2));
            }
        }

        // ---------- Animaciones de las criaturas y sonidos ----------

        static string TipoArte(Combatiente c) => c.Bando == "mascota" && c.Invocador == null ? "mascotas" : "enemigos";

        void Animar(string id, string nombre) => animando[id] = new EstadoAnimacion { Nombre = nombre, Inicio = Time.time };

        /// <summary>Sonido de la especie de una criatura (/sonidos/mascotas/Id/), o el propio de su enemigo para "ataque".</summary>
        void SonidoEspecie(string id, string nombre)
        {
            if (combate.Combatiente(id) is not Combatiente c) return;
            var propio = nombre == "ataque" && c.Bando != "mascota" && c.Invocador == null ? data.Enemigos.FirstOrDefault(e => e.Id == c.DefId)?.Sonido : null;
            Sonido.Efecto($"mascotas/{c.DefId}/{propio ?? nombre}");
        }

        /// <summary>Una criatura juega una carta: anima "ataque" o "magia" y suena la carta (la suya propia de /data o la de su tipo).</summary>
        void AlJugar(string id, Carta carta)
        {
            Animar(id, carta.Tipo == "magia" ? "magia" : "ataque");
            Sonido.Efecto(carta.Sonido == null ? null : "combate/" + carta.Sonido, carta.Tipo == "magia" ? "combate/jugar_magia" : "combate/jugar_ataque");
            SonidoEspecie(id, "ataque");
        }

        /// <summary>Animaciones y sonidos de lo que acaba de pasar (las cartas jugadas, aparte, en AlJugar).</summary>
        void Reaccionar(List<Evento> eventos)
        {
            foreach (var e in eventos)
                switch (e.Tipo)
                {
                    case "dano":
                        Animar(e.Objetivo, "golpeado");
                        Sonido.Efecto(e.Estado != null ? "combate/estado_dano" : "combate/golpe");
                        SonidoEspecie(e.Objetivo, "golpeado");
                        break;
                    case "esquiva": Animar(e.Id, "esquiva"); Sonido.Efecto("combate/esquiva"); break;
                    case "armadura": Sonido.Efecto("combate/armadura"); break;
                    case "curar": Sonido.Efecto("combate/curacion"); break;
                    case "estado" when e.Cantidad > 0: Sonido.Efecto("combate/aplicar_estado"); break;
                    case "cartaPerdida": Sonido.Efecto("combate/carta_bloqueada"); break;
                    case "muerte":
                        Animar(e.Id, "derrota");
                        if (combate.Combatiente(e.Id)?.Bando != "mascota") Sonido.Efecto("combate/derrota_enemigo");
                        SonidoEspecie(e.Id, "derrota");
                        break;
                    case "turno": Sonido.Efecto(e.Id == combate.Mascota.Id ? "combate/turno_jugador" : "combate/turno_enemigo"); break;
                    case "robo" when e.Cartas.Count > 0: Sonido.Efecto("combate/robar_carta"); break;
                    case "fin": Sonido.Musica(e.Resultado); break; // "victoria" o "derrota"
                }
        }

        static IEnumerator Subir(Text txt, float dur, float distancia)
        {
            yield return new WaitForSeconds(dur * 0.4f);
            var rt = txt.rectTransform;
            float y0 = rt.anchoredPosition.y, t0 = Time.time;
            while (txt != null && Time.time - t0 < dur * 0.6f)
            {
                float k = (Time.time - t0) / (dur * 0.6f);
                rt.anchoredPosition = new Vector2(rt.anchoredPosition.x, y0 + distancia * k);
                txt.color = new Color(txt.color.r, txt.color.g, txt.color.b, 1 - k);
                yield return null;
            }
            if (txt != null) Destroy(txt.gameObject);
        }

        /// <summary>Lleva un objeto (centrado) de una pose a otra; x/y en píxeles lógicos desde arriba a la izquierda.</summary>
        IEnumerator Animar(RectTransform rt, CanvasGroup g, Vector2 desde, Vector2 hasta, float a0, float a1, float e0, float e1, float al0, float al1, float dur, string curva)
        {
            float t0 = Time.time;
            while (true)
            {
                float k = dur <= 0 ? 1 : (Time.time - t0) / dur, c = Curvas.Valor(curva, k, anim.Rebote);
                if (rt == null) yield break;
                rt.anchoredPosition = new Vector2(Mathf.LerpUnclamped(desde.x, hasta.x, c), -Mathf.LerpUnclamped(desde.y, hasta.y, c));
                rt.localEulerAngles = new Vector3(0, 0, -Mathf.LerpUnclamped(a0, a1, c));
                rt.localScale = Vector3.one * Mathf.LerpUnclamped(e0, e1, c);
                if (g != null) g.alpha = Mathf.Lerp(al0, al1, c);
                if (k >= 1) yield break;
                yield return null;
            }
        }

        void VolarYQuitar(Vista v, Vector2 destino, string movimiento)
        {
            v.Grupo.blocksRaycasts = false;
            v.Rt.SetAsLastSibling();
            StartCoroutine(Volar());
            IEnumerator Volar()
            {
                yield return Animar(v.Rt, v.Grupo, new Vector2(v.X, v.Y), destino, v.Angulo, 0, v.Escala, 0.35f, 1, 0.3f, Duracion(movimiento), anim.Movimientos[movimiento].Curva);
                if (v.Rt != null) Destroy(v.Rt.gameObject);
            }
        }

        // ---------- Cartas de la mano ----------

        List<Interaccion.Pose> Poses() => Interaccion.PosicionesAbanico(vistas.Count, m.W, m.Margen, baseY, cartaW, cartaH, hover, seleccion, anim);
        List<Interaccion.Pose> Reposo() => Interaccion.PosicionesAbanico(vistas.Count, m.W, m.Margen, baseY, cartaW, cartaH, null, null, anim);

        Vista CrearVista(string id)
        {
            var rt = lienzoCartas.Rect(0, 0, cartaW, cartaH, Color.clear);
            rt.pivot = new Vector2(0.5f, 0.5f);
            return new Vista { Id = id, Rt = rt, Grupo = rt.gameObject.AddComponent<CanvasGroup>(), Fase = Random.value * Mathf.PI * 2 };
        }

        void BorrarVistas()
        {
            foreach (var v in vistas) Destroy(v.Rt.gameObject);
            vistas.Clear();
            seleccion = hover = null;
            arrastrada = null;
        }

        /// <summary>Crea las vistas que faltan para que coincidan con la mano del motor; si no coinciden, rehace la mano.</summary>
        void SincronizarMano(bool desdeMazo)
        {
            if (combate == null) return;
            var mano = combate.Mazo.Mano;
            if (vistas.Count > mano.Count || vistas.Where((v, i) => v.Id != mano[i]).Any())
            {
                foreach (var v in vistas) Destroy(v.Rt.gameObject);
                vistas.Clear();
            }
            var retrasos = new Dictionary<Vista, float>();
            for (int i = vistas.Count; i < mano.Count; i++)
            {
                var v = CrearVista(mano[i]);
                if (desdeMazo)
                {
                    (v.X, v.Y, v.Angulo, v.Escala) = (rectMazo.center.x, rectMazo.center.y, -20, 0.35f);
                    retrasos[v] = Duracion(anim.EsperaEntreRobos) * retrasos.Count;
                }
                vistas.Add(v);
            }
            RefrescarCartas();
            if (desdeMazo) Recolocar("reacomodar", retrasos);
            else Recolocar(null);
        }

        /// <summary>Lleva cada carta a su sitio en el abanico (sin movimiento: al instante). `retrasos` escalona las robadas.</summary>
        void Recolocar(string movimiento, Dictionary<Vista, float> retrasos = null)
        {
            var poses = Poses();
            for (int i = 0; i < vistas.Count; i++)
            {
                var v = vistas[i];
                v.Quieta = i == hover || i == seleccion;
                if (v.Libre) continue;
                bool robada = retrasos != null && retrasos.ContainsKey(v);
                var mov = robada ? "robar" : movimiento;
                float dur = mov == null ? 0 : Duracion(mov), retraso = robada ? retrasos[v] : 0;
                var p = poses[i];
                if (dur <= 0 && retraso <= 0)
                {
                    (v.X, v.Y, v.Angulo, v.Escala, v.Moviendo) = (p.X, p.Y, p.Angulo, p.Escala, false);
                    continue;
                }
                (v.X0, v.Y0, v.A0, v.E0) = (v.X, v.Y, v.Angulo, v.Escala);
                (v.X1, v.Y1, v.A1, v.E1) = (p.X, p.Y, p.Angulo, p.Escala);
                (v.Inicio, v.Dur, v.Curva, v.Moviendo) = (Time.time + retraso, Mathf.Max(dur, 0.001f), anim.Movimientos[mov].Curva, true);
            }
            foreach (int i in Enumerable.Range(0, vistas.Count).OrderBy(i => poses[i].Profundidad)) vistas[i].Rt.SetAsLastSibling();
            if (arrastrada != null) arrastrada.Rt.SetAsLastSibling();
            foreach (var v in vistas) Colocar(v);
        }

        /// <summary>Pone la carta en su pose de este fotograma: movimiento en curso, balanceo en reposo y sacudida.</summary>
        void Colocar(Vista v)
        {
            if (v.Moviendo && Time.time >= v.Inicio)
            {
                float k = (Time.time - v.Inicio) / v.Dur, c = Curvas.Valor(v.Curva, k, anim.Rebote);
                v.X = Mathf.LerpUnclamped(v.X0, v.X1, c);
                v.Y = Mathf.LerpUnclamped(v.Y0, v.Y1, c);
                v.Angulo = Mathf.LerpUnclamped(v.A0, v.A1, c);
                v.Escala = Mathf.LerpUnclamped(v.E0, v.E1, c);
                if (k >= 1) (v.X, v.Y, v.Angulo, v.Escala, v.Moviendo) = (v.X1, v.Y1, v.A1, v.E1, false);
            }
            var b = anim.Balanceo;
            // La carta con hover o seleccionada se queda quieta; al soltarla retoma el balanceo poco a poco.
            v.Balanceo = Mathf.MoveTowards(v.Balanceo, v.Quieta ? 0 : 1, Time.deltaTime / Mathf.Max(0.001f, Duracion(v.Quieta ? b.Detener : b.Retomar)));
            float angulo = v.Angulo, y = v.Y, dx = 0;
            if (!Partida.Config.ReducirAnimaciones && !v.Libre)
            {
                float fase = Time.time * 1000 / b.Periodo * Mathf.PI * 2 + v.Fase;
                angulo += Mathf.Sin(fase) * b.Grados * v.Balanceo;
                y += Mathf.Cos(fase) * b.Pixeles * v.Balanceo;
            }
            if (v.Sacudida >= 0)
            {
                var s = anim.Sacudida;
                float per = Duracion(s.Duracion), t = Time.time - v.Sacudida;
                if (per <= 0 || t >= per * 2 * s.Veces) v.Sacudida = -1;
                else
                {
                    float fase = t % (per * 2) / per;
                    dx = s.Distancia * Curvas.Valor("Sine.easeInOut", fase <= 1 ? fase : 2 - fase);
                }
            }
            v.Rt.anchoredPosition = new Vector2(v.X + dx, -y);
            v.Rt.localEulerAngles = new Vector3(0, 0, -angulo);
            v.Rt.localScale = Vector3.one * v.Escala;
        }

        /// <summary>Dibuja el contenido de cada carta: apaga las que no se pueden jugar y resalta la seleccionada.</summary>
        void RefrescarCartas()
        {
            for (int i = 0; i < vistas.Count; i++)
            {
                var v = vistas[i];
                v.Rt.sizeDelta = new Vector2(cartaW, cartaH);
                for (int k = v.Rt.childCount - 1; k >= 0; k--) Destroy(v.Rt.GetChild(k).gameObject);
                bool jugable = Interaccion.MotivoBloqueo(combate, data, i, idioma) == null;
                DibujarCarta(v.Rt, v.Id, jugable, i == seleccion, combate.Coste(combate.Mascota, v.Id));
            }
        }

        void DibujarCarta(Transform t, string id, bool jugable, bool marcada, int coste)
        {
            var carta = data.Carta(id);
            float w = cartaW, h = cartaH, pad = w * 0.07f, fs = Mathf.Max(9, w / 9);
            var color = carta.Tipo == "ataque" ? Colores.Ataque : Colores.Magia;
            // Sin transparencia: las cartas se superponen y no debe verse la de detrás.
            lienzoCartas.Caja(0, 0, w, h, jugable ? Colores.PanelClaro : Colores.Panel, marcada ? Colores.Acento : color, marcada ? 4 : 3, null, t);
            var tinta = jugable ? Colores.Texto : Colores.TextoTenue;
            lienzoCartas.Texto(w - pad - fs * 1.5f, pad, fs * 1.5f, fs * 1.4f, coste.ToString(), fs * 1.1f, jugable ? Colores.Acento : Colores.TextoTenue, true, TextAnchor.UpperRight, t);
            var nombre = lienzoCartas.Texto(pad, pad, w - pad * 2 - fs * 1.6f, fs * 2.6f, carta.Nombre.T(idioma), fs, tinta, true, TextAnchor.UpperLeft, t);
            float cy = pad + Mathf.Min(fs * 2.6f, nombre.preferredHeight) + 2;
            lienzoCartas.Icono(pad, cy, fs * 0.9f, "iconos/" + carta.Tipo, Colores.TextoTenue, t);
            lienzoCartas.Texto(pad + fs, cy, w - pad * 2 - fs, fs * 1.1f, carta.Tipo == "ataque" ? "Ataque · fin de turno" : "Magia", fs * 0.7f, Colores.TextoTenue, false, TextAnchor.UpperLeft, t);
            cy += fs * 1.1f;
            // Cada efecto en su fila, con su icono (aplicarEstado usa el del estado).
            float anchoIcono = fs * 1.05f, anchoTexto = w - pad * 2 - anchoIcono;
            foreach (var e in carta.Efectos)
            {
                if (cy >= h - pad) break;
                var texto = Textos.Efecto(e, data, idioma);
                float alto = Mathf.Min(Lienzo.Alto(texto, fs * 0.78f, anchoTexto), h - pad - cy);
                var icono = e.Tipo == "aplicarEstado" ? "estados/" + e.Estado : data.Iconos.Efectos.ContainsKey(e.Tipo) ? "iconos/" + e.Tipo : null;
                if (icono != null) lienzoCartas.Icono(pad, cy, fs * 0.95f, icono, tinta, t);
                lienzoCartas.Texto(pad + anchoIcono, cy, anchoTexto, alto, texto, fs * 0.78f, tinta, false, TextAnchor.UpperLeft, t);
                cy += alto + fs * 0.15f;
            }
        }

        /// <summary>Carta del enemigo, fuera de la mano. Con `perdida`, un aviso de por qué no tuvo efecto.</summary>
        RectTransform CrearCartaSuelta(string id, string perdida)
        {
            var rt = lienzoCartas.Rect(0, 0, cartaW, cartaH, Color.clear);
            rt.pivot = new Vector2(0.5f, 0.5f);
            rt.GetComponent<Image>().raycastTarget = false;
            var g = rt.gameObject.AddComponent<CanvasGroup>();
            g.blocksRaycasts = false;
            DibujarCarta(rt, id, true, false, data.Carta(id).Coste);
            if (perdida != null)
                lienzoCartas.Texto(-cartaW * 0.2f, -m.Letra * 2, cartaW * 1.4f, m.Letra * 2, $"Perdida: está {NombreEstado(perdida)}", m.Letra * 0.7f, Colores.Error, true, TextAnchor.LowerCenter, rt);
            return rt;
        }

        // ---------- Puntero: hover, toque y arrastre ----------

        void Puntero()
        {
            bool bloqueado = ocupado || combate.Resultado != null || panel != null
                || GetComponent<PantallaDialogo>() != null || GetComponent<PantallaConfig>() != null || GetComponent<PantallaDatos>() != null;
            if (bloqueado)
            {
                pulsada = null;
                if (arrastrada != null) { arrastrada.Libre = false; arrastrada = null; Resaltar(null, null, -1); Recolocar("volver"); }
                return;
            }
            var raton = Input.mousePosition;
            var p = new Vector2(raton.x / Lienzo.Escala, (Screen.height - raton.y) / Lienzo.Escala);
            // Sin else: un clic rápido trae la pulsación y la suelta en el mismo fotograma.
            bool baja = Input.GetMouseButtonDown(0), sube = Input.GetMouseButtonUp(0);
            if (baja)
            {
                pulsada = CartaEn(p.x, p.y);
                pulsadaEn = p;
            }
            if (Input.GetMouseButton(0))
            {
                if (arrastrada == null && pulsada is int i && Vector2.Distance(p, pulsadaEn) > anim.Arrastre.Umbral) EmpezarArrastre(i);
                if (arrastrada != null) Arrastrar(p);
            }
            if (sube)
            {
                if (arrastrada != null) Soltar(p);
                else if (pulsada is int i && i < vistas.Count) Ejecutar(Interaccion.TocarCarta(seleccion, combate, data, i));
                pulsada = null;
            }
            if (!baja && !sube && !Input.GetMouseButton(0) && !Application.isMobilePlatform)
            {
                // El hover es solo del ratón: en el teléfono el último toque dejaría una carta levantada.
                var i = CartaEn(p.x, p.y);
                if (i != hover) { hover = i; Recolocar("hover"); }
            }
        }

        /// <summary>
        /// Carta bajo el puntero, o null. En la franja de la mano decide la x (la carta con el centro más cercano),
        /// no lo que se dibuja encima; por arriba de la franja, solo la seleccionada, que sube más.
        /// </summary>
        int? CartaEn(float x, float y)
        {
            if (vistas.Count == 0) return null;
            var p = anim.Poses;
            float arriba = baseY - cartaH * (p.HoverEscala / 2 + p.HoverSubida);
            if (y < arriba)
            {
                if (seleccion is int s && s < vistas.Count && !vistas[s].Libre)
                {
                    var v = vistas[s];
                    if (Mathf.Abs(x - v.X) <= cartaW * v.Escala / 2 && Mathf.Abs(y - v.Y) <= cartaH * v.Escala / 2) return s;
                }
                return null;
            }
            var reposo = Reposo();
            if (y > baseY + cartaH * (0.5f + anim.Abanico.Caida) || x < reposo[0].X - cartaW / 2 || x > reposo[^1].X + cartaW / 2) return null;
            return Interaccion.CartaBajoPuntero(reposo, x, hover, anim.Hover.Histeresis);
        }

        void EmpezarArrastre(int i)
        {
            var v = vistas[i];
            arrastrada = v;
            pulsada = null;
            hover = null;
            (v.Libre, v.Moviendo, v.Angulo, v.Escala) = (true, false, 0, anim.Poses.ArrastreEscala);
            Recolocar("hover");
        }

        void Arrastrar(Vector2 p)
        {
            var v = arrastrada;
            (v.X, v.Y) = (p.x, p.y);
            int de = vistas.IndexOf(v);
            var (zona, id) = ZonaEn(p);
            Resaltar(zona, id, de);
            if (zona != "mano") return;
            int a = Interaccion.PosicionEnMano(Poses(), p.x);
            if (a == de) return;
            Interaccion.MoverCarta(combate.Mazo.Mano, de, a);
            Interaccion.MoverCarta(vistas, de, a);
            seleccion = Interaccion.IndiceTrasMover(seleccion, de, a);
            Recolocar("reacomodar");
        }

        void Soltar(Vector2 p)
        {
            var v = arrastrada;
            arrastrada = null;
            v.Libre = false;
            Resaltar(null, null, -1);
            var (zona, id) = ZonaEn(p);
            Ejecutar(Interaccion.SoltarCarta(combate, data, vistas.IndexOf(v), zona, id));
        }

        (string zona, string id) ZonaEn(Vector2 p)
        {
            foreach (var (id, r) in criaturas)
            {
                var c = combate.Combatiente(id);
                if (c.Bando == "enemigo" && c.Salud > 0 && r.Contains(p)) return ("enemigo", id);
            }
            return p.y > manoArriba ? ("mano", null) : ("arriba", null);
        }

        /// <summary>Durante el arrastre, marca dónde caería la carta.</summary>
        void Resaltar(string zona, string id, int i)
        {
            if (resaltado != null) Destroy(resaltado.gameObject);
            resaltado = null;
            Rect r;
            if (zona == "enemigo") r = criaturas[id];
            else if (zona == "arriba" && i >= 0 && Interaccion.ObjetivosValidos(combate, data, i).Count == 0) r = new Rect(m.Margen, m.Margen, m.W - m.Margen * 2, manoArriba - m.Margen);
            else return;
            var acento = Colores.Acento;
            resaltado = lienzoCartas.Rect(r.x, r.y, r.width, r.height, new Color(acento.r, acento.g, acento.b, 0.12f));
            resaltado.GetComponent<Image>().raycastTarget = false;
            foreach (var (x, y, w, h) in new[] { (0f, 0f, r.width, 3f), (0f, r.height - 3, r.width, 3f), (0f, 0f, 3f, r.height), (r.width - 3, 0f, 3f, r.height) })
                lienzoCartas.Rect(x, y, w, h, acento, null, resaltado).GetComponent<Image>().raycastTarget = false;
            resaltado.SetAsFirstSibling();
        }

        // ---------- Dibujo ----------

        void Dibujar()
        {
            tamano = new Vector2Int(Screen.width, Screen.height);
            m = Medidas.De(Screen.width / Lienzo.Escala, Screen.height / Lienzo.Escala);
            lienzo.Limpiar();
            lienzoArriba.Limpiar();
            lienzoCartas.Raiz.GetComponent<CanvasScaler>().scaleFactor = Lienzo.Escala;
            lienzo.Rect(0, 0, m.W, m.H, Colores.Fondo, TocarVacio);
            if (Expedicion != null && lienzo.Fondo(0, 0, m.W, m.H, Expedicion.Ruta) is RawImage fondo) fondo.color = new Color(1, 1, 1, 0.35f);
            if (combate == null) { BorrarVistas(); DibujarEleccion(); return; }
            DibujarCombate();
        }

        /// <summary>Fila de botones que salta de línea si no cabe. Devuelve la y siguiente.</summary>
        float FilaBotones(float y, IEnumerable<(string texto, Action accion, bool marcado)> botones)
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

        void DibujarEleccion()
        {
            float f = m.Letra, y = m.Margen;
            lienzo.Texto(m.Margen, y, m.W, f * 2, "Combate de prueba", f * 1.4f, Colores.Acento, true);
            y += f * 2.5f;
            lienzo.Texto(m.Margen, y, m.W, f * 1.6f, "Mascota", f, Colores.TextoTenue);
            y = FilaBotones(y + f * 1.5f, data.Mascotas.Select(x => (x.Nombre.T(idioma), (Action)(() => { mascota = x.Id; Dibujar(); }), x.Id == mascota)));
            lienzo.Texto(m.Margen, y, m.W, f * 1.6f, "Enemigo", f, Colores.TextoTenue);
            y = FilaBotones(y + f * 1.5f, data.Enemigos.Select(x => (x.Nombre.T(idioma), (Action)(() => { enemigo = x.Id; Dibujar(); }), x.Id == enemigo)));
            y = FilaBotones(y, new[] { (campeon ? "Campeón: sí" : "Campeón: no", (Action)(() => { campeon = !campeon; Dibujar(); }), campeon) });
            lienzo.Boton(m.Margen, y + m.Margen, "Empezar combate", f * 1.2f, Empezar);
        }

        void DibujarCombate()
        {
            float f = m.Letra, M = m.Margen;
            if (combate.Resultado == null) Sonido.Musica(Expedicion?.Actual is Nodo n && (n.Tipo == "jefe" || n.Tipo == "miniboss") ? "boss" : "combate");

            // Barra superior: ronda, botones (de derecha a izquierda) y orden de turnos.
            lienzo.Texto(M, M, m.W / 2, f * 1.8f, $"Ronda {combate.Ronda}", f * 1.2f, Colores.Acento, true);
            float bx = m.W - M;
            var ic = ArteJuego.Iconos;
            void Arriba(string texto, Action accion, string icono = null)
            {
                float w = Lienzo.AnchoBoton(texto, f * 0.8f, icono);
                bx -= w;
                lienzo.Boton(bx, M, texto, f * 0.8f, accion, true, null, w, texto == "Depuración" && depuracion, false, icono);
                bx -= M / 2;
            }
            if (Expedicion == null) Arriba("Otro combate", () => { combate = null; Dibujar(); });
            else Arriba("Pausa", () => PantallaDialogo.Pausa(gameObject, null, AlSalirAlMenu, Dibujar), ic["pausa"]);
            Arriba("Depuración", () => { depuracion = !depuracion; Dibujar(); }, ic["depuracion"]);
            Arriba("Datos", () => PantallaDatos.Mostrar(gameObject), ic["datos"]);
            var turnos = string.Join(" → ", combate.Orden.Select((id, i) => i == combate.Turno ? $"[{Textos.Nombre(combate, data, id, idioma)}]" : Textos.Nombre(combate, data, id, idioma)));
            lienzo.Texto(M, M + f * 2.2f, m.W - M * 2, f * 1.4f, "Turnos: " + turnos, f * 0.8f, Colores.TextoTenue);
            float arriba = M + f * 3.8f;

            // Abajo: botones, la mano en abanico (con hueco para la caída, el giro y el balanceo) y el registro.
            float altoBoton = f * 0.9f * 2.2f, yBotones = m.H - M - altoBoton;
            var cfg = anim.Carta;
            cartaH = Mathf.Min(m.H * cfg.AltoMaxPantalla, m.W * (m.Vertical ? cfg.AnchoMaxVertical : 1 / 3.2f) * cfg.Proporcion, f * 13);
            cartaW = cartaH / cfg.Proporcion;
            baseY = yBotones - M - cartaH / 2 - cartaH * anim.Abanico.Caida - cartaW * Mathf.Sin(anim.Abanico.GiroMaximo * Mathf.Deg2Rad) / 2;
            manoArriba = baseY - cartaH / 2 - M;
            float altoRegistro = (m.Vertical ? 5 : 4) * f * 0.8f * 1.25f, yRegistro = manoArriba - altoRegistro;

            criaturas.Clear();
            DibujarCriaturas(arriba, yRegistro - M);
            DibujarRegistro(yRegistro, altoRegistro);
            DibujarBotones(yBotones);

            if (seleccion is int s && s < vistas.Count) DibujarTooltip(s);
            if (aviso != null) lienzoArriba.Texto(M, manoArriba - f * 2, m.W - M * 2, f * 1.6f, aviso, f, Colores.Error, true, TextAnchor.MiddleCenter);
            if (globo != null) DibujarGlobo();
            if (depuracion) DibujarDepuracion(arriba);
            if (panel == "mazo") DibujarMazo();
            else if (panel != null) DibujarPanelCriatura(panel);
            if (combate.Resultado != null) DibujarFin();

            // Al cambiar el tamaño, la mano se rehace al instante; si no, solo se redibuja su contenido.
            if (!ocupado && vistas.Count > 0 && !Mathf.Approximately(anchoVistas, cartaW))
            {
                foreach (var v in vistas) v.Moviendo = false;
                RefrescarCartas();
                Recolocar(null);
            }
            else RefrescarCartas();
            anchoVistas = cartaW;
        }

        void DibujarCriaturas(float arriba, float abajo)
        {
            var vivas = combate.Combatientes.Where(c => c.Invocador == null || c.Salud > 0).ToList();
            var lado = vivas.Where(c => c.Bando == "mascota").ToList();
            var enemigos = vivas.Where(c => c.Bando == "enemigo").ToList();
            if (m.Vertical)
            {
                float medio = (arriba + abajo) / 2;
                Fila(enemigos, 0, m.W, arriba, medio - m.Margen / 2);
                Fila(lado, 0, m.W, medio + m.Margen / 2, abajo);
            }
            else
            {
                Fila(lado, 0, m.W * 0.45f, arriba, abajo);
                Fila(enemigos, m.W * 0.45f, m.W, arriba, abajo);
            }
        }

        /// <summary>Una fila de criaturas centrada en la zona [x0, x1] × [y0, y1].</summary>
        void Fila(List<Combatiente> lista, float x0, float x1, float y0, float y1)
        {
            if (lista.Count == 0) return;
            float M = m.Margen, n = lista.Count;
            // En horizontal, más anchas: si son bajas, la imagen va al lado de los textos.
            float w = Mathf.Min(m.Letra * (m.Vertical ? 11 : 17), (x1 - x0 - M * (n + 1)) / n);
            float x = (x0 + x1) / 2 - (w * n + M * (n - 1)) / 2;
            foreach (var c in lista)
            {
                DibujarCriatura(c, x, y0, w, y1 - y0);
                x += w + M;
            }
        }

        void DibujarCriatura(Combatiente c, float x, float y, float w, float h)
        {
            criaturas[c.Id] = new Rect(x, y, w, h);
            float f = m.Letra, pad = f * 0.4f;
            bool esObjetivo = seleccion is int s && s < combate.Mazo.Mano.Count && Interaccion.ObjetivosValidos(combate, data, s).Contains(c.Id);
            bool actua = combate.Resultado == null && combate.Actor == c;
            var borde = esObjetivo ? Colores.Acento : actua ? Colores.Texto : Colores.Borde;
            var caja = lienzo.Caja(x, y, w, h, Colores.Panel, borde, esObjetivo ? 4 : 2, () => { if (!ocupado) Ejecutar(Interaccion.TocarCriatura(seleccion, combate, data, c.Id)); });
            var t = caja.transform;
            var (_, color, _) = Textos.Def(data, c);

            // Lo de abajo tiene alto fijo; el cuadro de color usa lo que sobra.
            // Estados: su icono y su número; las inmunidades, apagadas y sin número (el detalle, al tocar la criatura).
            var estados = c.Estados.Select(kv => ("estados/" + kv.Key, Colores.Estado(data.Estado(kv.Key).Tipo), kv.Value))
                .Concat(c.Inmunidades.Select(kv => ("estados/" + kv.Key, Colores.TextoTenue, 0))).ToList();
            float celda = f * 2.3f;
            int porFila = Mathf.Max(1, Mathf.FloorToInt((w - pad * 2) / celda));
            float altoEstados = (estados.Count + porFila - 1) / porFila * f * 1.4f;
            float altoTextos = f * 1.4f + (f * 0.6f + f * 0.9f) * 2 + f * 0.9f + altoEstados;
            float lado = Mathf.Max(f, Mathf.Min(w - pad * 2, f * 10, h - pad * 3 - altoTextos));
            // Poco alto (pantallas bajas): la imagen a la izquierda, del alto de la caja, y los textos a su lado.
            bool alLado = lado < f * 4 && w > f * 12;
            float px = pad, tw = w - pad * 2;
            if (alLado)
            {
                lado = Mathf.Min(h - pad * 2, w * 0.4f);
                px = pad * 2 + lado;
                tw = w - px - pad;
                porFila = Mathf.Max(1, Mathf.FloorToInt(tw / celda));
            }
            // Su imagen de /arte (o un cuadrado de su color), animada. Los que cayeron antes de abrir la pantalla, ya caídos.
            if (c.Salud <= 0 && animando.GetValueOrDefault(c.Id).Nombre != "derrota") animando[c.Id] = new EstadoAnimacion { Nombre = "derrota", Inicio = -100 };
            string id = c.Id;
            var img = lienzo.Retrato(alLado ? pad : (w - lado) / 2, alLado ? (h - lado) / 2 : pad, lado, lado, TipoArte(c), c.DefId, c.Salud > 0 ? Colores.Hex(color) : Colores.Borde, t);
            Animador.Poner(img, TipoArte(c), c.DefId, "reposo", () => animando.GetValueOrDefault(id));
            float cy = alLado ? pad : pad * 2 + lado;
            lienzo.Texto(px, cy, tw, f * 1.4f, Textos.Nombre(combate, data, c.Id, idioma), f, Colores.Texto, true, TextAnchor.UpperCenter, t);
            cy += f * 1.4f;
            cy = Barra(t, px, cy, tw, f, c.Salud, c.VidaMaxima, Colores.Vida, $"Vida {c.Salud}/{c.VidaMaxima}", "iconos/vida", Colores.Hex("#8fd99a"));
            cy = Barra(t, px, cy, tw, f, c.Concentracion, c.ConcentracionMax, Colores.Concentracion, $"Concentración {c.Concentracion}/{c.ConcentracionMax}", "iconos/concentracion", Colores.Hex("#8fb0f5"));
            int armadura = c.ArmaduraBase + c.Armadura;
            lienzo.Texto(px, cy, tw, f * 0.9f, armadura > 0 ? $"Armadura {armadura}" : "", f * 0.7f, Colores.TextoTenue, false, TextAnchor.UpperLeft, t);
            cy += f * 0.9f;
            for (int i = 0; i < estados.Count; i++)
            {
                var (icono, tinta, n) = estados[i];
                float ex = px + i % porFila * celda, ey = cy + i / porFila * f * 1.4f;
                lienzo.Icono(ex, ey, f * 1.2f, icono, tinta, t);
                if (n != 0) lienzo.Texto(ex + f * 1.2f, ey, celda - f * 1.2f, f * 1.2f, n.ToString(), f * 0.65f, tinta, true, TextAnchor.MiddleLeft, t);
            }
            if (c.Salud <= 0) lienzo.Texto(0, 0, w, h, "Fuera de combate", f, Colores.Error, true, TextAnchor.MiddleCenter, t);
        }

        string NombreEstado(string id) => data.Estado(id).Nombre.T(idioma);

        float Barra(Transform padre, float x, float y, float w, float f, int valor, int max, Color color, string texto, string icono, Color colorIcono)
        {
            lienzo.Icono(x, y + f * 0.55f, f * 0.95f, icono, colorIcono, padre);
            float alto = f * 0.6f;
            lienzo.Rect(x, y, w, alto, Colores.Barra, null, padre).GetComponent<Image>().raycastTarget = false;
            if (max > 0 && valor > 0) lienzo.Rect(x, y, w * Mathf.Min(1, (float)valor / max), alto, color, null, padre).GetComponent<Image>().raycastTarget = false;
            lienzo.Texto(x, y + alto, w, f * 0.9f, texto, f * 0.65f, Colores.TextoTenue, false, TextAnchor.UpperRight, padre);
            return y + alto + f * 0.9f;
        }

        void DibujarRegistro(float y, float alto)
        {
            float f = m.Letra * 0.8f;
            int caben = Mathf.Max(1, Mathf.FloorToInt(alto / (f * 1.25f)));
            lienzo.Rect(m.Margen, y, m.W - m.Margen * 2, alto, Colores.Panel).GetComponent<Image>().raycastTarget = false;
            lienzo.Texto(m.Margen * 1.5f, y, m.W - m.Margen * 3, alto, string.Join("\n", registro.Skip(Mathf.Max(0, registro.Count - caben))), f, Colores.TextoTenue);
        }

        void DibujarBotones(float y)
        {
            float s = m.Letra * 0.9f, x = m.Margen;
            var ic = ArteJuego.Iconos;
            string ordenar = "Ordenar", cambiar = "Cambiar mano", mazo = $"Mazo {combate.Mazo.Robo.Count}";
            float Total() => Lienzo.AnchoBoton(ordenar, s, ic["ordenar"]) + Lienzo.AnchoBoton(cambiar, s, ic["cambiarMano"])
                + Lienzo.AnchoBoton("Terminar turno", s, ic["terminarTurno"]) + Lienzo.AnchoBoton(mazo, s, ic["mazo"]) + m.Margen * 1.5f;
            // En pantallas estrechas no caben los cuatro con texto: esos tres se quedan con su icono.
            if (Total() > m.W - m.Margen * 2) (ordenar, cambiar, mazo) = ("", "", combate.Mazo.Robo.Count.ToString());
            x += lienzo.Boton(x, y, ordenar, s, Ordenar, true, null, null, false, false, ic["ordenar"]) + m.Margen / 2;
            lienzo.Boton(x, y, cambiar, s, CambiarMano, Interaccion.MotivoCambioMano(combate) == null, null, null, false, false, ic["cambiarMano"]);
            float wMazo = Lienzo.AnchoBoton(mazo, s, ic["mazo"]);
            rectMazo = new Rect(m.W - m.Margen - wMazo, y, wMazo, s * 2.2f);
            lienzo.Boton(rectMazo.x, y, mazo, s, () => { if (!ocupado) { panel = "mazo"; Dibujar(); } }, true, null, wMazo, false, false, ic["mazo"]);
            float wFin = Lienzo.AnchoBoton("Terminar turno", s, ic["terminarTurno"]);
            lienzo.Boton(rectMazo.x - m.Margen / 2 - wFin, y, "Terminar turno", s, TerminarTurno, combate.Resultado == null && combate.Actor == combate.Mascota, null, wFin, false, false, ic["terminarTurno"]);
        }

        /// <summary>Descripción completa de la carta seleccionada, encima de ella.</summary>
        void DibujarTooltip(int i)
        {
            var carta = data.Carta(combate.Mazo.Mano[i]);
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen * 2, f * 20), dentro = w - f * 1.2f;
            var estados = carta.Efectos.SelectMany(e => e.Tipo == "aplicarEstado" ? new[] { e.Estado } : e.Tipo == "quitarEstado" ? e.Estados.ToArray() : new string[0]).Distinct();
            var lineas = new List<string> { $"{(carta.Tipo == "ataque" ? "Ataque (termina el turno)" : "Magia")} · coste {carta.Coste}" };
            lineas.AddRange(carta.Efectos.Select(e => $"• {Textos.Efecto(e, data, idioma)}{(e.Objetivo == "propio" ? " (a ti)" : "")}"));
            lineas.AddRange(estados.Select(id => $"{NombreEstado(id)}: {data.Estado(id).Descripcion.T(idioma)}"));
            string cuerpo = string.Join("\n", lineas), motivo = Interaccion.MotivoBloqueo(combate, data, i, idioma);
            float altoCuerpo = Lienzo.Alto(cuerpo, f * 0.78f, dentro), altoMotivo = motivo == null ? 0 : Lienzo.Alto(motivo, f * 0.78f, dentro) + f * 0.3f;
            float h = f * 1.9f + altoCuerpo + altoMotivo + f * 0.4f;
            var p = anim.Poses;
            float arribaCarta = baseY - cartaH * p.SeleccionSubida - cartaH * p.SeleccionEscala / 2;
            float x = Mathf.Clamp(Poses()[i].X - w / 2, m.Margen, m.W - m.Margen - w), y = Mathf.Max(m.Margen, arribaCarta - h - 6);
            var t = lienzoArriba.Caja(x, y, w, h, FondoPanel, Colores.Acento, 2).transform;
            t.GetComponent<Image>().raycastTarget = false;
            lienzoArriba.Texto(f * 0.6f, f * 0.4f, dentro, f * 1.5f, carta.Nombre.T(idioma), f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            lienzoArriba.Texto(f * 0.6f, f * 1.9f, dentro, altoCuerpo, cuerpo, f * 0.78f, Colores.Texto, false, TextAnchor.UpperLeft, t);
            if (motivo != null) lienzoArriba.Texto(f * 0.6f, f * 2.2f + altoCuerpo, dentro, altoMotivo, motivo, f * 0.78f, Colores.Error, true, TextAnchor.UpperLeft, t);
        }

        void DibujarGlobo()
        {
            var r = criaturas.TryGetValue(combate.Mascota.Id, out var x0) ? x0 : new Rect(m.W / 2, m.Margen * 6, 0, 0);
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen * 2, f * 16), dentro = w - f;
            float h = Lienzo.Alto(globo, f * 0.9f, dentro) + f * 0.8f;
            float x = Mathf.Clamp(r.center.x - w / 2, m.Margen / 2, m.W - w - m.Margen / 2);
            float y = Mathf.Max(m.Margen / 2, r.y - h - m.Margen / 2);
            lienzoArriba.Caja(x, y, w, h, new Color(1, 1, 1, 0.95f), Colores.Acento, 2).GetComponent<Image>().raycastTarget = false;
            lienzoArriba.Texto(x + f / 2, y + f * 0.4f, dentro, h - f * 0.8f, globo, f * 0.9f, Colores.Fondo, false, TextAnchor.MiddleCenter);
        }

        /// <summary>Semilla, manos de prueba, más enemigos (solo fuera de una expedición), dados de desempate y registro.</summary>
        void DibujarDepuracion(float arriba)
        {
            float M = m.Margen, s = m.Letra * 0.75f, x = m.Vertical ? M : m.W * 0.4f, w = m.W - x - M, abajo = manoArriba;
            lienzoArriba.Caja(x, arriba, w, abajo - arriba, FondoPanel, Colores.Borde, 1, () => { });
            float y = arriba + M / 2;
            lienzoArriba.Texto(x + M / 2, y, w - M, s * 1.4f, semilla, s, Colores.Acento);
            y += s * 1.4f + M / 2;
            var botones = new List<(string, Action)> { ("Mano 5", () => ManoDePrueba(5)), ("Mano 10", () => ManoDePrueba(10)), ("Mano 20", () => ManoDePrueba(20)) };
            botones.Add(("Galería", () => PantallaGaleria.Mostrar(gameObject, "arte")));
            botones.Add(("Sonidos", () => PantallaGaleria.Mostrar(gameObject, "sonidos")));
            // En una expedición el combate es el del mapa: no se cambia ni se reinicia.
            if (Expedicion == null)
            {
                foreach (int n in new[] { 1, 2, 3 }) botones.Add(($"{n} enemigo{(n > 1 ? "s" : "")}", () => { numEnemigos = n; Empezar(); }));
                botones.Add(("Reiniciar", Empezar));
            }
            float bx = x + M / 2, alto = s * 2.2f;
            foreach (var (texto, accion) in botones)
            {
                float bw = Lienzo.Ancho(texto, s, true) + s * 1.4f;
                if (bx + bw > x + w - M / 2) { bx = x + M / 2; y += alto + 4; }
                bx += lienzoArriba.Boton(bx, y, texto, s, accion) + 4;
            }
            y += alto + M / 2;
            var lineas = new List<string> { "Dados de desempate (el jugador no los ve):" };
            lineas.AddRange(tiradas.Count > 0 ? tiradas : new List<string> { "(ninguno todavía)" });
            lineas.Add("");
            lineas.Add("Registro:");
            int cabe = Mathf.Max(0, Mathf.FloorToInt((abajo - y - M / 2) / (s * 1.25f)) - lineas.Count);
            lineas.AddRange(registro.Skip(Mathf.Max(0, registro.Count - cabe)));
            lienzoArriba.Texto(x + M / 2, y, w - M, abajo - y - M / 4, string.Join("\n", lineas), s, Colores.Texto);
        }

        /// <summary>Ventana centrada con título, texto y un botón Cerrar.</summary>
        void Dialogo(string titulo, string texto)
        {
            float f = m.Letra, w = Mathf.Min(m.W - m.Margen * 2, f * 26), h = Mathf.Min(m.H - m.Margen * 2, f * 24);
            float x = (m.W - w) / 2, y = (m.H - h) / 2;
            lienzoArriba.Rect(0, 0, m.W, m.H, new Color(0, 0, 0, 0.6f), () => { panel = null; Dibujar(); });
            var t = lienzoArriba.Caja(x, y, w, h, Colores.Panel, Colores.Borde, 2, () => { }).transform;
            lienzoArriba.Texto(f, f, w - f * 2, f * 1.8f, titulo, f * 1.2f, Colores.Acento, true, TextAnchor.UpperLeft, t);
            lienzoArriba.Texto(f, f * 3, w - f * 2, h - f * 6.5f, texto, f * 0.85f, Colores.Texto, false, TextAnchor.UpperLeft, t);
            lienzoArriba.Boton(f, h - f * 3.2f, "Cerrar", f, () => { panel = null; Dibujar(); }, true, t);
        }

        void DibujarMazo()
        {
            // Solo qué cartas quedan, no su orden.
            var robo = combate.Mazo.Robo;
            var lineas = robo.GroupBy(id => data.Carta(id).Nombre.T(idioma)).OrderBy(g => g.Key).Select(g => $"{g.Key} ×{g.Count()}");
            Dialogo($"Mazo ({robo.Count})", robo.Count > 0 ? string.Join("\n", lineas) : "No quedan cartas por robar.");
        }

        void DibujarPanelCriatura(string id)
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
                lineas.Add("\nInmune a:\n" + string.Join("\n", c.Inmunidades.Select(kv => $"• {NombreEstado(kv.Key)} ({kv.Value} turnos)")));
            Dialogo(Textos.Nombre(combate, data, id, idioma), string.Join("\n", lineas));
        }

        void DibujarFin()
        {
            float f = m.Letra;
            lienzoArriba.Rect(0, 0, m.W, m.H, new Color(0, 0, 0, 0.65f), () => { });
            bool victoria = combate.Resultado == "victoria";
            float y = m.H * 0.35f;
            lienzoArriba.Texto(0, y, m.W, f * 3, victoria ? "¡Victoria!" : "Derrota", f * 2.2f, victoria ? Colores.Bien : Colores.Error, true, TextAnchor.MiddleCenter);
            lienzoArriba.Texto(0, y + f * 3, m.W, f * 1.6f, $"Vida: {combate.Mascota.Salud}/{combate.Mascota.VidaMaxima}", f, Colores.Texto, false, TextAnchor.MiddleCenter);
            float w = Lienzo.Ancho("Elegir otro combate", f, true) + f * 1.4f;
            if (Expedicion != null)
            {
                lienzoArriba.Boton((m.W - w) / 2, y + f * 5.5f, "Seguir", f, () => AlTerminar(combate), true, null, w);
                return;
            }
            lienzoArriba.Boton((m.W - w) / 2, y + f * 5.5f, "Otra vez", f, Empezar, true, null, w);
            lienzoArriba.Boton((m.W - w) / 2, y + f * 8.5f, "Elegir otro combate", f, () => { combate = null; Dibujar(); }, true, null, w);
        }
    }
}
