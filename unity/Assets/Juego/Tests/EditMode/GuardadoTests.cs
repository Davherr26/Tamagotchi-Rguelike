// Guardado en ranuras: lo leído es igual a lo guardado, un combate a medias sigue exactamente igual,
// cobrar dos veces no duplica y una ranura rota se marca como dañada.
using System.Linq;
using Newtonsoft.Json;
using NUnit.Framework;

namespace Juego.Pruebas
{
    public class GuardadoTests
    {
        static string Json(object x) => JsonConvert.SerializeObject(x);

        static Ranuras Nueva(out AlmacenMemoria almacen)
        {
            almacen = new AlmacenMemoria();
            var r = new Ranuras(almacen);
            r.Crear(1, 1000);
            return r;
        }

        [Test]
        public void LaCasaSeLeeIgual()
        {
            var data = Repo.Datos;
            var r = Nueva(out _);
            var casa = Casa.Crear(data, "perro", 1_000_000);
            casa.Cuidados["perro"].Cuidar(data, "perro", "comer", 5_000_000);
            casa.CambiarCopias(data, "perro", casa.MazoDe(data, "perro")[0].Carta, -1);
            casa.Dinero = 42;
            r.GuardarCasa(casa);
            Assert.AreEqual(Json(casa), Json(r.LeerCasa(data)));
        }

        [Test]
        public void UnCombateAMediasSigueIgual()
        {
            var data = Repo.Datos;
            var r = Nueva(out _);
            var exp = Expedicion.Crear(data, "el_parque", "perro", 7);
            exp.Entrar(data, exp.Disponibles().First(n => Nodo.EsCombate(n.Tipo)));
            var (combate, _) = Combate.Iniciar(data, exp.EmpezarCombate());
            combate.TerminarTurno();
            exp.CombateEnCurso = combate.AGuardado();
            r.GuardarExpedicion(exp);

            var leida = r.LeerExpedicion(data);
            Assert.AreEqual(Json(exp), Json(leida));
            var seguido = Combate.Restaurar(data, leida.CombateEnCurso, leida.RngCombate);
            // Las mismas acciones en el original y en el leído dan lo mismo, azar incluido.
            for (int i = 0; i < 6 && combate.Resultado == null; i++)
            {
                Assert.AreEqual(Json(combate.TerminarTurno()), Json(seguido.TerminarTurno()));
                Assert.AreEqual(Json(combate.AGuardado()), Json(seguido.AGuardado()));
                Assert.AreEqual(combate.RngEstado, seguido.RngEstado);
            }
        }

        [Test]
        public void CobrarDosVecesNoDuplica()
        {
            var data = Repo.Datos;
            var r = Nueva(out var almacen);
            var casa = Casa.Crear(data, "perro", 1_000_000);
            var exp = Expedicion.Crear(data, "el_parque", "perro", 7);
            exp.Dinero = 30;
            exp.Resultado = "vuelta";
            r.TerminarExpedicion(exp, casa, data);
            Assert.AreEqual(30, r.LeerCasa(data).Dinero);
            Assert.IsNull(almacen.Leer("r1.expedicion"));
            // Como si el juego se cerrara antes de borrar la expedición: al abrir se repite el cobro.
            r.GuardarExpedicion(exp);
            var casaLeida = r.LeerCasa(data);
            r.TerminarExpedicion(r.LeerExpedicion(data), casaLeida, data);
            Assert.AreEqual(30, r.LeerCasa(data).Dinero);
        }

        [Test]
        public void ResumenDeLasRanuras()
        {
            var data = Repo.Datos;
            var r = Nueva(out var almacen);
            r.GuardarCasa(Casa.Crear(data, "gato", 1_000_000));
            r.SumarTiempo(60_000);
            var ok = r.Resumen(data, 1);
            Assert.AreEqual("ok", ok.Estado);
            Assert.AreEqual("gato", ok.Mascota);
            Assert.AreEqual(60_000, ok.TiempoJugado);
            Assert.AreEqual(1, r.Ultima());
            Assert.AreEqual("vacia", r.Resumen(data, 2).Estado);
            almacen.Escribir("r3.casa", "{roto");
            Assert.AreEqual("danada", r.Resumen(data, 3).Estado);
            r.Borrar(1);
            Assert.AreEqual("vacia", r.Resumen(data, 1).Estado);
            Assert.IsNull(r.Ultima());
        }

        [Test]
        public void SiDataCambioSeDescartaSoloLoQueYaNoExiste()
        {
            var data = Repo.Datos;
            var r = Nueva(out var almacen);
            var casa = Casa.Crear(data, "perro", 1_000_000);
            string carta = casa.MazoDe(data, "perro")[0].Carta;
            casa.CambiarCopias(data, "perro", carta, -1);
            casa.Dinero = 15;
            r.GuardarCasa(casa);
            almacen.Escribir("r1.casa", almacen.Leer("r1.casa").Replace($"\"{carta}\"", "\"carta_borrada\""));
            var leida = r.LeerCasa(data);
            Assert.IsFalse(leida.Mazos.ContainsKey("perro"));
            Assert.AreEqual(15, leida.Dinero);
        }
    }
}
