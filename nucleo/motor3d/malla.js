// Mallas 3D: leer STL, juntar vértices repetidos, medir y mover.
// Una malla es { vertices: Float32Array [x,y,z,...], indices: Uint32Array [a,b,c,...] }.

// Lee un STL binario o de texto y regresa la malla con vértices compartidos.
export function leerSTL(datos) {
  const bytes = datos instanceof Uint8Array ? datos : new Uint8Array(datos);
  // Algunos programas ponen una marca (BOM) o espacios antes de "solid" en los STL de texto.
  const inicio = new TextDecoder().decode(bytes.subarray(0, Math.min(300, bytes.length))).replace(/^\uFEFF/, '').trimStart();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const binario = !(inicio.startsWith('solid') && inicio.includes('facet'))
    || (bytes.length >= 84 && 84 + v.getUint32(80, true) * 50 === bytes.length);
  let posiciones;
  if (binario) {
    if (bytes.length < 84) return { vertices: new Float32Array(0), indices: new Uint32Array(0) };
    const n = v.getUint32(80, true);
    if (84 + n * 50 > bytes.length) throw new Error('El STL está incompleto o dañado. Vuelve a exportarlo (o descargarlo) e inténtalo otra vez.');
    posiciones = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) {
      const o = 84 + i * 50 + 12;
      for (let k = 0; k < 9; k++) posiciones[i * 9 + k] = v.getFloat32(o + k * 4, true);
    }
  } else {
    const nums = [];
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    const texto = new TextDecoder().decode(bytes);
    let m;
    while ((m = re.exec(texto))) nums.push(+m[1], +m[2], +m[3]);
    posiciones = new Float32Array(nums);
  }
  return indexar(posiciones);
}

// Junta los vértices que están en el mismo lugar exacto.
export function indexar(posiciones) {
  const mapa = new Map();
  const verts = [];
  const indices = new Uint32Array(posiciones.length / 3);
  const f = new Float32Array(3);
  const u = new Uint32Array(f.buffer);
  for (let i = 0; i < posiciones.length; i += 3) {
    f[0] = posiciones[i]; f[1] = posiciones[i + 1]; f[2] = posiciones[i + 2];
    const clave = `${u[0]},${u[1]},${u[2]}`;
    let id = mapa.get(clave);
    if (id === undefined) { id = verts.length / 3; mapa.set(clave, id); verts.push(f[0], f[1], f[2]); }
    indices[i / 3] = id;
  }
  // Quita triángulos que quedaron sin área (dos esquinas iguales).
  const limpios = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (a !== b && b !== c && a !== c) limpios.push(a, b, c);
  }
  return { vertices: new Float32Array(verts), indices: new Uint32Array(limpios) };
}

export function caja(malla) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const v = malla.vertices;
  for (let i = 0; i < v.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (v[i + k] < min[k]) min[k] = v[i + k];
      if (v[i + k] > max[k]) max[k] = v[i + k];
    }
  }
  return { min, max, tamano: max.map((x, k) => x - min[k]) };
}

// Volumen en mm³ (la malla debe estar cerrada).
export function volumen(malla) {
  const v = malla.vertices, t = malla.indices;
  let suma = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
    suma += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1])
      - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c])
      + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
  }
  return Math.abs(suma / 6);
}

// Radio de la huella sobre la cama, medido desde el centro de la caja.
export function radioHuella(malla) {
  const { min, max } = caja(malla);
  const cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2;
  const v = malla.vertices;
  let r2 = 0;
  for (let i = 0; i < v.length; i += 3) {
    const dx = v[i] - cx, dy = v[i + 1] - cy;
    if (dx * dx + dy * dy > r2) r2 = dx * dx + dy * dy;
  }
  return { radio: Math.sqrt(r2), centro: [cx, cy], minZ: min[2] };
}

// Aplica una matriz 4×4 (por renglones) y regresa una malla nueva.
export function transformar(malla, m) {
  const v = malla.vertices;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i += 3) {
    const x = v[i], y = v[i + 1], z = v[i + 2];
    out[i] = m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3];
    out[i + 1] = m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3];
    out[i + 2] = m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3];
  }
  return { vertices: out, indices: malla.indices };
}

export const mover = (x, y, z) => [[1, 0, 0, x], [0, 1, 0, y], [0, 0, 1, z], [0, 0, 0, 1]];
export function multiplicar(a, b) {
  return a.map((fila) => [0, 1, 2, 3].map((j) => fila[0] * b[0][j] + fila[1] * b[1][j] + fila[2] * b[2][j] + fila[3] * b[3][j]));
}

// STL binario (para descargar).
export function escribirSTL(malla, nombre = 'Pez Lab') {
  const t = malla.indices, v = malla.vertices;
  const n = t.length / 3;
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  const cab = new TextEncoder().encode(nombre.slice(0, 79));
  new Uint8Array(buf, 0, cab.length).set(cab);
  dv.setUint32(80, n, true);
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50;
    const p = [t[i * 3] * 3, t[i * 3 + 1] * 3, t[i * 3 + 2] * 3];
    const ux = v[p[1]] - v[p[0]], uy = v[p[1] + 1] - v[p[0] + 1], uz = v[p[1] + 2] - v[p[0] + 2];
    const wx = v[p[2]] - v[p[0]], wy = v[p[2] + 1] - v[p[0] + 1], wz = v[p[2] + 2] - v[p[0] + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
    for (let k = 0; k < 3; k++) {
      dv.setFloat32(o + 12 + k * 12, v[p[k]], true);
      dv.setFloat32(o + 16 + k * 12, v[p[k] + 1], true);
      dv.setFloat32(o + 20 + k * 12, v[p[k] + 2], true);
    }
  }
  return new Uint8Array(buf);
}
