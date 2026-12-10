// Pieza plana con nombre — Pez Lab (esferas planas, letreros, placas y llaveros)
// Fondo de un color y, encima, elementos (nombre, textos, dibujos y borde) que se pueden
// mover, escalar, girar y pintar de distinto color, como capas. Cada color sale como una pieza.
// Compatible con OpenSCAD 2021.01 (MakerWorld) y versiones nuevas.

/* [Forma] */
// Tamaño (mm): diámetro del círculo o alto de la silueta. En las rectangulares: el lado corto
diametro = 80;          // [30:5:150]
silueta = "esfera";     // [esfera, estrella, pino, letrero, placa, llavero, llavero_redondo]
// Medidas de las rectangulares (letrero, placa y llavero), en mm
ancho = 150;            // [30:5:300]
alto = 50;              // [20:5:300]
nombre = "Sofía";
fuente = "Pacifico";
// Ancho ÷ alto del nombre. 0 = calcularlo aproximado
proporcion_texto = 0;

/* [Grosor] */
// Grosor del fondo (mm); múltiplo de la capa
grosor = 2.4;           // [1.6:0.2:4]
// Altura de los elementos sobre el fondo (mm)
relieve = 1.0;          // [0.6:0.2:2]

/* [Salida] */
parte = "todo";         // [todo, base, capa, base2d, capa2d, borde2d, elemento2d]
// Color (capa) que se exporta con parte = capa
capa = 1;
// Elemento que se dibuja solo con parte = elemento2d
indice = 0;

/* [Hidden] */
// Elementos: [tipo, x, y, escala, giro, capa, dato]. Posiciones en un círculo de radio 50.
//  "borde"  → contorno, corona y asa
//  "nombre" → dato = [ancho, alto] de la caja donde se acomoda el nombre
//  "texto"  → dato = [texto, tipografía ("" = la del nombre)]
//  "motivo" → dato = nombre del dibujo
elementos = [
  ["borde", 0, 0, 1, 0, 1, 0],
  ["motivo", 0, 32, 0.95, 0, 1, "copo"],
  ["motivo", -29, 21, 0.7, 15, 1, "copo"],
  ["motivo", 29, 21, 0.7, -15, 1, "copo"],
  ["motivo", -25, -27, 0.75, -10, 1, "copo"],
  ["motivo", 25, -27, 0.75, 10, 1, "copo"],
  ["motivo", 0, -38, 0.5, 0, 1, "copo"],
  ["motivo", 0, 0, 1, 0, 1, "nevada"],
  ["nombre", 0, 0, 1, 0, 1, [74, 26]],
];
$fa = 3;
$fs = 0.4;

R = diametro / 2;
E = diametro / 100;            // los dibujos se hacen en un círculo de radio 50 (100 = lado corto)
rectangular = silueta == "letrero" || silueta == "placa" || silueta == "llavero";
hoyo = 4.5;                    // agujero para el hilo o gancho (mm reales)
trazo = 1.2;                   // líneas finas de la corona (mm reales)
b_borde = max(1.4, 2.6 * E);   // grosor del borde (mm reales)

// ——— Siluetas ———
cw = diametro * 0.24;
ch = diametro * 0.085;
y0 = sqrt(R * R - (cw / 2) * (cw / 2)) - 1.5;
y1 = R + ch * 0.75;
ra = hoyo / 2 + 2.8;
tope = silueta == "estrella" ? 50 * E - 1.5 : (silueta == "pino" ? 47 * E : (silueta == "llavero_redondo" ? R : y1));
ya = tope + ra - 1.6;
con_asa = silueta != "letrero" && silueta != "placa";
// El llavero rectangular lleva la argolla a la izquierda; los demás, arriba.
asa_pos = silueta == "llavero" ? [-(ancho / 2 + ra - 2.4), 0] : [0, ya];
rr = min(5, min(ancho, alto) * 0.18);   // esquinas redondeadas
// Letrero: dos hoyitos arriba para colgarlo
hoyos_letrero = [for (sx = [-1, 1]) [sx * (ancho / 2 - 7), alto / 2 - 7]];

module corona2d() { translate([-cw / 2, y0]) offset(r = 0.8) offset(delta = -0.8) square([cw, y1 - y0]); }
module asa2d() { if (con_asa) translate(asa_pos) circle(r = ra); }
module hoyos2d() {
  if (con_asa) translate(asa_pos) circle(d = hoyo, $fn = 40);
  if (silueta == "letrero") for (p = hoyos_letrero) translate(p) circle(d = hoyo, $fn = 40);
}
module pino_forma() {
  for (k = [[49, 18, 52], [31, -10, 76], [12, -38, 100]])
    polygon([[0, k[0]], [-k[2] / 2, k[1]], [k[2] / 2, k[1]]]);
  translate([-8, -50]) square([16, 13]);
}
// Contorno sin el asa (en mm).
module contorno2d() {
  if (silueta == "estrella") scale(E) offset(r = 4) offset(delta = -4) estrella(52, 5, 0.52);
  else if (silueta == "pino") scale(E) offset(r = 2) offset(delta = -2) pino_forma();
  else if (rectangular) offset(r = rr) offset(delta = -rr) square([ancho, alto], center = true);
  else if (silueta == "llavero_redondo") circle(r = R, $fn = 160);
  else { circle(r = R, $fn = 160); corona2d(); }
}
module silueta2d() {
  difference() {
    union() { contorno2d(); asa2d(); }
    hoyos2d();
  }
}
module borde2d() {
  if (silueta == "esfera") {
    difference() { circle(r = R, $fn = 160); circle(r = R - b_borde, $fn = 160); }
    difference() { corona2d(); offset(delta = -trazo) corona2d(); }
    for (x = [-cw / 6, cw / 6]) translate([x - trazo / 2, y0]) square([trazo, y1 - y0]);
  } else difference() { contorno2d(); offset(delta = -b_borde) contorno2d(); }
  if (con_asa) difference() { asa2d(); translate(asa_pos) circle(r = hoyo / 2 + 1.3); }
  if (silueta == "letrero") for (p = hoyos_letrero) translate(p) difference() { circle(r = hoyo / 2 + 1.3); circle(d = hoyo, $fn = 40); }
}

// ——— Texto ———
function cortar(s, a, b) = a >= b ? "" : str(s[a], cortar(s, a + 1, b));
function posicion(s, c, i = 0) = i >= len(s) ? -1 : (s[i] == c ? i : posicion(s, c, i + 1));
function renglones(s) = let(p = posicion(s, "/"))
  p < 0 ? [s] : [cortar(s, 0, p), cortar(s, p + 1, len(s))];
lineas = renglones(nombre);
largo_max = max([for (l = lineas) len(l)]);
proporcion = proporcion_texto > 0 ? proporcion_texto
  : (0.62 * largo_max) / (len(lineas) == 1 ? 1 : 2.3);
dos = len(lineas) == 2;

module renglon(t, y, f) { translate([0, y]) text(t, size = 10, font = f, halign = "center", valign = "center", $fn = 48); }
// El nombre se acomoda solo dentro de su caja (ancho × alto). Con dos renglones la caja crece hacia abajo.
module nombre2d(w, h) {
  hh = dos ? h * 1.32 : h;
  ww = dos ? w * 0.92 : w;
  alto = min(hh, ww / proporcion);
  translate([0, dos ? -h * 0.1 : 0])
    resize([alto * proporcion, 0], auto = true)
      union() for (i = [0 : len(lineas) - 1]) renglon(lineas[i], -(i - (len(lineas) - 1) / 2) * 15, fuente);
}
function alto_nombre(w, h) = min(dos ? h * 1.32 : h, (dos ? w * 0.92 : w) / proporcion);
module texto2d(d, ancho) {
  f = len(d) > 1 && d[1] != "" ? d[1] : fuente;
  resize([ancho, 0], auto = true) text(d[0], size = 10, font = f, halign = "center", valign = "center", $fn = 40);
}

// ——— Dibujos (centrados; tamaño pensado para el círculo de radio 50) ———
module estrella(r, puntas = 5, interior = 0.45) {
  polygon([for (i = [0 : 2 * puntas - 1]) let(a = 90 + i * 180 / puntas, rr = i % 2 == 0 ? r : r * interior) [rr * cos(a), rr * sin(a)]]);
}
module copo(s = 20) {
  w = max(1.9, s * 0.1);
  for (a = [0 : 60 : 300]) rotate(a) {
    translate([0, -w / 2]) square([s / 2, w]);
    for (t = [0.45, 0.72]) translate([t * s / 2, 0])
      for (b = [-1, 1]) rotate(b * 50) translate([0, -w / 2]) square([s * (0.86 - t) * 0.42, w]);
  }
  circle(d = s * 0.24, $fn = 6);
}
module petalo(largo, ancho) {
  rr = largo * largo / (4 * ancho) + ancho / 4;
  intersection() {
    translate([largo / 2, -(rr - ancho / 2)]) circle(r = rr, $fn = 90);
    translate([largo / 2, (rr - ancho / 2)]) circle(r = rr, $fn = 90);
  }
}
module linea(a, b, w) { hull() { translate(a) circle(d = w, $fn = 16); translate(b) circle(d = w, $fn = 16); } }
module trazo_lineas(puntos, w) { for (i = [0 : len(puntos) - 2]) linea(puntos[i], puntos[i + 1], w); }
module aro(r, w) { difference() { circle(r = r + w / 2); circle(r = r - w / 2); } }
function bez(p0, p1, p2, p3, n = 16) = [for (i = [0 : n]) let(t = i / n, u = 1 - t)
  p0 * u * u * u + p1 * 3 * u * u * t + p2 * 3 * u * t * t + p3 * t * t * t];

module arbol() {
  translate([0, -21]) {
    difference() {
      union() {
        for (k = [[38, 22, 22], [30, 11, 33], [21, 0, 44]])
          offset(r = 1.2) offset(delta = -1.2) polygon([[0, k[0]], [-k[2] / 2, k[1]], [k[2] / 2, k[1]]]);
        translate([-4, -5]) square([8, 5.5]);
      }
      for (p = [[-6, 26], [5, 18], [-11, 8], [9, 4], [0, 10], [-3, 31]]) translate(p) circle(r = 1.9, $fn = 24);
    }
    translate([0, 41.5]) estrella(6.2);
  }
}
module nochebuena() {
  for (b = [-1, 1]) rotate(b > 0 ? -25 : 205) translate([9, 0]) difference() {
    petalo(20, 9);
    offset(delta = -1.6) petalo(20, 9);
  }
  difference() {
    union() {
      for (i = [0 : 4]) rotate(90 + i * 72) petalo(22, 9.5);
      for (i = [0 : 4]) rotate(126 + i * 72) petalo(15, 7);
    }
    for (i = [0 : 4]) rotate(90 + i * 72) translate([6, -0.55]) square([13, 1.1]);
    for (i = [0 : 4]) rotate(126 + i * 72) translate([5, -0.5]) square([7.5, 1]);
    circle(r = 4.8, $fn = 40);
  }
  for (i = [0 : 4]) rotate(i * 72 + 18) translate([2.4, 0]) circle(r = 1.3, $fn = 16);
}
function ancho_hoja(t) = pow(sin(180 * t), 0.75);
module hoja_acebo(largo, ancho = 0.42, picos = 4) {
  n = picos * 2;
  arriba = [for (i = [0 : n]) let(t = i / n, w = largo * ancho / 2 * ancho_hoja(t) * (i % 2 == 1 ? 0.62 : 1.18))
    [t * largo, i == 0 || i == n ? 0 : w]];
  abajo = [for (i = [n - 1 : -1 : 1]) [arriba[i][0], -arriba[i][1]]];
  difference() {
    polygon(concat(arriba, abajo));
    translate([largo * 0.1, -0.55]) square([largo * 0.72, 1.1]);
  }
}
module acebo() {
  translate([0, -6]) {
    rotate(28) translate([3, 0]) hoja_acebo(27);
    rotate(152) translate([3, 0]) hoja_acebo(27);
    rotate(90) translate([6, 0]) hoja_acebo(19);
    for (p = [[-3.6, -1.2], [3.6, -1.2], [0, 3.2]]) translate(p) difference() {
      circle(r = 3.9, $fn = 32);
      translate([-1.3, 1.2]) circle(r = 0.9, $fn = 16);
    }
  }
}
module mono(ancho = 22) {
  s = ancho / 22;
  scale(s) {
    for (b = [-1, 1]) {
      difference() {
        hull() { circle(r = 2.2, $fn = 24); translate([b * 9, 3.5]) circle(r = 3.6, $fn = 32); translate([b * 9.5, -2.5]) circle(r = 2.6, $fn = 32); }
        hull() { translate([b * 2.8, 0.4]) circle(r = 0.4, $fn = 12); translate([b * 8.2, 2.6]) circle(r = 1.7, $fn = 24); translate([b * 8.4, -1.2]) circle(r = 1.1, $fn = 24); }
      }
      trazo_lineas([[b * 1.5, -1], [b * 4.5, -7], [b * 7.5, -11]], 2.6);
    }
    circle(r = 3, $fn = 32);
  }
}
module regalo() {
  translate([0, -3]) {
    difference() {
      union() {
        translate([-16, -10]) square([32, 21]);
        translate([-18.5, 11]) square([37, 6]);
      }
      translate([-1.6, -11]) square([3.2, 30]);
    }
    translate([0, 20.5]) mono(24);
  }
}
module baston(alto = 30, grueso = 5.4, radio = 6) {
  difference() {
    union() {
      linea([0, 0], [0, alto], grueso);
      translate([-radio, alto]) intersection() {
        aro(radio, grueso);
        translate([-radio - grueso, 0]) square([2 * (radio + grueso), radio + grueso]);
      }
      linea([-2 * radio, alto], [-2 * radio, alto - 4], grueso);
    }
    for (k = [-2 : 12]) translate([0, k * 4.4]) rotate(32) translate([-20, 0]) square([40, 1.5]);
  }
}
module bastones() {
  translate([0, -14]) {
    translate([5, 0]) rotate(-14) baston();
    mirror([1, 0]) translate([5, 0]) rotate(-14) baston();
    translate([0, 3]) mono(20);
  }
}
module gorro() {
  cuerpo = concat(bez([-19, -3], [-17, 20], [6, 27], [19, 9]), [[22, 5]], bez([16, 6], [9, 13], [3, 9], [19, -3]));
  difference() {
    polygon(cuerpo);
    translate([21, 4]) circle(r = 6.8, $fn = 40);
    translate([-30, -5]) square([60, 1.2]);
  }
  translate([21, 4]) circle(r = 5.4, $fn = 40);
  difference() {
    offset(r = 3) offset(delta = -3) translate([-24, -15]) square([48, 10.6]);
    for (x = [-18 : 6 : 18]) translate([x, -9.7]) circle(r = 1.1, $fn = 16);
  }
}
module mono_nieve() {
  // cuerpo y cabeza en contorno, con sombrero, botones, ojos, nariz, bufanda y brazos
  translate([0, -12]) aro(12.5, 2.4);
  translate([0, 8.5]) difference() { aro(8.2, 2.2); translate([-20, -10.5]) square([40, 3.6]); }
  // bufanda
  offset(r = 1) offset(delta = -1) translate([-10, -1.2]) square([20, 4]);
  linea([5, 0], [8, -9], 3.4);
  // sombrero
  translate([-10.5, 15.4]) square([21, 2.4]);
  translate([-6.5, 17]) square([13, 10]);
  // cara
  for (x = [-2.9, 2.9]) translate([x, 10.5]) circle(r = 1.25, $fn = 16);
  polygon([[0, 8.6], [6, 7.4], [0, 6.6]]);
  for (y = [-6, -12, -18]) translate([0, y]) circle(r = 1.5, $fn = 16);
  // brazos
  for (b = [-1, 1]) {
    trazo_lineas([[b * 12, -8], [b * 22, 0]], 1.9);
    trazo_lineas([[b * 19, -2.2], [b * 22, -6]], 1.6);
  }
}
module campana() {
  lado = concat(bez([0, 23], [6.5, 23], [8, 18], [8, 12.5], 10), bez([8, 12.5], [8.2, 6], [11.5, 3], [13.5, 0.8], 10), [[13.5, -1.6]]);
  perfil = concat(lado, [for (i = [len(lado) - 1 : -1 : 0]) [-lado[i][0], lado[i][1]]]);
  difference() {
    union() {
      polygon(perfil);
      translate([0, 24.6]) aro(2.3, 1.5);
    }
    // brillo y línea del borde (se ven del color del fondo)
    trazo_lineas([[-4, 7], [-4.6, 13], [-3.6, 18]], 1.2);
    translate([-14, 1]) square([28, 1.1]);
  }
  translate([0, -4.4]) circle(r = 2.8, $fn = 24);
}
module campanas() {
  translate([0, -9]) {
    translate([-10.5, 0]) rotate(17) campana();
    translate([10.5, 0]) rotate(-17) campana();
    translate([0, 25.5]) mono(22);
  }
}
module reno() {
  translate([0, -8]) {
    // cabeza
    difference() {
      hull() { translate([0, 6]) circle(r = 10, $fn = 48); translate([0, -7]) scale([1, 0.9]) circle(r = 7.4, $fn = 48); }
      for (x = [-4.2, 4.2]) translate([x, 6.5]) circle(r = 1.6, $fn = 20);
      translate([0, -9.5]) circle(r = 6.2, $fn = 40);
    }
    translate([0, -9.5]) circle(r = 4.8, $fn = 40);
    // orejas
    for (b = [-1, 1]) translate([b * 9, 11]) rotate(b > 0 ? 20 : 160) difference() { petalo(10, 5); translate([2.5, -0.5]) square([5, 1]); }
    // cuernos
    for (b = [-1, 1]) mirror([b < 0 ? 1 : 0, 0]) {
      trazo_lineas([[3.5, 15], [6, 22], [11, 30], [17, 35]], 2.6);
      trazo_lineas([[8.2, 25.5], [5, 31]], 2.3);
      trazo_lineas([[12.5, 31.5], [12, 38]], 2.3);
      trazo_lineas([[11, 30], [18, 28]], 2.3);
    }
  }
}
module esferita() {
  difference() {
    circle(r = 9, $fn = 48);
    translate([-12, -1.6]) square([24, 1.2]);
    translate([-12, 1.4]) square([24, 1.2]);
  }
  translate([-3, 8.2]) square([6, 3]);
  translate([0, 13]) aro(1.8, 1.2);
}
module franja() {
  intersection() {
    translate([-50, -7]) square([100, 14]);
    for (x = [-60 : 7 : 60]) translate([x, -7]) rotate(-35) translate([0, -30]) square([3.2, 60]);
  }
  translate([-50, -9.4]) square([100, 1.5]);
  translate([-50, 7.9]) square([100, 1.5]);
}
module rombos() {
  for (fila = [0 : 2]) for (x = [-54 : 9 : 54])
    translate([x + (fila % 2) * 4.5, (fila - 1) * 8.4]) polygon([[0, 4.3], [3.4, 0], [0, -4.3], [-3.4, 0]]);
}
module nevada() {
  for (p = [[-15, 38], [15, 38], [-40, 2], [40, 2], [-12, -32], [12, -32], [-38, -12], [38, -12]]) translate(p) circle(r = 1.3, $fn = 16);
}
module cielo() {
  for (s = [[-30, 24, 7], [-11, 35, 5], [13, 33, 8], [32, 18, 5], [-36, -14, 5], [-20, -32, 7], [5, -37, 5], [26, -28, 8], [42, -7, 3.4], [-42, 8, 3.4], [-3, 22, 3]])
    translate([s[0], s[1]]) rotate(s[0] * 3) estrella(s[2]);
}

module motivo(m) {
  if (m == "copo") copo(20);
  else if (m == "estrella") estrella(8);
  else if (m == "arbol") arbol();
  else if (m == "nochebuena") nochebuena();
  else if (m == "acebo") acebo();
  else if (m == "regalo") regalo();
  else if (m == "bastones") bastones();
  else if (m == "gorro") gorro();
  else if (m == "muneco") mono_nieve();
  else if (m == "campanas") campanas();
  else if (m == "reno") reno();
  else if (m == "esferita") esferita();
  else if (m == "mono") mono(22);
  else if (m == "franja") franja();
  else if (m == "rombos") rombos();
  else if (m == "nevada") nevada();
  else if (m == "cielo") cielo();
}

// ——— Elementos ———
// Un elemento ya en su lugar, en el círculo de radio 50.
module elemento100(e) {
  translate([e[1], e[2]]) rotate(e[4]) {
    if (e[0] == "nombre") { if (len(nombre) > 0) nombre2d(e[6][0] * e[3], e[6][1] * e[3]); }
    else if (e[0] == "texto") texto2d(e[6], 50 * e[3]);
    else if (e[0] == "motivo") scale(e[3]) motivo(e[6]);
  }
}
// El mismo elemento en milímetros reales.
module forma(i) {
  e = elementos[i];
  if (e[0] == "borde") borde2d(); else scale(E) elemento100(e);
}
// Todo lo de un color, sin lo que tapan los elementos de otros colores que van encima.
module capa2d(k) {
  intersection() {
    silueta2d();
    union() for (i = [0 : len(elementos) - 1]) if (elementos[i][5] == k)
      difference() {
        forma(i);
        for (j = [for (q = [0 : len(elementos) - 1]) if (q > i && elementos[q][5] != k) q]) forma(j);
      }
  }
}
capas = [for (e = elementos) e[5]];

// ——— Avisos para la app ———
for (e = elementos) if (e[0] == "nombre" && len(nombre) > 0) {
  a = alto_nombre(e[6][0] * e[3], e[6][1] * e[3]) * E;
  echo("PEZ", "texto", a * proporcion, a);
  if (a < 5) echo("PEZ", "aviso", "El nombre queda muy chico. Hazlo más grande, usa una esfera más grande o pártelo en dos renglones con /");
}
// Para la vista previa: la esfera parada, de frente.
echo("PEZ", "armado", [[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, rectangular ? alto / 2 : R], [0, 0, 0, 1]]);

if (parte == "base") linear_extrude(grosor) silueta2d();
else if (parte == "capa") translate([0, 0, grosor]) linear_extrude(relieve) capa2d(capa);
else if (parte == "base2d") silueta2d();
else if (parte == "capa2d") capa2d(capa);
else if (parte == "borde2d") borde2d();
else if (parte == "elemento2d") { e = elementos[indice]; elemento100([e[0], 0, 0, 1, 0, e[5], e[6]]); }
else if (parte == "ninguna") { } // para pruebas
else {
  linear_extrude(grosor) silueta2d();
  for (k = [1 : max(capas)]) translate([0, 0, grosor]) linear_extrude(relieve) capa2d(k);
}
