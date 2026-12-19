// Herramientas del editor: copia /data, /arte y /sonidos dentro del juego y crea las escenas.
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Juego.Editor
{
    /// <summary>
    /// El juego lee los JSON desde Resources/Datos, el arte desde Resources/Arte y los sonidos desde Resources/Sonidos;
    /// la fuente sigue siendo /data, /arte y /sonidos en la raíz del repositorio.
    /// Se copian al abrir el proyecto, al pulsar Play y antes de compilar el juego.
    /// </summary>
    [InitializeOnLoad]
    public class SincronizarDatos : IPreprocessBuildWithReport
    {
        static readonly string Raiz = Path.GetFullPath(Path.Combine(Application.dataPath, "..", ".."));
        static readonly string Origen = Path.Combine(Raiz, "data");
        const string Destino = "Assets/Resources/Datos";

        static SincronizarDatos()
        {
            Copiar();
            EditorApplication.playModeStateChanged += cambio => { if (cambio == PlayModeStateChange.ExitingEditMode) Copiar(); };
        }

        public int callbackOrder => 0;
        public void OnPreprocessBuild(BuildReport report) => Copiar();

        [MenuItem("Juego/Copiar datos, arte y sonidos")]
        public static void Copiar()
        {
            Directory.CreateDirectory(Destino);
            bool cambio = false;
            foreach (var archivo in GameData.Archivos)
            {
                var texto = File.ReadAllText(Path.Combine(Origen, archivo));
                var ruta = Path.Combine(Destino, archivo);
                if (File.Exists(ruta) && File.ReadAllText(ruta) == texto) continue;
                File.WriteAllText(ruta, texto);
                cambio = true;
            }
            cambio |= Espejo(Path.Combine(Raiz, "arte"), "Assets/Resources/Arte", ".png", ".json");
            cambio |= Espejo(Path.Combine(Raiz, "sonidos"), "Assets/Resources/Sonidos", CatalogoSonidos.Formatos);
            if (cambio) AssetDatabase.Refresh();
        }

        /// <summary>
        /// Deja `destino` igual que `origen` (solo esas extensiones, con subcarpetas) y escribe indice.txt con la lista de
        /// archivos: en el juego Resources no deja ver qué hay en una carpeta. Devuelve si cambió algo.
        /// </summary>
        static bool Espejo(string origen, string destino, params string[] extensiones)
        {
            var archivos = Directory.Exists(origen)
                ? Directory.GetFiles(origen, "*", SearchOption.AllDirectories)
                    .Where(a => extensiones.Contains(Path.GetExtension(a).ToLowerInvariant()))
                    .Select(a => Path.GetRelativePath(origen, a).Replace('\\', '/')).OrderBy(a => a, System.StringComparer.Ordinal).ToList()
                : new System.Collections.Generic.List<string>();
            bool cambio = false;
            Directory.CreateDirectory(destino);
            foreach (var rel in archivos)
            {
                var de = Path.Combine(origen, rel);
                var a = Path.Combine(destino, rel);
                if (File.Exists(a) && File.ReadAllBytes(a).SequenceEqual(File.ReadAllBytes(de))) continue;
                Directory.CreateDirectory(Path.GetDirectoryName(a));
                File.Copy(de, a, true);
                cambio = true;
            }
            // Lo que ya no está en el origen se borra (con su .meta).
            foreach (var a in Directory.GetFiles(destino, "*", SearchOption.AllDirectories))
            {
                var rel = Path.GetRelativePath(destino, a).Replace('\\', '/');
                if (rel == "indice.txt" || rel.EndsWith(".meta") || archivos.Contains(rel)) continue;
                File.Delete(a);
                if (File.Exists(a + ".meta")) File.Delete(a + ".meta");
                cambio = true;
            }
            var indice = Path.Combine(destino, "indice.txt");
            var texto = string.Join("\n", archivos);
            if (!File.Exists(indice) || File.ReadAllText(indice) != texto)
            {
                File.WriteAllText(indice, texto);
                cambio = true;
            }
            return cambio;
        }
    }

    /// <summary>Las imágenes de /arte se importan como en 2D: sin reescalar a potencias de 2 ni mipmaps, con transparencia.</summary>
    public class ImportarArte : AssetPostprocessor
    {
        void OnPreprocessTexture()
        {
            if (!assetPath.StartsWith("Assets/Resources/Arte/")) return;
            var t = (TextureImporter)assetImporter;
            t.textureType = TextureImporterType.Sprite;
            t.mipmapEnabled = false;
            t.alphaIsTransparency = true;
            t.maxTextureSize = 2048;
        }
    }

    public static class Compilar
    {
        /// <summary>Versión de navegador en Build/WebGL (sin comprimir, para abrirla con cualquier servidor local).</summary>
        [MenuItem("Juego/Compilar para web (WebGL)")]
        public static void WebGL()
        {
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
            // Plantilla propia (Assets/WebGLTemplates/Responsivo): ocupa toda la ventana, en vertical u horizontal.
            PlayerSettings.WebGL.template = "PROJECT:Responsivo";
            PlayerSettings.productName = "Tamagotchi Roguelike";
            var r = BuildPipeline.BuildPlayer(EditorBuildSettings.scenes.Select(e => e.path).ToArray(), "Build/WebGL", BuildTarget.WebGL, BuildOptions.None);
            if (r.summary.result != BuildResult.Succeeded) throw new System.Exception("Falló la compilación: " + r.summary.result);
        }
    }

    public static class CrearEscenas
    {
        /// <summary>Escena del juego: casa, mapa y combates. Es la primera al compilar.</summary>
        [MenuItem("Juego/Crear escena del juego")]
        public static void Juego() => Crear("Assets/Escenas/Juego.unity", typeof(PantallaMenu), true);

        /// <summary>Combate de prueba suelto, sin mapa.</summary>
        [MenuItem("Juego/Crear escena de combate")]
        public static void Combate() => Crear("Assets/Escenas/Combate.unity", typeof(PantallaCombate), false);

        /// <summary>Escena con la cámara y una pantalla (que se dibuja sola por código).</summary>
        static void Crear(string Ruta, System.Type pantalla, bool primera)
        {
            Directory.CreateDirectory("Assets/Escenas");
            var escena = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var camara = new GameObject("Camara", typeof(Camera)).GetComponent<Camera>();
            camara.clearFlags = CameraClearFlags.SolidColor;
            camara.backgroundColor = new Color32(0x1d, 0x1f, 0x27, 0xff);
            camara.orthographic = true;
            new GameObject(pantalla.Name, pantalla);
            EditorSceneManager.SaveScene(escena, Ruta);
            var otras = EditorBuildSettings.scenes.Where(s => s.path != Ruta);
            var nueva = new[] { new EditorBuildSettingsScene(Ruta, true) };
            EditorBuildSettings.scenes = (primera ? nueva.Concat(otras) : otras.Concat(nueva)).ToArray();
        }
    }
}
