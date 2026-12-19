// Textos que se generan a partir de los datos: efectos de carta (src/core/effects/describe.ts)
// y líneas del registro de combate (CombatScene.describir de la versión web).
using System.Linq;

namespace Juego
{
    public static class Textos
    {
        /// <summary>Estrellas de la rareza (borde provisional hasta que llegue el arte).</summary>
        public static string Estrellas(GameData data, string rareza) => new('★', data.Rareza.Nivel(rareza).Estrellas);

        /// <summary>Objeto con sus estrellas: "★★ Silbato".</summary>
        public static string Objeto(GameData data, string id, string idioma)
        {
            var o = data.Objeto(id);
            return $"{Estrellas(data, o.Rareza)} {o.Nombre.T(idioma)}";
        }

        /// <summary>Tipo de la carta; las de Objeto muestran la rareza del objeto que las da.</summary>
        public static string TipoCarta(Carta carta, GameData data, bool largo = false)
        {
            if (carta.Tipo == "ataque") return largo ? "Ataque (termina el turno)" : "Ataque · fin de turno";
            if (carta.Tipo != "objeto") return "Magia";
            var o = data.Objetos.FirstOrDefault(x => x.Cartas.Any(c => c.Carta == carta.Id));
            return o == null ? "Objeto" : $"Objeto {Estrellas(data, o.Rareza)}";
        }

        /// <summary>Qué hizo un efecto de evento o de producto, para el resultado.</summary>
        public static string EfectoEvento(EfectoEvento ef, GameData data, string idioma)
        {
            string Carta(string id) => data.Cartas.FirstOrDefault(c => c.Id == id)?.Nombre.T(idioma) ?? id;
            return ef.Tipo switch
            {
                "curar" => $"Recuperas el {ef.Porcentaje} % de la vida.",
                "perderVida" => $"Pierdes {ef.Cantidad} de vida.",
                "estado" => $"{NombreEstado(data, ef.Estado, idioma)} {ef.Cantidad} en el próximo combate.",
                "dinero" => ef.Cantidad >= 0 ? $"Ganas {ef.Cantidad} de dinero." : $"Pagas {-ef.Cantidad} de dinero.",
                "darCarta" => $"+{System.Math.Max(1, ef.Cantidad)} {Carta(ef.Carta)} en el mazo de esta expedición.",
                "quitarCarta" => ef.Carta != null ? $"Pierdes {Carta(ef.Carta)} del mazo de esta expedición." : "Pierdes una carta al azar del mazo de esta expedición.",
                "darObjeto" => "Encuentras un objeto.",
                "combate" => $"¡A pelear contra {data.Enemigos.FirstOrDefault(e => e.Id == ef.Enemigo)?.Nombre.T(idioma) ?? ef.Enemigo}!",
                "quitarCondiciones" => ef.Condiciones == null ? "Se curan las condiciones malas."
                    : "Se cura: " + string.Join(", ", ef.Condiciones.Select(id => data.Cuidados.Condiciones.FirstOrDefault(c => c.Id == id)?.Nombre.T(idioma) ?? id)) + ".",
                "quitarEstadosPendientes" => "Se quitan los estados negativos del próximo combate.",
                _ => ef.Tipo,
            };
        }

        /// <summary>Texto legible de un efecto, generado a partir de sus datos.</summary>
        public static string Efecto(Efecto ef, GameData data, string idioma)
        {
            var texto = Describir(ef, data, idioma);
            if (!ef.AunqueEsquive) return texto;
            return idioma == "en" ? $"{texto} (even if dodged)" : $"{texto} (aunque lo esquiven)";
        }

        static string NombreEstado(GameData data, string id, string idioma) =>
            data.Estados.FirstOrDefault(s => s.Id == id)?.Nombre.T(idioma) ?? id;

        static string Describir(Efecto ef, GameData data, string idioma)
        {
            bool en = idioma == "en";
            string veces = ef.Cantidad > 1 ? $" ×{ef.Cantidad}" : "";
            switch (ef.Tipo)
            {
                case "daño": return en ? $"Deal {ef.Cantidad} damage" : $"Inflige {ef.Cantidad} de daño";
                case "armadura": return en ? $"Gain {ef.Cantidad} armor" : $"Gana {ef.Cantidad} de armadura";
                case "curar": return en ? $"Heal {ef.Cantidad}" : $"Recupera {ef.Cantidad} de salud";
                case "aplicarEstado":
                    {
                        var nombre = NombreEstado(data, ef.Estado, idioma);
                        return en ? $"Apply {nombre}{veces}" : $"Aplica {nombre}{veces}";
                    }
                case "quitarEstado":
                    {
                        var nombres = string.Join(en ? " or " : " o ", ef.Estados.Select(id => NombreEstado(data, id, idioma)));
                        return en ? $"Remove {ef.Cantidad} {nombres}" : $"Quita {ef.Cantidad} de {nombres}";
                    }
                case "robar": return en ? $"Draw {ef.Cantidad}" : $"Roba {ef.Cantidad} cartas";
                case "aumentarMano": return en ? $"+{ef.Cantidad} hand size" : $"+{ef.Cantidad} al tamaño de mano";
                case "barajarMazo": return en ? "Shuffle your deck" : "Baraja el mazo";
                case "buscarCarta": return en ? $"Search your deck for {ef.Carta}" : $"Busca {ef.Carta} en el mazo";
                case "invocar":
                    {
                        // shortcut: muestra el id con espacios (hormiga_invocada → hormiga invocada); pasar el nombre si se traduce al inglés.
                        var quien = ef.Criatura.Replace('_', ' ');
                        return en ? $"Summon {quien}{veces}" : $"Invoca {quien}{veces}";
                    }
                case "quitarConcentracion": return en ? $"Remove {ef.Cantidad} focus" : $"Quita {ef.Cantidad} de concentración";
                default: return ef.Tipo;
            }
        }

        /// <summary>Nombre y color de lo que representa el combatiente (mascota, enemigo o invocación).</summary>
        public static (Texto nombre, string color, System.Collections.Generic.List<Pasiva> pasivas) Def(GameData data, Combatiente c)
        {
            if (c.Invocador != null)
            {
                var i = data.Invocaciones.First(x => x.Id == c.DefId);
                return (i.Nombre, i.Color, new());
            }
            if (c.Bando == "mascota")
            {
                var m = data.Mascotas.First(x => x.Id == c.DefId);
                return (m.Nombre, m.Color, m.Pasivas);
            }
            var e = data.Enemigos.First(x => x.Id == c.DefId);
            return (e.Nombre, e.Color, e.Pasivas);
        }

        /// <summary>Nombre para la pantalla: los campeones llevan ★ y, si hay varios enemigos, se numeran.</summary>
        public static string Nombre(Combate combate, GameData data, string id, string idioma)
        {
            var c = combate.Combatiente(id);
            var nombre = Def(data, c).nombre.T(idioma) + (c.Campeon == true ? " ★" : "");
            int principales = combate.Combatientes.Count(x => x.Bando == "enemigo" && x.Invocador == null);
            return c.Bando == "enemigo" && c.Invocador == null && principales > 1
                ? $"{nombre} {int.Parse(id.Substring(id.LastIndexOf('_') + 1)) + 1}"
                : nombre;
        }

        /// <summary>Línea del registro de combate.</summary>
        public static string Evento(Evento e, Combate combate, GameData data, string idioma)
        {
            string N(string id) => Nombre(combate, data, id, idioma);
            string NC(string id) => data.Carta(id).Nombre.T(idioma);
            string NE(string id) => NombreEstado(data, id, idioma);
            switch (e.Tipo)
            {
                case "ronda": return $"— Ronda {e.Ronda}: {string.Join(" → ", e.Orden.Select(N))}";
                case "turno": return $"Turno de {N(e.Id)}";
                case "robo": return e.Cartas.Count > 0 ? $"Roba {string.Join(", ", e.Cartas.Select(NC))}" : "No quedan cartas para robar";
                case "cambioMano": return $"Cambia la mano: {string.Join(", ", e.Devueltas.Select(NC))} al fondo del mazo";
                case "carta": return $"{N(e.Id)} juega {NC(e.Carta)}{(e.Objetivo != null && e.Objetivo != e.Id ? $" sobre {N(e.Objetivo)}" : "")}";
                case "cartaPerdida": return $"{N(e.Id)} pierde {NC(e.Carta)}: está {NE(e.Estado)}";
                case "dano": return e.Estado != null ? $"{N(e.Objetivo)} pierde {e.Cantidad} de vida por {NE(e.Estado)}" : $"{N(e.Origen)} hace {e.Cantidad} de daño a {N(e.Objetivo)}";
                case "esquiva": return $"{N(e.Id)} esquiva {NC(e.Carta)}";
                case "anulado": return $"{N(e.Id)} se hace el muerto: no recibe daño";
                case "aturdido": return $"{N(e.Id)} está Aturdido y pierde el turno";
                case "pasiva":
                    {
                        var p = Def(data, combate.Combatiente(e.Id)).pasivas.FirstOrDefault(x => x.Efecto?.Tipo == e.Pasiva);
                        return $"{N(e.Id)} activa {(p != null ? p.Nombre.T(idioma) : e.Pasiva)}";
                    }
                case "objeto": return $"{N(e.Id)} usa {data.Objeto(e.Carta).Nombre.T(idioma)}";
                case "armadura": return $"{N(e.Id)} gana {e.Cantidad} de armadura";
                case "curar": return $"{N(e.Id)} recupera {e.Cantidad} de vida";
                case "estado": return e.Cantidad > 0 ? $"{N(e.Id)} recibe {NE(e.Estado)} {e.Cantidad}" : $"{N(e.Id)} pierde {-e.Cantidad} de {NE(e.Estado)}";
                case "inmune": return $"{N(e.Id)} es inmune a {NE(e.Estado)}";
                case "muerte": return $"{N(e.Id)} cae";
                case "invocar": return $"{N(e.Invocador)} invoca a {N(e.Id)}";
                case "concentracion": return $"{N(e.Id)} pierde {-e.Cantidad} de concentración";
                case "avisoBucle": return $"⚠ {e.Acciones} acciones en un turno (¿bucle?)";
                case "fin": return e.Resultado == "victoria" ? "¡Victoria!" : "Derrota";
                default: return e.Tipo;
            }
        }
    }
}
