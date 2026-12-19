using System.Collections.Generic;
using System.IO;
using System.Linq;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace Juego.Pruebas
{
    /// <summary>Revisa /arte: que esté todo, que no sobre nada, los tamaños y las secuencias de cuadros.</summary>
    public class ArteTests
    {
        static readonly string Carpeta = Path.Combine(Repo.Raiz, "arte");
        static List<ElementoArte> Elementos => CatalogoArte.Elementos(Repo.Datos);

        /// <summary>Todos los .png de /arte, como "mascotas/perro.png".</summary>
        static List<string> Pngs() => Directory.GetFiles(Carpeta, "*.png", SearchOption.AllDirectories)
            .Select(a => Path.GetRelativePath(Carpeta, a).Replace('\\', '/')).ToList();

        static (int, int) Tamano(string ruta) => CatalogoArte.TamanoPng(File.ReadAllBytes(Path.Combine(Carpeta, ruta))) ?? (-1, -1);

        /// <summary>Cuadros de animación: "mascotas/perro/ataque_01.png" → (mascotas/perro, ataque, 1).</summary>
        static List<(string personaje, string animacion, int numero, string ruta)> Cuadros() =>
            Pngs().Where(r => r.Count(ch => ch == '/') == 2).Select(r =>
            {
                CatalogoArte.EsCuadro(Path.GetFileName(r), out var a, out var n);
                return (r.Substring(0, r.LastIndexOf('/')), a, n, r);
            }).ToList();

        [Test]
        public void NoFaltaNingunaImagen()
        {
            var faltan = Elementos.Where(e => !File.Exists(Path.Combine(Carpeta, e.Tipo, e.Archivo))).Select(e => e.Ruta).ToList();
            Assert.That(faltan, Is.Empty, "Faltan en /arte (npm run arte crea las provisionales que falten)");
        }

        [Test]
        public void NoSobraNingunArchivo()
        {
            var usados = new HashSet<string>(Elementos.Select(e => e.Ruta));
            var personajes = new HashSet<string>(Elementos.Where(e => CatalogoArte.TiposAnimados.Contains(e.Tipo)).Select(e => $"{e.Tipo}/{e.Id}"));
            var sobran = Pngs().Where(r =>
            {
                if (usados.Contains(r)) return false;
                var partes = r.Split('/');
                // Un cuadro de animación vale si es de un personaje que existe y la animación tiene un nombre conocido.
                return !(partes.Length == 3 && personajes.Contains($"{partes[0]}/{partes[1]}")
                    && CatalogoArte.EsCuadro(partes[2], out var a, out _) && CatalogoArte.Animaciones.Contains(a));
            }).ToList();
            var otros = Directory.GetFiles(Carpeta, "*", SearchOption.AllDirectories).Select(a => Path.GetRelativePath(Carpeta, a).Replace('\\', '/'))
                .Where(r => !r.EndsWith(".png") && r != "LEEME.md" && r != "animaciones.json");
            Assert.That(sobran.Concat(otros), Is.Empty, "Archivos de /arte que no usa nada (¿nombre mal escrito?)");
        }

        [Test]
        public void CadaImagenTieneSuTamano()
        {
            var mal = new List<string>();
            foreach (var e in Elementos.Where(e => File.Exists(Path.Combine(Carpeta, e.Ruta))))
            {
                var t = Repo.Datos.Arte[e.Tipo];
                var (w, h) = Tamano(e.Ruta);
                if (w != t.Ancho || h != t.Alto) mal.Add($"{e.Ruta}: {w}×{h}, debe ser {t.Ancho}×{t.Alto}");
            }
            Assert.That(mal, Is.Empty, "Tamaños distintos de data/arte.json");
        }

        [Test]
        public void LasAnimacionesNoTienenHuecosNiTamanosMezclados()
        {
            var errores = new List<string>();
            foreach (var g in Cuadros().GroupBy(c => $"{c.personaje}/{c.animacion}"))
            {
                var numeros = g.Select(c => c.numero).OrderBy(n => n).ToList();
                var faltan = Enumerable.Range(1, numeros.Max()).Except(numeros).ToList();
                if (faltan.Count > 0) errores.Add($"{g.Key}: faltan los cuadros {string.Join(", ", faltan.Select(n => $"_{n:00}"))}");
                var tamanos = g.Select(c => Tamano(c.ruta)).Distinct().ToList();
                if (tamanos.Count > 1) errores.Add($"{g.Key}: cuadros de tamaños distintos ({string.Join(", ", tamanos.Select(t => $"{t.Item1}×{t.Item2}"))})");
            }
            Assert.That(errores, Is.Empty);
        }

        [Test]
        public void ElEjemploDelPerroTieneCuatroCuadrosPorAnimacion()
        {
            foreach (var a in new[] { "reposo", "ataque" })
                Assert.That(Cuadros().Count(c => c.personaje == "mascotas/perro" && c.animacion == a), Is.EqualTo(4), a);
        }

        [Test]
        public void AnimacionesJsonSoloNombraPersonajesYAnimacionesQueExisten()
        {
            var json = new ArchivoAnimaciones(File.ReadAllText(Path.Combine(Carpeta, "animaciones.json")));
            var personajes = Elementos.Where(e => CatalogoArte.TiposAnimados.Contains(e.Tipo)).Select(e => $"{e.Tipo}/{e.Id}").ToList();
            Assert.That(json.Errores(personajes), Is.Empty);
        }

        [Test]
        public void VelocidadesPorDefectoYPorPersonaje()
        {
            var sin = new ArchivoAnimaciones(null);
            Assert.That((sin.Config("mascotas", "perro", "reposo").Cps, sin.Config("mascotas", "perro", "reposo").Bucle), Is.EqualTo((8.0, true)));
            Assert.That((sin.Config("mascotas", "perro", "comiendo").Cps, sin.Config("mascotas", "perro", "comiendo").Bucle), Is.EqualTo((8.0, true)));
            Assert.That((sin.Config("enemigos", "paloma", "ataque").Cps, sin.Config("enemigos", "paloma", "ataque").Bucle), Is.EqualTo((12.0, false)));
            var con = new ArchivoAnimaciones(@"{ ""porDefecto"": { ""ataque"": { ""cps"": 10 } }, ""mascotas/perro"": { ""ataque"": { ""bucle"": true } } }");
            Assert.That((con.Config("mascotas", "perro", "ataque").Cps, con.Config("mascotas", "perro", "ataque").Bucle), Is.EqualTo((10.0, true)));
            Assert.That(con.Config("mascotas", "gato", "ataque").Bucle, Is.False);
        }

        [Test]
        public void UnPngPropioEnLosDatosCambiaElArchivo()
        {
            Assert.That(CatalogoArte.Archivo("perro", null), Is.EqualTo("perro.png"));
            Assert.That(CatalogoArte.Archivo("perro", "perro_rojo.png"), Is.EqualTo("perro_rojo.png"));
            Assert.That(CatalogoArte.Archivo("vida", "favorite"), Is.EqualTo("vida.png"));
            Assert.That(CatalogoArte.EsCuadro("ataque_03.png", out var a, out var n) && a == "ataque" && n == 3);
            Assert.That(CatalogoArte.EsCuadro("perro.png", out _, out _), Is.False);
        }
    }

    /// <summary>Revisa /sonidos: los que faltan solo avisan; un formato o un nombre que no vale, falla.</summary>
    public class SonidosTests
    {
        static readonly string Carpeta = Path.Combine(Repo.Raiz, "sonidos");

        static List<string> Archivos() => Directory.GetFiles(Carpeta, "*", SearchOption.AllDirectories)
            .Select(a => Path.GetRelativePath(Carpeta, a).Replace('\\', '/')).Where(r => r != "LEEME.md").ToList();

        [Test]
        public void SonidosQueFaltan_SoloAvisa()
        {
            var esperados = CatalogoSonidos.Esperados(Repo.Datos).Concat(CatalogoSonidos.Propios(Repo.Datos).Select(CatalogoSonidos.Base));
            var hay = new HashSet<string>(Archivos().Where(CatalogoSonidos.FormatoValido).Select(CatalogoSonidos.Base));
            var faltan = esperados.Where(n => !hay.Contains(n)).ToList();
            if (faltan.Count > 0) UnityEngine.Debug.LogWarning($"Faltan {faltan.Count} sonidos (el juego sigue sin ellos): {string.Join(", ", faltan)}");
            Assert.Pass($"Faltan {faltan.Count} sonidos");
        }

        [Test]
        public void SoloWavOggOMp3()
        {
            Assert.That(Archivos().Where(r => !CatalogoSonidos.FormatoValido(r)), Is.Empty, "Formato no aceptado en /sonidos (solo .wav, .ogg y .mp3)");
            Assert.That(CatalogoSonidos.Propios(Repo.Datos).Where(r => !CatalogoSonidos.FormatoValido(r)), Is.Empty, "\"sonido\" de /data con formato no aceptado");
        }

        [Test]
        public void CadaArchivoEsDeUnEvento()
        {
            var validos = new HashSet<string>(CatalogoSonidos.Esperados(Repo.Datos).Concat(CatalogoSonidos.Propios(Repo.Datos).Select(CatalogoSonidos.Base)));
            Assert.That(Archivos().Where(CatalogoSonidos.FormatoValido).Where(r => !validos.Contains(CatalogoSonidos.Base(r))), Is.Empty,
                "Sonidos cuyo nombre no corresponde a ningún evento (ver /sonidos/LEEME.md)");
        }

        [Test]
        public void VariacionesYCarpetas()
        {
            Assert.That(CatalogoSonidos.Base("combate/golpe_02.wav"), Is.EqualTo("combate/golpe"));
            Assert.That(CatalogoSonidos.Base("musica/menu.ogg"), Is.EqualTo("musica/menu"));
            Assert.That(CatalogoSonidos.Base("combate/golpe"), Is.EqualTo("combate/golpe"));
            Assert.That(CatalogoSonidos.FormatoValido("ui/clic.MP3"), Is.True);
            Assert.That(CatalogoSonidos.FormatoValido("ui/clic.flac"), Is.False);
            var esperados = CatalogoSonidos.Esperados(Repo.Datos);
            Assert.That(esperados, Does.Contain("mascotas/perro/ataque").And.Contain("mascotas/paloma/derrota").And.Contain("combate/estado_dano"));
        }
    }
}
