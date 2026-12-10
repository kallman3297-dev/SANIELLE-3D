// Planos seriados: un modelo 3D convertido en planos paralelos numerados, para cortarlos
// (pluma numera y marca, cuchilla corta) o imprimirlos en 3D y armarlos.
import { h, campo, selector, boton, seccion, aviso } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { leerSTL, transformar, caja as cajaMalla } from '../../nucleo/motor3d/malla.js';
import { leer3MF } from '../../nucleo/motor3d/leer3mf.js';
import { renderizar, cargarSCAD, cancelarTodo } from '../../nucleo/motor3d/motor.js';
import { crearVisor } from '../../nucleo/motor3d/visor.js';
import { armarLote } from '../../nucleo/motor3d/lote.js';
import { crearZip } from '../../nucleo/zip-escritor.js';
import { cargarTrazos, escribir, aCamino, caminoCorte } from '../../nucleo/trazo.js';
import { centrar } from '../cabe/estimar.js';
import { separarMalla, puntoDentro } from '../rompecabezas/piezas.js';
import { HOJAS } from '../tarjetas/tarjeta.js';
import {
  armarPlanos, cajaLazos, lugarEtiqueta, guiaDentro, lineasRanura, rectanguloRanura, circulo, acomodarEnHojas, mallaEjemplo,
} from './rebanar.js';

const SCAD = new URL('./planos.scad', import.meta.url).href;
const MATERIALES = [['cartulina', 'Cartulina gruesa', 0.6], ['carton', 'Cartón gris', 1.5], ['corrugado', 'Cartón corrugado', 3], ['pla', 'PLA impreso', 2]];
const MODOS = [['entramado', 'Entramado (rejilla)'], ['espina', 'Costillas sobre espina'], ['apilado', 'Apilados (capas)']];

function porDefecto() {
  return { tam: 150, material: 'carton', grosor: 1.5, holgura: 0.2, modo: 'entramado', enX: 8, enY: 6, varilla: 4, guias: true, arriba: 'z',
    hojaAncho: 216, hojaAlto: 279, rollo: '' };
}

export function montar(cont, { estado, guardar }) {
  estado.planos = { ...porDefecto(), ...(estado.planos || {}) };
  const d = estado.planos;
  let modelo = null;       // { nombre, malla (centrada, sin escalar) }
  let res = null;          // { malla (escalada), piezas, avisos, hojas }
  let vista = 'armado', hojaVista = 0;
  let render = null, renderVersion = -1, version = 0, temporizador = null;
  let visor = null;

  const formulario = h('div', { class: 'gen-form' });
  const segmento = h('div', { class: 'segmentado', role: 'tablist' });
  const vistaCaja = h('div', { class: 'hoja-vista vitral-vista', hidden: true });
  const visorCaja = h('div', { class: 'visor' });
  const estadoCaja = h('div', { class: 'visor__estado' });
  const resumenCaja = h('div');
  const fichaCaja = h('div');
  const ponerEstado = (nodos, tipo = '') => {
    estadoCaja.className = `visor__estado${tipo ? ' visor__estado--' + tipo : ''}`;
    estadoCaja.replaceChildren(...[].concat(nodos).filter(Boolean));
  };

  // ——— Modelo ———
  const GIROS = { z: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], y: [[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], x: [[0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1]] };
  function mallaLista() {
    const girada = centrar(transformar(modelo.malla, GIROS[d.arriba] || GIROS.z));
    const t = cajaMalla(girada).tamano;
    const s = d.tam / Math.max(...t);
    return centrar(transformar(girada, [[s, 0, 0, 0], [0, s, 0, 0], [0, 0, s, 0], [0, 0, 0, 1]]));
  }
  async function abrir(archivos) {
    const f = [...archivos].find((x) => /\.(stl|3mf)$/i.test(x.name));
    if (!f) { aviso('Suelta un archivo .stl o .3mf'); return; }
    try {
      const buf = await f.arrayBuffer();
      let malla;
      if (/\.stl$/i.test(f.name)) malla = leerSTL(buf);
      else {
        const piezas = await leer3MF(buf);
        malla = piezas.reduce((acc, p) => {
          const vertices = new Float32Array(acc.vertices.length + p.malla.vertices.length);
          vertices.set(acc.vertices); vertices.set(p.malla.vertices, acc.vertices.length);
          const indices = new Uint32Array(acc.indices.length + p.malla.indices.length);
          indices.set(acc.indices); indices.set(p.malla.indices.map((i) => i + acc.vertices.length / 3), acc.indices.length);
          return { vertices, indices };
        }, { vertices: new Float32Array(0), indices: new Uint32Array(0) });
      }
      if (!malla.indices.length) throw new Error('el archivo no trae triángulos (¿está vacío o no es un modelo 3D?)');
      modelo = { nombre: f.name.replace(/\.(stl|3mf)$/i, ''), malla: centrar(malla) };
      pintarFormulario();
      programar(0);
    } catch (e) { console.error(e); aviso(`${f.name}: ${e.message}`); }
  }

  // ——— Calcular ———
  const vivo = () => cont.isConnected;
  function programar(espera = 250) { version++; render = null; clearTimeout(temporizador); temporizador = setTimeout(calcular, espera); }
  async function calcular() {
    if (!modelo) { res = null; pintarVista(); return; }
    try {
      await cargarTrazos();
      if (!vivo()) return;
      const malla = mallaLista();
      const r = armarPlanos(malla, { modo: d.modo, grosor: d.grosor, holgura: d.holgura, enX: d.enX, enY: d.enY, varilla: d.varilla, guias: d.guias });
      for (const p of r.piezas) {
        p.caja = cajaLazos(p.lazos);
        // El número va donde cabe completo, sin pisar la orilla, las ranuras ni el hoyo.
        p.etiqueta = lugarEtiqueta(p, escribir(p.nombre, 'tech').caja);
      }
      const lugares = acomodarEnHojas(r.piezas.map((p) => [p.caja[2] - p.caja[0], p.caja[3] - p.caja[1]]), { ancho: d.hojaAncho, alto: d.hojaAlto });
      r.piezas.forEach((p, i) => { p.lugar = lugares[i]; });
      r.grandes = r.piezas.filter((p) => !p.lugar).length;
      r.nHojas = Math.max(0, ...r.piezas.filter((p) => p.lugar).map((p) => p.lugar.hoja + 1));
      res = { malla, ...r };
      pintarVista();
    } catch (e) {
      console.error(e);
      ponerEstado([icono('alerta'), e.message], 'error');
    }
  }

  // ——— Hojas para cortar (pluma + cuchilla) ———
  function aHoja(p) {
    const [u0, v0, u1, v1] = p.caja;
    const { x, y, girar } = p.lugar;
    return (u, v) => (girar ? [x + (v - v0), y + (u - u0)] : [x + (u - u0), y + (v1 - v)]);
  }
  const mover = (l, f, cerrar = false) => { const o = []; for (let i = 0; i < l.length; i += 2) o.push(...f(l[i], l[i + 1])); if (cerrar) o.push(o[0], o[1]); return o; };
  function capasHoja(n) {
    const corte = [], pluma = [];
    for (const p of res.piezas.filter((q) => q.lugar && q.lugar.hoja === n)) {
      const f = aHoja(p);
      for (const l of p.lazos) corte.push(mover(l, f, true));
      for (const r of p.ranuras) corte.push(mover(lineasRanura(r), f));
      if (p.hoyo) corte.push(mover(circulo(p.hoyo.u, p.hoyo.v, p.hoyo.r), f, true));
      // La capa de arriba: solo lo que cae sobre esta pieza (afuera la pluma rayaría otra pieza).
      for (const l of guiaDentro(p)) pluma.push(mover(l, f));
      // Nombre de la pieza escrito con la pluma, derecho cuando la pieza está derecha
      // (si la pieza va girada en la hoja, el número gira con ella).
      const t = escribir(p.nombre, 'tech');
      const em = p.etiqueta.alto / 0.7;
      const { u, v } = p.etiqueta;
      for (const l of t.lineas) { const o = []; for (let i = 0; i < l.length; i += 2) o.push(...f(u + l[i] * em, v - l[i + 1] * em)); pluma.push(o); }
    }
    return { corte, pluma };
  }
  function svgHoja(n, vistaPrevia = false) {
    const { corte, pluma } = capasHoja(n);
    const W = d.hojaAncho, H = d.hojaAlto;
    const fondo = vistaPrevia ? `<rect width="${W}" height="${H}" fill="#fff" stroke="#cfc8bc" stroke-width="0.4"/>` : '';
    const grupo = (id, attrs, dd) => (dd ? `<g id="${id}" ${attrs}><path d="${dd}"/></g>` : '');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">${fondo}`
      + grupo('pluma', `fill="none" stroke="#000000" stroke-width="${vistaPrevia ? 0.45 : 0.4}" stroke-linecap="round" stroke-linejoin="round"`, aCamino(pluma))
      + grupo('corte', `fill="none" stroke="#ff0000" stroke-width="${vistaPrevia ? 0.35 : 0.25}"`, caminoCorte(corte)) + '</svg>';
  }

  // ——— 3D: todas las piezas con su grosor (un solo cálculo de OpenSCAD) ———
  const juntar = (ms) => {
    const nV = ms.reduce((s, m) => s + m.vertices.length, 0), nI = ms.reduce((s, m) => s + m.indices.length, 0);
    const vertices = new Float32Array(nV), indices = new Uint32Array(nI);
    let ov = 0, oi = 0;
    for (const m of ms) { vertices.set(m.vertices, ov); for (let k = 0; k < m.indices.length; k++) indices[oi + k] = m.indices[k] + ov / 3; ov += m.vertices.length; oi += m.indices.length; }
    return { vertices, indices };
  };
  // Un solo cálculo a la vez por versión: si la vista 3D y el botón del 3MF lo piden juntos, esperan el mismo.
  let enCurso = null;
  function generar3D() {
    if (render && renderVersion === version) return Promise.resolve(render);
    if (enCurso && enCurso.version === version) return enCurso.promesa;
    const promesa = calcular3D().finally(() => { if (enCurso?.promesa === promesa) enCurso = null; });
    enCurso = { version, promesa };
    return promesa;
  }
  async function calcular3D() {
    const v = version;
    const sep = 8;
    const piezas = res.piezas;
    // Cuadrícula: cada pieza en su celda (coordenadas con y hacia arriba).
    const celdas = [];
    let x = 0, y = 0, renglon = 0;
    const anchoMax = Math.max(400, Math.sqrt(piezas.reduce((s, p) => s + (p.caja[2] - p.caja[0] + sep) * (p.caja[3] - p.caja[1] + sep), 0)) * 1.3);
    for (const p of piezas) {
      const w = p.caja[2] - p.caja[0], hh = p.caja[3] - p.caja[1];
      if (x + w > anchoMax) { x = 0; y += renglon + sep; renglon = 0; }
      celdas.push({ ox: x, oy: y, w, h: hh });
      x += w + sep; renglon = Math.max(renglon, hh);
    }
    const H = y + renglon + sep, W = anchoMax + sep;
    const n3 = (val) => Math.round(val * 1000) / 1000;
    const camino = (l, p, c) => { let s = ''; for (let i = 0; i < l.length; i += 2) s += `${i ? 'L' : 'M'}${n3(c.ox + l[i] - p.caja[0])} ${n3(H - (c.oy + l[i + 1] - p.caja[1]))}`; return s + 'Z'; };
    const svg = (cuerpo) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n3(W)}mm" height="${n3(H)}mm" viewBox="0 0 ${n3(W)} ${n3(H)}">${cuerpo}</svg>`;
    const piezasSVG = svg(piezas.map((p, i) => `<path fill-rule="evenodd" d="${p.lazos.map((l) => camino(l, p, celdas[i])).join('')}"/>`).join(''));
    const quitarSVG = svg(piezas.flatMap((p, i) => [
      ...p.ranuras.map((r) => `<path d="${camino(rectanguloRanura(r), p, celdas[i])}"/>`),
      p.hoyo ? `<path d="${camino(circulo(p.hoyo.u, p.hoyo.v, p.hoyo.r), p, celdas[i])}"/>` : '',
    ]).join('') || '<path d="M-10 -10L-9 -10L-9 -9Z"/>');
    const scad = await cargarSCAD(SCAD);
    if (v !== version || !vivo()) return null;
    const r = await renderizar({ scad, parametros: { grosor: d.grosor }, extras: [{ ruta: '/piezas.svg', datos: piezasSVG }, { ruta: '/quitar.svg', datos: quitarSVG }] });
    if (v !== version) return null;
    // Partir en piezas: cada pedazo va con la celda donde cae.
    const grupos = piezas.map(() => []);
    for (const pedazo of separarMalla(r.malla)) {
      const [px, py] = puntoDentro(pedazo);
      const i = celdas.findIndex((c) => px >= c.ox - 1 && px <= c.ox + c.w + 1 && py >= c.oy - 1 && py <= c.oy + c.h + 1);
      if (i >= 0) grupos[i].push(pedazo);
    }
    render = { piezas: piezas.map((p, i) => (grupos[i].length ? { pieza: p, celda: celdas[i], malla: juntar(grupos[i]) } : null)).filter(Boolean) };
    renderVersion = v;
    return render;
  }
  // Dónde va cada pieza ya armada (de la cuadrícula a su plano en el modelo).
  function matrizArmado({ pieza: p, celda: c }) {
    const du = p.caja[0] - c.ox, dv = p.caja[1] - c.oy, g = d.grosor / 2;
    if (p.eje === 2) return [[1, 0, 0, du], [0, 1, 0, dv], [0, 0, 1, p.posicion - g], [0, 0, 0, 1]];
    if (p.eje === 0) return [[0, 0, 1, p.posicion - g], [1, 0, 0, du], [0, 1, 0, dv], [0, 0, 0, 1]];
    return [[1, 0, 0, du], [0, 0, 1, p.posicion - g], [0, 1, 0, dv], [0, 0, 0, 1]];
  }

  // ——— Vista ———
  function pintarSegmento() {
    const b = (id, ic, t) => h('button', { type: 'button', class: vista === id ? 'activo' : '', onclick: () => { if (vista !== id) { vista = id; pintarSegmento(); pintarVista(); } } }, icono(ic), t);
    segmento.replaceChildren(b('armado', 'cubo', 'Armado'), b('hojas', 'corte', 'Hojas para cortar'));
  }
  async function pintarVista() {
    pintarResumen();
    if (!res) {
      vistaCaja.hidden = false; visorCaja.hidden = true;
      vistaCaja.replaceChildren(h('div', { class: 'vitral-vacio' }, icono('planos'), h('p', {}, 'Suelta un STL o 3MF, o usa el ejemplo.')));
      ponerEstado('Sin modelo todavía');
      return;
    }
    const texto = `${res.piezas.length} piezas · ${res.nHojas} hoja${res.nHojas === 1 ? '' : 's'}${res.avisos.length ? ` · ${res.avisos.join(' ')}` : ''}`;
    const grandes = res.grandes ? `${res.grandes === res.piezas.length ? 'Ninguna pieza cabe' : `${res.grandes} pieza${res.grandes === 1 ? '' : 's'} no cabe${res.grandes === 1 ? '' : 'n'}`} en la hoja (${res.piezas.filter((p) => !p.lugar).slice(0, 6).map((p) => p.nombre).join(', ')}${res.grandes > 6 ? '…' : ''}): haz el modelo más chico o usa una hoja más grande. ` : '';
    if (!res.piezas.length) {
      vistaCaja.hidden = false; visorCaja.hidden = true;
      vistaCaja.replaceChildren(h('div', { class: 'vitral-vacio' }, icono('planos'), h('p', {}, 'No salió ninguna pieza con este modelo.')));
      ponerEstado([icono('alerta'), res.avisos[0] || 'No salió ninguna pieza: prueba con otro modelo o con otros planos.'], 'error');
      return;
    }
    if (vista === 'hojas') {
      vistaCaja.hidden = false; visorCaja.hidden = true;
      if (hojaVista >= res.nHojas) hojaVista = 0;
      // SVG armado aquí solo con números y rutas: se puede insertar tal cual.
      if (res.nHojas) vistaCaja.innerHTML = svgHoja(hojaVista, true).replace(/<\?xml[^>]*>\s*/, '');
      else vistaCaja.replaceChildren(h('div', { class: 'vitral-vacio' }, icono('alerta'), h('p', {}, 'Ninguna pieza cabe en la hoja.')));
      ponerEstado([
        res.nHojas > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', onclick: () => { hojaVista = (hojaVista + res.nHojas - 1) % res.nHojas; pintarVista(); } }, '‹') : null,
        grandes ? [icono('alerta'), grandes] : null,
        res.nHojas ? `Hoja ${hojaVista + 1} de ${res.nHojas} · ${texto}` : texto,
        res.nHojas > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', onclick: () => { hojaVista = (hojaVista + 1) % res.nHojas; pintarVista(); } }, '›') : null,
      ].flat(), res.grandes || res.avisos.length ? 'aviso' : '');
      return;
    }
    vistaCaja.hidden = true; visorCaja.hidden = false;
    try {
      ponerEstado([h('span', { class: 'girando' }), `Armando ${res.piezas.length} piezas en 3D…`]);
      const r = await generar3D();
      if (!r || !vivo()) return;
      if (!visor) visor = crearVisor(visorCaja);
      const colores = { 0: '#c9a878', 1: '#b08a5a', 2: '#c9a878' };
      // Todas las piezas de un color van en una sola malla: con cientos de capas, el visor
      // dibujaría cientos de objetos en cada cuadro y en el celular se traba.
      const porColor = new Map();
      for (const p of r.piezas) {
        const color = estado.filamentos.find((f) => f.id === d.rollo)?.colorHex || colores[p.pieza.eje];
        if (!porColor.has(color)) porColor.set(color, []);
        const m = matrizArmado(p);
        const t = transformar(p.malla, m);
        // Las Y quedan espejeadas (cambian y por z): se voltean los triángulos para que no se vean al revés.
        const det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
        if (det < 0) { const ix = Uint32Array.from(t.indices); for (let k = 0; k < ix.length; k += 3) { const a = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = a; } t.indices = ix; }
        porColor.get(color).push(t);
      }
      visor.mostrar([...porColor].map(([color, ms]) => ({ malla: juntar(ms), color })));
      ponerEstado(grandes ? [icono('alerta'), grandes, texto] : texto, res.avisos.length || grandes ? 'aviso' : '');
    } catch (e) {
      if (e.cancelado) return;
      console.error(e, e.log);
      ponerEstado([icono('alerta'), e.message], 'error');
    }
  }
  function pintarResumen() {
    if (!res) { resumenCaja.replaceChildren(); fichaCaja.replaceChildren(); return; }
    const t = cajaMalla(res.malla).tamano;
    resumenCaja.replaceChildren(h('div', { class: 'resumen' },
      h('div', {}, h('small', {}, 'Piezas'), h('b', {}, String(res.piezas.length))),
      h('div', {}, h('small', {}, 'Hojas'), h('b', {}, String(res.nHojas))),
      h('div', {}, h('small', {}, 'Medida'), h('b', {}, `${t.map((v) => v.toFixed(0)).join(' × ')} mm`)),
      h('div', {}, h('small', {}, 'Ranuras'), h('b', {}, String(res.piezas.reduce((s, p) => s + p.ranuras.length, 0))))));
    const pasos = d.modo === 'apilado' ? [
      'Corta las hojas: la pluma escribe el número de cada capa y dibuja dónde va la de arriba; la cuchilla corta.',
      'Pega las capas en orden (1 abajo), cada una sobre la línea que dibujó la pluma.',
      res.piezas.some((p) => p.hoyo) ? `Pasa una varilla de ${d.varilla} mm por el hoyo de las capas de en medio para alinearlas.` : null,
    ] : [
      `Corta las hojas (o imprime el 3MF). Las ranuras miden ${(d.grosor + d.holgura).toFixed(1)} mm: si tu material entra muy justo o muy flojo, cambia la holgura.`,
      'Arma las piezas derechas y con el número hacia el mismo lado (el número se lee al derecho): así cada ranura queda en su lugar.',
      d.modo === 'espina' ? 'Para las costillas en fila (C1, C2…) con la ranura hacia arriba y baja la espina encima, encajando cada ranura con la suya.' : 'Las piezas X llevan la ranura arriba y las Y abajo: para las X en fila (X1, X2…) y baja cada Y encima, encajando ranura con ranura.',
      'Si queda flojo, una gota de pegamento en cada cruce.',
    ];
    fichaCaja.replaceChildren(h('details', { class: 'ficha' }, h('summary', {}, 'Cómo armarlo'), h('ol', {}, pasos.filter(Boolean).map((p) => h('li', {}, p)))));
  }

  // ——— Formulario ———
  const cambio = (fn, { redibujar = true } = {}) => (v) => { fn(v); guardar(); if (redibujar) pintarFormulario(); programar(); };
  // Los campos de números no vuelven a pintar el formulario: si no, se pierde lo que vas escribiendo.
  const numero = (fn) => cambio(fn, { redibujar: false });
  function chips(opciones, valor, alCambiar) {
    return h('div', { class: 'chips' }, opciones.map(([v, t]) => h('button', {
      type: 'button', class: `chip-opcion${v === valor ? ' chip-opcion--activa' : ''}`, onclick: () => alCambiar(v),
    }, t)));
  }
  function seccionModelo() {
    const entrada = h('input', { type: 'file', accept: '.stl,.3mf', hidden: true, onchange: (e) => { abrir(e.target.files); e.target.value = ''; } });
    const zona = h('div', { class: 'zona-imagen', ondragover: (e) => { e.preventDefault(); zona.classList.add('zona-imagen--encima'); },
      ondragleave: () => zona.classList.remove('zona-imagen--encima'),
      ondrop: (e) => { e.preventDefault(); zona.classList.remove('zona-imagen--encima'); abrir(e.dataTransfer.files); } },
    icono('cubo'),
    h('div', {},
      h('strong', {}, modelo ? modelo.nombre : 'Arrastra aquí un STL o 3MF'),
      h('small', {}, 'Una figura, una cabeza, un objeto… lo que quieras convertir en planos.'),
      h('div', { class: 'botones' },
        boton([icono('subir'), modelo ? 'Cambiar modelo' : 'Elegir archivo'], () => entrada.click(), 'boton--acento'),
        boton('Usar el ejemplo', () => { modelo = { nombre: 'Piedra (ejemplo)', malla: centrar(mallaEjemplo(160)) }; pintarFormulario(); programar(0); }, 'boton--suave'))),
    entrada);
    return seccion('Modelo', null, zona,
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Lo de arriba del modelo es'),
        chips([['z', 'Como viene (Z)'], ['y', 'Su frente (Y)'], ['x', 'Su lado (X)']], d.arriba, cambio((v) => { d.arriba = v; }))),
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Tamaño (lo más largo)', tipo: 'entero', valor: d.tam, sufijo: h('i', {}, 'mm'), ancho: 'chico',
          min: 30, ayuda: 'De 30 a 600 mm',
          alCambiar: numero((v) => { d.tam = Math.min(600, Math.max(30, v)); }) })));
  }
  function seccionMaterial() {
    return seccion('Material', 'El grosor decide cuántas capas salen al apilar y qué tan anchas son las ranuras.',
      chips(MATERIALES.map(([id, t, g]) => [id, `${t} (${g} mm)`]), d.material, cambio((v) => { d.material = v; d.grosor = MATERIALES.find((m) => m[0] === v)[2]; })),
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Grosor', tipo: 'milesimas', valor: Math.round(d.grosor * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico',
          alCambiar: numero((v) => { d.grosor = Math.min(10, Math.max(0.2, v / 1000)); }) }),
        campo({ etiqueta: 'Holgura de ranura', tipo: 'milesimas', valor: Math.round(d.holgura * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico',
          alCambiar: numero((v) => { d.holgura = Math.min(2, Math.max(0, v / 1000)); }) }),
        d.material === 'pla' ? selector({ etiqueta: 'Rollo', valor: d.rollo || estado.filamentos[0]?.id, opciones: estado.filamentos.map((f) => [f.id, `${f.tipo} ${f.color}`]), ancho: 'medio',
          alCambiar: cambio((v) => { d.rollo = v; }, { redibujar: false }) }) : null));
  }
  function seccionArmado() {
    const extra = d.modo === 'apilado' ? [
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Varilla para alinear', tipo: 'entero', valor: d.varilla, sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: '0 = sin hoyo',
          alCambiar: numero((v) => { d.varilla = Math.min(12, Math.max(0, v)); }) })),
      h('label', { class: 'interruptor' }, h('input', { type: 'checkbox', checked: d.guias, onchange: (e) => cambio(() => { d.guias = e.target.checked; })() }),
        'La pluma dibuja dónde va la capa de arriba'),
    ] : [h('div', { class: 'filas' },
      campo({ etiqueta: d.modo === 'espina' ? 'Costillas' : 'Planos en X', tipo: 'entero', valor: d.enX, ancho: 'chico', alCambiar: numero((v) => { d.enX = Math.min(40, Math.max(1, v)); }) }),
      d.modo === 'entramado' ? campo({ etiqueta: 'Planos en Y', tipo: 'entero', valor: d.enY, ancho: 'chico', alCambiar: numero((v) => { d.enY = Math.min(40, Math.max(1, v)); }) }) : null)];
    return seccion('Cómo se arma', null,
      chips(MODOS, d.modo, cambio((v) => { d.modo = v; if (v === 'apilado' && d.grosor < 1.5) aviso('Con material delgado salen muchas capas: usa cartón de 1.5 mm o más.'); })),
      ...extra,
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Hoja para cortar'),
        chips([...HOJAS.map((x) => [x.id, `${x.nombre} (${x.ancho} × ${x.alto})`]), ['tapete', 'Tapete completo (300 × 300)']],
          HOJAS.find((x) => x.ancho === d.hojaAncho && x.alto === d.hojaAlto)?.id || (d.hojaAncho === 300 ? 'tapete' : ''),
          cambio((v) => { const x = HOJAS.find((y) => y.id === v); d.hojaAncho = x ? x.ancho : 300; d.hojaAlto = x ? x.alto : 300; }))));
  }
  function pintarFormulario() { formulario.replaceChildren(seccionModelo(), seccionMaterial(), seccionArmado()); }

  // ——— Descargas ———
  const titulo = () => `Planos ${modelo?.nombre || ''}`.trim();
  function descargar(bytes, nombre, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    a.download = nombre.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function descargarSVG() {
    if (!res) { aviso('Primero carga un modelo'); return; }
    if (!res.nHojas) { aviso(res.piezas.length ? 'Ninguna pieza cabe en la hoja: haz el modelo más chico o usa el tapete completo' : 'No salió ninguna pieza con este modelo'); return; }
    const archivos = Array.from({ length: res.nHojas }, (_, i) => ({ nombre: `${titulo()} - hoja ${i + 1}.svg`.replace(/[\\/:*?"<>|]/g, '-'), datos: new TextEncoder().encode(svgHoja(i)) }));
    if (archivos.length === 1) descargar(archivos[0].datos, archivos[0].nombre, 'image/svg+xml');
    else descargar(await crearZip(archivos), `${titulo()} (SVG).zip`, 'application/zip');
    const faltan = res.grandes ? ` · ${res.grandes} pieza${res.grandes === 1 ? '' : 's'} no cabe${res.grandes === 1 ? '' : 'n'} y no va${res.grandes === 1 ? '' : 'n'}` : '';
    aviso(`${archivos.length === 1 ? 'SVG descargado' : `${archivos.length} hojas en un .zip`}${faltan}`);
  }
  async function descargar3MF() {
    if (!res) { aviso('Primero carga un modelo'); return; }
    if (!res.piezas.length) { aviso('No salió ninguna pieza con este modelo'); return; }
    try {
      ponerEstado([h('span', { class: 'girando' }), 'Armando el 3MF…']);
      const r = await generar3D();
      if (!r) return;
      const rollo = estado.filamentos.find((f) => f.id === d.rollo) || estado.filamentos[0];
      const l = armarLote({
        objetos: r.piezas.map((p, i) => ({ id: `p${i}`, nombre: p.pieza.nombre, partes: [{ nombre: p.pieza.nombre, malla: p.malla, rollo }] })),
        copias: r.piezas.map((_, i) => ({ objeto: `p${i}`, grupo: 'planos' })),
        nombresGrupo: { planos: 'Planos' }, cama: estado.config.impresora.cama || { x: 330, y: 320 }, maximo: 0,
      });
      descargar(await l.crear3MF(titulo()), `${titulo()}.3mf`, 'model/3mf');
      ponerEstado(`3MF listo: ${r.piezas.length} piezas en ${l.placas.length} placa${l.placas.length === 1 ? '' : 's'}`);
      aviso('3MF descargado');
    } catch (e) {
      if (e.cancelado) return;
      console.error(e, e.log);
      ponerEstado([icono('alerta'), e.message], 'error');
      aviso(e.message);
    }
  }

  // ——— Pantalla ———
  pintarFormulario();
  pintarSegmento();
  cont.append(
    h('h1', { class: 'titulo-herr' }, 'Planos seriados'),
    h('p', { class: 'subtitulo' }, 'Un modelo 3D convertido en planos paralelos: entramados, costillas sobre espina o capas apiladas. Te los numero y acomodo para cortarlos (pluma + cuchilla) o imprimirlos.'),
    h('div', { class: 'generador' },
      formulario,
      h('aside', { class: 'tarjeta gen-panel' }, segmento, visorCaja, vistaCaja, estadoCaja, resumenCaja,
        h('div', { class: 'botones botones--panel' },
          boton([icono('descargar'), 'SVG para cortar'], descargarSVG, 'boton--acento boton--ancho'),
          boton([icono('cubo'), '3MF para imprimir'], descargar3MF, 'boton--suave')),
        fichaCaja)));
  pintarVista();
  cont.addEventListener('dragover', (e) => e.preventDefault());
  cont.addEventListener('drop', (e) => { if (!e.defaultPrevented) { e.preventDefault(); abrir(e.dataTransfer.files); } });
  const observador = new MutationObserver(() => {
    if (!cont.isConnected) { observador.disconnect(); clearTimeout(temporizador); cancelarTodo(); visor?.destruir(); }
  });
  observador.observe(document.getElementById('principal') || document.body, { childList: true });
}
