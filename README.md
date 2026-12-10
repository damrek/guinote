# Guiñote · mesa aragonesa

Juego completo de **guiñote** para una persona contra tres inteligencias artificiales.
**HTML5, CSS3 y TypeScript** compilado con `tsc`: sin frameworks, sin bundler y sin
dependencias en el navegador. El modo online con amigos usa un servidor opcional.

<p align="center">
  <img src="assets/screenshots/mesa.jpg" alt="Una baza en curso con el panel del entrenador">
</p>

<p align="center"><em>Una baza en curso, con el entrenador explicando la jugada.</em></p>

## Empezar

| Quiero… | Cómo |
|---|---|
| Jugar en local | `npm install` y `npm run build`, luego abre **`index.html`** en un navegador moderno (Chrome, Firefox, Edge o Safari). |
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

| Reglamento                                                    | Panel de la mesa                                                            | Sala de espera                                                     |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------ |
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
**[`docs/manual.md`](docs/manual.md#jugar-online)**. Para publicarlo en internet, con Docker,
proxy inverso, TLS y límites de uso: **[`docs/deploy.md`](docs/deploy.md)**.

## Inteligencia artificial

Tres jugadores automáticos que solo usan información pública —sus cartas, el triunfo descubierto,
las cartas jugadas, las cuentas del mazo y los palos de los que un rival se ha demostrado vacío—,
con tres niveles de dificultad y un entrenador que explica cada jugada.

Cómo decide, cómo simula el nivel experto y qué explica el aprendiz, en
**[`docs/ia.md`](docs/ia.md)**.

## Estructura

<details>
<summary>Mapa de archivos</summary>

```
index.html            Estructura, símbolos SVG y carga de módulos
css/base.css          Tokens, barra superior y botones
css/layout.css        Estructura de la página alrededor de la mesa
css/table.css         Mesa, asientos, baza, mazo, mano y naipes
css/panels.css        Panel lateral: triunfo, marcador, historial y registro
css/overlays.css      Entrenador flotante, diálogos, resultado y sala
css/responsive.css    Puntos de ruptura (se carga al final)
src/engine/cards.ts   Baraja, cartas y jugadores
src/engine/scoring.ts Valores, puntos de baza y resolución de la mano
src/engine/rules.ts   Legalidad: fase libre, asistir, montar y fallar
src/engine/ai.ts      Decisión de los tres jugadores automáticos
src/engine/game.ts    Estado de la partida, reparto, robos y tanteo
src/engine/match-runner.ts  Fase actual compartida: paso humano o automático
src/engine/coach.ts   Modo aprendiz: qué habría jugado el entrenador
src/shared/dom.ts     Helpers de interfaz compartidos (escape, byId)
src/ui/card-art.ts    HTML de naipes, palos y piedras del marcador
src/ui/sheet.ts       Ventanas con carril lateral (reglas, opciones, sala)
src/ui/options.ts     Preferencias guardadas: lectura, guardado y aplicación
src/ui/renderer.ts    Clase base del dibujo de la mesa
src/ui/renderer-table.ts     Asientos, mano, baza, mazo y marcador
src/ui/renderer-panels.ts    Panel lateral, historial, registro y entrenador
src/ui/renderer-overlays.ts  Diálogos, pantalla de resultado y avisos
src/ui/sound.ts       Sonidos sintetizados con WebAudio
src/ui/ui.ts          Eventos, turnos, pausas y flujo de partida
src/net/net.ts        Transporte WebSocket del modo online
src/net/lobby.ts      Sala de espera: asientos, listo, chat y enlaces
server.ts             Servidor HTTP estático y WebSocket de las salas
server/rooms.ts       Salas, asientos, reconexión y partida autoritativa
server/view.ts        Vista de la partida girada a un asiento (sin manos ajenas)
tools/load-engine.ts  Carga el motor compilado dentro de Node (dist/src/engine)
tsconfig.json          Opciones del compilador: estricto, emit a dist/
.oxlintrc.json         Reglas del linter y globals permitidos en cada capa
assets/cards/         Recortes PNG de los 40 naipes y el reverso
assets/screenshots/   Capturas usadas en este README
docs/manual.md        Reglas, variantes y modo online
docs/ia.md            Cómo juega la IA y qué explica el entrenador
docs/deploy.md        Publicar el modo online: Docker, proxy, TLS y límites
Dockerfile            Imagen de producción del servidor online
tests/validation.ts   Comprobaciones automáticas del motor
tests/server.ts       Comprobaciones de salas, filtrado y reconexión
tests/ui.ts           Humo de la interfaz en Chrome headless
tests/ai-levels.ts    Enfrentamiento sembrado entre niveles de la IA
```

Sin módulos ES a propósito: `index.html` carga los scripts clásicos compilados en `dist/` y
funciona también abierto desde el sistema de archivos, sin servidor (tras `npm run build`).

</details>

## Validación

```bash
npm run build         # tsc compila el juego a dist/
npm run fmt           # oxfmt formatea el código (CI comprueba fmt:check)
npm run lint          # oxlint: globals sin declarar y errores reales (no formatea)
npm test              # maquetación y motor: 80 partidas sembradas IA vs IA
npm run test:server   # salas, filtrado, reconexión, AFK, latido y entrega estática
npm run test:ui       # interfaz real en Chrome headless, incluido el flujo online
npm run bench         # experto vs normal; falla si el experto baja del 85 %
```

GitHub Actions ejecuta esas mismas comprobaciones (formato, lint, build, motor, servidor, interfaz y
bench) en cada push a `main` y en cada pull request, con Node 22 y 24; un trabajo aparte construye
la imagen Docker y comprueba que arranca y sirve la página.

`npm run lint` necesita `npm install` (oxlint es solo de desarrollo) y no formatea: sus reglas de
corrección más `eqeqeq`, `no-var`, `prefer-const` y variables sin usar. Cada carpeta declara sus
globals, así que `document` o `localStorage` dentro de `src/engine/` son un error: el motor también
corre en Node y debe seguir sin DOM.

`npm test` comprueba la baraja (40 cartas únicas, 120 puntos), el reparto (6 por jugador y 16 en
el mazo), que cada mano use las 40 cartas y sume 130 puntos, que la IA solo elija cartas legales,
los cantes, el fin de partida y los casos de asistir, montar y fallar. `npm run test:server`
comprueba el filtrado por asiento, el giro de equipos, los asientos vacíos, la reconexión con
token, la expulsión, el relevo por inactividad (45 s), el latido de las conexiones muertas, un
flujo real por WebSocket y la entrega estática (validadores y `304`, gzip, caché del arte, `HEAD`,
CSP y cabeceras de seguridad). `npm run test:ui` arranca la mesa en Chrome headless con un perfil
desechable: seis cartas accesibles, el diálogo de opciones, el retorno del foco, la persistencia
al recargar, una consola sin errores y el flujo online completo (crear sala, un segundo humano
que entra, ambos juegan y la recarga recupera el asiento).

## Créditos

Los naipes son recortes de la [Baraja española completa](https://commons.wikimedia.org/wiki/File:Baraja_espa%C3%B1ola_completa.png)
de **Basquetteur** (Wikimedia Commons), publicada bajo
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Las imágenes de
`assets/cards/` son obra derivada y se distribuyen con la misma licencia.

El código es [MIT](LICENSE); esa licencia cubre el software, no los naipes, que mantienen su
CC BY-SA 3.0 (la excepción queda anotada en `LICENSE` y en `assets/cards/README.md`).
