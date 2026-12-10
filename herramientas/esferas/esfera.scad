// Esfera navideña con nombre — Pez Lab
// Dos piezas que encajan sin soportes, gancho integrado y nombre en relieve
// o en un medallón aparte de dos colores.
// Compatible con OpenSCAD 2021.01 (MakerWorld) y versiones nuevas.

/* [Esfera] */
// Diámetro de la esfera (mm)
diametro = 60;          // [40:5:100]
// Grosor de la pared (mm)
pared = 1.6;            // [1.2:0.1:3]
patron = "liso";        // [liso, gajos, facetado, rombos, copos]
gancho = "corona";      // [corona, argolla]

/* [Nombre] */
nombre = "Sofía";
// Usa / para partir en dos renglones: Familia/Pérez
estilo_nombre = "medallon"; // [medallon, relieve, sin]
fuente = "Pacifico";
// Borde del medallón del color de las letras
borde = true;
// Altura de las letras (mm)
alto_letras = 0.8;      // [0.4:0.2:2]
// Ancho ÷ alto del texto. 0 = calcularlo aproximado
proporcion_texto = 0;

/* [Ajuste] */
// Juego entre piezas que encajan (mm)
holgura = 0.15;         // [0.05:0.05:0.4]

/* [Salida] */
parte = "todo";         // [todo, arriba, abajo, medallon_base, medallon_letras]

/* [Hidden] */
$fa = 3;
$fs = 0.5;

// ——— Medidas que salen de los parámetros ———
R = diametro / 2;
Ri = R - pared;
lat_corte = -30;                       // el corte va abajo del centro
zc = R * sin(lat_corte);
ceja = max(3, min(5, diametro * 0.06)); // alto de la ceja que encaja
refuerzo = 1.0;                         // pared más gruesa junto al corte
a_o = sqrt(R * R - zc * zc);
a_i = sqrt(Ri * Ri - zc * zc) - refuerzo;
a_m = (a_i + a_o) / 2;

rho = R * 0.55;                         // radio del medallón
grosor_med = 1.2;
beta = asin(rho / R);
d_med = sqrt(R * R - rho * rho);        // distancia del centro al asiento plano
grados_ceja = (ceja + 1.5) / R * 180 / PI;
lat_nombre = max(8, lat_corte + grados_ceja + beta + 2);

con_nombre = estilo_nombre != "sin" && len(nombre) > 0;
es_medallon = con_nombre && estilo_nombre == "medallon";
es_relieve = con_nombre && estilo_nombre == "relieve";

// ——— Texto ———
function cortar(s, a, b) = a >= b ? "" : str(s[a], cortar(s, a + 1, b));
function posicion(s, c, i = 0) = i >= len(s) ? -1 : (s[i] == c ? i : posicion(s, c, i + 1));
function renglones(s) = let(p = posicion(s, "/"))
  p < 0 ? [s] : [cortar(s, 0, p), cortar(s, p + 1, len(s))];
lineas = renglones(nombre);
largo_max = max([for (l = lineas) len(l)]);
proporcion = proporcion_texto > 0 ? proporcion_texto
  : (0.62 * largo_max) / (len(lineas) == 1 ? 1 : 2.3);

r_texto = rho - holgura - (borde ? 2.4 : 1.4);
alto_med = min(0.92 * 2 * r_texto / sqrt(proporcion * proporcion + 1), 0.85 * r_texto);
alto_rel = min(1.3 * R / proporcion, 0.3 * diametro);
alto_texto = es_medallon ? alto_med : alto_rel;
ancho_texto = alto_texto * proporcion;

module texto2d() {
  resize([ancho_texto, 0], auto = true)
    union() for (i = [0 : len(lineas) - 1])
      translate([0, -(i - (len(lineas) - 1) / 2) * 15])
        text(lineas[i], size = 10, font = fuente, halign = "center", valign = "center", $fn = 48);
}

// Gira el eje Z hacia el frente de la esfera, a la altura del nombre.
module al_frente() { rotate([90 - lat_nombre, 0, 0]) children(); }
function m_frente() = let(a = 90 - lat_nombre)
  [[1, 0, 0, 0], [0, cos(a), -sin(a), 0], [0, sin(a), cos(a), 0], [0, 0, 0, 1]];
function m_mover(v) = [[1, 0, 0, v[0]], [0, 1, 0, v[1]], [0, 0, 1, v[2]], [0, 0, 0, 1]];
function m_por(a, b) = [for (i = [0:3]) [for (j = [0:3]) a[i][0]*b[0][j] + a[i][1]*b[1][j] + a[i][2]*b[2][j] + a[i][3]*b[3][j]]];

// ——— Forma exterior ———
function fib(n, i) = let(z = 1 - 2 * (i + 0.5) / n) [asin(z), i * 137.508];
caras = round(diametro * 0.55);

module exterior(r) {
  if (patron == "facetado") {
    intersection_for (i = [0 : caras - 1]) {
      f = fib(caras, i);
      rotate([0, -f[0], f[1]]) translate([r - 4 * R, -2 * R, -2 * R]) cube(4 * R);
    }
  } else sphere(r);
}

// Zona del frente que los patrones respetan.
module zona_nombre() {
  if (es_medallon) al_frente() cylinder(r = rho + 3, h = R + 5);
  if (es_relieve) al_frente() linear_extrude(R + 5) offset(r = 2.5) texto2d();
}

module banda(z1, z2) { translate([-R - 5, -R - 5, z1]) cube([2 * R + 10, 2 * R + 10, z2 - z1]); }
module zonas_patron() {
  banda(zc + ceja + 2.5, R * sin(62));
  banda(-R * sin(68), zc - 3);
}

// En una dirección (latitud, longitud desde el frente), el eje X apunta hacia afuera.
module hacia(lat, lon) { rotate([0, -lat, lon - 90]) children(); }
function lejos_del_frente(lat, lon, ang) =
  let(c = cos(lat) * cos(lat_nombre) * cos(lon) + sin(lat) * sin(lat_nombre)) acos(min(1, c)) > ang;
ang_libre = es_medallon ? beta + 9 : (es_relieve ? asin(min(1, (ancho_texto / 2 + 4) / R)) + 4 : 0);

module gajos() {
  n = max(8, round(2 * PI * R / 15));
  difference() {
    intersection() {
      union() for (i = [0 : n - 1]) rotate([0, 0, i * 360 / n + 180 / n])
        translate([0, -0.6, -R - 2]) cube([R + 3, 1.2, 2 * R + 4]);
      difference() { sphere(R + 2); sphere(R - 0.6); }
      zonas_patron();
    }
    zona_nombre();
  }
}

module rombo2d(alto, ancho) { polygon([[alto / 2, 0], [0, ancho / 2], [-alto / 2, 0], [0, -ancho / 2]]); }
module rombos() {
  alto = diametro * 0.11;
  ancho = diametro * 0.075;
  filas = [-14, 6, 26, 46, -52];
  for (k = [0 : len(filas) - 1]) {
    lat = filas[k];
    n = floor(2 * PI * R * cos(lat) / (ancho * 2.3));
    for (j = [0 : n - 1]) {
      lon = (j + (k % 2) * 0.5) * 360 / n;
      if (!con_nombre || lejos_del_frente(lat, lon, ang_libre))
        hacia(lat, lon) rotate([0, 90, 0]) linear_extrude(R + 2) rombo2d(alto, ancho);
    }
  }
}

module copo2d(s) {
  w = max(0.9, s * 0.08);
  for (a = [0 : 60 : 300]) rotate(a) {
    translate([0, -w / 2]) square([s / 2, w]);
    for (t = [0.42, 0.7]) translate([t * s / 2, 0])
      for (b = [-1, 1]) rotate(b * 50) translate([0, -w / 2]) square([s * (0.86 - t) * 0.42, w]);
  }
  circle(d = s * 0.22, $fn = 6);
}
module copos() {
  s = diametro * 0.19;
  radio_ang = (s / 2) / R * 180 / PI;
  n = round(diametro * 0.5);
  intersection() {
    union() for (i = [0 : n - 1]) {
      f = fib(n, i);
      lat = f[0];
      lon = f[1];
      lejos_corte = abs(lat - lat_corte) > radio_ang + 3;
      if (lat < 58 && lat > -70 && lejos_corte && (!con_nombre || lejos_del_frente(lat, lon, ang_libre + radio_ang)))
        hacia(lat, lon) rotate([0, 90, 0]) rotate([0, 0, 90 + i * 17]) linear_extrude(R + 2) copo2d(s);
    }
    difference() { sphere(R + alto_letras); sphere(R - 0.5); }
  }
}

// ——— Cuerpo completo (antes de partirlo) ———
module refuerzo_corte() {
  z1 = zc - 2.5;
  z2 = zc + ceja + 1.5;
  rotate_extrude($fn = 180) polygon([
    [a_i, z1], [a_i, z2], [R + 1, z2 + R + 1 - a_i], [R + 1, z1 - (R + 1 - a_i)]]);
}
module respaldo_medallon() {
  z0 = d_med - grosor_med - 1.6;
  largo = R - z0 + 1;
  al_frente() translate([0, 0, z0]) cylinder(h = largo, r1 = rho + 0.8, r2 = rho + 0.8 + largo);
}
module hueco() {
  difference() {
    sphere(Ri);
    refuerzo_corte();
    if (es_medallon) respaldo_medallon();
  }
}

module corona() {
  rc = max(5, diametro * 0.15);
  hc = max(4, diametro * 0.1);
  zb = sqrt(R * R - rc * rc) - 1;
  aro = max(2.6, diametro * 0.055);
  grueso = 2.4;
  difference() {
    union() {
      translate([0, 0, zb]) difference() {
        cylinder(r = rc, h = hc + 1);
        for (i = [0 : 15]) rotate(i * 22.5) translate([rc + 0.15, 0, 1.6]) cylinder(r = 0.55, h = hc + 1, $fn = 12);
        translate([0, 0, hc + 1]) rotate_extrude() polygon([[rc - 0.8, 0.01], [rc + 1, 0.01], [rc + 1, -1.8]]);
      }
      translate([0, 0, zb + hc + 1 + aro - 0.7]) rotate([90, 0, 0])
        rotate_extrude($fn = 64) translate([aro, 0]) circle(d = grueso, $fn = 24);
    }
    sphere(Ri);
  }
}
module argolla() {
  aro = max(2.6, diametro * 0.055);
  grueso = 2.4;
  difference() {
    union() {
      translate([0, 0, Ri - 0.5]) cylinder(r = 2.2, h = R - Ri + 2.5, $fn = 32);
      translate([0, 0, R + 2 + aro - 0.6]) rotate([90, 0, 0])
        rotate_extrude($fn = 64) translate([aro, 0]) circle(d = grueso, $fn = 24);
    }
    sphere(Ri);
  }
}

module cuerpo() {
  difference() {
    union() {
      exterior(R);
      if (patron == "copos") copos();
      if (es_relieve) intersection() {
        al_frente() linear_extrude(R + 3) texto2d();
        difference() { exterior(R + alto_letras); exterior(R - 0.5); }
      }
    }
    hueco();
    if (patron == "gajos") gajos();
    if (patron == "rombos") rombos();
    if (es_medallon) al_frente() translate([0, 0, d_med - grosor_med]) cylinder(r = rho, h = R);
  }
  if (gancho == "corona") corona(); else argolla();
}

// ——— Piezas ———
module pieza_arriba() {
  difference() {
    intersection() { cuerpo(); translate([0, 0, zc]) banda(0, 2 * R + 30); }
    // Hueco donde entra la lengüeta; arriba cierra a 45° para imprimir sin soportes.
    rotate_extrude($fn = 180) polygon([
      [0, zc - 1], [a_m + holgura / 2, zc - 1], [a_m + holgura / 2, zc + ceja],
      [a_i - 0.01, zc + ceja + (a_m + holgura / 2 - a_i)], [0, zc + ceja + (a_m + holgura / 2 - a_i)]]);
  }
}
module pieza_abajo() {
  difference() {
    union() {
      intersection() { cuerpo(); banda(-R - 5, zc); }
      translate([0, 0, zc - 0.5]) rotate_extrude($fn = 180) polygon([
        [a_i, 0], [a_m - holgura / 2, 0], [a_m - holgura / 2, ceja - 0.6], [a_m - holgura / 2 - 0.4, ceja - 0.2], [a_i, ceja - 0.2]]);
    }
    rotate_extrude($fn = 180) polygon([
      [a_m - holgura / 2, zc + 0.01], [R + 3, zc + 0.01], [R + 3, zc - (R + 3 - (a_m - holgura / 2))]]);
  }
}
ceja_real = ceja - 0.7; // alto real de la lengüeta sobre el corte
module medallon_base() {
  cylinder(r = rho - holgura, h = grosor_med, $fn = 120);
}
module medallon_letras() {
  translate([0, 0, grosor_med - 0.01]) linear_extrude(alto_letras + 0.01) {
    texto2d();
    if (borde) difference() { circle(r = rho - holgura, $fn = 120); circle(r = rho - holgura - 1.2, $fn = 120); }
  }
}

// ——— Salida: cada pieza acostada para imprimir ———
// Las líneas "PEZ" le dicen a la app cómo armar la vista previa.
m_arriba = m_mover([0, 0, zc]);
m_abajo = m_por([[1, 0, 0, 0], [0, -1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]], m_mover([0, 0, -(zc + ceja_real)]));
m_medallon = m_por(m_frente(), m_mover([0, 0, d_med - grosor_med]));

echo("PEZ", "texto", ancho_texto, alto_texto);
if (es_medallon && proporcion > 0 && alto_med < 4) echo("PEZ", "aviso", "El nombre queda muy chico en el medallón. Usa una esfera más grande o pártelo en dos renglones con /");
if (es_relieve && alto_rel < 5) echo("PEZ", "aviso", "El nombre queda muy chico. Usa una esfera más grande o pártelo en dos renglones con /");

if (parte == "arriba") { echo("PEZ", "armado", m_arriba); translate([0, 0, -zc]) pieza_arriba(); }
else if (parte == "abajo") { echo("PEZ", "armado", m_abajo); translate([0, 0, zc + ceja_real]) rotate([180, 0, 0]) pieza_abajo(); }
else if (parte == "medallon_base") { echo("PEZ", "armado", m_medallon); if (es_medallon) medallon_base(); }
else if (parte == "medallon_letras") { echo("PEZ", "armado", m_medallon); if (es_medallon) medallon_letras(); }
else if (parte == "ninguna") { } // para pruebas
else {
  // Todas las piezas en una placa (para MakerWorld o para revisar)
  translate([-R - 3, 0, -zc]) pieza_arriba();
  translate([R + 3, 0, zc + ceja_real]) rotate([180, 0, 0]) pieza_abajo();
  if (es_medallon) translate([0, -R - rho - 4, 0]) { medallon_base(); medallon_letras(); }
}
