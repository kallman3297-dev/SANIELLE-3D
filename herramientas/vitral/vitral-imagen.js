// Convierte una imagen en un vitral: zonas de color (celdas para la resina) separadas por líneas (el marco).
// No usa nada del navegador: recibe los pixeles ({ width, height, data } RGBA) y regresa contornos en mm.

export const DETALLES = {
  poco: { area: 40, filtro: 2, nombre: 'Poco' },   // área mínima de una celda en mm² y pasadas de limpieza
  medio: { area: 14, filtro: 1, nombre: 'Medio' },
  mucho: { area: 5, filtro: 1, nombre: 'Mucho' },
};
export const MAX_PX = 640;
const CELDA_MINIMA_MM2 = 1.5; // pedacitos más chicos que esto se rellenan de línea
const CELDA_ANGOSTA_MM = 1;   // y las rendijas más angostas que esto (no se pueden llenar de resina)

/** Tamaño de trabajo: hasta MAX_PX pixeles y no más de 5 por mm. */
export function medidasTrabajo(w, h, anchoMM, maxPx = MAX_PX) {
  const altoMM = (anchoMM * h) / w;
  const pxPorMM = Math.min(5, maxPx / Math.max(anchoMM, altoMM));
  const W = Math.max(8, Math.round(anchoMM * pxPorMM));
  const H = Math.max(8, Math.round(altoMM * pxPorMM));
  return { W, H, altoMM, mmPorPx: anchoMM / W };
}

// ——— Color ———
function semilla(s) { return () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const fLab = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
function aLab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const x = fLab((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
  const y = fLab(R * 0.2126 + G * 0.7152 + B * 0.0722);
  const z = fLab((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export const aHex = ([r, g, b]) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** k-medias en Lab. Regresa la etiqueta de cada pixel (-1 = transparente) y la paleta en RGB. */
function cuantizar(img, k, azar) {
  const n = img.width * img.height, d = img.data;
  const lab = new Float32Array(n * 3);
  const opaco = new Uint8Array(n);
  const indices = [];
  for (let i = 0; i < n; i++) {
    if (d[i * 4 + 3] < 128) continue;
    opaco[i] = 1; indices.push(i);
    const [L, A, B] = aLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    lab[i * 3] = L; lab[i * 3 + 1] = A; lab[i * 3 + 2] = B;
  }
  const etiquetas = new Int32Array(n).fill(-1);
  if (!indices.length) return { etiquetas, paleta: [] };
  const paso = Math.max(1, Math.floor(indices.length / 15000));
  const muestra = indices.filter((_, i) => i % paso === 0);
  const dist = (i, c) => { const a = lab[i * 3] - c[0], b = lab[i * 3 + 1] - c[1], e = lab[i * 3 + 2] - c[2]; return a * a + b * b + e * e; };
  // k-means++
  const primero = muestra[Math.floor(azar() * muestra.length)];
  const centros = [Array.from(lab.slice(primero * 3, primero * 3 + 3))];
  const dmin = new Float64Array(muestra.length).fill(Infinity);
  while (centros.length < k) {
    let total = 0;
    const c = centros[centros.length - 1];
    for (let j = 0; j < muestra.length; j++) { dmin[j] = Math.min(dmin[j], dist(muestra[j], c)); total += dmin[j]; }
    if (total <= 1e-9) break;
    let r = azar() * total, j = 0;
    while (j < muestra.length - 1 && (r -= dmin[j]) > 0) j++;
    centros.push(Array.from(lab.slice(muestra[j] * 3, muestra[j] * 3 + 3)));
  }
  const cercano = (i) => { let mejor = 0, md = Infinity; for (let c = 0; c < centros.length; c++) { const v = dist(i, centros[c]); if (v < md) { md = v; mejor = c; } } return mejor; };
  const iterar = () => {
    for (let it = 0; it < 12; it++) {
      const suma = centros.map(() => [0, 0, 0, 0]);
      for (const i of muestra) { const c = cercano(i), s = suma[c]; s[0] += lab[i * 3]; s[1] += lab[i * 3 + 1]; s[2] += lab[i * 3 + 2]; s[3]++; }
      let mueve = 0;
      suma.forEach((s, c) => { if (s[3]) { const nuevo = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; mueve += Math.abs(nuevo[0] - centros[c][0]) + Math.abs(nuevo[1] - centros[c][1]); centros[c] = nuevo; } });
      if (mueve < 0.05) break;
    }
  };
  iterar();
  // Si dos colores quedaron casi iguales, uno se va al color que peor quedó representado
  // (así no se pierde un detalle chico, como un brillo blanco).
  for (let ronda = 0; ronda < 4; ronda++) {
    let par = null;
    for (let a = 0; a < centros.length && !par; a++) for (let b = a + 1; b < centros.length; b++) {
      const dd = (centros[a][0] - centros[b][0]) ** 2 + (centros[a][1] - centros[b][1]) ** 2 + (centros[a][2] - centros[b][2]) ** 2;
      if (dd < 12 * 12) { par = b; break; }
    }
    if (par === null) break;
    let lejos = -1, max = 0;
    for (const i of muestra) { const v = dist(i, centros[cercano(i)]); if (v > max) { max = v; lejos = i; } }
    if (lejos < 0 || max < 15 * 15) break;
    centros[par] = Array.from(lab.slice(lejos * 3, lejos * 3 + 3));
    iterar();
  }
  const rgb = centros.map(() => [0, 0, 0, 0]);
  for (const i of indices) { const c = cercano(i); etiquetas[i] = c; const s = rgb[c]; s[0] += d[i * 4]; s[1] += d[i * 4 + 1]; s[2] += d[i * 4 + 2]; s[3]++; }
  // Quitar colores vacíos
  const mapa = new Int32Array(centros.length).fill(-1);
  const paleta = [];
  rgb.forEach((s, c) => { if (s[3]) { mapa[c] = paleta.length; paleta.push([s[0] / s[3], s[1] / s[3], s[2] / s[3]]); } });
  for (let i = 0; i < n; i++) if (etiquetas[i] >= 0) etiquetas[i] = mapa[etiquetas[i]];
  return { etiquetas, paleta };
}

/** Cada pixel toma el color que más se repite a su alrededor (quita el ruido). */
function filtroMayoria(et, W, H, k) {
  const out = new Int32Array(et.length);
  const cuenta = new Int32Array(k + 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    cuenta.fill(0);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      cuenta[et[yy * W + xx] + 1]++;
    }
    let mejor = et[y * W + x], max = cuenta[mejor + 1];
    for (let c = 0; c <= k; c++) if (cuenta[c] > max) { max = cuenta[c]; mejor = c - 1; }
    out[y * W + x] = mejor;
  }
  return out;
}

/** Zonas conectadas (4 vecinos) del mismo color. */
function componentes(et, W, H) {
  const comp = new Int32Array(et.length).fill(-1);
  const color = [], area = [], borde = [];
  const pila = new Int32Array(et.length);
  for (let i = 0; i < et.length; i++) {
    if (comp[i] >= 0) continue;
    const id = color.length, c = et[i];
    let top = 0, a = 0, toca = false;
    pila[top++] = i; comp[i] = id;
    while (top) {
      const p = pila[--top]; a++;
      const x = p % W, y = (p - x) / W;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) toca = true;
      if (x > 0 && comp[p - 1] < 0 && et[p - 1] === c) { comp[p - 1] = id; pila[top++] = p - 1; }
      if (x < W - 1 && comp[p + 1] < 0 && et[p + 1] === c) { comp[p + 1] = id; pila[top++] = p + 1; }
      if (y > 0 && comp[p - W] < 0 && et[p - W] === c) { comp[p - W] = id; pila[top++] = p - W; }
      if (y < H - 1 && comp[p + W] < 0 && et[p + W] === c) { comp[p + W] = id; pila[top++] = p + W; }
    }
    color.push(c); area.push(a); borde.push(toca);
  }
  return { comp, color, area, borde };
}

/** Une las zonas chiquitas a la vecina con la que comparten más orilla. */
function unirChicas(et, W, H, minimo) {
  for (let pasada = 0; pasada < 8; pasada++) {
    const { comp, color, area } = componentes(et, W, H);
    const nC = color.length;
    const vecinos = new Map();
    const sumar = (a, b) => {
      if (area[a] < minimo && color[a] >= 0) { const k = a * nC + b; vecinos.set(k, (vecinos.get(k) || 0) + 1); }
      if (area[b] < minimo && color[b] >= 0) { const k = b * nC + a; vecinos.set(k, (vecinos.get(k) || 0) + 1); }
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (x < W - 1 && comp[p] !== comp[p + 1]) sumar(comp[p], comp[p + 1]);
      if (y < H - 1 && comp[p] !== comp[p + W]) sumar(comp[p], comp[p + W]);
    }
    const mejor = new Map();
    for (const [k, v] of vecinos) {
      const a = Math.floor(k / nC), b = k - a * nC;
      const m = mejor.get(a);
      if (!m || v > m[1] || (v === m[1] && area[b] > area[m[0]])) mejor.set(a, [b, v]);
    }
    if (!mejor.size) return et;
    const nuevoColor = color.slice();
    // De la más chica a la más grande, para que no se pasen el color entre dos chicas.
    [...mejor.keys()].sort((a, b) => area[a] - area[b]).forEach((a) => { nuevoColor[a] = nuevoColor[mejor.get(a)[0]]; });
    let cambios = 0;
    for (let i = 0; i < et.length; i++) { const c = nuevoColor[comp[i]]; if (c !== et[i]) { et[i] = c; cambios++; } }
    if (!cambios) return et;
  }
  return et;
}

/**
 * Une con puentes (del grueso de la línea) los pedazos del marco que quedaron sueltos:
 * figuras separadas y "islas" (una figura dentro de otra sin tocarse). Sin puentes, el marco
 * sale en varios pedazos y no se puede llenar sobre cinta. Va del más grande al más cercano
 * cada vez (árbol): ningún puente cierra un ciclo, así que ninguna celda se parte en dos.
 * campo: positivo = línea. Lo modifica. Regresa cuántos puentes puso.
 */
function unirPedazos(campo, W, H, h, maximo = 400) {
  const solido = new Int32Array(W * H);
  for (let i = 0; i < campo.length; i++) solido[i] = campo[i] > 0 ? 1 : -1;
  const { comp, color, area } = componentes(solido, W, H);
  const piezas = [];
  color.forEach((c, id) => { if (c === 1) piezas.push(id); });
  if (piezas.length < 2) return 0;
  const unido = new Uint8Array(W * H);
  const conectada = new Uint8Array(color.length);
  const juntar = (c) => { conectada[c] = 1; for (let i = 0; i < comp.length; i++) if (comp[i] === c) unido[i] = 1; };
  juntar(piezas.reduce((a, b) => (area[b] > area[a] ? b : a)));
  let puestos = 0;
  for (let vuelta = 1; vuelta < piezas.length && puestos < maximo; vuelta++) {
    const dist = distancias(unido, W, H);
    let p = -1, dmin = Infinity;
    for (let i = 0; i < comp.length; i++) { const c = comp[i]; if (color[c] === 1 && !conectada[c] && dist[i] < dmin) { dmin = dist[i]; p = i; } }
    if (p < 0) break;
    const px = p % W, py = (p - px) / W;
    let q = p, qd = Infinity;
    for (let i = 0; i < unido.length; i++) {
      if (!unido[i]) continue;
      const x = i % W, y = (i - x) / W, dd = (x - px) * (x - px) + (y - py) * (y - py);
      if (dd < qd) { qd = dd; q = i; }
    }
    const qx = q % W, qy = (q - qx) / W;
    const dx = px - qx, dy = py - qy, L2 = dx * dx + dy * dy || 1, rr = Math.ceil(h) + 1;
    for (let y = Math.max(0, Math.min(py, qy) - rr); y <= Math.min(H - 1, Math.max(py, qy) + rr); y++) {
      for (let x = Math.max(0, Math.min(px, qx) - rr); x <= Math.min(W - 1, Math.max(px, qx) + rr); x++) {
        const t = Math.max(0, Math.min(1, ((x - qx) * dx + (y - qy) * dy) / L2));
        const v = h - 0.5 - Math.hypot(x - qx - t * dx, y - qy - t * dy);
        const i = y * W + x;
        if (v > campo[i]) campo[i] = v;
        if (v > 0) unido[i] = 1;
      }
    }
    juntar(comp[p]);
    puestos++;
  }
  return puestos;
}

// ——— Distancias (transformada euclidiana exacta, Felzenszwalb) ———
function dt1(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s;
    do { const r = v[k]; s = (f[q] + q * q - (f[r] + r * r)) / (2 * q - 2 * r); } while (s <= z[k] && --k >= 0);
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[q] = (q - r) * (q - r) + f[r]; }
}
/** Distancia (en pixeles) de cada pixel al pixel fuente más cercano. */
export function distancias(fuente, W, H) {
  const INF = 1e20, n = Math.max(W, H);
  const g = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = fuente[i] ? 0 : INF;
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = g[y * W + x];
    dt1(f, H, d, v, z);
    for (let y = 0; y < H; y++) g[y * W + x] = d[y];
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = g[y * W + x];
    dt1(f, W, d, v, z);
    for (let x = 0; x < W; x++) g[y * W + x] = Math.sqrt(d[x]);
  }
  return g;
}

// ——— Contornos (marching squares con interpolación) ———
/** Curvas cerradas donde el campo cruza 0 (adentro = positivo). Coordenadas en pixeles (centro del pixel = entero). */
export function contornos(campo, W, H) {
  const sig = new Int32Array(2 * W * H).fill(-1);
  const px = new Float64Array(2 * W * H), py = new Float64Array(2 * W * H);
  const hId = (i, j) => (j * W + i) * 2, vId = (i, j) => (j * W + i) * 2 + 1;
  const punto = (e, x0, y0, x1, y1, f0, f1) => { const t = f0 / (f0 - f1); px[e] = x0 + (x1 - x0) * t; py[e] = y0 + (y1 - y0) * t; };
  const seg = (a, b) => { sig[a] = b; };
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const fa = campo[j * W + i], fb = campo[j * W + i + 1], fc = campo[(j + 1) * W + i + 1], fd = campo[(j + 1) * W + i];
    const caso = (fa > 0 ? 1 : 0) | (fb > 0 ? 2 : 0) | (fc > 0 ? 4 : 0) | (fd > 0 ? 8 : 0);
    if (caso === 0 || caso === 15) continue;
    const T = hId(i, j), B = hId(i, j + 1), L = vId(i, j), R = vId(i + 1, j);
    if ((fa > 0) !== (fb > 0)) punto(T, i, j, i + 1, j, fa, fb);
    if ((fd > 0) !== (fc > 0)) punto(B, i, j + 1, i + 1, j + 1, fd, fc);
    if ((fa > 0) !== (fd > 0)) punto(L, i, j, i, j + 1, fa, fd);
    if ((fb > 0) !== (fc > 0)) punto(R, i + 1, j, i + 1, j + 1, fb, fc);
    const centro = (fa + fb + fc + fd) / 4 > 0;
    switch (caso) {
      case 1: seg(L, T); break; case 2: seg(T, R); break; case 4: seg(R, B); break; case 8: seg(B, L); break;
      case 3: seg(L, R); break; case 6: seg(T, B); break; case 12: seg(R, L); break; case 9: seg(B, T); break;
      case 7: seg(L, B); break; case 11: seg(B, R); break; case 13: seg(R, T); break; case 14: seg(T, L); break;
      case 5: if (centro) { seg(R, T); seg(L, B); } else { seg(L, T); seg(R, B); } break;
      case 10: if (centro) { seg(T, L); seg(B, R); } else { seg(T, R); seg(B, L); } break;
      default: break;
    }
  }
  const lazos = [];
  for (let e = 0; e < sig.length; e++) {
    if (sig[e] < 0) continue;
    const l = [];
    let a = e;
    while (sig[a] >= 0) { l.push(px[a], py[a]); const b = sig[a]; sig[a] = -1; a = b; }
    if (l.length >= 6) lazos.push(l);
  }
  return lazos;
}

const areaLazo = (l) => { let a = 0; for (let i = 0; i < l.length; i += 2) { const j = (i + 2) % l.length; a += l[i] * l[j + 1] - l[j] * l[i + 1]; } return a / 2; };
function suavizar(l, pasadas = 2) {
  let p = l;
  for (let k = 0; k < pasadas; k++) {
    const n = p.length / 2, q = new Array(p.length);
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n;
      q[i * 2] = 0.25 * p[a * 2] + 0.5 * p[i * 2] + 0.25 * p[b * 2];
      q[i * 2 + 1] = 0.25 * p[a * 2 + 1] + 0.5 * p[i * 2 + 1] + 0.25 * p[b * 2 + 1];
    }
    p = q;
  }
  return p;
}
function simplificarLazo(l, tol) {
  const n = l.length / 2;
  if (n < 8) return l;
  // Partir en el punto más lejano del primero y simplificar cada mitad.
  let k = 0, max = -1;
  for (let i = 1; i < n; i++) { const d = Math.hypot(l[i * 2] - l[0], l[i * 2 + 1] - l[1]); if (d > max) { max = d; k = i; } }
  const quedan = new Uint8Array(n); quedan[0] = 1; quedan[k] = 1;
  const rdp = (a, b) => {
    const pila = [[a, b]];
    while (pila.length) {
      const [s, e] = pila.pop();
      const ax = l[s * 2], ay = l[s * 2 + 1], bx = l[(e % n) * 2], by = l[(e % n) * 2 + 1];
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
      let m = -1, idx = -1;
      for (let i = s + 1; i < e; i++) { const d = Math.abs((l[i * 2] - ax) * dy - (l[i * 2 + 1] - ay) * dx) / L; if (d > m) { m = d; idx = i; } }
      if (m > tol) { quedan[idx] = 1; pila.push([s, idx], [idx, e]); }
    }
  };
  rdp(0, k); rdp(k, n);
  const out = [];
  for (let i = 0; i < n; i++) if (quedan[i]) out.push(l[i * 2], l[i * 2 + 1]);
  return out;
}

/**
 * Todo el proceso.
 * img: { width, height, data } ya al tamaño de trabajo (medidasTrabajo).
 * opciones: { anchoMM, colores, detalle, linea (mm), quitarFondo, semilla }
 */
export function hacerVitral(img, { anchoMM = 120, colores = 6, detalle = 'medio', linea = 1.6, quitarFondo = false, lineasDelDibujo = false, unir = true, semilla: s = 7 } = {}) {
  const W = img.width, H = img.height;
  const mm = anchoMM / W;                 // mm por pixel
  const det = DETALLES[detalle] || DETALLES.medio;
  const azar = semilla(s);
  // 1) Colores (con las líneas del dibujo se pide uno más: el negro de las líneas)
  let { etiquetas: et, paleta } = cuantizar(img, Math.max(2, Math.min(13, colores + (lineasDelDibujo ? 1 : 0))), azar);
  for (let i = 0; i < det.filtro; i++) et = filtroMayoria(et, W, H, paleta.length);
  // Líneas del dibujo: el color más oscuro (si de veras es oscuro) se vuelve marco, no celda.
  const trazo = new Uint8Array(W * H);
  if (lineasDelDibujo && paleta.length > 1) {
    const luz = paleta.map(([r, g, b]) => aLab(r, g, b)[0]);
    const oscuro = luz.indexOf(Math.min(...luz));
    if (luz[oscuro] < 40) {
      for (let i = 0; i < et.length; i++) if (et[i] === oscuro) { trazo[i] = 1; et[i] = -2; }
    }
  }
  // 2) Fondo: el color que más toca la orilla, en las zonas que tocan la orilla
  let colorFondo = null;
  if (quitarFondo && paleta.length > 1) {
    const cuenta = new Int32Array(paleta.length);
    for (let x = 0; x < W; x++) { for (const y of [0, H - 1]) { const c = et[y * W + x]; if (c >= 0) cuenta[c]++; } }
    for (let y = 0; y < H; y++) { for (const x of [0, W - 1]) { const c = et[y * W + x]; if (c >= 0) cuenta[c]++; } }
    // Si la orilla ya es transparente (PNG sin fondo), no hay fondo que quitar.
    if (Math.max(...cuenta) > 0) {
      colorFondo = cuenta.indexOf(Math.max(...cuenta));
      const { comp, color, borde } = componentes(et, W, H);
      for (let i = 0; i < et.length; i++) if (color[comp[i]] === colorFondo && borde[comp[i]]) et[i] = -1;
    }
  }
  // 3) Sin manchitas
  et = unirChicas(et, W, H, Math.max(4, Math.round(det.area / (mm * mm))));
  const { comp: region } = componentes(et, W, H);
  // 4) Rejilla con margen (afuera de la imagen = fuera) y líneas sobre cada orilla entre zonas
  const h = linea / mm / 2;                          // media línea en pixeles
  const M = Math.ceil(h) + 3;
  const PW = W + 2 * M, PH = H + 2 * M;
  const TRAZO = -3;
  const reg = new Int32Array(PW * PH).fill(-1);
  const trazoP = new Uint8Array(PW * PH);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y + M) * PW + x + M;
    if (et[y * W + x] >= 0) reg[q] = region[y * W + x];
    else if (et[y * W + x] === -2) { reg[q] = TRAZO; trazoP[q] = 1; }
  }
  const orilla = new Uint8Array(PW * PH);
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const p = y * PW + x;
    // Junto a una línea del dibujo no se agrega otra: la del dibujo ya separa.
    if (x < PW - 1 && reg[p] !== reg[p + 1] && reg[p] !== TRAZO && reg[p + 1] !== TRAZO) { orilla[p] = 1; orilla[p + 1] = 1; }
    if (y < PH - 1 && reg[p] !== reg[p + PW] && reg[p] !== TRAZO && reg[p + PW] !== TRAZO) { orilla[p] = 1; orilla[p + PW] = 1; }
  }
  const dOrilla = distancias(orilla, PW, PH);
  const campo = new Float64Array(PW * PH);
  for (let i = 0; i < campo.length; i++) campo[i] = h - 0.5 - dOrilla[i];
  if (trazo.some(Boolean)) {
    // Las líneas del dibujo se engrosan lo justo para que se puedan imprimir.
    const hb = Math.max(0.6, linea / 4) / mm;
    const dTrazo = distancias(trazoP, PW, PH);
    for (let i = 0; i < campo.length; i++) campo[i] = Math.max(campo[i], hb - 0.5 - dTrazo[i]);
  }
  // 4b) Un solo marco: las figuras sueltas y las islas se unen con puentes de línea.
  const puentes = unir ? unirPedazos(campo, PW, PH, h) : 0;
  // 5) Celdas: lo de adentro que no es línea. Los pedacitos se rellenan.
  const interior = new Int32Array(PW * PH).fill(-1);
  for (let i = 0; i < campo.length; i++) if (reg[i] >= 0 && campo[i] <= 0) interior[i] = reg[i];
  const ci = componentes(interior, PW, PH);
  const minCelda = CELDA_MINIMA_MM2 / (mm * mm);
  for (let i = 0; i < campo.length; i++) {
    const c = ci.comp[i];
    if (interior[i] >= 0 && ci.area[c] < minCelda) { campo[i] = 0.5; interior[i] = -1; }
  }
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) if (x < 2 || y < 2 || x >= PW - 2 || y >= PH - 2) campo[y * PW + x] = -1;
  // 6) Centro de cada celda (el punto más lejos de las líneas) para poner su número
  const noInterior = new Uint8Array(PW * PH);
  for (let i = 0; i < noInterior.length; i++) noInterior[i] = interior[i] < 0 ? 1 : 0;
  const dCentro = distancias(noInterior, PW, PH);
  const celdasMap = new Map();
  for (let i = 0; i < interior.length; i++) {
    if (interior[i] < 0) continue;
    const c = ci.comp[i];
    let cel = celdasMap.get(c);
    if (!cel) { cel = { color: et[((Math.floor(i / PW) - M) * W) + (i % PW) - M], area: 0, mejor: -1, r: 0 }; celdasMap.set(c, cel); }
    cel.area++;
    if (dCentro[i] > cel.r) { cel.r = dCentro[i]; cel.mejor = i; }
  }
  // Las rendijas (celdas muy angostas en todo su largo) también se rellenan de línea.
  const angostas = new Set();
  for (const [c, cel] of celdasMap) if (cel.r * mm * 2 < CELDA_ANGOSTA_MM) angostas.add(c);
  if (angostas.size) {
    for (let i = 0; i < interior.length; i++) if (interior[i] >= 0 && angostas.has(ci.comp[i])) { campo[i] = 0.5; interior[i] = -1; }
    for (const c of angostas) celdasMap.delete(c);
  }
  const aMM = (px, py) => [(px - M + 0.5) * mm, (py - M + 0.5) * mm];
  const celdas = [...celdasMap.values()].map((c) => {
    const [x, y] = aMM(c.mejor % PW, Math.floor(c.mejor / PW));
    return { color: c.color, area: c.area * mm * mm, x, y, r: c.r * mm };
  }).sort((a, b) => a.y - b.y || a.x - b.x);
  // 7) Contornos en mm: líneas y silueta (todo lo que es pieza: celdas + líneas)
  const aLazosMM = (lazos, tol = 0.25) => lazos
    .map((l) => simplificarLazo(suavizar(l), tol).map((v, i) => (v - M + 0.5) * mm))
    .filter((l) => l.length >= 6 && Math.abs(areaLazo(l)) > 0.05);
  const lineas = aLazosMM(contornos(campo, PW, PH));
  const pieza = new Float64Array(PW * PH);
  for (let i = 0; i < pieza.length; i++) pieza[i] = reg[i] >= 0 ? Math.max(0.5, campo[i]) : campo[i];
  const silueta = aLazosMM(contornos(pieza, PW, PH));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of silueta) for (let i = 0; i < l.length; i += 2) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); y0 = Math.min(y0, l[i + 1]); y1 = Math.max(y1, l[i + 1]); }
  // 8) Solo los colores que quedaron en alguna celda, numerados 1, 2, 3…
  const usado = paleta.map(() => 0);
  for (const c of celdas) usado[c.color] += c.area;
  const nuevo = paleta.map(() => -1);
  const paletaUsada = [];
  usado.forEach((a, i) => { if (a > 0) { nuevo[i] = paletaUsada.length; paletaUsada.push(paleta[i]); } });
  for (const c of celdas) c.color = nuevo[c.color];
  for (let i = 0; i < et.length; i++) et[i] = et[i] >= 0 ? nuevo[et[i]] : (et[i] === -2 ? -1 : et[i]);
  paleta = paletaUsada;
  const areaColor = paleta.map(() => 0);
  for (const c of celdas) areaColor[c.color] += c.area;
  if (colorFondo !== null) colorFondo = nuevo[colorFondo];
  // Lugar del hoyito para colgar: lo más alto de la pieza, cerca del centro.
  // Si en medio no hay pieza (dos figuras a los lados), el punto de la orilla más cercano al centro de arriba:
  // el aro siempre toca la pieza.
  // (Se revisan los tramos, no solo las esquinas: la orilla de arriba de un rectángulo es un solo tramo.)
  const cx = (x0 + x1) / 2, banda = (x1 - x0) * 0.2;
  let asa = null, cercano = null, dCercano = Infinity;
  const probar = (x, y) => {
    if (Math.abs(x - cx) <= banda && (!asa || y < asa[1] - 0.05 || (y < asa[1] + 0.05 && Math.abs(x - cx) < Math.abs(asa[0] - cx)))) asa = [x, y];
  };
  for (const l of silueta) for (let i = 0; i < l.length; i += 2) {
    const j = (i + 2) % l.length;
    const ax = l[i], ay = l[i + 1], bx = l[j], by = l[j + 1];
    probar(ax, ay);
    // Dónde el tramo cruza el centro y las orillas de la banda
    for (const x of [cx, cx - banda, cx + banda]) if ((ax - x) * (bx - x) < 0) probar(x, ay + ((by - ay) * (x - ax)) / (bx - ax));
    // Punto del tramo más cercano al centro de arriba
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((cx - ax) * dx + (y0 - ay) * dy) / (dx * dx + dy * dy || 1)));
    const px = ax + t * dx, py = ay + t * dy, dd = (px - cx) ** 2 + (py - y0) ** 2;
    if (dd < dCercano) { dCercano = dd; cercano = [px, py]; }
  }
  return {
    W, H, mmPorPx: mm, anchoMM, altoMM: H * mm, linea,
    paleta: paleta.map((c) => ({ rgb: c, hex: aHex(c) })),
    colorFondo,
    etiquetas: et, // color de cada pixel (-1 = fuera), para pintar la vista previa
    celdas, lineas, silueta,
    caja: [x0, y0, x1, y1],
    areaColor,
    asa: asa || cercano || [cx, y0],
    puentes,
  };
}

/**
 * Solo los colores (sin líneas), para imprimir la imagen a colores con el AMS (rompecabezas).
 * El color que más ocupa es el fondo: va en toda la pieza y los demás encima.
 * → { paleta, fondo, zonas: [{ color, lazos }], etiquetas, W, H, mmPorPx }
 */
export function regionesDeColor(img, { anchoMM = 200, colores = 4, detalle = 'medio', semilla: s = 7 } = {}) {
  const W = img.width, H = img.height;
  const mm = anchoMM / W;
  const det = DETALLES[detalle] || DETALLES.medio;
  let { etiquetas: et, paleta } = cuantizar(img, Math.max(1, Math.min(12, colores)), semilla(s));
  for (let i = 0; i < det.filtro; i++) et = filtroMayoria(et, W, H, paleta.length);
  et = unirChicas(et, W, H, Math.max(4, Math.round(det.area / (mm * mm))));
  const cuenta = paleta.map(() => 0);
  for (const c of et) if (c >= 0) cuenta[c]++;
  const fondo = cuenta.indexOf(Math.max(...cuenta));
  for (let i = 0; i < et.length; i++) if (et[i] < 0) et[i] = fondo;
  const M = 3, PW = W + 2 * M, PH = H + 2 * M;
  const zonas = [];
  paleta.forEach((_, k) => {
    if (k === fondo || !cuenta[k]) return;
    const den = new Uint8Array(PW * PH), fue = new Uint8Array(PW * PH);
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const xx = Math.min(W - 1, Math.max(0, x - M)), yy = Math.min(H - 1, Math.max(0, y - M));
      const borde = x === 0 || y === 0 || x === PW - 1 || y === PH - 1;
      const es = !borde && et[yy * W + xx] === k;
      den[y * PW + x] = es ? 1 : 0; fue[y * PW + x] = es ? 0 : 1;
    }
    const aFuera = distancias(fue, PW, PH), aDentro = distancias(den, PW, PH);
    const campo = new Float64Array(PW * PH);
    for (let i = 0; i < campo.length; i++) campo[i] = den[i] ? aFuera[i] - 0.5 : -(aDentro[i] - 0.5);
    const lazos = contornos(campo, PW, PH)
      .map((l) => simplificarLazo(suavizar(l), 0.25).map((v) => (v - M + 0.5) * mm))
      .filter((l) => l.length >= 6 && Math.abs(areaLazo(l)) > 0.3);
    if (lazos.length) zonas.push({ color: k, lazos });
  });
  return { paleta: paleta.map((c) => ({ rgb: c, hex: aHex(c) })), fondo, zonas, etiquetas: et, W, H, mmPorPx: mm, cuenta };
}

// ——— Archivos ———
const n3 = (v) => Math.round(v * 1000) / 1000;
export const caminoLazos = (lazos, dx = 0, dy = 0) => lazos.map((l) => {
  let d = `M${n3(l[0] - dx)} ${n3(l[1] - dy)}`;
  for (let i = 2; i < l.length; i += 2) d += `L${n3(l[i] - dx)} ${n3(l[i + 1] - dy)}`;
  return d + 'Z';
}).join('');

/** SVG en mm, con la esquina de la pieza en (0, 0), para que OpenSCAD lo importe. */
export function svgParaOpenSCAD(lazos, caja) {
  const [x0, y0, x1, y1] = caja;
  const w = n3(x1 - x0), h = n3(y1 - y0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"><path fill-rule="evenodd" d="${caminoLazos(lazos, x0, y0)}"/></svg>`;
}
/** Un punto del vitral (mm, y hacia abajo) en coordenadas de OpenSCAD (y hacia arriba, esquina en 0). */
export const aOpenSCAD = ([x, y], caja) => [n3(x - caja[0]), n3(caja[3] - y)];
