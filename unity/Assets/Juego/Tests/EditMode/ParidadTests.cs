// Paridad con la versión web: rejuega los combates de tests/paridad/combates.json (grabados con el motor de TypeScript)
// y exige los mismos eventos, paso a paso, y el mismo estado final. Si cambias el motor o /data: `npm run paridad`.
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Newtonsoft.Json.Serialization;
using NUnit.Framework;

namespace Juego.Pruebas
{
    public static class Repo
    {
        /// <summary>Raíz del repositorio (Unity corre las pruebas desde la carpeta unity/).</summary>
        public static readonly string Raiz = Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), ".."));
        public static readonly GameData Datos = GameData.CargarDeCarpeta(Path.Combine(Raiz, "data"));
    }

    public class ParidadTests
    {
        static readonly JsonSerializer comoWeb = JsonSerializer.Create(new JsonSerializerSettings
        {
            NullValueHandling = NullValueHandling.Ignore,
            ContractResolver = new DefaultContractResolver { NamingStrategy = new CamelCaseNamingStrategy { ProcessDictionaryKeys = false } },
        });

        static JArray Casos() => JArray.Parse(File.ReadAllText(Path.Combine(Repo.Raiz, "tests", "paridad", "combates.json")));

        public static IEnumerable<TestCaseData> Escenarios()
        {
            var casos = Casos();
            for (int i = 0; i < casos.Count; i++)
            {
                var c = casos[i];
                var nombre = $"{i:00} {c["mascota"]} vs {string.Join("+", c["enemigos"])} semilla {c["semilla"]}";
                yield return new TestCaseData(i, false).SetName(nombre);
                yield return new TestCaseData(i, true).SetName(nombre + " (guardando y restaurando)");
            }
        }

        /// <summary>Mismo jugador automático que tests/paridad.ts: primera carta jugable (máximo 3 seguidas) o terminar turno.</summary>
        internal static List<List<Evento>> JugarAutomatico(GameData data, ref Combate combate, bool guardarYRestaurar, int maxPasos = 80)
        {
            var pasos = new List<List<Evento>>();
            int seguidas = 0;
            for (int paso = 0; paso < maxPasos && combate.Resultado == null; paso++)
            {
                if (guardarYRestaurar && paso == 3)
                {
                    // Como al cerrar el juego a mitad de combate: guardar en texto y seguir desde ahí.
                    var texto = JsonConvert.SerializeObject(combate.AGuardado());
                    var estadoAzar = combate.RngEstado;
                    combate = Combate.Restaurar(data, JsonConvert.DeserializeObject<CombateGuardado>(texto), new Rng(estadoAzar));
                }
                var c = combate;
                var m = c.Mascota;
                var objetivo = c.Combatientes.FirstOrDefault(x => x.Bando == "enemigo" && x.Salud > 0);
                int i = c.Mazo.Mano.FindIndex(id =>
                {
                    var carta = data.Carta(id);
                    return m.N(Combate.BLOQUEO[carta.Tipo]) == 0 && c.Coste(m, id) <= m.Concentracion && !c.InvocacionLlena(m, id)
                        && (carta.Objetivo != "enemigo" || objetivo != null);
                });
                if (i != -1 && seguidas < 3)
                {
                    bool ataque = data.Carta(c.Mazo.Mano[i]).Tipo == "ataque";
                    pasos.Add(c.JugarCarta(i, objetivo?.Id));
                    seguidas = ataque ? 0 : seguidas + 1;
                }
                else
                {
                    pasos.Add(c.TerminarTurno());
                    seguidas = 0;
                }
            }
            return pasos;
        }

        /// <summary>Quita los null y pasa todos los números a decimal, para comparar con lo que escribe la web.</summary>
        static JToken Normalizar(JToken t)
        {
            switch (t)
            {
                case JObject o:
                    var n = new JObject();
                    foreach (var p in o.Properties())
                        if (p.Value.Type != JTokenType.Null) n[p.Name] = Normalizar(p.Value);
                    return n;
                case JArray a:
                    return new JArray(a.Select(Normalizar));
                case JValue v when v.Type == JTokenType.Integer || v.Type == JTokenType.Float:
                    return new JValue(v.Value<double>());
                default:
                    return t.DeepClone();
            }
        }

        internal static void Igual(JToken esperado, object real, string donde)
        {
            var e = Normalizar(esperado);
            var r = Normalizar(JToken.FromObject(real, comoWeb));
            if (!JToken.DeepEquals(e, r))
                Assert.Fail($"{donde} distinto.\nWeb:   {e.ToString(Formatting.None)}\nUnity: {r.ToString(Formatting.None)}");
        }

        [TestCaseSource(nameof(Escenarios))]
        public void MismoCombateQueLaWeb(int indice, bool guardarYRestaurar)
        {
            var caso = Casos()[indice];
            var data = Repo.Datos;
            var (combate, inicio) = Combate.Iniciar(data, new OpcionesCombate
            {
                Mascota = (string)caso["mascota"],
                Enemigos = caso["enemigos"].ToObject<List<string>>(),
                Campeones = (bool)caso["campeones"],
                Condiciones = caso["condiciones"].ToObject<Dictionary<string, int>>(),
                EstadosMascota = caso["estadosMascota"].ToObject<Dictionary<string, int>>(),
                Rng = new Rng((uint)caso["semilla"]),
            });
            var pasos = new List<List<Evento>> { inicio };
            pasos.AddRange(JugarAutomatico(data, ref combate, guardarYRestaurar));

            var esperados = (JArray)caso["pasos"];
            for (int p = 0; p < System.Math.Min(esperados.Count, pasos.Count); p++) Igual(esperados[p], pasos[p], $"Paso {p}");
            Assert.AreEqual(esperados.Count, pasos.Count, "Número de pasos");
            Igual(caso["final"], combate.AGuardado(), "Estado final");
        }
    }
}
