// Geometría de las tarjetas y etiquetas para la pluma y la cuchilla del kit de corte.
// Todo en milímetros, con y hacia abajo (como SVG). La tarjeta va centrada en (0, 0).
// Los elementos usan las mismas unidades que el editor: 100 = el lado corto de la tarjeta.
import { escribir, cajaDe, aCamino, caminoCorte, renglonesDe } from '../../nucleo/trazo.js';
import { DIBUJOS } from './dibujos.js';

export const EM = 12;            // tamaño de letra (en unidades) con escala 1
export const PLUMA_MM = 0.5;     // grosor de la línea de la pluma (para la vista previa)
export const MARGEN_SEGURO = 1.2; // la pluma no se acerca más que esto a la orilla
export const HOYO = { r: 2.5, desdeArriba: 8 };
export const MARCO_MM = 3.5;     // qué tan adentro va el marco

// Qué hace la máquina con cada elemento. En Bambu Suite cada color se asigna a un proceso.
export const HERRAMIENTAS = [
  { id: 'pluma', nombre: 'Pluma · línea', svg: '#000000' },
  { id: 'pluma2', nombre: 'Pluma 2 · otro color', svg: '#00a000' },
  { id: 'relleno', nombre: 'Pluma · relleno', svg: '#0000ff' },
  { id: 'corte', nombre: 'Cuchilla · calado', svg: '#ff0000' },
];
export const esHerramienta = (id) => HERRAMIENTAS.some((t) => t.id === id);

export const FORMATOS = [
  { id: 'etiqueta', nombre: 'Etiqueta 5 × 9', ancho: 50, alto: 90, silueta: 'etiqueta', hoyo: true },
  { id: 'tarjeta', nombre: 'Tarjeta 10 × 15', ancho: 100, alto: 150, silueta: 'rect', hoyo: false },
  { id: 'a6', nombre: 'A6', ancho: 105, alto: 148, silueta: 'rect', hoyo: false },
  { id: 'redonda', nombre: 'Redonda 7 cm', ancho: 70, alto: 70, silueta: 'circulo', hoyo: true },
];
export const SILUETAS = [['rect', 'Recta'], ['redondeada', 'Redondeada'], ['etiqueta', 'Etiqueta'], ['circulo', 'Círculo']];
export const HOJAS = [
  { id: 'carta', nombre: 'Carta', ancho: 216, alto: 279 },
  { id: 'a4', nombre: 'A4', ancho: 210, alto: 297 },
];

// ——— Formas ———
const TAU = Math.PI * 2;
function circulo(cx, cy, r, n = 96) {
  const p = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return p;
}
function rectRedondeado(w, h, r, n = 10) {
  const p = [];
  const esquinas = [[w - r, h - r, 0], [-w + r, h - r, 90], [-w + r, -h + r, 180], [w - r, -h + r, 270]];
  for (const [cx, cy, a0] of esquinas) {
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + (i / n) * 90) * Math.PI) / 180;
      p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return p;
}
export const ladoCorto = (t) => Math.min(t.ancho, t.alto);
export const medidas = (t) => (t.silueta === 'circulo' ? { w: ladoCorto(t), h: ladoCorto(t) } : { w: t.ancho, h: t.alto });

/** Contorno de la tarjeta (polígono convexo, mm). */
export function contorno(t) {
  const { w, h } = medidas(t);
  const a = w / 2, b = h / 2;
  if (t.silueta === 'circulo') return circulo(0, 0, a, 120);
  if (t.silueta === 'redondeada') return rectRedondeado(a, b, Math.min(6, Math.min(w, h) * 0.08));
  if (t.silueta === 'etiqueta') {
    const c = Math.min(w * 0.3, h * 0.22);
    return [[-a, b], [a, b], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c]];
  }
  return [[-a, b], [a, b], [a, -b], [-a, -b]];
}
export function hoyoDe(t) {
  if (!t.hoyo) return null;
  const { h } = medidas(t);
  return { x: 0, y: -h / 2 + HOYO.desdeArriba, r: HOYO.r };
}

const area = (p) => p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;

/** Mete un polígono convexo d mm hacia adentro (o hacia afuera si d < 0). */
export function desplazar(p, d) {
  const s = Math.sign(area(p)) || 1;
  const n = p.length;
  const lineas = [];
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * s * d, ny = (dx / l) * s * d;
    lineas.push([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny]]);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const [p1, p2] = lineas[(i + n - 1) % n];
    const [p3, p4] = lineas[i];
    const d1x = p2[0] - p1[0], d1y = p2[1] - p1[1], d2x = p4[0] - p3[0], d2y = p4[1] - p3[1];
    const det = d1x * d2y - d1y * d2x;
    if (Math.abs(det) < 1e-9) { out.push(p3); continue; }
    const tt = ((p3[0] - p1[0]) * d2y - (p3[1] - p1[1]) * d2x) / det;
    out.push([p1[0] + d1x * tt, p1[1] + d1y * tt]);
  }
  return out;
}

export function dentroPoligono(x, y, p) {
  let dentro = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}
const aPlano = (p, cerrar = true) => { const l = p.flat(); if (cerrar) l.push(p[0][0], p[0][1]); return l; };

// ——— Recortar líneas contra la zona donde sí puede ir la pluma ———
function simplificar(l, tol = 0.01) {
  const n = l.length / 2;
  if (n <= 2) return l;
  // Línea cerrada (empieza y acaba en el mismo punto): se parte en el punto más lejano.
  if (Math.hypot(l[0] - l[l.length - 2], l[1] - l[l.length - 1]) < 1e-6) {
    let k = 0, max = -1;
    for (let i = 1; i < n - 1; i++) { const dd = Math.hypot(l[i * 2] - l[0], l[i * 2 + 1] - l[1]); if (dd > max) { max = dd; k = i; } }
    if (k > 0) {
      const a = simplificar(l.slice(0, k * 2 + 2), tol), b = simplificar(l.slice(k * 2), tol);
      return [...a, ...b.slice(2)];
    }
  }
  const quedan = new Uint8Array(n); quedan[0] = 1; quedan[n - 1] = 1;
  const pila = [[0, n - 1]];
  while (pila.length) {
    const [a, b] = pila.pop();
    const ax = l[a * 2], ay = l[a * 2 + 1], bx = l[b * 2], by = l[b * 2 + 1];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    let max = -1, k = -1;
    for (let i = a + 1; i < b; i++) {
      const dist = Math.abs((l[i * 2] - ax) * dy - (l[i * 2 + 1] - ay) * dx) / L;
      if (dist > max) { max = dist; k = i; }
    }
    if (max > tol) { quedan[k] = 1; pila.push([a, k], [k, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (quedan[i]) out.push(l[i * 2], l[i * 2 + 1]);
  return out;
}
/** Parte una polilínea en los tramos que caen dentro (dentro(x, y) → bool). */
export function recortar(l, dentro, paso = 0.3) {
  const tramos = [];
  let actual = null;
  const borde = (x0, y0, x1, y1, entra) => { // busca la orilla entre dos puntos
    let a = 0, b = 1;
    for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (dentro(x0 + (x1 - x0) * m, y0 + (y1 - y0) * m) === entra) b = m; else a = m; }
    const t = entra ? b : a;
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  };
  let px = l[0], py = l[1], pin = dentro(px, py);
  if (pin) actual = [px, py];
  for (let i = 2; i < l.length; i += 2) {
    const x1 = l[i], y1 = l[i + 1];
    const pasos = Math.max(1, Math.ceil(Math.hypot(x1 - px, y1 - py) / paso));
    for (let s = 1; s <= pasos; s++) {
      const x = px + ((x1 - px) * s) / pasos, y = py + ((y1 - py) * s) / pasos;
      const ain = dentro(x, y);
      const qx = px + ((x1 - px) * (s - 1)) / pasos, qy = py + ((y1 - py) * (s - 1)) / pasos;
      if (ain && !pin) actual = [...borde(qx, qy, x, y, true)];
      if (!ain && pin && actual) { actual.push(...borde(qx, qy, x, y, false)); tramos.push(actual); actual = null; }
      if (ain && actual) actual.push(x, y);
      pin = ain;
    }
    px = x1; py = y1;
  }
  if (actual && actual.length >= 4) tramos.push(actual);
  return tramos.map((t) => simplificar(t)).filter((t) => t.length >= 4);
}

// ——— Dibujos navideños (contornos) ———
const cacheDibujos = new Map();
export function poligonosDibujo(id) {
  if (cacheDibujos.has(id)) return cacheDibujos.get(id);
  const d = DIBUJOS[id] || '';
  const polis = [];
  let actual = null;
  const f = d.match(/[MLZz]|-?\d*\.?\d+/g) || [];
  for (let i = 0; i < f.length;) {
    const c = f[i];
    if (c === 'M') { actual = [Number(f[i + 1]), Number(f[i + 2])]; polis.push(actual); i += 3; }
    else if (c === 'L') { actual.push(Number(f[i + 1]), Number(f[i + 2])); i += 3; }
    else if (c === 'Z' || c === 'z') { if (actual) actual.push(actual[0], actual[1]); i += 1; }
    else if (actual) { actual.push(Number(f[i]), Number(f[i + 1])); i += 2; }
    else i += 1;
  }
  cacheDibujos.set(id, polis);
  return polis;
}
export const DIBUJOS_TARJETA = Object.keys(DIBUJOS);

// ——— Texto ———
const conNombre = (texto, nombre) => String(texto ?? '').replace(/\{nombre\}/gi, String(nombre ?? '').replace(/\//g, ' '));
function escalarLineas(lineas, s) { return lineas.map((l) => l.map((v) => v * s)); }

/**
 * Lo que dibuja un elemento, en sus unidades y sin mover (escala 1, centrado).
 * → { lineas, cerrado, caja: [x, y, ancho, alto] }
 */
export function geometriaElemento(e, { nombre = '', fuente } = {}) {
  let lineas = [];
  let cerrado = false;
  let faltan = [];
  if (e.tipo === 'motivo') { lineas = poligonosDibujo(e.dato); cerrado = true; }
  else if (e.tipo === 'texto') {
    const r = escribir(conNombre(e.dato?.[0], nombre), e.fuente || fuente, { interlinea: 1.05 });
    lineas = escalarLineas(r.lineas, EM);
    faltan = r.faltan;
  } else if (e.tipo === 'nombre') {
    const texto = String(nombre || '').trim();
    if (texto) {
      const r = escribir(texto, fuente, { interlinea: 1.05 });
      faltan = r.faltan;
      const [x0, y0, x1, y1] = r.caja;
      const dos = renglonesDe(texto).filter(Boolean).length > 1;
      const w = e.dato?.[0] || 80, h = (e.dato?.[1] || 24) * (dos ? 1.35 : 1);
      const s = Math.min(w / Math.max(x1 - x0, 1e-6), h / Math.max(y1 - y0, 1e-6));
      lineas = r.lineas.map((l) => l.map((v, i) => (i % 2 ? (v - (y0 + y1) / 2) : (v - (x0 + x1) / 2)) * s));
    }
  }
  const c = cajaDe(lineas);
  return { lineas, cerrado, faltan, caja: c ? [c[0], c[1], c[2] - c[0], c[3] - c[1]] : [0, 0, 0, 0] };
}

/** Lleva las líneas de un elemento a milímetros de la tarjeta (k = mm por unidad). */
export function colocar(lineas, e, k) {
  const s = e.escala * k;
  const a = (-(e.giro || 0) * Math.PI) / 180;
  const c = Math.cos(a) * s, sn = Math.sin(a) * s;
  const tx = e.x * k, ty = -e.y * k;
  return lineas.map((l) => {
    const o = new Array(l.length);
    for (let i = 0; i < l.length; i += 2) { o[i] = l[i] * c - l[i + 1] * sn + tx; o[i + 1] = l[i] * sn + l[i + 1] * c + ty; }
    return o;
  });
}

/** Dónde sí puede dibujar la pluma: dentro de la tarjeta, lejos de la orilla y del hoyito. */
export function zonaDibujo(t) {
  const forma = contorno(t);
  const hoyo = hoyoDe(t);
  const seguro = desplazar(forma, MARGEN_SEGURO);
  const cercaHoyo = (x, y) => Boolean(hoyo) && Math.hypot(x - hoyo.x, y - hoyo.y) < hoyo.r + 1.5;
  const dentro = (x, y) => dentroPoligono(x, y, seguro) && !cercaHoyo(x, y);
  return { forma, hoyo, seguro, cercaHoyo, dentro };
}

/** Recorta una figura cerrada (relleno) con un polígono convexo (Sutherland–Hodgman). → línea cerrada o null */
export function recortarFigura(l, convexo) {
  let pts = [];
  for (let i = 0; i < l.length; i += 2) pts.push([l[i], l[i + 1]]);
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop();
  const s = Math.sign(area(convexo)) || 1;
  for (let i = 0; i < convexo.length && pts.length; i++) {
    const a = convexo[i], b = convexo[(i + 1) % convexo.length];
    const lado = (p) => s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    const corte = (p, q) => { const lp = lado(p), lq = lado(q), t = lp / (lp - lq); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
    const salida = [];
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j], q = pts[(j + 1) % pts.length];
      const pin = lado(p) >= 0, qin = lado(q) >= 0;
      if (pin) salida.push(p);
      if (pin !== qin) salida.push(corte(p, q));
    }
    pts = salida;
  }
  if (pts.length < 3) return null;
  return aPlano(pts);
}
/** El marco: una línea paralela a la orilla, que se abre alrededor del hoyito. */
export const marcoDe = (t, zona = zonaDibujo(t)) => recortar(aPlano(desplazar(zona.forma, MARCO_MM)), zona.dentro);
/** Contorno (y hoyito) como caminos SVG en mm. */
export function caminosContorno(t) {
  const { forma, hoyo } = zonaDibujo(t);
  return [aCamino([aPlano(forma, false)], 2, true) + (hoyo ? aCamino([aPlano(circulo(hoyo.x, hoyo.y, hoyo.r, 40), false)], 2, true) : '')];
}

/**
 * Una tarjeta lista para la máquina.
 * t = { ancho, alto, silueta, hoyo, cortar, fuente, elementos }
 * → { contorno, hoyo, capas: { pluma, pluma2, relleno, corte }, avisos }
 */
export function construirTarjeta(t, nombre) {
  const zona = zonaDibujo(t);
  const { forma, hoyo, dentro, seguro, cercaHoyo } = zona;
  const { w, h } = medidas(t);
  const k = Math.min(w, h) / 100;
  const capas = { pluma: [], pluma2: [], relleno: [], corte: [] };
  const avisos = new Set();
  const faltan = new Set();
  const seSale = (lineas) => lineas.some((l) => { for (let i = 0; i < l.length; i += 2) if (!dentro(l[i], l[i + 1])) return true; return false; });
  // Qué toca una figura que no se recorta (calado o relleno): la orilla o el hoyito.
  const choca = (lineas) => {
    let orilla = false, conHoyo = false;
    for (const l of lineas) for (let i = 0; i < l.length; i += 2) {
      if (!dentroPoligono(l[i], l[i + 1], seguro)) orilla = true;
      else if (cercaHoyo(l[i], l[i + 1])) conHoyo = true;
    }
    return { orilla, hoyo: conHoyo };
  };

  for (const e of t.elementos || []) {
    const herramienta = esHerramienta(e.color) ? e.color : 'pluma';
    if (e.tipo === 'borde') {
      capas[herramienta === 'relleno' ? 'pluma' : herramienta].push(...marcoDe(t, zona));
      continue;
    }
    const g = geometriaElemento(e, { nombre, fuente: t.fuente });
    for (const c of g.faltan) faltan.add(c);
    if (!g.lineas.length) continue;
    // Un texto con {nombre} se achica solo si el nombre es largo.
    let el = e;
    if (e.tipo === 'texto' && /\{nombre\}/i.test(e.dato?.[0] || '')) {
      const ancho = g.caja[2] * e.escala * k, cabe = w - 2 * (MARCO_MM + 2.5);
      if (ancho > cabe) el = { ...e, escala: e.escala * (cabe / ancho) };
    }
    const lineas = colocar(g.lineas, el, k);
    if (e.tipo === 'nombre') {
      const c = cajaDe(lineas);
      if (c && Math.min(c[3] - c[1], c[2] - c[0]) < 3) avisos.add(`«${String(nombre).replace(/\//g, ' ')}» queda muy chico: haz el nombre más grande o pártelo en dos renglones con /.`);
    }
    if (herramienta === 'corte') {
      // El calado no se recorta (la cuchilla cortaría una figura abierta): solo se avisa.
      const c = choca(lineas);
      if (c.orilla) avisos.add('Un calado se sale de la tarjeta: muévelo hacia adentro.');
      if (c.hoyo) avisos.add('Un calado toca el hoyito del listón: aléjalo un poco.');
      capas.corte.push(...lineas);
      continue;
    }
    if (herramienta === 'relleno' && g.cerrado) {
      // El relleno se recorta con la orilla segura, para que la pluma no raye fuera de la tarjeta.
      const c = choca(lineas);
      if (c.orilla) avisos.add('Una parte del diseño queda fuera de la tarjeta y no se va a dibujar.');
      if (c.hoyo) avisos.add('Un relleno toca el hoyito del listón: aléjalo un poco.');
      for (const l of lineas) { const r = recortarFigura(l, seguro); if (r) capas.relleno.push(r); }
      continue;
    }
    const destino = herramienta === 'relleno' ? 'pluma' : herramienta;
    for (const l of lineas) capas[destino].push(...recortar(l, dentro));
    if (seSale(lineas)) avisos.add('Una parte del diseño queda fuera de la tarjeta y no se va a dibujar.');
  }
  if (faltan.size) avisos.add(`La letra de la pluma no trae ${[...faltan].map((c) => `«${c}»`).join(' ')}: sale como «?». Quítalo o escríbelo de otra forma.`);
  if (t.cortar !== false) {
    capas.corte.push(aPlano(forma));
    if (hoyo) capas.corte.push(aPlano(circulo(hoyo.x, hoyo.y, hoyo.r, 40)));
  }
  return { contorno: forma, hoyo, capas, avisos: [...avisos] };
}

// ——— Acomodo en la hoja ———
/** Cuántas tarjetas caben en la hoja y dónde va el centro de cada una (mm desde la esquina de arriba). */
export function acomodarHoja({ ancho, alto, hojaAncho, hojaAlto, margen = 10, separacion = 4 }) {
  const probar = (w, h) => {
    const cols = Math.floor((hojaAncho - 2 * margen + separacion) / (w + separacion));
    const filas = Math.floor((hojaAlto - 2 * margen + separacion) / (h + separacion));
    return { cols: Math.max(0, cols), filas: Math.max(0, filas), w, h };
  };
  const a = probar(ancho, alto), b = probar(alto, ancho);
  const girar = b.cols * b.filas > a.cols * a.filas;
  const m = girar ? b : a;
  const totalW = m.cols * m.w + (m.cols - 1) * separacion, totalH = m.filas * m.h + (m.filas - 1) * separacion;
  const x0 = (hojaAncho - totalW) / 2 + m.w / 2, y0 = (hojaAlto - totalH) / 2 + m.h / 2;
  const posiciones = [];
  for (let f = 0; f < m.filas; f++) for (let c = 0; c < m.cols; c++) posiciones.push({ x: x0 + c * (m.w + separacion), y: y0 + f * (m.h + separacion) });
  return { girar, columnas: m.cols, filas: m.filas, porHoja: posiciones.length, posiciones };
}

/** Reparte las tarjetas en hojas. → [[{ tarjeta, x, y, girar }], …] */
export function repartir(tarjetas, acomodo) {
  if (!acomodo.porHoja) return [];
  const hojas = [];
  tarjetas.forEach((t, i) => {
    const n = Math.floor(i / acomodo.porHoja);
    (hojas[n] ||= []).push({ tarjeta: t, ...acomodo.posiciones[i % acomodo.porHoja], girar: acomodo.girar });
  });
  return hojas;
}

// ——— SVG ———
function moverLineas(lineas, { x, y, girar }) {
  return lineas.map((l) => {
    const o = new Array(l.length);
    for (let i = 0; i < l.length; i += 2) {
      const px = girar ? -l[i + 1] : l[i], py = girar ? l[i] : l[i + 1];
      o[i] = px + x; o[i + 1] = py + y;
    }
    return o;
  });
}

/**
 * Una hoja en SVG (milímetros). vista = true agrega papel y colores de tinta para verla en la app.
 * opciones: { vista, papel, tinta, tinta2, fondoHoja }
 */
export function svgHoja(hoja, lugares, { vista = false, papel = '#fbf8f1', tinta = '#1d1d1b', tinta2 = '#1f6f3d', titulo = 'Pez Lab' } = {}) {
  const W = hoja.ancho, H = hoja.alto;
  const capa = { pluma: [], pluma2: [], relleno: [], corte: [] };
  const papeles = [];
  for (const lugar of lugares) {
    const c = lugar.tarjeta.capas;
    for (const k of Object.keys(capa)) capa[k].push(...moverLineas(c[k], lugar));
    if (vista) papeles.push(...moverLineas([aPlano(lugar.tarjeta.contorno)], lugar));
  }
  const color = Object.fromEntries(HERRAMIENTAS.map((t) => [t.id, t.svg]));
  const g = (id, attrs, d) => (d ? `<g id="${id}" ${attrs}><path d="${d}"/></g>` : '');
  const partes = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">`,
    `<title>${titulo.replace(/[<&>"]/g, '')}</title>`,
  ];
  if (vista) {
    partes.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" stroke="#cfc8bc" stroke-width="0.4"/>`);
    partes.push(g('papel', `fill="${papel}" stroke="none"`, aCamino(papeles, 2, true)));
    partes.push(g('relleno', `fill="${tinta}" fill-rule="evenodd" stroke="none"`, aCamino(capa.relleno, 2, true)));
    partes.push(g('pluma', `fill="none" stroke="${tinta}" stroke-width="${PLUMA_MM}" stroke-linecap="round" stroke-linejoin="round"`, aCamino(capa.pluma)));
    partes.push(g('pluma2', `fill="none" stroke="${tinta2}" stroke-width="${PLUMA_MM}" stroke-linecap="round" stroke-linejoin="round"`, aCamino(capa.pluma2)));
    partes.push(g('corte', `fill="none" stroke="#d1342f" stroke-width="0.35" stroke-dasharray="1.6 1"`, caminoCorte(capa.corte)));
  } else {
    // Archivo para Bambu Suite: un color por proceso y todo ya en curvas.
    partes.push(g('pluma', `fill="none" stroke="${color.pluma}" stroke-width="0.4" stroke-linecap="round" stroke-linejoin="round"`, aCamino(capa.pluma)));
    partes.push(g('pluma2', `fill="none" stroke="${color.pluma2}" stroke-width="0.4" stroke-linecap="round" stroke-linejoin="round"`, aCamino(capa.pluma2)));
    partes.push(g('relleno', `fill="${color.relleno}" fill-rule="evenodd" stroke="none"`, aCamino(capa.relleno, 2, true)));
    partes.push(g('corte', `fill="none" stroke="${color.corte}" stroke-width="0.25"`, caminoCorte(capa.corte)));
  }
  partes.push('</svg>');
  return partes.filter(Boolean).join('\n');
}

/** Qué procesos usa una hoja (para la guía). */
export function procesosUsados(tarjetas) {
  const usados = new Set();
  for (const t of tarjetas) for (const [k, v] of Object.entries(t.capas)) if (v.length) usados.add(k);
  return HERRAMIENTAS.filter((h) => usados.has(h.id));
}

// ——— Diseños de partida (caja de 100 × 150 unidades, y hacia arriba) ———
const borde = (color = 'pluma') => ({ tipo: 'borde', x: 0, y: 0, escala: 1, giro: 0, color });
const nom = (x, y, w, h, escala = 1) => ({ tipo: 'nombre', x, y, escala, giro: 0, dato: [w, h], color: 'pluma' });
const mot = (id, x, y, escala, giro = 0, color = 'pluma') => ({ tipo: 'motivo', x, y, escala, giro, dato: id, color });
const txt = (texto, x, y, escala = 1, giro = 0, color = 'pluma') => ({ tipo: 'texto', x, y, escala, giro, dato: [texto, ''], fuente: '', color });

export const PLANTILLAS_TARJETA = [
  { id: 'para', nombre: 'Para…', elementos: [borde(), txt('Para:', 0, 40, 1.3), nom(0, 6, 78, 26), mot('arbol', 0, -40, 0.75)] },
  { id: 'feliz', nombre: 'Feliz Navidad', elementos: [txt('Feliz/Navidad', 0, 44, 1.6), mot('acebo', 0, 4, 0.75), nom(0, -42, 80, 24)] },
  { id: 'copos', nombre: 'Copos', elementos: [borde(),
    mot('copo', -30, 52, 0.42, 10), mot('copo', 31, 50, 0.36, -12), mot('copo', -33, -50, 0.34, -8), mot('copo', 32, -52, 0.4, 14),
    nom(0, 8, 80, 28), txt('Feliz Navidad', 0, -22, 0.85)] },
  { id: 'regalo', nombre: 'De parte de', elementos: [mot('regalo', 0, 36, 0.8), txt('Para {nombre}', 0, -12, 1.05), txt('De: Santa', 0, -40, 0.95, 0, 'pluma2')] },
  { id: 'reno', nombre: 'Reno', elementos: [borde(), mot('reno', 0, 28, 0.85), nom(0, -34, 78, 24)] },
  { id: 'estrella', nombre: 'Estrella rellena', elementos: [mot('estrella', 0, 40, 2.6, 0, 'relleno'), nom(0, -6, 80, 26), txt('2026', 0, -44, 1, 0, 'pluma2')] },
  { id: 'calada', nombre: 'Estrella calada', elementos: [borde(), mot('estrella', 0, 38, 2.4, 0, 'corte'), nom(0, -14, 78, 24), mot('copo', 0, -50, 0.3)] },
  { id: 'gorro', nombre: 'Gorro', elementos: [mot('gorro', -24, 46, 0.72, 18), nom(4, -2, 80, 26), txt('¡Felices fiestas!', 0, -40, 0.8)] },
  { id: 'liso', nombre: 'Solo el nombre', elementos: [borde(), nom(0, 0, 80, 28)] },
];

/** Unidades que ocupa arriba el hoyito del listón (con su orilla libre), para que el diseño no lo pise. */
export const reservaHoyo = (t) => {
  if (!t.hoyo) return 0;
  const { w, h } = medidas(t);
  const k = Math.min(w, h) / 100;
  return (HOYO.desdeArriba + HOYO.r + 2) / k;
};

/** Pone un diseño en una tarjeta de Wu × Hu unidades: lo achica si no cabe y lo baja si hay hoyito arriba. */
export function aplicarPlantillaTarjeta(p, Wu = 100, Hu = 150, redonda = false, reservaArriba = 0) {
  const libre = Hu - reservaArriba;
  const f = Math.min(1, Wu / 100, libre / 150) * (redonda ? 0.88 : 1);
  // El diseño se centra en lo que queda libre debajo del hoyito.
  const dy = -reservaArriba / 2;
  const elementos = p.elementos.map((e) => (e.tipo === 'borde' ? { ...e }
    : { ...e, x: Math.round(e.x * f * 100) / 100, y: Math.round((e.y * f + dy) * 100) / 100, escala: Math.round(e.escala * f * 1000) / 1000 }));
  return { elementos };
}
