// Curvas de animación con los nombres de data/animaciones.json (los de Phaser en la web).
using System;

namespace Juego
{
    public static class Curvas
    {
        /// <summary>Avance de 0 a 1 según la curva; `rebote` es cuánto se pasan de largo las Back (1.7 lo normal).</summary>
        public static float Valor(string curva, float t, float rebote = 1.70158f)
        {
            t = Math.Max(0, Math.Min(1, t));
            double s = rebote, x = t;
            double v = curva switch
            {
                "Quad.easeOut" => 1 - (1 - x) * (1 - x),
                "Quad.easeIn" => x * x,
                "Cubic.easeOut" => 1 - Math.Pow(1 - x, 3),
                "Quart.easeOut" => 1 - Math.Pow(1 - x, 4),
                "Expo.easeOut" => x >= 1 ? 1 : 1 - Math.Pow(2, -10 * x),
                "Sine.easeInOut" => -(Math.Cos(Math.PI * x) - 1) / 2,
                "Back.easeOut" => 1 + (s + 1) * Math.Pow(x - 1, 3) + s * Math.Pow(x - 1, 2),
                "Back.easeIn" => (s + 1) * x * x * x - s * x * x,
                "Back.easeInOut" => x < 0.5
                    ? Math.Pow(2 * x, 2) * ((s * 1.525 + 1) * 2 * x - s * 1.525) / 2
                    : (Math.Pow(2 * x - 2, 2) * ((s * 1.525 + 1) * (2 * x - 2) + s * 1.525) + 2) / 2,
                "Elastic.easeOut" => x <= 0 || x >= 1 ? x : Math.Pow(2, -10 * x) * Math.Sin((x * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
                "Bounce.easeOut" => Rebotar(x),
                _ => x, // Linear y cualquier nombre desconocido
            };
            return (float)v;
        }

        static double Rebotar(double x)
        {
            const double n = 7.5625, d = 2.75;
            if (x < 1 / d) return n * x * x;
            if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
            if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
            return n * (x -= 2.625 / d) * x + 0.984375;
        }
    }
}
