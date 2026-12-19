// Modelo de los JSON de /data (los mismos que usa la versión web).
// Newtonsoft ignora las claves que no están aquí (por ejemplo "_nota") y empareja los nombres sin
// distinguir mayúsculas. La validación completa de /data la hace `npm test` en la versión web.
// shortcut: Unity no valida /data por su cuenta; si algún día se edita /data sin la versión web, portar la validación.
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;

namespace Juego
{
    public class Texto
    {
        public string Es;
        public string En;
        /// <summary>Texto en el idioma pedido; si no está traducido, en español.</summary>
        public string T(string idioma) => idioma == "en" && En != null ? En : Es;
    }

    public class EstadoBalance
    {
        public double? Dano, Recibido, Armadura, ArmaduraGanada, Curacion, Velocidad;
        public int? PerdidaPorTurno, Turnos;

        public double? Campo(string campo) => campo switch
        {
            "dano" => Dano, "recibido" => Recibido, "armadura" => Armadura,
            "armaduraGanada" => ArmaduraGanada, "curacion" => Curacion, "velocidad" => Velocidad, _ => null,
        };
    }

    public class Balance
    {
        public int CartasEnMano;
        public MazoBalance Mazo;
        public double ArmaduraK;
        public int MagiasPorTurnoEnemigo;
        public Dictionary<string, int> InmunidadTrasEstado = new();
        public double PerdidaDineroDerrota;
        public CampeonBalance Campeon;
        public int MaxInvocaciones;
        public Dictionary<string, EstadoBalance> Estados = new();
        public ObjetosBalance Objetos = new();
    }

    /// <summary>Espacios de objetos: los que se llevan a una expedición y los que caben en casa.</summary>
    public class ObjetosBalance { public int EspaciosExpedicion = 6, EspaciosCasa = 10; }

    public class MazoBalance { public int Tamano, MaxCopias; }
    public class CampeonBalance { public double Vida, Dano; }

    public class EstadoDef
    {
        public string Id, Tipo, Duracion, Reaplicar, Icono;
        public Texto Nombre, Descripcion;
    }

    /// <summary>Un efecto de carta. Según "tipo" se usan unos campos u otros.</summary>
    public class Efecto
    {
        public string Tipo;
        public int Cantidad = 1;
        public string Estado, Carta, Criatura, Objetivo;
        public List<string> Estados;
        public int? MaxActivas;
        public bool AunqueEsquive;
    }

    public class Carta
    {
        /// <summary>Imagen propia de /arte en vez de la de convención (Id.png).</summary>
        public string Icono;
        /// <summary>Sonido propio de /sonidos/combate en vez de jugar_ataque o jugar_magia.</summary>
        public string Sonido;
        public string Id, Tipo, Objetivo;
        public Texto Nombre;
        public int Coste;
        public List<string> Etiquetas = new();
        public List<string> Categorias = new();
        public List<Efecto> Efectos = new();
    }

    public class Atributos
    {
        public int VidaMaxima, Concentracion, Velocidad, Armadura;
        [JsonProperty("daño")] public double Dano;
        [JsonProperty("reduccionDaño")] public double ReduccionDano;
    }

    /// <summary>Efecto de una pasiva. Según "tipo" se usan unos campos u otros.</summary>
    public class EfectoPasiva
    {
        public string Tipo, Carta;
        public double DanoPorAtaque, VidaMenorQue;
        public int EsquivaCada, VelocidadCada, Concentracion, DanoPorAliado, EnvenenadoExtra, VelocidadPorTurno, Maximo;
    }

    public class Pasiva
    {
        public Texto Nombre, Descripcion;
        public EfectoPasiva Efecto;
    }

    public class EntradaMazo
    {
        public string Carta;
        public int Copias;
    }

    public class Mascota
    {
        /// <summary>Imagen propia de /arte en vez de la de convención (Id.png).</summary>
        public string Icono;
        public string Id, Color;
        public Texto Nombre;
        public bool DesbloqueadaAlInicio;
        public List<string> Categorias = new();
        public Atributos Atributos;
        public List<Pasiva> Pasivas = new();
        public List<EntradaMazo> Mazo = new();
        /// <summary>Horas que tarda cada necesidad en bajar de 100 a 0.</summary>
        public Dictionary<string, double> Necesidades = new();
    }

    public class Condicion
    {
        public string Tipo, Objetivo, Estado;
        public double Porcentaje;
        public int Veces;
    }

    public class Prioridad
    {
        [JsonProperty("prioridad")] public int Valor;
        public string Carta;
        public List<Condicion> Condiciones = new();
    }

    public class Enemigo
    {
        /// <summary>Imagen propia de /arte en vez de la de convención (Id.png).</summary>
        public string Icono;
        /// <summary>Sonido propio de /sonidos/mascotas/Id en vez de su "ataque".</summary>
        public string Sonido;
        public string Id, Color;
        public Texto Nombre;
        public Atributos Atributos;
        public Dictionary<string, int> EstadosIniciales = new();
        public List<Pasiva> Pasivas = new();
        public List<Prioridad> Prioridades = new();
        /// <summary>Objeto que da al vencerlo (por ejemplo, un jefe). No sale en cofres ni tiendas.</summary>
        public string ObjetoRecompensa;
    }

    public class Invocacion
    {
        /// <summary>Imagen propia de /arte en vez de la de convención (Id.png).</summary>
        public string Icono;
        public string Id, Color, Carta;
        public Texto Nombre;
        public Atributos Atributos;
    }

    public class EstadoCantidad
    {
        public string Estado;
        public int Cantidad;
    }

    public class CondicionExpedicion
    {
        public string Id, Necesidad, Tipo;
        public Texto Nombre, Descripcion;
        public double Probabilidad = 100, VidaMaxima, ConcentracionMax;
        public int MaxNiveles = 1;
        public Dictionary<string, int> EstadosAlInicio = new();
        public List<EstadoCantidad> EstadoAleatorioAlInicio = new();
        public bool BloqueaPrimerNegativo;
        /// <summary>% más de vida perdida y % menos de curación en los eventos del mapa.</summary>
        public EventosCondicion Eventos;
    }

    public class EventosCondicion { public double Perdidas, Curaciones; }

    // ---------- Mapa y expedición ----------

    public class NodoRuta
    {
        public string Id, Tipo;
        public double X, Y;
        public List<string> Siguientes = new();
    }

    /// <summary>Un combate posible: "peso" es su probabilidad relativa frente a los demás del mismo tipo.</summary>
    public class GrupoCombate
    {
        public string Enemigo;
        public int Peso = 1, Dinero;
        public bool Campeones;
    }

    public class Rango { public int Min, Max; }
    public class TesoroZona { public string Objeto; }

    public class MapaRuta
    {
        public List<NodoRuta> Nodos = new();
        // JToken: llevan una clave "_nota" de texto entre las demás; se convierten al usarlas.
        public Newtonsoft.Json.Linq.JObject Combates, Tesoros;
        public TesoroZona TesoroZona;
    }

    public class Recorrido
    {
        /// <summary>Imagen propia de /arte en vez de la de convención (Id.png).</summary>
        public string Icono;
        /// <summary>Música de /sonidos/musica de su mapa (sin extensión).</summary>
        public string Musica;
        public string Id, Tipo;
        public Texto Nombre;
        public MapaRuta Mapa;
    }

    /// <summary>Un bloque de efecto de evento o de producto de tienda. Según "tipo" se usan unos campos u otros (ver DISEÑO.md).</summary>
    public class EfectoEvento
    {
        public string Tipo, Estado, Carta, Objeto, Rareza, Enemigo;
        public double Porcentaje;
        public int Cantidad, Dinero;
        public bool Campeones;
        /// <summary>quitarCondiciones: cuáles; null = todas las malas.</summary>
        public List<string> Condiciones;
    }

    public class OpcionEvento
    {
        public Texto Texto;
        public List<EfectoEvento> Efectos = new();
    }

    public class EventoMapa
    {
        /// <summary>Sonido propio de /sonidos/ui al abrir el evento.</summary>
        public string Sonido;
        public string Id;
        public Texto Nombre, Texto;
        public List<string> Rutas = new();
        public List<OpcionEvento> Opciones = new();
    }

    /// <summary>Nombres de iconos de Material Symbols para tipos de carta, efectos e interfaz (los de estados y nodos van en sus archivos).</summary>
    public class Iconos
    {
        public Dictionary<string, string> TiposCarta = new(), Efectos = new(), Interfaz = new();

        /// <summary>Tabla nombre -> código de la fuente (Iconos/Resources/IconosMaterial.json, generada de material-symbols).</summary>
        public static Dictionary<string, int> Tabla(string json) => JsonConvert.DeserializeObject<Dictionary<string, int>>(json);

        /// <summary>Todos los nombres de icono que usan los datos.</summary>
        public static IEnumerable<string> Usados(GameData data) =>
            data.Iconos.TiposCarta.Values.Concat(data.Iconos.Efectos.Values).Concat(data.Iconos.Interfaz.Values)
                .Concat(data.Estados.Select(e => e.Icono)).Concat(data.Nodos.Select(n => n.Icono.Simbolo))
                .Where(n => !n.EndsWith(".png")); // los .png son imágenes de /arte
    }

    public class IconoNodo { public string Simbolo, Color; }

    public class TipoNodo
    {
        public string Id;
        public Texto Nombre, Descripcion;
        public IconoNodo Icono;
    }

    public class Objeto
    {
        /// <summary>Imagen propia de /arte en vez de la de convención (Id.png).</summary>
        public string Icono;
        public string Id, Rareza = "comun", RutaMinima;
        public Texto Nombre, Descripcion;
        /// <summary>Solo sale en el Tesoro de zona de su zona.</summary>
        public bool EspecialDeZona;
        /// <summary>Cartas de tipo Objeto que suma al mazo mientras se lleva.</summary>
        public List<EntradaMazo> Cartas = new();
        /// <summary>Pasiva: efectos (los mismos que los de las cartas) que aplica la mascota al inicio de cada combate.</summary>
        public List<Efecto> AlInicioCombate = new();
    }

    public class NivelRareza
    {
        public string Id;
        public Texto Nombre;
        public int Estrellas, Precio, OpcionesCofre;
        public double Probabilidad;
    }

    /// <summary>data/rareza.json: niveles, probabilidades de los cofres y protección contra mala suerte.</summary>
    public class Rarezas
    {
        public List<NivelRareza> Niveles = new();
        /// <summary>Rareza → probabilidad en el Tesoro raro.</summary>
        public Dictionary<string, double> ProbabilidadesTesoroRaro = new();
        /// <summary>% que suma a malaSuerteRareza cada cofre que no la ofrece (ni una mejor); se reinicia cuando sí.</summary>
        public double MalaSuerte;
        public string MalaSuerteRareza = "rara";

        public NivelRareza Nivel(string id) => Niveles.First(n => n.Id == id);
        public int Orden(string id) => Niveles.FindIndex(n => n.Id == id);
    }

    public class ProductoTienda
    {
        public string Id;
        public Texto Nombre, Descripcion;
        public int Precio;
        public List<EfectoEvento> Efectos = new();
    }

    /// <summary>data/tienda.json: la tienda del mapa.</summary>
    public class Tienda
    {
        public int ObjetosMin = 3, ObjetosMax = 6;
        /// <summary>% del precio que pagan por un objeto tuyo.</summary>
        public double VentaPorcentaje = 50;
        public List<ProductoTienda> Productos = new();
    }

    /// <summary>Un cuidado de casa (comer, bañar…): sube una necesidad y puede curar vida.</summary>
    public class AccionCuidado
    {
        public string Id, Necesidad;
        public Texto Nombre;
        public double Sube, CuraVida;
    }

    public class Cuidados
    {
        public double UmbralMalo, UmbralBueno;
        public List<AccionCuidado> Acciones = new();
        public List<CondicionExpedicion> Condiciones = new();
    }

    /// <summary>Por ahora solo el tamaño de las cartas (data/animaciones.json → carta).</summary>
    /// <summary>data/animaciones.json: tiempos en ms; subidas y caídas en fracciones del alto de la carta.</summary>
    public class Animaciones
    {
        public MedidaCarta Carta;
        public Dictionary<string, Movimiento> Movimientos;
        public float Rebote, EsperaEntreRobos, VelocidadRapida;
        public AbanicoAnim Abanico;
        public PosesAnim Poses;
        public BalanceoAnim Balanceo;
        public HoverAnim Hover;
        public SacudidaAnim Sacudida;
        public ArrastreAnim Arrastre;
        public AvisoAnim Aviso;
        public CartaEnemigaAnim CartaEnemiga;
    }

    public class Movimiento { public float Duracion; public string Curva; }
    public class AbanicoAnim { public float GiroPorCarta, GiroMaximo, Caida, SuperposicionMaxima; }
    public class PosesAnim { public float HoverSubida, HoverEscala, VecinosSubida, VecinosApartar, SeleccionSubida, SeleccionEscala, ArrastreEscala; }
    public class BalanceoAnim { public float Grados, Pixeles, Periodo, Detener, Retomar; }
    public class HoverAnim { public float Histeresis; }
    public class SacudidaAnim { public float Duracion, Distancia; public int Veces; }
    public class ArrastreAnim { public float Umbral; }
    public class AvisoAnim { public float Duracion; }
    public class CartaEnemigaAnim { public float Entrar, Mostrar, Salir, Escala, Numeros; }

    public class MedidaCarta
    {
        public float AltoMaxPantalla, AnchoMaxVertical, Proporcion;
    }

    public class Config
    {
        public string Idioma = "es";
    }

    /// <summary>Frases de las mascotas, sin efecto en el juego.</summary>
    public class Frases
    {
        public List<Texto> ReanudarCombate;
    }

    /// <summary>Todos los datos del juego, leídos de /data.</summary>
    public class GameData
    {
        public Config Config;
        public Animaciones Animaciones;
        public Balance Balance;
        public List<EstadoDef> Estados;
        public List<Carta> Cartas;
        public List<Mascota> Mascotas;
        public List<Enemigo> Enemigos;
        public List<Invocacion> Invocaciones;
        public Cuidados Cuidados;
        public List<Recorrido> Recorridos;
        public List<EventoMapa> Eventos;
        public List<TipoNodo> Nodos;
        public List<Objeto> Objetos;
        public Rarezas Rareza;
        public Tienda Tienda;
        public Frases Frases;
        public Iconos Iconos;
        public Dictionary<string, TipoArte> Arte;

        public Carta Carta(string id) => Cartas.First(c => c.Id == id);
        public EstadoDef Estado(string id) => Estados.First(e => e.Id == id);
        public Objeto Objeto(string id) => Objetos.First(o => o.Id == id);

        /// <summary>Archivos de /data que usa Unity por ahora (se irán sumando con cada hito).</summary>
        public static readonly string[] Archivos = { "config.json", "balance.json", "estados.json", "cartas.json", "mascotas.json", "enemigos.json", "invocaciones.json", "cuidados.json", "animaciones.json", "recorridos.json", "eventos.json", "nodos.json", "objetos.json", "rareza.json", "tienda.json", "frases.json", "iconos.json", "arte.json" };

        /// <summary>Lee los JSON: leer(nombreDeArchivo) devuelve su texto.</summary>
        public static GameData Cargar(System.Func<string, string> leer)
        {
            T L<T>(string archivo) => JsonConvert.DeserializeObject<T>(leer(archivo));
            return new GameData
            {
                Config = L<Config>("config.json"),
                Animaciones = L<Animaciones>("animaciones.json"),
                Balance = L<Balance>("balance.json"),
                Estados = L<List<EstadoDef>>("estados.json"),
                Cartas = L<List<Carta>>("cartas.json"),
                Mascotas = L<List<Mascota>>("mascotas.json"),
                Enemigos = L<List<Enemigo>>("enemigos.json"),
                Invocaciones = L<List<Invocacion>>("invocaciones.json"),
                Cuidados = L<Cuidados>("cuidados.json"),
                Recorridos = L<List<Recorrido>>("recorridos.json"),
                Eventos = L<List<EventoMapa>>("eventos.json"),
                Nodos = L<List<TipoNodo>>("nodos.json"),
                Objetos = L<List<Objeto>>("objetos.json"),
                Rareza = L<Rarezas>("rareza.json"),
                Tienda = L<Tienda>("tienda.json"),
                Frases = L<Frases>("frases.json"),
                Iconos = L<Iconos>("iconos.json"),
                // _nota es texto: se quita antes de leer los tipos.
                Arte = L<Newtonsoft.Json.Linq.JObject>("arte.json").Properties().Where(p => p.Name != "_nota").ToDictionary(p => p.Name, p => p.Value.ToObject<TipoArte>()),
            };
        }

        public static GameData CargarDeCarpeta(string carpeta) => Cargar(a => File.ReadAllText(Path.Combine(carpeta, a)));

        /// <summary>Suma de un campo de las condiciones de expedición por su nivel (por ejemplo, % de concentración).</summary>
        public double SumaCondiciones(Dictionary<string, int> conds, string campo) =>
            conds.Sum(kv =>
            {
                var c = Cuidados.Condiciones.First(x => x.Id == kv.Key);
                return (campo == "vidaMaxima" ? c.VidaMaxima : c.ConcentracionMax) * kv.Value;
            });
    }
}
