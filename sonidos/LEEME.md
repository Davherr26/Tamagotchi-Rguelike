# Sonidos del juego

Igual que el arte: cada sonido se busca **por su nombre** en `/sonidos/<carpeta>/<nombre>.<formato>`.
Basta con poner el archivo con ese nombre y el juego lo usa. **Si falta, no suena nada** y el juego sigue igual.

- **Formatos:** `.wav`, `.ogg` o `.mp3`. Cualquier otro hace fallar la prueba automática.
- **Variaciones:** `golpe_01.wav`, `golpe_02.wav`, `golpe_03.wav`... en vez de `golpe.wav`: cada vez suena uno al azar
  con una leve variación de tono (±5 %), para que no se repita igual. Sirve para cualquier sonido, también la música.
  Este azar es solo estético: no usa la semilla de la partida.
- **Sonido propio desde /data:** una carta, un enemigo o un evento del mapa pueden tener `"sonido": "archivo.wav"`:
  - carta → `/sonidos/combate/archivo.wav`, en vez de `jugar_ataque` o `jugar_magia`;
  - enemigo → `/sonidos/mascotas/<id del enemigo>/archivo.wav`, en vez de su `ataque`;
  - evento → `/sonidos/ui/archivo.wav`, al abrir el evento (los eventos no tienen sonido de convención).
- **Música del mapa:** cada recorrido de `data/recorridos.json` dice cuál suena en su mapa con `"musica": "parque"`.
- **Muchos a la vez:** del mismo efecto suenan como mucho 3 copias a la vez (10 golpes seguidos no saturan).
- **Música:** se repite en bucle y hace un fundido de 1 s al cambiar de pantalla.
- **Ajustes:** en *Configuración*, volumen de música, volumen de efectos y *Silenciar todo*. Se guardan con las preferencias.
- No se suben sonidos provisionales: esta carpeta empieza vacía.
- Unity copia `/sonidos` dentro del juego al abrir el proyecto, al pulsar Play y al compilar (igual que `/data` y `/arte`).

Duraciones: son sugerencias. Los efectos cortos se oyen mejor; la música, en bucle sin corte (mismo inicio y final).

## musica/ (en bucle)

| Nombre | Cuándo suena | Duración sugerida |
|---|---|---|
| `menu` | Menú principal | 1–2 min |
| `casa` | Casa | 1–3 min |
| `parque` | Mapa de El Parque (`"musica"` del recorrido) | 1–3 min |
| `combate` | Combates normales y difíciles | 1–2 min |
| `boss` | Combates de jefe y de miniboss | 1–2 min |
| `victoria` | Al ganar un combate (hasta pulsar Seguir) | 5–15 s |
| `derrota` | Al perder un combate (hasta pulsar Seguir) | 5–15 s |

## combate/

| Nombre | Cuándo suena | Duración sugerida |
|---|---|---|
| `robar_carta` | Se roban cartas | 0,2–0,4 s |
| `seleccionar_carta` | Se selecciona una carta de la mano | 0,1–0,3 s |
| `jugar_ataque` | Alguien juega una carta de Ataque | 0,3–0,6 s |
| `jugar_magia` | Alguien juega una carta de Magia | 0,4–0,8 s |
| `golpe` | Daño de una carta | 0,2–0,5 s |
| `golpe_critico` | Reservado: el combate todavía no tiene golpes críticos | 0,3–0,6 s |
| `esquiva` | Alguien esquiva una carta | 0,2–0,4 s |
| `armadura` | Alguien gana armadura | 0,3–0,5 s |
| `curacion` | Alguien recupera vida | 0,4–0,8 s |
| `aplicar_estado` | Alguien recibe un estado | 0,3–0,6 s |
| `estado_dano` | Daño de un estado (veneno, sangrado, quemado) | 0,2–0,5 s |
| `derrota_enemigo` | Cae un enemigo o una invocación | 0,5–1 s |
| `turno_jugador` | Empieza el turno de la mascota | 0,3–0,6 s |
| `turno_enemigo` | Empieza el turno de un enemigo | 0,3–0,6 s |
| `carta_bloqueada` | Una carta se pierde por un estado | 0,2–0,5 s |

## ui/

| Nombre | Cuándo suena | Duración sugerida |
|---|---|---|
| `clic` | Al pulsar cualquier botón | 0,05–0,15 s |
| `hover` | Al pasar el ratón por un botón | 0,03–0,1 s |
| `abrir_panel` | Se abre Pausa, Configuración, Datos o la galería | 0,2–0,4 s |
| `cerrar_panel` | Se cierran | 0,2–0,4 s |
| `error` | Una acción no se puede hacer (carta que no se puede jugar...) | 0,2–0,4 s |
| `comprar` | Reservado: todavía no hay tienda | 0,3–0,6 s |
| `monedas` | Al volver de una expedición con dinero | 0,3–0,8 s |
| `desbloqueo` | Reservado: todavía no se desbloquean mascotas | 0,8–1,5 s |
| `guardar` | "Guardar y salir al menú" | 0,2–0,5 s |

## casa/

| Nombre | Cuándo suena | Duración sugerida |
|---|---|---|
| `comer` | Cuidado "comer" | 0,5–1,5 s |
| `dormir` | Cuidado "dormir" | 0,5–1,5 s |
| `banarse` | Cuidado "bañar" | 0,5–1,5 s |
| `jugar` | Cuidado "jugar" | 0,5–1,5 s |
| `necesidad_baja` | Una necesidad acaba de ponerse mal (hambriento, enfermo, cansado, deprimido) | 0,3–0,8 s |

## mascotas/\<id\>/

Una subcarpeta por especie, con el `id` de `data/mascotas.json`, `data/enemigos.json` o `data/invocaciones.json`
(por ejemplo `/sonidos/mascotas/perro/`, `/sonidos/mascotas/paloma/`):

| Nombre | Cuándo suena | Duración sugerida |
|---|---|---|
| `ataque` | Juega una carta (junto con `jugar_ataque` o `jugar_magia`) | 0,3–0,8 s |
| `golpeado` | Recibe daño | 0,2–0,6 s |
| `feliz` | En casa, al recibir un cuidado | 0,5–1,5 s |
| `triste` | En casa, cuando una necesidad se pone mal | 0,5–1,5 s |
| `derrota` | Cae en combate | 0,5–1,5 s |

## Comprobar

- **Prueba de sonido:** en un combate, *Depuración* → *Sonidos*: lista todos los sonidos esperados, marca los que
  faltan y los archivos que no corresponden a ningún evento, y deja reproducir cada uno.
- **Prueba automática** (Unity, Test Runner → EditMode, `SonidosTests`): solo avisa de los que faltan; falla si hay un
  formato no aceptado o un archivo cuyo nombre no es de ningún evento.
