// Pruebas del motor 3D: mallas, ZIP, 3MF de Bambu, acomodo en placas, tipografías y lote.
// Los resultados esperados se calcularon a mano.
import { indexar, leerSTL, escribirSTL, volumen, caja, transformar, mover, radioHuella } from '../nucleo/motor3d/malla.js';
import { crc32, crearZip } from '../nucleo/zip-escritor.js';
import { listarZip, leerTexto } from '../nucleo/zip.js';
import { columnasDePlacas, origenDePlaca, crear3MF } from '../nucleo/motor3d/tresmf.js';
import { acomodar } from '../nucleo/motor3d/acomodo.js';
import { valorSCAD, conParametros, leerEcos } from '../nucleo/motor3d/motor.js';
import { INCLUIDAS, leerNombres, nombreOpenSCAD, buscar } from '../nucleo/motor3d/tipografias.js';
import { armarLote } from '../nucleo/motor3d/lote.js';
import { MOTIVOS, PLANTILLAS, aplicarPlantilla } from '../herramientas/esferas/plantillas.js';

// Cubo de 10 mm con la esquina en el origen (12 triángulos).
function cubo(l = 10) {
  const p = [[0, 0, 0], [l, 0, 0], [l, l, 0], [0, l, 0], [0, 0, l], [l, 0, l], [l, l, l], [0, l, l]];
  const t = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return indexar(new Float32Array(t.flatMap((tri) => tri.flatMap((i) => p[i]))));
}
const r2 = (x) => Math.round(x * 100) / 100;
const cama = { x: 330, y: 320 };

function sinChoques(placas) {
  for (const pl of placas) {
    for (const p of pl.piezas) {
      if (p.x - p.radio < 6 - 1e-6 || p.y - p.radio < 6 - 1e-6 || p.x + p.radio > 324 + 1e-6 || p.y + p.radio > 314 + 1e-6) return false;
      for (const q of pl.piezas) if (p !== q && Math.hypot(p.x - q.x, p.y - q.y) < p.radio + q.radio + 4 - 1e-6) return false;
    }
  }
  return true;
}

export async function casosMotor({ cargarArchivo } = {}) {
  const c = cubo();
  const stl = escribirSTL(c);
  const leido = leerSTL(stl);
  const res = [
    // Mallas
    ['Cubo: 8 vértices compartidos', c.vertices.length / 3, 8],
    ['Cubo: 12 triángulos', c.indices.length / 3, 12],
    ['Cubo de 10 mm = 1000 mm³', r2(volumen(c)), 1000],
    ['Caja del cubo 10 × 10 × 10', caja(c).tamano, [10, 10, 10]],
    ['Mover 5 mm en X', caja(transformar(c, mover(5, 0, 0))).min, [5, 0, 0]],
    ['Huella del cubo: radio √50 = 7.07 mm', r2(radioHuella(c).radio), 7.07],
    ['STL binario: 84 + 12 × 50 bytes', stl.length, 684],
    ['STL ida y vuelta: mismo volumen', r2(volumen(leido)), 1000],
    ['Triángulos sin área se quitan', indexar(new Float32Array([0, 0, 0, 0, 0, 0, 1, 1, 1])).indices.length, 0],

    // ZIP
    ['CRC32 de "123456789" = CBF43926', crc32(new TextEncoder().encode('123456789')).toString(16).toUpperCase(), 'CBF43926'],

    // Placas como las numera Bambu Studio
    ['1 placa → 1 columna', columnasDePlacas(1), 1],
    ['2 placas → 2 columnas', columnasDePlacas(2), 2],
    ['4 placas → 2 columnas', columnasDePlacas(4), 2],
    ['5 placas → 3 columnas', columnasDePlacas(5), 3],
    ['10 placas → 4 columnas', columnasDePlacas(10), 4],
    ['Placa 2 de 2 empieza en x = 330 × 1.2 = 396', origenDePlaca(1, 2, cama), [396, 0]],
    ['Placa 3 de 3 baja una fila: y = −320 × 1.2', origenDePlaca(2, 3, cama), [0, -384]],

    // Acomodo
    ['4 esferas de 60 mm caben en 1 placa', acomodar(Array(4).fill({ objeto: 'a', radio: 30 }), { cama }).length, 1],
    ['4 esferas: sin choques y dentro de la cama', sinChoques(acomodar(Array(4).fill({ objeto: 'a', radio: 30 }), { cama })), true],
    ['5 piezas con máximo 2 por placa → 3 placas', acomodar(Array(5).fill({ objeto: 'a', radio: 10 }), { cama, maximo: 2 }).length, 3],
    ['40 esferas: ninguna se pierde', acomodar(Array(40).fill({ objeto: 'a', radio: 30 }), { cama }).reduce((s, p) => s + p.piezas.length, 0), 40],
    ['40 esferas: sin choques', sinChoques(acomodar(Array(40).fill({ objeto: 'a', radio: 30 }), { cama })), true],
    ['Pieza más grande que la cama → aviso', (() => { try { acomodar([{ objeto: 'a', radio: 200 }], { cama }); return 'sin aviso'; } catch (e) { return 'aviso'; } })(), 'aviso'],

    // Parámetros para OpenSCAD
    ['Texto con comillas y diagonal invertida', valorSCAD('Sofía "la" \\ x'), '"Sofía \\"la\\" \\\\ x"'],
    ['Verdadero / lista', [valorSCAD(true), valorSCAD([1, 2.5])], ['true', '[1, 2.5]']],
    ['Quita saltos de línea del texto', valorSCAD('Ana\nLuz'), '"AnaLuz"'],
    ['Los parámetros van al final', conParametros('a = 1;', { a: 2 }).trim().split('\n').pop(), 'a = 2;'],
    ['Nombre de parámetro raro → error', (() => { try { conParametros('', { 'a; cube(1)': 1 }); return 'sin error'; } catch (e) { return 'error'; } })(), 'error'],
    ['Lee echo con matriz y undef', leerEcos(['ECHO: "PEZ", "armado", [[1, 0], [0, 1]]', 'ECHO: "PEZ", "x", undef', 'otra línea']),
      [['PEZ', 'armado', [[1, 0], [0, 1]]], ['PEZ', 'x', null]]],

    // Tipografías
    ['Fredoka se pide en negrita', nombreOpenSCAD(buscar({}, 'fredoka')), 'Fredoka:style=Bold'],
    ['Pacifico se pide sin estilo', nombreOpenSCAD(buscar({}, 'pacifico')), 'Pacifico'],
    ['Tipografía desconocida → Pacifico', buscar({}, 'no-existe').id, 'pacifico'],
  ];

  // 3MF: un cubo en la placa 1 y un "medallón" de dos partes en la placa 2.
  const bytes = await crear3MF({
    titulo: 'Prueba & co',
    cama,
    objetos: [
      { id: 'cubo', nombre: 'Cubo', partes: [{ nombre: 'Cubo', malla: transformar(c, mover(-50, -50, 7)), filamento: 1 }] },
      { id: 'med', nombre: 'Medallón', partes: [{ nombre: 'Fondo', malla: c, filamento: 2 }, { nombre: 'Letras', malla: transformar(c, mover(0, 0, 10)), filamento: 3 }] },
    ],
    placas: [{ nombre: 'Rojo', piezas: [{ objeto: 'cubo', x: 100, y: 100 }, { objeto: 'cubo', x: 150, y: 100 }] }, { nombre: 'Medallones', piezas: [{ objeto: 'med', x: 50, y: 60 }] }],
  });
  const zip = listarZip(bytes.buffer);
  const modelo = await leerTexto(zip, '3D/3dmodel.model');
  const config = await leerTexto(zip, 'Metadata/model_settings.config');
  const items = [...modelo.matchAll(/<item objectid="(\d+)" transform="([^"]+)"/g)].map((m) => [m[1], m[2].split(' ').slice(9).map(Number)]);
  const zs = [...modelo.matchAll(/ z="([^"]+)"/g)].map((m) => +m[1]);
  res.push(
    ['3MF: trae los 4 archivos', Object.keys(zip.entradas).sort(), ['3D/3dmodel.model', 'Metadata/model_settings.config', '[Content_Types].xml', '_rels/.rels']],
    ['3MF: Bambu Studio lo reconoce como suyo', /<metadata name="Application">BambuStudio-/.test(modelo), true],
    ['3MF: & del título escapado', modelo.includes('Prueba &amp; co'), true],
    ['3MF: 3 copias en total', items.length, 3],
    ['3MF: copias del mismo cubo usan el mismo objeto', items[0][0] === items[1][0], true],
    ['3MF: placa 1 en su lugar (100, 100)', items[0][1], [100, 100, 0]],
    ['3MF: placa 2 corrida 396 mm', items[2][1], [446, 60, 0]],
    ['3MF: piezas apoyadas en la cama (z mínima 0)', Math.min(...zs), 0],
    ['3MF: 2 placas', (config.match(/<plate>/g) || []).length, 2],
    ['3MF: filamentos 1, 2 y 3', [...config.matchAll(/key="extruder" value="(\d+)"/g)].map((m) => +m[1]), [1, 1, 2, 2, 3]],
    ['3MF: segunda copia es la instancia 1', /key="instance_id" value="1"/.test(config), true],
    ['3MF: cada placa nombra el objeto con su id del modelo', [...config.matchAll(/key="object_id" value="(\d+)"/g)].map((m) => m[1]), [items[0][0], items[1][0], items[2][0]]],
  );

  // Lote: gramos = volumen × densidad
  const rojo = { id: 'r', tipo: 'PLA', color: 'Rojo' };
  const blanco = { id: 'b', tipo: 'PETG', color: 'Blanco' };
  const lote = armarLote({
    objetos: [{ id: 'a', nombre: 'A', partes: [{ nombre: 'A', malla: c, rollo: rojo }] }, { id: 'm', nombre: 'M', partes: [{ nombre: 'F', malla: c, rollo: blanco }, { nombre: 'L', malla: c, rollo: rojo }] }],
    copias: [{ objeto: 'a', grupo: 'g1' }, { objeto: 'a', grupo: 'g1' }, { objeto: 'a', grupo: 'g1' }, { objeto: 'm', grupo: 'g2' }],
    nombresGrupo: { g1: 'Rojo', g2: 'Medallones' }, cama,
  });
  res.push(
    ['Lote: rojo = 4 cubos × 1 cm³ × 1.24 = 4.96 g', r2(lote.gramos.find((g) => g.rollo.id === 'r').gramos), 4.96],
    ['Lote: PETG 1 cm³ × 1.27 = 1.27 g', r2(lote.gramos.find((g) => g.rollo.id === 'b').gramos), 1.27],
    ['Lote: un filamento por rollo, en orden', lote.filamentos.map((f) => [f.numero, f.rollo.id]), [[1, 'r'], [2, 'b']]],
    ['Lote: grupos en placas distintas', lote.placas.map((p) => p.nombre), ['Rojo', 'Medallones']],
  );

  // Diseños de partida de las esferas planas
  const aplicada = aplicarPlantilla(PLANTILLAS[0], 'rojo');
  res.push(
    ['Planas: todos los diseños traen nombre y borde', PLANTILLAS.filter((p) => !p.elementos.some((e) => e.tipo === 'nombre') || !p.elementos.some((e) => e.tipo === 'borde')).map((p) => p.id), []],
    ['Planas: los diseños solo usan dibujos que existen', PLANTILLAS.flatMap((p) => p.elementos.filter((e) => e.tipo === 'motivo' && !MOTIVOS.some((m) => m.id === e.dato)).map((e) => e.dato)), []],
    ['Planas: al aplicar un diseño cada elemento tiene id y color', aplicada.elementos.every((e) => e.id && e.color === 'rojo'), true],
    ['Planas: ids sin repetir', new Set(aplicada.elementos.map((e) => e.id)).size, aplicada.elementos.length],
  );
  if (cargarArchivo) {
    const scad = new TextDecoder().decode(await cargarArchivo('herramientas/esferas/plana.scad'));
    res.push(['Planas: plana.scad sabe dibujar cada dibujo de la biblioteca', MOTIVOS.filter((m) => !scad.includes(`m == "${m.id}"`)).map((m) => m.id), []]);
  }

  // Las tipografías incluidas se llaman por dentro como dice el catálogo (si no, OpenSCAD no las encuentra).
  if (cargarArchivo) {
    const malas = [];
    for (const t of INCLUIDAS) {
      try {
        const n = leerNombres(new Uint8Array(await cargarArchivo(`fuentes/${t.archivo}`)));
        if (n.familia !== t.familia) malas.push(`${t.archivo}: ${n.familia}`);
      } catch (e) { malas.push(`${t.archivo}: ${e.message}`); }
    }
    res.push([`Las ${INCLUIDAS.length} tipografías existen y su familia coincide`, malas, []]);
  }
  return res;
}

// Solo en el navegador: comprueba que OpenSCAD corre en esta compu.
export async function casosOpenSCAD() {
  const { renderizar } = await import('../nucleo/motor3d/motor.js');
  const r = await renderizar({ scad: 'cube(10);', parametros: {} });
  const t = await renderizar({ scad: 'linear_extrude(1) text("Año", size = 10, font = fuente);', parametros: { fuente: 'Pacifico' }, tipografia: buscar({}, 'pacifico') });
  // Esfera plana de 80 mm: fondo de 2.4 mm ≈ círculo (π × 40² × 2.4 = 12,064 mm³) más corona y asa.
  const plana = await (await fetch(new URL('../herramientas/esferas/plana.scad', import.meta.url))).text();
  const base = await renderizar({ scad: plana, parametros: { parte: 'base', diametro: 80, nombre: '' } });
  const dibujo = await renderizar({ scad: plana, parametros: { parte: 'capa2d', capa: 1, diametro: 80, nombre: 'Ana', fuente: 'Pacifico', proporcion_texto: 1.3 }, tipografia: buscar({}, 'pacifico'), formato: 'svg' });
  const vb = volumen(base.malla);
  return [
    ['OpenSCAD corre en esta compu: cubo de 1000 mm³', r2(volumen(r.malla)), 1000],
    ['OpenSCAD escribe con las tipografías incluidas', t.malla.indices.length > 300, true],
    ['Esfera plana: fondo entre 12,000 y 13,500 mm³', vb > 12000 && vb < 13500, true],
    ['Esfera plana: el dibujo sale como SVG', /<path/.test(dibujo.svg), true],
    ['Esfera plana: el diseño va encima del fondo (2.4 a 3.4 mm)', await (async () => {
      const c = await renderizar({ scad: plana, parametros: { parte: 'capa', capa: 1, diametro: 80, nombre: '' } });
      const z = caja(c.malla);
      return [r2(z.min[2]), r2(z.max[2])];
    })(), [2.4, 3.4]],
  ];
}

// ——— Tarjetas (pluma y corte) y letreros ———
import { usarDatosTrazo, cargarTrazos, escribir, fuentesTrazo } from '../nucleo/trazo.js';
import * as T from '../herramientas/tarjetas/tarjeta.js';
import { chocan } from '../nucleo/motor3d/acomodo.js';

function sinChoquesRect(placas, sep = 4) {
  for (const pl of placas) {
    const ps = pl.piezas.map((p) => ({ ...p, hx: p.forma === 'rect' ? p.ancho / 2 : p.radio, hy: p.forma === 'rect' ? p.largo / 2 : p.radio }));
    for (const p of ps) {
      if (p.x - p.hx < 6 - 1e-6 || p.y - p.hy < 6 - 1e-6 || p.x + p.hx > 324 + 1e-6 || p.y + p.hy > 314 + 1e-6) return false;
      for (const q of ps) if (p !== q && chocan(p, q, sep - 1e-6)) return false;
    }
  }
  return true;
}

export async function casosTarjetas(extras = {}) {
  if (extras.cargarArchivo) usarDatosTrazo(JSON.parse(new TextDecoder().decode(await extras.cargarArchivo('fuentes/trazo.json'))));
  else await cargarTrazos();
  const letrero = { objeto: 'l', radio: Math.hypot(100, 40), ancho: 200, largo: 80 };
  const etiqueta = { ...T.FORMATOS[0], cortar: true, fuente: 'allure', elementos: T.aplicarPlantillaTarjeta(T.PLANTILLAS_TARJETA[0], 100, 180).elementos };
  const conHoyo = T.construirTarjeta(etiqueta, 'Sofía');
  const zona = T.zonaDibujo(etiqueta);
  const cuadro = [10, 10, 20, 10, 20, 20, 10, 20, 10, 10];
  const hoja = (f) => T.acomodarHoja({ ancho: T.medidas(f).w, alto: T.medidas(f).h, hojaAncho: 216, hojaAlto: 279 });
  const ancho = (txt) => { const c = T.geometriaElemento({ tipo: 'texto', dato: [txt, ''] }, { nombre: txt.includes('{') ? 'Anastasia' : '', fuente: 'readability' }).caja; return c[2]; };
  return [
    // Acomodo con piezas rectangulares
    ['3 letreros de 20 × 8 cm caben en 1 placa', acomodar(Array(3).fill(letrero), { cama }).length, 1],
    ['Letreros: sin choques y dentro de la cama', sinChoquesRect(acomodar(Array(7).fill(letrero), { cama })), true],
    ['Esferas y letreros juntos: sin choques', sinChoquesRect(acomodar([...Array(3).fill(letrero), ...Array(6).fill({ objeto: 'e', radio: 30 })], { cama })), true],
    ['Letrero más ancho que la cama → aviso', (() => { try { acomodar([{ objeto: 'a', radio: 180, ancho: 340, largo: 40 }], { cama }); return 'sin aviso'; } catch (e) { return 'aviso'; } })(), 'aviso'],
    ['Una esfera sigue ocupando un círculo', acomodar([{ objeto: 'e', radio: 30, ancho: 60, largo: 62 }], { cama })[0].piezas[0].forma, 'circulo'],

    // Letras de un trazo
    ['9 letras de pluma', fuentesTrazo().length, 9],
    ['Todas traen ñ, acentos, ¿ y ¡', fuentesTrazo().every((f) => escribir('ñÑáéíóúü¿¡', f.id).faltan.length === 0), true],
    ['El texto queda centrado (por su tinta)', (() => { const c = escribir('Sofía', 'tech').caja; return r2(c[1] + c[3]) === 0 && r2(c[0] + c[2]) < 0.2; })(), true],
    ['Dos renglones con /', escribir('Familia/Pérez', 'allure').caja[3] - escribir('Familia/Pérez', 'allure').caja[1] > 1.4, true],
    ['La "o" (línea cerrada) no se pierde al recortar', T.recortar(cuadro, () => true).map((l) => l.length), [10]],
    ['Una línea que sale de la tarjeta se corta en la orilla', r2(T.recortar([0, 0, 30, 0], (x) => x < 12.5)[0][2]), 12.5],
    ['{nombre} crece con el nombre', ancho('Para {nombre}') > ancho('Para Ana'), true],

    // Formas y hojas
    ['Marco 3.5 mm adentro de una tarjeta de 100 mm', (() => { const p = T.desplazar(T.contorno({ ancho: 100, alto: 150, silueta: 'rect' }), 3.5); return r2(Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0]))); })(), 93],
    ['Etiquetas 5 × 9 en carta: 8 por hoja (giradas)', [hoja(T.FORMATOS[0]).porHoja, hoja(T.FORMATOS[0]).girar], [8, true]],
    ['Tarjetas 10 × 15 en carta: 2 por hoja', hoja(T.FORMATOS[1]).porHoja, 2],
    ['Redondas de 7 cm en carta: 6 por hoja', hoja(T.FORMATOS[3]).porHoja, 6],
    ['Corte: contorno y hoyito', conHoyo.capas.corte.length, 2],
    ['Sin corte: no hay líneas rojas', T.construirTarjeta({ ...etiqueta, cortar: false }, 'Sofía').capas.corte.length, 0],
    ['La pluma nunca pisa la orilla ni el hoyito', conHoyo.capas.pluma.every((l) => { for (let i = 0; i < l.length; i += 2) if (!T.dentroPoligono(l[i], l[i + 1], T.desplazar(zona.forma, T.MARGEN_SEGURO - 0.05)) || Math.hypot(l[i] - zona.hoyo.x, l[i + 1] - zona.hoyo.y) < zona.hoyo.r + 1.45) return false; return true; }), true],
    ['El SVG trae pluma y corte en mm, sin texto', (() => { const s = T.svgHoja({ ancho: 216, alto: 279 }, T.repartir([conHoyo], hoja(T.FORMATOS[0]))[0]); return [s.includes('width="216mm"'), s.includes('id="pluma"'), s.includes('id="corte"'), s.includes('<text')]; })(), [true, true, true, false]],
    ['25 etiquetas → 4 hojas', T.repartir(Array(25).fill(conHoyo), hoja(T.FORMATOS[0])).length, 4],
  ];
}

// ——— Rollos y pedidos ———
import * as P from '../herramientas/rollos/pedidos.js';

export function casosPedidos() {
  const base = () => ({
    filamentos: [{ id: 'rojo', tipo: 'PLA', color: 'Rojo', pesoG: 1000, precioC: 25110 }, { id: 'blanco', tipo: 'PLA', color: 'Blanco', pesoG: 1000, restanteG: 20, repuestos: 1 }],
    pedidos: [], consumos: [], cotizaciones: [],
  });
  // Cotización de 4 esferas: costo $80, trabajo $20, $55 c/u, 120 g rojo + 20 g blanco.
  const cot = { id: 'c1', nombre: 'Esferas', entrada: { filamentos: [{ filamentoId: 'rojo', gramos: 120 }, { filamentoId: 'blanco', gramos: 20 }] },
    resultado: { piezas: 4, porPieza: 5500, costo: 8000, trabajo: 2000, comisionC: 0 } };
  const d6 = P.datosDeCotizacion(cot, 6);
  const e1 = base(); const p1 = P.nuevoPedido({ cliente: 'Ana', ...d6 }); e1.pedidos.push(p1);
  const hechos = P.descontar(e1, p1);
  const e2 = base(); const p2 = P.nuevoPedido({ cliente: 'Luis', ...d6 }); e2.pedidos.push(p2); P.descontar(e2, p2); P.regresar(e2, p2);
  const entregado = (precioC, costoC, fecha, extra = {}) => P.nuevoPedido({ precioC, costoC, estado: 'entregado', entregado: fecha, ...extra });
  const meses = [entregado(30000, 12000, '2026-11-03T18:00:00'), entregado(20000, 9000, '2026-11-20T18:00:00', { comisionPorcC: 349 }),
    entregado(50000, 1000, '2026-10-30T12:00:00'), P.nuevoPedido({ precioC: 9999, estado: 'listo' })];
  return [
    ['6 esferas de una cotización de 4: precio = 6 × $55', d6.precioC, 33000],
    ['… costo y trabajo escalados × 1.5', [d6.costoC, d6.trabajoC], [12000, 3000]],
    ['… gramos escalados × 1.5', d6.gramos, [{ filamentoId: 'rojo', gramos: 180 }, { filamentoId: 'blanco', gramos: 30 }]],
    ['Ganancia = precio − costo', P.cuentas(P.nuevoPedido(d6)).ganancia, 21000],
    ['Falta por cobrar con anticipo de $100', P.cuentas(P.nuevoPedido({ ...d6, pagadoC: 10000 })).falta, 23000],
    ['Cancelado no se cobra', P.cuentas(P.nuevoPedido({ ...d6, estado: 'cancelado' })).falta, 0],
    ['Descontar: rojo queda en 1000 − 180', e1.filamentos[0].restanteG, 820],
    ['Blanco no alcanzaba (20 g): abre el repuesto → 20 + 1000 − 30', [e1.filamentos[1].restanteG, e1.filamentos[1].repuestos, hechos[1].abrioNuevo], [990, 0, true]],
    ['No se descuenta dos veces', [P.descontar(e1, p1).length, e1.filamentos[0].restanteG], [0, 820]],
    ['Regresar deja todo como estaba', [e2.filamentos[0].restanteG, e2.filamentos[1].restanteG, e2.filamentos[1].repuestos, e2.consumos.length], [1000, 20, 1, 0]],
    ['Pedido pendiente, blanco con 20 g y sin repuesto: faltan 10 g', (() => { const e = base(); e.filamentos[1].repuestos = 0; e.pedidos.push(P.nuevoPedido({ ...d6 })); return P.estadoRollos(e).map((x) => [x.necesita, x.falta]); })(), [[180, 0], [30, 10]]],
    ['Pedido de 1100 g de blanco: faltan 1100 − 20 − 1000 (repuesto) = 80', (() => { const e = base(); e.pedidos.push(P.nuevoPedido({ gramos: [{ filamentoId: 'blanco', gramos: 1100 }] })); return P.estadoRollos(e)[1].falta; })(), 80],
    ['Poco filamento: blanco con 20 g', P.estadoRollos(base()).map((x) => x.poco), [false, true]],
    ['Báscula: 640 g con carrete de 250 g → 390 g', P.gramosPorPeso(640, 250), 390],
    ['Ventas de noviembre: solo entregados del mes', (() => { const r = P.resumenMes(meses, '2026-11'); return [r.pedidos, r.ventas, r.costo, r.comision, r.ganancia]; })(), [2, 50000, 21000, 698, 28302]],
    ['Octubre aparte', P.resumenMes(meses, '2026-10').ganancia, 49000],
    ['Te deben: lo no cobrado de todos', P.porCobrar(meses), 50000 + 30000 + 20000 + 9999],
    ['Últimos 3 meses desde nov 2026', P.ultimosMeses(meses, new Date(2026, 10, 25), 3).map((m) => m.mes), ['2026-11', '2026-10', '2026-09']],
    ['Días para entregar', [P.diasPara('2026-11-27', new Date(2026, 10, 25, 23, 50)), P.diasPara('2026-11-24', new Date(2026, 10, 25)), P.diasPara('', new Date())], [2, -1, null]],
    ['CSV con acentos y comas entre comillas', P.pedidosCSV([P.nuevoPedido({ cliente: 'José, Ñ', precioC: 12345 })], []).split('\r\n')[1].startsWith('"José, Ñ",,,1,Pendiente,,,123.45,0.00,123.45'), true],
  ];
}

// ——— Marcos de vitral ———
import * as VI from '../herramientas/vitral/vitral-imagen.js';

function imagenPrueba(W, H, pintar) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = pintar(x + 0.5, y + 0.5), p = (y * W + x) * 4;
    data[p] = c[0]; data[p + 1] = c[1]; data[p + 2] = c[2]; data[p + 3] = c[3] ?? 255;
  }
  return { width: W, height: H, data };
}
export function casosVitral() {
  // 300 × 200 px = 120 × 80 mm (0.4 mm por pixel): fondo blanco, cuadro rojo, círculo azul, triángulo verde
  const tres = imagenPrueba(300, 200, (x, y) => {
    if (x > 30 && x < 110 && y > 40 && y < 160) return [210, 30, 40];
    if (Math.hypot(x - 170, y - 100) < 40) return [30, 70, 200];
    if (y > 50 && y < 160 && Math.abs(x - 255) < (y - 50) * 0.35) return [40, 150, 60];
    return [250, 250, 245];
  });
  const r = VI.hacerVitral(tres, { anchoMM: 120, colores: 4, detalle: 'medio', linea: 1.6 });
  const s = VI.hacerVitral(tres, { anchoMM: 120, colores: 4, detalle: 'medio', linea: 1.6, quitarFondo: true });
  // Dos cuadros rojos iguales separados por una línea negra: con "líneas del dibujo" son 2 celdas.
  const dibujo = imagenPrueba(200, 100, (x, y) => {
    if (x < 3 || y < 3 || x > 197 || y > 97 || Math.abs(x - 100) < 2) return [20, 20, 20];
    return [200, 30, 40];
  });
  const auto = VI.hacerVitral(dibujo, { anchoMM: 80, colores: 3, linea: 1.6 });
  const conDibujo = VI.hacerVitral(dibujo, { anchoMM: 80, colores: 2, linea: 1.6, lineasDelDibujo: true });
  // Fondo transparente: no se imprime
  const png = imagenPrueba(100, 100, (x, y) => (Math.hypot(x - 50, y - 50) < 40 ? [230, 200, 40, 255] : [0, 0, 0, 0]));
  const t = VI.hacerVitral(png, { anchoMM: 50, colores: 3, linea: 1.6 });
  const areaLazos = (lazos) => Math.abs(lazos.reduce((sum, l) => { let a = 0; for (let i = 0; i < l.length; i += 2) { const j = (i + 2) % l.length; a += l[i] * l[j + 1] - l[j] * l[i + 1]; } return sum + a / 2; }, 0));
  const ancho = (x) => x.caja[2] - x.caja[0];
  const svg = VI.svgParaOpenSCAD(r.lineas, r.caja);
  return [
    ['Medidas de trabajo: 120 mm de ancho, 4:3 → 90 mm de alto', (() => { const m = VI.medidasTrabajo(800, 600, 120); return [m.W, m.H, m.altoMM]; })(), [600, 450, 90]],
    ['3 figuras + fondo = 4 celdas y 4 colores', [r.celdas.length, r.paleta.length], [4, 4]],
    ['El marco rodea toda la imagen (+ media línea por lado)', Math.round(ancho(r) * 10) / 10, 121.6],
    ['Quitar el fondo: solo las 3 figuras', [s.celdas.length, s.paleta.length], [3, 3]],
    ['Sin fondo la pieza es más angosta (de la primera a la última figura)', Math.abs(ancho(s) - 107.5) < 1.5, true],
    ['Las líneas miden lo pedido (área ≈ largo × 1.6 mm)', (() => { const a = areaLazos(r.lineas); return a > 1.6 * 700 && a < 1.6 * 1100; })(), true],
    ['Celdas: la resina del cuadro rojo ≈ (32 − 1.6) × (48 − 1.6) mm²', (() => { const rojo = r.paleta.findIndex((p) => p.rgb[0] > 150 && p.rgb[2] < 100); return Math.abs(r.areaColor[rojo] - 30.4 * 46.4) < 40; })(), true],
    ['Línea negra del dibujo separa dos celdas del mismo color', conDibujo.celdas.length, 2],
    ['…y solo queda un color de resina', conDibujo.paleta.length, 1],
    ['Fondo transparente del PNG no se imprime: círculo de 40 mm + línea', [t.celdas.length, Math.round(ancho(t))], [1, 42]],
    ['Número de cada celda dentro de su celda', r.celdas.every((c) => c.r > 1 && c.x > r.caja[0] && c.x < r.caja[2]), true],
    ['SVG para OpenSCAD en mm, con la esquina en 0', [svg.includes('width="121.6mm"'), /d="M[\d.]+ [\d.]+L/.test(svg), /[ML ]-\d/.test(svg)], [true, true, false]],
    ['Punto del aro a coordenadas de OpenSCAD (y hacia arriba)', VI.aOpenSCAD([r.caja[0] + 10, r.caja[1] + 5], r.caja)[1] === Math.round((r.caja[3] - r.caja[1] - 5) * 1000) / 1000, true],
  ];
}

// ——— ¿Cabe en la cama? ———
import * as CB from '../herramientas/cabe/estimar.js';
import { leer3MF } from '../nucleo/motor3d/leer3mf.js';
import { crearZip as zipPrueba } from '../nucleo/zip-escritor.js';

function cuboCabe(l) {
  const v = [0, 0, 0, l, 0, 0, l, l, 0, 0, l, 0, 0, 0, l, l, 0, l, l, l, l, 0, l, l];
  const t = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  return { vertices: Float32Array.from(v), indices: Uint32Array.from(t) };
}
export async function casosCabe() {
  const cama = { x: 330, y: 320, z: 325 };
  const m20 = CB.medir(cuboCabe(20));
  const m40 = CB.medir(cuboCabe(40));
  // 3MF como los de Bambu: el objeto principal apunta a otro archivo con la malla, con transformaciones.
  const malla = cuboCabe(20);
  let verts = '', tris = '';
  for (let i = 0; i < malla.vertices.length; i += 3) verts += `<vertex x="${malla.vertices[i]}" y="${malla.vertices[i + 1]}" z="${malla.vertices[i + 2]}"/>`;
  for (let i = 0; i < malla.indices.length; i += 3) tris += `<triangle v1="${malla.indices[i]}" v2="${malla.indices[i + 1]}" v3="${malla.indices[i + 2]}"/>`;
  const zip = await zipPrueba([
    { nombre: '_rels/.rels', datos: new TextEncoder().encode('<Relationships><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="x"/></Relationships>') },
    { nombre: '3D/3dmodel.model', datos: new TextEncoder().encode(`<model unit="millimeter" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><resources><object id="2" name="Cubito" type="model"><components><component p:path="/3D/Objects/o.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 10 0 0"/></components></object></resources><build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 5 6 7"/></build></model>`) },
    { nombre: '3D/Objects/o.model', datos: new TextEncoder().encode(`<model unit="millimeter"><resources><object id="1" type="model"><mesh><vertices>${verts}</vertices><triangles>${tris}</triangles></mesh></object></resources></model>`) },
  ]);
  const piezas = await leer3MF(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength));
  const c = (() => { const v = piezas[0].malla.vertices; let mx = Infinity, my = Infinity, mz = Infinity; for (let i = 0; i < v.length; i += 3) { mx = Math.min(mx, v[i]); my = Math.min(my, v[i + 1]); mz = Math.min(mz, v[i + 2]); } return [mx, my, mz]; })();
  const r2 = (v) => Math.round(v * 100) / 100;
  return [
    ['Cubo de 20 mm: medidas, volumen y área', [m20.tamano, Math.round(m20.volumen), Math.round(m20.area)], [[20, 20, 20], 8000, 2400]],
    ['Gramos con 15 % de relleno: cáscara 2040 mm³ + 15 % del resto', r2(CB.estimarGramos(m20, { relleno: 0.15 })), 3.64],
    ['Con 100 % de relleno = sólido', r2(CB.estimarGramos(m20, { relleno: 1 })), 9.92],
    ['Escalar al 50 %: volumen ÷ 8', CB.escalarMedidas(m20, 0.5).volumen, 1000],
    ['300 × 50 × 20 cabe como viene', [CB.revisarCama([300, 50, 20], cama).cabe, CB.revisarCama([300, 50, 20], cama).girar], [true, false]],
    ['50 × 315 × 20 solo cabe girada 90°', [CB.revisarCama([50, 315, 20], cama).cabe, CB.revisarCama([50, 315, 20], cama).girar], [true, true]],
    ['400 × 100 mm no cabe: escala máxima 318 ÷ 400', [CB.revisarCama([400, 100, 20], cama).cabe, r2(CB.revisarCama([400, 100, 20], cama).escalaMax)], [false, 0.8]],
    ['Muy alta: avisa el alto', /alto/.test(CB.revisarCama([50, 50, 400], cama).motivo), true],
    ['Cubos de 40 mm: 7 × 7 = 49 por placa', CB.maximoPorPlaca(m40, cama), 49],
    ['Matriz girada: x → y', CB.matrizPieza(2, true)[1][0], 2],
    ['3MF con componentes en otro archivo: una pieza', [piezas.length, piezas[0].nombre], [1, 'Cubito']],
    ['… con las dos transformaciones aplicadas (10 + 5, 6, 7)', c, [15, 6, 7]],
    ['… y sus 12 triángulos', piezas[0].malla.indices.length / 3, 12],
    ['3MF sin piezas → aviso', await (async () => { const z = await zipPrueba([{ nombre: '3D/3dmodel.model', datos: new TextEncoder().encode('<model><resources/><build/></model>') }]); try { await leer3MF(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength)); return 'sin aviso'; } catch (e) { return /no trae piezas/.test(e.message) ? 'aviso' : e.message; } })(), 'aviso'],
  ];
}

// ——— Rompecabezas ———
import * as RC from '../herramientas/rompecabezas/piezas.js';

export function casosRompecabezas() {
  const areaL = (l) => { let a = 0; for (let i = 0; i < l.length; i += 2) { const j = (i + 2) % l.length; a += l[i] * l[j + 1] - l[j] * l[i + 1]; } return Math.abs(a / 2); };
  const r = RC.generarRompecabezas({ ancho: 200, alto: 150, columnas: 6, filas: 4, semilla: 5 });
  const otra = RC.generarRompecabezas({ ancho: 200, alto: 150, columnas: 6, filas: 4, semilla: 6 });
  const suma = r.piezas.reduce((s, p) => s + areaL(p.contorno), 0);
  // Dos cubos sueltos en una sola malla → 2 pedazos
  const cuboEn = (dx) => ({ v: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1].map((x, i) => x + (i % 3 === 0 ? dx : 0)), t: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
  const a = cuboEn(0), b = cuboEn(5);
  const dos = { vertices: Float32Array.from([...a.v, ...b.v]), indices: Uint32Array.from([...a.t, ...b.t.map((x) => x + 8)]) };
  const imgColores = (() => {
    const W = 200, H = 150, data = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 4; const c = Math.hypot(x - 100, y - 75) < 40 ? [240, 120, 30] : (y > 120 ? [240, 210, 80] : [70, 160, 220]); data[p] = c[0]; data[p + 1] = c[1]; data[p + 2] = c[2]; data[p + 3] = 255; }
    return { width: W, height: H, data };
  })();
  const reg = VI.regionesDeColor(imgColores, { anchoMM: 200, colores: 3, detalle: 'mucho' });
  const areaZona = (k) => reg.zonas.filter((z) => z.color === k).reduce((s, z) => s + z.lazos.reduce((t, l) => t + areaL(l), 0), 0);
  const naranja = reg.paleta.findIndex((p) => p.rgb[0] > 200 && p.rgb[1] < 160);
  return [
    ['24 piezas en 200 × 150 → 6 × 4', RC.columnasFilas(24, 200, 150), { columnas: 6, filas: 4 }],
    ['100 piezas en 200 × 150 → 11 × 9 (casi cuadradas)', RC.columnasFilas(100, 200, 150), { columnas: 11, filas: 9 }],
    ['Se generan 24 piezas y 3 + 5 cortes', [r.piezas.length, r.lineas.length], [24, 8]],
    ['Las piezas cubren justo todo (sin huecos ni encimarse)', Math.abs(suma - 200 * 150) < 1, true],
    ['Cada pieza tiene pestañas (más área que el rectángulo o menos)', r.piezas.some((p) => Math.abs(areaL(p.contorno) - (200 / 6) * (150 / 4)) > 20), true],
    ['Revolver da otras formas', JSON.stringify(r.lineas[0].slice(0, 20)) !== JSON.stringify(otra.lineas[0].slice(0, 20)), true],
    ['La misma semilla da las mismas piezas', JSON.stringify(RC.generarRompecabezas({ ancho: 200, alto: 150, columnas: 6, filas: 4, semilla: 5 }).lineas[2]) === JSON.stringify(r.lineas[2]), true],
    ['Corte con grosor: polígono cerrado de ida y vuelta', RC.lineaAPoligono([0, 0, 10, 0], 0.4).length, 8],
    ['Malla con dos cubos sueltos → 2 pedazos', RC.separarMalla(dos).length, 2],
    ['Punto dentro de un pedazo', (() => { const [x, y] = RC.puntoDentro(RC.separarMalla(dos)[1]); return x > 5 && x < 6 && y > 0 && y < 1; })(), true],
    ['Colores: el azul (el que más ocupa) es el fondo', reg.paleta[reg.fondo].rgb[2] > 180, true],
    ['Zona naranja ≈ círculo de 40 mm de radio', Math.abs(areaZona(naranja) - Math.PI * 40 * 40) < 120, true],
    ['SVG de cartulina: cortes en rojo y la orilla', (() => { const s = RC.svgCartulina(r); return [s.includes('width="200mm"'), (s.match(/<path/g) || []).length]; })(), [true, 9]],
  ];
}

// ——— Planos seriados ———
import * as PS from '../herramientas/planos/rebanar.js';

export function casosPlanos() {
  const caja = (x, y, z) => {
    const v = [0, 0, 0, x, 0, 0, x, y, 0, 0, y, 0, 0, 0, z, x, 0, z, x, y, z, 0, y, z];
    const t = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
    return { vertices: Float32Array.from(v), indices: Uint32Array.from(t) };
  };
  const c = caja(100, 60, 40);
  const corteZ = PS.rebanar(c, 2, 20);
  const corteX = PS.rebanar(c, 0, 50);
  const ent = PS.armarPlanos(c, { modo: 'entramado', grosor: 2, holgura: 0.2, enX: 4, enY: 3 });
  const esp = PS.armarPlanos(c, { modo: 'espina', grosor: 2, enX: 5 });
  const api = PS.armarPlanos(c, { modo: 'apilado', grosor: 4, varilla: 4 });
  const ej = PS.armarPlanos(PS.mallaEjemplo(150), { modo: 'entramado', grosor: 1.5, enX: 8, enY: 6 });
  const lugares = PS.acomodarEnHojas([[100, 60], [100, 60], [100, 60], [250, 40]], { ancho: 216, alto: 279 });
  return [
    ['Cortar una caja de 100 × 60 × 40 en Z: un rectángulo de 6000 mm²', [corteZ.length, Math.round(Math.abs(PS.area(corteZ[0])))], [1, 6000]],
    ['Cortar en X: el plano mide 60 × 40', Math.round(Math.abs(PS.area(corteX[0]))), 2400],
    ['Tramos de la línea u = 30 en el corte Z: de 0 a 60', PS.tramos(corteZ, 30).map((t) => t.map(Math.round)), [[0, 60]]],
    ['Entramado 4 × 3: 7 piezas y 12 cruces (2 ranuras por cruce)', [ent.piezas.length, ent.piezas.reduce((s, p) => s + p.ranuras.length, 0)], [7, 24]],
    ['Las X se ranuran desde arriba y las Y desde abajo hasta la mitad', (() => { const x = ent.piezas.find((p) => p.eje === 0).ranuras[0], y = ent.piezas.find((p) => p.eje === 1).ranuras[0]; return [x.desde, Math.round(x.v0), Math.round(x.v1), y.desde, Math.round(y.v0), Math.round(y.v1)]; })(), ['arriba', 20, 40, 'abajo', 0, 20]],
    ['Ranura del ancho del material + holgura', ent.piezas[0].ranuras[0].ancho, 2.2],
    ['Espina: 5 costillas + 1 espina', [esp.piezas.length, esp.piezas.filter((p) => p.nombre === 'Espina').length], [6, 1]],
    ['Apilados de 4 mm en 40 mm de alto: 10 capas con hoyo y guía', [api.piezas.length, api.piezas.every((p) => p.hoyo), api.piezas.slice(0, -1).every((p) => p.guia)], [10, true, true]],
    ['Ranura: 3 lados abiertos hacia la orilla', PS.lineasRanura({ u: 10, v0: 20, v1: 40, desde: 'arriba', ancho: 2 }), [9, 40.5, 9, 20, 11, 20, 11, 40.5]],
    ['Ejemplo en entramado: todas las piezas con un solo contorno', ej.piezas.every((p) => p.lazos.length >= 1), true],
    ['Hojas: 3 piezas de 100 × 60 en carta caben en una, la de 250 se gira', [lugares[0].hoja, lugares[2].hoja, lugares[3].girar], [0, 0, true]],
  ];
}

// ——— Lo que encontró la revisión (gestión) ———
import { aEntero } from '../nucleo/dinero.js';
import { rolloParecido } from '../nucleo/bambu.js';

export function casosRevisionGestion() {
  const base = (restanteG, repuestos = 0) => ({ filamentos: [{ id: 'b', tipo: 'PLA', color: 'Blanco', pesoG: 1000, restanteG, repuestos }], pedidos: [], consumos: [] });
  const sinRepuesto = (() => { const e = base(20); const p = P.nuevoPedido({ gramos: [{ filamentoId: 'b', gramos: 30 }] }); P.descontar(e, p); const antes = e.filamentos[0].restanteG; P.regresar(e, p); return [antes, e.filamentos[0].restanteG]; })();
  const conRepuesto = (() => { const e = base(20, 1); const p = P.nuevoPedido({ gramos: [{ filamentoId: 'b', gramos: 1100 }] }); P.descontar(e, p); P.regresar(e, p); return [e.filamentos[0].restanteG, e.filamentos[0].repuestos]; })();
  const historial = (() => {
    const e = base(1000, 5); const p = P.nuevoPedido({ estado: 'listo', gramos: [{ filamentoId: 'b', gramos: 10 }] }); e.pedidos.push(p);
    P.descontar(e, p);
    for (let i = 0; i < 450; i++) P.usar(e, 'b', 1, 'prueba');
    return e.consumos.some((m) => m.pedidoId === p.id);
  })();
  const rollos = [{ id: 'n', tipo: 'PLA', colorHex: '#1b1b1b' }, { id: 'a', tipo: 'PLA', colorHex: '#3b6fc9' }, { id: 'r', tipo: 'PLA', colorHex: '#b3261e' }];
  const azul = rolloParecido({ tipo: 'PLA', color: '#0086D6' }, rollos);
  const csv = P.pedidosCSV([P.nuevoPedido({ cliente: 'X', precioC: 10000, costoC: 3000, estado: 'cancelado' })], []).split('\r\n')[1].split(',');
  return [
    ['Rollo de 20 g y se usan 30: queda en 0 y al cancelar vuelve a 20', sinRepuesto, [0, 20]],
    ['Con un repuesto y 1100 g usados: al cancelar regresa 20 g + 1 repuesto', conRepuesto, [20, 1]],
    ['Con 450 movimientos se guarda el de un pedido descontado', historial, true],
    ['Número enorme → inválido', aEntero('99999999999999999999'), null],
    ['Azul del archivo → el rollo azul (para revisar)', [azul.rollo.id, azul.seguro], ['a', false]],
    ['Pedido cancelado: ganancia 0 en el CSV', csv[12], '0.00'],
  ];
}

// ——— Lo que encontró la revisión (diseño y modelos) ———
import { leerModelo } from '../nucleo/motor3d/leer3mf.js';

export async function casosRevisionDiseno(extras = {}) {
  if (extras.cargarArchivo) usarDatosTrazo(JSON.parse(new TextDecoder().decode(await extras.cargarArchivo('fuentes/trazo.json'))));
  else await cargarTrazos();
  // Tarjetas: los 9 diseños en los 4 formatos, con y sin hoyito.
  const tarjetas = [];
  for (const f of T.FORMATOS) for (const hoyo of [true, false]) for (const p of T.PLANTILLAS_TARJETA) {
    const d = { ...f, hoyo, cortar: true, fuente: 'allure' };
    const { w, h } = T.medidas(d), k = Math.min(w, h) / 100;
    const elementos = T.aplicarPlantillaTarjeta(p, w / k, h / k, d.silueta === 'circulo', T.reservaHoyo(d)).elementos;
    tarjetas.push({ d, t: T.construirTarjeta({ ...d, elementos }, 'Sofía') });
  }
  const conAviso = tarjetas.filter((x) => x.t.avisos.length).map((x) => `${x.d.id}${x.d.hoyo ? '+hoyo' : ''}`);
  const rellenoDentro = tarjetas.every(({ d, t }) => {
    const zona = T.desplazar(T.contorno(d), T.MARGEN_SEGURO - 0.05);
    return t.capas.relleno.every((l) => { for (let i = 0; i < l.length; i += 2) if (!T.dentroPoligono(l[i], l[i + 1], zona)) return false; return true; });
  });

  // Planos seriados con el modelo de ejemplo (orillas inclinadas).
  const ej = PS.mallaEjemplo(150);
  const ent = PS.armarPlanos(ej, { modo: 'entramado', grosor: 1.5, holgura: 0.2, enX: 8, enY: 6 });
  const api = PS.armarPlanos(ej, { modo: 'apilado', grosor: 3, varilla: 4 });
  const ranurasAbiertas = ent.piezas.every((p) => p.ranuras.every((r) => { const l = PS.lineasRanura(r); return !PS.dentroDe(l[0], l[1], p.lazos) && !PS.dentroDe(l[6], l[7], p.lazos); }));
  const numerosBien = [...ent.piezas, ...api.piezas].every((p) => {
    const e = PS.lugarEtiqueta(p, escribir(p.nombre, 'tech').caja);
    const enRanura = p.ranuras.some((r) => Math.abs(e.u - r.u) < r.ancho / 2 && e.v > r.v0 && e.v < r.v1);
    const enHoyo = p.hoyo && Math.hypot(e.u - p.hoyo.u, e.v - p.hoyo.v) < p.hoyo.r;
    return PS.dentroDe(e.u, e.v, p.lazos) && !enRanura && !enHoyo && e.alto >= 1.2;
  });
  const guiasDentro = api.piezas.every((p) => PS.guiaDentro(p).every((l) => { for (let i = 0; i < l.length; i += 2) if (!PS.dentroDe(l[i] + (l[(i + 2) % l.length] - l[i]) * 0.01, l[i + 1] + (l[(i + 3) % l.length] - l[i + 1]) * 0.01, p.lazos) && i + 2 < l.length) return false; return true; }));
  const conHoyo = api.piezas.map((p, i) => (p.hoyo ? i : -1)).filter((i) => i >= 0);
  const hoyosSeguidos = conHoyo.length > 0 && conHoyo.every((x, i) => i === 0 || x === conHoyo[i - 1] + 1);
  // La misma caja, pero cada triángulo con sus propios vértices (sin soldar).
  const cajaS = (() => { const v = [0, 0, 0, 100, 0, 0, 100, 60, 0, 0, 60, 0, 0, 0, 40, 100, 0, 40, 100, 60, 40, 0, 60, 40]; const t = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]; return { soldada: { vertices: Float32Array.from(v), indices: Uint32Array.from(t) }, suelta: { vertices: Float32Array.from(t.flatMap((i) => v.slice(i * 3, i * 3 + 3))), indices: Uint32Array.from(t.map((_, i) => i)) } }; })();
  const areas = (m) => PS.armarPlanos(m, { modo: 'entramado', grosor: 2, enX: 4, enY: 3 }).piezas.map((p) => Math.round(Math.abs(p.lazos.reduce((s, l) => s + PS.area(l), 0))));

  // Vitral: figuras sueltas sin fondo → se unen con puentes; números y aro.
  const tres = imagenPrueba(300, 200, (x, y) => {
    if (x > 30 && x < 110 && y > 40 && y < 160) return [210, 30, 40];
    if (Math.hypot(x - 170, y - 100) < 40) return [30, 70, 200];
    if (y > 50 && y < 160 && Math.abs(x - 255) < (y - 50) * 0.35) return [40, 150, 60];
    return [250, 250, 245];
  });
  const sinFondo = VI.hacerVitral(tres, { anchoMM: 120, colores: 4, detalle: 'medio', linea: 1.6, quitarFondo: true });
  const conFondo = VI.hacerVitral(tres, { anchoMM: 120, colores: 4, detalle: 'medio', linea: 1.6 });

  // 3MF en pulgadas, con comillas sencillas y un objeto vacío que se cierra solo.
  const modelo = leerModelo("<model unit='inch'><resources><object id='1' name='Caf&#233;'><mesh><vertices><vertex x='0' y='0' z='0'/><vertex x='1' y='0' z='0'/><vertex x='0' y='1' z='0'/></vertices><triangles><triangle v1='0' v2='1' v3='2'/></triangles></mesh></object><object id='2' name='Vacío'/></resources><build><item objectid='1' transform='1 0 0 0 1 0 0 0 1 1 0 0'/></build></model>");

  // PNG mínimo (firma + IHDR + IEND) → con 300 dpi marcados
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
  const dpi = RC.pngConDPI(png);
  const dv = new DataView(dpi.buffer);

  // ZIP dañado: mensajes en español
  const zipMal = async (bytes) => { try { await leer3MF(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)); return 'sin aviso'; } catch (e) { return /[áéíóúñ]|válido|dañado/.test(e.message) && !/Range|offset|bounds/i.test(e.message) ? 'en español' : e.message; } };
  const bueno = await zipPrueba([{ nombre: '3D/3dmodel.model', datos: new TextEncoder().encode('<model unit="millimeter"><resources/><build/></model>') }]);
  const roto = Uint8Array.from(bueno); roto[0] = 0;
  const cortado = bueno.slice(0, Math.floor(bueno.length / 2));

  return [
    ['Letras del iPhone (’ “ … y espacios raros) se escriben', escribir('O’Brien “Ana”… Pez', 'allure').faltan, []],
    ['Ñ escrita como N + tilde aparte no sale como "?"', escribir('Ñõ', 'allure').faltan, []],
    ['9 diseños × 4 formatos, con y sin hoyito: ningún aviso', conAviso, []],
    ['Los rellenos no se salen de la tarjeta', rellenoDentro, true],
    ['Planos: las ranuras abren hasta afuera aunque la orilla esté inclinada', ranurasAbiertas, true],
    ['Planos: cada número cae dentro de su pieza, fuera de ranuras y hoyo', numerosBien, true],
    ['Planos: las guías de pluma quedan dentro de la pieza', guiasDentro, true],
    ['Planos: el hoyo de la varilla va en capas seguidas', hoyosSeguidos, true],
    ['Planos: una malla sin soldar da las mismas piezas', areas(cajaS.suelta), areas(cajaS.soldada)],
    ['Vitral sin fondo: las 3 figuras sueltas se unen con puentes', sinFondo.puentes >= 2, true],
    ['Vitral: ningún número de celda queda diminuto', conFondo.celdas.every((c) => c.r >= 0.5), true],
    ['Vitral: el aro va al centro, arriba', Math.abs(conFondo.asa[0] - (conFondo.caja[0] + conFondo.caja[2]) / 2) < 2, true],
    ['3MF en pulgadas: unidad 25.4 y transformación en mm', [modelo.unidad, Math.round(modelo.armado[0].transform[0][3] * 10) / 10], [25.4, 25.4]],
    ['3MF: comillas sencillas, nombre con acento y objeto vacío', [modelo.objetos.get('1').nombre, modelo.objetos.get('1').triangulos.length, modelo.objetos.has('2')], ['Café', 3, true]],
    ['PNG de cartulina con 300 dpi (11811 puntos por metro)', [String.fromCharCode(...dpi.subarray(37, 41)), dv.getUint32(41), dpi.length - png.length], ['pHYs', 11811, 21]],
    ['3MF que no es zip → aviso en español', await zipMal(new Uint8Array(200)), 'en español'],
    ['3MF dañado o cortado → aviso en español', [await zipMal(roto), await zipMal(cortado)], ['en español', 'en español']],
  ];
}

// ——— Lo que encontró la revisión (la app completa) ———
// Revisa los archivos: que la lista del modo sin internet (sw.js) esté completa y que los íconos existan.
export async function casosRevisionApp(extras = {}) {
  if (!extras.cargarArchivo) return [];
  const leerT = async (r) => new TextDecoder().decode(await extras.cargarArchivo(r));
  const lista = [...(await leerT('sw.js')).matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean);
  const enLista = new Set(lista);
  const noExisten = [], textos = new Map();
  for (const f of lista) {
    try { const b = await extras.cargarArchivo(f); if (f.endsWith('.js')) textos.set(f, new TextDecoder().decode(b)); } catch (e) { noExisten.push(f); }
  }
  const resolver = (desde, spec) => {
    const partes = desde.split('/').slice(0, -1);
    for (const p of spec.split('/')) { if (p === '..') partes.pop(); else if (p !== '.' && p) partes.push(p); }
    return partes.join('/');
  };
  const sinLista = new Set();
  for (const [f, src] of textos) {
    for (const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|new URL\(\s*['"`]([^'"`$]+)['"`]\s*,\s*import\.meta\.url/g)) {
      const spec = m[1] || m[2] || m[3];
      if (!spec.startsWith('.')) continue;
      const r = resolver(f, spec);
      if (!enLista.has(r)) sinLista.add(`${f} → ${r}`);
    }
  }
  const fuenteIconos = await leerT('nucleo/iconos.js');
  const definidos = new Set([...fuenteIconos.matchAll(/^\s{2}'?([\w-]+)'?:\s*'/gm)].map((m) => m[1]));
  const usados = new Set();
  for (const src of textos.values()) for (const m of src.matchAll(/icono\(\s*'([\w-]+)'|icono:\s*'([\w-]+)'/g)) usados.add(m[1] || m[2]);
  const etiquetas = [...fuenteIconos.matchAll(/^\s{2}'?[\w-]+'?:\s*'([^']*)'/gm)].flatMap((m) => m[1].match(/<[^>]*>/g) || []);
  const malas = etiquetas.filter((t) => !/^<(path|rect|circle|line|polyline|polygon|ellipse)(\s+[a-z-]+="[^"]*")*\s*\/>$/.test(t));
  return [
    ['Todo lo de la lista sin internet existe', noExisten, []],
    ['Todo lo que la app carga está en la lista sin internet', [...sinLista], []],
    ['Todos los íconos que se usan existen', [...usados].filter((n) => !definidos.has(n)), []],
    ['Los dibujos de los íconos están bien escritos', malas, []],
  ];
}

// ——— Lo que encontró la revisión (motor 3D) ———
export function casosRevisionMotor() {
  const esfera = { objeto: 'e', radio: 31, ancho: 60, largo: 60 };
  const t0 = Date.now();
  const muchas = acomodar(Array(200).fill(esfera), { cama });
  const tarda = Date.now() - t0;
  const plana80 = { objeto: 'p', radio: Math.hypot(40, 43), ancho: 80, largo: 86 };
  const stlTexto = (pre) => new TextEncoder().encode(`${pre}solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid x\n`);
  const binario = new Uint8Array(84 + 50 * 2);
  const dvB = new DataView(binario.buffer); dvB.setUint32(80, 2, true);
  [[0, 0, 0, 1, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0, 0, 1, 0]].forEach((t, i) => t.forEach((x, k) => dvB.setFloat32(84 + i * 50 + 12 + k * 4, x, true)));
  const cortado = binario.slice(0, 84 + 50);
  return [
    ['200 esferas iguales: 10 placas, sin choques y rápido', [muchas.length, sinChoquesRect(muchas), tarda < 4000], [10, true, true]],
    ['Esferas planas de 80 mm: 9 por placa (como rectángulos)', acomodar(Array(9).fill(plana80), { cama }).map((p) => p.piezas.length), [9]],
    ['STL de texto con marca (BOM) y espacios al inicio', [leerSTL(stlTexto('﻿  ')).indices.length, leerSTL(stlTexto('')).indices.length], [3, 3]],
    ['STL binario completo: 2 triángulos', leerSTL(binario).indices.length, 6],
    ['STL cortado a la mitad → aviso en español', (() => { try { leerSTL(cortado); return 'sin aviso'; } catch (e) { return /incompleto o dañado/.test(e.message) ? 'aviso' : e.message; } })(), 'aviso'],
  ];
}

// ——— Pedidos con varias cosas, tickets y anotar lo impreso ———
export function casosTickets() {
  const estado = { config: {}, pedidos: [], consumos: [], filamentos: [] };
  const rosa = P.rolloComprado({ color: 'Rosa', precioC: 48000, pesoG: 2000 });
  const blanco = P.rolloComprado({ color: 'Blanco', precioC: 27000 });
  estado.filamentos.push(rosa, blanco);
  const alComprar = [rosa.pesoG, rosa.restanteG, blanco.restanteG];
  const hechos = P.anotarImpresion(estado, { que: 'Llaveros', piezas: 20, porPieza: true, lineas: [{ filamentoId: rosa.id, gramos: 4 }, { filamentoId: rosa.id, gramos: 1 }, { filamentoId: blanco.id, gramos: 0 }] });
  const total = P.anotarImpresion(estado, { que: '', piezas: 3, lineas: [{ filamentoId: blanco.id, gramos: 30 }] });
  const p = P.nuevoPedido({ cliente: 'Ana', articulos: [{ que: 'Esfera', cantidad: 3, precioC: 4500 }, { que: 'Llavero', cantidad: 2, precioC: 2500 }, { que: '', cantidad: 5, precioC: 100 }], descuentoC: 1000, pagadoC: 10000 });
  P.aplicarArticulos(p);
  const t = P.datosTicket(p, { nombre: 'Sanielle 3D' });
  const viejo = P.datosTicket(P.nuevoPedido({ descripcion: 'Letrero', piezas: 3, precioC: 10000 }));
  const pagado = P.datosTicket({ ...p, pagadoC: 99999 });
  const texto = P.textoTicket(t, (c) => `$${(c / 100).toFixed(2)}`, () => 'hoy');
  const folios = [P.siguienteFolio(estado), P.siguienteFolio(estado)];
  return [
    ['Rollo comprado de 2 kg empieza lleno', alComprar, [2000, 2000, 1000]],
    ['Anotar 20 piezas de 4 + 1 g del mismo rollo: resta 100 g', [hechos.length, hechos[0].gramos, rosa.restanteG], [1, 100, 1900]],
    ['El renglón sin gramos no resta nada', blanco.restanteG, 970],
    ['El movimiento dice qué fue', [estado.consumos[1].motivo, estado.consumos[0].motivo], ['20 × Llaveros', '3 × Impresión']],
    ['Costo del filamento: 1 kg de un rollo de $480 de 2 kg', P.costoDeGramos(estado.filamentos, [{ filamentoId: rosa.id, gramos: 1000 }]), 24000],
    ['Varias cosas: suma, descuento, piezas y descripción', [p.precioC, p.piezas, p.descripcion], [17500, 5, '3 Esfera, 2 Llavero']],
    ['Ticket: renglones, subtotal, descuento, total y resta', [t.renglones.length, t.subtotalC, t.descuentoC, t.totalC, t.restaC], [2, 18500, 1000, 17500, 7500]],
    ['Ticket de un pedido de antes: un renglón con precio de cada uno', [viejo.renglones[0].cantidad, viejo.renglones[0].precioC === null, viejo.renglones[0].importeC], [3, true, 10000]],
    ['Ticket pagado completo: no resta nada', [pagado.pagadoC, pagado.restaC], [17500, 0]],
    ['Ticket en texto para WhatsApp', [texto.includes('*Total: $175.00*'), texto.includes('*Resta: $75.00*'), texto.includes('3 × Esfera ($45.00 c/u) … $135.00')], [true, true, true]],
    ['Folios seguidos con 4 cifras', [folios, P.textoFolio(7)], [[1, 2], '0007']],
  ];
}
