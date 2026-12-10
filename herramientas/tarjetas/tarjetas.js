// Tarjetas y etiquetas: la pluma escribe el nombre y el diseño, la cuchilla corta el contorno.
// Lista de nombres → hojas en SVG listas para Bambu Suite (un color por proceso).
import { h, campo, boton, seccion, aviso } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { crearZip } from '../../nucleo/zip-escritor.js';
import { cargarTrazos, fuentesTrazo, nombreFuenteTrazo, escribir, aCamino } from '../../nucleo/trazo.js';
import { crearEditor } from '../esferas/editor-plana.js';
import { MOTIVOS } from '../esferas/plantillas.js';
import {
  FORMATOS, SILUETAS, HOJAS, HERRAMIENTAS, PLANTILLAS_TARJETA, PLUMA_MM, DIBUJOS_TARJETA,
  medidas, caminosContorno, marcoDe, geometriaElemento, construirTarjeta, acomodarHoja, repartir, svgHoja,
  procesosUsados, aplicarPlantillaTarjeta, contorno, reservaHoyo,
} from './tarjeta.js';

const PAPELES = [['#fbf8f1', 'Blanco'], ['#efe6d3', 'Marfil'], ['#dcc5a1', 'Kraft'], ['#b3261e', 'Rojo'], ['#1f5c3a', 'Verde'], ['#16233f', 'Azul noche']];
const TINTAS = [['#1d1d1b', 'Negra'], ['#b8913a', 'Dorada'], ['#a9adb2', 'Plateada'], ['#ffffff', 'Blanca'], ['#b3261e', 'Roja'], ['#1f6f3d', 'Verde']];
const MOTIVOS_TARJETA = MOTIVOS.filter((m) => DIBUJOS_TARJETA.includes(m.id) && m.id !== 'nevada');

function porDefecto() {
  return {
    ancho: 50, alto: 90, silueta: 'etiqueta', hoyo: true, cortar: true, fuente: 'allure',
    nombres: 'Sofía\nMateo\nValentina', copias: 1, previa: 0,
    hoja: 'carta', hojaAncho: 216, hojaAlto: 279, margen: 10, separacion: 4,
    papel: '#fbf8f1', tinta: '#1d1d1b', tinta2: '#1f6f3d',
    plantilla: 'para', elementos: null, misDisenos: [],
  };
}
const nuevoId = () => `t${Math.random().toString(36).slice(2, 9)}`;
const NS = 'http://www.w3.org/2000/svg';

// Un texto escrito con letras de un trazo, como SVG chiquito (para elegir la letra).
function muestraTrazo(texto, fuente, color = 'currentColor') {
  const r = escribir(texto, fuente, { interlinea: 1.05 });
  const [x0, y0, x1, y1] = r.caja;
  const pad = 0.12;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${x0 - pad} ${y0 - pad} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}`);
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', aCamino(r.lineas, 3));
  p.setAttribute('fill', 'none'); p.setAttribute('stroke', color);
  p.setAttribute('stroke-width', '0.045'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
  svg.append(p);
  return svg;
}

export function montar(cont, { estado, guardar }) {
  estado.tarjetas = { ...porDefecto(), ...(estado.tarjetas || {}) };
  const d = estado.tarjetas;
  if (!Array.isArray(d.misDisenos)) d.misDisenos = [];

  const formulario = h('div', { class: 'gen-form' });
  const vistaCaja = h('div', { class: 'hoja-vista' });
  const estadoCaja = h('div', { class: 'visor__estado' });
  const resumenCaja = h('div');
  const fichaCaja = h('div');
  let hojaVista = 0;
  let hojaAbierta = false; // "Hoja y separación" sigue abierta aunque se vuelva a pintar el formulario
  let resultado = null;   // { tarjetas, acomodo, hojas, avisos }
  let temporizador = null;

  // ——— Medidas y nombres ———
  const med = () => medidas(d);
  const k = () => Math.min(med().w, med().h) / 100;
  const nombres = () => d.nombres.split('\n').map((s) => s.trim()).filter(Boolean);
  const nombrePrevia = () => { const n = nombres(); return n[Math.min(d.previa, n.length - 1)] ?? ''; };
  const lista = () => nombres().flatMap((n) => Array.from({ length: Math.max(1, d.copias || 1) }, () => n));
  const unidades = () => ({ Wu: med().w / k(), Hu: med().h / k(), redonda: d.silueta === 'circulo' });
  function aplicar(p) {
    const { Wu, Hu, redonda } = unidades();
    return aplicarPlantillaTarjeta(p, Wu, Hu, redonda, reservaHoyo(d));
  }
  if (!Array.isArray(d.elementos)) {
    const p = PLANTILLAS_TARJETA.find((x) => x.id === d.plantilla) || PLANTILLAS_TARJETA[0];
    d.elementos = aplicar(p).elementos.map((e) => ({ ...e, id: nuevoId() }));
  }

  // ——— Cómo se ve cada herramienta en la vista previa ———
  const colorDe = (id) => ({ pluma: d.tinta, pluma2: d.tinta2, relleno: d.tinta, corte: '#d1342f' }[id] || d.tinta);
  function trazos(dib, color, e, s) {
    if (!e) {
      return [s('path', { d: dib.trazos.join(''), fill: d.papel, 'fill-rule': 'evenodd', stroke: '#b9b1a3', 'stroke-width': 0.35 })];
    }
    const esc = e.tipo === 'borde' ? 1 : (e.escala || 1) * k();
    const ancho = PLUMA_MM / esc;
    const nodos = [];
    if (e.tipo !== 'borde' && dib.caja) {
      const [x, y, w, hh] = dib.caja;
      nodos.push(s('rect', { x: x - 1, y: y - 1, width: w + 2, height: hh + 2, fill: 'transparent', stroke: 'none' }));
    }
    const herramienta = e.color;
    const cerrado = dib.cerrado;
    // El estilo va en línea porque el editor de esferas pone un trazo invisible a sus piezas.
    const estilo = (st) => Object.entries({ 'vector-effect': 'none', 'pointer-events': 'visiblePainted', ...st }).map(([a, v]) => `${a}:${v}`).join(';');
    for (const t of dib.trazos) {
      if (herramienta === 'relleno' && cerrado) nodos.push(s('path', { d: t, 'fill-rule': 'evenodd', style: estilo({ fill: color, stroke: 'none' }) }));
      else if (herramienta === 'corte') nodos.push(s('path', { d: t, style: estilo({ fill: 'none', stroke: color, 'stroke-width': 0.4 / esc, 'stroke-dasharray': `${1.6 / esc} ${1 / esc}` }) }));
      else nodos.push(s('path', { d: t, style: estilo({ fill: 'none', stroke: color, 'stroke-width': ancho, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }) }));
    }
    return nodos;
  }
  // Lo que pide el editor: contorno, marco y cada elemento (sin moverlo).
  async function dibujo(parte, extra = {}) {
    await cargarTrazos();
    const t = { ...d, silueta: extra.silueta || d.silueta };
    if (parte === 'base2d') {
      const forma = contorno(t);
      const xs = forma.map((p) => p[0]), ys = forma.map((p) => p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys);
      return { caja: [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0], trazos: caminosContorno(t) };
    }
    if (parte === 'borde2d') return { caja: null, trazos: [aCamino(marcoDe(t))], cerrado: false };
    const g = geometriaElemento(extra.elemento, { nombre: nombrePrevia() || 'Sofía', fuente: d.fuente });
    return { caja: g.caja, trazos: g.lineas.length ? [aCamino(g.lineas, 2, false)] : [], cerrado: g.cerrado };
  }

  // ——— Elegir letra ———
  function elegirLetra({ actual, muestra, conDelNombre = false }) {
    return new Promise((resolver) => {
      let elegido = null;
      const opcion = (id, titulo, subtitulo) => h('button', {
        type: 'button', class: `tipo tipo--letra${id === actual ? ' tipo--activa' : ''}`,
        onclick: () => { elegido = id; dlg.close(); },
      }, h('span', { class: 'letra-trazo' }, muestraTrazo(muestra || 'Sofía', id || d.fuente)), h('small', {}, titulo, subtitulo ? h('i', {}, ` · ${subtitulo}`) : null));
      const dlg = h('dialog', { class: 'dialogo dialogo--tipos' },
        h('header', { class: 'dialogo__cabeza' }, h('h2', {}, 'Letra para la pluma'),
          h('p', {}, 'Letras de un solo trazo: la pluma escribe cada letra como a mano, sin contorno.')),
        h('div', { class: 'tipos__lista' },
          conDelNombre ? opcion('', 'La del nombre') : null,
          fuentesTrazo().map((f) => opcion(f.id, f.nombre, f.estilo))),
        h('div', { class: 'dialogo__botones' }, boton('Cerrar', () => dlg.close(), 'boton--suave')));
      dlg.addEventListener('close', () => { dlg.remove(); resolver(elegido); });
      document.body.append(dlg);
      dlg.showModal();
    });
  }

  // ——— Editor (el mismo de las esferas planas) ———
  const plana = {
    get diametro() { return Math.min(med().w, med().h); },
    get silueta() { return d.silueta; }, set silueta(v) { d.silueta = v; },
    get elementos() { return d.elementos; }, set elementos(v) { d.elementos = v; },
    get plantilla() { return d.plantilla; }, set plantilla(v) { d.plantilla = v; },
  };
  const editor = crearEditor({
    plana: () => plana,
    fondo: () => d.papel,
    ponerFondo: (v) => { d.papel = v; },
    opcionesFondo: () => [...PAPELES.map(([v, t]) => [v, `Papel ${t.toLowerCase()}`]), ...(PAPELES.some(([v]) => v === d.papel) ? [] : [[d.papel, 'Otro papel']])],
    colorFondo: (v) => v,
    rollos: () => HERRAMIENTAS,
    colorDe,
    nombreRollo: (t) => t.nombre,
    colorNuevo: () => 'pluma',
    dibujo,
    trazos,
    siluetas: SILUETAS,
    motivos: MOTIVOS_TARJETA,
    plantillas: PLANTILLAS_TARJETA,
    aplicarPlantilla: (p) => aplicar(p),
    nuevoNombre: () => ({ escala: 1, dato: [80, 24] }),
    nombreBorde: 'Marco',
    palabra: 'tarjeta',
    nota: (elementos) => {
      const usa = new Set(elementos.map((e) => e.color));
      const notas = [];
      if (usa.has('pluma2')) notas.push('Pluma 2 sale en otro color del archivo: en Bambu Suite asígnale su propio proceso y cambia la pluma cuando te lo pida (o hazlo en dos pasadas).');
      if (usa.has('relleno')) notas.push('El relleno lo hace la pluma rayando por dentro; tarda más que una línea.');
      if (usa.has('corte')) notas.push('Los calados los corta la cuchilla: deja al menos 3 mm entre un calado y la orilla.');
      return notas.length ? h('p', { class: 'nota' }, notas.join(' ')) : null;
    },
    alCambiar: () => { guardar(); programar(); },
    misDisenos: () => d.misDisenos,
    guardarDiseno: (nombre, foto) => { d.misDisenos.push({ id: `d${Date.now().toString(36)}`, nombre, ...foto }); guardar(); },
    borrarDiseno: (id) => { d.misDisenos = d.misDisenos.filter((x) => x.id !== id); guardar(); },
    elegirFuenteTexto: (e) => elegirLetra({ actual: e.fuente || '', muestra: (e.dato?.[0] || 'Feliz Navidad').replace(/\{nombre\}/gi, nombrePrevia() || 'Sofía'), conDelNombre: true }),
    nombreFuente: (id) => nombreFuenteTrazo(id),
  });

  // ——— Formulario ———
  const cambio = (fn, { redibujar = false } = {}) => (v) => {
    fn(v); guardar();
    if (redibujar) pintarFormulario();
    programar();
  };
  function chips(opciones, valor, alCambiar) {
    return h('div', { class: 'chips', role: 'radiogroup' }, opciones.map(([v, t]) => h('button', {
      type: 'button', class: `chip-opcion${v === valor ? ' chip-opcion--activa' : ''}`, role: 'radio',
      'aria-checked': v === valor ? 'true' : 'false', onclick: () => alCambiar(v),
    }, t)));
  }
  function colores(opciones, valor, alCambiar, etiqueta) {
    return h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, etiqueta),
      h('div', { class: 'chips' }, opciones.map(([v, t]) => h('button', {
        type: 'button', title: t, 'aria-label': t, class: `color-chip${v === valor ? ' color-chip--activo' : ''}`,
        style: `--c:${v}`, onclick: () => alCambiar(v),
      }, h('span', {}), t))));
  }

  // Un campo de medida no vuelve a pintar el formulario (si no, se pierde lo que vas escribiendo):
  // solo el editor y la vista previa.
  const medida = (clave, maximo) => (v) => {
    if (v < 25 || v > maximo) return;
    d[clave] = v; guardar();
    editor.pintar(); programar();
  };
  function seccionFormato() {
    const activo = d.formatoOtro ? 'otra' : (FORMATOS.find((f) => f.ancho === d.ancho && f.alto === d.alto)?.id || 'otra');
    return seccion('Formato', null,
      h('div', { class: 'grupo' },
        chips([...FORMATOS.map((f) => [f.id, f.nombre]), ['otra', 'Otra medida']], activo, cambio((v) => {
          const f = FORMATOS.find((x) => x.id === v);
          if (f) Object.assign(d, { ancho: f.ancho, alto: f.alto, silueta: f.silueta, hoyo: f.hoyo, formatoOtro: false });
          else {
            if (activo !== 'otra') Object.assign(d, { ancho: 60, alto: 100 });
            d.formatoOtro = true;
          }
        }, { redibujar: true }))),
      activo === 'otra' ? h('div', { class: 'filas' },
        campo({ etiqueta: 'Ancho', tipo: 'entero', valor: d.ancho, sufijo: h('i', {}, 'mm'), ancho: 'chico', min: 25, ayuda: 'De 25 a 196 mm',
          alCambiar: medida('ancho', 196) }),
        campo({ etiqueta: 'Alto', tipo: 'entero', valor: d.alto, sufijo: h('i', {}, 'mm'), ancho: 'chico', min: 25, ayuda: 'De 25 a 259 mm',
          alCambiar: medida('alto', 259) })) : null,
      h('div', { class: 'filas filas--centro' },
        h('label', { class: 'interruptor' },
          h('input', { type: 'checkbox', checked: d.hoyo, onchange: (e) => cambio(() => { d.hoyo = e.target.checked; }, { redibujar: true })() }),
          'Hoyito para el listón'),
        h('label', { class: 'interruptor' },
          h('input', { type: 'checkbox', checked: d.cortar, onchange: (e) => cambio(() => { d.cortar = e.target.checked; })() }),
          'Cortar el contorno con la cuchilla')));
  }

  function seccionDiseno() {
    const sec = seccion('Diseño', 'Toca cualquier cosa para moverla, hacerla más grande o girarla. En Color eliges si la hace la pluma o la cuchilla.', ...editor.nodos);
    sec.classList.add('editor', 'editor--tarjeta');
    requestAnimationFrame(() => editor.pintar());
    return sec;
  }

  function seccionLetra() {
    return seccion('Letra del nombre', 'Letras de un solo trazo, para que la pluma las escriba como a mano.', h('div', { class: 'filas filas--centro' },
      h('div', { class: 'campo campo--grande' }, h('span', { class: 'campo__etiqueta' }, 'Letra'),
      h('button', { type: 'button', class: 'tipo-boton', onclick: async () => {
        const id = await elegirLetra({ actual: d.fuente, muestra: nombrePrevia() || 'Sofía' });
        if (id) cambio(() => { d.fuente = id; }, { redibujar: true })();
      } },
      h('span', { class: 'tipo-boton__muestra letra-trazo' }, muestraTrazo((nombrePrevia() || 'Sofía').replace(/\//g, ' '), d.fuente)),
      h('span', { class: 'tipo-boton__nombre' }, nombreFuenteTrazo(d.fuente), icono('texto'))))));
  }

  function seccionNombres() {
    const area = h('textarea', {
      class: 'lista-nombres', rows: Math.min(10, Math.max(4, nombres().length + 1)), spellcheck: 'false',
      placeholder: 'Un nombre por renglón', oninput: (e) => {
        d.nombres = e.target.value; guardar();
        pintarFichas(); editor.refrescar(); programar();
      },
    }, d.nombres);
    const fichas = h('div', { class: 'chips chips--nombres' });
    function pintarFichas() {
      const n = nombres();
      if (d.previa >= n.length) d.previa = 0;
      fichas.replaceChildren(
        h('span', { class: 'chips__titulo' }, n.length ? `${n.length} nombre${n.length === 1 ? '' : 's'} · ver:` : 'Escribe al menos un nombre'),
        ...n.map((nom, i) => h('button', {
          type: 'button', class: `chip-opcion chip-opcion--chica${i === d.previa ? ' chip-opcion--activa' : ''}`,
          onclick: () => { d.previa = i; guardar(); pintarFichas(); editor.refrescar(); },
        }, nom.replace(/\//g, ' '))));
    }
    pintarFichas();
    return seccion('Nombres', 'Un nombre por renglón: sale una tarjeta por cada uno. Usa / para partirlo en dos renglones (Familia/Pérez). En un texto, escribe {nombre} para que ahí vaya el nombre.',
      area, fichas,
      h('div', { class: 'filas' }, campo({ etiqueta: 'Tarjetas de cada nombre', tipo: 'entero', valor: d.copias, min: 1, ancho: 'medio',
        alCambiar: cambio((v) => { d.copias = Math.min(20, Math.max(1, v)); }) })));
  }

  function seccionTinta() {
    return seccion('Papel y tinta', 'Solo para la vista previa: así ves cómo queda con tu cartulina y tus plumas.',
      colores(PAPELES, d.papel, cambio((v) => { d.papel = v; }, { redibujar: true }), 'Papel'),
      colores(TINTAS, d.tinta, cambio((v) => { d.tinta = v; }, { redibujar: true }), 'Pluma'),
      colores(TINTAS, d.tinta2, cambio((v) => { d.tinta2 = v; }, { redibujar: true }), 'Pluma 2'));
  }

  function seccionHoja() {
    const activa = d.hojaOtra ? 'otra' : (HOJAS.find((x) => x.ancho === d.hojaAncho && x.alto === d.hojaAlto)?.id || 'otra');
    return h('details', { class: 'tarjeta seccion avanzado', open: hojaAbierta, ontoggle: (e) => { hojaAbierta = e.target.open; } },
      h('summary', {}, 'Hoja y separación'),
      h('div', { class: 'grupo' }, chips([...HOJAS.map((x) => [x.id, `${x.nombre} (${x.ancho} × ${x.alto})`]), ['otra', 'Otra']], activa, cambio((v) => {
        const x = HOJAS.find((y) => y.id === v);
        if (x) { d.hojaAncho = x.ancho; d.hojaAlto = x.alto; d.hojaOtra = false; } else d.hojaOtra = true;
      }, { redibujar: true }))),
      h('div', { class: 'filas' },
        activa === 'otra' ? campo({ etiqueta: 'Ancho de hoja', tipo: 'entero', valor: d.hojaAncho, sufijo: h('i', {}, 'mm'), ancho: 'chico',
          alCambiar: cambio((v) => { if (v >= 80 && v <= 330) d.hojaAncho = v; }) }) : null,
        activa === 'otra' ? campo({ etiqueta: 'Alto de hoja', tipo: 'entero', valor: d.hojaAlto, sufijo: h('i', {}, 'mm'), ancho: 'chico',
          alCambiar: cambio((v) => { if (v >= 80 && v <= 320) d.hojaAlto = v; }) }) : null,
        campo({ etiqueta: 'Margen de la hoja', tipo: 'entero', valor: d.margen, sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: 'Lo que no se usa en la orilla',
          alCambiar: cambio((v) => { d.margen = Math.min(40, Math.max(3, v)); }) }),
        campo({ etiqueta: 'Entre tarjetas', tipo: 'entero', valor: d.separacion, sufijo: h('i', {}, 'mm'), ancho: 'chico',
          alCambiar: cambio((v) => { d.separacion = Math.min(30, Math.max(2, v)); }) })));
  }

  function pintarFormulario() {
    formulario.replaceChildren(seccionFormato(), seccionDiseno(), seccionLetra(), seccionNombres(), seccionTinta(), seccionHoja());
  }

  // ——— Hojas ———
  function construir() {
    const t = { ...d };
    const tarjetas = lista().map((n) => construirTarjeta(t, n));
    const { w, h: alto } = med();
    const acomodo = acomodarHoja({ ancho: w, alto, hojaAncho: d.hojaAncho, hojaAlto: d.hojaAlto, margen: d.margen, separacion: d.separacion });
    const hojas = repartir(tarjetas, acomodo);
    const avisos = [...new Set(tarjetas.flatMap((x) => x.avisos))];
    return { tarjetas, acomodo, hojas, avisos };
  }
  function programar(espera = 250) {
    clearTimeout(temporizador);
    resultado = null;
    temporizador = setTimeout(pintarVista, espera);
  }
  const hojaActual = () => ({ ancho: d.hojaAncho, alto: d.hojaAlto });
  function ponerEstado(nodos, tipo = '') {
    estadoCaja.className = `visor__estado${tipo ? ' visor__estado--' + tipo : ''}`;
    estadoCaja.replaceChildren(...(Array.isArray(nodos) ? nodos : [nodos]).filter(Boolean));
  }
  async function pintarVista() {
    try {
      await cargarTrazos();
      resultado = construir();
      const { hojas, acomodo, avisos } = resultado;
      if (!acomodo.porHoja) {
        vistaCaja.replaceChildren();
        ponerEstado([icono('alerta'), 'La tarjeta no cabe en la hoja: hazla más chica o usa una hoja más grande.'], 'error');
        pintarResumen();
        return;
      }
      if (!hojas.length) {
        vistaCaja.replaceChildren();
        ponerEstado('Escribe al menos un nombre.');
        pintarResumen();
        return;
      }
      if (hojaVista >= hojas.length) hojaVista = 0;
      // El SVG lo armamos nosotros (solo caminos y números), así que se puede insertar tal cual.
      vistaCaja.innerHTML = svgHoja(hojaActual(), hojas[hojaVista], { vista: true, papel: d.papel, tinta: d.tinta, tinta2: d.tinta2 }).replace(/<\?xml[^>]*>\s*/, '');
      ponerEstado([
        hojas.length > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', title: 'Hoja anterior',
          onclick: () => { hojaVista = (hojaVista + hojas.length - 1) % hojas.length; pintarVista(); } }, '‹') : null,
        avisos.length ? icono('alerta') : null,
        avisos.length ? `${avisos.slice(0, 3).join(' ')}${avisos.length > 3 ? ` (y ${avisos.length - 3} avisos más)` : ''}${hojas.length > 1 ? ` (hoja ${hojaVista + 1} de ${hojas.length})` : ''}` : `Hoja ${hojaVista + 1} de ${hojas.length} · ${hojas[hojaVista].length} tarjeta${hojas[hojaVista].length === 1 ? '' : 's'}${acomodo.girar ? ' (giradas para que quepan más)' : ''}`,
        hojas.length > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', title: 'Hoja siguiente',
          onclick: () => { hojaVista = (hojaVista + 1) % hojas.length; pintarVista(); } }, '›') : null,
      ], avisos.length ? 'aviso' : '');
      pintarResumen();
    } catch (e) {
      console.error(e);
      ponerEstado([icono('alerta'), `No se pudo dibujar: ${e.message}`], 'error');
    }
  }

  function pintarResumen() {
    const r = resultado;
    const filas = [h('div', {}, h('small', {}, 'Tarjetas'), h('b', {}, String(lista().length)))];
    if (r && r.acomodo.porHoja) {
      filas.push(h('div', {}, h('small', {}, 'Por hoja'), h('b', {}, String(r.acomodo.porHoja))));
      filas.push(h('div', {}, h('small', {}, 'Hojas'), h('b', {}, String(r.hojas.length))));
    }
    resumenCaja.replaceChildren(h('div', { class: 'resumen' }, filas));
    pintarFicha();
  }

  function pintarFicha() {
    const procesos = resultado ? procesosUsados(resultado.tarjetas) : [];
    const nombresColor = { pluma: 'negro', pluma2: 'verde', relleno: 'azul', corte: 'rojo' };
    const queHace = { pluma: 'Pluma: dibujo de línea', pluma2: 'Pluma (la segunda): dibujo de línea', relleno: 'Pluma: dibujo con relleno', corte: 'Cuchilla: corte' };
    fichaCaja.replaceChildren(h('details', { class: 'ficha' },
      h('summary', {}, 'Cómo hacerlas en Bambu Suite'),
      h('ol', {},
        h('li', {}, `Pega la cartulina en el tapete LightGrip (el StrongGrip es para cartulina gruesa). La hoja del archivo mide ${d.hojaAncho} × ${d.hojaAlto} mm.`),
        h('li', {}, 'En Bambu Suite importa el SVG y acomódalo sobre tu hoja. Las letras ya vienen en curvas de un solo trazo: no hay que convertir texto.'),
        h('li', {}, 'Asigna un proceso a cada color del archivo:'),
        h('ul', { class: 'ficha__filamentos' }, (procesos.length ? procesos : HERRAMIENTAS.filter((x) => ['pluma', 'corte'].includes(x.id))).map((p) => h('li', {},
          h('span', { class: 'muestra', style: `background:${p.svg}` }), `${nombresColor[p.id]} → ${queHace[p.id]}`))),
        h('li', {}, 'Si te deja elegir el orden: primero la pluma y al final el corte, para que el papel no se mueva antes de escribir.'),
        h('li', {}, 'La primera vez haz una hoja de prueba en papel normal para revisar la presión de la pluma y la profundidad de la cuchilla.')),
      resultado && resultado.hojas.length > 1 ? h('p', { class: 'nota' }, `Son ${resultado.hojas.length} hojas: se descargan en un .zip, un SVG por hoja.`) : null));
  }

  // ——— Descargar ———
  function descargar(bytes, nombre, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    a.download = nombre.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const titulo = () => {
    const n = nombres();
    const tipo = d.silueta === 'etiqueta' || d.hoyo ? 'Etiquetas' : 'Tarjetas';
    return n.length === 1 ? `${tipo.slice(0, -1)} ${n[0].replace(/\//g, ' ')}` : `${tipo} (${n.length} nombres)`;
  };
  async function descargarSVG() {
    try {
      await cargarTrazos();
      const r = resultado || construir();
      if (!r.acomodo.porHoja) { aviso('La tarjeta no cabe en la hoja'); return; }
      if (!r.hojas.length) { aviso('Escribe al menos un nombre'); return; }
      const archivos = r.hojas.map((lugares, i) => ({
        nombre: r.hojas.length === 1 ? `${titulo()}.svg` : `${titulo()} - hoja ${i + 1}.svg`,
        datos: new TextEncoder().encode(svgHoja(hojaActual(), lugares, { titulo: `${titulo()} · hoja ${i + 1}` })),
      }));
      if (archivos.length === 1) descargar(archivos[0].datos, archivos[0].nombre, 'image/svg+xml');
      else descargar(await crearZip(archivos.map((a) => ({ ...a, nombre: a.nombre.replace(/[\\/:*?"<>|]/g, '-') }))), `${titulo()} (SVG).zip`, 'application/zip');
      aviso(archivos.length === 1 ? 'SVG descargado' : `${archivos.length} hojas descargadas en un .zip`);
    } catch (e) {
      console.error(e);
      aviso(`No se pudo armar el archivo: ${e.message}`);
    }
  }

  // ——— Armar la pantalla ———
  cont.append(
    h('h1', { class: 'titulo-herr' }, 'Tarjetas y etiquetas'),
    h('p', { class: 'subtitulo' }, 'La pluma escribe el nombre y el dibujo; la cuchilla corta el contorno. Escribe los nombres y descarga las hojas para Bambu Suite.'),
    h('div', { class: 'generador' },
      formulario,
      h('aside', { class: 'tarjeta gen-panel' },
        vistaCaja,
        estadoCaja,
        resumenCaja,
        h('div', { class: 'botones botones--panel' },
          boton([icono('descargar'), 'Descargar SVG'], descargarSVG, 'boton--acento boton--ancho')),
        fichaCaja)));
  ponerEstado([h('span', { class: 'girando' }), 'Cargando las letras de la pluma…']);
  cargarTrazos().then(() => { pintarFormulario(); pintarVista(); }).catch((e) => {
    ponerEstado([icono('alerta'), e.message], 'error');
  });
  const observador = new MutationObserver(() => {
    if (!cont.isConnected) { observador.disconnect(); clearTimeout(temporizador); }
  });
  observador.observe(document.getElementById('principal') || document.body, { childList: true });
}
