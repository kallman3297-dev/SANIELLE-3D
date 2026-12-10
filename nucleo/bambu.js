// Lee el .gcode.3mf que exporta Bambu Studio (placa ya laminada).
// Los datos vienen en Metadata/slice_info.config:
//   <plate> <metadata key="prediction" value="segundos"/> <metadata key="weight" value="gramos"/>
//           <filament id="1" type="PLA" color="#FF0000" used_m="4.8" used_g="14.21"/>
//           <object name="..."/> </plate>
import { listarZip, leerTexto, leerEntrada } from './zip.js';

const desescapar = (s) => s
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function atributos(etiqueta) {
  const a = {};
  for (const m of etiqueta.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) a[m[1]] = desescapar(m[2]);
  return a;
}

// Interpreta el texto de slice_info.config.
export function leerSliceInfo(xml) {
  const placas = [];
  for (const bloque of xml.matchAll(/<plate\b[^>]*>([\s\S]*?)<\/plate>/g)) {
    const cuerpo = bloque[1];
    const meta = {};
    for (const m of cuerpo.matchAll(/<metadata\b[^>]*>/g)) {
      const a = atributos(m[0]);
      if (a.key) meta[a.key] = a.value;
    }
    const filamentos = [...cuerpo.matchAll(/<filament\b[^>]*>/g)].map((m) => {
      const a = atributos(m[0]);
      return {
        slot: parseInt(a.id, 10) || 0,
        tipo: a.type || '',
        color: (a.color || '').slice(0, 7).toUpperCase(),
        gramosExactos: parseFloat(a.used_g) || 0,
        metros: parseFloat(a.used_m) || 0,
      };
    }).filter((f) => f.gramosExactos > 0);
    const objetos = [...cuerpo.matchAll(/<object\b[^>]*>/g)]
      .map((m) => atributos(m[0]))
      .filter((a) => a.skipped !== 'true')
      .map((a) => a.name || 'Objeto');
    const segundos = parseFloat(meta.prediction);
    placas.push({
      indice: parseInt(meta.index, 10) || placas.length + 1,
      segundos: Number.isFinite(segundos) ? segundos : null,
      gramosTotales: parseFloat(meta.weight) || filamentos.reduce((s, f) => s + f.gramosExactos, 0),
      soporte: meta.support_used === 'true',
      fuera: meta.outside === 'true',
      boquilla: meta.nozzle_diameters || '',
      // Para la calculadora: minutos y gramos enteros, siempre hacia arriba para no quedar cortos.
      minutos: Number.isFinite(segundos) ? Math.ceil(segundos / 60) : 0,
      filamentos: filamentos.map((f) => ({ ...f, gramos: Math.ceil(f.gramosExactos) })),
      objetos,
    });
  }
  return placas;
}

// Abre el archivo completo y regresa sus placas con imagen de vista previa.
export async function leerArchivoBambu(buffer, nombreArchivo = '') {
  const zip = listarZip(buffer);
  const info = await leerTexto(zip, 'Metadata/slice_info.config');
  const placas = info ? leerSliceInfo(info).filter((p) => p.segundos !== null) : [];
  if (!placas.length) {
    throw new Error('Este archivo no está laminado. En Bambu Studio lamina la placa y usa Archivo → Exportar → "Export plate sliced file".');
  }
  for (const p of placas) {
    try {
      const png = await leerEntrada(zip, `Metadata/plate_${p.indice}.png`);
      if (png && typeof URL !== 'undefined' && URL.createObjectURL && typeof Blob !== 'undefined') {
        p.imagen = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
      }
    } catch (e) { /* sin imagen, no pasa nada */ }
  }
  const nombre = nombreArchivo.replace(/\.gcode\.3mf$/i, '').replace(/\.3mf$/i, '');
  return { nombre, placas };
}

// Busca el rollo que mejor coincide con el color (y tipo) del archivo.
export function rolloParecido(filamentoArchivo, rollos, yaUsados = new Set()) {
  const rgb = (hex) => {
    const m = /^#?([0-9a-f]{6})/i.exec(hex || '');
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const objetivo = rgb(filamentoArchivo.color);
  let mejor = null;
  let distanciaMejor = Infinity;
  for (const r of rollos) {
    const c = rgb(r.colorHex);
    if (!objetivo || !c) continue;
    let d = Math.hypot(objetivo[0] - c[0], objetivo[1] - c[1], objetivo[2] - c[2]);
    if (filamentoArchivo.tipo && r.tipo && filamentoArchivo.tipo.toUpperCase() !== r.tipo.toUpperCase()) d += 80;
    if (yaUsados.has(r.id)) d += 40;
    if (d < distanciaMejor) { distanciaMejor = d; mejor = r; }
  }
  // Si el color está muy lejos, no es confiable: se marca para revisar.
  if (mejor && distanciaMejor <= 60) return { rollo: mejor, seguro: true };
  // Aun así se propone el más parecido (si no lo usa ya otro color); si no, el primero libre.
  if (mejor && !yaUsados.has(mejor.id)) return { rollo: mejor, seguro: false };
  const libre = rollos.find((r) => !yaUsados.has(r.id)) || rollos[0] || null;
  return { rollo: libre, seguro: false };
}
