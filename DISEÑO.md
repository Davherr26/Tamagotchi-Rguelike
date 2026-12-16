# DISEÑO — Tamagotchi Roguelike

## Concepto
Juego de cuidado de mascota virtual (estilo Tamagotchi) combinado con un roguelike de cartas.
La propia mascota es la que combate; el jugador elige qué cartas usa.

## Bucle de juego
1. **Cuidado**: el jugador atiende a la mascota en tiempo real (comida, higiene, descanso, diversión, salud).
2. **Expedición**: elige una ruta del mapa y la recorre combatiendo con cartas (10–20 minutos según la ruta).
3. **Regreso**: vuelve con objetos y dinero (o con salud baja y pérdidas si fue derrotada) y gasta el dinero en cuidado y desbloqueos.

### Mapa del mundo
- Al principio solo están disponibles:
  - **Tienda de Mascotas**: ubicación donde se desarrolla el tutorial.
  - **El Parque**: la primera ruta.
- Habrá 5 rutas en total. La 5.ª es el **Modo Caos** (la más difícil, enemigos aleatorizados).
- Más adelante: un **modo infinito** que continúa hasta que la expedición se rompe (inspiración: Balatro).

## Mascota

### Estadísticas de cuidado
Hambre, Salud, Concentración, Higiene y Felicidad.
- Bajan poco a poco en **tiempo real** (también con la app cerrada).
- Cada una baja según cómo se juegue y según la criatura.

### Efecto del cuidado en la expedición
| Necesidad descuidada | Efecto al empezar la expedición |
|---|---|
| Hambre | Se reduce una cantidad de la vida máxima |
| Poca higiene | Empieza con un estado negativo aleatorio, con más probabilidad de uno que afecte a la salud |
| Sueño | Pierde parte del maná utilizable |
| Aburrimiento | Las cartas mágicas tienen menos efecto |

### Efecto de la expedición en la mascota
- Trae principalmente **objetos** (para ir mejor equipada en expediciones posteriores) y **dinero**.

### Derrota en expedición (no es permadeath)
- La mascota queda con salud baja.
- Para recuperarla: alimentarla, o pagar a un NPC para que la cure.
- Pierde un porcentaje alto del dinero ganado durante la expedición y **todos** sus objetos.
- Si se queda sin vida durante una expedición, el jugador debe alimentarla o darle medicina.

### Muerte por descuido
- Para revivirla hay que cumplir ciertas penalizaciones.
- El jugador queda endeudado y paga la deuda a plazos (o una penalización similar).

### Desbloqueo de mascotas
- Las mascotas se desbloquean con logros. Ejemplo: **la paloma** es la primera; se desbloquea al vencer 5 palomas en una expedición de El Parque, y con ella se desbloquea la carta **Vuelo**.
- No hay evolución: se puede completar el juego con la mascota base.
- El aspecto se cambia con **skins** compradas en la tienda.

### Animaciones
Cada mascota tendrá varias animaciones: Idle, Modo ataque, Ataque 1, Ataque 2, Herido, Muerto, etc.
El estilo gráfico aún no está decidido (por ahora, gráficos provisionales).

## Combate de cartas

### Reglas base
- **Concentración = maná = energía.** Es la misma estadística de cuidado: se gasta para jugar cartas y dura **toda la expedición** (no se recarga por turno). Se recarga con objetos o eventos aleatorios.
- **Mano de 5 cartas** siempre. Algunos objetos la aumentan y algunos estados la reducen.
- En tu turno puedes jugar **todas las cartas que quieras** mientras te alcance la concentración.
- Las cartas no jugadas al final del turno **se mezclan y pasan a la parte inferior del mazo**.
- Combates contra **1 a 3 enemigos** (o más). En combates avanzados los enemigos pueden **invocar súbditos o ayuda**, por lo que hay que elegir objetivo.
- Los enemigos **no muestran** lo que harán en su turno. Solo se ve la dificultad de cada combate con un icono en el mapa.

### Atributos de combate
- **Salud** y **Vida máxima**.
- **Concentración**: el maná (ver arriba).
- **Daño**: multiplicador que se aplica solo a las cartas de daño.
- **Velocidad**: determina quién empieza el turno.
- **Armadura**.
- Se podrán añadir más.

### Estados alterados
| Estado | Efecto | Tipo |
|---|---|---|
| Envenenado / Quemado / Sangrado | Pierde salud cada turno | Negativo |
| Enfermo | Da un estado negativo aleatorio de salud (asociado a la falta de higiene) | Negativo |
| Debilitado | Reduce el daño | Negativo |
| Mojado | Reduce la velocidad | Negativo |
| Deprimido / Cansado / Confundido | Da un estado negativo aleatorio de concentración (asociado a la falta de sueño o felicidad) | Negativo |
| Herido | Reduce la vida máxima | Negativo |
| Energizado | Aumenta la velocidad | Positivo |
| Saludable | Menor probabilidad de adquirir estados negativos | Positivo |
| Lleno | Aumenta la vida máxima | Positivo |
| Potenciado | Aumento ligero de todos los atributos | Positivo |
| Inspirado | Aumenta la concentración máxima | Positivo |
| Enfurecido | Aumenta el daño, reduce la armadura y pierde salud cada turno | Especial (ni positivo ni negativo) |

### Mazos y cartas
- Cada criatura tiene un **mazo original de unas 15 cartas**, intentando que estén niveladas.
- En una etapa más avanzada, el jugador puede diseñar sus mazos, siempre con cartas **compatibles** con la mascota.
- Las cartas se pueden cambiar por otras compatibles.
- Nuevas cartas se consiguen al desbloquear criaturas, avanzar a rutas más difíciles y conseguir logros.
- Solo mejoran las **cartas de objeto**, mediante sinergias.
- Hay cartas **mágicas** (afectadas por el aburrimiento).

## Recorridos
- El mapa de cada ruta **se ramifica**, con tramos más difíciles pero de mayor recompensa.

## Progresión y economía
- Entre expediciones solo se conservan **objetos y dinero**.
- Única moneda. Sirve para comprar comida y bebidas, desbloquear objetos para que aparezcan en siguientes expediciones, y comprar cartas, objetos, mascotas únicas y skins.

## Guardado
- Solo local.
- Si el jugador sale en mitad de una pelea, se guarda y ocurre algo especial al volver (easter egg), inspirado en Mewgenics.

## Plataforma e idioma
- Web y Android.
- Español, preparado para traducir al inglés.
- Vertical (móvil) y horizontal (PC), con controles táctiles y ratón.

## Preguntas abiertas
### Combate (bloquean el motor de combate)
1. ¿Cuánto dura cada estado alterado (un número de turnos, todo el combate, toda la expedición)? ¿Se acumulan si se aplican dos veces?
2. ¿Qué hace la Armadura: resta un valor fijo a cada golpe, o es un escudo que se gasta?
3. Si la mascota y el enemigo tienen la misma velocidad, ¿quién empieza?
4. ¿Qué tipos de carta hay además de las mágicas y las de objeto (ataque, defensa…)?
5. ¿Qué son exactamente las "cartas de objeto" y cómo funcionan sus sinergias?
6. Si el mazo se queda sin cartas para robar, ¿qué pasa?

### Mascota y cuidado
7. ¿El "aburrimiento" corresponde a la Felicidad? (El "sueño" ya se entiende como Concentración.)
8. Si la Salud llega a 0 fuera de una expedición, ¿es eso la muerte por descuido? ¿Cuánto tiempo real tarda en pasar?
9. ¿Cuáles son las penalizaciones para revivirla y cómo funciona la deuda?
10. ¿Cómo se decide si una carta es compatible con una mascota (por ejemplo, etiquetas como "volador" o "acuático")?

### Rutas y economía
11. ¿Cómo se llaman las rutas 2, 3 y 4 y qué las distingue?
12. ¿Qué porcentaje de dinero se pierde al ser derrotado? (Puede quedar como valor provisional en config.json.)
13. Los objetos que llevas a una expedición se pierden si te derrotan: ¿también los que ya tenías antes de entrar, o solo los conseguidos en esa expedición?
14. ¿Qué tipos de nodo tiene el mapa (combate, élite, evento, tienda, descanso, jefe…)?

### Guardado
15. ¿Qué pasa en el easter egg al salir en mitad de una pelea?
