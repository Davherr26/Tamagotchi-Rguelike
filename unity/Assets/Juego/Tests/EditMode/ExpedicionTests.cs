// Paridad con la versión web: rehace las expediciones de tests/paridad/expediciones.json (grabadas con TypeScript)
// con las mismas decisiones y exige el mismo mapa, camino, combates y estado final. Si cambias algo: `npm run paridad`.
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace Juego.Pruebas
{
    public class ExpedicionTests
    {
        static JArray Casos() => JArray.Parse(File.ReadAllText(Path.Combine(Repo.Raiz, "tests", "paridad", "expediciones.json")));

        public static IEnumerable<TestCaseData> Escenarios() =>
            Casos().Select((c, i) => new TestCaseData(i).SetName($"Expedición {c["mascota"]} semilla {c["semilla"]}"));

        /// <summary>Mismo recorrido que recorrerExpedicion en tests/paridad.ts. ganar: gana cada combate sin jugarlo.</summary>
        public static List<object> Recorrer(GameData data, Expedicion exp, bool ganar)
        {
            var combates = new List<object>();
            long semilla = exp.Semilla;
            for (int paso = 0; paso < 60 && exp.Resultado == null; paso++)
            {
                if (exp.Pendiente == "combate")
                {
                    var (combate, _) = Combate.Iniciar(data, exp.EmpezarCombate());
                    if (ganar) combate.Resultado = "victoria";
                    else ParidadTests.JugarAutomatico(data, ref combate, false, 400);
                    combates.Add(new { resultado = combate.Resultado, salud = combate.Mascota.Salud });
                    if (combate.Resultado == null) break;
                    exp.TerminarCombate(data, combate.Resultado, combate.Mascota.Salud);
                }
                else if (exp.Pendiente == "evento")
                {
                    exp.ElegirOpcion(data, paso % exp.Evento(data).Opciones.Count);
                    exp.CerrarResultadoEvento();
                }
                else if (exp.Pendiente == "tesoro") exp.AbrirTesoro(data);
                else if (exp.Oferta != null) exp.TomarOferta(data, null);
                else if (exp.Pendiente == "tienda") exp.SalirTienda();
                else if (exp.Pendiente == "progresion") exp.VolverACasa();
                else
                {
                    var libres = exp.Disponibles();
                    if (libres.Count == 0) break;
                    exp.Entrar(data, libres[(int)((paso + semilla) % libres.Count)]);
                }
            }
            return combates;
        }

        /// <summary>Mismo recorrido que generarParidadExpediciones en tests/paridad.ts.</summary>
        [TestCaseSource(nameof(Escenarios)), Ignore("La web quedó congelada en phaser-final: desde el hito 9 (eventos, cofres y tienda nuevos) la expedición ya no es igual. Se conserva como referencia.")]
        public void MismaExpedicionQueLaWeb(int indice)
        {
            var caso = Casos()[indice];
            var data = Repo.Datos;
            string mascota = (string)caso["mascota"];
            int semilla = (int)caso["semilla"];
            var exp = Expedicion.Crear(data, "el_parque", mascota, semilla, null,
                caso["condiciones"].ToObject<Dictionary<string, int>>(), data.Mascotas.First(m => m.Id == mascota).Atributos.VidaMaxima);
            var combates = Recorrer(data, exp, semilla == 4);
            ParidadTests.Igual(caso["mapa"], exp.Mapa, "Mapa");
            ParidadTests.Igual(caso["camino"], exp.Camino, "Camino");
            ParidadTests.Igual(caso["combates"], combates, "Combates");
            ParidadTests.Igual(new JObject
            {
                ["salud"] = caso["salud"], ["vidaMaxima"] = caso["vidaMaxima"], ["dinero"] = caso["dinero"], ["objetos"] = caso["objetos"],
                ["estadosPendientes"] = caso["estadosPendientes"], ["condiciones"] = caso["condicionesFinal"], ["resultado"] = caso["resultado"],
                ["rngCombate"] = caso["rngCombate"],
            }, new
            {
                salud = exp.Salud, vidaMaxima = exp.VidaMaxima, dinero = exp.Dinero, objetos = exp.Objetos, estadosPendientes = exp.EstadosPendientes,
                condiciones = exp.Condiciones, resultado = exp.Resultado, rngCombate = exp.RngCombate.State,
            }, "Estado final");
        }

        [Test]
        public void NoSePuedeSaltarNodos()
        {
            var exp = Expedicion.Crear(Repo.Datos, "el_parque", "perro", 1);
            var lejano = exp.Mapa.Last();
            Assert.Throws<System.InvalidOperationException>(() => exp.Entrar(Repo.Datos, lejano));
            exp.Entrar(Repo.Datos, exp.Disponibles()[0]);
            Assert.AreEqual("combate", exp.Pendiente);
            Assert.IsEmpty(exp.Disponibles(), "Con un combate pendiente no se puede seguir");
        }
    }
}
