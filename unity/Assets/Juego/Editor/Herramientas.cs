// Herramientas del editor: copia /data dentro del juego y crea la escena de combate.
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
    /// El juego lee los JSON desde Resources/Datos; la fuente sigue siendo /data (compartida con la versión web).
    /// Se copian al abrir el proyecto, al pulsar Play y antes de compilar el juego.
    /// </summary>
    [InitializeOnLoad]
    public class SincronizarDatos : IPreprocessBuildWithReport
    {
        static readonly string Origen = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "data"));
        const string Destino = "Assets/Resources/Datos";

        static SincronizarDatos()
        {
            Copiar();
            EditorApplication.playModeStateChanged += cambio => { if (cambio == PlayModeStateChange.ExitingEditMode) Copiar(); };
        }

        public int callbackOrder => 0;
        public void OnPreprocessBuild(BuildReport report) => Copiar();

        [MenuItem("Juego/Copiar datos de /data")]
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
            if (cambio) AssetDatabase.Refresh();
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
        /// <summary>Escena del juego: elegir mascota, mapa y combates. Es la primera al compilar.</summary>
        [MenuItem("Juego/Crear escena del juego")]
        public static void Juego() => Crear("Assets/Escenas/Juego.unity", typeof(PantallaMapa), true);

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
