// Tipografías para los generadores: las gratuitas que vienen con la app
// y las que tú agregues (se guardan en tus datos y en el respaldo).

const ruta = (archivo) => new URL(`../../fuentes/${archivo}`, import.meta.url).href;

// familia/estilo: como los nombra la tipografía por dentro (OpenSCAD los busca así).
// peso: el grosor que usa la vista previa en el navegador.
export const INCLUIDAS = [
  { id: 'fredoka', nombre: 'Fredoka', archivo: 'Fredoka-Variable.ttf', familia: 'Fredoka', estilo: 'Bold', peso: 700, variable: '300 700', grupo: 'Redondas' },
  { id: 'lilita', nombre: 'Lilita One', archivo: 'LilitaOne-Regular.ttf', familia: 'Lilita One', grupo: 'Redondas' },
  { id: 'titan', nombre: 'Titan One', archivo: 'TitanOne-Regular.ttf', familia: 'Titan One', grupo: 'Redondas' },
  { id: 'chewy', nombre: 'Chewy', archivo: 'Chewy-Regular.ttf', familia: 'Chewy', grupo: 'Redondas' },
  { id: 'luckiest', nombre: 'Luckiest Guy', archivo: 'LuckiestGuy-Regular.ttf', familia: 'Luckiest Guy', grupo: 'Redondas' },
  { id: 'poppins', nombre: 'Poppins Bold', archivo: 'Poppins-Bold.ttf', familia: 'Poppins', estilo: 'Bold', peso: 700, grupo: 'Rectas' },
  { id: 'archivo', nombre: 'Archivo Black', archivo: 'ArchivoBlack-Regular.ttf', familia: 'Archivo Black', grupo: 'Rectas' },
  { id: 'anton', nombre: 'Anton', archivo: 'Anton-Regular.ttf', familia: 'Anton', grupo: 'Rectas' },
  { id: 'bebas', nombre: 'Bebas Neue', archivo: 'BebasNeue-Regular.ttf', familia: 'Bebas Neue', grupo: 'Rectas' },
  { id: 'bungee', nombre: 'Bungee', archivo: 'Bungee-Regular.ttf', familia: 'Bungee', grupo: 'Rectas' },
  { id: 'abril', nombre: 'Abril Fatface', archivo: 'AbrilFatface-Regular.ttf', familia: 'Abril Fatface', grupo: 'Con remates' },
  { id: 'alfa', nombre: 'Alfa Slab One', archivo: 'AlfaSlabOne-Regular.ttf', familia: 'Alfa Slab One', grupo: 'Con remates' },
  { id: 'cinzel', nombre: 'Cinzel Decorative', archivo: 'CinzelDecorative-Bold.ttf', familia: 'Cinzel Decorative', estilo: 'Bold', peso: 700, grupo: 'Con remates' },
  { id: 'pacifico', nombre: 'Pacifico', archivo: 'Pacifico-Regular.ttf', familia: 'Pacifico', grupo: 'Cursivas' },
  { id: 'lobster', nombre: 'Lobster', archivo: 'Lobster-Regular.ttf', familia: 'Lobster', grupo: 'Cursivas' },
  { id: 'lobster2', nombre: 'Lobster Two', archivo: 'LobsterTwo-Bold.ttf', familia: 'Lobster Two', estilo: 'Bold', peso: 700, grupo: 'Cursivas' },
  { id: 'leckerli', nombre: 'Leckerli One', archivo: 'LeckerliOne-Regular.ttf', familia: 'Leckerli One', grupo: 'Cursivas' },
  { id: 'kaushan', nombre: 'Kaushan Script', archivo: 'KaushanScript-Regular.ttf', familia: 'Kaushan Script', grupo: 'Cursivas' },
  { id: 'damion', nombre: 'Damion', archivo: 'Damion-Regular.ttf', familia: 'Damion', grupo: 'Cursivas' },
  { id: 'courgette', nombre: 'Courgette', archivo: 'Courgette-Regular.ttf', familia: 'Courgette', grupo: 'Cursivas' },
  { id: 'dancing', nombre: 'Dancing Script', archivo: 'DancingScript-Variable.ttf', familia: 'Dancing Script', estilo: 'Bold', peso: 700, variable: '400 700', grupo: 'Cursivas' },
  { id: 'cookie', nombre: 'Cookie', archivo: 'Cookie-Regular.ttf', familia: 'Cookie', grupo: 'Cursivas', nota: 'Delgada: mejor en esferas grandes' },
  { id: 'berkshire', nombre: 'Berkshire Swash', archivo: 'BerkshireSwash-Regular.ttf', familia: 'Berkshire Swash', grupo: 'Cursivas' },
  { id: 'christmas', nombre: 'Mountains of Christmas', archivo: 'MountainsofChristmas-Bold.ttf', familia: 'Mountains of Christmas', estilo: 'Bold', peso: 700, grupo: 'Navideñas y divertidas' },
  { id: 'candy', nombre: 'Emilys Candy', archivo: 'EmilysCandy-Regular.ttf', familia: 'Emilys Candy', grupo: 'Navideñas y divertidas' },
  { id: 'caveat', nombre: 'Caveat Brush', archivo: 'CaveatBrush-Regular.ttf', familia: 'Caveat Brush', grupo: 'Navideñas y divertidas' },
];

export const GRUPOS = ['Cursivas', 'Redondas', 'Rectas', 'Con remates', 'Navideñas y divertidas', 'Tuyas'];

// Todas: las incluidas y las tuyas.
export function todas(estado) {
  const propias = (estado?.tipografias || []).map((t) => ({ ...t, grupo: 'Tuyas', propia: true }));
  return [...INCLUIDAS, ...propias];
}
export const buscar = (estado, id) => todas(estado).find((t) => t.id === id) || INCLUIDAS.find((t) => t.id === 'pacifico');

// Cómo la pide OpenSCAD: "Familia:style=Estilo".
export const nombreOpenSCAD = (t) => (t.estilo ? `${t.familia}:style=${t.estilo}` : t.familia);
export const nombreArchivo = (t) => t.archivo || `${t.id}.${t.formato || 'ttf'}`;

// ——— Bytes de la tipografía ———
const cacheBytes = new Map();
export async function bytesDe(t) {
  if (cacheBytes.has(t.id)) return cacheBytes.get(t.id);
  let bytes;
  if (t.propia) bytes = deBase64(t.base64);
  else {
    const r = await fetch(ruta(t.archivo));
    if (!r.ok) throw new Error(`No se encontró la tipografía ${t.nombre}`);
    bytes = new Uint8Array(await r.arrayBuffer());
  }
  cacheBytes.set(t.id, bytes);
  return bytes;
}

// ——— Mostrarla en pantalla ———
const cargadas = new Map();
export const familiaCSS = (t) => `PezLab-${t.id}`;
export async function usarEnNavegador(t) {
  if (cargadas.has(t.id)) return cargadas.get(t.id);
  const promesa = (async () => {
    const bytes = await bytesDe(t);
    // En las tipografías variables el rango deja que el navegador use el grosor exacto (Bold).
    const cara = new FontFace(familiaCSS(t), bytes.slice().buffer, t.variable ? { weight: t.variable } : (t.peso ? { weight: String(t.peso) } : {}));
    await cara.load();
    document.fonts.add(cara);
    return familiaCSS(t);
  })();
  cargadas.set(t.id, promesa);
  try { return await promesa; } catch (e) { cargadas.delete(t.id); throw e; }
}
export const fuenteCSS = (t, px) => `${t.peso || 400} ${px}px "${familiaCSS(t)}"`;

// Ancho ÷ alto de la tinta del texto, igual que lo acomoda esfera.scad.
// Con "/" se parte en dos renglones; cada renglón se centra a ±0.5423 em.
export async function proporcionTexto(texto, t) {
  await usarEnNavegador(t);
  const lienzo = document.createElement('canvas');
  const ctx = lienzo.getContext('2d');
  ctx.font = fuenteCSS(t, 100);
  // Igual que renglones() en los .scad: se parte en la primera "/" y lo demás va en el segundo renglón.
  const corte = texto.indexOf('/');
  const lineas = corte < 0 ? [texto] : [texto.slice(0, corte), texto.slice(corte + 1)];
  const medidas = lineas.map((l) => {
    const m = ctx.measureText(l || ' ');
    return { w: (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 100, h: (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 100 };
  });
  const ancho = Math.max(...medidas.map((m) => m.w));
  const alto = medidas.length === 1 ? medidas[0].h : 2 * 0.5423 + (medidas[0].h + medidas[1].h) / 2;
  return alto > 0 ? Math.round((ancho / alto) * 1000) / 1000 : 1;
}

// ——— Agregar una tipografía tuya (.ttf u .otf) ———
export async function leerArchivoTipografia(archivo) {
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const info = leerNombres(bytes);
  if (!info.familia) throw new Error('Ese archivo no parece una tipografía .ttf u .otf');
  const formato = /\.otf$/i.test(archivo.name) ? 'otf' : 'ttf';
  const id = `propia-${Date.now().toString(36)}`;
  const estilo = info.estilo && !/^(regular|normal)$/i.test(info.estilo) ? info.estilo : '';
  return {
    id,
    nombre: estilo ? `${info.familia} ${estilo}` : info.familia,
    familia: info.familia,
    estilo,
    peso: /bold|black|heavy/i.test(estilo) ? 700 : 400,
    formato,
    archivo: `${id}.${formato}`,
    base64: aBase64(bytes),
  };
}

// Lee la tabla "name" de un TTF/OTF: familia (16 o 1) y estilo (17 o 2).
// Muchas tipografías (las de Windows, por ejemplo) traen el estilo en varios idiomas
// ("Negrita", "Gras", "Fett"…): se prefiere el inglés de Windows, que es como lo pide OpenSCAD.
const prioridadNombre = (plataforma, idioma) => (plataforma === 3 && idioma === 0x409 ? 4
  : plataforma === 0 ? 3 : plataforma === 1 && idioma === 0 ? 2 : plataforma === 3 ? 1 : 0);
export function leerNombres(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12) return {};
  const tablas = v.getUint16(4);
  let nameOff = -1;
  for (let i = 0; i < tablas; i++) {
    const o = 12 + i * 16;
    if (o + 16 > bytes.length) return {};
    if (String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]) === 'name') nameOff = v.getUint32(o + 8);
  }
  if (nameOff < 0) return {};
  const n = v.getUint16(nameOff + 2), cadenas = nameOff + v.getUint16(nameOff + 4);
  const encontrados = {};
  const prioridad = {};
  for (let i = 0; i < n; i++) {
    const r = nameOff + 6 + i * 12;
    if (r + 12 > bytes.length) break;
    const plataforma = v.getUint16(r), idioma = v.getUint16(r + 4), idNombre = v.getUint16(r + 6), largo = v.getUint16(r + 8), off = v.getUint16(r + 10);
    if (![1, 2, 16, 17].includes(idNombre)) continue;
    const crudo = bytes.subarray(cadenas + off, cadenas + off + largo);
    let texto = '';
    if (plataforma === 3 || plataforma === 0) for (let k = 0; k + 1 < crudo.length; k += 2) texto += String.fromCharCode((crudo[k] << 8) | crudo[k + 1]);
    else texto = String.fromCharCode(...crudo);
    const p = prioridadNombre(plataforma, idioma);
    if (texto && (!(idNombre in prioridad) || p > prioridad[idNombre])) { encontrados[idNombre] = texto; prioridad[idNombre] = p; }
  }
  return { familia: encontrados[16] || encontrados[1], estilo: encontrados[17] || encontrados[2] };
}

export function aBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function deBase64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
