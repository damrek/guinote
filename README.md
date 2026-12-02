# Guiñote · mesa aragonesa

Juego completo de **guiñote** para una persona contra tres inteligencias artificiales.
**HTML5, CSS3 y JavaScript vanilla**: sin frameworks, sin build y sin dependencias para jugar en
local. El modo online con amigos usa un servidor opcional.

<p align="center">
  <img src="assets/screenshots/mesa.jpg" alt="Una baza en curso con el panel del entrenador">
</p>

<p align="center"><em>Una baza en curso, con el entrenador explicando la jugada.</em></p>

## Empezar

| Quiero… | Cómo |
|---|---|
| Jugar en local | Abre **`index.html`** en un navegador moderno (Chrome, Firefox, Edge o Safari). |
| Jugar online | `npm install` y `npm start` → http://localhost:8787. Ver [Jugar online](docs/manual.md#jugar-online). |
| Comprobar el motor | `npm test` |
| Comprobar el servidor | `npm run test:server` |

## Cómo jugar

- Haz clic en una carta legal de tu mano; las atenuadas no lo son y al pulsarlas explican el
  motivo.
- La IA juega sola y, al terminar una mano, el resultado se ve 5 segundos y se reparte la
  siguiente.
- Gana quien reúne las **piedras** acordadas (5 por defecto, mínimo 3; se ajustan en
  **Opciones → Partida** y se aplican al empezar una partida nueva).
- La partida se guarda en el navegador: si recargas, vuelves a la mesa donde lo dejaste.

## Capturas

| Reglamento | Panel de la mesa | Sala de espera |
|---|---|---|
| ![Reglamento dentro del juego](assets/screenshots/reglas.jpg) | ![Panel: triunfo, tanteo, semilla y registro](assets/screenshots/panel.jpg) | ![Sala de espera para jugar online](assets/screenshots/online.jpg) |

## Reglas

Guiñote aragonés de dos fases: 40 cartas, 6 por jugador y 16 en el mazo, y cada mano suma 130
puntos (120 de las cartas + 10 de la última baza) y vale una piedra. Con el mazo agotado llega el
**arrastre**: hay que asistir al palo, montar y fallar si se puede.

Valores, fuerza, arrastre, reparto y las dos variantes, en
**[`docs/manual.md`](docs/manual.md#reglas)** — lo mismo que encontrarás dentro del juego en
**Reglas**.

## Jugar online

Con `npm start`, abre el juego desde el servidor, pulsa **Online** y crea una sala: obtienes un
código de cinco letras y un enlace para compartir. Los asientos que queden libres los juega la
IA, y el servidor reparte y decide: tu navegador solo recibe tu mano.

Cómo entrar, asientos, reconexión y red local, en
**[`docs/manual.md`](docs/manual.md#jugar-online)**.

## Inteligencia artificial

La IA usa solo información pública: sus cartas, la carta de triunfo descubierta y quién la robó,
las cartas jugadas, cuántas quedan en cada mano y en el mazo, y los palos de los que un rival se
ha demostrado vacío. Nunca lee las manos ocultas de los demás. Puntúa cada jugada legal por el
valor de la baza, el riesgo de que la superen, el coste del triunfo y la conservación de ases y
treses.

La dificultad (fácil, normal o experto) se elige en **Opciones**. El nivel experto simula varias
veces las cartas no vistas y juega cada candidata hasta el final de la mano para quedarse con la
de mejor media.

Con el **modo aprendiz** activado, el panel «Entrenador» dice tras cada carta qué habría jugado
la IA y por qué, con hechos de la mesa: quién gana la baza con cada carta, cuántos puntos había y
si la pareja iba ganando. La flecha de su cabecera lo pliega a una sola barra y, en pantallas
estrechas, arranca plegado para no tapar la baza.

## Accesibilidad

El botón de opciones (⚙) abre una ventana con barra lateral; en pantallas estrechas la barra se
convierte en un acordeón de una sección a la vez. «Valores por defecto» vive al pie de la barra.

| Ajuste | Opciones |
|---|---|
| **Texto** | pequeña, normal, grande o muy grande |
| **Naipes** | tres tamaños, independientes del texto |
| **Animaciones** | interruptor y cuatro velocidades (lenta, normal, rápida, muy rápida) |
| **Mesa** | variante, piedras para ganar (mínimo 3), dificultad de la IA y semilla de la partida |
| **Sonido** | interruptor |

Los ajustes se aplican al momento y se guardan en el navegador (`localStorage`). La **semilla**
fija el reparto: con un número se repite el mismo reparto en cada mano; vacía, se sortea. Los
**nombres de la mesa** se cambian pulsando el nombre de cualquier asiento, se guardan en el
navegador y sobreviven a la recarga.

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
assets/screenshots/   Capturas usadas en este README
docs/manual.md        Reglas, variantes y modo online
tests/validation.js   Comprobaciones automáticas del motor
tests/server.js       Comprobaciones de salas, filtrado y reconexión
tests/ai-levels.js    Enfrentamiento sembrado entre niveles de la IA
```

Sin módulos ES a propósito: `index.html` debe funcionar también abierto desde el sistema de
archivos, sin servidor.

</details>

## Validación

```bash
npm test              # motor: 80 partidas sembradas IA vs IA
npm run test:server   # salas, filtrado y reconexión (requiere npm install)
npm run bench         # enfrentamiento sembrado experto vs normal
```

`npm test` comprueba la baraja (40 cartas únicas, 120 puntos), el reparto (6 por jugador y 16 en
el mazo), que cada mano use las 40 cartas y sume 130 puntos, que la IA solo elija cartas legales,
los cantes, el fin de partida y los casos de asistir, montar y fallar. `npm run test:server`
comprueba el filtrado por asiento, el giro de equipos, los asientos vacíos, la reconexión con
token, la expulsión y un flujo real por WebSocket.

## Créditos

Los naipes son recortes de la [Baraja española completa](https://commons.wikimedia.org/wiki/File:Baraja_espa%C3%B1ola_completa.png)
de **Basquetteur** (Wikimedia Commons), publicada bajo
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Las imágenes de
`assets/cards/` son obra derivada y se distribuyen con la misma licencia.
