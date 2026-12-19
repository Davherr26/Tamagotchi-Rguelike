# Arte del juego

Cada imagen se busca **por su nombre**: `/arte/<tipo>/<id>.png`, donde `<id>` es el `id` de esa cosa en `/data`
(por ejemplo `/arte/mascotas/perro.png`). No hay que escribir nada en los JSON: basta con poner el archivo
con ese nombre y el juego lo usa.

- **Otro nombre de archivo:** si en `/data` esa cosa tiene `"icono": "algo.png"`, se usa `/arte/<tipo>/algo.png`
  en vez del nombre de convención (por ejemplo, `"icono": "perro_rojo.png"` en la mascota `perro`).
- **Respaldo:** si no hay imagen, el juego dibuja lo de antes: el icono de Material Symbols o un cuadrado de color.
  Nada se rompe.
- **Formato:** PNG con transparencia (RGBA). Dibuja al **doble** del tamaño que ocupa en pantalla (para celulares).
- **Provisionales:** `npm run arte` crea los PNG que falten (color del tipo con el nombre, o el icono en blanco).
  Nunca sobrescribe uno que ya exista: para cambiar una imagen, reemplaza el archivo con el mismo nombre.
- Unity copia `/arte` dentro del juego al abrir el proyecto, al pulsar Play y al compilar (igual que `/data`).

## Carpetas y tamaños

Los tamaños exactos y el color de las provisionales están en `data/arte.json`. La prueba automática falla si
una imagen tiene otro tamaño.

| Carpeta | Qué va | Nombre (`<id>`) | Tamaño (px) | Punto de apoyo |
|---|---|---|---|---|
| `mascotas/` | Cada mascota, de cuerpo entero | `id` de `data/mascotas.json` | 512 × 512 | abajo, centro (los pies) |
| `enemigos/` | Cada enemigo e invocación | `id` de `data/enemigos.json` y `data/invocaciones.json` | 512 × 512 | abajo, centro (los pies) |
| `cartas/` | Ilustración de cada carta (sin marco ni textos) | `id` de `data/cartas.json` | 320 × 200 | centro |
| `objetos/` | Cada objeto | `id` de `data/objetos.json` | 256 × 256 | centro |
| `iconos/` | Iconos de la interfaz, tipos de carta y efectos | clave de `data/iconos.json` (`vida`, `ataque`, `daño`...) | 96 × 96 | centro |
| `estados/` | Icono de cada estado de combate | `id` de `data/estados.json` | 96 × 96 | centro |
| `fondos/` | Fondo de cada recorrido (su mapa y sus combates) | `id` de `data/recorridos.json` | 2048 × 2048 | centro |
| `ui/` | Marcador de cada tipo de nodo del mapa | `id` de `data/nodos.json` | 128 × 128 | centro |

- **Punto de apoyo:** el punto de la imagen que el juego coloca en su sitio. En los personajes son los pies:
  deja el personaje de pie sobre el borde de abajo, centrado (las provisionales lo marcan con un triángulo).
  Al girar o encoger (por ejemplo, al caer derrotado) se mueve desde ese punto.
- **Se tiñen:** `iconos/`, `estados/` y `ui/`. Dibújalos en **blanco** sobre transparente: el juego les pone el color
  de cada sitio (rojo si el estado es malo, apagado si un botón no se puede usar...). El resto se ve con sus colores.
- **Fondos:** se recortan por los lados para llenar la pantalla, en vertical y en horizontal: deja lo importante en
  el centro. El juego los oscurece para que se lea lo de encima.
- La ilustración de la carta todavía no se muestra dentro de la carta (llegará con el diseño de las cartas);
  la galería ya la enseña.

## Animaciones

Las mascotas y los enemigos (también las invocaciones) pueden tener animaciones en **cuadros sueltos**:

```
/arte/<tipo>/<id>/<animación>_01.png, _02.png, _03.png...
```

Por ejemplo `/arte/mascotas/perro/ataque_01.png` ... `ataque_04.png`.

- Los cuadros van numerados con dos cifras desde `_01`, **sin huecos** (si hay `_01` y `_03` falta `_02`: la prueba avisa).
- Todos los cuadros de una animación deben medir lo mismo (la prueba avisa); usa el tamaño de su tipo (512 × 512)
  y el mismo punto de apoyo.
- **Si una animación no tiene cuadros**, el juego usa la imagen fija con un movimiento hecho por código
  (rebote, sacudida, girar al caer...). Así se puede dibujar poco a poco.
- Hay un ejemplo: el perro con `reposo` y `ataque` (4 cuadros cada una, provisionales).

| Animación | Cuándo | Por defecto |
|---|---|---|
| `reposo` | Quieto en combate | bucle, 8 cps |
| `ataque` | Juega una carta de Ataque | una vez, 12 cps |
| `magia` | Juega una carta de Magia | una vez, 12 cps |
| `golpeado` | Recibe daño | una vez, 12 cps |
| `esquiva` | Esquiva una carta | una vez, 12 cps |
| `derrota` | Cae en combate (se queda en el último cuadro) | una vez, 12 cps |
| `feliz` | En casa, sin necesidades mal | bucle, 8 cps |
| `triste` | En casa, con alguna necesidad mal (hambriento, cansado, deprimido) o sin vida | bucle, 8 cps |
| `enfermo` | En casa, con la higiene mal (Enfermo) | bucle, 8 cps |
| `comiendo` | Tras el cuidado "comer" (2,5 s) | bucle, 8 cps |
| `durmiendo` | Tras el cuidado "dormir" (2,5 s) | bucle, 8 cps |
| `bañándose` | Tras el cuidado "bañar" (2,5 s) | bucle, 8 cps |
| `jugando` | Tras el cuidado "jugar" (2,5 s) | bucle, 8 cps |

Las de casa solo las usan las mascotas. Una animación "una vez" termina y vuelve a la de reposo (o a la del ánimo en casa).

### animaciones.json

`/arte/animaciones.json` dice la velocidad (`cps`: cuadros por segundo) y si se repite (`bucle`):

```json
{
  "porDefecto": { "ataque": { "cps": 12, "bucle": false } },
  "mascotas/perro": { "reposo": { "cps": 6 } }
}
```

- `porDefecto` vale para todos los personajes; una sección `"<tipo>/<id>"` cambia solo los de ese personaje.
- Se puede poner solo `cps` o solo `bucle`; lo que falte sale de la sección anterior o de la tabla de arriba.
- La prueba automática falla si una sección o una animación tiene un nombre que no existe.

## Comprobar

- **Galería:** en un combate, botón *Depuración* → *Galería*: todo el arte por tipo, lo que falta en rojo, los tamaños
  que no cuadran y cada animación reproduciéndose a su velocidad (las de "una vez" se repiten tras una pausa).
- **Prueba automática** (Unity, Test Runner → EditMode, `ArteTests`): falla si falta una imagen, si sobra un archivo que
  no usa nada, si un tamaño no cuadra o si a una animación le faltan cuadros o los tiene de tamaños distintos.
