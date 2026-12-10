// Planos seriados para imprimir en 3D — Pez Lab
// La app manda todas las piezas acomodadas en una cuadrícula (piezas.svg) y lo que se les quita:
// ranuras y hoyos para la varilla (quitar.svg). Aquí solo se les da el grosor del material.
grosor = 2;       // [0.6:0.2:6]
module piezas() import("piezas.svg");
module quitar() import("quitar.svg");
linear_extrude(grosor) difference() { piezas(); quitar(); }
