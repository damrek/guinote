# Guiñote · Mesa aragonesa

Juego completo de **guiñote** para un jugador humano contra tres inteligencias artificiales.
Está hecho con **HTML5, CSS3 y JavaScript vanilla**, sin frameworks, sin dependencias externas
y sin necesidad de compilar ni de levantar un servidor.

La mesa local se abre sin instalar nada. Si quieres jugar **online con amigos**, hay un servidor
opcional en `server.js` (`npm start`); el juego local sigue funcionando igual.

## Cómo jugar

Abre **`index.html`** directamente en un navegador moderno (Chrome, Firefox, Edge o Safari).

- Haz clic en una carta legal de tu mano para jugarla.
- Las cartas atenuadas no son legales en ese momento; al pulsarlas se explica el motivo.
- La IA juega sola, con una pequeña pausa entre cartas.
- Al terminar una mano, el resultado aparece durante 5 segundos y después se reparte la siguiente.
- La partida se gana al reunir **5 piedras** (manos ganadas).
- La partida se guarda en el navegador: si recargas o cierras la pestaña, vuelves a la mesa
  donde lo dejaste.

## Jugar online

Necesita Node.js y una sola dependencia (`ws`, solo para el servidor):

```bash
npm install   # una vez
npm start     # http://localhost:8787
```

1. Abre el juego desde el servidor y pulsa **Online**.
2. **Crear sala**: te da un código de cinco letras y un enlace (`/?sala=ABC12`).
3. Comparte el enlace o el código. Quien entre elige asiento y equipo.
4. **Estoy listo** avisa a la mesa; **Empezar la partida** es cosa del anfitrión, que también
   puede expulsar a alguien. Hay un chat rápido para la espera.
5. Los asientos que queden libres los juega la IA, así que se puede empezar con dos personas
   y completar la mesa sola.

Reglas del modo online:

- **El servidor reparte y decide.** Tu navegador solo recibe tu mano: las cartas ajenas y el
  mazo oculto no salen del servidor (solo su número de cartas).
- **Reconexión**: si recargas o se cae la conexión, vuelves a tu asiento con tu mano y tu
  token, mientras la IA te cubre. El asiento se guarda en el navegador por código de sala.
- **En red local**: por defecto el servidor escucha en toda la red (`HOST=0.0.0.0`); abre
  `http://TU-IP-LAN:8787` desde el móvil u otro ordenador. Con `HOST=127.0.0.1` solo acepta
  conexiones de esa máquina. El puerto se cambia con `PORT=3000 npm start`.
- En online no se puede repetir la mano ni reiniciar el marcador a mano: eso lo lleva el
  servidor y solo el anfitrión puede empezar otra partida.

## Controles

| Botón | Acción |
|---|---|
| **Nueva partida** | Empieza una partida nueva. Pide confirmación si hay una en curso. |
| **Nombre del asiento** | Pulsa el nombre de cualquier jugador en la mesa para cambiarlo. Se guarda en este navegador; «Restaurar los nombres originales», en las opciones, devuelve Tú, Bruno, Nuria y Carla. |
| **Nueva mano** | Reparte otra mano. Si la mano está a medias, pide confirmación y no puntúa. Está en el panel de la partida. |
| **Repetir mano** | Vuelve a repartir las mismas cartas de la mano actual (misma semilla) sin tocar el tanteo. Está en el panel de la partida. |
| **Triunfo a la izquierda / derecha** | Chip junto a tu nombre que cambia de lado el palo de triunfo en la mano. La preferencia se recuerda entre sesiones. |
| **Cantar 40 / Cantar 20** | Solo en la variante clásica: declara el cante mientras tengas As y Tres (40) o Rey y Caballo (20) de triunfo. |
| **Reiniciar** | Pone el marcador a 0–0 y reparte una mano nueva. Está en el panel de la partida. |
| **Reglas** | Abre el reglamento de la mesa y las variantes elegidas. |
| **Panel (▤)** | Abre el panel lateral con el triunfo, el tanteo, la semilla, el bazo y el registro. Se cierra con la ×, con Escape o tocando fuera. |
| **Opciones (⚙)** | Abre los ajustes de accesibilidad: tamaño del texto, tamaño de los naipes, animaciones (interruptor y velocidad), semilla de la partida y nombres de la mesa. |

## Accesibilidad

El botón de opciones de la barra superior abre un diálogo con cuatro tamaños de texto
(pequeña, normal, grande y muy grande), tres tamaños de naipe, el interruptor de animaciones
y cuatro velocidades (lenta, normal, rápida y muy rápida). Añade además la variante de la
mesa, la dificultad de la IA, la semilla y un interruptor de sonido. Los ajustes se aplican
al momento y se guardan en el navegador (`localStorage`); si el almacenamiento no está
disponible, duran lo que la pestaña. El chip de orden de los triunfos de la mano también se
recuerda entre sesiones. El tamaño de texto escala la tipografía y los controles sin cambiar la
mesa; el de naipes se controla aparte. La velocidad acelera o frena las animaciones y el
ritmo de la IA, pero no la cuenta atrás de la siguiente mano.

El diálogo también permite fijar la **semilla de la partida**: con un número se repite el
mismo reparto en cada mano (útil para depurar o para volver a jugar una mano difícil);
vacía, la semilla se sortea en cada partida nueva. La semilla activa se muestra en el panel
«La mesa».

Los **nombres de la mesa** se cambian pulsando el nombre de cualquier asiento: el texto se
convierte en un campo, se confirma con Intro o al salir del campo y se cancela con Escape.
Se guardan en el navegador (`guinote.names`) y sobreviven a la recarga; la inicial del avatar
y la pareja del asiento humano se actualizan con el nombre.

## Reglas implementadas

Se sigue el guiñote aragonés de dos fases:

- **Baraja:** 40 cartas (oros, copas, espadas y bastos), 6 por jugador y 16 en el mazo,
  incluida la carta de triunfo descubierta, que se roba la última.
- **Valores y fuerza:** As (11), Tres (10), Rey (4), Caballo (3), Sota (2); después 7, 6, 5, 4, 2.
  Fuerza: As, Tres, Rey, Caballo, Sota, 7, 6, 5, 4, 2.
- **Fase libre:** mientras quedan cartas en el mazo se puede jugar cualquier carta.
- **Arrastre:** cuando el mazo se agota, es obligatorio asistir al palo de salida y montar si se
  puede superar la baza. Si no se tiene el palo, hay que fallar con triunfo cuando se puede
  superar; si ya hay un triunfo en la mesa, hay que pisarlo (superarlo). Si la pareja va ganando,
  solo se está obligado a asistir; no hay que montar ni fallar.
- **Bazas:** gana la carta más alta del palo de salida, salvo que haya triunfo, en cuyo caso gana
  el triunfo más alto. El ganador roba primero y sale en la baza siguiente.
- **Puntuación:** puntos de las cartas ganadas + 10 de la última baza. Cada mano suma 130 puntos.
  Gana la mano quien más puntos tiene; un empate a 65 se decide por la última baza.
- **Tanteo:** cada mano ganada vale una piedra; la partida termina a 5 piedras.
- **Reparto:** el repartidor rota cada mano y sale el jugador situado a su derecha.

### Variantes documentadas

Para que el tanteo sea exactamente el pedido (120 + 10), esta mesa **no usa cantes de 20/40**
ni el cambio del siete de triunfo. La jerarquía y los valores son los indicados en el enunciado
(**Caballo 3 / Sota 2**); en algunos reglamentos competitivos aragoneses esas dos figuras
intercambian su orden. La variante queda explicada también dentro del juego, en **Reglas**.

### Variante clásica (opcional)

En **Opciones → Variante de la mesa** se puede elegir la mesa clásica, que añade:

- **cantes**: 40 con As y Tres de triunfo, 20 con Rey y Caballo. El humano los declara con el
  chip **Cantar 40** o **Cantar 20** que aparece sobre su mano mientras conserve la pareja; si
  juega una de las dos cartas sin cantar, el cante se pierde. La IA canta sola al jugar la
  primera carta. Los puntos suman a la pareja del que canta.
- **cambio del siete de triunfo**: quien lo recibe en el reparto lo cambia automáticamente por
  la carta descubierta, que pasa a su mano y deja el siete a la vista.

En esa variante una mano puede pasar de 130 puntos. El cambio se aplica al empezar una
partida nueva.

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
jugado la IA y por qué. Flota sobre el tapete y no tapa la baza ni tu mano. Usa exactamente el
mismo ranking heurístico, sin ruido, y solo explica hechos de la mesa: quién gana la baza con
cada carta, cuántos puntos había y si la pareja iba ganando. No destripa tu mano ni la de nadie.

## Estructura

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

## Créditos

Los naipes son recortes de la [Baraja española completa](https://commons.wikimedia.org/wiki/File:Baraja_espa%C3%B1ola_completa.png)
de **Basquetteur** (Wikimedia Commons), publicada bajo
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Las imágenes de
`assets/cards/` son obra derivada y se distribuyen con la misma licencia.

Se usan scripts clásicos (no módulos ES) para que `index.html` funcione también abierto
directamente desde el sistema de archivos, sin servidor.

## Validación

Con Node.js instalado, desde la carpeta del proyecto:

```bash
npm test
```

El script comprueba, entre otras cosas:

- que la baraja tiene 40 cartas únicas y suma 120 puntos;
- que el reparto deja 6 cartas por jugador y 16 en el mazo;
- que todas las bazas y manos usan las 40 cartas;
- que cada mano suma exactamente 130 puntos;
- que la IA solo elige cartas legales;
- que el cante del humano es manual, que la IA canta sola y que un cante no puntúa dos veces;
- que el orden de la mano pone el triunfo a la izquierda o a la derecha;
- que la partida termina y se puede empezar otra;
- casos concretos de asistir, montar, fallar y de pareja que va ganando.

Las comprobaciones visuales se hicieron en Chrome con ventanas de escritorio, tableta y móvil.

Para el modo online hay una batería aparte:

```bash
npm install          # una vez: instala `ws`
npm run test:server
```

Comprueba que cada asiento recibe solo su mano (ninguna carta ajena aparece en el mensaje),
que el marcador y los equipos se giran al asiento que mira, que la IA cubre los asientos
vacíos, que una mano entera suma 130 puntos, que la reconexión con token devuelve asiento y
mano, que el anfitrión expulsa y que el WebSocket real reparte estados a dos clientes.
