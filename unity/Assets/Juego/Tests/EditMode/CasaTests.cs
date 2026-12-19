// Paridad con la versión web: rehace las casas de tests/paridad/casa.json (grabadas con TypeScript) con los mismos pasos
// y exige la misma casa tras cada uno. Si cambias algo: `npm run paridad`.
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace Juego.Pruebas
{
    public class CasaTests
    {
        const double HORA = 3600_000;

        static JArray Casos() => JArray.Parse(File.ReadAllText(Path.Combine(Repo.Raiz, "tests", "paridad", "casa.json")));

        public static IEnumerable<TestCaseData> Escenarios() =>
            Casos().Select((c, i) => new TestCaseData(i).SetName($"Casa {c["mascota"]} semilla {c["semilla"]}"));

        /// <summary>Mismos pasos que generarParidadCasa en tests/paridad.ts.</summary>
        [TestCaseSource(nameof(Escenarios)), Ignore("La web quedó congelada en phaser-final: desde el hito 9 (objetos y mala suerte en casa) la casa ya no es igual. Se conserva como referencia.")]
        public void MismaCasaQueLaWeb(int indice)
        {
            var caso = Casos()[indice];
            var data = Repo.Datos;
            string mascota = (string)caso["mascota"];
            int semilla = (int)caso["semilla"];
            var pasos = (JArray)caso["pasos"];
            int p = 0;
            void Foto(Casa casa, string accion)
            {
                Assert.AreEqual((string)pasos[p]["accion"], accion);
                ParidadTests.Igual(pasos[p]["casa"], casa, $"Casa tras {accion}");
                p++;
            }

            double ahora = 1_000_000;
            var casa = Casa.Crear(data, mascota, ahora);
            ahora += (semilla == 1 ? 3 : 21) * HORA;
            casa.CuidadoActivo(data, ahora);
            Foto(casa, "esperar");
            casa.Cuidados[mascota].Cuidar(data, mascota, "comer", ahora);
            Foto(casa, "comer");
            ahora += 1.5 * HORA;
            casa.Cuidados[mascota].Cuidar(data, mascota, "jugar", ahora);
            Foto(casa, "jugar");
            var disponibles = casa.CartasDisponibles(data, mascota);
            ParidadTests.Igual(caso["motivos"], disponibles.Select(c => new[] { casa.MotivoCopias(data, mascota, c, 1), casa.MotivoCopias(data, mascota, c, -1) }).ToList(), "Motivos del mazo");
            casa.CambiarCopias(data, mascota, casa.MazoDe(data, mascota)[0].Carta, -1);
            var sumar = disponibles.FirstOrDefault(c => casa.MotivoCopias(data, mascota, c, 1) == null);
            if (sumar != null) casa.CambiarCopias(data, mascota, sumar, 1);
            Foto(casa, "mazo");
            Assert.AreEqual((bool)caso["puede"], casa.PuedeSalir(data, ahora));
            var (condiciones, vida) = casa.Salida(data, semilla, ahora);
            ParidadTests.Igual(caso["salida"], new { condiciones, vida }, "Salida");
            var exp = Expedicion.Crear(data, "el_parque", mascota, semilla, casa.MazoDe(data, mascota), condiciones, vida);
            ExpedicionTests.Recorrer(data, exp, semilla == 1);
            ParidadTests.Igual(caso["cobros"], new[] { casa.CobrarExpedicion(data, exp), casa.CobrarExpedicion(data, exp) }, "Cobros");
            Foto(casa, "cobrar");
            casa.RestaurarMazo(mascota);
            var otra = casa.Desbloqueadas.First(id => id != mascota);
            ahora += 2 * HORA;
            casa.CambiarMascota(data, otra, ahora);
            Foto(casa, "cambiar");
            ahora += 4 * HORA;
            casa.CuidadoActivo(data, ahora);
            Foto(casa, "esperar otra");
            Assert.AreEqual(pasos.Count, p, "Número de pasos");
        }
    }
}
