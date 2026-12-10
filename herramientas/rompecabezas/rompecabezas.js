// Rompecabezas: de una imagen a piezas que embonan.
// En 3D a colores (con el AMS Lite: hasta 4 colores) o en cartulina (imprimir y cortar con la cuchilla).
import { h, campo, selector, boton, seccion, aviso, confirmar } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { horasMinutos } from '../../nucleo/dinero.js';
import { cotizar } from '../../nucleo/calculos.js';
import { renderizar, cargarSCAD, cancelarTodo } from '../../nucleo/motor3d/motor.js';
import { crearVisor } from '../../nucleo/motor3d/visor.js';
import { armarLote } from '../../nucleo/motor3d/lote.js';
import { crearZip } from '../../nucleo/zip-escritor.js';
import { medidasTrabajo, regionesDeColor } from '../vitral/vitral-imagen.js';
import {
  columnasFilas, generarRompecabezas, svgCortes, svgZonas, svgCartulina, caminoCerrado, caminoAbierto,
  separarMalla, puntoDentro, dentro, pngConDPI,
} from './piezas.js';

const SCAD = new URL('./rompecabezas.scad', import.meta.url).href;
const GRAMOS_POR_HORA = 18;
const MAX_IMAGEN = 1400;
const PIEZAS = [12, 24, 35, 48, 70, 100];

// Ejemplo: un pez caricatura.
const EJEMPLO = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 400 300">
<rect width="400" height="300" fill="#4aa8d8"/><path d="M0 250 Q100 225 200 248 T400 240 V300 H0Z" fill="#f2cf5b"/>
<g fill="#ffffff"><circle cx="300" cy="70" r="12"/><circle cx="325" cy="40" r="8"/><circle cx="315" cy="105" r="6"/><circle cx="60" cy="60" r="10"/><circle cx="80" cy="35" r="6"/></g>
<path d="M95 150 L40 105 L48 150 L40 195Z" fill="#f28c28"/>
<ellipse cx="185" cy="150" rx="105" ry="68" fill="#f28c28"/>
<path d="M150 90 Q185 50 225 88Z M160 210 Q190 245 215 212Z" fill="#f28c28"/>
<path d="M150 88 Q150 150 150 212 M195 84 Q200 150 195 216" stroke="#ffffff" stroke-width="16" fill="none"/>
<circle cx="245" cy="130" r="20" fill="#ffffff"/><circle cx="250" cy="130" r="9" fill="#1d3557"/>
<path d="M270 170 Q282 178 292 168" stroke="#1d3557" stroke-width="6" fill="none" stroke-linecap="round"/></svg>`;

const aLab = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const R = f(n >> 16), G = f((n >> 8) & 255), B = f(n & 255);
  const g = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = g((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), y = g(R * 0.2126 + G * 0.7152 + B * 0.0722), z = g((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const distColor = (a, b) => { const p = aLab(a), q = aLab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

function porDefecto() {
  return {
    imagen: null, nombreImagen: '', ancho: 200, piezas: 24, semilla: 1, tipo: '3d',
    colores: 4, base: 3, capa: 0.6, holgura: 0.3, armado: false, charola: false,
    rollos: {}, rolloCharola: '',
  };
}
// Vuelve a pintar una parte de la pantalla sin sacarte del campo en el que estás escribiendo
// (los campos avisan a cada tecla; si se redibuja, el cursor se perdía a media cifra).
function sinPerderFoco(caja, pintar) {
  const a = document.activeElement;
  const campos = () => [...caja.querySelectorAll('input, select')];
  const i = a && caja.contains(a) ? campos().indexOf(a) : -1;
  const texto = i >= 0 && a.type === 'text' ? { valor: a.value, desde: a.selectionStart, hasta: a.selectionEnd } : null;
  pintar();
  if (i < 0) return;
  const b = campos()[i];
  if (!b || b.tagName !== a.tagName || b.type !== a.type) return;
  if (texto) b.value = texto.valor;
  b.focus();
  if (texto) b.setSelectionRange(texto.desde, texto.hasta);
}
const cargarImagen = (src) => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo abrir la imagen')); i.src = src; });

export function montar(cont, { estado, guardar, ir }) {
  estado.rompecabezas = { ...porDefecto(), ...(estado.rompecabezas || {}) };
  const d = estado.rompecabezas;
  const rollo = (id) => estado.filamentos.find((r) => r.id === id) || null;

  const formulario = h('div', { class: 'gen-form' });
  const segmento = h('div', { class: 'segmentado', role: 'tablist' });
  const vistaCaja = h('div', { class: 'hoja-vista vitral-vista' });
  const visorCaja = h('div', { class: 'visor', hidden: true });
  const estadoCaja = h('div', { class: 'visor__estado' });
  const resumenCaja = h('div');
  const botonesCaja = h('div', { class: 'botones botones--panel' });
  const fichaCaja = h('div');
  let vista = 'armado';
  let imagen = null;
  let res = null;        // { r (cortes y piezas), colores (regiones) , alto }
  let version = 0, temporizador = null;
  let lote = null, loteVersion = -1;
  let visor = null, placaVista = 0;

  const ponerEstado = (nodos, tipo = '') => {
    estadoCaja.className = `visor__estado${tipo ? ' visor__estado--' + tipo : ''}`;
    estadoCaja.replaceChildren(...[].concat(nodos).filter(Boolean));
  };
  function programar(espera = 300) { version++; lote = null; clearTimeout(temporizador); temporizador = setTimeout(procesar, espera); }

  // ——— Procesar ———
  async function procesar() {
    const v = version;
    if (!d.imagen) { res = null; pintarVista(); return; }
    ponerEstado([h('span', { class: 'girando' }), 'Cortando las piezas…']);
    await new Promise((r) => setTimeout(r, 30));
    try {
      if (!imagen || imagen.dataset.clave !== d.imagen.slice(-64) + d.imagen.length) {
        imagen = await cargarImagen(d.imagen);
        imagen.dataset.clave = d.imagen.slice(-64) + d.imagen.length;
      }
      const alto = Math.round((d.ancho * imagen.naturalHeight / imagen.naturalWidth) * 10) / 10;
      const { columnas, filas } = columnasFilas(d.piezas, d.ancho, alto);
      const r = generarRompecabezas({ ancho: d.ancho, alto, columnas, filas, semilla: d.semilla });
      let colores = null;
      if (d.tipo === '3d') {
        const m = medidasTrabajo(imagen.naturalWidth, imagen.naturalHeight, d.ancho, 480);
        const c = document.createElement('canvas');
        c.width = m.W; c.height = m.H;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, m.W, m.H);
        ctx.drawImage(imagen, 0, 0, m.W, m.H);
        // Un solo color: la imagen en dos tonos; lo oscuro sale en relieve del mismo rollo.
        const mono = d.colores === 1;
        colores = regionesDeColor(ctx.getImageData(0, 0, m.W, m.H), { anchoMM: d.ancho, colores: mono ? 2 : d.colores, detalle: 'mucho', fondoClaro: mono });
        colores.vista = rasterColores(colores);
        // Cada color de la imagen con el rollo más parecido (si no lo elegiste tú), sin repetir rollo:
        // antes dos colores podían caer en el mismo rollo (o todos, si tus rollos tienen el mismo color)
        // y el 3MF salía de un solo color.
        // Solo se respetan los que escogiste a mano; los automáticos se vuelven a calcular.
        const aMano = (k) => d.rollosAMano?.[k] && rollo(d.rollos[k]);
        const usados = new Set(colores.paleta.map((_, k) => (aMano(k) ? d.rollos[k] : null)).filter(Boolean));
        const pendientes = d.colores === 1 ? [] : colores.paleta.map((p, k) => k).filter((k) => !aMano(k));
        if (d.colores === 1 && !rollo(d.rollos.mono)) d.rollos.mono = (estado.filamentos.find((f) => /blanco|natural/i.test(f.color)) || estado.filamentos[0])?.id || '';
        while (pendientes.length) {
          const libres = estado.filamentos.filter((f) => !usados.has(f.id));
          const lista = libres.length ? libres : estado.filamentos;
          let mejor = null;
          for (const k of pendientes) for (const f of lista) {
            const dd = distColor(f.colorHex || '#888888', colores.paleta[k].hex);
            if (!mejor || dd < mejor.dd) mejor = { k, f, dd };
          }
          if (!mejor) break;
          d.rollos[mejor.k] = mejor.f.id;
          usados.add(mejor.f.id);
          pendientes.splice(pendientes.indexOf(mejor.k), 1);
        }
      }
      if (v !== version) return;
      res = { r, colores, alto };
      pintarVista();
      pintarFormulario();
    } catch (e) {
      if (v !== version) return;
      console.error(e);
      res = null;
      pintarVista();
      ponerEstado([icono('alerta'), e.message], 'error');
    }
  }
  function rasterColores(c) {
    const lienzo = document.createElement('canvas');
    lienzo.width = c.W; lienzo.height = c.H;
    const ctx = lienzo.getContext('2d');
    const img = ctx.createImageData(c.W, c.H);
    for (let i = 0; i < c.etiquetas.length; i++) {
      const [R, G, B] = c.paleta[c.etiquetas[i]].rgb;
      img.data[i * 4] = R; img.data[i * 4 + 1] = G; img.data[i * 4 + 2] = B; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return lienzo.toDataURL('image/png');
  }

  // ——— Vistas ———
  function pintarSegmento() {
    const b = (id, ic, t) => h('button', { type: 'button', class: vista === id ? 'activo' : '', onclick: () => { if (vista !== id) { vista = id; pintarSegmento(); pintarVista(); } } }, icono(ic), t);
    segmento.replaceChildren(b('armado', 'imagen', 'Armado'), b('piezas', 'rompecabezas', 'Piezas'), d.tipo === '3d' ? b('3d', 'cubo', '3D') : '');
  }
  const imagenVista = () => (d.tipo === '3d' && res?.colores ? res.colores.vista : d.imagen);
  function svgArmado() {
    const { r } = res;
    const borde = `M0 0H${r.ancho}V${r.alto}H0Z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 ${r.ancho + 6} ${r.alto + 6}">
      <image href="${imagenVista()}" x="0" y="0" width="${r.ancho}" height="${r.alto}" preserveAspectRatio="none"/>
      <g fill="none" stroke="#1b1b1b" stroke-opacity=".75" stroke-width="${Math.max(0.35, r.ancho / 400)}" stroke-linecap="round">${r.lineas.map((l) => `<path d="${caminoAbierto(l)}"/>`).join('')}<path d="${borde}"/></g></svg>`;
  }
  function svgPiezas() {
    const { r } = res;
    const sep = Math.min(r.cw, r.ch) * 0.28;
    const W = r.ancho + sep * (r.columnas - 1), H = r.alto + sep * (r.filas - 1);
    const defs = r.piezas.map((p, i) => `<clipPath id="rp${i}"><path d="${caminoCerrado(p.contorno)}"/></clipPath>`).join('');
    const piezas = r.piezas.map((p, i) => `<g transform="translate(${p.col * sep} ${p.fila * sep})"><image href="${imagenVista()}" x="0" y="0" width="${r.ancho}" height="${r.alto}" preserveAspectRatio="none" clip-path="url(#rp${i})"/><path d="${caminoCerrado(p.contorno)}" fill="none" stroke="#1b1b1b" stroke-opacity=".5" stroke-width="${Math.max(0.3, r.ancho / 500)}"/></g>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${W + 8} ${H + 8}"><defs>${defs}</defs>${piezas}</svg>`;
  }
  async function pintarVista() {
    pintarResumen();
    visorCaja.hidden = vista !== '3d' || !res;
    vistaCaja.hidden = vista === '3d' && Boolean(res);
    if (!res) {
      vistaCaja.innerHTML = '';
      vistaCaja.append(h('div', { class: 'vitral-vacio' }, icono('rompecabezas'), h('p', {}, d.imagen ? 'Procesando…' : 'Sube una imagen o prueba con el ejemplo.')));
      if (!d.imagen) ponerEstado('Sin imagen todavía');
      return;
    }
    const { r } = res;
    const texto = `${r.columnas} × ${r.filas} = ${r.piezas.length} piezas de ${r.cw.toFixed(0)} × ${r.ch.toFixed(0)} mm · ${r.ancho} × ${res.alto.toFixed(0)} mm`;
    if (vista !== '3d') {
      // SVG armado aquí con números, rutas y la imagen como data URL: se puede insertar tal cual.
      vistaCaja.innerHTML = vista === 'armado' ? svgArmado() : svgPiezas();
      const chicas = Math.min(r.cw, r.ch) < (d.tipo === '3d' ? 15 : 12);
      const noCabe = avisoCama();
      const problemas = [noCabe, chicas ? 'Piezas muy chicas: usa menos piezas o hazlo más grande.' : null].filter(Boolean);
      ponerEstado(problemas.length ? [icono('alerta'), `${texto}. ${problemas.join(' ')}`] : texto, problemas.length ? 'aviso' : '');
      return;
    }
    try {
      ponerEstado([h('span', { class: 'girando' }), d.armado ? 'Armando el modelo 3D…' : `Armando y separando ${r.piezas.length} piezas…`]);
      const l = await generarLote();
      if (!l) return;
      if (!visor) visor = crearVisor(visorCaja);
      if (placaVista >= l.placas.length) placaVista = 0;
      visor.mostrar(l.piezasDePlaca(placaVista).map((p) => ({ malla: p.malla, color: p.rollo?.colorHex || '#c8322b', matriz: p.matriz })),
        { cama: estado.config.impresora.cama || { x: 330, y: 320 } });
      ponerEstado([
        l.placas.length > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', title: 'Placa anterior',
          onclick: () => { placaVista = (placaVista + l.placas.length - 1) % l.placas.length; pintarVista(); } }, '‹') : null,
        `Placa ${placaVista + 1} de ${l.placas.length} · ${l.placas[placaVista].piezas.length} pieza${l.placas[placaVista].piezas.length === 1 ? '' : 's'}`,
        l.placas.length > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', title: 'Placa siguiente',
          onclick: () => { placaVista = (placaVista + 1) % l.placas.length; pintarVista(); } }, '›') : null,
      ]);
    } catch (e) {
      if (e.cancelado) return;
      console.error(e, e.log);
      ponerEstado([icono('alerta'), e.message], 'error');
    }
  }

  // Lo que sale en una sola pieza (armado o la charola) tiene que caber en la cama: se avisa
  // desde antes de armar el 3D, que tarda.
  function avisoCama() {
    if (d.tipo !== '3d' || !res || (!d.armado && !d.charola)) return null;
    const cama = estado.config.impresora.cama || { x: 330, y: 320 };
    const utilX = cama.x - 12, utilY = cama.y - 12; // 6 mm de orilla por lado, como al acomodar
    const extra = 2 * (2.4 + 0.6);                   // pared y holgura de la charola
    const cosas = [];
    if (d.armado) cosas.push(['Armado', res.r.ancho, res.alto]);
    if (d.charola) cosas.push(['La charola', res.r.ancho + extra, res.alto + extra]);
    const mal = cosas.find(([, w, h]) => w > utilX + 1e-6 || h > utilY + 1e-6);
    if (!mal) return null;
    const [que, w, h] = mal;
    const anchoMax = Math.floor((d.ancho * Math.min(utilX / w, utilY / h)) / 5) * 5;
    return `${que} mide ${w.toFixed(0)} × ${h.toFixed(0)} mm y no cabe en la cama (${utilX} × ${utilY} mm útiles). Bájale el ancho a ${anchoMax} mm${que === 'Armado' ? ' o imprímelo en piezas sueltas' : ' o quita la charola'}.`;
  }

  // ——— 3D ———
  async function generarLote() {
    if (lote && loteVersion === version) return lote;
    if (!res?.colores) throw new Error('Primero sube una imagen');
    const noCabe = avisoCama();
    if (noCabe) throw new Error(noCabe);
    const v = version;
    const { r, colores, alto } = res;
    const scad = await cargarSCAD(SCAD);
    const zonas = colores.zonas;
    const extras = [{ ruta: '/cortes.svg', datos: svgCortes(r, d.holgura) },
      ...zonas.map((z, i) => ({ ruta: `/color${i}.svg`, datos: svgZonas(z.lazos, r.ancho, alto) }))];
    const base = { ancho: r.ancho, alto, base: d.base, capa: d.capa, colores: zonas.length, relieve: d.colores === 1 ? 1 : 0 };
    const fondo = await renderizar({ scad, extras, parametros: { ...base, parte: 'base' } });
    const mallasColor = [];
    for (let i = 0; i < zonas.length; i++) {
      const m = await renderizar({ scad, extras, parametros: { ...base, parte: 'color', indice: i } });
      mallasColor.push({ malla: m.malla, color: zonas[i].color });
      if (v !== version) return null;
    }
    const rolloDe = (k) => (d.colores === 1 ? rollo(d.rollos.mono) : rollo(d.rollos[k])) || estado.filamentos[0];
    const nombreColor = (k) => `${rolloDe(k)?.color || colores.paleta[k].hex}`;
    const objetos = [];
    const copias = [];
    if (d.armado) {
      objetos.push({ id: 'todo', nombre: titulo(), partes: [
        { nombre: `Fondo (${nombreColor(colores.fondo)})`, malla: fondo.malla, rollo: rolloDe(colores.fondo) },
        ...mallasColor.filter((c) => c.malla.indices.length).map((c) => ({ nombre: nombreColor(c.color), malla: c.malla, rollo: rolloDe(c.color) })),
      ] });
      copias.push({ objeto: 'todo', grupo: 'piezas' });
    } else {
      // Cada pieza suelta: el fondo se parte en pedazos y cada pedazo de color va con su pieza.
      const contornos = r.piezas.map((p) => p.contorno.map((val, i) => (i % 2 ? alto - val : val)));
      const piezaDe = (malla) => { const [x, y] = puntoDentro(malla); const i = contornos.findIndex((c) => dentro(x, y, c)); return i; };
      const grupos = r.piezas.map(() => ({ fondo: [], colores: new Map() }));
      for (const pedazo of separarMalla(fondo.malla)) { const i = piezaDe(pedazo); if (i >= 0) grupos[i].fondo.push(pedazo); }
      for (const c of mallasColor) for (const pedazo of separarMalla(c.malla)) {
        const i = piezaDe(pedazo);
        if (i < 0) continue;
        if (!grupos[i].colores.has(c.color)) grupos[i].colores.set(c.color, []);
        grupos[i].colores.get(c.color).push(pedazo);
      }
      grupos.forEach((g, i) => {
        if (!g.fondo.length) return;
        const p = r.piezas[i];
        objetos.push({ id: `p${i}`, nombre: `Pieza ${p.fila + 1}-${p.col + 1}`, partes: [
          { nombre: 'Fondo', malla: juntar(g.fondo), rollo: rolloDe(colores.fondo) },
          ...[...g.colores].map(([k, pedazos]) => ({ nombre: nombreColor(k), malla: juntar(pedazos), rollo: rolloDe(k) })),
        ] });
        copias.push({ objeto: `p${i}`, grupo: 'piezas' });
      });
    }
    if (d.charola) {
      const ch = await renderizar({ scad, extras, parametros: { ...base, parte: 'charola' } });
      objetos.push({ id: 'charola', nombre: 'Charola', partes: [{ nombre: 'Charola', malla: ch.malla, rollo: rollo(d.rolloCharola) || rolloDe(colores.fondo) }] });
      copias.push({ objeto: 'charola', grupo: 'charola' });
    }
    if (v !== version) return null;
    lote = armarLote({ objetos, copias, nombresGrupo: { piezas: 'Rompecabezas', charola: 'Charola' }, cama: estado.config.impresora.cama || { x: 330, y: 320 }, maximo: 0 });
    loteVersion = v;
    pintarResumen();
    return lote;
  }
  function juntar(mallas) {
    if (mallas.length === 1) return mallas[0];
    const nV = mallas.reduce((s, m) => s + m.vertices.length, 0), nI = mallas.reduce((s, m) => s + m.indices.length, 0);
    const vertices = new Float32Array(nV), indices = new Uint32Array(nI);
    let ov = 0, oi = 0;
    for (const m of mallas) {
      vertices.set(m.vertices, ov);
      for (let i = 0; i < m.indices.length; i++) indices[oi + i] = m.indices[i] + ov / 3;
      ov += m.vertices.length; oi += m.indices.length;
    }
    return { vertices, indices };
  }

  // ——— Resumen y guía ———
  function pintarResumen() {
    if (!res) { resumenCaja.replaceChildren(); fichaCaja.replaceChildren(); pintarBotones(); return; }
    const { r } = res;
    const filas = [
      h('div', {}, h('small', {}, 'Piezas'), h('b', {}, String(r.piezas.length))),
      h('div', {}, h('small', {}, 'Medida'), h('b', {}, `${r.ancho} × ${res.alto.toFixed(0)} mm`)),
    ];
    if (lote) {
      const g = lote.gramos.reduce((s, x) => s + x.gramos, 0);
      filas.push(h('div', {}, h('small', {}, 'Filamento'), h('b', {}, `${Math.ceil(g)} g`)));
      filas.push(h('div', {}, h('small', {}, 'Placas'), h('b', {}, String(lote.placas.length))));
    }
    resumenCaja.replaceChildren(h('div', { class: 'resumen' }, filas));
    const pasos3D = [
      `Sincroniza el AMS Lite antes de abrir el 3MF. Cada color de la imagen ya va con su rollo; si usas más de 4, no caben en el AMS.`,
      `Perfil: capa 0.20 mm, 3 paredes, relleno 15 %, sin soportes. La imagen va en las últimas ${Math.round(d.capa / 0.2)} capas: ahí son los cambios de color.`,
      d.armado ? `Se imprime armado con ${d.holgura} mm entre piezas. Al terminar, dobla la placa con cuidado y despréndelas. Si se pegan, sube la holgura a 0.4 mm.`
        : 'Las piezas salen sueltas en las placas: no se pueden pegar entre ellas.',
      d.charola ? 'La charola va en su propia pieza: el rompecabezas armado entra justo adentro.' : null,
    ].filter(Boolean);
    const pasosCartulina = [
      'Descarga el .zip: trae la imagen a tamaño real (300 dpi), los cortes en SVG (rojo) y un SVG con las dos juntas.',
      'En Bambu Suite importa la imagen y los cortes, del mismo tamaño y en el mismo lugar. Pon la imagen como "imprimir y cortar" y los cortes como corte con cuchilla.',
      'Imprime en tu impresora de papel al 100 % y pega la hoja en cartulina gruesa o cartón delgado (o usa papel adhesivo sobre cartulina).',
      'Pégala en el tapete StrongGrip, tómale la foto con Bambu Handy y deja que la cuchilla corte. Haz primero una prueba en papel normal.',
    ];
    fichaCaja.replaceChildren(h('details', { class: 'ficha' },
      h('summary', {}, d.tipo === '3d' ? 'Cómo imprimirlo' : 'Cómo hacerlo en cartulina'),
      h('ol', {}, (d.tipo === '3d' ? pasos3D : pasosCartulina).map((p) => h('li', {}, p)))));
    pintarBotones();
  }
  function pintarBotones() {
    botonesCaja.replaceChildren(...(d.tipo === '3d' ? [
      boton([icono('descargar'), 'Descargar 3MF'], descargar3MF, 'boton--acento boton--ancho'),
      boton([icono('calculadora'), 'Cotizar'], mandarACotizar, 'boton--suave'),
    ] : [
      boton([icono('descargar'), 'Descargar para cartulina (.zip)'], descargarCartulina, 'boton--acento boton--ancho'),
    ]));
  }

  // ——— Formulario ———
  const cambio = (fn, { redibujar = false } = {}) => (v) => { fn(v); guardar(); if (redibujar) pintarFormulario(); pintarSegmento(); programar(); };
  function chips(opciones, valor, alCambiar) {
    return h('div', { class: 'chips', role: 'radiogroup' }, opciones.map(([v, t]) => h('button', {
      type: 'button', class: `chip-opcion${v === valor ? ' chip-opcion--activa' : ''}`, role: 'radio',
      'aria-checked': v === valor ? 'true' : 'false', onclick: () => alCambiar(v),
    }, t)));
  }
  async function ponerImagen(src, nombre) {
    const img = await cargarImagen(src);
    const f = Math.min(1, MAX_IMAGEN / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    d.imagen = c.toDataURL('image/jpeg', 0.92);
    d.nombreImagen = nombre;
    d.rollos = {}; d.rollosAMano = {};
    imagen = null;
    guardar();
    pintarFormulario();
    programar(0);
  }
  async function archivoElegido(f) {
    if (!f || !f.type.startsWith('image/')) { aviso('Eso no es una imagen'); return; }
    const url = URL.createObjectURL(f);
    try { await ponerImagen(url, f.name.replace(/\.[^.]+$/, '')); } catch (err) { aviso(err.message); } finally { URL.revokeObjectURL(url); }
  }

  function seccionImagen() {
    const entrada = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => archivoElegido(e.target.files?.[0]) });
    const zona = h('div', { class: 'zona-imagen', ondragover: (e) => { e.preventDefault(); zona.classList.add('zona-imagen--encima'); },
      ondragleave: () => zona.classList.remove('zona-imagen--encima'),
      ondrop: (e) => { e.preventDefault(); zona.classList.remove('zona-imagen--encima'); archivoElegido(e.dataTransfer.files?.[0]); } },
    d.imagen ? h('img', { src: d.imagen, alt: '' }) : icono('imagen'),
    h('div', {},
      h('strong', {}, d.imagen ? d.nombreImagen || 'Tu imagen' : 'Arrastra una imagen aquí'),
      h('small', {}, 'PNG o JPG. Para 3D quedan mejor los dibujos de pocos colores; para cartulina, cualquier foto.'),
      h('div', { class: 'botones' },
        boton([icono('subir'), d.imagen ? 'Cambiar imagen' : 'Elegir imagen'], () => entrada.click(), 'boton--acento'),
        boton('Usar el ejemplo', () => ponerImagen(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(EJEMPLO)}`, 'Pez'), 'boton--suave'))),
    entrada);
    return seccion('Imagen', null, zona);
  }
  function seccionPiezas() {
    return seccion('Medida y piezas', 'Para niños, de 12 a 24 piezas grandes; para adultos, de 48 en adelante.',
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Ancho', tipo: 'entero', valor: d.ancho, sufijo: h('i', {}, 'mm'), ancho: 'chico', min: 60,
          ayuda: res ? `Alto: ${res.alto.toFixed(0)} mm` : 'De 60 a 300 mm',
          alCambiar: cambio((v) => { d.ancho = Math.min(300, Math.max(60, v)); }) })),
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Piezas'),
        chips(PIEZAS.map((n) => {
          // Con la proporción de la imagen no siempre salen justas: el chip dice cuántas salen de verdad.
          const cf = columnasFilas(n, d.ancho, res?.alto || d.ancho * 0.75);
          return [n, String(cf.columnas * cf.filas)];
        }), d.piezas, cambio((v) => { d.piezas = v; }, { redibujar: true }))),
      h('div', { class: 'botones' }, boton([icono('rompecabezas'), 'Revolver la forma de las piezas'], cambio(() => { d.semilla += 1; }), 'boton--suave')));
  }
  function seccionTipo() {
    const opcionesRollo = estado.filamentos.map((r) => [r.id, `${r.tipo} ${r.color}`]);
    const contenido = [h('div', { class: 'grupo' }, chips([['3d', 'Impreso en 3D a colores'], ['cartulina', 'Cartulina (imprimir y cortar)']], d.tipo,
      cambio((v) => { d.tipo = v; if (v !== '3d' && vista === '3d') vista = 'armado'; }, { redibujar: true })))];
    if (d.tipo === '3d') {
      const paleta = res?.colores?.paleta || [];
      contenido.push(
        h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Colores (el AMS Lite tiene 4)'),
          chips([[1, '1 · relieve'], [2, '2'], [3, '3'], [4, '4']], d.colores, cambio((v) => { d.colores = v; d.rollos = {}; d.rollosAMano = {}; }, { redibujar: true })),
          d.colores === 1 ? h('small', { class: 'campo__ayuda' }, `Todo de un solo rollo: la imagen sale en relieve (${d.capa} mm más alta) encima de las piezas y se ve con la luz. Sin cambios de color: se imprime más rápido.`) : null),
        d.colores === 1 ? h('div', { class: 'colores-rollo' }, h('div', { class: 'colores-rollo__fila' },
          h('span', { class: 'muestra', style: `background:${rollo(d.rollos.mono)?.colorHex || '#ccc'}` }), h('span', {}, 'Rollo'),
          selector({ etiqueta: '', valor: d.rollos.mono || '', opciones: opcionesRollo, ancho: 'medio',
            alCambiar: (v) => { d.rollos.mono = v; guardar(); lote = null; version++; pintarFormulario(); pintarVista(); } }))) : null,
        d.colores !== 1 && paleta.length ? h('div', { class: 'colores-rollo' }, paleta.map((p, k) => h('div', { class: 'colores-rollo__fila' },
          h('span', { class: 'muestra', style: `background:${p.hex}` }),
          h('span', {}, k === res.colores.fondo ? 'Fondo' : `Color ${k + 1}`),
          selector({ etiqueta: '', valor: d.rollos[k] || '', opciones: opcionesRollo, ancho: 'medio',
            alCambiar: (v) => { d.rollos[k] = v; d.rollosAMano = { ...(d.rollosAMano || {}), [k]: true }; guardar(); lote = null; version++; pintarVista(); } })))) : null,
        h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Cómo se imprime'),
          chips([[false, 'Piezas sueltas en placas'], [true, 'Armado (se desprenden)']], d.armado, cambio((v) => { d.armado = v; }, { redibujar: true }))),
        h('div', { class: 'filas' },
          campo({ etiqueta: 'Grosor', tipo: 'milesimas', valor: Math.round((d.base + d.capa) * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: 'Con la imagen', min: 2600,
            alCambiar: cambio((v) => { d.base = Math.min(8, Math.max(2, Math.round(v / 200) / 5 - d.capa)); }) }),
          campo({ etiqueta: 'Holgura', tipo: 'milesimas', valor: Math.round(d.holgura * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: 'Entre piezas', min: 150,
            alCambiar: cambio((v) => { d.holgura = Math.min(0.8, Math.max(0.15, v / 1000)); }) })),
        h('label', { class: 'interruptor' },
          h('input', { type: 'checkbox', checked: d.charola, onchange: (e) => cambio(() => { d.charola = e.target.checked; }, { redibujar: true })() }),
          'Charola para guardarlo armado'),
        d.charola ? selector({ etiqueta: 'Rollo de la charola', valor: d.rolloCharola || '', opciones: [['', 'El del fondo'], ...opcionesRollo], ancho: 'medio',
          alCambiar: cambio((v) => { d.rolloCharola = v; }) }) : null);
    } else {
      contenido.push(h('p', { class: 'nota' }, 'Te doy la imagen a tamaño real y los cortes en SVG para Bambu Suite. La foto sale a todo color en tu impresora de papel y la cuchilla corta las piezas.'));
    }
    return seccion('Cómo lo haces', null, ...contenido);
  }
  function pintarFormulario() {
    sinPerderFoco(formulario, () => formulario.replaceChildren(seccionImagen(), seccionPiezas(), seccionTipo()));
  }

  // ——— Descargas ———
  const titulo = () => `Rompecabezas ${d.nombreImagen || ''}`.trim() + (res ? ` (${res.r.piezas.length} piezas)` : '');
  function descargar(bytes, nombre, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    a.download = nombre.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function conLote(fn) {
    try {
      ponerEstado([h('span', { class: 'girando' }), 'Armando el modelo 3D…']);
      const l = await generarLote();
      if (l) await fn(l);
    } catch (e) {
      if (e.cancelado) return;
      console.error(e, e.log);
      ponerEstado([icono('alerta'), e.message], 'error');
      aviso(e.message);
    }
  }
  const descargar3MF = () => conLote(async (l) => {
    descargar(await l.crear3MF(titulo()), `${titulo()}.3mf`, 'model/3mf');
    ponerEstado(`3MF listo: ${l.placas.length} placa${l.placas.length === 1 ? '' : 's'}`);
    aviso('3MF descargado');
  });
  const mandarACotizar = () => conLote(async (l) => {
    const gramos = l.gramos.filter((g) => g.rollo);
    const total = gramos.reduce((s, g) => s + g.gramos, 0);
    const entrada = {
      filamentos: gramos.map((g) => ({ filamentoId: g.rollo.id, gramos: Math.ceil(g.gramos) })),
      minutosImpresion: Math.ceil((total / GRAMOS_POR_HORA) * 60),
      minutosManual: 15, piezas: 1, extras: [], usarComision: false,
    };
    try { cotizar(entrada, estado.config, estado.filamentos); } catch (e) { aviso(e.message); return; }
    if (estado.borrador?.sinGuardar && !(await confirmar('La calculadora tiene una cotización sin guardar. ¿Reemplazarla con este rompecabezas?', 'Reemplazar'))) return;
    estado.borrador = { id: null, nombre: titulo(), ...entrada, origen: { generador: 'rompecabezas' }, sinGuardar: true };
    guardar();
    aviso(`Tiempo estimado ${horasMinutos(entrada.minutosImpresion)}. Ajústalo al laminar.`);
    ir('calculadora');
  });
  async function descargarCartulina() {
    if (!res) { aviso('Primero sube una imagen'); return; }
    try {
      const { r } = res;
      const img = await cargarImagen(d.imagen);
      const px = (mm) => Math.round((mm / 25.4) * 300);
      const c = document.createElement('canvas');
      c.width = px(r.ancho); c.height = px(res.alto);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const png = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      const bytesPNG = pngConDPI(new Uint8Array(await png.arrayBuffer()), 300);
      const cortes = svgCartulina(r);
      const juntos = cortes.replace('<g id="corte"', `<image href="${c.toDataURL('image/jpeg', 0.92)}" x="0" y="0" width="${r.ancho}" height="${res.alto}" preserveAspectRatio="none"/><g id="corte"`);
      const zip = await crearZip([
        { nombre: 'imagen para imprimir (300 dpi).png', datos: bytesPNG },
        { nombre: 'cortes.svg', datos: new TextEncoder().encode(cortes) },
        { nombre: 'imagen y cortes juntos.svg', datos: new TextEncoder().encode(juntos) },
      ]);
      descargar(zip, `${titulo()} (cartulina).zip`, 'application/zip');
      aviso('Listo: imagen y cortes en un .zip');
    } catch (e) {
      console.error(e);
      aviso(`No se pudo armar: ${e.message}`);
    }
  }

  // ——— Pantalla ———
  pintarFormulario();
  pintarSegmento();
  cont.append(
    h('h1', { class: 'titulo-herr' }, 'Rompecabezas'),
    h('p', { class: 'subtitulo' }, 'Sube una imagen y la corto en piezas que embonan. En 3D a colores con el AMS o en cartulina para imprimir y cortar.'),
    h('div', { class: 'generador' },
      formulario,
      h('aside', { class: 'tarjeta gen-panel' }, segmento, vistaCaja, visorCaja, estadoCaja, resumenCaja, botonesCaja, fichaCaja)));
  pintarVista();
  if (d.imagen) programar(0);
  const observador = new MutationObserver(() => {
    if (!cont.isConnected) { observador.disconnect(); clearTimeout(temporizador); cancelarTodo(); visor?.destruir(); }
  });
  observador.observe(document.getElementById('principal') || document.body, { childList: true });
}
