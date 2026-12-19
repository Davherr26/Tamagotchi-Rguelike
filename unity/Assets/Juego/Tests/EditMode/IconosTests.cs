using System.IO;
using System.Linq;
using NUnit.Framework;

namespace Juego.Pruebas
{
    public class IconosTests
    {
        [Test]
        public void TodosLosIconosDeLosDatosEstanEnLaFuente()
        {
            var tabla = Iconos.Tabla(File.ReadAllText(Path.Combine(Repo.Raiz, "unity", "Assets", "Juego", "Iconos", "Resources", "IconosMaterial.json")));
            var usados = Iconos.Usados(Repo.Datos).Distinct().ToList();
            Assert.That(usados.Count, Is.GreaterThan(50));
            Assert.That(usados.Where(n => !tabla.ContainsKey(n)), Is.Empty, "No existen en Material Symbols");
            // La fuente de texto de Unity (uGUI) no dibuja códigos fuera del plano básico.
            Assert.That(usados.Where(n => tabla[n] > 0xFFFF), Is.Empty, "Código fuera del plano básico");
        }
    }
}
