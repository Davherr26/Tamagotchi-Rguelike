// Hito 9: objetos, cofres, tienda, efectos de eventos, Vet y cobro de objetos en casa.
using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;

namespace Juego.Pruebas
{
    public class ObjetosTests
    {
        static GameData Data => Repo.Datos;

        static Expedicion Nueva(long semilla = 3, List<string> objetos = null) =>
            Expedicion.Crear(Data, "el_parque", "perro", semilla, objetos: objetos);

        /// <summary>Lleva la expedición a un nodo de ese tipo como si viniera del anterior.</summary>
        static Nodo Ir(Expedicion exp, string tipo)
        {
            var destino = exp.Mapa.First(n => n.Tipo == tipo);
            exp.Posicion = exp.Mapa.First(n => n.Siguientes.Contains(destino.Id)).Id;
            exp.Pendiente = null;
            exp.Entrar(Data, destino);
            return destino;
        }

        [Test]
        public void ElCofreOfreceSegunSuRarezaYSinObjetosEspeciales()
        {
            var especiales = Data.Objetos.Where(o => o.EspecialDeZona).Select(o => o.Id)
                .Concat(Data.Enemigos.Select(e => e.ObjetoRecompensa).Where(o => o != null)).ToList();
            for (long s = 1; s <= 40; s++)
            {
                var exp = Nueva(s);
                Ir(exp, "tesoro");
                exp.AbrirTesoro(Data);
                Assert.IsNotNull(exp.Oferta);
                CollectionAssert.AllItemsAreUnique(exp.Oferta);
                Assert.IsFalse(exp.Oferta.Any(especiales.Contains), "Los especiales de zona y los de jefe no salen en cofres");
                // El número de opciones es el de la rareza de la primera (la del cofre), salvo que no haya objetos suficientes.
                var nivel = Data.Rareza.Nivel(Data.Objeto(exp.Oferta[0]).Rareza);
                Assert.LessOrEqual(exp.Oferta.Count, nivel.OpcionesCofre);
                Assert.IsEmpty(exp.Disponibles(), "Con una oferta pendiente no se avanza");
            }
        }

        /// <summary>Abre muchos cofres (el primero de cada expedición, sin mala suerte acumulada) y compara con data/rareza.json.
        /// La rareza del cofre es la de su primera opción. Escribe la tabla en la salida de la prueba.</summary>
        [TestCase("tesoro"), TestCase("tesoro_raro")]
        public void ProbabilidadesDeLosCofres(string tipo)
        {
            const int N = 4000;
            var niveles = Data.Rareza.Niveles;
            var cofre = new Dictionary<string, int>();
            var opciones = new Dictionary<string, int>();
            int conRara = 0, totalOpciones = 0, minimo = Data.Rareza.Orden(Data.Rareza.MalaSuerteRareza);
            for (long s = 1; s <= N; s++)
            {
                var exp = Nueva(s);
                Ir(exp, tipo);
                exp.AbrirTesoro(Data);
                Assert.AreEqual(0, exp.Dinero, "Los cofres no dan dinero");
                var r = Data.Objeto(exp.Oferta[0]).Rareza;
                cofre[r] = cofre.GetValueOrDefault(r) + 1;
                foreach (var id in exp.Oferta) { var ro = Data.Objeto(id).Rareza; opciones[ro] = opciones.GetValueOrDefault(ro) + 1; }
                totalOpciones += exp.Oferta.Count;
                if (exp.Oferta.Any(id => Data.Rareza.Orden(Data.Objeto(id).Rareza) >= minimo)) conRara++;
            }
            TestContext.WriteLine($"{tipo}, {N} cofres:");
            foreach (var n in niveles)
            {
                double esperado = tipo == "tesoro_raro" ? Data.Rareza.ProbabilidadesTesoroRaro.GetValueOrDefault(n.Id) : n.Probabilidad;
                double visto = 100.0 * cofre.GetValueOrDefault(n.Id) / N;
                TestContext.WriteLine($"  {n.Id}: cofre {visto:0.0} % (tabla {esperado} %), opciones {100.0 * opciones.GetValueOrDefault(n.Id) / totalOpciones:0.0} %");
                Assert.Greater(cofre.GetValueOrDefault(n.Id), 0, $"En {tipo} deben poder salir las cuatro rarezas: falta {n.Id}");
                // Margen de 4 desviaciones típicas: falla solo si la tabla no se está usando.
                double margen = 4 * 100 * System.Math.Sqrt(esperado / 100 * (1 - esperado / 100) / N) + 0.3;
                Assert.AreEqual(esperado, visto, margen, $"{tipo}: probabilidad de {n.Id}");
            }
            TestContext.WriteLine($"  Cofres con al menos una {Data.Rareza.MalaSuerteRareza} o mejor: {100.0 * conRara / N:0.0} %");
        }

        [Test]
        public void LaMalaSuerteSubeSinRaraYSeReiniciaConElla()
        {
            int minimo = Data.Rareza.Orden(Data.Rareza.MalaSuerteRareza);
            bool subio = false, reinicio = false;
            for (long s = 1; s <= 60; s++)
            {
                var exp = Nueva(s);
                exp.MalaSuerte = 10;
                Ir(exp, "tesoro");
                exp.AbrirTesoro(Data);
                bool hayRara = exp.Oferta.Any(id => Data.Rareza.Orden(Data.Objeto(id).Rareza) >= minimo);
                Assert.AreEqual(hayRara ? 0 : 10 + Data.Rareza.MalaSuerte, exp.MalaSuerte);
                subio |= !hayRara;
                reinicio |= hayRara;
            }
            Assert.IsTrue(subio && reinicio, "En 60 cofres debería haber de los dos casos");
        }

        [Test]
        public void ElTesoroDeZonaDaSuObjeto()
        {
            var exp = Nueva();
            var nodo = Ir(exp, "tesoro_zona");
            exp.AbrirTesoro(Data);
            CollectionAssert.AreEqual(new[] { nodo.Objeto }, exp.Oferta);
            exp.TomarOferta(Data, 0);
            CollectionAssert.AreEqual(new[] { nodo.Objeto }, exp.Objetos);
            Assert.IsNull(exp.Oferta);
        }

        [Test]
        public void ConLosEspaciosLlenosHayQueTirarUno()
        {
            var seis = Enumerable.Repeat("chaleco_acolchado", Data.Balance.Objetos.EspaciosExpedicion).ToList();
            Assert.Throws<System.ArgumentException>(() => Nueva(objetos: seis.Append("silbato").ToList()), "No se pueden llevar más de 6");
            var exp = Nueva(objetos: seis);
            exp.Oferta = new List<string> { "silbato" };
            Assert.Throws<System.InvalidOperationException>(() => exp.TomarOferta(Data, 0));
            exp.TomarOferta(Data, 0, soltar: 2);
            Assert.AreEqual(6, exp.Objetos.Count);
            Assert.AreEqual("silbato", exp.Objetos.Last());
        }

        [Test]
        public void LaTiendaVendeCompraYCura()
        {
            var exp = Nueva(objetos: new List<string> { "silbato" });
            Ir(exp, "tienda");
            Assert.That(exp.Tienda.Count, Is.InRange(1, Data.Tienda.ObjetosMax));
            Assert.IsNotNull(exp.MotivoComprar(Data, 0), "Sin dinero no se compra");
            exp.VenderObjeto(Data, 0);
            Assert.AreEqual(Expedicion.PrecioVenta(Data, "silbato"), exp.Dinero);
            Assert.IsEmpty(exp.Objetos);
            exp.Dinero = 1000;
            var comprado = exp.Tienda[0];
            exp.ComprarObjeto(Data, 0);
            Assert.AreEqual(1000 - Expedicion.Precio(Data, comprado), exp.Dinero);
            CollectionAssert.AreEqual(new[] { comprado }, exp.Objetos);
            exp.Salud = 1;
            exp.ComprarProducto(Data, "comida");
            Assert.Greater(exp.Salud, 1);
            exp.SalirTienda();
            Assert.IsNull(exp.Tienda);
        }

        [Test]
        public void EfectosDeEventos()
        {
            var exp = Nueva();
            var nodo = Ir(exp, "evento");
            nodo.Evento = "vet_ambulante";
            exp.Pendiente = "evento";
            Assert.AreEqual("No tienes dinero suficiente", exp.MotivoOpcion(exp.Evento(Data).Opciones[0]));
            Assert.Throws<System.InvalidOperationException>(() => exp.ElegirOpcion(Data, 0));
            exp.Dinero = 30;
            exp.Condiciones["herido"] = 2;
            exp.Salud = 1;
            exp.ElegirOpcion(Data, 0);
            Assert.AreEqual(10, exp.Dinero);
            Assert.IsFalse(exp.Condiciones.ContainsKey("herido"));
            Assert.Greater(exp.Salud, 1);

            // Dar y quitar cartas del mazo de esta expedición.
            exp = Nueva();
            nodo = Ir(exp, "evento");
            nodo.Evento = "callejon";
            exp.Pendiente = "evento";
            int golpes = exp.Mazo.First(e => e.Carta == "golpe").Copias, total = Casa.TotalMazo(exp.Mazo);
            exp.ElegirOpcion(Data, 0);
            Assert.AreEqual(golpes + 1, exp.Mazo.First(e => e.Carta == "golpe").Copias);
            nodo.Evento = "callejon";
            exp.CerrarResultadoEvento();
            exp.Pendiente = "evento";
            exp.ElegirOpcion(Data, 1);
            Assert.AreEqual(total, Casa.TotalMazo(exp.Mazo));
            Assert.AreEqual(10, exp.Dinero);
        }

        [Test]
        public void UnEventoPuedeEmpezarUnCombateConRecompensa()
        {
            var exp = Nueva();
            var nodo = Ir(exp, "evento");
            nodo.Evento = "nido_ardilla";
            exp.Pendiente = "evento";
            exp.ElegirOpcion(Data, 0);
            Assert.IsNull(exp.Pendiente);
            exp.CerrarResultadoEvento();
            Assert.AreEqual("combate", exp.Pendiente);
            var opts = exp.EmpezarCombate();
            CollectionAssert.AreEqual(new[] { "ardilla" }, opts.Enemigos);
            exp.TerminarCombate(Data, "victoria", exp.Salud);
            Assert.AreEqual(15, exp.Dinero);
            Assert.AreEqual(1, exp.Oferta.Count);
            Assert.AreEqual("comun", Data.Objeto(exp.Oferta[0]).Rareza);
        }

        [Test]
        public void ElJefeDaSuObjeto()
        {
            var exp = Nueva();
            var nodo = Ir(exp, "jefe");
            nodo.Enemigos = new List<string> { "abeja_reina" };
            exp.TerminarCombate(Data, "victoria", exp.Salud);
            CollectionAssert.AreEqual(new[] { "jarron_miel" }, exp.Oferta);
        }

        [Test]
        public void LosObjetosDanCartasYPasivaEnCombate()
        {
            var (combate, inicio) = Combate.Iniciar(Data, new OpcionesCombate
            {
                Mascota = "perro", Enemigos = new List<string> { "paloma" }, Rng = new Rng(5),
                Objetos = new List<string> { "jarra_jalea_real", "chaleco_acolchado", "piedra_afilada" },
            });
            var cartas = combate.Mazo.Mano.Concat(combate.Mazo.Robo).ToList();
            Assert.AreEqual(Data.Balance.Mazo.Tamano + 2, cartas.Count);
            Assert.AreEqual(2, cartas.Count(c => c == "jarra_jalea_real"));
            // Los estados y la armadura pueden haber bajado ya en el primer turno: se miran los eventos del inicio.
            CollectionAssert.AreEqual(new[] { "chaleco_acolchado", "piedra_afilada" }, inicio.Where(e => e.Tipo == "objeto").Select(e => e.Carta));
            Assert.IsTrue(inicio.Any(e => e.Tipo == "armadura" && e.Id == "mascota" && e.Cantidad == 6));
            Assert.IsTrue(inicio.Any(e => e.Tipo == "estado" && e.Id == "mascota" && e.Estado == "potenciado"));
            Assert.IsTrue(inicio.Any(e => e.Tipo == "estado" && e.Id != "mascota" && e.Estado == "vulnerable"));
        }

        [Test]
        public void EnredadoBloqueaLasCartasDeObjeto()
        {
            var (combate, _) = Combate.Iniciar(Data, new OpcionesCombate
            {
                Mascota = "perro", Enemigos = new List<string> { "paloma" }, Rng = new Rng(5),
                Objetos = new List<string> { "bolsa_sin_fondo" }, EstadosMascota = new Dictionary<string, int> { ["enredado"] = 2 },
            });
            if (combate.Actor != combate.Mascota) Assert.Inconclusive("La paloma empieza: no aplica con esta semilla");
            combate.Mazo.BuscarCarta("bolsa_sin_fondo");
            int i = combate.Mazo.Mano.IndexOf("bolsa_sin_fondo");
            Assume.That(i, Is.GreaterThanOrEqualTo(0));
            StringAssert.Contains("Objetos", Interaccion.MotivoBloqueo(combate, Data, i));
        }

        [Test]
        public void LaCasaCobraLosObjetosYElVetCura()
        {
            var casa = Casa.Crear(Data, "perro", 0);
            casa.Objetos.AddRange(new[] { "silbato", "chaleco_acolchado", "piedra_afilada" });
            var exp = Expedicion.Crear(Data, "el_parque", "perro", 9, objetos: new List<string> { "silbato", "chaleco_acolchado" }, malaSuerte: 4);
            exp.Objetos.Add("bolsa_sin_fondo");
            exp.Objetos.Remove("silbato");
            exp.MalaSuerte = 6;
            exp.Resultado = "vuelta";
            Assert.IsTrue(casa.CobrarExpedicion(Data, exp));
            CollectionAssert.AreEquivalent(new[] { "piedra_afilada", "chaleco_acolchado", "bolsa_sin_fondo" }, casa.Objetos);
            Assert.AreEqual(6, casa.MalaSuerte);
            Assert.IsFalse(casa.CobrarExpedicion(Data, exp), "No se cobra dos veces");

            // Derrota: pierde también los que llevaba.
            var otra = Expedicion.Crear(Data, "el_parque", "perro", 10, objetos: new List<string> { "piedra_afilada" });
            Ir(otra, "combate");
            otra.TerminarCombate(Data, "derrota", 0);
            casa.CobrarExpedicion(Data, otra);
            CollectionAssert.DoesNotContain(casa.Objetos, "piedra_afilada");

            // Abandonar: igual, y no cuenta como expedición.
            int expediciones = casa.Expediciones;
            var tercera = Expedicion.Crear(Data, "el_parque", "perro", 11, objetos: new List<string> { "bolsa_sin_fondo" });
            tercera.Abandonar();
            casa.CobrarExpedicion(Data, tercera);
            CollectionAssert.DoesNotContain(casa.Objetos, "bolsa_sin_fondo");
            Assert.AreEqual(expediciones, casa.Expediciones);

            // El Vet cura vida y heridas (tras la derrota volvió sin vida).
            casa.Cuidados["perro"].Herido = 2;
            casa.Vet(Data);
            Assert.AreEqual(Data.Mascotas.First(m => m.Id == "perro").Atributos.VidaMaxima, casa.Cuidados["perro"].Vida);
            Assert.AreEqual(0, casa.Cuidados["perro"].Herido);

            // Con más objetos de los que caben no se sale.
            casa.Objetos.Clear();
            casa.Objetos.AddRange(Enumerable.Repeat("silbato", Data.Balance.Objetos.EspaciosCasa + 1));
            Assert.IsFalse(casa.PuedeSalir(Data, 0));
            casa.TirarObjeto(0);
            Assert.IsTrue(casa.PuedeSalir(Data, 0));

            // Al volver con más de los que caben se desechan varios a la vez (en cualquier orden).
            casa.Objetos.Clear();
            casa.Objetos.AddRange(new[] { "venda", "lupa", "trebol", "cascabel" });
            casa.TirarObjetos(new[] { 0, 2, 2 });
            CollectionAssert.AreEqual(new[] { "lupa", "cascabel" }, casa.Objetos);
        }
    }
}
