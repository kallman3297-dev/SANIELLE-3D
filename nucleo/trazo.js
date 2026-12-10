// Letras de un solo trazo para la pluma del kit de corte (fuentes/trazo.json, licencia OFL).
// Cada letra es una o varias líneas abiertas: la pluma la escribe de un trazo, sin contorno.
// Salida en unidades de "em" (1 = tamaño de letra), con y hacia abajo como en SVG.

const URL_DATOS = new URL('../fuentes/trazo.json', import.meta.url).href;
let datos = null;
let cargando = null;

export function usarDatosTrazo(json) { datos = json; return datos; }
export function cargarTrazos() {
  if (datos) return Promise.resolve(datos);
  if (!cargando) {
    cargando = fetch(URL_DATOS).then((r) => {
      if (!r.ok) throw new Error('No se pudieron cargar las letras de la pluma');
      return r.json();
    }).then(usarDatosTrazo).catch((e) => { cargando = null; throw e; });
  }
  return cargando;
}
export const trazosListos = () => Boolean(datos);

export const fuentesTrazo = () => (datos ? datos.fuentes.map(({ id, nombre, estilo }) => ({ id, nombre, estilo })) : []);
export function fuenteTrazo(id) {
  if (!datos) throw new Error('Las letras de la pluma no han cargado');
  return datos.fuentes.find((f) => f.id === id) || datos.fuentes[0];
}
export const nombreFuenteTrazo = (id) => (datos ? fuenteTrazo(id).nombre : id);

const sinAcento = (c) => c.normalize('NFD').replace(/[̀-ͯ]/g, '');

// Signos que pone el teclado del celular (comillas curvas, puntos suspensivos, espacios raros)
// y que las letras de la pluma no traen: se cambian por los que sí.
const EQUIVALENTES = {
  '‘': "'", '’': "'", '‚': "'", '′': "'", 'ʼ': "'",
  '„': '"', '″': '"', '…': '...', '‐': '-', '‑': '-', '‒': '-', '−': '-', '•': '·',
  ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ', '\t': ' ',
};
const RE_EQUIVALENTES = new RegExp(`[${Object.keys(EQUIVALENTES).join('')}]`, 'g');
// NFC junta la "n" + tilde que a veces llega separada (texto copiado de otro lado) en una sola "ñ".
export const limpiarTexto = (texto) => String(texto ?? '').normalize('NFC').replace(RE_EQUIVALENTES, (c) => EQUIVALENTES[c]);

// Renglones: "/" o salto de línea parten el texto.
export const renglonesDe = (texto) => limpiarTexto(texto).split(/\/|\r?\n/).map((r) => r.trim());

/**
 * Escribe un texto con letras de un trazo.
 * opciones: { interlinea: 1.0 (en em), espacio: 0 (em extra entre letras) }
 * → { lineas: [[x, y, x, y, …], …], caja: [x0, y0, x1, y1] (tinta), faltan: [letras sin dibujo] }
 * Los renglones van centrados en x = 0 y el bloque centrado en y = 0 por su tinta.
 */
export function escribir(texto, idFuente, { interlinea = 1.0, espacio = 0 } = {}) {
  const f = fuenteTrazo(idFuente);
  const u = 1 / 1000;
  const lineas = [];
  const faltan = new Set();
  const renglones = renglonesDe(texto).filter((r, i, arr) => r || arr.length === 1);
  renglones.forEach((renglon, n) => {
    const glifos = [];
    for (const c of renglon) {
      // Acentos sueltos y marcas invisibles (las que acompañan a los emojis): no se dibujan.
      if (/^[\p{M}​-‍︎️]$/u.test(c)) continue;
      let g = f.glifos[c] || f.glifos[sinAcento(c)];
      if (!g) { faltan.add(c); g = f.glifos['?'] || [500, []]; }
      glifos.push(g);
    }
    const ancho = glifos.reduce((s, g) => s + g[0] * u + espacio, 0) - (glifos.length ? espacio : 0);
    let x = -ancho / 2;
    const y0 = n * interlinea;
    for (const [avance, trazos] of glifos) {
      for (const t of trazos) {
        const l = new Array(t.length);
        for (let i = 0; i < t.length; i += 2) { l[i] = x + t[i] * u; l[i + 1] = y0 - t[i + 1] * u; }
        lineas.push(l);
      }
      x += avance * u + espacio;
    }
  });
  // Centrar el bloque por su tinta.
  const c = cajaDe(lineas);
  if (c) {
    const dy = -(c[1] + c[3]) / 2;
    for (const l of lineas) for (let i = 1; i < l.length; i += 2) l[i] += dy;
    c[1] += dy; c[3] += dy;
  }
  return { lineas, caja: c || [0, 0, 0, 0], faltan: [...faltan] };
}

export function cajaDe(lineas) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lineas) for (let i = 0; i < l.length; i += 2) {
    if (l[i] < x0) x0 = l[i]; if (l[i] > x1) x1 = l[i];
    if (l[i + 1] < y0) y0 = l[i + 1]; if (l[i + 1] > y1) y1 = l[i + 1];
  }
  return x0 === Infinity ? null : [x0, y0, x1, y1];
}

// Polilíneas → atributo d de SVG.
export function aCamino(lineas, decimales = 2, cerrar = false) {
  const f = 10 ** decimales;
  const n = (v) => Math.round(v * f) / f;
  return lineas.map((l) => {
    let d = `M${n(l[0])} ${n(l[1])}`;
    for (let i = 2; i < l.length; i += 2) d += `L${n(l[i])} ${n(l[i + 1])}`;
    return cerrar ? d + 'Z' : d;
  }).join('');
}

/** Como aCamino, pero las líneas que regresan a su inicio se cierran con Z (contornos de corte cerrados de verdad). */
export function caminoCorte(lineas, decimales = 2) {
  const f = 10 ** decimales;
  const n = (v) => Math.round(v * f) / f;
  return lineas.map((l) => {
    const m = l.length;
    const cerrada = m >= 8 && n(l[0]) === n(l[m - 2]) && n(l[1]) === n(l[m - 1]);
    const fin = cerrada ? m - 2 : m;
    let d = `M${n(l[0])} ${n(l[1])}`;
    for (let i = 2; i < fin; i += 2) d += `L${n(l[i])} ${n(l[i + 1])}`;
    return cerrada ? d + 'Z' : d;
  }).join('');
}
