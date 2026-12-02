# Guiñote · mesa aragonesa

Juego completo de **guiñote** para una persona contra tres inteligencias artificiales.
**HTML5, CSS3 y JavaScript vanilla**: sin frameworks, sin build y sin dependencias en local.
La mesa local se abre sin instalar nada; el modo online con amigos necesita un servidor
opcional.

## Empezar

| Quiero… | Cómo |
|---|---|
| Jugar en local | Abre **`index.html`** en un navegador moderno (Chrome, Firefox, Edge o Safari). |
| Jugar online | `npm install` (una vez) y `npm start` → http://localhost:8787. Ver [Jugar online](#jugar-online). |
| Comprobar el motor | `npm test` |
| Comprobar el servidor | `npm install && npm run test:server` |

## Cómo jugar

- Haz clic en una carta legal de tu mano para jugarla.
- Las cartas atenuadas no son legales en ese momento; al pulsarlas se explica el motivo.
- La IA juega sola, con una pequeña pausa entre cartas.
- Al terminar una mano, el resultado aparece durante 5 segundos y después se reparte la
  siguiente.
- La partida se gana al reunir las **piedras** acordadas (5 por defecto, mínimo 3; se ajustan en
  **Opciones → Partida** y se aplican al empezar una partida nueva).
- La partida se guarda en el navegador: si recargas o cierras la pestaña, vuelves a la mesa
  donde lo dejaste.

## Jugar online

Con el servidor levantado (`npm start`), abre el juego desde el servidor y pulsa **Online**:

1. **Crear sala** te da un código de cinco letras y un enlace (`/?sala=ABC12`). Antes de crearla
   eliges a cuántas **piedras** se juega (mínimo 3); el anfitrión puede cambiarlo en la sala
   mientras la partida no haya empezado.
2. Comparte el enlace o el código. Quien entre elige asiento y equipo.
3. **Estoy listo** avisa a la mesa; **Empezar la partida** es cosa del anfitrión, que también
   puede expulsar a alguien. Hay un chat rápido para la espera.
4. Los asientos que queden libres los juega la IA, así que se puede empezar con dos personas
   y completar la mesa sola.

Reglas del modo online:

- **El servidor reparte y decide.** Tu navegador solo recibe tu mano: las cartas ajenas y el
  mazo oculto no salen del servidor (solo su número de cartas).
- **Reconexión**: si recargas o se cae la conexión, vuelves a tu asiento con tu mano y tu
  token, mientras la IA te cubre. El asiento se guarda en el navegador por código de sala.
- **En red local**: por defecto el servidor escucha en toda la red (`HOST=0.0.0.0`); abre
  `http://TU-IP-LAN:8787` desde el móvil u otro ordenador. Con `HOST=127.0.0.1` solo acepta
  conexiones de esa máquina. El puerto se cambia con `PORT=3000 npm start`.
- No se puede repetir la mano ni reiniciar el marcador a mano: eso lo lleva el servidor y solo
  el anfitrión puede empezar otra partida.

## Controles

| Botón | Acción |
|---|---|
| **Nueva partida** | Empieza una partida nueva. Pide confirmación si hay una en curso. |
| **Nueva mano** | Reparte otra mano desde el panel de la partida. Si la mano está a medias, pide confirmación y no puntúa. |
| **Repetir mano** | Vuelve a repartir las mismas cartas de la mano actual (misma semilla) sin tocar el tanteo. |
| **Reiniciar** | Pone el marcador a 0–0 y reparte una mano nueva. |
| **Triunfo a la izquierda / derecha** | Chip junto a tu nombre que cambia de lado el palo de triunfo en la mano. Se recuerda entre sesiones. |
| **Cantar 40 / Cantar 20** | Solo en la variante clásica: declara el cante con As y Tres (40) o Rey y Caballo (20) de triunfo. |
| **Nombre del asiento** | Pulsa el nombre de cualquier jugador en la mesa para cambiarlo. Se guarda en este navegador; «Restaurar los nombres originales», en las opciones, devuelve Tú, Bruno, Nuria y Carla. |
| **Reglas** | Abre el reglamento en una ventana con barra lateral: La mesa, La baraja, Reparto y triunfo, Fase libre, Arrastre, Puntuación y Partida y variantes. Se cierra con la ×, con Escape o tocando fuera. |
| **Panel (▤)** | Panel lateral con el triunfo, el tanteo, la semilla, el bazo y el registro. Se cierra con la ×, con Escape o tocando fuera. |
| **Opciones (⚙)** | Ventana con barra lateral para el texto, los naipes, la partida, el sonido, el aprendiz, las animaciones y los nombres. Ver [Accesibilidad](#accesibilidad). |

## Reglas

Se sigue el guiñote aragonés de dos fases:

| Concepto | Detalle |
|---|---|
| **Baraja** | 40 cartas (oros, copas, espadas y bastos), 6 por jugador y 16 en el mazo, incluida la carta de triunfo descubierta, que se roba la última. |
| **Valores** | As (11), Tres (10), Rey (4), Caballo (3), Sota (2); después 7, 6, 5, 4, 2. |
| **Fuerza** | As, Tres, Rey, Caballo, Sota, 7, 6, 5, 4, 2. |
| **Fase libre** | Mientras quedan cartas en el mazo se puede jugar cualquier carta. |
| **Bazas** | Gana la carta más alta del palo de salida, salvo que haya triunfo, en cuyo caso gana el triunfo más alto. El ganador roba primero y sale en la baza siguiente. |
| **Puntuación** | Puntos de las cartas ganadas + 10 de la última baza. Cada mano suma 130 puntos; gana la mano quien más puntos tiene y un empate a 65 se decide por la última baza. |
| **Tanteo** | Cada mano ganada vale una piedra; la partida termina al llegar a las piedras acordadas (5 por defecto, mínimo 3). |
| **Reparto** | El repartidor rota cada mano y sale el jugador situado a su derecha. |

**Arrastre.** Cuando el mazo se agota, es obligatorio asistir al palo de salida y montar si se
puede superar la baza. Si no se tiene el palo, hay que fallar con triunfo cuando se puede
superar; si ya hay un triunfo en la mesa, hay que pisarlo (superarlo). Si la pareja va ganando,
solo se está obligado a asistir; no hay que montar ni fallar.

### Variantes

**Mesa (por defecto).** Para que cada mano sume exactamente 120 + 10, esta mesa **no usa cantes
de 20/40** ni el cambio del siete de triunfo. La jerarquía es **Caballo 3 / Sota 2**; en algunos
reglamentos competitivos aragoneses esas dos figuras intercambian su orden.

**Clásica (opcional).** Se elige en **Opciones → Variante de la mesa** y se aplica al empezar
una partida nueva. Añade:

- **Cantes**: 40 con As y Tres de triunfo, 20 con Rey y Caballo. El humano los declara con el
  chip **Cantar 40** o **Cantar 20** que aparece sobre su mano mientras conserve la pareja; si
  juega una de las dos cartas sin cantar, el cante se pierde. La IA canta sola al jugar la
  primera carta. Los puntos suman a la pareja del que canta.
- **Cambio del siete de triunfo**: quien lo recibe en el reparto lo cambia automáticamente por
  la carta descubierta, que pasa a su mano y deja el siete a la vista.

En esa variante una mano puede pasar de 130 puntos. El reglamento completo, con las variantes
elegidas, está también dentro del juego en **Reglas**.

## Inteligencia artificial

Los tres jugadores automáticos usan únicamente información pública:

- sus propias cartas;
- la carta de triunfo descubierta y quién la robó;
- todas las cartas jugadas;
- el número de cartas de cada mano y del mazo;
- los palos de los que un rival ha demostrado estar vacío durante el arrastre.

Nunca leen las manos ocultas de los demás. La IA puntúa cada jugada legal según el valor de la
baza, el riesgo de que la superen, el coste del triunfo, la conveniencia de cargar puntos a la
pareja, la conservación de ases y treses, la memoria de cartas vistas y la fase de la mano.

La dificultad se elige en **Opciones**: fácil, normal o experto. El nivel experto reparte
varias veces las cartas no vistas (respetando tamaños de mano y palos conocidos como vacíos),
juega cada candidata y termina la mano simulada con una política rápida; gana la carta con mejor
media. Sigue sin mirar ninguna mano oculta.

Con el **modo aprendiz** activado, después de cada carta el panel «Entrenador» dice qué habría
jugado la IA y por qué. Flota sobre el tapete y no tapa la baza ni tu mano. Usa el mismo ranking
heurístico, sin ruido, y solo explica hechos de la mesa: quién gana la baza con cada carta,
cuántos puntos había y si la pareja iba ganando. No destripa tu mano ni la de nadie.

## Accesibilidad

El botón de opciones (⚙) abre una ventana con barra lateral: **Texto y naipes**, **Partida**,
**Sonido y aprendiz**, **Animaciones** y **Nombres**; «Valores por defecto» vive al pie de la
barra. En pantallas estrechas la barra se convierte en un acordeón de una sección a la vez.

| Ajuste | Opciones |
|---|---|
| **Texto** | pequeña, normal, grande o muy grande |
| **Naipes** | tres tamaños, independientes del texto |
| **Animaciones** | interruptor y cuatro velocidades (lenta, normal, rápida, muy rápida) |
| **Mesa** | variante, piedras para ganar (mínimo 3), dificultad de la IA y semilla de la partida |
| **Sonido** | interruptor |

Los ajustes se aplican al momento y se guardan en el navegador (`localStorage`); si el
almacenamiento no está disponible, duran lo que la pestaña. El tamaño de texto escala la
tipografía y los controles sin cambiar la mesa; el de naipes se controla aparte. La velocidad
acelera o frena las animaciones y el ritmo de la IA, pero no la cuenta atrás de la siguiente
mano.

La **semilla** fija el reparto: con un número se repite el mismo reparto en cada mano (útil para
depurar o para volver a jugar una mano difícil); vacía, se sortea en cada partida nueva. La
semilla activa se muestra en el panel «La mesa».

Los **nombres de la mesa** se cambian pulsando el nombre de cualquier asiento: el texto se
convierte en un campo, se confirma con Intro o al salir del campo y se cancela con Escape. Se
guardan en el navegador (`guinote.names`) y sobreviven a la recarga; la inicial del avatar y la
pareja del asiento humano se actualizan con el nombre.

## Estructura

<details>
<summary>Mapa de archivos</summary>

```
index.html            Estructura, símbolos SVG y carga de módulos
css/styles.css        Mesa, naipes, paneles, animaciones y diseño adaptable
js/cards.js           Baraja, cartas y jugadores
js/scoring.js         Valores, puntos de baza y resolución de la mano
js/rules.js           Legalidad: fase libre, asistir, montar y fallar
js/ai.js              Decisión de los tres jugadores automáticos
js/game.js            Estado de la partida, reparto, robos y tanteo
js/coach.js           Modo aprendiz: qué habría jugado el entrenador
js/renderer.js        Dibujo de naipes y actualización de la interfaz
js/sound.js           Sonidos sintetizados con WebAudio
js/net.js             Transporte WebSocket del modo online
js/lobby.js           Sala de espera: asientos, listo, chat y enlaces
js/ui.js              Eventos, turnos, pausas, modales y flujo de partida
server.js             Servidor HTTP estático y WebSocket de las salas
server/engine.js      Carga el motor del navegador dentro de Node
server/rooms.js       Salas, asientos, reconexión y partida autoritativa
server/view.js        Vista de la partida girada a un asiento (sin manos ajenas)
assets/cards/         Recortes PNG de los 40 naipes y el reverso
tests/validation.js   Comprobaciones automáticas del motor
tests/server.js       Comprobaciones de salas, filtrado y reconexión
tests/ai-levels.js    Enfrentamiento sembrado entre niveles de la IA
```

Sin módulos ES a propósito: `index.html` debe funcionar también abierto desde el sistema de
archivos, sin servidor.

</details>

## Validación

Con Node.js instalado, desde la carpeta del proyecto:

```bash
npm test              # motor: partidas sembradas IA vs IA
npm run test:server   # salas, filtrado y reconexión (requiere npm install)
npm run bench         # enfrentamiento sembrado experto vs normal
```

`npm test` comprueba que la baraja tiene 40 cartas únicas y suma 120 puntos, que el reparto deja
6 cartas por jugador y 16 en el mazo, que todas las bazas usan las 40 cartas, que cada mano suma
130 puntos, que la IA solo elige cartas legales, que el cante del humano es manual y el de la IA
automático (sin puntuar dos veces), el orden de la mano, el fin de partida y casos concretos de
asistir, montar, fallar y de pareja que va ganando.

`npm run test:server` comprueba que cada asiento recibe solo su mano, que el marcador y los
equipos se giran al asiento que mira, que la IA cubre los asientos vacíos, que una mano entera
suma 130 puntos, que la reconexión con token devuelve asiento y mano, que el anfitrión expulsa y
que el WebSocket real reparte estados a dos clientes.

Las comprobaciones visuales se hicieron en Chrome con ventanas de escritorio, tableta y móvil.

## Créditos

Los naipes son recortes de la [Baraja española completa](https://commons.wikimedia.org/wiki/File:Baraja_espa%C3%B1ola_completa.png)
de **Basquetteur** (Wikimedia Commons), publicada bajo
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Las imágenes de
`assets/cards/` son obra derivada y se distribuyen con la misma licencia.
