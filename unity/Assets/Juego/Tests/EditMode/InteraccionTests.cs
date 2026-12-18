// Como tests/interaccion.test.ts de la versión web (lo esencial) y los textos del registro.
using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;

namespace Juego.Pruebas
{
    public class InteraccionTests
    {
        /// <summary>Combate recién empezado, sin los estados que la Paloma pone en la primera ronda.</summary>
        static Combate Nuevo(uint semilla = 1, string enemigo = "paloma")
        {
            var c = Combate.Iniciar(Repo.Datos, new OpcionesCombate { Mascota = "perro", Enemigos = new() { enemigo }, Rng = new Rng(semilla) }).combate;
            c.Mascota.Estados.Clear();
            return c;
        }

        [Test]
        public void PrimerToqueSeleccionaYElSegundoJuega()
        {
            var c = Nuevo();
            c.Mazo.Mano = new List<string> { "golpe" };
            var a = Interaccion.TocarCarta(null, c, Repo.Datos, 0);
            Assert.AreEqual("seleccionar", a.Tipo);
            var b = Interaccion.TocarCarta(0, c, Repo.Datos, 0);
            Assert.AreEqual("jugar", b.Tipo);
            Assert.AreEqual("paloma_0", b.Objetivo); // un solo enemigo: lo elige solo
        }

        [Test]
        public void SinConcentracionSeRechazaConMotivo()
        {
            var c = Nuevo();
            c.Mazo.Mano = new List<string> { "ladrido" };
            c.Mascota.Concentracion = 0;
            var a = Interaccion.IntentarJugar(c, Repo.Datos, 0);
            Assert.AreEqual("rechazar", a.Tipo);
            StringAssert.StartsWith("Falta concentración", a.Motivo);
        }

        [Test]
        public void TocarUnEnemigoSinCartaSeleccionadaAbreSuPanel() =>
            Assert.AreEqual("panel", Interaccion.TocarCriatura(null, Nuevo(), Repo.Datos, "paloma_0").Tipo);

        [Test]
        public void CambiarManoSoloUnaVezPorTurno()
        {
            var c = Nuevo();
            Assert.IsNull(Interaccion.MotivoCambioMano(c));
            c.CambiarMano();
            Assert.AreEqual("Ya cambiaste la mano este turno", Interaccion.MotivoCambioMano(c));
        }

        [Test]
        public void OrdenarManoPonePrimeroAtaquesYJuntaLasCopias()
        {
            var mano = new List<string> { "ladrido", "golpe", "ladrido", "mordisco", "golpe" };
            var orden = Interaccion.OrdenarMano(mano, Repo.Datos).Select(i => mano[i]).ToList();
            Assert.AreEqual(new[] { "ataque", "ataque", "ataque", "magia", "magia" }, orden.Select(id => Repo.Datos.Carta(id).Tipo).ToArray());
            Assert.AreEqual(orden.IndexOf("golpe") + 1, orden.LastIndexOf("golpe"));
        }

        [Test]
        public void HayTextoParaCadaEventoDeLosCombatesDeReferencia()
        {
            // Cualquier evento sin texto propio saldría como su tipo en crudo.
            foreach (var enemigo in Repo.Datos.Enemigos.Select(e => e.Id))
            {
                var (c, eventos) = Combate.Iniciar(Repo.Datos, new OpcionesCombate { Mascota = "perro", Enemigos = new() { enemigo }, Rng = new Rng(3) });
                for (int i = 0; i < 10 && c.Resultado == null; i++) eventos.AddRange(c.TerminarTurno());
                foreach (var e in eventos) Assert.AreNotEqual(e.Tipo, Textos.Evento(e, c, Repo.Datos, "es"));
            }
        }
    }
}
