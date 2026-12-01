# Online con sala de espera y nombres en la mesa

Rama `main` · entrega por fases (nombres ya cerrados; el online es esta fase) ·
pruebas: `npm test` (motor), `npm run test:server` (servidor), y comprobación en
Chrome real con dos pestañas.

## Specs

- **S1** «quiero poder cambiar los nombres de los participantes en la mesa».
  Cumplido en la fase 1: los cuatro asientos se renombran pulsando su nombre.
- **S2** «también que se pudiera jugar online con amigos (creando una sala de
  espera)». Debe existir una sala de espera antes de repartir y una partida en
  red con amigos.
- **S3** Nombres: se pueden renombrar «Los cuatro asientos», se editan «En la
  mesa, clic sobre el nombre» y «Sí, recordarlos entre sesiones».
- **S4** Online: «Servidor propio autoritativo» como arquitectura.
- **S5** Online: entrada a la sala «Enlace con el código dentro».
- **S6** Online: «Los asientos vacíos los cubre la IA».
- **S7** Online: si alguien se cae, «Reconectar y recuperar su mano».
- **S8** Sala de espera: «Elegir asiento y equipo», «Ver quién está listo»,
  «Chat rápido de la mesa» y «El anfitrión puede expulsar y arrancar».
- **S9** «Una dependencia de servidor» (`ws`) es aceptable; nada de CDN.
- **S10** Se juega «Internet, con amigos a distancia» y «Solo LAN o casa».
- **S11** El juego local sigue funcionando abriendo `index.html` en `file://`,
  sin servidor.
- **S12** Higiene: `.openchamber/` y `.atl/` ignorados; borrar las capturas
  residuales de `.openchamber/screenshots`.

## Reglas de la fase online

- El servidor es la única autoridad: reparte, valida y decide. El cliente nunca
  recibe cartas que no sean suyas (ni la mano ajena ni el mazo oculto).
- Cada cliente recibe el estado **girado a su asiento**: su asiento es el 0
  (abajo), su pareja el 2 y su equipo el 0, igual que el modo local. Así el
  dibujo no necesita saber quién mira.
- Un asiento sin humano conectado lo juega la IA; al reconectar, el humano
  recupera su mano y su token.
- Si se pierde la conexión, no se pierde la partida: el token vive en el
  navegador y la sala lo acepta de nuevo.

## Tasks

| ID | Specs | Qué | Ruta | Estado |
|---|---|---|---|---|
| T1 | S1, S3 | Nombres editables de los asientos | inline | hecho `e00d7e8` |
| T2 | S12 | `.gitignore` y limpieza de capturas | inline | hecho `1301c01` |
| T3 | S4, S7 | `Game.fromView` + `hydrate` compartido con el guardado | inline | hecho `80ebced` |
| T4 | S4, S6, S7, S9 | `server.js`: salas, tokens, autoridad, IA de relleno, vista filtrada | inline | hecho `f506736` |
| T5 | S4, S6, S7, S8 | `tests/server.js`: sala, filtrado, jugadas, reconexión, expulsión | inline | hecho `f506736` · 144 comprobaciones |
| T6 | S2, S5, S8, S10 | Lobby y transporte del cliente (`js/net.js`, `js/lobby.js`) | inline | hecho `d383e79` |
| T7 | S4, S11 | `ui.js`: modo online sin romper el local | inline | hecho `d383e79` |
| T8 | S10, S11 | Verificación: dos navegadores reales y `file://` intacto | inline | hecho (L8) |

## Log

- **L1** (2026-12-01, verbatim) «quiero poder cambiar los nombres de los
  participantes en la mesa y también que se pudiera jugar online con amigos
  (creando una sala de espera), antes de hacer cambios hazme todas las preguntas
  que veas necesarias. Importante: borra las capturas residuales dentro de
  .openchamber/screenshots»
- **L2** Respuestas del formulario: nombres → los cuatro asientos, clic en la
  mesa, recordar entre sesiones; online → servidor propio autoritativo, enlace
  con el código, asientos vacíos los cubre la IA, reconectar y recuperar la
  mano, sala con asientos/equipo + listo + chat + expulsar y arrancar, una
  dependencia de servidor, internet y LAN, `.openchamber/` y `.atl/` ignoradas,
  entrega por fases.
- **L3** (2026-12-01, verbatim) «commitea y continua».
- **L4** Fase 1 cerrada: `G.Names` en `game.js`, editor en línea en la mesa,
  `guinote.names` aparte del guardado `v:1`, escape de HTML y la bandera
  `settled` que evita guardar al cancelar con Escape (bug visto en Chrome).
  Commits `1301c01` y `e00d7e8`.
- **L5** Fase online: el cliente reconstruye un `Game` real desde una vista
  parcial (`Game.fromView`), así `Rules.legalInfo`, `availableCantes` y los
  getters (`stockRemaining`, `arrastre`, `currentTrickNumber`) siguen valiendo
  sin duplicar lógica en el navegador. `fromState` y `fromView` comparten
  `Game.hydrate`; la partida guardada sigue recuperándose («Partida
  recuperada») igual que antes.
- **L6** Servidor: `server.js` (HTTP estático + WS en `/ws`), `server/engine.js`
  (los seis módulos del navegador dentro de `vm`), `server/rooms.js` (salas,
  token de reconexión, IA de relleno, chat, expulsión) y `server/view.js`
  (giro de ids/equipos al asiento que mira, sin manos ajenas). `ws` es la única
  dependencia y solo la usa el servidor. `npm run test:server` → 144
  comprobaciones, cuatro pasadas seguidas sin fallos.
- **L7** Dos bugs vistos en Chrome: (a) `Room.send` mandaba objetos por `ws` y la
  excepción se perdía en el `catch`, así que el anfitrión no veía entrar a nadie;
  se arregla con un adaptador que serializa. (b) el lobby desactivaba sus
  botones al abrirse porque interpretaba «aún sin conexión» como «sin servidor»;
  ahora pregunta a `Net.canConnect()`.
- **L8** Verificación real con dos pestañas de Chrome (CDP): A crea sala,
  B entra por `/?sala=CODIGO`, A ve a B y el chat, B marca «listo», A arranca,
  los dos ven su mano y los nombres de la sala (Ana/Beto/Nuria/Carla), A juega
  una carta y B ve la baza, B recarga y recupera su mano, A sale y vuelve a la
  mesa local. En la vista de A, las manos ajenas viajan como `handCount` (6)
  sin cartas. `file://` sigue abriendo la mesa local y el guardado local se
  recupera tras recargar.
