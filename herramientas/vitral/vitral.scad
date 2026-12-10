// Marco de vitral para resina — Pez Lab
// Las líneas (el "plomo" del vitral) salen de la imagen que subes en la app: lineas.svg.
// silueta.svg es toda la pieza (para el fondo transparente opcional).
// Se vacía resina de color en cada celda; sin fondo, pon la pieza sobre cinta o acetato.

/* [Marco] */
alto = 3;          // [1.6:0.2:6] alto de las líneas (mm)
fondo = 0;         // [0:0.2:1.2] fondo transparente (mm); 0 = sin fondo
/* [Para colgar] */
colgar = true;
asa = [0, 0];      // centro del aro (mm, lo calcula la app)
radio_asa = 4.2;
hoyo = 3.2;
/* [Pieza] */
parte = "todo";    // [todo, marco, fondo]

module lineas2d() import("lineas.svg");
module silueta2d() import("silueta.svg");
module aro2d() if (colgar) translate(asa) circle(r = radio_asa, $fn = 64);
module hoyo2d() if (colgar) translate(asa) circle(d = hoyo, $fn = 40);

module marco2d() difference() { union() { lineas2d(); aro2d(); } hoyo2d(); }
module fondo2d() difference() { union() { silueta2d(); aro2d(); } hoyo2d(); }

// El fondo va abajo (primeras capas, transparente) y el marco encima: un solo cambio de color.
if (parte == "todo" || parte == "marco") translate([0, 0, fondo]) linear_extrude(alto) marco2d();
if ((parte == "todo" || parte == "fondo") && fondo > 0) linear_extrude(fondo) fondo2d();
