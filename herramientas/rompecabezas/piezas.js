// Piezas de rompecabezas clásicas (con pestaña y hueco), todas distintas y que embonan.
// La forma de cada orilla viene del generador de Draradech (licencia CC0), con curvas de Bézier.
// Todo en mm, y hacia abajo, con la esquina de la imagen en (0, 0).
import { crc32 } from '../../nucleo/zip-escritor.js';

function azarCon(s) { return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Columnas y filas para unas n piezas casi cuadradas. */
export function columnasFilas(n, ancho, alto) {
  let mejor = null;
  for (let c = 1; c <= 40; c++) {
    const f = Math.max(1, Math.round(n / c));
    const err = Math.abs(Math.log((ancho / c) / (alto / f))) * 2 + Math.abs(c * f - n) / n;
    if (!mejor || err < mejor.err) mejor = { columnas: c, filas: f, err };
  }
  return { columnas: mejor.columnas, filas: mejor.filas };
}

function bezier(p0, p1, p2, p3, n, out) {
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push(u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]);
  }
}

/**
 * Corta un rectángulo en columnas × filas piezas.
 * → { piezas: [{ fila, col, contorno: [x, y, …] }], lineas: [[x, y, …]] (cortes de adentro, de orilla a orilla) }
 */
export function generarRompecabezas({ ancho, alto, columnas, filas, semilla = 1, pestana = 0.1, variacion = 0.04 }) {
  const azar = azarCon(semilla * 7919 + 13);
  const u = (a, b) => a + (b - a) * azar();
  const t = pestana, j = variacion;
  const cw = ancho / columnas, ch = alto / filas;
  // Una línea de corte completa (horizontal o vertical) hecha de tramos con pestaña.
  function linea(vertical, k, tramos) {
    const largo = vertical ? ch : cw, grueso = vertical ? cw : ch;
    let flip = false, a = 0, b = 0, c = 0, d = 0, e = u(-j, j);
    const siguiente = () => { const antes = flip; flip = azar() > 0.5; a = flip === antes ? -e : e; b = u(-j, j); c = u(-j, j); d = u(-j, j); e = u(-j, j); };
    siguiente();
    const partes = [];
    for (let i = 0; i < tramos; i++) {
      const off = i * largo;
      const P = (l, w) => (vertical ? [k * cw + w * grueso * (flip ? -1 : 1), off + l * largo] : [off + l * largo, k * ch + w * grueso * (flip ? -1 : 1)]);
      const p = [P(0, 0), P(0.2, a), P(0.5 + b + d, -t + c), P(0.5 - t + b, t + c), P(0.5 - 2 * t + b - d, 3 * t + c),
        P(0.5 + 2 * t + b - d, 3 * t + c), P(0.5 + t + b, t + c), P(0.5 + b + d, -t + c), P(0.8, e), P(1, 0)];
      const tramo = [...p[0]];
      bezier(p[0], p[1], p[2], p[3], 10, tramo);
      bezier(p[3], p[4], p[5], p[6], 12, tramo);
      bezier(p[6], p[7], p[8], p[9], 10, tramo);
      partes.push(tramo);
      siguiente();
    }
    return partes;
  }
  const h = []; // h[r][c]: orilla de arriba de la fila r (r = 1..filas-1)
  const v = []; // v[c][r]: orilla izquierda de la columna c (c = 1..columnas-1)
  for (let r = 1; r < filas; r++) h[r] = linea(false, r, columnas);
  for (let c = 1; c < columnas; c++) v[c] = linea(true, c, filas);
  const invertir = (l) => { const o = []; for (let i = l.length - 2; i >= 0; i -= 2) o.push(l[i], l[i + 1]); return o; };
  const recta = (x0, y0, x1, y1) => [x0, y0, x1, y1];
  const piezas = [];
  for (let r = 0; r < filas; r++) for (let c = 0; c < columnas; c++) {
    const arriba = r > 0 ? h[r][c] : recta(c * cw, 0, (c + 1) * cw, 0);
    const derecha = c < columnas - 1 ? v[c + 1][r] : recta((c + 1) * cw, r * ch, (c + 1) * cw, (r + 1) * ch);
    const abajo = invertir(r < filas - 1 ? h[r + 1][c] : recta(c * cw, (r + 1) * ch, (c + 1) * cw, (r + 1) * ch));
    const izquierda = invertir(c > 0 ? v[c][r] : recta(c * cw, r * ch, c * cw, (r + 1) * ch));
    const contorno = [...arriba, ...derecha.slice(2), ...abajo.slice(2), ...izquierda.slice(2, -2)];
    piezas.push({ fila: r, col: c, contorno });
  }
  const unir = (tramos) => tramos.reduce((acc, tr, i) => (i ? acc.concat(tr.slice(2)) : tr.slice()), []);
  const lineas = [...h.filter(Boolean).map(unir), ...v.filter(Boolean).map(unir)];
  return { ancho, alto, columnas, filas, cw, ch, piezas, lineas };
}

/** Una línea con grosor (para restar el corte en 3D). Las puntas se alargan para que corten de orilla a orilla. */
export function lineaAPoligono(l, grosor, alargar = 2) {
  const n = l.length / 2;
  const p = [];
  for (let i = 0; i < n; i++) p.push([l[i * 2], l[i * 2 + 1]]);
  const ext = (a, b) => { const dx = a[0] - b[0], dy = a[1] - b[1], L = Math.hypot(dx, dy) || 1; return [a[0] + (dx / L) * alargar, a[1] + (dy / L) * alargar]; };
  p[0] = ext(p[0], p[1]); p[n - 1] = ext(p[n - 1], p[n - 2]);
  const izq = [], der = [];
  const g = grosor / 2;
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L;
    izq.push(p[i][0] + nx * g, p[i][1] + ny * g);
    der.push(p[i][0] - nx * g, p[i][1] - ny * g);
  }
  const vuelta = [];
  for (let i = der.length - 2; i >= 0; i -= 2) vuelta.push(der[i], der[i + 1]);
  return [...izq, ...vuelta];
}

const n3 = (v) => Math.round(v * 1000) / 1000;
export const caminoCerrado = (l) => { let d = `M${n3(l[0])} ${n3(l[1])}`; for (let i = 2; i < l.length; i += 2) d += `L${n3(l[i])} ${n3(l[i + 1])}`; return d + 'Z'; };
export const caminoAbierto = (l) => { let d = `M${n3(l[0])} ${n3(l[1])}`; for (let i = 2; i < l.length; i += 2) d += `L${n3(l[i])} ${n3(l[i + 1])}`; return d; };
const svgMM = (W, H, cuerpo) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n3(W)}mm" height="${n3(H)}mm" viewBox="0 0 ${n3(W)} ${n3(H)}">${cuerpo}</svg>`;

/** Los cortes con su grosor, cada uno en su propio camino (OpenSCAD los une). */
export const svgCortes = (r, holgura) => svgMM(r.ancho, r.alto, r.lineas.map((l) => `<path d="${caminoCerrado(lineaAPoligono(l, holgura))}"/>`).join(''));
/** Zonas de un color (lazos en mm). */
export const svgZonas = (lazos, W, H) => svgMM(W, H, `<path fill-rule="evenodd" d="${lazos.map(caminoCerrado).join('')}"/>`);
/** Para la cuchilla: cortes de adentro y la orilla, en rojo. */
export function svgCartulina(r) {
  const borde = `M0 0L${n3(r.ancho)} 0L${n3(r.ancho)} ${n3(r.alto)}L0 ${n3(r.alto)}Z`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n${svgMM(r.ancho, r.alto, `<g id="corte" fill="none" stroke="#ff0000" stroke-width="0.25">${r.lineas.map((l) => `<path d="${caminoAbierto(l)}"/>`).join('')}<path d="${borde}"/></g>`)}`;
}

/**
 * Le pone al PNG los puntos por pulgada (pedazo pHYs). Sin eso, Bambu Suite y Windows lo abren a 72 o 96 dpi
 * y la imagen sale 3 o 4 veces más grande que los cortes.
 */
export function pngConDPI(png, dpi = 300) {
  const firma = [137, 80, 78, 71, 13, 10, 26, 10];
  if (png.length < 33 || firma.some((b, i) => png[i] !== b)) return png;
  const ppm = Math.round(dpi / 0.0254);
  const pedazo = new Uint8Array(21);
  const dv = new DataView(pedazo.buffer);
  dv.setUint32(0, 9);
  pedazo.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  dv.setUint32(8, ppm); dv.setUint32(12, ppm); pedazo[16] = 1; // por metro
  dv.setUint32(17, crc32(pedazo.subarray(4, 17)));
  const tras = 33; // firma (8) + IHDR (25): pHYs va antes de los datos de la imagen
  const out = new Uint8Array(png.length + 21);
  out.set(png.subarray(0, tras)); out.set(pedazo, tras); out.set(png.subarray(tras), tras + 21);
  return out;
}

export function dentro(x, y, l) {
  let d = false;
  for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) {
    const xi = l[i], yi = l[i + 1], xj = l[j], yj = l[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}

/** Parte una malla en sus pedazos sueltos (los que no comparten vértices). */
export function separarMalla(malla) {
  const nV = malla.vertices.length / 3, t = malla.indices;
  const padre = new Int32Array(nV).map((_, i) => i);
  const raiz = (a) => { while (padre[a] !== a) { padre[a] = padre[padre[a]]; a = padre[a]; } return a; };
  for (let i = 0; i < t.length; i += 3) {
    const a = raiz(t[i]), b = raiz(t[i + 1]), c = raiz(t[i + 2]);
    padre[b] = a; padre[raiz(c)] = a;
  }
  const grupos = new Map();
  for (let i = 0; i < t.length; i += 3) {
    const g = raiz(t[i]);
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g).push(t[i], t[i + 1], t[i + 2]);
  }
  return [...grupos.values()].map((tri) => {
    const mapa = new Map(), verts = [], idx = new Uint32Array(tri.length);
    tri.forEach((v, i) => {
      let n = mapa.get(v);
      if (n === undefined) { n = verts.length / 3; mapa.set(v, n); verts.push(malla.vertices[v * 3], malla.vertices[v * 3 + 1], malla.vertices[v * 3 + 2]); }
      idx[i] = n;
    });
    return { vertices: Float32Array.from(verts), indices: idx };
  });
}

/** Un punto que de seguro está dentro de un pedazo: el centro de su triángulo más grande. */
export function puntoDentro(malla) {
  const v = malla.vertices, t = malla.indices;
  let mejor = 0, pt = [v[0], v[1]];
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
    const area = Math.abs((v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (v[b + 1] - v[a + 1]));
    if (area > mejor) { mejor = area; pt = [(v[a] + v[b] + v[c]) / 3, (v[a + 1] + v[b + 1] + v[c + 1]) / 3]; }
  }
  return pt;
}
