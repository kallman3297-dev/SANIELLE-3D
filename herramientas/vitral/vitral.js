// Marcos de vitral para resina: subes una imagen, la app la simplifica a pocos colores,
// arma las líneas del marco en 3D y te da la guía numerada de qué color de resina va en cada celda.
import { h, campo, selector, boton, seccion, aviso, confirmar } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { horasMinutos } from '../../nucleo/dinero.js';
import { cotizar } from '../../nucleo/calculos.js';
import { renderizar, cargarSCAD, cancelarTodo } from '../../nucleo/motor3d/motor.js';
import { crearVisor } from '../../nucleo/motor3d/visor.js';
import { armarLote, densidadDe } from '../../nucleo/motor3d/lote.js';
import { escribirSTL } from '../../nucleo/motor3d/malla.js';
import { crearZip } from '../../nucleo/zip-escritor.js';
import { DETALLES, medidasTrabajo, hacerVitral, svgParaOpenSCAD, aOpenSCAD, caminoLazos } from './vitral-imagen.js';

const SCAD = new URL('./vitral.scad', import.meta.url).href;
const GRAMOS_POR_HORA = 18;
const RADIO_ASA = 4.2;
const MAX_IMAGEN = 1000; // px: la imagen se guarda así de grande como mucho

// Ejemplo para probar sin subir nada: una nochebuena.
const EJEMPLO = (() => {
  // Con contorno oscuro, como un dibujo para colorear: así cada pétalo es su propia celda.
  const t = 'stroke="#1c1c1c" stroke-width="4"';
  const petalos = [0, 60, 120, 180, 240, 300].map((a) => `<path d="M0 -8 C 34 -40 34 -120 0 -158 C -34 -120 -34 -40 0 -8Z" fill="#c8202c" ${t} transform="rotate(${a})"/>`).join('');
  const chicos = [30, 90, 150, 210, 270, 330].map((a) => `<path d="M0 -10 C 22 -34 22 -80 0 -102 C -22 -80 -22 -34 0 -10Z" fill="#e8574b" ${t} transform="rotate(${a})"/>`).join('');
  const hojas = [36, 108, 180, 252, 324].map((a) => `<path d="M0 -40 C 40 -90 36 -160 0 -192 C -36 -160 -40 -90 0 -40Z" fill="#2f7d3a" ${t} transform="rotate(${a})"/>`).join('');
  const centro = [[0, 0], [15, 7], [-13, 9], [4, -15], [-10, -11], [14, -8]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#f2c230" ${t}/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="-200 -200 400 400"><rect x="-200" y="-200" width="400" height="400" fill="#bfe3f2"/>${hojas}${petalos}${chicos}${centro}</svg>`;
})();

function porDefecto(estado) {
  const negro = estado.filamentos.find((r) => /negro/i.test(r.color)) || estado.filamentos[0];
  const claro = estado.filamentos.find((r) => /transparente|natural|claro/i.test(r.color)) || estado.filamentos[1] || estado.filamentos[0];
  return {
    imagen: null, nombreImagen: '', anchoMM: 120, colores: 6, detalle: 'auto', quitarFondo: false, lineas: 'auto', mono: null,
    linea: 1.6, alto: 3, fondo: 0, colgar: true, piezas: 1,
    rollos: { marco: negro?.id || '', fondo: claro?.id || '' },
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

function cargarImagen(src) {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => mal(new Error('No se pudo abrir la imagen'));
    img.src = src;
  });
}

export function montar(cont, { estado, guardar, ir }) {
  estado.vitral = { ...porDefecto(estado), ...(estado.vitral || {}) };
  const d = estado.vitral;
  // Si nunca escogiste el detalle a mano, ahora es automático (según lo detallada que sea la imagen).
  if (!d.detalleAMano) d.detalle = 'auto';
  d.rollos = { ...porDefecto(estado).rollos, ...(d.rollos || {}) };
  const rollo = (id) => estado.filamentos.find((r) => r.id === id) || estado.filamentos[0];

  const formulario = h('div', { class: 'gen-form' });
  const segmento = h('div', { class: 'segmentado', role: 'tablist' });
  const vistaCaja = h('div', { class: 'hoja-vista vitral-vista' });
  const visorCaja = h('div', { class: 'visor', hidden: true });
  const estadoCaja = h('div', { class: 'visor__estado' });
  const resumenCaja = h('div');
  const fichaCaja = h('div');
  let vista = 'vitral';
  let imagen = null;      // <img> ya cargada
  let resultado = null;   // de hacerVitral
  let version = 0, temporizador = null;
  let lote = null, loteVersion = -1;
  let visor = null;

  // ——— Procesar ———
  const ponerEstado = (nodos, tipo = '') => {
    estadoCaja.className = `visor__estado${tipo ? ' visor__estado--' + tipo : ''}`;
    estadoCaja.replaceChildren(...[].concat(nodos).filter(Boolean));
  };
  function programar(espera = 300) {
    version++; lote = null;
    clearTimeout(temporizador);
    temporizador = setTimeout(procesar, espera);
  }
  async function procesar() {
    const v = version;
    if (!d.imagen) { resultado = null; pintarVista(); return; }
    ponerEstado([h('span', { class: 'girando' }), 'Separando colores y armando las líneas…']);
    await new Promise((r) => setTimeout(r, 30));
    try {
      if (!imagen || imagen.dataset.src !== d.imagen.slice(0, 64) + d.imagen.length) {
        imagen = await cargarImagen(d.imagen);
        imagen.dataset.src = d.imagen.slice(0, 64) + d.imagen.length;
      }
      const m = medidasTrabajo(imagen.naturalWidth, imagen.naturalHeight, d.anchoMM);
      const lienzo = document.createElement('canvas');
      lienzo.width = m.W; lienzo.height = m.H;
      const ctx = lienzo.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imagen, 0, 0, m.W, m.H);
      const pixeles = ctx.getImageData(0, 0, m.W, m.H);
      const r = hacerVitral(pixeles, { anchoMM: d.anchoMM, colores: d.colores, detalle: d.detalle, linea: d.linea, quitarFondo: d.quitarFondo, lineasDelDibujo: d.lineas === 'dibujo', mono: d.mono });
      if (v !== version) return;
      if (!r.celdas.length || !r.lineas.length) throw new Error('No quedaron celdas: usa más colores o menos detalle, o no quites el fondo.');
      r.vista = rasterDe(r);
      // Muy agrandada, las orillas salen borrosas y se vuelven celdas de más.
      r.chica = m.W / imagen.naturalWidth >= 3 ? [imagen.naturalWidth, imagen.naturalHeight] : null;
      resultado = r;
      pintarFormulario(); // el alto y la paleta de la imagen nueva
      pintarVista();
    } catch (e) {
      if (v !== version) return;
      console.error(e);
      resultado = null;
      pintarVista();
      ponerEstado([icono('alerta'), e.message], 'error');
    }
  }
  // Los colores de cada celda en una imagen (la vista previa pone las líneas encima).
  function rasterDe(r) {
    const c = document.createElement('canvas');
    c.width = r.W; c.height = r.H;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(r.W, r.H);
    for (let i = 0; i < r.etiquetas.length; i++) {
      const e = r.etiquetas[i];
      if (e < 0) continue;
      const [R, G, B] = r.paleta[e].rgb;
      img.data[i * 4] = R; img.data[i * 4 + 1] = G; img.data[i * 4 + 2] = B; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  // ——— Cuentas ———
  const areaLazos = (lazos) => Math.abs(lazos.reduce((s, l) => {
    let a = 0;
    for (let i = 0; i < l.length; i += 2) { const j = (i + 2) % l.length; a += l[i] * l[j + 1] - l[j] * l[i + 1]; }
    return s + a / 2;
  }, 0));
  function cuentas() {
    if (!resultado) return null;
    const r = resultado;
    const resina = r.areaColor.map((a) => (a * d.alto) / 1000); // ml
    const volLineas = areaLazos(r.lineas) * d.alto;
    const volFondo = d.fondo ? areaLazos(r.silueta) * d.fondo : 0;
    const gMarco = (volLineas / 1000) * densidadDe(rollo(d.rollos.marco));
    const gFondo = (volFondo / 1000) * densidadDe(rollo(d.rollos.fondo));
    return {
      ancho: r.caja[2] - r.caja[0], alto: r.caja[3] - r.caja[1], celdas: r.celdas.length,
      resina, resinaTotal: resina.reduce((s, v) => s + v, 0), gMarco, gFondo,
    };
  }

  // ——— Vistas ———
  function svgVitral(r, { guia = false, leyenda = null } = {}) {
    const [x0, y0, x1, y1] = r.caja;
    const pad = 3;
    const asa = d.colgar ? asaCentro(r) : null;
    const extraArriba = asa ? RADIO_ASA + 1 : 0;
    // La guía impresa lleva abajo qué color es cada número (y cuánta resina).
    const ley = guia && leyenda?.length ? tablaLeyenda(leyenda, x0, y1 + pad + 2, Math.max(x1 - x0, 52)) : null;
    const extraAbajo = ley ? ley.alto + 2 : 0;
    const vbAncho = Math.max(x1 - x0, ley ? 52 : 0) + 2 * pad;
    const vb = `${x0 - pad} ${y0 - pad - extraArriba} ${vbAncho} ${y1 - y0 + 2 * pad + extraArriba + extraAbajo}`;
    const silueta = caminoLazos(r.silueta);
    const lineas = caminoLazos(r.lineas);
    const aro = asa ? `<path fill-rule="evenodd" fill="${guia ? '#222' : '#2b2b2b'}" d="M${asa[0] + RADIO_ASA} ${asa[1]}a${RADIO_ASA} ${RADIO_ASA} 0 1 0 ${-2 * RADIO_ASA} 0a${RADIO_ASA} ${RADIO_ASA} 0 1 0 ${2 * RADIO_ASA} 0ZM${asa[0] + 1.6} ${asa[1]}a1.6 1.6 0 1 0 -3.2 0a1.6 1.6 0 1 0 3.2 0Z"/>` : '';
    const ancho = vbAncho;
    if (guia) {
      const numeros = r.celdas.map((c) => {
        const t = Math.max(1.6, Math.min(5, c.r * 1.1));
        return `<text x="${c.x.toFixed(2)}" y="${(c.y + t * 0.36).toFixed(2)}" font-size="${t.toFixed(2)}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" fill="#333">${c.color + 1}</text>`;
      }).join('');
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${ancho.toFixed(2)}mm" height="${(y1 - y0 + 2 * pad + extraArriba + extraAbajo).toFixed(2)}mm"><path fill="#ffffff" fill-rule="evenodd" d="${silueta}"/><path fill="#222" fill-rule="evenodd" d="${lineas}"/>${aro}${numeros}${ley ? ley.svg : ''}</svg>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" preserveAspectRatio="xMidYMid meet">
      <defs><clipPath id="vitral-recorte"><path fill-rule="evenodd" clip-rule="evenodd" d="${silueta}"/></clipPath>
      <linearGradient id="vitral-brillo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient></defs>
      <g clip-path="url(#vitral-recorte)"><rect x="${x0 - pad}" y="${y0 - pad}" width="${x1 - x0 + 2 * pad}" height="${y1 - y0 + 2 * pad}" fill="#e9e4da"/>
      <image href="${r.vista}" x="0" y="0" width="${r.anchoMM}" height="${r.altoMM}" preserveAspectRatio="none" opacity=".9"/>
      <rect x="${x0 - pad}" y="${y0 - pad}" width="${x1 - x0 + 2 * pad}" height="${y1 - y0 + 2 * pad}" fill="url(#vitral-brillo)"/></g>
      <path fill="#2b2b2b" fill-rule="evenodd" d="${lineas}"/>${aro}</svg>`;
  }
  // Renglones de "número · muestra · color · ml" en columnas, a escala (mm).
  function tablaLeyenda(items, x, y, ancho) {
    const col = 52, fila = 6.5, columnas = Math.max(1, Math.floor(ancho / col)), filas = Math.ceil(items.length / columnas);
    const svg = items.map((it, k) => {
      const cx = x + (k % columnas) * col, cy = y + Math.floor(k / columnas) * fila;
      return `<g font-family="Arial, sans-serif" font-size="3.2" fill="#333"><text x="${cx.toFixed(2)}" y="${(cy + 3.6).toFixed(2)}" font-weight="700">${it.numero}</text>`
        + `<rect x="${(cx + 5).toFixed(2)}" y="${cy.toFixed(2)}" width="7" height="4.6" rx="0.8" fill="${it.hex}" stroke="#222" stroke-width="0.25"/>`
        + `<text x="${(cx + 14).toFixed(2)}" y="${(cy + 3.6).toFixed(2)}">${it.hex.toUpperCase()} · ${it.ml.toFixed(1)} ml</text></g>`;
    }).join('');
    return { svg, alto: filas * fila };
  }
  // Centro del aro para colgar: arriba de lo más alto de la pieza (mm, y hacia abajo).
  // Se encima en la línea de la orilla casi todo su grueso (sin meterse a la celda), para que quede bien pegado.
  const asaCentro = (r) => [r.asa[0], r.asa[1] - (RADIO_ASA - Math.min(1.5, (r.linea || 1.6) * 0.85))];

  function pintarSegmento() {
    const boton1 = (id, ic, texto) => h('button', { type: 'button', class: vista === id ? 'activo' : '', onclick: () => { if (vista !== id) { vista = id; pintarSegmento(); pintarVista(); } } }, icono(ic), texto);
    segmento.replaceChildren(boton1('vitral', 'imagen', 'Vitral'), boton1('guia', 'texto', 'Guía'), boton1('3d', 'cubo', '3D'));
  }

  async function pintarVista() {
    pintarResumen();
    const r = resultado;
    visorCaja.hidden = vista !== '3d' || !r;
    vistaCaja.hidden = vista === '3d' && Boolean(r);
    if (!r) {
      vistaCaja.innerHTML = '';
      vistaCaja.append(h('div', { class: 'vitral-vacio' }, icono('imagen'), h('p', {}, d.imagen ? 'Procesando…' : 'Sube una imagen o prueba con el ejemplo.')));
      if (!d.imagen) ponerEstado('Sin imagen todavía');
      return;
    }
    const c = cuentas();
    if (vista !== '3d') {
      // El SVG lo armamos nosotros con números y colores calculados: se puede insertar tal cual.
      vistaCaja.innerHTML = svgVitral(r, { guia: vista === 'guia' });
      const texto = `${c.celdas} celdas · ${r.paleta.length} color${r.paleta.length === 1 ? '' : 'es'} de resina · ${c.ancho.toFixed(0)} × ${c.alto.toFixed(0)} mm${r.puentes ? ` · ${r.puentes} puente${r.puentes === 1 ? '' : 's'} para que salga en una sola pieza` : ''}`;
      if (r.chica) ponerEstado([icono('alerta'), `${texto}. Tu imagen es chica (${r.chica[0]} × ${r.chica[1]} px): al agrandarla las orillas se borronean y salen celdas de más. Usa menos colores o una imagen más grande.`], 'aviso');
      else ponerEstado(texto);
      return;
    }
    try {
      ponerEstado([h('span', { class: 'girando' }), 'Armando el modelo 3D…']);
      const piezas = await piezas3D();
      if (!piezas) return;
      if (!visor) visor = crearVisor(visorCaja);
      const w = r.caja[2] - r.caja[0];
      const matriz = [[1, 0, 0, -w / 2], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]];
      visor.mostrar(piezas.map((p) => ({ malla: p.malla, color: p.rollo?.colorHex || '#2b2b2b', matriz })));
      ponerEstado(`Listo · ${c.gMarco.toFixed(0)} g de marco${d.fondo ? ` + ${c.gFondo.toFixed(0)} g de fondo` : ''}`);
    } catch (e) {
      if (e.cancelado) return;
      console.error(e, e.log);
      ponerEstado([icono('alerta'), e.message], 'error');
    }
  }

  async function piezas3D() {
    const r = resultado;
    const v = version;
    const scad = await cargarSCAD(SCAD);
    const extras = [{ ruta: '/lineas.svg', datos: svgParaOpenSCAD(r.lineas, r.caja) }, { ruta: '/silueta.svg', datos: svgParaOpenSCAD(r.silueta, r.caja) }];
    const parametros = { alto: d.alto, fondo: d.fondo, colgar: d.colgar, asa: aOpenSCAD(asaCentro(r), r.caja), radio_asa: RADIO_ASA };
    const marco = await renderizar({ scad, extras, parametros: { ...parametros, parte: 'marco' } });
    const partes = [{ nombre: 'Marco', malla: marco.malla, rollo: rollo(d.rollos.marco) }];
    if (d.fondo > 0) {
      const fondo = await renderizar({ scad, extras, parametros: { ...parametros, parte: 'fondo' } });
      partes.unshift({ nombre: 'Fondo', malla: fondo.malla, rollo: rollo(d.rollos.fondo) });
    }
    if (v !== version) return null;
    return partes;
  }

  async function generarLote() {
    if (lote && loteVersion === version) return lote;
    if (!resultado) throw new Error('Primero sube una imagen');
    const v = version;
    ponerEstado([h('span', { class: 'girando' }), 'Armando el modelo 3D…']);
    const partes = await piezas3D();
    if (!partes || v !== version) return null;
    const objeto = { id: 'vitral', nombre: titulo(), partes };
    lote = armarLote({
      objetos: [objeto], copias: Array.from({ length: Math.max(1, d.piezas) }, () => ({ objeto: 'vitral', grupo: 'vitral' })),
      nombresGrupo: { vitral: 'Vitrales' }, cama: estado.config.impresora.cama || { x: 330, y: 320 }, maximo: 0,
    });
    loteVersion = v;
    pintarResumen();
    return lote;
  }

  // ——— Resumen y guía de uso ———
  function pintarResumen() {
    const c = cuentas();
    if (!c) { resumenCaja.replaceChildren(); fichaCaja.replaceChildren(); return; }
    const r = resultado;
    const filas = [
      h('div', {}, h('small', {}, 'Medida'), h('b', {}, `${c.ancho.toFixed(0)} × ${c.alto.toFixed(0)} mm`)),
      h('div', {}, h('small', {}, 'Celdas'), h('b', {}, String(c.celdas))),
      h('div', {}, h('small', {}, 'Resina'), h('b', {}, `${(c.resinaTotal * d.piezas).toFixed(1)} ml`)),
      h('div', {}, h('small', {}, 'Filamento'), h('b', {}, `${Math.ceil((c.gMarco + c.gFondo) * d.piezas)} g`)),
    ];
    if (lote) filas.push(h('div', {}, h('small', {}, 'Placas'), h('b', {}, String(lote.placas.length))));
    resumenCaja.replaceChildren(
      h('div', { class: 'resumen' }, filas),
      h('div', { class: 'resinas' }, h('small', {}, `Resina por color${d.piezas > 1 ? ` (para ${d.piezas} piezas)` : ''}:`),
        h('ul', {}, r.paleta.map((p, i) => (c.resina[i] > 0.005 ? h('li', {},
          h('span', { class: 'resinas__num' }, String(i + 1)), h('span', { class: 'muestra', style: `background:${p.hex}` }),
          h('span', {}, p.hex.toUpperCase()), h('b', {}, `${(c.resina[i] * d.piezas).toFixed(1)} ml`)) : null)))));
    fichaCaja.replaceChildren(h('details', { class: 'ficha' },
      h('summary', {}, 'Cómo hacerlo'),
      h('ol', {},
        h('li', {}, `Imprime el marco en PLA ${rollo(d.rollos.marco)?.color || 'negro'}: capa 0.20 mm, 3 paredes, sin soportes.${d.fondo ? ` El fondo de ${d.fondo} mm va en ${rollo(d.rollos.fondo)?.color || 'transparente'} y el cambio de color cae en una sola capa.` : ''}`),
        d.fondo ? h('li', {}, 'El fondo ya cierra las celdas: no necesitas cinta.')
          : h('li', {}, 'Pega el marco sobre cinta canela ancha o acetato y presiona bien cada línea para que no se escurra la resina.'),
        h('li', {}, 'Descarga la guía e imprímela al 100 % para saber qué número (color) va en cada celda.'),
        h('li', {}, 'Mezcla tu resina con pigmento de cada color y llena cada celda al ras con un gotero o un palillo. Revienta las burbujas con un poco de calor.'),
        h('li', {}, 'Deja curar (la UV, unos minutos con lámpara; la epóxica, 24 h) y despega la cinta.'),
        d.colgar ? h('li', {}, 'Pasa un hilo o una cadenita por el aro de arriba (hoyo de 3.2 mm).') : null),
      h('p', { class: 'nota' }, 'Las imágenes con colores planos y contornos claros (dibujos, logos, ilustraciones) quedan mejor que las fotos.')));
  }

  // ——— Formulario ———
  const cambio = (fn, { redibujar = false, procesar: re = true } = {}) => (v) => {
    fn(v); guardar();
    if (redibujar) pintarFormulario();
    if (re) programar(); else { lote = null; version++; pintarVista(); }
  };
  function chips(opciones, valor, alCambiar) {
    return h('div', { class: 'chips', role: 'radiogroup' }, opciones.map(([v, t]) => h('button', {
      type: 'button', class: `chip-opcion${v === valor ? ' chip-opcion--activa' : ''}`, role: 'radio',
      'aria-checked': v === valor ? 'true' : 'false', onclick: () => alCambiar(v),
    }, t)));
  }

  async function ponerImagen(src, nombre) {
    // Se guarda achicada para no llenar la memoria del navegador.
    const img = await cargarImagen(src);
    const f = Math.min(1, MAX_IMAGEN / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const datos = ctx.getImageData(0, 0, c.width, c.height).data;
    let transparente = false;
    for (let i = 3; i < datos.length; i += 4 * 7) if (datos[i] < 250) { transparente = true; break; }
    d.imagen = transparente ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92);
    d.nombreImagen = nombre;
    imagen = null;
    guardar();
    pintarFormulario();
    programar(0);
  }

  function seccionImagen() {
    const entrada = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const url = URL.createObjectURL(f);
      try { await ponerImagen(url, f.name.replace(/\.[^.]+$/, '')); } catch (err) { aviso(err.message); } finally { URL.revokeObjectURL(url); }
    } });
    const zona = h('div', { class: 'zona-imagen', ondragover: (e) => { e.preventDefault(); zona.classList.add('zona-imagen--encima'); },
      ondragleave: () => zona.classList.remove('zona-imagen--encima'),
      ondrop: async (e) => {
        e.preventDefault(); zona.classList.remove('zona-imagen--encima');
        const f = e.dataTransfer.files?.[0];
        if (!f || !f.type.startsWith('image/')) { aviso('Eso no es una imagen'); return; }
        const url = URL.createObjectURL(f);
        try { await ponerImagen(url, f.name.replace(/\.[^.]+$/, '')); } catch (err) { aviso(err.message); } finally { URL.revokeObjectURL(url); }
      } },
    d.imagen ? h('img', { src: d.imagen, alt: '' }) : icono('imagen'),
    h('div', {},
      h('strong', {}, d.imagen ? d.nombreImagen || 'Tu imagen' : 'Arrastra una imagen aquí'),
      h('small', {}, 'PNG o JPG. Si tiene fondo transparente, ese fondo no se imprime.'),
      h('div', { class: 'botones' },
        boton([icono('subir'), d.imagen ? 'Cambiar imagen' : 'Elegir imagen'], () => entrada.click(), 'boton--acento'),
        boton('Usar el ejemplo', () => { d.lineas = 'dibujo'; ponerImagen(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(EJEMPLO)}`, 'Nochebuena'); }, 'boton--suave'))),
    entrada);
    return seccion('Imagen', 'Quedan mejor los dibujos con colores planos y contornos claros que las fotos.', zona);
  }

  function seccionForma() {
    return seccion('Medida y forma', null,
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Ancho', tipo: 'entero', valor: d.anchoMM, sufijo: h('i', {}, 'mm'), ancho: 'chico', min: 40,
          ayuda: resultado ? `Alto: ${(resultado.caja[3] - resultado.caja[1]).toFixed(0)} mm` : 'De 40 a 300 mm',
          alCambiar: cambio((v) => { d.anchoMM = Math.min(300, Math.max(40, v)); }) }),
        campo({ etiqueta: 'Piezas iguales', tipo: 'entero', valor: d.piezas, min: 1, ancho: 'chico',
          alCambiar: cambio((v) => { d.piezas = Math.min(50, Math.max(1, v)); }, { procesar: false }) })),
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Forma'),
        chips([[false, 'Toda la imagen (rectángulo)'], [true, 'Quitar el fondo (solo la figura)']], d.quitarFondo,
          cambio((v) => { d.quitarFondo = v; }, { redibujar: true }))),
      h('label', { class: 'interruptor' },
        h('input', { type: 'checkbox', checked: d.colgar, onchange: (e) => cambio(() => { d.colgar = e.target.checked; }, { procesar: false })() }),
        'Aro arriba para colgarlo'));
  }

  function seccionColores() {
    const paleta = resultado?.paleta || [];
    const nombresDetalle = Object.fromEntries(Object.entries(DETALLES).map(([id, x]) => [id, x.nombre.toLowerCase()]));
    return seccion('Colores y detalle', 'Menos colores y menos detalle = celdas más grandes y fáciles de llenar.',
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Estilo'),
        chips([['color', 'A colores'], ['mono', 'Un solo color (tonos)']], d.mono ? 'mono' : 'color',
          cambio((v) => { d.mono = v === 'mono' ? (d.monoColor || '#3c44b2') : null; }, { redibujar: true })),
        d.mono ? h('label', { class: 'campo campo--medio' }, h('span', { class: 'campo__etiqueta' }, 'Color de la resina'),
          h('span', { class: 'campo__caja' }, h('input', { type: 'color', value: d.mono, onchange: (e) => cambio(() => { d.mono = e.target.value; d.monoColor = e.target.value; }, { redibujar: true })() }),
            h('span', {}, 'Del más fuerte al más clarito'))) : null,
        d.mono ? h('small', { class: 'campo__ayuda' }, 'Todas las celdas en tonos de un mismo color: el más fuerte lleva más pigmento y los claros, más resina transparente.') : null),
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, d.mono ? 'Tonos' : 'Colores de resina'),
        chips([3, 4, 5, 6, 7, 8, 10, 12].map((n) => [n, String(n)]), d.colores, cambio((v) => { d.colores = v; }, { redibujar: true }))),
      paleta.length ? h('div', { class: 'paleta' }, paleta.map((p, i) => h('span', { class: 'paleta__color', title: p.hex },
        h('span', { class: 'muestra', style: `background:${p.hex}` }), String(i + 1)))) : null,
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Detalle'),
        chips([['auto', 'Automático'], ...Object.entries(DETALLES).map(([id, x]) => [id, x.nombre])], d.detalle,
          cambio((v) => { d.detalle = v; d.detalleAMano = v !== 'auto'; }, { redibujar: true })),
        h('small', { class: 'campo__ayuda' }, d.detalle === 'auto'
          ? `Se ajusta a tu imagen${resultado?.detalle ? `: esta lleva detalle ${nombresDetalle[resultado.detalle]}` : ''}. Donde hay detalle (caras, hojas) la parte en pedacitos; donde es liso, celdas grandes.`
          : 'Donde hay detalle la parte en pedacitos; donde es liso, celdas grandes.')));
  }

  function seccionMarco() {
    const opcionesRollo = estado.filamentos.map((r) => [r.id, `${r.tipo} ${r.color}`]);
    return seccion('Marco', 'Las líneas son las paredes de cada celda.',
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Líneas'),
        chips([['auto', 'Automáticas (entre colores)'], ['dibujo', 'Las negras de mi dibujo']], d.lineas, cambio((v) => { d.lineas = v; }, { redibujar: true })),
        h('small', { class: 'campo__ayuda' }, d.lineas === 'dibujo' ? 'Para dibujos con contorno negro, tipo libro para colorear: cada figura queda en su celda.' : 'Pone una línea donde cambia el color. Lo casi negro (sombras, llantas, cabello) se vuelve parte del marco, como el plomo de un vitral de verdad.')),
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Grosor de línea', tipo: 'milesimas', valor: Math.round(d.linea * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: 'De 1.2 a 4 mm', min: 1200,
          alCambiar: cambio((v) => { d.linea = Math.min(4, Math.max(1.2, v / 1000)); }) }),
        campo({ etiqueta: 'Alto de las paredes', tipo: 'milesimas', valor: Math.round(d.alto * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: 'Lo hondo de la resina', min: 1600,
          alCambiar: cambio((v) => { d.alto = Math.min(6, Math.max(1.6, Math.round(v / 200) / 5)); }, { procesar: false }) })),
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Fondo'),
        chips([[0, 'Sin fondo (sobre cinta)'], [0.6, 'Fondo transparente 0.6 mm']], d.fondo, cambio((v) => { d.fondo = v; }, { redibujar: true, procesar: false }))),
      h('div', { class: 'filas' },
        selector({ etiqueta: 'Rollo del marco', valor: d.rollos.marco, opciones: opcionesRollo, ancho: 'medio',
          alCambiar: cambio((v) => { d.rollos.marco = v; }, { procesar: false }) }),
        d.fondo ? selector({ etiqueta: 'Rollo del fondo', valor: d.rollos.fondo, opciones: opcionesRollo, ancho: 'medio', ayuda: 'PLA transparente',
          alCambiar: cambio((v) => { d.rollos.fondo = v; }, { procesar: false }) }) : null));
  }

  function pintarFormulario() {
    sinPerderFoco(formulario, () => formulario.replaceChildren(seccionImagen(), seccionForma(), seccionColores(), seccionMarco()));
  }

  // ——— Descargas y cotizar ———
  const titulo = () => `Vitral ${d.nombreImagen || ''}`.trim() + (d.piezas > 1 ? ` (${d.piezas})` : '');
  function descargar(bytes, nombre, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    a.download = nombre.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function conLote(fn) {
    try {
      const l = await generarLote();
      if (!l) return;
      await fn(l);
    } catch (e) {
      if (e.cancelado) return;
      console.error(e, e.log);
      ponerEstado([icono('alerta'), e.message], 'error');
      aviso(e.message);
    }
  }
  const descargar3MF = () => conLote(async (l) => {
    ponerEstado([h('span', { class: 'girando' }), 'Armando el 3MF…']);
    descargar(await l.crear3MF(titulo()), `${titulo()}.3mf`, 'model/3mf');
    ponerEstado(`3MF listo: ${l.placas.length} placa${l.placas.length === 1 ? '' : 's'}`);
    aviso('3MF descargado');
  });
  const descargarSTL = () => conLote(async (l) => {
    const archivos = l.proyecto.objetos[0].partes.map((p) => ({ nombre: `${titulo()} - ${p.nombre}.stl`.replace(/[\\/:*?"<>|]/g, '-'), datos: escribirSTL(p.malla, p.nombre) }));
    if (archivos.length === 1) descargar(archivos[0].datos, archivos[0].nombre, 'model/stl');
    else descargar(await crearZip(archivos), `${titulo()} (STL).zip`, 'application/zip');
    aviso('STL descargado');
  });
  function descargarGuia() {
    if (!resultado) { aviso('Primero sube una imagen'); return; }
    const c = cuentas();
    const items = resultado.paleta.map((p, i) => ({ numero: i + 1, hex: p.hex, ml: c.resina[i] })).filter((it) => it.ml > 0.005);
    const svg = svgVitral(resultado, { guia: true, leyenda: items });
    const leyenda = items.map((it) => `${it.numero}: ${it.hex.toUpperCase()} · ${it.ml.toFixed(1)} ml`).join('   ');
    const doc = svg.replace('</svg>', `<title>${titulo().replace(/[<&>]/g, '')} — ${leyenda}</title></svg>`);
    descargar(new TextEncoder().encode(doc), `${titulo()} - guía.svg`, 'image/svg+xml');
    aviso('Guía descargada: imprímela al 100 %');
  }
  const mandarACotizar = () => conLote(async (l) => {
    const gramos = l.gramos.filter((g) => g.rollo);
    const total = gramos.reduce((s, g) => s + g.gramos, 0);
    const entrada = {
      filamentos: gramos.map((g) => ({ filamentoId: g.rollo.id, gramos: Math.ceil(g.gramos) })),
      minutosImpresion: Math.ceil((total / GRAMOS_POR_HORA) * 60),
      minutosManual: 15 * Math.max(1, d.piezas),
      piezas: Math.max(1, d.piezas),
      extras: [{ nombre: `Resina (${(cuentas().resinaTotal * d.piezas).toFixed(0)} ml)`, cantidad: 1, costoC: 0 }],
      usarComision: false,
    };
    try { cotizar(entrada, estado.config, estado.filamentos); } catch (e) { aviso(e.message); return; }
    if (estado.borrador?.sinGuardar && !(await confirmar('La calculadora tiene una cotización sin guardar. ¿Reemplazarla con este vitral?', 'Reemplazar'))) return;
    estado.borrador = { id: null, nombre: titulo(), ...entrada, origen: { generador: 'vitral' }, sinGuardar: true };
    guardar();
    aviso(`Tiempo estimado ${horasMinutos(entrada.minutosImpresion)}. Pon el costo de la resina en Extras.`);
    ir('calculadora');
  });

  // ——— Armar la pantalla ———
  pintarFormulario();
  pintarSegmento();
  cont.append(
    h('h1', { class: 'titulo-herr' }, 'Marcos de vitral'),
    h('p', { class: 'subtitulo' }, 'Sube una imagen: la app la simplifica a pocos colores, arma el marco en 3D y te da la guía de qué resina va en cada celda.'),
    h('div', { class: 'generador' },
      formulario,
      h('aside', { class: 'tarjeta gen-panel' },
        segmento, vistaCaja, visorCaja, estadoCaja, resumenCaja,
        h('div', { class: 'botones botones--panel' },
          boton([icono('descargar'), 'Descargar 3MF'], descargar3MF, 'boton--acento boton--ancho'),
          boton([icono('texto'), 'Guía para imprimir'], descargarGuia, 'boton--suave'),
          boton('STL', descargarSTL, 'boton--suave'),
          boton([icono('calculadora'), 'Cotizar'], mandarACotizar, 'boton--suave')),
        fichaCaja)));
  pintarVista();
  if (d.imagen) programar(0);
  const observador = new MutationObserver(() => {
    if (!cont.isConnected) { observador.disconnect(); clearTimeout(temporizador); cancelarTodo(); visor?.destruir(); }
  });
  observador.observe(document.getElementById('principal') || document.body, { childList: true });
}
