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

        // ---------- Arrastrar y soltar, orden y abanico (como tests/interaccion.test.ts) ----------

        static Combate ConEnemigos(int n, params string[] mano)
        {
            var c = Combate.Iniciar(Repo.Datos, new OpcionesCombate { Mascota = "perro", Enemigos = Enumerable.Repeat("paloma", n).ToList(), Rng = new Rng(1) }).combate;
            c.Mascota.Estados.Clear();
            c.Mascota.Concentracion = c.Mascota.ConcentracionMax;
            c.Mazo.Mano = mano.ToList();
            return c;
        }

        static void Es(Accion a, string tipo, int? indice, string objetivo = null)
        {
            Assert.AreEqual(tipo, a.Tipo);
            Assert.AreEqual(indice, a.Indice);
            Assert.AreEqual(objetivo, a.Objetivo);
        }

        [Test]
        public void SoltarCartas()
        {
            var d = Repo.Datos;
            Es(Interaccion.SoltarCarta(ConEnemigos(2, "golpe"), d, 0, "enemigo", "paloma_1"), "jugar", 0, "paloma_1");
            var uno = ConEnemigos(1, "perseguir_cola", "golpe");
            Es(Interaccion.SoltarCarta(uno, d, 0, "arriba"), "jugar", 0);
            Es(Interaccion.SoltarCarta(uno, d, 1, "arriba"), "jugar", 1, "paloma_0");
            Es(Interaccion.SoltarCarta(ConEnemigos(2, "golpe"), d, 0, "arriba"), "seleccionar", 0);
            Es(Interaccion.SoltarCarta(ConEnemigos(1, "perseguir_cola"), d, 0, "enemigo", "paloma_0"), "jugar", 0);
            Es(Interaccion.SoltarCarta(ConEnemigos(1, "golpe"), d, 0, "mano"), "volver", 0);
        }

        [Test]
        public void MoverUnaCartaYSeguirLaSeleccion()
        {
            var lista = new List<string> { "a", "b", "c", "d" };
            Interaccion.MoverCarta(lista, 0, 2);
            CollectionAssert.AreEqual(new[] { "b", "c", "a", "d" }, lista);
            Assert.AreEqual(2, Interaccion.IndiceTrasMover(0, 0, 2));
            Assert.AreEqual(0, Interaccion.IndiceTrasMover(1, 0, 2));
            Assert.AreEqual(3, Interaccion.IndiceTrasMover(3, 0, 2));
            Assert.AreEqual(2, Interaccion.IndiceTrasMover(1, 3, 0));
            Assert.IsNull(Interaccion.IndiceTrasMover(null, 3, 0));
        }

        [Test]
        public void ElAbanicoNoSeSaleDeLaPantalla(
            [Values(375f, 1280f)] float ancho, [Values(5, 10, 20)] int n)
        {
            var anim = Repo.Datos.Animaciones;
            float alto = ancho < 1000 ? 812 : 720;
            float cartaH = System.Math.Min(alto * anim.Carta.AltoMaxPantalla, ancho / 3.2f * 1.4f), cartaW = cartaH / anim.Carta.Proporcion;
            foreach (var (hover, sel) in new (int?, int?)[] { (null, null), (0, null), (n - 1, null), (null, 0), (1, n - 1) })
            {
                var poses = Interaccion.PosicionesAbanico(n, ancho, 10, alto - 200, cartaW, cartaH, hover, sel, anim);
                Assert.AreEqual(n, poses.Count);
                foreach (var p in poses)
                {
                    float s = Interaccion.SemiAncho(cartaW, cartaH, p.Angulo, p.Escala);
                    Assert.GreaterOrEqual(p.X - s, 9.99f);
                    Assert.LessOrEqual(p.X + s, ancho - 9.99f);
                }
            }
        }

        [Test]
        public void MasCartasMasSuperposicionYLaDeHoverAlFrente()
        {
            var anim = Repo.Datos.Animaciones;
            List<Interaccion.Pose> Poses(int n, int? hover, int? sel) => Interaccion.PosicionesAbanico(n, 1280, 10, 500, 120, 168, hover, sel, anim);
            float Paso(int n) => Poses(n, null, null)[1].X - Poses(n, null, null)[0].X;
            Assert.Less(Paso(20), Paso(10));
            var poses = Poses(5, 2, 4);
            Assert.Greater(poses[2].Profundidad, poses[3].Profundidad);
            Assert.Greater(poses[4].Profundidad, poses[2].Profundidad);
            Assert.Less(poses[4].Y, poses[2].Y);
            Assert.Less(poses[1].Y, Poses(5, null, 4)[1].Y); // la vecina sube
        }

        [Test]
        public void HoverPorFranjasConHisteresis()
        {
            var reposo = Interaccion.PosicionesAbanico(5, 1000, 10, 500, 100, 140, null, null, Repo.Datos.Animaciones);
            float borde = (reposo[2].X + reposo[3].X) / 2;
            Assert.AreEqual(2, Interaccion.CartaBajoPuntero(reposo, borde - 1, null, 6));
            Assert.AreEqual(3, Interaccion.CartaBajoPuntero(reposo, borde + 1, null, 6));
            Assert.AreEqual(2, Interaccion.CartaBajoPuntero(reposo, borde + 2, 2, 6));
            Assert.AreEqual(3, Interaccion.CartaBajoPuntero(reposo, borde + 4, 2, 6));
            Assert.AreEqual(3, Interaccion.CartaBajoPuntero(reposo, borde - 2, 3, 6));
            Assert.AreEqual(2, Interaccion.CartaBajoPuntero(reposo, borde - 4, 3, 6));
            Assert.IsNull(Interaccion.CartaBajoPuntero(new List<Interaccion.Pose>(), 0, null, 6));
            Assert.AreEqual(0, Interaccion.PosicionEnMano(reposo, 0));
            Assert.AreEqual(4, Interaccion.PosicionEnMano(reposo, 1000));
            Assert.AreEqual(2, Interaccion.PosicionEnMano(reposo, reposo[2].X + 1));
        }

        [Test]
        public void LasCurvasEmpiezanEn0YAcabanEn1(
            [Values("Linear", "Quad.easeOut", "Quad.easeIn", "Cubic.easeOut", "Quart.easeOut", "Expo.easeOut", "Sine.easeInOut",
                "Back.easeOut", "Back.easeIn", "Back.easeInOut", "Elastic.easeOut", "Bounce.easeOut")] string curva)
        {
            Assert.AreEqual(0, Curvas.Valor(curva, 0, 1.7f), 1e-4);
            Assert.AreEqual(1, Curvas.Valor(curva, 1, 1.7f), 1e-4);
        }
    }
}
