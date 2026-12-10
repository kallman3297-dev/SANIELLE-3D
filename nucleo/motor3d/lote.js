// Junta las piezas de un lote en placas por color y prepara el 3MF.
// Sirve para cualquier generador (esferas, letreros, llaveros…).
import { caja, volumen, radioHuella } from './malla.js';
import { acomodar } from './acomodo.js';
import { crear3MF } from './tresmf.js';

export const DENSIDAD = { PLA: 1.24, PETG: 1.27, TPU: 1.21, ABS: 1.04, ASA: 1.07 };
export const densidadDe = (rollo) => DENSIDAD[(rollo?.tipo || 'PLA').toUpperCase()] || 1.24;

/**
 * objetos: [{ id, nombre, partes: [{ nombre, malla, rollo }] }]   (rollo = objeto de estado.filamentos)
 * copias:  [{ objeto, grupo }]   cada copia es una pieza a imprimir; las del mismo grupo comparten placas
 * nombresGrupo: { grupo: 'Nombre de la placa' }
 * opciones: { cama, maximo, separacion }
 */
export function armarLote({ objetos, copias, nombresGrupo = {}, cama = { x: 330, y: 320 }, maximo = 0, separacion = 4 }) {
  // Filamento 1, 2, 3… en el orden en que aparecen los rollos.
  const numeros = new Map();
  for (const o of objetos) for (const p of o.partes) {
    const clave = p.rollo?.id || 'sin-rollo';
    if (!numeros.has(clave)) numeros.set(clave, { numero: numeros.size + 1, rollo: p.rollo || null });
  }
  const filamentoDe = (rollo) => numeros.get(rollo?.id || 'sin-rollo').numero;

  const porId = new Map(objetos.map((o) => [o.id, o]));
  const huellas = new Map(objetos.map((o) => {
    const c = cajaDe(o);
    const radio = Math.max(...o.partes.map((p) => {
      const h = radioHuella(p.malla);
      return Math.hypot(h.centro[0] - c.cx, h.centro[1] - c.cy) + h.radio;
    }));
    return [o.id, { radio, ancho: c.w, largo: c.h }];
  }));

  // Agrupa y acomoda cada grupo por separado.
  const grupos = [];
  for (const c of copias) {
    let g = grupos.find((x) => x.id === c.grupo);
    if (!g) { g = { id: c.grupo, piezas: [] }; grupos.push(g); }
    g.piezas.push({ objeto: c.objeto, ...huellas.get(c.objeto) });
  }
  const placas = [];
  for (const g of grupos) {
    const acomodadas = acomodar(g.piezas, { cama, maximo, separacion });
    acomodadas.forEach((pl, i) => placas.push({
      nombre: acomodadas.length > 1 ? `${nombresGrupo[g.id] || g.id} ${i + 1}` : (nombresGrupo[g.id] || g.id),
      grupo: g.id,
      piezas: pl.piezas,
    }));
  }

  // Gramos por rollo (volumen × densidad), contando cada copia.
  const gramos = new Map();
  for (const c of copias) for (const p of porId.get(c.objeto).partes) {
    const g = (volumen(p.malla) / 1000) * densidadDe(p.rollo);
    const clave = p.rollo?.id || 'sin-rollo';
    gramos.set(clave, (gramos.get(clave) || 0) + g);
  }

  const proyecto = {
    cama,
    objetos: objetos.map((o) => ({ id: o.id, nombre: o.nombre, partes: o.partes.map((p) => ({ nombre: p.nombre, malla: p.malla, filamento: filamentoDe(p.rollo) })) })),
    placas: placas.map((pl) => ({ nombre: pl.nombre, piezas: pl.piezas.map(({ objeto, x, y }) => ({ objeto, x, y })) })),
  };

  return {
    proyecto,
    placas,
    filamentos: [...numeros.values()],
    gramos: [...numeros.values()].map((f) => ({ rollo: f.rollo, numero: f.numero, gramos: gramos.get(f.rollo?.id || 'sin-rollo') || 0 })),
    crear3MF: (titulo) => crear3MF({ ...proyecto, titulo }),
    // Para la vista previa de placas: dónde va cada parte.
    piezasDePlaca: (i) => placas[i].piezas.flatMap((pz) => {
      const o = porId.get(pz.objeto);
      const c = cajaDe(o);
      return o.partes.map((p) => ({ malla: p.malla, rollo: p.rollo, matriz: [[1, 0, 0, pz.x - c.cx], [0, 1, 0, pz.y - c.cy], [0, 0, 1, -c.minZ], [0, 0, 0, 1]] }));
    }),
  };
}

function cajaDe(o) {
  const cajas = o.partes.map((p) => caja(p.malla));
  const min = [0, 1, 2].map((k) => Math.min(...cajas.map((c) => c.min[k])));
  const max = [0, 1, 2].map((k) => Math.max(...cajas.map((c) => c.max[k])));
  return { cx: (min[0] + max[0]) / 2, cy: (min[1] + max[1]) / 2, minZ: min[2], w: max[0] - min[0], h: max[1] - min[1] };
}
