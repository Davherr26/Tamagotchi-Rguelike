// Menú principal, la entrada del juego (como MenuScene de la web): continuar, nueva partida, cargar partida y
// configuración, con 3 ranuras. Al jugar añade PantallaCasa y se esconde hasta "Guardar y salir al menú".
// También cuenta el tiempo jugado de la ranura activa (solo con el juego a la vista).
using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Juego
{
    public class PantallaMenu : MonoBehaviour
    {
        const float TICK_TIEMPO = 10;

        GameData data;
        Lienzo lienzo;
        Vector2Int tamano;
        /// <summary>"inicio", "nueva" o "cargar".</summary>
        string modo = "inicio";
        PantallaCasa casa;
        float tiempo;

        static Ranuras R => Partida.Ranuras;
        string idioma => Partida.Idioma(data);

        void Start()
        {
            data = Partida.CargarDatos();
            lienzo = Lienzo.Crear(transform);
            Dibujar();
        }

        void Update()
        {
            if (R.Activa != null && Application.isFocused && (tiempo += Time.unscaledDeltaTime) >= TICK_TIEMPO) SumarTiempo();
            if (casa == null && new Vector2Int(Screen.width, Screen.height) != tamano) Dibujar();
        }

        void SumarTiempo()
        {
            R.SumarTiempo(tiempo * 1000);
            tiempo = 0;
        }

        void Modo(string nuevo)
        {
            modo = nuevo;
            Dibujar();
        }

        void Jugar(int n, bool nueva)
        {
            if (nueva) R.Crear(n);
            else R.Usar(n);
            modo = "inicio";
            tiempo = 0;
            lienzo.Raiz.gameObject.SetActive(false);
            casa = gameObject.AddComponent<PantallaCasa>();
            casa.Data = data;
            casa.AlSalirAlMenu = () =>
            {
                SumarTiempo();
                Destroy(casa);
                casa = null;
                R.Soltar();
                lienzo.Raiz.gameObject.SetActive(true);
                Dibujar();
            };
        }

        // ---------- Dibujo ----------

        void Dibujar()
        {
            tamano = new Vector2Int(Screen.width, Screen.height);
            lienzo.Limpiar();
            var m = Medidas.De(Screen.width / Lienzo.Escala, Screen.height / Lienzo.Escala);
            lienzo.Rect(0, 0, m.W, m.H, Colores.Fondo);
            Sonido.Musica("menu");
            if (modo == "inicio") DibujarInicio(m);
            else DibujarRanuras(m);
        }

        void DibujarInicio(Medidas m)
        {
            float f = m.Letra;
            lienzo.Texto(0, m.H * 0.18f - f * 1.5f, m.W, f * 3, "Tamagotchi Roguelike", f * 2, Colores.Acento, true, TextAnchor.MiddleCenter);
            lienzo.Texto(0, m.H * 0.18f + f * 1.6f, m.W, f * 1.5f, "(nombre provisional)", f * 0.8f, Colores.TextoTenue, false, TextAnchor.UpperCenter);
            var ic = ArteJuego.Iconos;
            var botones = new List<(string, Action, string)>();
            if (R.Ultima() is int ultima && R.Resumen(data, ultima).Estado == "ok") botones.Add(("Continuar", () => Jugar(ultima, false), ic["continuar"]));
            botones.Add(("Nueva partida", () => Modo("nueva"), ic["nuevaPartida"]));
            botones.Add(("Cargar partida", () => Modo("cargar"), ic["cargarPartida"]));
            botones.Add(("Configuración", () => PantallaConfig.Mostrar(gameObject, Dibujar), ic["configuracion"]));
            float s = f * 1.15f, w = Mathf.Min(m.W - m.Margen * 2, f * 16), y = m.H * 0.38f;
            foreach (var (texto, accion, icono) in botones)
            {
                lienzo.Boton((m.W - w) / 2, y, texto, s, accion, true, null, w, false, false, icono);
                y += s * 2.2f + m.Margen;
            }
        }

        /// <summary>Lista de ranuras. En «nueva», una libre empieza partida y una ocupada pide confirmar para sobrescribir.</summary>
        void DibujarRanuras(Medidas m)
        {
            float f = m.Letra, M = m.Margen;
            lienzo.Texto(M, M, m.W, f * 2, modo == "nueva" ? "Nueva partida: elige ranura" : "Cargar partida", f * 1.3f, Colores.Acento, true);
            string iv = "iconos/volver";
            float wv = Lienzo.AnchoBoton("Volver", f * 0.85f, iv);
            lienzo.Boton(m.W - M - wv, M, "Volver", f * 0.85f, () => Modo("inicio"), true, null, wv, false, false, iv);
            float ancho = Mathf.Min(m.W - M * 2, f * 30), x = (m.W - ancho) / 2, y = M * 2 + f * 2.5f;
            for (int n = 1; n <= Ranuras.NUM; n++) y += DibujarRanura(m, n, R.Resumen(data, n), x, y, ancho) + M / 2;
        }

        float DibujarRanura(Medidas m, int n, ResumenRanura r, float x, float y, float ancho)
        {
            float f = m.Letra, M = m.Margen, lado = f * 3, s = f * 0.85f;
            string titulo = $"Ranura {n}";
            string detalle;
            if (r.Estado == "vacia") detalle = "Vacía";
            else if (r.Estado == "danada") detalle = "⚠ Guardado dañado: no se puede cargar.";
            else
            {
                titulo += " · " + data.Mascotas.First(p => p.Id == r.Mascota).Nombre.T(idioma);
                var zona = r.Zona == null ? "-" : data.Recorridos.First(z => z.Id == r.Zona).Nombre.T(idioma);
                detalle = $"Expediciones: {r.Expediciones} · Zona: {zona}{(r.EnExpedicion ? " (en expedición)" : "")}\nJugado: {Tiempo(r.TiempoJugado)} · Guardado: {Fecha(r.UltimoGuardado)}";
            }

            // Botones a la derecha.
            var botones = new List<(string texto, Action accion, bool peligro)>();
            if (r.Estado == "ok")
            {
                if (modo == "cargar") botones.Add(("Cargar", () => Jugar(n, false), false));
                else botones.Add(("Sobrescribir", () => PantallaDialogo.Confirmar(gameObject, $"Sobrescribir la ranura {n}",
                    "Se borra esta partida para siempre y empiezas una nueva en su lugar.", "Sobrescribir", () => Jugar(n, true)), true));
            }
            else if (r.Estado == "vacia" && modo == "nueva") botones.Add(("Empezar", () => Jugar(n, true), false));
            if (r.Estado != "vacia")
                botones.Add(("Borrar", () => PantallaDialogo.Confirmar(gameObject, $"Borrar la ranura {n}", "La partida se borra para siempre.", "Borrar", () => { R.Borrar(n); Dibujar(); }), true));

            float anchoBotones = botones.Sum(b => Lienzo.Ancho(b.texto, s, true) + s * 1.4f + M / 2);
            float izq = x + M + lado + M, anchoTexto = Mathf.Max(f * 6, ancho - (izq - x) - anchoBotones - M);
            // En vertical, si no caben al lado, los botones van debajo del texto.
            bool debajo = anchoTexto < f * 10;
            if (debajo) anchoTexto = ancho - (izq - x) - M;
            float altoDetalle = Lienzo.Alto(detalle, f * 0.8f, anchoTexto);
            float altoTexto = f * 1.5f + altoDetalle;
            float alto = Mathf.Max(lado + M * 1.4f, altoTexto + M * 1.4f + (debajo ? s * 2.2f + M / 2 : 0));
            lienzo.Caja(x, y, ancho, alto, Colores.PanelClaro, r.Estado == "danada" ? Colores.Error : Colores.Borde, 2);
            // Icono provisional: el color de la mascota activa.
            if (r.Estado == "ok") lienzo.Retrato(x + M, y + (alto - lado) / 2, lado, lado, "mascotas", r.Mascota, Colores.Hex(data.Mascotas.First(p => p.Id == r.Mascota).Color));
            else lienzo.Rect(x + M, y + (alto - lado) / 2, lado, lado, Colores.Panel);
            lienzo.Texto(izq, y + M * 0.7f, anchoTexto, f * 1.5f, titulo, f, Colores.Texto, true);
            lienzo.Texto(izq, y + M * 0.7f + f * 1.5f, anchoTexto, altoDetalle, detalle, f * 0.8f, r.Estado == "danada" ? Colores.Error : Colores.TextoTenue);
            float bx = x + ancho - M, by = debajo ? y + M * 0.7f + altoTexto + M / 2 : y + (alto - s * 2.2f) / 2;
            foreach (var (texto, accion, peligro) in Enumerable.Reverse(botones))
            {
                float w = Lienzo.Ancho(texto, s, true) + s * 1.4f;
                bx -= w;
                lienzo.Boton(bx, by, texto, s, accion, true, null, w, false, peligro);
                bx -= M / 2;
            }
            return alto;
        }

        static string Tiempo(double ms)
        {
            int min = (int)(ms / 60_000);
            return min < 60 ? $"{min} min" : $"{min / 60} h {min % 60} min";
        }

        static string Fecha(double ms) => DateTimeOffset.FromUnixTimeMilliseconds((long)ms).ToLocalTime().ToString("dd/MM/yyyy HH:mm");
    }
}
