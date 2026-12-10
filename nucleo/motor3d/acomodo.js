// Acomoda piezas en placas de la cama (330 × 320 mm en la A2L) sin que choquen.
// Cada pieza ocupa un círculo o un rectángulo (el que le quede más justo): las esferas ocupan
// un círculo y los letreros un rectángulo. Se llenan las placas de abajo hacia arriba y luego se centra todo.

/**
 * piezas: [{ objeto, radio, ancho?, largo? }]  (radio de la huella y, si se sabe, su caja en mm)
 * opciones: { cama: {x, y}, margen, separacion, maximo }  (maximo = piezas por placa, 0 = llenar)
 * Regresa [{ piezas: [{ objeto, x, y, radio, forma, ancho, largo }] }]
 */
export function acomodar(piezas, opciones = {}) {
  const tieneCaja = (p) => p.ancho > 0 && p.largo > 0;
  const justa = (p) => tieneCaja(p) && p.ancho * p.largo < Math.PI * p.radio * p.radio;
  const normal = acomodarCon(piezas, opciones, justa);
  // A veces caben más como rectángulos aunque el círculo sea más chico (por ejemplo, esferas planas
  // de 80 mm: 8 como círculos y 9 como rectángulos). Se prueban las dos y se queda la que use menos placas.
  if (!piezas.some((p) => tieneCaja(p) && !justa(p))) return normal;
  let otra;
  try { otra = acomodarCon(piezas, opciones, tieneCaja); } catch (e) { return normal; }
  const enPrimera = (pl) => pl[0]?.piezas.length || 0;
  return otra.length < normal.length || (otra.length === normal.length && enPrimera(otra) > enPrimera(normal)) ? otra : normal;
}

function acomodarCon(piezas, { cama = { x: 330, y: 320 }, margen = 6, separacion = 4, maximo = 0, paso = 1 } = {}, esRect) {
  const pendientes = piezas.map((p, i) => {
    const rect = esRect(p);
    return { ...p, orden: i, forma: rect ? 'rect' : 'circulo', hx: rect ? p.ancho / 2 : p.radio, hy: rect ? p.largo / 2 : p.radio };
  }).sort((a, b) => Math.max(b.hx, b.hy) - Math.max(a.hx, a.hy) || a.orden - b.orden);
  for (const p of pendientes) {
    if (2 * p.hx + 2 * margen > cama.x || 2 * p.hy + 2 * margen > cama.y) {
      throw new Error(`Una pieza mide ${Math.round(2 * p.hx)} × ${Math.round(2 * p.hy)} mm y no cabe en la cama.`);
    }
  }
  const placas = [];
  while (pendientes.length) {
    const puestas = [];
    // Si una pieza ya no cupo en esta placa, otra de la misma forma y medida tampoco cabe:
    // no se vuelve a buscar (con 100 o 200 esferas iguales, esto evita que la pantalla se trabe).
    const noCaben = new Set();
    for (let i = 0; i < pendientes.length && (!maximo || puestas.length < maximo);) {
      const p = pendientes[i];
      const clave = `${p.forma}:${p.hx}:${p.hy}`;
      const lugar = noCaben.has(clave) ? null : buscarLugar(p, puestas, cama, margen, separacion, paso);
      if (lugar) {
        puestas.push({ objeto: p.objeto, radio: p.radio, forma: p.forma, hx: p.hx, hy: p.hy, ancho: p.ancho, largo: p.largo, x: lugar[0], y: lugar[1] });
        pendientes.splice(i, 1);
      } else { noCaben.add(clave); i++; }
    }
    if (!puestas.length) throw new Error('No se pudieron acomodar las piezas.');
    centrar(puestas, cama);
    placas.push({ piezas: puestas.map(({ hx, hy, ...resto }) => resto) });
  }
  return placas;
}

// ¿Chocan dos piezas (con la separación entre ellas)?
export function chocan(a, b, sep) {
  if (a.forma === 'circulo' && b.forma === 'circulo') {
    const minimo = a.hx + b.hx + sep;
    const dx = a.x - b.x, dy = a.y - b.y;
    return dx * dx + dy * dy < minimo * minimo;
  }
  if (a.forma === 'rect' && b.forma === 'rect') {
    return Math.abs(a.x - b.x) < a.hx + b.hx + sep && Math.abs(a.y - b.y) < a.hy + b.hy + sep;
  }
  const c = a.forma === 'circulo' ? a : b, r = a.forma === 'circulo' ? b : a;
  const dx = Math.max(Math.abs(c.x - r.x) - r.hx, 0), dy = Math.max(Math.abs(c.y - r.y) - r.hy, 0);
  return dx * dx + dy * dy < (c.hx + sep) * (c.hx + sep);
}

function buscarLugar(p, puestas, cama, margen, sep, paso) {
  const prueba = { forma: p.forma, hx: p.hx, hy: p.hy, x: 0, y: 0 };
  for (let y = margen + p.hy; y <= cama.y - margen - p.hy + 1e-9; y += paso) {
    for (let x = margen + p.hx; x <= cama.x - margen - p.hx + 1e-9; x += paso) {
      prueba.x = x; prueba.y = y;
      let libre = true;
      for (const q of puestas) if (chocan(prueba, q, sep)) { libre = false; break; }
      if (libre) return [x, y];
    }
  }
  return null;
}

function centrar(puestas, cama) {
  const minX = Math.min(...puestas.map((p) => p.x - p.hx));
  const maxX = Math.max(...puestas.map((p) => p.x + p.hx));
  const minY = Math.min(...puestas.map((p) => p.y - p.hy));
  const maxY = Math.max(...puestas.map((p) => p.y + p.hy));
  const dx = (cama.x - (maxX + minX)) / 2, dy = (cama.y - (maxY + minY)) / 2;
  for (const p of puestas) { p.x = Math.round((p.x + dx) * 100) / 100; p.y = Math.round((p.y + dy) * 100) / 100; }
}
