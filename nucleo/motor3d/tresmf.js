// Arma un 3MF que Bambu Studio abre con cada pieza asignada a su filamento
// y repartida en varias placas. Formato revisado contra el código de Bambu Studio
// (src/libslic3r/Format/bbs_3mf.cpp y src/slic3r/GUI/PartPlate.cpp).
import { crearZip } from '../zip-escritor.js';
import { caja } from './malla.js';

// Separación entre placas que usa Bambu Studio: 1/5 del tamaño de la cama.
const HUECO_PLACAS = 1 / 5;

export function columnasDePlacas(n) {
  const v = Math.sqrt(n);
  const r = Math.round(v);
  return v > r ? r + 1 : r;
}

// Dónde empieza la placa i (0, 1, 2…) cuando hay n placas en total.
export function origenDePlaca(i, n, cama) {
  const cols = columnasDePlacas(n);
  const fila = Math.floor(i / cols), col = i % cols;
  return [col * cama.x * (1 + HUECO_PLACAS), -fila * cama.y * (1 + HUECO_PLACAS)];
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (x) => {
  const t = x.toFixed(4);
  return t.includes('.') ? t.replace(/0+$/, '').replace(/\.$/, '') : t;
};

function mallaXML(id, malla, dx, dy, dz) {
  const v = malla.vertices, t = malla.indices;
  const partes = [`  <object id="${id}" type="model">\n   <mesh>\n    <vertices>\n`];
  const lote = [];
  for (let i = 0; i < v.length; i += 3) {
    lote.push(`     <vertex x="${num(v[i] + dx)}" y="${num(v[i + 1] + dy)}" z="${num(v[i + 2] + dz)}"/>`);
    if (lote.length === 5000) { partes.push(lote.join('\n'), '\n'); lote.length = 0; }
  }
  if (lote.length) { partes.push(lote.join('\n'), '\n'); lote.length = 0; }
  partes.push('    </vertices>\n    <triangles>\n');
  for (let i = 0; i < t.length; i += 3) {
    lote.push(`     <triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`);
    if (lote.length === 5000) { partes.push(lote.join('\n'), '\n'); lote.length = 0; }
  }
  if (lote.length) partes.push(lote.join('\n'), '\n');
  partes.push('    </triangles>\n   </mesh>\n  </object>\n');
  return partes.join('');
}

/**
 * proyecto = {
 *   titulo,
 *   cama: { x: 330, y: 320 },
 *   objetos: [{ id, nombre, partes: [{ nombre, malla, filamento }] }],   // filamento: 1, 2, 3…
 *   placas: [{ nombre, piezas: [{ objeto, x, y }] }],                    // x, y: centro de la pieza en la cama (mm)
 * }
 * Regresa los bytes del .3mf.
 */
export async function crear3MF(proyecto) {
  const { titulo = 'Pez Lab', cama = { x: 330, y: 320 }, objetos, placas } = proyecto;
  const recursos = [];
  const settings = [];
  const idObjeto = new Map();
  let siguiente = 1;

  objetos.forEach((obj) => {
    // Todas las partes del objeto se mueven juntas: centro en X/Y y base en Z = 0.
    const cajas = obj.partes.map((p) => caja(p.malla));
    const min = [0, 1, 2].map((k) => Math.min(...cajas.map((c) => c.min[k])));
    const max = [0, 1, 2].map((k) => Math.max(...cajas.map((c) => c.max[k])));
    const dx = -(min[0] + max[0]) / 2, dy = -(min[1] + max[1]) / 2, dz = -min[2];

    const idsPartes = obj.partes.map((p) => {
      const id = siguiente++;
      recursos.push(mallaXML(id, p.malla, dx, dy, dz));
      return id;
    });
    const id = siguiente++;
    idObjeto.set(obj.id, id);
    recursos.push(`  <object id="${id}" type="model">\n   <components>\n${idsPartes.map((pid) =>
      `    <component objectid="${pid}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>`).join('\n')}\n   </components>\n  </object>\n`);

    const caras = obj.partes.reduce((s, p) => s + p.malla.indices.length / 3, 0);
    settings.push(`  <object id="${id}">
    <metadata key="name" value="${esc(obj.nombre)}"/>
    <metadata key="extruder" value="${obj.partes[0].filamento}"/>
    <metadata face_count="${caras}"/>
${obj.partes.map((p, k) => `    <part id="${idsPartes[k]}" subtype="normal_part">
      <metadata key="name" value="${esc(p.nombre)}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <metadata key="extruder" value="${p.filamento}"/>
      <mesh_stat face_count="${p.malla.indices.length / 3}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>
    </part>`).join('\n')}
  </object>\n`);
  });

  const items = [];
  const instancias = new Map(); // objeto → cuántas copias van
  let identificador = 100;
  const placasXML = placas.map((placa, i) => {
    const [ox, oy] = origenDePlaca(i, placas.length, cama);
    const lineas = placa.piezas.map((pz) => {
      const id = idObjeto.get(pz.objeto);
      if (!id) throw new Error(`Falta el objeto ${pz.objeto}`);
      const copia = instancias.get(pz.objeto) || 0;
      instancias.set(pz.objeto, copia + 1);
      items.push(`  <item objectid="${id}" transform="1 0 0 0 1 0 0 0 1 ${num(ox + pz.x)} ${num(oy + pz.y)} 0" printable="1"/>`);
      return `    <model_instance>
      <metadata key="object_id" value="${id}"/>
      <metadata key="instance_id" value="${copia}"/>
      <metadata key="identify_id" value="${identificador++}"/>
    </model_instance>`;
    });
    return `  <plate>
    <metadata key="plater_id" value="${i + 1}"/>
    <metadata key="plater_name" value="${esc(placa.nombre || '')}"/>
    <metadata key="locked" value="false"/>
${lineas.join('\n')}
  </plate>\n`;
  });

  // Fecha de aquí (no la de Londres): después de las 6 de la tarde en México, UTC ya es mañana.
  const f = new Date();
  const hoy = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
  const modelo = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
 <metadata name="Application">BambuStudio-02.00.00.00</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <metadata name="Title">${esc(titulo)}</metadata>
 <metadata name="Designer">Pez Lab</metadata>
 <metadata name="CreationDate">${hoy}</metadata>
 <metadata name="ModificationDate">${hoy}</metadata>
 <resources>
${recursos.join('')} </resources>
 <build>
${items.join('\n')}
 </build>
</model>
`;
  const config = `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${settings.join('')}${placasXML.join('')}</config>\n`;

  return crearZip([
    { nombre: '[Content_Types].xml', datos: `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
 <Default Extension="config" ContentType="text/xml"/>
</Types>
` },
    { nombre: '_rels/.rels', datos: `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
` },
    { nombre: '3D/3dmodel.model', datos: modelo },
    { nombre: 'Metadata/model_settings.config', datos: config },
  ]);
}
