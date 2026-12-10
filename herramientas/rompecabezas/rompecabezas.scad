// Rompecabezas a colores — Pez Lab
// La app manda: cortes.svg (los cortes entre piezas, con su holgura) y color0.svg, color1.svg…
// (las zonas de cada color de la imagen). El fondo es del color que más ocupa y lleva todo el grosor;
// los demás colores van en las capas de arriba. Cada color sale como una pieza aparte para el AMS.

/* [Medidas] */
ancho = 200;      // mm
alto = 150;       // mm
base = 3;         // [1.6:0.2:6] grosor debajo de la imagen
capa = 0.6;       // [0.4:0.2:1.2] la imagen (3 capas de 0.2 mm)
colores = 0;      // cuántos colores hay además del fondo
relieve = 0;      // 1 = un solo color: la imagen sale en relieve encima, no incrustada
/* [Pieza que se dibuja] */
parte = "base";   // [base, color, charola]
indice = 0;       // qué color (con parte = "color")
/* [Charola] */
pared = 2.4;
piso = 1.2;
holgura_charola = 0.6;

module cortes2d() import("cortes.svg");
module cortado() difference() { square([ancho, alto]); cortes2d(); }
module zona(k) import(str("color", k, ".svg"));
// Cada zona sin lo que ya ocupan los colores anteriores (para que no se encimen).
module zona_sola(k) difference() { zona(k); if (k > 0) for (j = [0:k - 1]) zona(j); }

if (parte == "base") difference() {
  linear_extrude(base + (relieve ? 0 : capa)) cortado();
  if (colores > 0 && relieve == 0) translate([0, 0, base]) linear_extrude(capa + 1) for (k = [0:colores - 1]) zona(k);
}
if (parte == "color") translate([0, 0, base]) linear_extrude(capa) intersection() { cortado(); zona_sola(indice); }
if (parte == "charola") {
  h = holgura_charola;
  difference() {
    translate([-pared - h, -pared - h, 0]) cube([ancho + 2 * (pared + h), alto + 2 * (pared + h), piso + base]);
    translate([-h, -h, piso]) cube([ancho + 2 * h, alto + 2 * h, base + 1]);
  }
}
