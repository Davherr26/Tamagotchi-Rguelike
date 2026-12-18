# Proyecto: juego tipo Tamagotchi + roguelike de cartas
- Stack: Unity 6 (C#), en la carpeta unity/. Pantallas con uGUI hechas desde código. Web (WebGL) y Android.
- La versión anterior en TypeScript + Phaser 3 queda congelada (etiqueta `phaser-final`): no se le añaden cosas nuevas.
- Debe funcionar en pantalla vertical (celular) y horizontal (PC), con controles táctiles y mouse.
- El diseño del juego está en DISEÑO.md. Si algo no está definido ahí, pregúntame antes de inventarlo.
- Todos los datos del juego (cartas, objetos, mascotas, enemigos, recorridos) van en archivos JSON
  dentro de /data (en la raíz del repo), nunca escritos directamente en el código. Así puedo balancear sin programar.
  Unity los copia a Assets/Resources al compilar; esa copia no se edita ni se sube.
- La lógica del juego (combate, expedición, casa, guardado) va en Juego.Core, separada de los gráficos (Juego.Pantallas),
  y tiene pruebas automáticas en EditMode (unity/Assets/Juego/Tests).
- Usa gráficos provisionales (rectángulos y texto) hasta que yo entregue el arte.
- Trabaja por hitos pequeños. Al terminar cada uno, explícame cómo probarlo.
