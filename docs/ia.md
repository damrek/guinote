# Inteligencia artificial

Los tres jugadores automáticos de la mesa. El [README](../README.md) tiene el arranque rápido y
el mapa de archivos.

## Qué sabe

La IA usa solo información pública: sus cartas, la carta de triunfo descubierta y quién la robó,
las cartas jugadas, cuántas quedan en cada mano y en el mazo, y los palos de los que un rival se
ha demostrado vacío. Nunca lee las manos ocultas de los demás.

Puntúa cada jugada legal por el valor de la baza, el riesgo de que la superen, el coste del
triunfo, la conveniencia de cargar puntos a la pareja, la conservación de ases y treses, la
memoria de cartas vistas y la fase de la mano.

## Dificultad

Se elige en **Opciones**: fácil, normal o experto. El nivel experto simula varias veces las
cartas no vistas (respetando tamaños de mano y palos conocidos como vacíos), juega cada candidata
y termina la mano simulada con una política rápida; gana la carta con mejor media. Sigue sin
mirar ninguna mano oculta.

## Modo aprendiz

Con el **modo aprendiz** activado, el panel «Entrenador» dice tras cada carta qué habría jugado
la IA y por qué, con hechos de la mesa: quién gana la baza con cada carta, cuántos puntos había y
si la pareja iba ganando. No destripa tu mano ni la de nadie.

Usa el mismo ranking heurístico, sin ruido, y se pliega con la flecha de su cabecera; en pantallas
estrechas arranca plegado para no tapar la baza.
