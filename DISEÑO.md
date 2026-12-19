# DISEÑO — Tamagotchi Roguelike

## Concepto
Juego de cuidado de mascota virtual (estilo Tamagotchi) combinado con un roguelike de cartas.
La propia mascota es la que combate; el jugador elige qué cartas usa.

## Bucle de juego
1. **Cuidado**: el jugador atiende a la mascota en tiempo real (comer, bañar, dormir, jugar).
2. **Expedición**: sale siempre con la mascota que se está cuidando en casa. Elige una ruta del mapa y la recorre combatiendo con cartas (10–20 minutos según la ruta).
3. **Regreso**: vuelve con objetos y dinero (o con salud baja y pérdidas si fue derrotada) y gasta el dinero en cuidado y desbloqueos.

### Mapa del mundo
- Al principio solo están disponibles:
  - **Tienda de Mascotas**: ubicación donde se desarrolla el tutorial.
  - **El Parque**: la primera ruta.
- Habrá 5 rutas en total. La 5.ª es el **Modo Caos** (la más difícil, enemigos aleatorizados).
- Más adelante: un **modo infinito** que continúa hasta que la expedición se rompe (inspiración: Balatro).

## Mascota

### Necesidades
Cuatro necesidades, de 0 a 100: **Hambre**, **Higiene**, **Sueño** y **Felicidad** (el antiguo «Entretenimiento» es Felicidad).
- Bajan poco a poco en **tiempo real** (también con la app cerrada). Cada mascota tiene su ritmo por necesidad (data/mascotas.json → necesidades: horas de lleno a vacío; provisional 24 h).
- Provisional: solo bajan las de la mascota activa; las demás quedan en pausa.
- **Salud** (la vida) y **Concentración** no son necesidades: son atributos de combate que dependen de ellas.
- Cuidados en casa (data/cuidados.json): **Comer**, **Bañar**, **Dormir** y **Jugar** suben su necesidad. Por ahora son gratis y sin límite (la tienda llega en el hito 9).
- **Vida en casa**: se conserva entre expediciones. Solo **comer** la cura (un % de la vida máxima). Sin vida no se puede salir de expedición.

### Condiciones de expedición (vienen del cuidado)
Se calculan **al salir de casa** según las necesidades: por debajo del 30 % se aplica la condición mala y por encima del 80 % la buena (umbrales y efectos en data/cuidados.json, provisionales).
Duran **toda la expedición** y se pueden quitar con el Vet (veterinario), objetos o eventos.

| Necesidad | Condición buena | Condición mala |
|---|---|---|
| Hambre | **Lleno**: +20 % de vida máxima | **Hambriento**: −15 % de vida máxima |
| Higiene | **Saludable**: bloquea el primer estado negativo de cada combate | **Enfermo** (50 % de probabilidad de enfermarse al salir): al inicio de cada combate recibe un estado negativo aleatorio (Envenenado 3, Debilitado 2 o Vulnerable 2) |
| Sueño | **Inspirado**: +25 % de concentración máxima | **Cansado**: −25 % de concentración máxima |
| Felicidad | **Animado**: empieza cada combate con Energizado 2 | **Deprimido**: en los eventos pierde un 50 % más de vida y se cura un 50 % menos. Más adelante también empeorará las pruebas de habilidad (aún no existen) |

- La vida de casa pasa a la expedición en proporción: con Lleno, una mascota sana sale con su vida (mayor) llena. Al volver, la vida vuelve en proporción a la vida máxima base.

Condición que no depende de las necesidades:

| Condición | Efecto | Acumulable |
|---|---|---|
| **Herido** | −10 % de vida máxima por nivel. Viene de eventos o de perder contra un Miniboss o un Jefe. Se queda en casa hasta curarlo con el Vet (veterinario) | Sí, hasta 3 niveles |

### Mascota activa y mazos
- La expedición empieza siempre con la mascota que se está cuidando en casa.
- Para cambiar de mascota, y también para editar los mazos, se entra al **menú de casa**.
- **Nueva partida**: se elige una de las tres iniciales (Perro, Hámster o Gato), se hace el tutorial (llega en el hito 11) y se va a casa. Las tres empiezan desbloqueadas.

### Efecto de la expedición en la mascota
- Trae principalmente **objetos** (para ir mejor equipada en expediciones posteriores) y **dinero**.

### Derrota en expedición (no es permadeath)
- La mascota vuelve sin vida.
- Para recuperarla: alimentarla (o, desde el hito 9, pagar al Vet).
- Pierde el **75 %** del dinero ganado durante la expedición (ajustable en data/balance.json) y **todos** sus objetos.
- Si se queda sin vida durante una expedición, el jugador debe alimentarla o darle medicina.

### Muerte por descuido
- Para revivirla hay que cumplir ciertas penalizaciones.
- El jugador queda endeudado y paga la deuda a plazos (o una penalización similar).

### Desbloqueo de mascotas
- Las mascotas se desbloquean con logros. Ejemplo: **la paloma** es la primera; se desbloquea al vencer 5 palomas en una expedición de El Parque, y con ella se desbloquea la carta **Vuelo**.
- No hay evolución: se puede completar el juego con la mascota base.
- El aspecto se cambia con **skins** compradas en la tienda.

### Arte y animaciones
El estilo gráfico aún no está decidido: por ahora todo usa imágenes provisionales. El arte se cambia **sin programar**,
poniendo archivos en `/arte` (detalle en `/arte/LEEME.md` y en MANUAL.md):
- Cada cosa de /data busca su imagen por nombre: `/arte/<tipo>/<id>.png` (mascotas, enemigos e invocaciones, cartas, objetos,
  iconos, estados, fondos de cada recorrido y marcadores del mapa en `ui/`). Con `"icono": "algo.png"` en /data se usa otro archivo.
- Tamaños, punto de apoyo y si se tiñe con el color de la interfaz: `data/arte.json`. Se dibuja al doble del tamaño en pantalla.
- Si falta una imagen se usa el respaldo: el icono de Material Symbols (Google Fonts, estilo Rounded, empaquetado con el juego)
  o un cuadrado de color. Los iconos de Material se siguen eligiendo por nombre en data/nodos.json, data/estados.json y data/iconos.json.
- `npm run arte` crea los PNG provisionales que falten (los iconos, con su dibujo de Material en blanco).
- Animaciones en cuadros sueltos: `/arte/<tipo>/<id>/<animación>_01.png`... Combate: reposo, ataque (carta de Ataque), magia
  (carta de Magia), golpeado (recibe daño), esquiva, derrota. Casa (solo mascotas): feliz, triste (alguna necesidad mal o sin vida),
  enfermo (higiene mal), comiendo, durmiendo, bañándose y jugando (2,5 s tras cada cuidado).
- Velocidad y bucle en `/arte/animaciones.json`; por defecto, reposo y las de casa en bucle a 8 cps y las de combate una vez a 12 cps.
- Sin cuadros, la imagen fija se mueve por código (rebote, sacudida, girar al caer...). Solo el perro trae un ejemplo (reposo y ataque).
- La ilustración de las cartas aún no se dibuja dentro de la carta (llegará con el diseño de las cartas).

### Sonido
Igual que el arte, por nombre en `/sonidos` (lista completa en `/sonidos/LEEME.md`): `musica/` (menu, casa, parque, combate,
boss, victoria, derrota), `combate/`, `ui/`, `casa/` y `mascotas/<id>/` (ataque, golpeado, feliz, triste, derrota; también enemigos).
- WAV, OGG o MP3. Si falta un archivo no suena nada. No hay sonidos provisionales.
- Una carta, un enemigo o un evento pueden tener `"sonido": "archivo.wav"`; cada recorrido dice su música con `"musica"`.
- Variaciones `_01`, `_02`...: una al azar con un poco de cambio de tono. Ese azar es solo estético: no usa la semilla de la partida.
- La música va en bucle con un fundido de 1 s al cambiar de pantalla. Del mismo efecto suenan como mucho 3 copias a la vez.
- Configuración: volumen de música, volumen de efectos y silenciar todo (se guardan con las preferencias).
- Reservados sin uso todavía: `golpe_critico` (no hay críticos), `comprar` y `desbloqueo`.

## Combate de cartas

### Concentración
- **Concentración = maná = energía.** Las cartas de Magia la gastan; las de Ataque cuestan 0.
- Se **llena al inicio de cada combate** y **no se recupera por turno**.
- Solo se recupera durante el combate con cartas, pasivas u objetos, y fuera del combate con eventos.
- En tu turno puedes jugar todas las cartas de Magia que te alcance la concentración. **Una carta de Ataque termina el turno.**

### Vida
- Se mantiene entre combates durante toda la expedición.
- Solo se recupera con cartas de curación en combate, eventos y cuidados al volver a casa.
- Los turnos largos están permitidos. El simulador avisa al desarrollador si un turno pasa de 30 acciones (posible bucle), pero **nunca bloquea al jugador**.

### Mazo y mano
- **Mazo circular, sin pila de descarte**: la carta jugada vuelve al fondo del mazo.
- Al inicio de cada combate el mazo se baraja.
- Tamaño de mano base: **5** (en `balance.json`). Al inicio de tu turno robas hasta completar tu tamaño de mano actual. Las cartas no jugadas **se quedan en la mano**.
- Las cartas de objeto pueden aumentar el tamaño de mano, **sin tope máximo** (acumularlo es una estrategia válida para romper el juego en etapas avanzadas). Los objetos que aumentan la mano deben ser raros o de rutas avanzadas.
- **Cambiar mano**: una vez por turno, gratis (no gasta el turno ni concentración), toda la mano vuelve al fondo del mazo (no hay descarte) y se roba el tamaño de mano menos 1 (con mano de 5 quedan 4). La mano se completa al robar en el turno siguiente. En la escena de combate es un botón que se apaga tras usarlo y se enciende en el turno siguiente.
- Las cartas con **Agotar** salen del mazo hasta el final del combate.
- Si no quedan cartas por robar, no se roba (sin error).
- Existen cartas que **barajan el mazo** y cartas que **buscan una carta específica**.
### Interfaz de combate
Sensación de movimiento y respuesta inspirada en Balatro; el arte es propio. Tiempos, curvas, escalas y rebotes en `data/animaciones.json`.
- **Mano en abanico**, ligeramente girada; con más cartas se superponen más, sin salirse de la pantalla (probado con 5, 10 y 20, vertical y horizontal). Movimiento suave y elástico al robar (vuela desde el mazo), reordenar, seleccionar, jugar (vuela al objetivo) y volver. Balanceo sutil en reposo; la carta con hover o seleccionada se queda quieta y luego retoma el balanceo suavemente.
- **Ordenar la mano** con el botón "Ordenar" bajo las cartas (Ataque, luego Magia, luego Objeto; dentro de cada tipo por coste, con las copias de una misma carta juntas) o arrastrando cartas. Las cartas se deslizan a su nuevo sitio.
- **Hover (PC):** la carta sube un poco y pasa al frente sin seleccionarse; las vecinas suben y se apartan un poco. Qué carta está bajo el cursor (o el dedo) lo decide su franja en la mano, la del centro más cercano, igual en ambas direcciones; subir o agrandar una carta no cambia la detección.
- **Seleccionar y jugar:** primer toque selecciona (sube más, se resalta y muestra su descripción completa); tocar otra cambia la selección; tocar un espacio vacío la quita. Segundo toque (o doble clic) la juega.
- **Arrastrar:** sobre un enemigo lo ataca; las cartas sin objetivo se juegan soltándolas arriba, fuera de la mano; soltada en otro lugar vuelve a la mano.
- **Objetivo:** con invocaciones en mesa, al seleccionar la carta se resaltan los objetivos válidos (el enemigo y sus invocaciones) y tocar uno la juega; con uno solo es automático.
- **Mazo:** tocar el contador del mazo muestra las cartas que quedan por robar, agrupadas y en orden alfabético (sin revelar el orden real).
- **Carta no jugable** (falta concentración o la bloquea un estado): se ve apagada; al intentarlo se sacude y muestra el motivo.
- **Cartas del enemigo:** cada carta que juega sale de él, se agranda en el centro para leerla, aplica su efecto (números y estados flotan sobre las criaturas) y vuelve a él desvaneciéndose. Varias cartas van una tras otra. Tocar la pantalla salta lo que queda.
- **Criaturas:** siempre visibles la barra de vida delgada, debajo la barra de concentración (mismo ancho, otro color, con su valor actual/máximo) y los íconos de estado. El panel completo (vida exacta, armadura, velocidad, pasivas y estados) sale con hover en PC o con un toque en el celular; tocar fuera lo cierra. En el celular, con una carta que pide objetivo seleccionada, tocar un enemigo lo ataca.
- **Ajustes:** reducir animaciones, y velocidad de animación normal o rápida. Se guardan en el dispositivo.

### Atributos de combate
- **Salud** y **Vida máxima**.
- **Concentración**: el maná (ver arriba).
- **Daño**: multiplicador que se aplica solo a las cartas de daño.
- **Velocidad**: decide el orden de turnos (ver abajo).
- **Armadura**: reduce un porcentaje del daño (ver abajo).
- Se podrán añadir más.

### Armadura
- Reduce el daño recibido con rendimientos decrecientes (no exponencial):
  `daño recibido = daño × K / (K + armadura)`, redondeado, **mínimo 1 de daño**.
- **K = 20** al empezar, en `balance.json` para poder ajustarla.
- Nunca se llega al 100 % de reducción.
- Otras reducciones (como la pasiva del hámster) se combinan multiplicando:
  `reducción total = 1 − (1 − reducción armadura) × (1 − reducción pasiva)`.
- La armadura **ganada** baja a la mitad al inicio de cada turno de quien la tiene. La armadura base (atributo) no baja.
- El daño de los estados **ignora la armadura**.

### Velocidad y orden de turnos
- Al inicio de cada ronda, todos los combatientes (mascota, enemigos y súbditos) se ordenan de mayor a menor velocidad en una sola fila de turnos.
- Empate: cada empatado lanza un d6 oculto y **el número menor va primero**. Si vuelven a empatar, se relanza solo entre ellos.
- La velocidad puede cambiar durante el combate (cartas y estados); el cambio afecta al orden **desde la ronda siguiente**.
- La fila de turnos se muestra en pantalla.
- Los valores del dado se registran en la pantalla de depuración.
- Cada combate es contra **un solo enemigo**. Algunas cartas **invocan** criaturas que se suman a la pelea (ver Invocaciones).
- Los enemigos **nunca muestran** lo que harán: el jugador aprende sus patrones por ensayo y error. Solo se ve la dificultad de cada combate con un icono en el mapa.

### Enemigos
- Juegan cartas con las mismas reglas que el jugador: una carta de Ataque termina su turno y la Magia gasta su concentración. **Máximo 2 magias por turno** (en `balance.json`).
- No tienen mazo ni límite de mano: tienen disponibles todas las cartas de su especie y de su arquetipo (tanque, evasivo, cañón de cristal).
- Cada enemigo tiene en `/data` una **lista de prioridades** con condiciones. Al inicio de su turno planea en secreto: revisa la lista en orden y elige la primera carta que se cumpla y que pueda pagar; repite hasta jugar una carta de Ataque o no encontrar ninguna. Al planear **predice los efectos** de las cartas ya elegidas (por ejemplo, tras Bombardeo ya cuenta al jugador como Vulnerable). Empates de prioridad: flujo de azar de combate.
- Si al jugar su plan un estado le impide una carta (por ejemplo Intimidado), **pierde esa acción**.
- Después de Intimidado, Confundido o Enredado, el afectado queda **inmune a ese estado 1 ronda** (en `balance.json`).
- **A quién ataca:** el enemigo elige al azar entre la mascota y sus invocaciones (provisional).
- Los enemigos también pueden tener **pasivas** (por ejemplo Frenesí o Hurto).

### Invocaciones
- Las invoca una carta con el efecto `invocar` (data/cartas.json); pueden invocar tanto la mascota como los enemigos. Las criaturas están en `data/invocaciones.json`.
- Solo juegan **una carta** (su carta de ataque). Su velocidad es la de sus atributos en /data (provisional).
- Entran a la fila de turnos **desde la ronda siguiente**.
- **Máximo 2 vivas a la vez por bando** (`maxInvocaciones` en balance.json). Con el máximo en mesa, la carta que invoca **no se puede jugar**.
- **Objetivo:** atacan primero a las invocaciones rivales y, si no hay, al principal.
- **Para ganar** basta con derrotar al enemigo principal: las invocaciones no cuentan. Si cae la mascota, se pierde aunque queden sus invocaciones.
- Las invocaciones muertas desaparecen de la mesa.

### Estados de combate
- Solo existen en combate y **desaparecen al terminarlo**.
- Enemigos y mascotas usan los mismos estados.
- El daño por turno se aplica **al inicio del turno** del afectado; las duraciones bajan **al final de su turno**.
- Los porcentajes de daño **se suman** entre sí (Potenciado +25 % y Debilitado −25 % = 0 %).
- Los estados aleatorios (como los de Enfermo) usan el flujo de azar de combate.
- Cada estado se muestra como icono con su número (N = acumulaciones); al tocarlo aparece su descripción.
- Todos los valores numéricos van en `balance.json`.
- Cómo dura y cómo se reaplica cada estado está en `estados.json` (`duracion`, `reaplicar`).
- **Ataque** (para Esquiva y Espinas) = una carta de tipo Ataque que lo tiene como objetivo. Una Esquiva anula la carta entera: ni daño ni estados, y tampoco lo que la carta da a quien la juega (por ejemplo, la curación de Mordisco), salvo los efectos marcados en la carta con `"aunqueEsquive": true` (la carta lo dice: "aunque lo esquiven"). Si la carta apunta a varios rivales y solo algunos esquivan, a los demás les llega normal.
- Los porcentajes de daño (Debilitado, Potenciado, Enfurecido, Asustado, Calentamiento y Vulnerable de quien recibe) se aplican solo al daño de las cartas; el daño de los estados es fijo.
- Espinas: si se aplica teniéndolo, suma N pero no reinicia sus 3 turnos.
- Enfurecido quita Asustado e Intimidado al aplicarse; Mojado quita Quemado. Mientras duran, la criatura es inmune a ellos.
- Aturdido: en su turno solo sufre los estados de inicio de turno y no actúa.

| Estado | Efecto | Tipo | Duración | Si se aplica de nuevo |
|---|---|---|---|---|
| Envenenado | Pierde N de vida al inicio de su turno, luego N baja en 1 | Negativo | Hasta llegar a 0 | Suma N |
| Quemado | Pierde N de vida por turno y recibe 50 % menos curación | Negativo | 3 turnos | Suma N y reinicia los 3 turnos |
| Sangrado | Pierde N de vida cada vez que juega una carta de Ataque; N baja 1 por turno | Negativo | Hasta llegar a 0 | Suma N |
| Debilitado | Hace 25 % menos daño | Negativo | N turnos | Suma turnos |
| Vulnerable | Recibe 25 % más daño | Negativo | N turnos | Suma turnos |
| Mojado | −3 de velocidad. Elimina Quemado y da inmunidad a él | Negativo | 2 turnos | Reinicia la duración |
| Embarrado | −N de velocidad; N baja 1 por turno | Negativo | Hasta llegar a 0 | Suma N |
| Confundido | No puede jugar cartas de Magia | Negativo | N turnos | Suma turnos |
| Intimidado | No puede jugar cartas de Ataque | Negativo | N turnos | Suma turnos |
| Enredado | No puede jugar cartas de Objeto | Negativo | N turnos | Suma turnos |
| Aturdido | Pierde su próximo turno. Después queda inmune a Aturdido 1 ronda | Negativo | 1 turno | No hace nada |
| Energizado | +3 de velocidad | Positivo | N turnos | Suma turnos |
| Potenciado | +25 % de daño, +25 % de armadura ganada, +2 de velocidad | Positivo | N turnos | Suma turnos |
| Regenerando | Recupera N de vida al inicio de su turno; N baja 1 | Positivo | Hasta llegar a 0 | Suma N |
| Concentrado | La próxima carta de Magia cuesta 0 | Positivo | N cargas | Suma cargas |
| Esquiva | Esquiva el próximo ataque. Tras esquivar, **enfriamiento**: no puede volver a tener Esquiva en sus 2 turnos siguientes (`inmunidadTrasEstado` en balance.json) | Positivo | 1 carga | **No se acumula** (como mucho 1) |
| Espinas | Devuelve N de daño a quien lo ataque | Positivo | 3 turnos | Suma N |
| Enfurecido | +50 % de daño, −50 % de armadura, pierde 2 de vida por turno. Inmune a Asustado e Intimidado | Especial | 3 turnos | Reinicia la duración |
| Asustado | +3 de velocidad, −25 % de daño y −25 % de armadura (pelea o huida). Se cancela con Enfurecido | Especial | 2 turnos | Reinicia la duración |

### Mascotas jugables
Datos completos (cartas y mazos de 15) en `data/mascotas.json` y `data/cartas.json`.

| | Perro | Hámster | Gato | Paloma (desbloqueable) |
|---|---|---|---|---|
| Rol | Peleador | Tanque | Mago | Hostigador / Control |
| Vida | 55 | 50 | 30 | 30 |
| Concentración por combate | 60 | 60 | 100 | 80 |
| Velocidad | 5 | 3 | 7 | 8 |
| Armadura base | 0 | 10 | 0 | 0 |

Pasivas:
- **Perro, Calentamiento**: +10 % de daño por cada carta de Ataque jugada antes en el combate (la que se está jugando no cuenta). Se reinicia al terminarlo.
- **Hámster, Esfera**: 10 de armadura permanente que no baja cada turno.
- **Hámster, Hacerse el muerto**: la primera vez en cada combate que baja del 30 % de vida, recibe en la mano la carta Hacerse el muerto (Magia, coste 0, Agotar), que anula el siguiente daño recibido, de cualquier origen (también el de estados).
- **Gato, Felino**: empieza cada combate con 1 Esquiva si tiene al menos 50 de concentración máxima (no se acumula) y +1 de velocidad por cada 25.
- **Paloma, Vuelo alto**: cada vez que una carga de Esquiva bloquea un ataque, recupera 10 de concentración.

### Enemigos de El Parque
**Paloma** (evasiva): 18 de vida, 40 de concentración, velocidad 6, armadura 0, empieza con 1 Esquiva. Usa las cartas de la paloma mascota menos Robar migas. Prioridades:
1. Vida por debajo del 50 % y aún no lo usó en este combate → Arrullo (1 vez por combate)
2. Sin Esquiva → Vuelo
3. El jugador no está Vulnerable → Bombardeo
4. El jugador no está Confundido ni inmune → Aleteo
5. Si no → Picotazo

Combates normales (y difíciles, con campeones), 25 % cada uno: **Paloma**, **Hormiga obrera**, **Abeja** y **Ardilla**. **Miniboss**: Perro callejero o Gato callejero (50 % cada uno). **Jefe**: Abeja reina (70 %) o Mapache (30 %). Atributos y prioridades de cada uno en data/enemigos.json.
- **Ardilla, Frenesí**: +1 de velocidad por ronda desde la ronda 2, hasta +3.
- **Abeja reina** (30 de vida): juega Polen como mucho 2 veces por combate; invoca una Abeja invocada por turno con Mente colmena (condición `usadaEsteTurnoMenosDe`). Las abejas invocadas juegan **Picadura** (Aguijonazo sin veneno).
- Daño (multiplicador de sus cartas): Perro callejero ×1,25; Abeja reina y Mapache ×1,5.
- **Mapache, Hurto**: cada vez que el jugador juega una Magia, le quita 5 de concentración. Cuando al jugador no le alcanza la concentración para ninguna Magia de su mano (condición `jugadorSinMagiaJugable`), pasa a Mordisco.
- Pasivas ya programadas para las mascotas futuras: **Toxina** (cada Envenenado aplica 1 más) y **Colonia** (+1 de daño por cada otro combatiente con Colonia; las invocaciones no cuentan).

### Mazos y cartas
- Cada criatura tiene un **mazo original de unas 15 cartas**, intentando que estén niveladas.
- En una etapa más avanzada, el jugador puede diseñar sus mazos, siempre con cartas **compatibles** con la mascota.
- Las cartas se pueden cambiar por otras compatibles.
- **Compatibilidad** (solo visible en la pantalla de datos de desarrollo): cartas y mascotas tienen **categorías** (roles provisionales: peleador, tanque, mago, hostigador). Una carta es compatible si comparte al menos una categoría con la mascota. Al principio, cada carta tiene las categorías de las mascotas cuyo mazo original la incluye.
- **Editor de mazo** (en casa): se suman o quitan copias de las cartas compatibles conseguidas (por ahora, las de los mazos originales de las mascotas desbloqueadas). Tamaño fijo y máximo de copias en balance.json → mazo (provisional: 15 cartas y 4 copias). Solo se sale de expedición con el mazo completo. «Restaurar original» devuelve el mazo de fábrica. Cada mascota guarda su propio mazo.
- Nuevas cartas se consiguen al desbloquear criaturas, avanzar a rutas más difíciles y conseguir logros.
- Solo mejoran las **cartas de objeto**, mediante sinergias.
- Tipos de carta mencionados: **Ataque**, **Magia** y **Objeto**.

## Objetos (hito 9)
- Un objeto (data/objetos.json) puede **dar cartas de tipo Objeto** al mazo mientras se lleve (`cartas`: carta y copias) y/o
  tener una **pasiva**: bloques de efectos, los mismos que las cartas, que se aplican al inicio de cada combate (`alInicioCombate`).
- Las cartas de Objeto no necesitan compatibilidad (van en cualquier mascota), no terminan el turno, pagan su coste y las bloquea Enredado.
  Cuanto más rara, más puede romper el juego (ejemplo: una legendaria que pone todo el mazo en la mano).
- **Espacios**: en la expedición se llevan como mucho **6** objetos; en casa se guardan hasta **10** (más adelante se desbloquean
  18 y 24). Números en balance.json → objetos. Si al volver de una expedición no caben todos, un menú pide elegir cuáles se desechan.
- Los objetos solo se consiguen en las expediciones. Al pulsar una expedición, un menú pregunta qué objetos llevar y luego se sale. El botón Objetos de casa solo los muestra (y deja tirarlos).
- Solo se vuelve a casa venciendo al jefe. Si la derrotan (o abandona), **pierde todos los objetos**: los encontrados y los que llevaba.
- Si se encuentra un objeto con los 6 espacios llenos, se elige cuál tirar o se deja el nuevo.

### Tesoros, jefes, tienda y Vet
- **Tesoro**: se elige 1 objeto entre varios. El cofre tira su rareza; el número de opciones depende de ella (común 4, poco común 3,
  rara 3, legendaria 2; en data/rareza.json). Una opción es de la rareza del cofre y las demás se tiran sueltas, así que un cofre común
  puede ofrecer 3 comunes y 1 rara. Solo hay dos tipos de cofre: el normal y el **Tesoro raro**. Los dos pueden dar las cuatro rarezas; el raro usa su propia tabla, con las mejores mucho más probables (provisional: 10 % común, 25 % poco común, 50 % rara, 15 % legendaria). Los cofres no dan dinero.
- **Jefes** (y cualquier enemigo con `objetoRecompensa` en enemigos.json): al vencerlos dan ese objeto (por ejemplo, el que da Jarrón de miel).
  Esos objetos y los especiales de zona no salen en cofres ni tiendas.
- **Tienda** (nodo del mapa): vende de 3 a 6 objetos con precio según su rareza, compra los tuyos (un % del precio) y vende productos
  como **comida** (cura) o **medicina** (quita condiciones y estados alterados). Todo en data/tienda.json.
- **Vet en casa**: gratis, cura toda la vida y las heridas. **Vet de evento**: cura por un precio y no al 100 % (es un evento más).
- Los cuidados en casa siguen gratis.

### Efectos de eventos y productos (bloques)
`curar` (porcentaje), `perderVida`, `estado` (próximo combate), `dinero` (+ o −; sin dinero suficiente la opción no se puede elegir),
`darCarta` / `quitarCarta` (al mazo de esta expedición; sin `carta`, quita una al azar), `darObjeto` (`objeto` o una `rareza` al azar),
`combate` (`enemigo`, `campeones`; si gana: `dinero` y un objeto con `objeto` o `rareza`), `quitarCondiciones` (lista, o todas las malas) y `quitarEstadosPendientes` (los negativos).

## Rareza y recompensas
- Niveles: **Común, Poco común, Rara, Legendaria**.
- La rareza la tienen los objetos; las cartas que da un objeto muestran su rareza. Las cartas sueltas de recompensa usan el mismo sistema.
- Cada objeto o carta en `/data` tiene **rareza** y **ruta mínima** donde puede aparecer.
- Probabilidades base (en `/data`): 60 % común, 30 % poco común, 9 % rara, 1 % legendaria.
  - Tesoro raro: mejores probabilidades (tabla aparte en data/rareza.json).
  - Jefe: da su objeto de recompensa (ver Objetos).
- **Protección contra mala suerte**: cada recompensa sin Rara suma +2 % a la probabilidad de Rara; se reinicia al obtener una. El valor se guarda con la partida.
- Precios de la tienda según la rareza (tabla en `/data`).
- Balance: el script de valor permite que una Rara exceda el presupuesto en 20 % y una Legendaria en 40 %; marca las que se pasen de eso.
- Borde provisional con 1, 2, 3 o 4 estrellas según la rareza, hasta que llegue el arte final.

## Azar
- Todo el azar del juego usa un **generador con semilla**, guardado con la partida.
- La semilla de la expedición genera **flujos aleatorios separados**: mapa, combate y recompensas. Las decisiones en combate no alteran el mapa ni las recompensas.

## Recorridos
- El mapa de cada ruta **se ramifica**, con tramos más difíciles pero de mayor recompensa.
- El mapa de cada zona es **fijo** (siempre el mismo) y está entero a la vista desde el inicio. Lo que sale al azar con la semilla es el **contenido** de cada nodo (qué enemigos, qué evento, cuánto da un tesoro), pero cada nodo está siempre en el mismo sitio.
- Recorrido **horizontal**, de izquierda a derecha (también en el móvil en vertical: el mapa se arrastra). Empieza en **Casa**.
- Unos 10–12 nodos jugables. A mitad del mapa hay un **Miniboss**; después el camino se divide:
  - **Ruta normal**: combates normales, eventos y un tesoro.
  - **Ruta difícil**: combates difíciles, un tesoro raro, un evento, un tesoro y el **Tesoro de zona**. Más riesgo, mejor botín.
- Las dos rutas se juntan en la **Tienda** → **Jefe** → **Progresión**.
- **Progresión**: seguir a la siguiente zona o volver a casa conservando lo ganado. Provisional: seguir está desactivado hasta que haya más zonas.
- Tipos de nodo (en data/nodos.json, cada uno con su icono provisional): Casa, Combate, Combate difícil (enemigos **campeones**), Miniboss, Jefe, Evento, Tesoro, Tesoro raro, Tesoro de zona, Tienda, Progresión.
- **Tesoro de zona**: uno por zona, siempre en la ruta difícil. Da el objeto especial de la zona (definido en data/recorridos.json → mapa → tesoroZona; el objeto lleva `especialDeZona`). Provisional: un objeto de prueba que no hace nada.
- Los objetos conseguidos en la expedición se pierden si la derrotan.
- **Campeón**: el mismo enemigo con más vida y daño (+50 % provisional, en data/balance.json). Se marca con ★.
- Los estados que dan los eventos se aplican a la mascota **al empezar el próximo combate**.
- La vida de la mascota se conserva de un combate al siguiente.
- El mapa (nodos, posiciones y uniones), los enemigos de cada tipo de combate con su peso (probabilidad) y el dinero están en data/recorridos.json; los eventos en data/eventos.json.

## Progresión y economía
- Entre expediciones solo se conservan **objetos y dinero**.
- Única moneda. Sirve para comprar comida y bebidas, desbloquear objetos para que aparezcan en siguientes expediciones, y comprar cartas, objetos, mascotas únicas y skins.

## Guardado
### Menú principal
- **Continuar**: carga la última partida usada (solo aparece si existe y está bien).
- **Nueva partida**: el jugador elige la ranura; una ocupada pide confirmar antes de sobrescribirla.
- **Cargar partida**: muestra las ranuras.
- **Configuración**: volumen de música y efectos (se guardan; el sonido llegará más adelante), idioma, velocidad de las animaciones (también las del enemigo), reducir animaciones y pantalla completa (solo en PC).

### Ranuras (3)
- Cada ranura guarda su propia casa y su expedición en curso.
- En la lista se ve: mascota activa (icono provisional: su color) y nombre, expediciones completadas, zona (la de la expedición en curso o la más avanzada alcanzada), tiempo jugado (solo cuenta con el juego a la vista) y fecha del último guardado.
- Se puede borrar una ranura, con confirmación.
- Si una ranura está dañada no rompe el juego: se marca como dañada y se ofrece borrarla.
- El guardado de antes de las ranuras pasa a la ranura 1 (si está libre).

### Cuándo se guarda
- Autoguardado en la ranura activa: al entrar a un nodo, al resolver uno, en cada acción de casa y **tras cada acción del combate** (cada carta, cambio de mano o fin de turno, con las acciones del enemigo que vengan detrás), incluido el estado del azar. Cerrar el juego a mitad de turno no permite repetir ni saltarse nada: al volver, el combate sigue exactamente igual.
- Desde la **pausa** (casa, mapa y combate): seguir, configuración y **Guardar y salir al menú**. En el mapa también se puede abandonar la expedición (sin recompensas, con confirmación).
- La configuración se guarda aparte, no por ranura.
- Cada parte (casa, expedición, datos de la ranura) lleva **número de versión** y se migra al cambiar.
- Al terminar una expedición (vuelta a casa o derrota) se pasan dinero y objetos a la casa y se borra la expedición en un solo paso: primero se guarda la expedición terminada, luego la casa cobrada (que apunta qué expedición cobró) y por último se borra la expedición. Si el juego se cierra a mitad, o falla una escritura, al abrir se repite el paso sin cobrar dos veces ni perder nada.

### Almacenamiento
- Una sola interfaz de guardado: en la web usa localStorage; en Android (Capacitor) usa Capacitor Preferences, porque el sistema puede borrar el localStorage del WebView. El resto del juego no sabe cuál se usa.
- En Unity, la misma interfaz guarda en PlayerPrefs (en la web de Unity, PlayerPrefs usa el almacenamiento del navegador).
- Al abrir se lee todo; las escrituras llegan al dispositivo en el mismo orden en que se hacen.

### Salir en mitad de un combate
- Ya no hay penalizaciones (se quitó el anti trampas): con el guardado exacto, salir no da ninguna ventaja.
- Guiño sin efecto: la primera vez que se reanuda un combate interrumpido en una expedición, la mascota dice una frase burlona al azar (data/frases.json).
- Solo se volvería a penalizar si apareciera un momento en el que salir permita saltarse o repetir algo.

## Plataforma e idioma
- Web y Android.
- Español, preparado para traducir al inglés.
- Vertical (móvil) y horizontal (PC), con controles táctiles y ratón.

## Estado actual
Plan acordado el 18/12/2026. Los créditos de Claude Code se acaban el martes 22/12/2026; después solo se agregarán arte, sonido y datos,
así que todo lo que necesite código tiene que quedar hecho antes, en este orden:
1. ~~**Hito 9**~~ (hecho el 18/12/2026), con objetos y eventos hechos con **bloques de efectos** desde el principio (como las cartas). Incluye los efectos
   de evento que faltan: dar dinero, dar o quitar cartas, dar objetos e iniciar un combate.
2. **Sistemas de arte, animaciones y sonido** (el detalle llega en mensajes aparte), más música de combate y de jefe por ruta.
3. **Hito 10**: desbloqueos de rutas, mascotas, cartas y objetos, leídos de data/desbloqueos.json.
4. **MANUAL.md** (para el autor: cómo agregar contenido) y **AGENTS.md** (para otros agentes).
5. **Gestor de contenido v1** genérico (ventana del editor de Unity), solo si quedan créditos.

Queda para después (necesita código): pasivas de mascotas y enemigos, y el comportamiento de los estados, como bloques de datos.
Mientras tanto, una pasiva o un estado nuevo requiere programar.

## Hitos hechos
| Hito | Versión | Qué incluye |
|---|---|---|
| 0–1 | Phaser | Proyecto base y datos de /data validados |
| 2 | Phaser | Motor de combate sin gráficos, con pruebas |
| 3 | Phaser | Escena de combate jugable con gráficos provisionales |
| 4 | Phaser | Efectos de los estados y pasivas de las mascotas |
| 5 | Phaser | Expedición en El Parque con mapa fijo |
| 6 | Phaser | Casa, elección de mascota, editor de mazo y cobro seguro de expediciones |
| 7 | Phaser | Necesidades en tiempo real, cuidados y condiciones de expedición |
| 8 | Phaser | Menú principal, 3 ranuras y combate guardado exacto |
| — | Phaser | Balance de Esquiva y jefes; iconos de Material Symbols. **Última versión de Phaser: etiqueta `phaser-final`** |
| U1 | Unity | Proyecto en unity/, lee /data y motor de combate en C# con pruebas de paridad con la web |
| U2 | Unity | Pantalla de combate jugable, en vertical y horizontal |
| U3 | Unity | Mapa y expedición a El Parque |
| U4 | Unity | Casa, cuidados y mazo |
| U5 | Unity | Guardado en 3 ranuras, menú, pausa, configuración y combate reanudable |
| U6 | Unity | Combate animado como en la web, panel de depuración y pantalla Datos |
| U7 | Unity | Iconos de Material Symbols en todas las pantallas |
| U8 | Unity | Sistema de arte (/arte, PNG provisionales, galería), animaciones por cuadros y sonido (/sonidos, prueba de sonido) |
| 9 | Unity | Objetos (cartas de Objeto y pasivas), rareza, cofres con elección, tienda, Vet, objeto de los jefes y efectos de eventos con bloques |

Desde U7 la versión de Unity hace todo lo de la de Phaser. La de Phaser queda congelada (GitHub Pages publica la etiqueta `phaser-final`); lo nuevo se hace en Unity.

## Hitos pendientes
- **Hito 10:** desbloqueos (Paloma, Hormiga, Abeja), muerte por descuido y deuda.
- **Hito 11:** tutorial en la Tienda de Mascotas.
- **Hito 12:** build de Android desde Unity (antes con Capacitor). Necesita instalar el módulo de Android en Unity Hub.
- **Hito 13: balance del juego.** Con la Tienda, el Vet y los objetos ya hechos, simular muchas expediciones con un jugador automático (las tres mascotas iniciales; bien cuidadas, sin condiciones y descuidadas) y ajustar /data hasta una dificultad objetivo que hay que definir (por ejemplo, qué % de expediciones debería completar un jugador normal). Punto de partida, simulación del 17/12/2026:
  - Expediciones completadas: 0–4 % (bien cuidada) y 0 % (sin condiciones o descuidada). La causa principal es el desgaste: no hay curación entre combates salvo algunos eventos, y la Hormiga obrera es la que más vida quita por el camino.
  - Abeja reina (30 de vida, con veneno): se gana atacándola directo (Perro 76 %, Hámster 67 %); matar primero a las abejas pierde casi siempre.
  - El Gato (30 de vida) pierde casi siempre contra los dos jefes (Abeja reina 3 %, Mapache 13 %).

## Preguntas abiertas
### Combate
3. ¿Hay más tipos de carta además de Ataque, Magia y Objeto (por ejemplo, Defensa)?
4. ¿Qué son exactamente las "cartas de objeto" y cómo funcionan sus sinergias?
5. ¿Qué es el "presupuesto" del script de valor y cómo se calcula el valor de una carta u objeto?
6. Mascotas Hormiga y Abeja: sus mazos (8 y 10 cartas) no cumplen las 15 cartas, y varias cartas de la hormiga no comparten categoría con ella. ¿Cómo quedan? Se desbloquean en el hito 10.

### Mascota y cuidado
7. Si la Salud llega a 0 fuera de una expedición, ¿es eso la muerte por descuido? ¿Cuánto tiempo real tarda en pasar?
8. ¿Cuáles son las penalizaciones para revivirla y cómo funciona la deuda?

### Rutas y economía
10. ¿Cómo se llaman las rutas 2, 3 y 4 y qué las distingue?
12. Los objetos que llevas a una expedición se pierden si te derrotan: ¿también los que ya tenías antes de entrar, o solo los conseguidos en esa expedición?

