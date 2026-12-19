# Manual: cambiar el juego sin programar

Este manual explica cómo cambiar el arte, las animaciones y los sonidos poniendo archivos en su carpeta.
Los números del juego (cartas, mascotas, enemigos...) se cambian en los JSON de `/data` (ver DISEÑO.md).

Después de cambiar algo, en Unity basta con pulsar **Play**: el juego copia `/data`, `/arte` y `/sonidos` dentro del
proyecto al abrirlo, al pulsar Play y al compilar (también a mano: menú *Juego → Copiar datos, arte y sonidos*).
Esa copia (`unity/Assets/Resources/`) no se edita ni se sube.

## 1. Arte

Cada cosa del juego busca su imagen **por su nombre**: `/arte/<tipo>/<id>.png`, con el `id` de esa cosa en `/data`.
Para cambiar una imagen, reemplaza el PNG con el mismo nombre. No hay que tocar ningún JSON.

| Carpeta | Qué va | Nombre | Tamaño (px) | Apoyo |
|---|---|---|---|---|
| `mascotas/` | Cada mascota, de cuerpo entero | id de `data/mascotas.json` | 512 × 512 | abajo, centro |
| `enemigos/` | Cada enemigo e invocación | id de `data/enemigos.json` / `data/invocaciones.json` | 512 × 512 | abajo, centro |
| `cartas/` | Ilustración de cada carta | id de `data/cartas.json` | 320 × 200 | centro |
| `objetos/` | Cada objeto | id de `data/objetos.json` | 256 × 256 | centro |
| `iconos/` | Interfaz, tipos y efectos de carta | clave de `data/iconos.json` | 96 × 96 | centro |
| `estados/` | Cada estado de combate | id de `data/estados.json` | 96 × 96 | centro |
| `fondos/` | Fondo de cada recorrido | id de `data/recorridos.json` | 2048 × 2048 | centro |
| `ui/` | Marcador de cada tipo de nodo del mapa | id de `data/nodos.json` | 128 × 128 | centro |

- **Formato:** PNG con transparencia, al **doble** del tamaño que ocupa en pantalla. Los tamaños exactos están en
  `data/arte.json`; si una imagen mide otra cosa, la prueba automática falla.
- **Apoyo:** el punto que el juego coloca en su sitio. Los personajes se apoyan por los pies: de pie sobre el borde de
  abajo, centrados.
- **Iconos, estados y marcadores (`ui/`) se tiñen:** dibújalos en blanco; el juego les pone el color de cada sitio.
- **Fondos:** se recortan por los lados según la pantalla (vertical u horizontal): lo importante, en el centro.
- **Otro nombre:** si en `/data` una cosa tiene `"icono": "algo.png"`, se usa ese archivo de su carpeta en vez de `<id>.png`.
  Ejemplo, en `data/mascotas.json`: `"icono": "perro_rojo.png"` → `/arte/mascotas/perro_rojo.png`.
- **Si falta una imagen,** el juego usa su respaldo (icono de Material Symbols o cuadrado de color) y sigue funcionando.
- **Provisionales:** `npm run arte` crea las imágenes que falten (color del tipo con el nombre, o el icono en blanco).
  Nunca sobrescribe las que ya existen. Úsalo al añadir algo nuevo a `/data`.

## 2. Animaciones

Mascotas, enemigos e invocaciones pueden tener animaciones en cuadros sueltos:

```
/arte/<tipo>/<id>/<animación>_01.png, _02.png, _03.png...
```

Ejemplo: `/arte/mascotas/perro/ataque_01.png` ... `ataque_04.png` (el perro trae `reposo` y `ataque` de ejemplo).

| Animación | Cuándo | Por defecto |
|---|---|---|
| `reposo` | Quieto en combate | bucle, 8 cps |
| `ataque` / `magia` | Juega una carta de Ataque / de Magia | una vez, 12 cps |
| `golpeado` | Recibe daño | una vez, 12 cps |
| `esquiva` | Esquiva una carta | una vez, 12 cps |
| `derrota` | Cae en combate (se queda en el último cuadro) | una vez, 12 cps |
| `feliz` / `triste` / `enfermo` | En casa: todo bien / alguna necesidad mal o sin vida / higiene mal | bucle, 8 cps |
| `comiendo` / `durmiendo` / `bañándose` / `jugando` | En casa, 2,5 s tras cada cuidado | bucle, 8 cps |

(cps = cuadros por segundo. Las de casa son solo de mascotas.)

- Numera desde `_01`, con dos cifras y **sin huecos**. Todos los cuadros de una animación, del mismo tamaño
  (el de su tipo, 512 × 512) y con el mismo punto de apoyo. La prueba automática avisa de huecos y tamaños distintos.
- **Si una animación no tiene cuadros,** se usa la imagen fija con un movimiento hecho por código (rebote, sacudida,
  girar al caer...). Puedes dibujarlas poco a poco.

### animaciones.json

`/arte/animaciones.json` cambia la velocidad (`cps`) y si se repite (`bucle`):

```json
{
  "porDefecto": { "ataque": { "cps": 12, "bucle": false } },
  "mascotas/perro": { "reposo": { "cps": 6 } }
}
```

- `porDefecto` vale para todos; `"<tipo>/<id>"` solo para ese personaje. Lo que no pongas usa la tabla de arriba.
- Una sección o animación con un nombre que no existe hace fallar la prueba automática.

## 3. Sonidos

Igual que el arte: `/sonidos/<carpeta>/<nombre>.wav` (o `.ogg`, `.mp3`). Si falta un archivo, no suena nada.

- **Carpetas:** `musica/`, `combate/`, `ui/`, `casa/` y `mascotas/<id>/` (una por especie, también enemigos).
  La lista completa de nombres, cuándo suena cada uno, su duración sugerida y si va en bucle está en `/sonidos/LEEME.md`.
- **Variaciones:** `golpe_01.wav`, `golpe_02.wav`... → cada vez suena uno al azar con un poco de cambio de tono.
  (Ese azar no usa la semilla de la partida: no cambia el combate ni el guardado.)
- **Sonido propio desde /data:** `"sonido": "archivo.wav"` en una carta (va en `combate/`, en vez de `jugar_ataque` o
  `jugar_magia`), en un enemigo (va en `mascotas/<id>/`, en vez de su `ataque`) o en un evento (va en `ui/`, al abrirlo).
- **Música del mapa:** cada recorrido tiene `"musica": "parque"` en `data/recorridos.json`.
- La música va en bucle y hace un fundido de 1 s al cambiar de pantalla. Del mismo efecto suenan como mucho 3 a la vez.
- **Ajustes del jugador:** en *Configuración*, volumen de música, volumen de efectos y *Silenciar todo*.

## 4. Comprobar

- **Galería** (en un combate: *Depuración* → *Galería*): arriba, cada animación de cada personaje reproduciéndose a su
  velocidad (con cuántos cuadros tiene); debajo, todas las imágenes por tipo con lo que falta y los tamaños que no cuadran.
- **Prueba de sonido** (*Depuración* → *Sonidos*): todos los sonidos esperados, cuáles faltan, archivos que no
  corresponden a ningún evento, y un botón para reproducir cada uno.
- **Pruebas automáticas** (Unity → *Window → General → Test Runner → EditMode → Run All*):
  - `ArteTests` falla si falta una imagen, si sobra un archivo que no usa nada, si un tamaño no cuadra, si a una
    animación le faltan cuadros o los tiene de tamaños distintos, o si `animaciones.json` nombra algo que no existe.
  - `SonidosTests` solo avisa de los sonidos que faltan, y falla si hay un formato no aceptado o un archivo cuyo nombre
    no es de ningún evento.

## 5. Notas

- La versión web de Phaser (GitHub Pages) está congelada en la etiqueta `phaser-final` y no usa `/arte` ni `/sonidos`;
  sí acepta los campos `"icono"`, `"sonido"` y `"musica"` en `/data` para que sus pruebas sigan pasando.
- La ilustración de las cartas (`/arte/cartas/`) aún no se dibuja dentro de la carta: llegará con el diseño de las cartas.
  La galería ya la muestra.
