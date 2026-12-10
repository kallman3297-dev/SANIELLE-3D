// Lee las piezas de un 3MF (el de MakerWorld, Bambu Studio u otro programa).
// Junta componentes y archivos aparte (/3D/Objects/...), aplica las transformaciones y regresa
// una malla por cada pieza del armado: [{ nombre, malla }]. No necesita el navegador para el XML.
import { listarZip, leerTexto } from '../zip.js';

const UNIDADES = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
// Los atributos pueden venir con comillas dobles o sencillas (las dos valen en XML).
const atributos = (t) => { const o = {}; for (const m of t.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) o[m[1]] = m[2] ?? m[3]; return o; };
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const textoXML = (t) => t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (x, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENTIDADES[e] ?? x));
const IDENTIDAD = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];

/** "m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32" (3MF) → matriz 4×4 por renglones. */
export function matriz3MF(texto) {
  if (!texto) return IDENTIDAD;
  const m = texto.trim().split(/\s+/).map(Number);
  if (m.length !== 12 || m.some((v) => !Number.isFinite(v))) return IDENTIDAD;
  return [[m[0], m[3], m[6], m[9]], [m[1], m[4], m[7], m[10]], [m[2], m[5], m[8], m[11]], [0, 0, 0, 1]];
}
const por = (a, b) => a.map((f) => [0, 1, 2, 3].map((j) => f[0] * b[0][j] + f[1] * b[1][j] + f[2] * b[2][j] + f[3] * b[3][j]));

// La unidad del archivo vale para todo: vértices y también lo que se mueven las transformaciones.
const enMM = (m, u) => (u === 1 ? m : m.map((f, i) => (i < 3 ? [f[0], f[1], f[2], f[3] * u] : f)));

/** Un archivo .model → { unidad, objetos: Map(id → {nombre, vertices, triangulos, componentes}), armado: [{objectid, transform}] }
 *  Las transformaciones ya van en mm. */
export function leerModelo(xml) {
  const unidad = UNIDADES[atributos((xml.match(/<model\b[^>]*>/) || [''])[0]).unit] || 1;
  const objetos = new Map();
  for (const m of xml.matchAll(/<object\b([^>]*?)(?:\/>|>([\s\S]*?)<\/object>)/g)) {
    const a = atributos(m[1]);
    const cuerpo = m[2] || '';
    const o = { nombre: textoXML(a.name || ''), vertices: null, triangulos: null, componentes: [] };
    const malla = cuerpo.match(/<mesh>([\s\S]*?)<\/mesh>/);
    if (malla) {
      const vs = [];
      for (const v of malla[1].matchAll(/<vertex\b([^>]*)\/?>/g)) { const p = atributos(v[1]); vs.push(+p.x, +p.y, +p.z); }
      const ts = [];
      for (const t of malla[1].matchAll(/<triangle\b([^>]*)\/?>/g)) { const p = atributos(t[1]); ts.push(+p.v1, +p.v2, +p.v3); }
      o.vertices = Float32Array.from(vs);
      o.triangulos = Uint32Array.from(ts);
    }
    for (const c of cuerpo.matchAll(/<component\b([^>]*)\/?>/g)) {
      const p = atributos(c[1]);
      o.componentes.push({ objectid: p.objectid, ruta: p['p:path'] || null, transform: enMM(matriz3MF(p.transform), unidad) });
    }
    objetos.set(a.id, o);
  }
  const armado = [...xml.matchAll(/<item\b([^>]*)\/?>/g)].map((m) => { const p = atributos(m[1]); return { objectid: p.objectid, transform: enMM(matriz3MF(p.transform), unidad), ruta: p['p:path'] || null }; });
  return { unidad, objetos, armado };
}

/** Lee el 3MF completo. buffer: ArrayBuffer → [{ nombre, malla: { vertices, indices } }] */
export async function leer3MF(buffer) {
  const zip = listarZip(buffer);
  const rels = await leerTexto(zip, '_rels/.rels');
  const raiz = ((rels || '').match(/Target="\/?([^"]+\.model)"/) || [])[1] || '3D/3dmodel.model';
  const modelos = new Map();
  async function modelo(ruta) {
    const r = ruta.replace(/^\//, '');
    if (!modelos.has(r)) {
      const xml = await leerTexto(zip, r);
      if (!xml) throw new Error(`Falta ${r} dentro del 3MF.`);
      modelos.set(r, leerModelo(xml));
    }
    return modelos.get(r);
  }
  const principal = await modelo(raiz);
  // Bambu Studio y PrusaSlicer guardan el nombre de cada objeto aparte, en Metadata/model_settings.config.
  const nombres = new Map();
  try {
    const config = await leerTexto(zip, 'Metadata/model_settings.config');
    for (const m of (config || '').matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const antesDePartes = m[2].split(/<part\b/)[0];
      const meta = [...antesDePartes.matchAll(/<metadata\b([^>]*)\/?>/g)].map((x) => atributos(x[1])).find((x) => x.key === 'name');
      const id = atributos(m[1]).id;
      if (id && meta?.value) nombres.set(id, textoXML(meta.value));
    }
  } catch { /* sin nombres, no pasa nada */ }
  // Junta todas las mallas de un objeto (con sus componentes) ya transformadas.
  async function juntar(ruta, id, m, pos, idx, profundidad = 0) {
    if (profundidad > 8) return;
    const md = await modelo(ruta);
    const o = md.objetos.get(String(id));
    if (!o) return;
    const s = md.unidad;
    if (o.vertices && o.triangulos) {
      const base = pos.length / 3;
      const v = o.vertices;
      for (let i = 0; i < v.length; i += 3) {
        const x = v[i] * s, y = v[i + 1] * s, z = v[i + 2] * s;
        pos.push(m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3], m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3], m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3]);
      }
      for (const t of o.triangulos) idx.push(t + base);
    }
    for (const c of o.componentes) await juntar(c.ruta || ruta, c.objectid, por(m, c.transform), pos, idx, profundidad + 1);
  }
  const piezas = [];
  for (const [n, item] of principal.armado.entries()) {
    const pos = [], idx = [];
    await juntar(item.ruta || raiz, item.objectid, item.transform, pos, idx);
    if (!idx.length) continue;
    const o = principal.objetos.get(String(item.objectid));
    piezas.push({ nombre: o?.nombre || nombres.get(String(item.objectid)) || `Pieza ${n + 1}`, malla: { vertices: Float32Array.from(pos), indices: Uint32Array.from(idx) } });
  }
  if (!piezas.length) throw new Error('El 3MF no trae piezas (¿es un .gcode.3mf ya laminado? Ese va en la Calculadora).');
  return piezas;
}
