// Lector mínimo de archivos ZIP (los 3MF son ZIP por dentro).
// Usa la descompresión que ya trae el navegador: no necesita librerías ni internet.

const u16 = (v, o) => v.getUint16(o, true);
const u32 = (v, o) => v.getUint32(o, true);
const u64 = (v, o) => Number(v.getBigUint64(o, true));

const DANADO = 'El archivo está incompleto o dañado. Vuelve a exportarlo (o descargarlo) e inténtalo otra vez.';

// Regresa un mapa { 'ruta/del/archivo': entrada } para leer después con leerEntrada().
export function listarZip(buffer) {
  try { return listar(buffer); } catch (e) {
    // Un índice que apunta fuera del archivo truena con un error en inglés (RangeError): se explica en español.
    if (e instanceof RangeError) throw new Error(DANADO);
    throw e;
  }
}

function listar(buffer) {
  const v = new DataView(buffer);
  let fin = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
    if (u32(v, i) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error('El archivo no es un 3MF válido (no se pudo abrir).');

  let total = u16(v, fin + 10);
  let inicioDir = u32(v, fin + 16);
  if (inicioDir === 0xffffffff || total === 0xffff) {
    // Formato ZIP64
    const loc = fin - 20;
    if (loc < 0 || u32(v, loc) !== 0x07064b50) throw new Error('ZIP64 no reconocido.');
    const fin64 = u64(v, loc + 8);
    total = u64(v, fin64 + 32);
    inicioDir = u64(v, fin64 + 48);
  }

  const entradas = {};
  const texto = new TextDecoder();
  let p = inicioDir;
  for (let n = 0; n < total; n++) {
    if (u32(v, p) !== 0x02014b50) throw new Error('El índice del 3MF está dañado.');
    const metodo = u16(v, p + 10);
    let comprimido = u32(v, p + 20);
    let tamano = u32(v, p + 24);
    const largoNombre = u16(v, p + 28);
    const largoExtra = u16(v, p + 30);
    const largoComentario = u16(v, p + 32);
    let local = u32(v, p + 42);
    const nombre = texto.decode(new Uint8Array(buffer, p + 46, largoNombre));
    // Tamaños grandes vienen en el campo extra ZIP64
    let e = p + 46 + largoNombre;
    const finExtra = e + largoExtra;
    while (e + 4 <= finExtra) {
      const id = u16(v, e); const len = u16(v, e + 2); let q = e + 4;
      if (id === 0x0001) {
        if (tamano === 0xffffffff) { tamano = u64(v, q); q += 8; }
        if (comprimido === 0xffffffff) { comprimido = u64(v, q); q += 8; }
        if (local === 0xffffffff) { local = u64(v, q); }
      }
      e += 4 + len;
    }
    entradas[nombre] = { nombre, metodo, comprimido, tamano, local };
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return { buffer, entradas };
}

export async function leerEntrada(zip, nombre) {
  const ent = zip.entradas[nombre];
  if (!ent) return null;
  const v = new DataView(zip.buffer);
  let datos;
  try {
    if (u32(v, ent.local) !== 0x04034b50) throw new RangeError();
    const inicio = ent.local + 30 + u16(v, ent.local + 26) + u16(v, ent.local + 28);
    datos = new Uint8Array(zip.buffer, inicio, ent.comprimido);
  } catch (e) { throw new Error(DANADO); }
  if (ent.metodo === 0) return datos.slice();
  if (ent.metodo !== 8) throw new Error(`Compresión no soportada en ${nombre}.`);
  try {
    const flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(flujo).arrayBuffer());
  } catch (e) {
    // Datos comprimidos dañados: el navegador da un TypeError sin mensaje.
    throw new Error(DANADO);
  }
}

export async function leerTexto(zip, nombre) {
  const bytes = await leerEntrada(zip, nombre);
  return bytes ? new TextDecoder().decode(bytes) : null;
}
