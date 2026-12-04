# Manual · reglas, variantes y modo online

Detalle de la mesa: el reglamento que aplica el juego, las dos variantes y cómo se juega online.
El [README](../README.md) tiene el arranque rápido y el mapa de archivos.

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
| **Reparto** | Reparte quien ganó la última baza y sale el jugador situado a su derecha; en la primera mano sale el humano. |

**Arrastre.** Cuando el mazo se agota, es obligatorio asistir al palo de salida y montar si se
puede superar la baza. Sin el palo, hay que fallar con triunfo cuando se puede superar y pisar el
triunfo que ya esté en la mesa. Si la pareja va ganando, solo se está obligado a asistir.

### Variantes

**Mesa (por defecto).** Para que cada mano sume exactamente 120 + 10, esta mesa no usa cantes de
20/40 ni el cambio del siete de triunfo. La jerarquía es **Caballo 3 / Sota 2**; en algunos
reglamentos competitivos aragoneses esas dos figuras intercambian su orden.

**Clásica (opcional).** Se elige en **Opciones → Variante de la mesa** y se aplica al empezar una
partida nueva. Añade:

- **Cantes**: **40** con Rey y Sota de triunfo; **20** con Rey y Sota de cada palo no triunfal
  (hasta tres). Solo canta la pareja que acaba de ganar una baza, después de robar y antes de jugar
  la siguiente carta; **un cante por baza**. El humano decide con el chip **Cantar 40** o
  **Cantar 20 en oros/copas/espadas/bastos**, o **Pasar**; la IA canta sola (40 primero) y la
  compañera canta si el humano pasa. Si no se canta en su ventana, se pierde.
- **Cambio del siete de triunfo**: tras ganar una baza y **antes de robar**, la pareja que tiene el
  siete de triunfo puede cambiarlo por la carta descubierta si es de valor (As, Tres, Rey, Caballo
  o Sota). El siete pasa a carta descubierta. Es opcional: chip **Cambiar el siete**.

En esa variante una mano suma 130 puntos más los cantes, hasta 100 de cantes (40 + 3×20). El
reglamento completo, con la variante elegida, está también dentro del juego en **Reglas**.

## Jugar online

Con el servidor levantado, abre el juego desde el servidor y pulsa **Online**:

1. **Crear sala** te da un código de cinco letras y un enlace (`/?sala=ABC12`). Antes eliges a
   cuántas piedras se juega y la variante de la mesa; el anfitrión puede cambiar las piedras
   mientras la partida no haya empezado.
2. Comparte el enlace o el código: quien entre elige asiento y equipo y marca **Estoy listo**.
   **Empezar la partida** es cosa del anfitrión, que también puede expulsar a alguien. Hay un
   chat rápido para la espera.
3. Los asientos libres los juega la IA, así que se puede empezar con dos personas.

En el modo online:

- **El servidor reparte y decide**: tu navegador solo recibe tu mano, nunca las cartas ajenas ni
  el mazo oculto.
- Si recargas o se cae la conexión, vuelves a tu asiento con tu mano mientras la IA te cubre.
- Si te toca y no juegas en **45 segundos**, la mesa te avisa con una cuenta atrás y la IA juega
  por ti hasta que vuelvas o hagas una jugada. El servidor manda un *ping* periódico, así que una
  conexión muerta no bloquea a los demás.
- En red local el servidor escucha en toda la red: abre `http://TU-IP-LAN:8787` desde el móvil u
  otro ordenador. Con `HOST=127.0.0.1` solo acepta esa máquina; el puerto se cambia con
  `PORT=3000 npm start`.
