// Convierte una imagen en un vitral: zonas de color (celdas para la resina) separadas por líneas (el marco).
// No usa nada del navegador: recibe los pixeles ({ width, height, data } RGBA) y regresa contornos en mm.

export const DETALLES = {
  // área mínima de una celda en mm², pasadas de limpieza y qué tanto se redondean las orillas (mm)
  // pieza: tamaño de los pedacitos donde hay detalle (mm²); umbral: qué tanto debe cambiar el tono en la
  // orilla entre dos pedacitos del mismo color para que sigan separados; maximo: la celda más grande (mm²).
  poco: { area: 40, filtro: 2, redondeo: 1.2, pieza: 80, umbral: 4, maximo: 40000, nombre: 'Poco' },
  medio: { area: 14, filtro: 1, redondeo: 0.8, pieza: 32, umbral: 2.5, maximo: 20000, nombre: 'Medio' },
  mucho: { area: 8, filtro: 1, redondeo: 0.5, pieza: 16, umbral: 1.6, maximo: 10000, nombre: 'Mucho' },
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

// ——— Para vitrales: colores que respetan los detalles chicos ———
/** Color Lab de cada pixel (y si es opaco). */
function aLabImagen(img) {
  const n = img.width * img.height, d = img.data;
  const lab = new Float32Array(n * 3), opaco = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (d[i * 4 + 3] < 128) continue;
    opaco[i] = 1;
    const [L, A, B] = aLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    lab[i * 3] = L; lab[i * 3 + 1] = A; lab[i * 3 + 2] = B;
  }
  return { lab, opaco };
}

/**
 * Suaviza sin borrar orillas (filtro bilateral en Lab): las texturas y degradados finos se aplanan,
 * pero la orilla entre dos cosas distintas (una cara contra el cielo) se queda. Así las celdas salen
 * parejas en vez de llenas de manchitas.
 */
function suavizarLab(lab, opaco, W, H, { radio = 2, sigmaColor = 10, pasadas = 2 } = {}) {
  let actual = lab;
  const DX = [], DY = [], WE = [];
  for (let dy = -radio; dy <= radio; dy++) for (let dx = -radio; dx <= radio; dx++) {
    DX.push(dx); DY.push(dy); WE.push(Math.exp(-(dx * dx + dy * dy) / (2 * radio * radio)));
  }
  const nT = DX.length;
  // exp() precalculado: el filtro corre varias veces más rápido (en el iPhone se nota).
  const PASO = 0.25 * sigmaColor * sigmaColor, TOPE = 4096;
  const tabla = new Float32Array(TOPE);
  for (let t = 0; t < TOPE; t++) tabla[t] = Math.exp(-(t * PASO) / (2 * sigmaColor * sigmaColor));
  for (let p = 0; p < pasadas; p++) {
    const sig = new Float32Array(actual.length);
    for (let y = 0; y < H; y++) {
      const borde = y < radio || y >= H - radio;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!opaco[i]) continue;
        const i3 = i * 3, L = actual[i3], A = actual[i3 + 1], B = actual[i3 + 2];
        let sL = 0, sA = 0, sB = 0, sw = 0;
        const libre = !borde && x >= radio && x < W - radio;
        for (let t = 0; t < nT; t++) {
          let j;
          if (libre) j = i + DY[t] * W + DX[t];
          else {
            const xx = x + DX[t], yy = y + DY[t];
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            j = yy * W + xx;
          }
          if (!opaco[j]) continue;
          const j3 = j * 3, l2 = actual[j3], a2 = actual[j3 + 1], b2 = actual[j3 + 2];
          const dl = l2 - L, da = a2 - A, db = b2 - B;
          const q = ((dl * dl + da * da + db * db) / PASO) | 0;
          if (q >= TOPE) continue;
          const w = WE[t] * tabla[q];
          sL += l2 * w; sA += a2 * w; sB += b2 * w; sw += w;
        }
        sig[i3] = sL / sw; sig[i3 + 1] = sA / sw; sig[i3 + 2] = sB / sw;
      }
    }
    actual = sig;
  }
  return actual;
}

/**
 * k-medias que no deja fuera lo chico: en vez de contar pixel por pixel (y que el cielo se lleve
 * todos los colores), cada tono cuenta según la raíz de cuántos pixeles tiene. Así una cara, una
 * playera blanca o un pantalón verde también reciben su color.
 */
function cuantizarDetalle(lab, opaco, img, k, azar, exponente = 0.5) {
  const n = opaco.length, d = img.data;
  const cajas = new Map();
  for (let i = 0; i < n; i++) {
    if (!opaco[i]) continue;
    const L = lab[i * 3], A = lab[i * 3 + 1], B = lab[i * 3 + 2];
    const clave = (Math.round(L / 3) * 256 + Math.round(A / 3) + 128) * 256 + Math.round(B / 3) + 128;
    let c = cajas.get(clave);
    if (!c) { c = [0, 0, 0, 0]; cajas.set(clave, c); }
    c[0] += L; c[1] += A; c[2] += B; c[3]++;
  }
  const etiquetas = new Int32Array(n).fill(-1);
  if (!cajas.size) return { etiquetas, paleta: [] };
  // Tonos con poquísimos pixeles son orillas o ruido: no cuentan para escoger colores.
  const minimo = Math.max(2, n * 0.00003);
  const puntos = [], pesos = [];
  for (const c of cajas.values()) {
    if (c[3] < minimo) continue;
    puntos.push([c[0] / c[3], c[1] / c[3], c[2] / c[3]]);
    pesos.push(c[3] ** exponente);
  }
  if (!puntos.length) for (const c of cajas.values()) { puntos.push([c[0] / c[3], c[1] / c[3], c[2] / c[3]]); pesos.push(c[3] ** exponente); }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  // k-means++ con pesos
  let total = pesos.reduce((s, w) => s + w, 0), r = azar() * total, j = 0;
  while (j < puntos.length - 1 && (r -= pesos[j]) > 0) j++;
  const centros = [puntos[j].slice()];
  const dmin = new Float64Array(puntos.length).fill(Infinity);
  while (centros.length < Math.min(k, puntos.length)) {
    const c = centros[centros.length - 1];
    total = 0;
    for (let q = 0; q < puntos.length; q++) { dmin[q] = Math.min(dmin[q], d2(puntos[q], c)); total += dmin[q] * pesos[q]; }
    if (total <= 1e-9) break;
    r = azar() * total; j = 0;
    while (j < puntos.length - 1 && (r -= dmin[j] * pesos[j]) > 0) j++;
    centros.push(puntos[j].slice());
  }
  const cercano = (p) => { let mejor = 0, md = Infinity; for (let c = 0; c < centros.length; c++) { const v = d2(p, centros[c]); if (v < md) { md = v; mejor = c; } } return mejor; };
  const iterar = () => {
    for (let it = 0; it < 20; it++) {
      const suma = centros.map(() => [0, 0, 0, 0]);
      puntos.forEach((p, q) => { const s = suma[cercano(p)], w = pesos[q]; s[0] += p[0] * w; s[1] += p[1] * w; s[2] += p[2] * w; s[3] += w; });
      let mueve = 0;
      suma.forEach((s, c) => { if (s[3]) { const nuevo = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; mueve += Math.abs(nuevo[0] - centros[c][0]) + Math.abs(nuevo[1] - centros[c][1]) + Math.abs(nuevo[2] - centros[c][2]); centros[c] = nuevo; } });
      if (mueve < 0.05) break;
    }
  };
  iterar();
  // Dos colores casi iguales (cinco morados para un cielo) desperdician resina: uno se va
  // al tono peor representado (el verde de un pantalón, el blanco de una playera).
  for (let ronda = 0; ronda < k; ronda++) {
    let par = -1;
    for (let a = 0; a < centros.length && par < 0; a++) for (let b = a + 1; b < centros.length; b++) if (d2(centros[a], centros[b]) < 13 * 13) { par = b; break; }
    if (par < 0) break;
    let lejos = -1, peor = 0;
    puntos.forEach((p, q) => {
      let md = Infinity;
      for (let c = 0; c < centros.length; c++) if (c !== par) md = Math.min(md, d2(p, centros[c]));
      const v = md * pesos[q];
      if (v > peor) { peor = v; lejos = q; }
    });
    let md = Infinity;
    if (lejos >= 0) for (let c = 0; c < centros.length; c++) if (c !== par) md = Math.min(md, d2(puntos[lejos], centros[c]));
    if (lejos < 0 || md < 14 * 14) break;
    centros[par] = puntos[lejos].slice();
    iterar();
  }
  const rgb = centros.map(() => [0, 0, 0, 0]);
  const tmp = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    if (!opaco[i]) continue;
    tmp[0] = lab[i * 3]; tmp[1] = lab[i * 3 + 1]; tmp[2] = lab[i * 3 + 2];
    const c = cercano(tmp); etiquetas[i] = c;
    const s = rgb[c]; s[0] += d[i * 4]; s[1] += d[i * 4 + 1]; s[2] += d[i * 4 + 2]; s[3]++;
  }
  const mapa = new Int32Array(centros.length).fill(-1);
  const paleta = [];
  rgb.forEach((s, c) => { if (s[3]) { mapa[c] = paleta.length; paleta.push([s[0] / s[3], s[1] / s[3], s[2] / s[3]]); } });
  for (let i = 0; i < n; i++) if (etiquetas[i] >= 0) etiquetas[i] = mapa[etiquetas[i]];
  return { etiquetas, paleta };
}

// ——— Mosaico: pedacitos chicos donde hay detalle, celdas grandes donde es liso ———
/**
 * Superpixeles (SLIC): parte la imagen en pedacitos de unos S pixeles que siguen las orillas de lo
 * que hay en la foto (no una cuadrícula). → etiqueta por pixel (-1 = transparente).
 */
function superpixeles(lab, opaco, W, H, S, compacidad = 10) {
  S = Math.max(3, Math.round(S));
  const centros = [];
  for (let y = Math.floor(S / 2); y < H; y += S) for (let x = Math.floor(S / 2); x < W; x += S) {
    const i = y * W + x;
    centros.push([lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2], x, y]);
  }
  const n = W * H;
  const etq = new Int32Array(n).fill(-1);
  const dist = new Float32Array(n);
  const m2 = (compacidad / S) ** 2;
  for (let it = 0; it < 7; it++) {
    dist.fill(Infinity);
    centros.forEach((c, k) => {
      const x0 = Math.max(0, Math.round(c[3] - S)), x1 = Math.min(W - 1, Math.round(c[3] + S));
      const y0 = Math.max(0, Math.round(c[4] - S)), y1 = Math.min(H - 1, Math.round(c[4] + S));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (!opaco[i]) continue;
        const dl = lab[i * 3] - c[0], da = lab[i * 3 + 1] - c[1], db = lab[i * 3 + 2] - c[2];
        const dx = x - c[3], dy = y - c[4];
        const D = dl * dl + da * da + db * db + (dx * dx + dy * dy) * m2;
        if (D < dist[i]) { dist[i] = D; etq[i] = k; }
      }
    });
    const suma = centros.map(() => [0, 0, 0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const k = etq[i];
      if (k < 0) continue;
      const s = suma[k];
      s[0] += lab[i * 3]; s[1] += lab[i * 3 + 1]; s[2] += lab[i * 3 + 2]; s[3] += i % W; s[4] += Math.floor(i / W); s[5]++;
    }
    suma.forEach((s, k) => { if (s[5]) centros[k] = [s[0] / s[5], s[1] / s[5], s[2] / s[5], s[3] / s[5], s[4] / s[5]]; });
  }
  // Pedacitos sueltos de un superpixel se pegan al vecino.
  return unirChicas(etq, W, H, Math.max(4, Math.round((S * S) / 5)));
}

/**
 * Junta superpixeles vecinos del mismo color cuando su tono casi no cambia (cielo, pared lisa) y
 * los deja separados donde la imagen tiene detalle (caras, carro, hojas). Las celdas que quedan muy
 * chicas se pegan a la vecina más parecida.
 * → { region (id de celda por pixel, -1 = fuera), et (color por pixel) }
 */
function mosaico(lab, et, sp, W, H, k, { umbral, maximo, minimo }) {
  const { comp, color: spColor } = componentes(sp, W, H);
  const nC = spColor.length;
  const area = new Float64Array(nC), media = new Float64Array(nC * 3), votos = new Int32Array(nC * k);
  for (let i = 0; i < comp.length; i++) {
    const c = comp[i];
    if (spColor[c] < 0) continue;
    area[c]++; media[c * 3] += lab[i * 3]; media[c * 3 + 1] += lab[i * 3 + 1]; media[c * 3 + 2] += lab[i * 3 + 2];
    if (et[i] >= 0) votos[c * k + et[i]]++;
  }
  const col = new Int32Array(nC).fill(-1);
  for (let c = 0; c < nC; c++) {
    if (!area[c]) continue;
    media[c * 3] /= area[c]; media[c * 3 + 1] /= area[c]; media[c * 3 + 2] /= area[c];
    let mejor = -1, max = 0;
    for (let q = 0; q < k; q++) if (votos[c * k + q] > max) { max = votos[c * k + q]; mejor = q; }
    col[c] = mejor;
  }
  // Orillas entre superpixeles: qué tan larga es y qué tanto cambia el tono justo ahí.
  // En un degradado (cielo) casi no cambia de un pixel al de junto; en una orilla de verdad, sí.
  const orillas = new Map(), salto = new Map();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, a = comp[p];
    if (col[a] < 0) continue;
    for (const q of [x < W - 1 ? p + 1 : -1, y < H - 1 ? p + W : -1]) {
      if (q < 0) continue;
      const b = comp[q];
      if (b === a || col[b] < 0) continue;
      const clave = a < b ? a * nC + b : b * nC + a;
      orillas.set(clave, (orillas.get(clave) || 0) + 1);
      const d = Math.sqrt((lab[p * 3] - lab[q * 3]) ** 2 + (lab[p * 3 + 1] - lab[q * 3 + 1]) ** 2 + (lab[p * 3 + 2] - lab[q * 3 + 2]) ** 2);
      salto.set(clave, (salto.get(clave) || 0) + d);
    }
  }
  const padre = new Int32Array(nC);
  for (let c = 0; c < nC; c++) padre[c] = c;
  const raiz = (c) => { while (padre[c] !== c) { padre[c] = padre[padre[c]]; c = padre[c]; } return c; };
  const dE = (a, b) => Math.sqrt((media[a * 3] - media[b * 3]) ** 2 + (media[a * 3 + 1] - media[b * 3 + 1]) ** 2 + (media[a * 3 + 2] - media[b * 3 + 2]) ** 2);
  const unir = (a, b) => {
    const t = area[a] + area[b];
    for (let j = 0; j < 3; j++) media[a * 3 + j] = (media[a * 3 + j] * area[a] + media[b * 3 + j] * area[b]) / t;
    if (area[b] > area[a]) col[a] = col[b];
    area[a] = t; padre[b] = a;
  };
  const pares = [...orillas.keys()].map((cl) => { const a = Math.floor(cl / nC); return [a, cl - a * nC, salto.get(cl) / orillas.get(cl)]; });
  pares.sort((p, q) => p[2] - q[2]);
  // Del mismo color y sin orilla de verdad entre ellos: son la misma cosa, van juntos.
  for (const [a0, b0, s0] of pares) {
    const a = raiz(a0), b = raiz(b0);
    if (a === b || col[a] !== col[b] || area[a] + area[b] > maximo || s0 > umbral) continue;
    if (area[a] >= area[b]) unir(a, b); else unir(b, a);
  }
  // Celdas muy chicas: con la vecina de tono más parecido (aunque sea de otro color).
  for (let pasada = 0; pasada < 4; pasada++) {
    let cambios = 0;
    const vecina = new Map();
    for (const [a0, b0] of pares) {
      const a = raiz(a0), b = raiz(b0);
      if (a === b) continue;
      for (const [x, y] of [[a, b], [b, a]]) {
        if (area[x] >= minimo) continue;
        const d = dE(x, y), v = vecina.get(x);
        if (!v || d < v[1]) vecina.set(x, [y, d]);
      }
    }
    for (const [x, [y]] of vecina) {
      const a = raiz(x), b = raiz(y);
      if (a === b || area[a] >= minimo) continue;
      if (area[a] >= area[b]) unir(a, b); else unir(b, a);
      cambios++;
    }
    if (!cambios) break;
  }
  const region = new Int32Array(comp.length).fill(-1), et2 = new Int32Array(comp.length).fill(-1);
  const ids = new Int32Array(nC).fill(-1);
  let siguiente = 0;
  for (let i = 0; i < comp.length; i++) {
    const c = comp[i];
    if (col[c] < 0 && spColor[c] < 0) continue;
    const r = raiz(c);
    if (ids[r] < 0) ids[r] = siguiente++;
    region[i] = ids[r]; et2[i] = col[r];
  }
  return { region, et: et2 };
}

/**
 * Tonos de un solo color para el vitral monocromático: el más oscuro de la imagen es el color tal
 * cual (resina con más pigmento) y los claros se van aclarando (más resina transparente).
 */
function tonosDe(hex, paleta) {
  const base = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const luz = paleta.map(([r, g, b]) => aLab(r, g, b)[0]);
  const min = Math.min(...luz), max = Math.max(...luz);
  return luz.map((L) => {
    const t = max > min ? (L - min) / (max - min) : 0;   // 0 = el más oscuro, 1 = el más claro
    const f = 0.12 + t * 0.78;                          // cuánto blanco lleva
    return base.map((v) => v + (255 - v) * f);
  });
}

/** Filtro de mayoría con un radio dado: redondea las orillas de las zonas. */
function filtroMayoriaRadio(et, W, H, k, r) {
  if (r <= 1) return filtroMayoria(et, W, H, k);
  const out = new Int32Array(et.length);
  const cuenta = new Int32Array(k + 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    cuenta.fill(0);
    for (let dy = -r; dy <= r; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= H) continue;
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r + r) continue;
        const xx = x + dx;
        if (xx < 0 || xx >= W) continue;
        cuenta[et[yy * W + xx] + 1]++;
      }
    }
    let mejor = et[y * W + x], max = cuenta[mejor + 1];
    for (let c = 0; c <= k; c++) if (cuenta[c] > max) { max = cuenta[c]; mejor = c - 1; }
    out[y * W + x] = mejor;
  }
  return out;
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
function unirChicas(et, W, H, minimo, colores = null) {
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
    // Con colores: entre las vecinas con buena orilla compartida, la de color más parecido
    // (un pedacito de cara se va con la cara, no con el cabello que la rodea).
    if (colores) {
      const parecido = (a, b) => { const p = colores[color[a]], q = colores[color[b]]; return p && q ? (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 : Infinity; };
      const elegida = new Map();
      for (const [k, v] of vecinos) {
        const a = Math.floor(k / nC), b = k - a * nC;
        if (color[b] < 0 || v < mejor.get(a)[1] * 0.3) continue;
        const e = elegida.get(a), dd = parecido(a, b);
        if (!e || dd < e[1]) elegida.set(a, [b, dd]);
      }
      for (const [a, [b]] of elegida) mejor.set(a, [b, 0]);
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
export function hacerVitral(img, { anchoMM = 120, colores = 6, detalle = 'medio', linea = 1.6, quitarFondo = false, lineasDelDibujo = false, unir = true, semilla: s = 7, mosaico: conMosaico = !lineasDelDibujo, mono = null } = {}) {
  const W = img.width, H = img.height;
  const mm = anchoMM / W;                 // mm por pixel
  const azar = semilla(s);
  // 1) Colores (con las líneas del dibujo se pide uno más: el negro de las líneas)
  // Se suaviza sin perder orillas, se escogen colores sin olvidar lo chico y se redondean las zonas.
  const { lab: lab0, opaco } = aLabImagen(img);
  const radioSuave = Math.max(1, Math.min(3, Math.round(0.9 / mm)));
  const lab = suavizarLab(lab0, opaco, W, H, { radio: radioSuave, sigmaColor: 9, pasadas: 2 });
  // Monocromático: los colores se escogen solo por lo claro u oscuro (luego se pintan en tonos de un color).
  const labColor = mono ? lab.map((v, i) => (i % 3 ? 0 : v)) : lab;
  // Detalle automático: qué tanto de la imagen son orillas (cambios fuertes de un pixel al de junto),
  // medido en mm para que no dependa del tamaño. Mucho detalle → pedacitos más chicos.
  let detalleUsado = DETALLES[detalle] ? detalle : 'medio';
  let densidad = 0;
  if (detalle === 'auto') {
    let fuertes = 0, total = 0;
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const p = y * W + x;
      if (!opaco[p]) continue;
      for (const q of [p + 1, p + W]) {
        if (!opaco[q]) continue;
        total++;
        const dd = (labColor[p * 3] - labColor[q * 3]) ** 2 + (labColor[p * 3 + 1] - labColor[q * 3 + 1]) ** 2 + (labColor[p * 3 + 2] - labColor[q * 3 + 2]) ** 2;
        if (dd > 36) fuertes++;
      }
    }
    // orillas por mm² de imagen
    densidad = total ? (fuertes / total) / mm : 0;
    detalleUsado = densidad > 0.09 ? 'mucho' : densidad < 0.035 ? 'poco' : 'medio';
  }
  const det = DETALLES[detalleUsado];
  // Se pide un color más: el más oscuro puede volverse marco (con las líneas del dibujo, siempre;
  // en automático, solo si de veras es casi negro: sombras, llantas, cabello).
  let { etiquetas: et, paleta } = cuantizarDetalle(labColor, opaco, img, Math.max(2, Math.min(13, colores + 1)), azar);
  if (mono) paleta = tonosDe(mono, paleta);
  const radioMayoria = Math.max(1, Math.min(4, Math.round(det.redondeo / mm)));
  for (let i = 0; i < det.filtro; i++) et = filtroMayoriaRadio(et, W, H, paleta.length, radioMayoria);
  // Mosaico: la imagen se parte en pedacitos que siguen sus orillas; donde es lisa se juntan en
  // celdas grandes y donde hay detalle (caras, hojas, un carro) se quedan chicos.
  let regionMosaico = null;
  if (conMosaico) {
    // Primero las zonas de color (con orillas suaves, pixel por pixel); luego cada zona se parte en
    // pedacitos solo donde por dentro tiene detalle.
    const minimoPx = Math.max(4, Math.round(det.area / (mm * mm)));
    et = unirChicas(et, W, H, minimoPx, paleta.map(([r, g, b]) => aLab(r, g, b)));
    const zonas = componentes(et, W, H).comp;
    const sp = superpixeles(labColor, opaco, W, H, Math.sqrt(det.pieza) / mm);
    let maxSp = 0;
    for (let i = 0; i < sp.length; i++) if (sp[i] > maxSp) maxSp = sp[i];
    const pedazos = new Int32Array(W * H);
    for (let i = 0; i < pedazos.length; i++) pedazos[i] = et[i] < 0 || sp[i] < 0 ? -1 : zonas[i] * (maxSp + 1) + sp[i];
    const r = mosaico(labColor, et, pedazos, W, H, paleta.length, { umbral: det.umbral, maximo: det.maximo / (mm * mm), minimo: minimoPx });
    regionMosaico = r.region; et = r.et;
  }
  // Líneas del dibujo: el color más oscuro (si de veras es oscuro) se vuelve marco, no celda.
  const trazo = new Uint8Array(W * H);
  let oscuroEsMarco = false;
  if (paleta.length > 1) {
    const luz = paleta.map(([r, g, b]) => aLab(r, g, b)[0]);
    const oscuro = luz.indexOf(Math.min(...luz));
    let cuenta = 0, opacos = 0;
    for (let i = 0; i < et.length; i++) { if (et[i] >= 0) opacos++; if (et[i] === oscuro) cuenta++; }
    oscuroEsMarco = lineasDelDibujo ? luz[oscuro] < 40 : luz[oscuro] < 28 && cuenta >= opacos * 0.015;
    if (oscuroEsMarco) {
      for (let i = 0; i < et.length; i++) if (et[i] === oscuro) { trazo[i] = 1; et[i] = -2; }
    } else if (paleta.length > colores) {
      // No hubo negro que volver marco: se juntan los dos colores más parecidos (quedan los que pediste).
      const labP = paleta.map(([r, g, b]) => aLab(r, g, b));
      let pa = 0, pb = 1, md = Infinity;
      for (let a = 0; a < labP.length; a++) for (let b2 = a + 1; b2 < labP.length; b2++) {
        const v = (labP[a][0] - labP[b2][0]) ** 2 + (labP[a][1] - labP[b2][1]) ** 2 + (labP[a][2] - labP[b2][2]) ** 2;
        if (v < md) { md = v; pa = a; pb = b2; }
      }
      const n = [0, 0];
      for (let i = 0; i < et.length; i++) { if (et[i] === pa) n[0]++; else if (et[i] === pb) n[1]++; }
      const t = n[0] + n[1] || 1;
      paleta[pa] = paleta[pa].map((v, c) => (v * n[0] + paleta[pb][c] * n[1]) / t);
      paleta.splice(pb, 1);
      for (let i = 0; i < et.length; i++) { if (et[i] === pb) et[i] = pa; else if (et[i] > pb) et[i]--; }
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
  // 3) Sin manchitas (en mosaico ya se hizo al juntar los pedacitos)
  let region;
  if (regionMosaico) region = regionMosaico;
  else {
    const paletaLab = paleta.map(([r, g, b]) => aLab(r, g, b));
    et = unirChicas(et, W, H, Math.max(4, Math.round(det.area / (mm * mm))), paletaLab);
    region = componentes(et, W, H).comp;
  }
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
    W, H, mmPorPx: mm, anchoMM, altoMM: H * mm, linea, detalle: detalleUsado, densidad,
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
export function regionesDeColor(img, { anchoMM = 200, colores = 4, detalle = 'medio', semilla: s = 7, exponente = 0.75, fondoClaro = false } = {}) {
  const W = img.width, H = img.height;
  const mm = anchoMM / W;
  const det = DETALLES[detalle] || DETALLES.medio;
  // Igual que en el vitral: suavizar sin perder orillas y escoger colores sin que el fondo se lleve todos
  // (aquí con menos empuje a lo chico: con 2 a 4 colores, lo grande manda).
  const { lab: lab0, opaco } = aLabImagen(img);
  const lab = suavizarLab(lab0, opaco, W, H, { radio: Math.max(1, Math.min(3, Math.round(0.9 / mm))), sigmaColor: 9, pasadas: 2 });
  let { etiquetas: et, paleta } = cuantizarDetalle(lab, opaco, img, Math.max(1, Math.min(12, colores)), semilla(s), exponente);
  const radioMayoria = Math.max(1, Math.min(4, Math.round(det.redondeo / mm)));
  for (let i = 0; i < det.filtro; i++) et = filtroMayoriaRadio(et, W, H, paleta.length, radioMayoria);
  et = unirChicas(et, W, H, Math.max(4, Math.round(det.area / (mm * mm))), paleta.map(([r, g, b]) => aLab(r, g, b)));
  const cuenta = paleta.map(() => 0);
  for (const c of et) if (c >= 0) cuenta[c]++;
  // El fondo es el color que más ocupa (o el más claro, para el relieve de un solo color: lo oscuro sube).
  const luzP = paleta.map(([r, g, b]) => aLab(r, g, b)[0]);
  const fondo = fondoClaro ? luzP.indexOf(Math.max(...luzP)) : cuenta.indexOf(Math.max(...cuenta));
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
