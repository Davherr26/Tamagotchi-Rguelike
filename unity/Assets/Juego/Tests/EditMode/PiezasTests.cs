// Las mismas pruebas que tests/damage.test.ts, tests/deck.test.ts y tests/turnOrder.test.ts de la versión web.
using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;

namespace Juego.Pruebas
{
    public class ArmaduraTests
    {
        const double K = 20;

        [Test] public void SinArmaduraRecibeTodo() => Assert.AreEqual(10, Danio.Recibido(10, 0, K));
        [Test] public void ArmaduraIgualAKReduceALaMitad() => Assert.AreEqual(5, Danio.Recibido(10, 20, K));

        [Test]
        public void ArmaduraMuyAltaNuncaLlegaAlCienPorCiento()
        {
            Assert.AreEqual(1, Danio.Recibido(10, 1_000_000, K));
            Assert.AreEqual(50, Danio.Recibido(1000, 380, K));
        }

        [Test] public void SeCombinaConLaPasivaMultiplicando() => Assert.AreEqual(4, Danio.Recibido(10, 20, K, 0.2));

        [Test]
        public void DanioMinimoDeUno()
        {
            Assert.AreEqual(1, Danio.Recibido(1, 100, K));
            Assert.AreEqual(1, Danio.Recibido(2, 1000, K, 0.9));
        }

        [Test] public void DanioCeroSigueSiendoCero() => Assert.AreEqual(0, Danio.Recibido(0, 0, K));
        [Test] public void RedondeaComoJavaScript() => Assert.AreEqual(3, Danio.Redondear(2.5));
    }

    public class MazoTests
    {
        static readonly List<string> CARTAS = new() { "a", "b", "c", "d", "e", "f", "g" };

        [Test]
        public void MismaSemillaMismoOrden() =>
            CollectionAssert.AreEqual(Mazo.Crear(CARTAS, new Rng(7)).RobarHasta(5), Mazo.Crear(CARTAS, new Rng(7)).RobarHasta(5));

        [Test]
        public void LaCartaJugadaVuelveAlFondo()
        {
            var mazo = Mazo.Crear(CARTAS, new Rng(1));
            mazo.RobarHasta(5);
            var jugada = mazo.SacarDeMano(0, false);
            Assert.AreEqual(jugada, mazo.Robo.Last());
            Assert.AreEqual(4, mazo.Mano.Count);
        }

        [Test]
        public void SoloSeRobaLoQueFalta()
        {
            var mazo = Mazo.Crear(CARTAS, new Rng(1));
            mazo.RobarHasta(5);
            var quedan = mazo.Mano.Skip(1).ToList();
            mazo.SacarDeMano(0, false);
            Assert.AreEqual(1, mazo.RobarHasta(5).Count);
            CollectionAssert.AreEqual(quedan, mazo.Mano.Take(4));
        }

        [Test]
        public void AgotarSacaLaCartaDelMazo()
        {
            var mazo = Mazo.Crear(CARTAS, new Rng(1));
            mazo.RobarHasta(5);
            var agotada = mazo.SacarDeMano(0, true);
            CollectionAssert.AreEqual(new[] { agotada }, mazo.Agotadas);
            CollectionAssert.DoesNotContain(mazo.Robo, agotada);
        }

        [Test]
        public void SinCartasPorRobarNoFalla()
        {
            var mazo = Mazo.Crear(new[] { "a", "b" }, new Rng(1));
            Assert.AreEqual(2, mazo.RobarHasta(5).Count);
            Assert.IsEmpty(mazo.RobarHasta(5));
        }

        [Test]
        public void BuscarCartaLaPasaALaMano()
        {
            var mazo = Mazo.Crear(CARTAS, new Rng(1));
            var objetivo = mazo.Robo.Last();
            Assert.IsTrue(mazo.BuscarCarta(objetivo));
            CollectionAssert.AreEqual(new[] { objetivo }, mazo.Mano);
            Assert.IsFalse(mazo.BuscarCarta("no_existe"));
        }

        [Test]
        public void UsarElFlujoDeCombateNoCambiaLosDemas()
        {
            var tranquilo = Flujos.Crear(123);
            var ajetreado = Flujos.Crear(123);
            for (int i = 0; i < 500; i++) ajetreado.Combate.Next();
            Assert.AreEqual(tranquilo.Mapa.Next(), ajetreado.Mapa.Next());
            Assert.AreEqual(tranquilo.Recompensas.Next(), ajetreado.Recompensas.Next());
        }
    }

    public class OrdenTurnosTests
    {
        /// <summary>Rng de prueba que devuelve los d6 indicados, en orden.</summary>
        class Dados : Rng
        {
            readonly Queue<int> valores;
            public Dados(params int[] v) : base(1) { valores = new Queue<int>(v); }
            public override int Int(int min, int max) => valores.Count > 0 ? valores.Dequeue() : throw new System.Exception("se tiraron más dados de los esperados");
        }

        static List<(string, double)> L(params (string, double)[] x) => x.ToList();

        [Test]
        public void DeMayorAMenorVelocidad()
        {
            var (orden, tiradas) = OrdenTurnos.Ordenar(L(("a", 3), ("b", 9), ("c", 5)), new Dados());
            CollectionAssert.AreEqual(new[] { "b", "c", "a" }, orden);
            Assert.IsEmpty(tiradas);
        }

        [Test]
        public void EmpateEntreDosVaPrimeroElMenor()
        {
            var (orden, tiradas) = OrdenTurnos.Ordenar(L(("a", 5), ("b", 5)), new Dados(6, 2));
            CollectionAssert.AreEqual(new[] { "b", "a" }, orden);
            Assert.AreEqual(6, tiradas[0].Valores["a"]);
        }

        [Test]
        public void EmpateRepetidoSeRelanzaSoloEntreLosQueRepiten()
        {
            var (orden, tiradas) = OrdenTurnos.Ordenar(L(("a", 5), ("b", 5), ("c", 5)), new Dados(2, 2, 1, 5, 3));
            CollectionAssert.AreEqual(new[] { "c", "b", "a" }, orden);
            Assert.AreEqual(2, tiradas.Count);
        }
    }
}
