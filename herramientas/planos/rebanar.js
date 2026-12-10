// Planos seriados: rebanar un modelo 3D en planos paralelos para cortarlos o imprimirlos y armarlos.
// Tres formas de armarlo: apilados (capas en Z), sobre espina (costillas en X + una espina en Y)
// y entramado (rejilla de planos en X y en Y que se cruzan con ranuras).
// En 2D cada plano usa (u, v) con v hacia arriba: Z → (x, y); X → (y, z); Y → (x, z).

const EJES_2D = [[1, 2], [0, 2], [0, 1]]; // qué coordenadas quedan en el plano según el eje que se corta

// Muchos archivos (3MF de otros programas, varias piezas juntas) repiten el mismo vértice con otro
// número: se juntan por su posición para que los cortes de triángulos vecinos se encuentren.
const soldaduras = new WeakMap();
function soldar(malla) {
  let c = soldaduras.get(malla);
  if (c) return c;
  const V = malla.vertices, n = V.length / 3;
  c = new Uint32Array(n);
  const mapa = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(V[i * 3] * 1e4)},${Math.round(V[i * 3 + 1] * 1e4)},${Math.round(V[i * 3 + 2] * 1e4)}`;
    const j = mapa.get(k);
    if (j === undefined) { mapa.set(k, i); c[i] = i; } else c[i] = j;
  }
  soldaduras.set(malla, c);
  return c;
}

/** Corta la malla con el plano coord[eje] = valor. → lazos [[u, v, u, v, …]] */
export function rebanar(malla, eje, valor) {
  const V = malla.vertices, T = malla.indices;
  const C = soldar(malla);
  const [iu, iv] = EJES_2D[eje];
  const eps = 1e-6;
  const s = (i) => V[i * 3 + eje] - valor - eps;
  const puntos = new Map();
  const vecinos = new Map();
  const clave = (a, b) => { a = C[a]; b = C[b]; return a < b ? `${a},${b}` : `${b},${a}`; };
  const punto = (a, b) => {
    const k = clave(a, b);
    if (!puntos.has(k)) {
      const sa = s(a), sb = s(b), t = sa / (sa - sb);
      puntos.set(k, [V[a * 3 + iu] + (V[b * 3 + iu] - V[a * 3 + iu]) * t, V[a * 3 + iv] + (V[b * 3 + iv] - V[a * 3 + iv]) * t]);
    }
    return k;
  };
  const unir = (a, b) => { (vecinos.get(a) || vecinos.set(a, []).get(a)).push(b); (vecinos.get(b) || vecinos.set(b, []).get(b)).push(a); };
  for (let i = 0; i < T.length; i += 3) {
    const t = [T[i], T[i + 1], T[i + 2]];
    const cruces = [];
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3];
      if ((s(a) > 0) !== (s(b) > 0)) cruces.push(punto(a, b));
    }
    if (cruces.length === 2) unir(cruces[0], cruces[1]);
  }
  const usados = new Set();
  const lazos = [];
  // Si la malla tiene agujeros, algunas líneas quedan abiertas: se recorren desde una punta
  // (no desde en medio) para que salgan completas y se cierren solas.
  const orden = [...vecinos.keys()].sort((a, b) => (vecinos.get(a).length === 1 ? 0 : 1) - (vecinos.get(b).length === 1 ? 0 : 1));
  for (const inicio of orden) {
    if (usados.has(inicio)) continue;
    const l = [];
    let actual = inicio, previo = null;
    while (actual && !usados.has(actual)) {
      usados.add(actual);
      l.push(...puntos.get(actual));
      const sig = (vecinos.get(actual) || []).find((x) => x !== previo && !usados.has(x));
      previo = actual; actual = sig;
    }
    if (l.length >= 6) lazos.push(simplificar(l, 0.05));
  }
  return lazos.filter((l) => Math.abs(area(l)) > 0.5);
}

export const area = (l) => { let a = 0; for (let i = 0; i < l.length; i += 2) { const j = (i + 2) % l.length; a += l[i] * l[j + 1] - l[j] * l[i + 1]; } return a / 2; };
function simplificar(l, tol) {
  const n = l.length / 2;
  if (n < 6) return l;
  const quedan = new Uint8Array(n);
  const rdp = (a, b) => {
    const pila = [[a, b]];
    quedan[a] = 1; quedan[b % n] = 1;
    while (pila.length) {
      const [s, e] = pila.pop();
      const ax = l[s * 2], ay = l[s * 2 + 1], bx = l[(e % n) * 2], by = l[(e % n) * 2 + 1];
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
      let m = -1, k = -1;
      for (let i = s + 1; i < e; i++) { const d = Math.abs((l[i * 2] - ax) * dy - (l[i * 2 + 1] - ay) * dx) / L; if (d > m) { m = d; k = i; } }
      if (m > tol) { quedan[k] = 1; pila.push([s, k], [k, e]); }
    }
  };
  const mitad = Math.floor(n / 2);
  rdp(0, mitad); rdp(mitad, n);
  const o = [];
  for (let i = 0; i < n; i++) if (quedan[i]) o.push(l[i * 2], l[i * 2 + 1]);
  return o;
}

export function cajaLazos(lazos) {
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const l of lazos) for (let i = 0; i < l.length; i += 2) { u0 = Math.min(u0, l[i]); u1 = Math.max(u1, l[i]); v0 = Math.min(v0, l[i + 1]); v1 = Math.max(v1, l[i + 1]); }
  return [u0, v0, u1, v1];
}
/** Adentro de la pieza (regla par-impar: los huecos cuentan como afuera). */
export function dentroDe(u, v, lazos) {
  let d = false;
  for (const l of lazos) for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) {
    const xi = l[i], yi = l[i + 1], xj = l[j], yj = l[j + 1];
    if ((yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}
function distanciaOrilla(u, v, lazos) {
  let m = Infinity;
  for (const l of lazos) for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) {
    const ax = l[j], ay = l[j + 1], bx = l[i], by = l[i + 1];
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / L2));
    m = Math.min(m, Math.hypot(u - ax - dx * t, v - ay - dy * t));
  }
  return m;
}
/** El punto más metido de un grupo de piezas (que esté dentro de todas). → { u, v, d } o null */
export function puntoMasAdentro(listas, malla = 30) {
  const cajas = listas.map(cajaLazos);
  const u0 = Math.max(...cajas.map((c) => c[0])), v0 = Math.max(...cajas.map((c) => c[1]));
  const u1 = Math.min(...cajas.map((c) => c[2])), v1 = Math.min(...cajas.map((c) => c[3]));
  if (!(u1 > u0 && v1 > v0)) return null;
  let mejor = null;
  for (let i = 0; i <= malla; i++) for (let j = 0; j <= malla; j++) {
    const u = u0 + ((u1 - u0) * i) / malla, v = v0 + ((v1 - v0) * j) / malla;
    if (!listas.every((lz) => dentroDe(u, v, lz))) continue;
    const d = Math.min(...listas.map((lz) => distanciaOrilla(u, v, lz)));
    if (!mejor || d > mejor.d) mejor = { u, v, d };
  }
  return mejor;
}
/** Tramos de v donde la línea u = valor está dentro de la pieza. → [[v0, v1], …] */
export function tramos(lazos, u) {
  const cortes = [];
  for (const l of lazos) for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) {
    const ua = l[j], va = l[j + 1], ub = l[i], vb = l[i + 1];
    if ((ua > u) !== (ub > u)) cortes.push(va + ((u - ua) / (ub - ua)) * (vb - va));
  }
  cortes.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < cortes.length; i += 2) out.push([cortes[i], cortes[i + 1]]);
  return out;
}
const cruzar = (a, b) => { const o = []; for (const [a0, a1] of a) for (const [b0, b1] of b) { const lo = Math.max(a0, b0), hi = Math.min(a1, b1); if (hi - lo > 0.5) o.push([lo, hi]); } return o; };

/**
 * Arma los planos.
 * opciones: { modo: 'apilado'|'espina'|'entramado', grosor, holgura, enX, enY, varilla (diámetro, 0 = sin), guias }
 * → { piezas: [{ nombre, eje, posicion, lazos, ranuras: [{u, v0, v1, desde: 'arriba'|'abajo', ancho, orilla}], guia: lazos|null, hoyo: {u,v,r}|null }], avisos }
 */
export function armarPlanos(malla, { modo = 'entramado', grosor = 1.5, holgura = 0.2, enX = 8, enY = 6, varilla = 4, guias = true } = {}) {
  const V = malla.vertices;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], V[i + k]); max[k] = Math.max(max[k], V[i + k]); }
  const piezas = [];
  const avisos = [];
  if (!V.length || !malla.indices?.length) return { piezas, avisos: ['El modelo no trae triángulos: revisa el archivo.'], caja: { min, max } };
  if (modo === 'apilado') {
    const n = Math.max(1, Math.floor((max[2] - min[2]) / grosor));
    for (let k = 0; k < n; k++) {
      const z = min[2] + (k + 0.5) * grosor;
      const lazos = rebanar(malla, 2, z);
      if (lazos.length) piezas.push({ nombre: String(piezas.length + 1), eje: 2, posicion: z, lazos, ranuras: [], guia: null, hoyo: null });
    }
    if (!piezas.length) avisos.push('El modelo es más delgado que el material: hazlo más grande o usa un material más delgado.');
    if (piezas.length > 120) avisos.push(`Son ${piezas.length} capas: usa un material más grueso o un modelo más chico.`);
    piezas.forEach((p, i) => { if (guias && piezas[i + 1]) p.guia = piezas[i + 1].lazos; });
    if (varilla > 0 && piezas.length > 2) {
      // La varilla pasa por las capas de en medio; las de las puntas (más chicas) se alinean con la pluma.
      const medio = piezas.slice(Math.floor(piezas.length * 0.2), Math.ceil(piezas.length * 0.8));
      const centro = puntoMasAdentro(medio.map((p) => p.lazos));
      const r = (varilla + holgura) / 2;
      if (centro && centro.d > r + 1.5) {
        // Hoyo solo en capas seguidas desde la de en medio: si una capa no lo lleva, la varilla
        // ya no puede llegar a las que siguen.
        const cabe = (p) => dentroDe(centro.u, centro.v, p.lazos) && distanciaOrilla(centro.u, centro.v, p.lazos) > r + 1.5;
        const m = Math.floor(piezas.length / 2);
        for (let i = m; i < piezas.length && cabe(piezas[i]); i++) piezas[i].hoyo = { u: centro.u, v: centro.v, r };
        for (let i = m - 1; i >= 0 && cabe(piezas[i]); i--) piezas[i].hoyo = { u: centro.u, v: centro.v, r };
      } else avisos.push('No hay un lugar que atraviese las capas para la varilla: alinéalas con las marcas de la pluma.');
    }
    return { piezas, avisos, caja: { min, max } };
  }
  const nX = Math.max(1, enX), nY = modo === 'espina' ? 1 : Math.max(1, enY);
  const xs = Array.from({ length: nX }, (_, i) => min[0] + ((max[0] - min[0]) * (i + 1)) / (nX + 1));
  const ys = modo === 'espina' ? [(min[1] + max[1]) / 2] : Array.from({ length: nY }, (_, i) => min[1] + ((max[1] - min[1]) * (i + 1)) / (nY + 1));
  const planosX = xs.map((x) => ({ x, lazos: rebanar(malla, 0, x) })).filter((p) => p.lazos.length);
  const planosY = ys.map((y) => ({ y, lazos: rebanar(malla, 1, y) })).filter((p) => p.lazos.length);
  const ancho = grosor + holgura;
  const px = planosX.map((p, i) => ({ nombre: modo === 'espina' ? `C${i + 1}` : `X${i + 1}`, eje: 0, posicion: p.x, lazos: p.lazos, ranuras: [], guia: null, hoyo: null }));
  const py = planosY.map((p, i) => ({ nombre: modo === 'espina' ? 'Espina' : `Y${i + 1}`, eje: 1, posicion: p.y, lazos: p.lazos, ranuras: [], guia: null, hoyo: null }));
  // Cada cruce: el plano X se ranura desde arriba hasta la mitad y el Y desde abajo hasta la mitad.
  for (const a of px) for (const b of py) {
    const enA = tramos(a.lazos, b.posicion);   // en el plano X, u = y
    const enB = tramos(b.lazos, a.posicion);   // en el plano Y, u = x
    for (const [z0, z1] of cruzar(enA, enB)) {
      const zm = (z0 + z1) / 2;
      const ra = { u: b.posicion, v0: zm, v1: z1, desde: 'arriba', ancho };
      const rb = { u: a.posicion, v0: z0, v1: zm, desde: 'abajo', ancho };
      ra.orilla = orillaRanura(a.lazos, ra);
      rb.orilla = orillaRanura(b.lazos, rb);
      a.ranuras.push(ra);
      b.ranuras.push(rb);
    }
  }
  piezas.push(...px, ...py);
  if (!piezas.length) avisos.push('No salió ningún plano: revisa que el modelo sea un sólido cerrado.');
  else if (!px.length || !py.length) avisos.push('Algunos planos no tocan el modelo: usa otro número de planos.');
  // Si los planos quedan más juntos que dos ranuras, las piezas se enciman o se deshacen.
  const paso = Math.min((max[0] - min[0]) / (nX + 1), modo === 'espina' ? Infinity : (max[1] - min[1]) / (nY + 1));
  if (piezas.length && paso < 2 * ancho + 1) avisos.push(`Los planos quedan cada ${paso.toFixed(1)} mm y el material mide ${grosor} mm: no caben. Usa menos planos o un modelo más grande.`);
  return { piezas, avisos, caja: { min, max } };
}

// Hasta dónde llega la orilla de la pieza a lo ancho de la ranura: si la orilla está inclinada,
// un lado de la ranura es más largo que el otro y el corte tiene que llegar hasta afuera.
// → [[u, v], …] de un lado de la ranura al otro (5 puntos)
function orillaRanura(lazos, r) {
  const a = r.ancho / 2, n = 4;
  const fondo = r.desde === 'arriba' ? r.v0 : r.v1;
  const fin = r.desde === 'arriba' ? r.v1 : r.v0;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const u = r.u - a + (2 * a * i) / n;
    const t = tramos(lazos, u).find(([t0, t1]) => t0 <= fondo + 1e-6 && fondo - 1e-6 <= t1);
    const e = !t ? fin : r.desde === 'arriba' ? Math.max(fin, t[1]) : Math.min(fin, t[0]);
    out.push([u, e]);
  }
  return out;
}
const extremosRanura = (r) => {
  const fin = r.desde === 'arriba' ? r.v1 : r.v0;
  return r.orilla || [[r.u - r.ancho / 2, fin], [r.u + r.ancho / 2, fin]];
};

/** Las líneas de corte de una ranura (3 lados del rectángulo, sobresaliendo 0.5 mm del borde). */
export function lineasRanura(r) {
  const a = r.ancho / 2;
  const o = extremosRanura(r);
  const fuera = r.desde === 'arriba' ? 0.5 : -0.5;
  const izq = o[0][1] + fuera, der = o[o.length - 1][1] + fuera;
  return r.desde === 'arriba'
    ? [r.u - a, izq, r.u - a, r.v0, r.u + a, r.v0, r.u + a, der]
    : [r.u - a, izq, r.u - a, r.v1, r.u + a, r.v1, r.u + a, der];
}
/** La ranura como figura cerrada (para restarla en 3D): llega 1 mm más allá de la orilla. */
export function rectanguloRanura(r) {
  const a = r.ancho / 2;
  const fondo = r.desde === 'arriba' ? r.v0 : r.v1;
  const fuera = r.desde === 'arriba' ? 1 : -1;
  const orilla = extremosRanura(r).map(([u, v]) => [u, v + fuera]).reverse().flat();
  return [r.u - a, fondo, r.u + a, fondo, ...orilla];
}

/** Las líneas de la capa de arriba que caen dentro de esta pieza (lo de afuera no tiene en qué dibujarse). */
export function guiaDentro(p) {
  if (!p.guia) return [];
  const bordes = [...p.lazos];
  if (p.hoyo) bordes.push(circulo(p.hoyo.u, p.hoyo.v, p.hoyo.r + 0.5));
  const sirve = (u, v) => dentroDe(u, v, p.lazos) && !(p.hoyo && Math.hypot(u - p.hoyo.u, v - p.hoyo.v) < p.hoyo.r + 0.5);
  const out = [];
  for (const l of p.guia) {
    const n = l.length / 2;
    const desde = out.length;
    let actual = null;
    for (let i = 0; i < n; i++) {
      const ax = l[i * 2], ay = l[i * 2 + 1], bx = l[((i + 1) % n) * 2], by = l[((i + 1) % n) * 2 + 1];
      // Dónde cruza este tramo las orillas de la pieza (o el hoyo).
      const ts = [0, 1];
      for (const b of bordes) for (let j = 0, k = b.length - 2; j < b.length; k = j, j += 2) {
        const cx = b[k], cy = b[k + 1], dx = b[j] - cx, dy = b[j + 1] - cy;
        const ex = bx - ax, ey = by - ay;
        const den = ex * dy - ey * dx;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((cx - ax) * dy - (cy - ay) * dx) / den, s = ((cx - ax) * ey - (cy - ay) * ex) / den;
        if (t > 0 && t < 1 && s >= 0 && s <= 1) ts.push(t);
      }
      ts.sort((x, y) => x - y);
      for (let q = 0; q + 1 < ts.length; q++) {
        const t0 = ts[q], t1 = ts[q + 1];
        if (t1 - t0 < 1e-9) continue;
        const tm = (t0 + t1) / 2;
        const p0 = [ax + (bx - ax) * t0, ay + (by - ay) * t0], p1 = [ax + (bx - ax) * t1, ay + (by - ay) * t1];
        if (sirve(ax + (bx - ax) * tm, ay + (by - ay) * tm)) {
          if (!actual) { actual = [...p0]; out.push(actual); }
          actual.push(...p1);
        } else actual = null;
      }
    }
    // La guía es cerrada: si empieza y acaba dentro, el último pedazo sigue en el primero.
    const primero = out[desde], ultimo = out[out.length - 1];
    if (out.length - desde > 1 && actual === ultimo && Math.hypot(primero[0] - ultimo[ultimo.length - 2], primero[1] - ultimo[ultimo.length - 1]) < 1e-9) {
      out[desde] = [...ultimo, ...primero.slice(2)];
      out.pop();
    }
  }
  return out.filter((x) => x.length >= 4);
}

/**
 * Dónde escribir el número de una pieza: lo más grande y metido posible, sin tocar la orilla,
 * las ranuras ni el hoyo de la varilla. tinta = caja [x0, y0, x1, y1] del texto escrito con letra
 * de 1 (em, y hacia abajo, como la da escribir()). El número mide alto/0.7 em. → { u, v, alto }
 */
export function lugarEtiqueta(p, tinta = [-0.5, -0.35, 0.5, 0.35], { minimo = 2.5, maximo = 8, malla = 24 } = {}) {
  const [u0, v0, u1, v1] = p.caja || cajaLazos(p.lazos);
  const holgura = 0.6;
  const ranuras = p.ranuras.map((r) => {
    const a = r.ancho / 2 + holgura;
    return r.desde === 'arriba' ? [r.u - a, r.v0 - holgura, r.u + a, Infinity] : [r.u - a, -Infinity, r.u + a, r.v1 + holgura];
  });
  const hoyo = p.hoyo ? { u: p.hoyo.u, v: p.hoyo.v, r: p.hoyo.r + holgura } : null;
  const enRanura = (u, v) => ranuras.some((c) => u > c[0] && u < c[2] && v > c[1] && v < c[3]);
  const libre = (u, v) => dentroDe(u, v, p.lazos) && !enRanura(u, v) && !(hoyo && Math.hypot(u - hoyo.u, v - hoyo.v) < hoyo.r);
  // Qué tan lejos está un punto de lo que estorba.
  const holguraEn = (u, v) => {
    let d = distanciaOrilla(u, v, p.lazos);
    for (const c of ranuras) d = Math.min(d, Math.hypot(Math.max(c[0] - u, 0, u - c[2]), Math.max(c[1] - v, 0, v - c[3])));
    if (hoyo) d = Math.min(d, Math.hypot(u - hoyo.u, v - hoyo.v) - hoyo.r);
    return d;
  };
  // La caja de la tinta (más medio grosor de pluma) con el número centrado en (u, v).
  const cajaTinta = (u, v, alto) => { const em = alto / 0.7; return [u + tinta[0] * em - 0.3, v - tinta[3] * em - 0.3, u + tinta[2] * em + 0.3, v - tinta[1] * em + 0.3]; };
  const vertices = p.lazos.flatMap((l) => { const o = []; for (let i = 0; i < l.length; i += 2) o.push([l[i], l[i + 1]]); return o; });
  const cabe = (u, v, alto) => {
    const [x0, y0, x1, y1] = cajaTinta(u, v, alto);
    const pasos = Math.max(2, Math.ceil(Math.max(x1 - x0, y1 - y0) / 0.8));
    for (let i = 0; i <= pasos; i++) {
      const fx = x0 + ((x1 - x0) * i) / pasos, fy = y0 + ((y1 - y0) * i) / pasos;
      if (!libre(fx, y0) || !libre(fx, y1) || !libre(x0, fy) || !libre(x1, fy)) return false;
    }
    if (vertices.some(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1)) return false;
    for (const c of ranuras) if (c[0] < x1 && c[2] > x0 && c[1] < y1 && c[3] > y0) return false;
    if (hoyo && Math.hypot(Math.max(x0 - hoyo.u, 0, hoyo.u - x1), Math.max(y0 - hoyo.v, 0, hoyo.v - y1)) < hoyo.r) return false;
    return true;
  };
  const candidatos = [];
  for (let i = 0; i <= malla; i++) for (let j = 0; j <= malla; j++) {
    const u = u0 + ((u1 - u0) * i) / malla, v = v0 + ((v1 - v0) * j) / malla;
    if (libre(u, v)) candidatos.push({ u, v, d: holguraEn(u, v) });
  }
  candidatos.sort((a, b) => b.d - a.d);
  // La caja del número contiene un círculo de radio (lado corto)/2: más que la holgura no cabe.
  const lado = Math.min(tinta[2] - tinta[0], tinta[3] - tinta[1]) / 0.7;
  const tope = (d) => (2 * d) / lado;
  const altos = [];
  for (let a = maximo; a >= minimo - 1e-9; a -= 0.5) altos.push(a);
  let mejor = null;
  for (const c of candidatos) {
    if (mejor && tope(c.d) <= mejor.alto) break;
    for (const a of altos) {
      if (mejor && a <= mejor.alto) break;
      if (a > tope(c.d) + 1e-9) continue;
      if (cabe(c.u, c.v, a)) { mejor = { u: c.u, v: c.v, alto: a }; break; }
    }
  }
  if (mejor) return mejor;
  // Pieza muy chica: el número va en lo más metido, chiquito.
  const c = candidatos[0];
  if (c) return { u: c.u, v: c.v, alto: Math.max(1.2, Math.min(minimo, tope(c.d) * 0.9)) };
  return { u: (u0 + u1) / 2, v: (v0 + v1) / 2, alto: minimo };
}

export const circulo = (u, v, r, n = 32) => Array.from({ length: n }, (_, i) => [u + r * Math.cos((i / n) * Math.PI * 2), v + r * Math.sin((i / n) * Math.PI * 2)]).flat();

/** Acomoda rectángulos (cajas de las piezas) en hojas por renglones. → [{ hoja, x, y, girar }] */
export function acomodarEnHojas(cajas, { ancho, alto, margen = 10, separacion = 4 }) {
  const W = ancho - 2 * margen, H = alto - 2 * margen;
  const orden = cajas.map((c, i) => ({ i, w: c[0], h: c[1] })).sort((a, b) => b.h - a.h || b.w - a.w);
  const lugares = new Array(cajas.length);
  let hoja = 0, x = 0, y = 0, renglon = 0;
  for (const c of orden) {
    let w = c.w, h = c.h, girar = false;
    if ((w > W || h > H) && h <= W && w <= H) { [w, h] = [h, w]; girar = true; }
    if (w > W || h > H) { lugares[c.i] = null; continue; }
    if (x + w > W) { x = 0; y += renglon + separacion; renglon = 0; }
    if (y + h > H) { hoja++; x = 0; y = 0; renglon = 0; }
    lugares[c.i] = { hoja, x: margen + x, y: margen + y, girar };
    x += w + separacion; renglon = Math.max(renglon, h);
  }
  return lugares;
}

/** Modelo de ejemplo: una piedra-burbuja orgánica (como las de los ejercicios de planos seriados). */
export function mallaEjemplo(tam = 160) {
  const nT = 48, nF = 32; // vueltas y paralelos
  const pos = [], idx = [];
  const R = (t, f) => 1 + 0.18 * Math.sin(3 * f) * Math.sin(2 * t) + 0.1 * Math.cos(4 * t);
  for (let j = 0; j <= nF; j++) {
    const t = (j / nF) * Math.PI;
    for (let i = 0; i < nT; i++) {
      const f = (i / nT) * Math.PI * 2, r = R(t, f);
      pos.push(r * Math.sin(t) * Math.cos(f) * 0.62, r * Math.sin(t) * Math.sin(f) * 0.42, r * Math.cos(t) * 0.5);
    }
  }
  const p = (j, i) => j * nT + (i % nT);
  for (let j = 0; j < nF; j++) for (let i = 0; i < nT; i++) {
    const a = p(j, i), b = p(j, i + 1), c = p(j + 1, i), d = p(j + 1, i + 1);
    if (j > 0) idx.push(a, c, b);
    if (j < nF - 1) idx.push(b, c, d);
  }
  // Juntar los polos (todos los puntos de j = 0 y j = nF son el mismo)
  for (let i = 0; i < nT; i++) { idx.forEach((v, k) => { if (v === p(0, i)) idx[k] = p(0, 0); if (v === p(nF, i)) idx[k] = p(nF, 0); }); }
  const escala = tam / 1.24;
  return { vertices: Float32Array.from(pos.map((v) => v * escala)), indices: Uint32Array.from(idx) };
}
