// Cuentas de "¿Cabe en la cama?": medidas, si cabe, a qué escala, cuántas por placa y gramos estimados.
import { caja, volumen, radioHuella, transformar } from '../../nucleo/motor3d/malla.js';
import { acomodar } from '../../nucleo/motor3d/acomodo.js';

export const MARGEN = 6;          // mm libres en la orilla de la cama (igual que el acomodo)
export const ESPESOR_CASCARA = 0.85; // mm: paredes + tapas promedio del perfil 0.20 mm de Bambu

export function area(malla) {
  const v = malla.vertices, t = malla.indices;
  let s = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    s += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
  }
  return s;
}

/** Deja la pieza centrada en la cama y apoyada en z = 0. */
export function centrar(malla) {
  const { min, max } = caja(malla);
  return transformar(malla, [[1, 0, 0, -(min[0] + max[0]) / 2], [0, 1, 0, -(min[1] + max[1]) / 2], [0, 0, 1, -min[2]], [0, 0, 0, 1]]);
}

/** Medidas de la pieza a escala 1. */
export function medir(malla) {
  const { tamano } = caja(malla);
  return { tamano, volumen: volumen(malla), area: area(malla), radio: radioHuella(malla).radio };
}

/**
 * Filamento de una pieza impresa (no es sólida): cáscara + relleno del interior.
 * Es un estimado (±20 %): el bueno sale al laminar en Bambu Studio.
 */
export function estimarGramos({ volumen: vol, area: ar }, { relleno = 0.15, densidad = 1.24, espesor = ESPESOR_CASCARA } = {}) {
  const cascara = Math.min(vol, ar * espesor);
  return ((cascara + relleno * (vol - cascara)) / 1000) * densidad;
}
export const escalarMedidas = (m, s) => ({ tamano: m.tamano.map((v) => v * s), volumen: m.volumen * s ** 3, area: m.area * s * s, radio: m.radio * s });

/**
 * ¿Cabe en la cama? Prueba la pieza como viene y girada 90°.
 * → { cabe, girar, escalaMax (la escala más grande que sí cabe), motivo }
 */
export function revisarCama(tamano, cama) {
  const [x, y, z] = tamano;
  const lx = cama.x - 2 * MARGEN, ly = cama.y - 2 * MARGEN, lz = cama.z || 325;
  const normal = x <= lx && y <= ly, girada = y <= lx && x <= ly;
  const escalaXY = Math.max(Math.min(lx / x, ly / y), Math.min(lx / y, ly / x));
  const escalaMax = Math.min(escalaXY, lz / z);
  let motivo = '';
  if (z > lz) motivo = `Mide ${z.toFixed(0)} mm de alto y la impresora llega a ${lz} mm.`;
  else if (!normal && !girada) motivo = `Mide ${x.toFixed(0)} × ${y.toFixed(0)} mm y en la cama caben ${lx} × ${ly} mm.`;
  return { cabe: (normal || girada) && z <= lz, girar: !normal && girada, escalaMax, motivo };
}

/** Cuántas caben en una placa (las acomoda de verdad, sin que choquen). */
export function maximoPorPlaca(medidas, cama, separacion = 4) {
  const [x, y] = medidas.tamano;
  const huella = Math.min(Math.PI * medidas.radio ** 2, x * y);
  const tope = Math.min(150, Math.ceil(((cama.x - 2 * MARGEN) * (cama.y - 2 * MARGEN)) / Math.max(1, huella)) + 4);
  if (tope < 1) return 0;
  try {
    const placas = acomodar(Array.from({ length: tope }, (_, i) => ({ objeto: i, radio: medidas.radio, ancho: x, largo: y })),
      { cama, separacion, paso: tope > 40 ? 2 : 1 });
    return placas[0].piezas.length;
  } catch { return 0; }
}

/** Matriz para escalar y, si hace falta, girar 90° sobre la cama. */
export function matrizPieza(escala, girar) {
  const s = escala;
  return girar ? [[0, -s, 0, 0], [s, 0, 0, 0], [0, 0, s, 0], [0, 0, 0, 1]] : [[s, 0, 0, 0], [0, s, 0, 0], [0, 0, s, 0], [0, 0, 0, 1]];
}
