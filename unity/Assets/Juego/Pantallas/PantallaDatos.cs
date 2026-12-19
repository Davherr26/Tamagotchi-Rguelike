// "Datos": todo lo de /data en una lista que se desplaza (mascotas, cartas, enemigos con sus prioridades,
// estados, recorridos y objetos), encima de la casa, el mapa o el combate. Solo lectura.
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace Juego
{
    public class PantallaDatos : MonoBehaviour
    {
        Lienzo lienzo;
        Vector2Int tamano;
        GameData data;
        string idioma => Partida.Idioma(data);

        public static void Mostrar(GameObject host) => host.AddComponent<PantallaDatos>();

        void Start()
        {
            Sonido.Efecto("ui/abrir_panel");
            data = Partida.CargarDatos();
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

        void Dibujar()
        {
            tamano = new Vector2Int(Screen.width, Screen.height);
            var m = Medidas.De(Screen.width / Lienzo.Escala, Screen.height / Lienzo.Escala);
            lienzo.Limpiar();
            float f = m.Letra, M = m.Margen;
            lienzo.Rect(0, 0, m.W, m.H, Colores.Fondo, () => { });
            lienzo.Texto(M, M, m.W / 2, f * 1.8f, "Datos del juego", f * 1.2f, Colores.Acento, true);
            string iv = "iconos/volver";
            float wVolver = Lienzo.AnchoBoton("Volver", f * 0.8f, iv);
            lienzo.Boton(m.W - M - wVolver, M, "Volver", f * 0.8f, () => Destroy(this), true, null, wVolver, false, false, iv);

            // Vista con máscara y contenido alto; ScrollRect da la rueda del ratón y el arrastre con el dedo.
            float arriba = M * 2 + f * 2, w = Mathf.Min(m.W - M * 2, f * 42), x = (m.W - w) / 2;
            var vista = lienzo.Rect(x, arriba, w, m.H - arriba - M, Color.clear);
            vista.gameObject.AddComponent<RectMask2D>();
            float y = 0;
            var contenido = lienzo.Rect(0, 0, w, 1, Color.clear, null, vista);
            foreach (var (titulo, parrafos) in Secciones())
            {
                lienzo.Texto(0, y, w, f * 1.8f, titulo, f * 1.1f, Colores.Acento, true, TextAnchor.UpperLeft, contenido);
                y += f * 1.9f;
                // Un texto por párrafo: uno solo con todo pasaría del límite de vértices de Unity.
                foreach (var p in parrafos)
                {
                    float h = Lienzo.Alto(p, f * 0.8f, w);
                    lienzo.Texto(0, y, w, h, p, f * 0.8f, Colores.Texto, false, TextAnchor.UpperLeft, contenido);
                    y += h + f * 0.6f;
                }
                y += f;
            }
            contenido.sizeDelta = new Vector2(w, y);
            var scroll = vista.gameObject.AddComponent<ScrollRect>();
            scroll.content = contenido;
            scroll.viewport = vista;
            scroll.horizontal = false;
            scroll.movementType = ScrollRect.MovementType.Clamped;
            scroll.scrollSensitivity = f * 2;
        }

        string T(Texto t) => t.T(idioma);
        string Carta(string id) => data.Cartas.FirstOrDefault(c => c.Id == id) is Carta c ? T(c.Nombre) : id;
        string Estado(string id) => data.Estados.FirstOrDefault(e => e.Id == id) is EstadoDef e ? T(e.Nombre) : id;

        static string Atributos(Atributos a) =>
            $"Vida {a.VidaMaxima} · Concentración {a.Concentracion} · Velocidad {a.Velocidad} · Armadura {a.Armadura} · Daño {a.Dano:0.##} · Reducción de daño {a.ReduccionDano:0.##}";

        string Pasivas(List<Pasiva> pasivas) =>
            pasivas.Count == 0 ? "" : "\nPasivas: " + string.Join("; ", pasivas.Select(p => $"{T(p.Nombre)} ({T(p.Descripcion)})"));

        string Condicion(Condicion c)
        {
            var partes = new List<string> { c.Tipo };
            if (c.Objetivo != null) partes.Add(c.Objetivo);
            if (c.Estado != null) partes.Add(Estado(c.Estado));
            if (c.Porcentaje != 0) partes.Add($"{c.Porcentaje:0.##} %");
            if (c.Veces != 0) partes.Add($"×{c.Veces}");
            return string.Join(" ", partes);
        }

        IEnumerable<(string, List<string>)> Secciones()
        {
            yield return ("Mascotas", data.Mascotas.Select(x =>
                $"{T(x.Nombre)}{(x.DesbloqueadaAlInicio ? "" : " (bloqueada al inicio)")}\n{Atributos(x.Atributos)}" +
                (x.Categorias.Count > 0 ? $"\nCategorías: {string.Join(", ", x.Categorias)}" : "") + Pasivas(x.Pasivas) +
                $"\nMazo: {string.Join(", ", x.Mazo.Select(e => $"{Carta(e.Carta)} ×{e.Copias}"))}").ToList());

            yield return ("Cartas", data.Cartas.Select(c =>
                $"{T(c.Nombre)} · {c.Tipo} · coste {c.Coste} · objetivo {c.Objetivo}\n" +
                string.Join("\n", c.Efectos.Select(e => "• " + Textos.Efecto(e, data, idioma)))).ToList());

            yield return ("Enemigos", data.Enemigos.Select(x =>
                $"{T(x.Nombre)}\n{Atributos(x.Atributos)}" +
                (x.EstadosIniciales.Count > 0 ? "\nEmpieza con: " + string.Join(", ", x.EstadosIniciales.Select(kv => $"{Estado(kv.Key)} {kv.Value}")) : "") +
                Pasivas(x.Pasivas) + "\nPrioridades:\n" +
                string.Join("\n", x.Prioridades.OrderByDescending(p => p.Valor).Select(p =>
                    $"  {p.Valor}: {Carta(p.Carta)}{(p.Condiciones.Count > 0 ? " si " + string.Join(" y ", p.Condiciones.Select(Condicion)) : "")}"))).ToList());

            yield return ("Estados", data.Estados.Select(e => $"{T(e.Nombre)} ({e.Tipo}, dura: {e.Duracion}, al reaplicar: {e.Reaplicar})\n{T(e.Descripcion)}").ToList());

            yield return ("Recorridos", data.Recorridos.Select(r =>
                $"{T(r.Nombre)} · {r.Tipo} · {r.Mapa.Nodos.Count} nodos" +
                (r.Mapa.Combates != null ? "\nCombates: " + string.Join("; ", r.Mapa.Combates.Properties().Where(p => p.Name != "_nota").Select(p => $"{p.Name}: {p.Value.ToString(Newtonsoft.Json.Formatting.None)}")) : "")).ToList());

            yield return ("Objetos", data.Objetos.Select(o => $"{T(o.Nombre)}\n{T(o.Descripcion)}").ToList());
        }
    }
}
