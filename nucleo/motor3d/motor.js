// Motor 3D: corre un archivo .scad con parámetros y regresa la malla.
// Todo pasa dentro del navegador, sin internet (OpenSCAD en WebAssembly).
import { leerSTL } from './malla.js';
import { bytesDe, nombreArchivo } from './tipografias.js';

let trabajador = null;
let contador = 0;
const pendientes = new Map();
let cola = Promise.resolve();
let generacion = 0; // cambia con cada cancelarTodo: lo que estaba en la fila ya no se calcula
const cache = new Map();
const MAX_CACHE = 80;

function obtenerTrabajador() {
  if (trabajador) return trabajador;
  trabajador = new Worker(new URL('./openscad-trabajador.js', import.meta.url), { type: 'module' });
  trabajador.onmessage = (e) => {
    const p = pendientes.get(e.data.id);
    if (p) { pendientes.delete(e.data.id); p.ok(e.data); }
  };
  trabajador.onerror = (e) => {
    const err = new Error(`El motor 3D falló: ${e.message || 'error desconocido'}`);
    for (const p of pendientes.values()) p.mal(err);
    pendientes.clear();
    trabajador = null;
  };
  return trabajador;
}

// Detiene lo que esté calculando (por ejemplo, si cambias el diseño a medio cálculo).
const errorCancelado = () => Object.assign(new Error('Cancelado'), { cancelado: true });
export function cancelarTodo() {
  generacion++;
  if (trabajador) { trabajador.terminate(); trabajador = null; }
  const err = errorCancelado();
  for (const p of pendientes.values()) p.mal(err);
  pendientes.clear();
  cola = Promise.resolve();
}

const textosSCAD = new Map();
export function cargarSCAD(url) {
  if (!textosSCAD.has(url)) {
    textosSCAD.set(url, fetch(url).then((r) => {
      if (!r.ok) throw new Error(`No se encontró ${url}`);
      return r.text();
    }));
  }
  return textosSCAD.get(url);
}

// Convierte un valor de JavaScript a texto de OpenSCAD.
export function valorSCAD(v) {
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error('Número inválido'); return String(v); }
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return `[${v.map(valorSCAD).join(', ')}]`;
  return JSON.stringify(String(v).replace(/[\u0000-\u001f\u007f]/g, ''));
}

// Los parámetros van al final: en OpenSCAD gana la última asignación (igual que -D).
export function conParametros(scad, parametros) {
  const lineas = Object.entries(parametros).map(([k, v]) => {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw new Error(`Parámetro inválido: ${k}`);
    return `${k} = ${valorSCAD(v)};`;
  });
  return `${scad}\n\n// ——— Valores de Pez Lab ———\n${lineas.join('\n')}\n`;
}

// Lee las líneas ECHO de OpenSCAD: ECHO: "PEZ", "armado", [[1, 0, …]]
export function leerEcos(log) {
  const ecos = [];
  for (const l of log) {
    if (!l.startsWith('ECHO: ')) continue;
    try { ecos.push(JSON.parse(`[${l.slice(6).replace(/\bundef\b/g, 'null').replace(/\binf\b/g, '1e999')}]`)); }
    catch (_) { ecos.push([l.slice(6)]); }
  }
  return ecos;
}

/**
 * scad: texto del archivo .scad
 * parametros: { nombre: 'Sofía', diametro: 60, … }
 * tipografia / tipografias: las de tipografias.js que use el modelo (opcional)
 * formato: 'stl' (pieza 3D) o 'svg' (dibujo 2D)
 * Regresa { malla, ecos, avisos, ms } o, con 'svg', { svg, ecos, avisos, ms }
 */
export async function renderizar({ scad, parametros = {}, tipografia = null, tipografias = [], formato = 'stl', extras = [] }) {
  // extras: [{ ruta: '/lineas.svg', datos: 'texto' }] — archivos que el .scad importa (como el SVG del vitral)
  const fuentes = [...new Map([tipografia, ...tipografias].filter(Boolean).map((t) => [t.id, t])).values()];
  const fuente = conParametros(scad, parametros);
  const huella = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return `${t.length}:${(h >>> 0).toString(36)}`; };
  const clave = `${formato}\n${fuentes.map((t) => t.id).join(',') || '-'}\n${extras.map((x) => `${x.ruta}=${huella(String(x.datos))}`).join(',')}\n${fuente}`;
  if (cache.has(clave)) {
    const r = cache.get(clave);
    cache.delete(clave); cache.set(clave, r); // la más reciente al final
    return r;
  }
  const gen = generacion;
  const archivos = await Promise.all(fuentes.map(async (t) => ({ ruta: `/fonts/${nombreArchivo(t)}`, datos: await bytesDe(t) })));
  for (const x of extras) archivos.push({ ruta: x.ruta, datos: x.datos });

  const turno = cola.then(() => new Promise((ok, mal) => {
    // Si se canceló mientras esperaba su turno, ya no se manda al motor.
    if (gen !== generacion) { mal(errorCancelado()); return; }
    const id = ++contador;
    pendientes.set(id, { ok, mal });
    obtenerTrabajador().postMessage({ id, scad: fuente, archivos, formato });
  }));
  cola = turno.catch(() => {});
  const inicio = performance.now();
  const r = await turno;
  const ms = Math.round(performance.now() - inicio);

  const errores = r.log.filter((l) => /^ERROR/.test(l));
  if (!r.ok) {
    const vacio = r.log.some((l) => /top level object is empty/i.test(l));
    const msj = vacio ? 'El modelo quedó vacío.' : (errores[0] || r.log.slice(-1)[0] || 'OpenSCAD no pudo generar el modelo.');
    throw Object.assign(new Error(msj.replace(/^ERROR:\s*/, '')), { log: r.log, vacio });
  }
  const ecos = leerEcos(r.log);
  const avisos = ecos.filter((e) => e[0] === 'PEZ' && e[1] === 'aviso').map((e) => e[2]);
  const resultado = formato === 'svg'
    ? { svg: new TextDecoder().decode(r.stl), ecos, avisos, ms, log: r.log }
    : { malla: leerSTL(r.stl), ecos, avisos, ms, log: r.log };
  cache.set(clave, resultado);
  while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  return resultado;
}

// Busca un dato que el .scad mandó con echo("PEZ", nombre, valor).
export const eco = (resultado, nombre) => resultado.ecos.find((e) => e[0] === 'PEZ' && e[1] === nombre)?.[2];
