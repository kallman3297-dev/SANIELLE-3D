// Editor de esferas planas: mover, escalar, girar y pintar cada elemento, como capas.
// Lo que se ve sale del mismo motor que el 3MF (OpenSCAD dibuja cada elemento en SVG).
import { h, boton, aviso, confirmar, selector } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { MOTIVOS, PLANTILLAS, nombreMotivo, aplicarPlantilla, nuevoIdElemento } from './plantillas.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (etiqueta, attrs = {}, ...hijos) => {
  const el = document.createElementNS(NS, etiqueta);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const c of hijos.flat()) if (c) el.append(c);
  return el;
};
const r2 = (x) => Math.round(x * 100) / 100;

// Campo que aplica el cambio al salir o con Enter (así no se pierde el cursor mientras escribes).
function campoConfirmar({ etiqueta, valor, sufijo, ancho = 'mini', alConfirmar, numero = true }) {
  const input = h('input', {
    type: 'text', value: valor, inputmode: numero ? 'decimal' : null, autocomplete: 'off', spellcheck: 'false',
    onchange: (ev) => alConfirmar(ev.target.value),
    onkeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); },
    onfocus: (ev) => ev.target.select(),
  });
  return h('label', { class: `campo campo--${ancho}` },
    h('span', { class: 'campo__etiqueta' }, etiqueta),
    h('span', { class: 'campo__caja' }, input, sufijo ? h('i', {}, sufijo) : null));
}
const copia = (x) => JSON.parse(JSON.stringify(x));

export const etiquetaElemento = (e) => (e.tipo === 'borde' ? 'Borde y corona'
  : e.tipo === 'nombre' ? 'Nombre'
    : e.tipo === 'texto' ? `Texto: ${e.dato[0]}` : nombreMotivo(e.dato));

/**
 * opciones = {
 *   plana: () => d.plana  { diametro, silueta, elementos }
 *   fondo: () => id del rollo del fondo, ponerFondo(id)
 *   rollos: () => estado.filamentos, colorDe(id), nombreRollo(f)
 *   colorNuevo: () => id del rollo para elementos nuevos
 *   dibujo(parte, extra) → Promise<{ caja, trazos }>   (SVG de OpenSCAD ya leído)
 *   alCambiar()          → guardar y actualizar la vista 3D
 *   misDisenos: () => [], guardarDiseno(nombre), borrarDiseno(id)
 *   elegirFuenteTexto(elemento) → Promise<id|null>, nombreFuente(id)
 *   Opcionales (para usarlo en otras herramientas, como Tarjetas):
 *   siluetas [[id, texto]], trazos(dibujo, color, elemento|null) → nodos SVG, motivos, plantillas,
 *   aplicarPlantilla(p, color), nuevoNombre() → { escala, dato }, nombreBorde, palabra ('esfera'),
 *   opcionesFondo() → [[id, texto]], colorFondo(id), nota(elementos, fondo) → nodo|null,
 *   medidas() → { diametro, ancho, alto } y ponerMedidas(m): así deshacer y "Tus diseños" también
 *   regresan la forma a su medida (Letreros y llaveros).
 * }
 * Regresa { nodos, pintar, refrescar, deseleccionar, recordar } (recordar: guarda el estado actual
 * para deshacer, antes de un cambio que se hace fuera del editor, como la medida).
 */
export function crearEditor(op) {
  const SILUETAS = op.siluetas || [['esfera', 'Esfera'], ['estrella', 'Estrella'], ['pino', 'Pino']];
  const LISTA_MOTIVOS = op.motivos || MOTIVOS;
  const LISTA_PLANTILLAS = op.plantillas || PLANTILLAS;
  const aplicar = op.aplicarPlantilla || aplicarPlantilla;
  const palabra = op.palabra || 'esfera';
  const colorFondo = (id) => (op.colorFondo || op.colorDe)(id);
  const etiqueta = (e) => (e.tipo === 'borde' ? (op.nombreBorde || 'Borde y corona') : etiquetaElemento(e));
  let seleccion = null;
  const historia = [];
  let futuro = [];
  const lienzo = s('svg', { class: 'editor__lienzo', tabindex: '0', role: 'application', 'aria-label': `${palabra[0].toUpperCase()}${palabra.slice(1)} para editar` });
  const panel = h('div', { class: 'editor__panel' });
  const barra = h('div', { class: 'editor__barra' });
  let caja = [-55, -70, 110, 130];
  let geom = null; // { silueta, borde }
  let arrastre = null;
  let turno = 0;

  const E = () => op.plana().diametro / 100;
  const elementos = () => op.plana().elementos;
  const porId = (id) => elementos().find((e) => e.id === id);

  // Foto del diseño (para deshacer y para "Tus diseños"). Con op.medidas también lleva la medida.
  const foto = (lista = elementos()) => copia({
    silueta: op.plana().silueta, elementos: lista, fondo: op.fondo(),
    ...(op.medidas ? { medidas: op.medidas() } : {}),
  });
  function recordar() {
    historia.push(foto());
    if (historia.length > 60) historia.shift();
    futuro = [];
    pintarBarra();
  }
  function restaurar(f) {
    op.plana().silueta = f.silueta;
    op.plana().elementos = f.elementos;
    op.ponerFondo(f.fondo);
    if (f.medidas && op.ponerMedidas) op.ponerMedidas(f.medidas);
    if (seleccion && !porId(seleccion)) seleccion = null;
    op.alCambiar({ forma: true });
    pintar();
  }
  const fotoActual = () => foto();
  function deshacer() { if (!historia.length) return; futuro.push(fotoActual()); restaurar(historia.pop()); }
  function rehacer() { if (!futuro.length) return; historia.push(fotoActual()); restaurar(futuro.pop()); }

  // Cambio confirmado: se guarda y se actualiza la vista 3D.
  function cambio(fn, { forma = false } = {}) {
    recordar();
    fn();
    op.alCambiar({ forma });
    pintar();
  }

  // ——— Dibujos de cada pieza (SVG de OpenSCAD) ———
  const parametrosElemento = (e) => ({ elemento: e });
  async function svgElemento(e) {
    if (e.tipo === 'borde') return geom?.borde;
    return op.dibujo('elemento2d', parametrosElemento(e));
  }

  // ——— Dibujar el lienzo ———
  function transformar(e) {
    const k = E();
    return e.tipo === 'borde' ? null : `translate(${r2(e.x * k)} ${r2(-e.y * k)}) rotate(${r2(-e.giro)}) scale(${r2(e.escala * k * 10000) / 10000})`;
  }
  const grupoTrazos = (dib, color, e = null) => (!dib ? []
    : op.trazos ? op.trazos(dib, color, e, s) : dib.trazos.map((t) => s('path', { d: t, fill: color, 'fill-rule': 'evenodd' })));

  async function pintar() {
    const miTurno = ++turno;
    pintarPanel();
    pintarBarra();
    try {
      const forma = await op.dibujo('base2d', {});
      const borde = await op.dibujo('borde2d', {});
      geom = { silueta: forma, borde };
      const dibujos = await Promise.all(elementos().map((e) => svgElemento(e).catch(() => null)));
      if (miTurno !== turno) return;
      const [x, y, w, hh] = forma.caja;
      caja = [x - 6, y - 6, w + 12, hh + 12];
      lienzo.setAttribute('viewBox', caja.join(' '));
      const clip = s('clipPath', { id: 'pezlab-silueta' }, forma.trazos.map((t) => s('path', { d: t, 'clip-rule': 'evenodd' })));
      // Cada elemento se recorta con la silueta; el borde no lo necesita y lleva un trazo
      // de su color para tapar la orilla del fondo (si no, se ve una línea fina).
      const capas = s('g', {}, elementos().map((e, i) => s('g', e.tipo === 'borde' ? {} : { 'clip-path': 'url(#pezlab-silueta)' },
        s('g', { 'data-id': e.id, class: `editor__elemento${e.tipo === 'borde' ? ' editor__elemento--borde' : ''}`, transform: transformar(e) },
          grupoTrazos(dibujos[i], op.colorDe(e.color), e).map((t) => { if (e.tipo === 'borde' && !op.trazos) t.style.stroke = op.colorDe(e.color); return t; })))));
      lienzo.replaceChildren(
        s('defs', {}, clip),
        s('g', { class: 'editor__fondo' }, grupoTrazos(forma, colorFondo(op.fondo()))),
        capas,
        s('g', { class: 'editor__guias' }),
        s('g', { class: 'editor__seleccion' }));
      pintarSeleccion();
    } catch (e) {
      if (e.cancelado) {
        // El motor se canceló a medio dibujo (por ejemplo, al cambiar algo mientras se arman las placas):
        // se vuelve a intentar, si sigue siendo el dibujo más nuevo y el editor sigue en pantalla.
        if (miTurno === turno) setTimeout(() => { if (miTurno === turno && lienzo.isConnected) pintar(); }, 60);
        return;
      }
      if (miTurno !== turno) return;
      console.error(e, e.log);
      lienzo.replaceChildren(s('text', { x: 0, y: 0, 'text-anchor': 'middle', 'font-size': 4 }, 'No se pudo dibujar'));
    }
  }

  // Marco de selección con asas para escalar y girar (se dibuja en las coordenadas del elemento).
  function pintarSeleccion() {
    const capa = lienzo.querySelector('.editor__seleccion');
    if (!capa) return;
    capa.replaceChildren();
    lienzo.querySelectorAll('.editor__elemento').forEach((g) => g.classList.toggle('editor__elemento--activo', g.dataset.id === seleccion));
    const e = seleccion && porId(seleccion);
    if (!e) return;
    const g = lienzo.querySelector(`.editor__elemento[data-id="${e.id}"]`);
    if (!g || !g.firstChild) return;
    const bb = g.getBBox();
    // El dibujo se ajusta al lienzo por el lado que más llena (ancho o alto).
    const mmPorPx = Math.max(caja[2] / (lienzo.clientWidth || 500), caja[3] / (lienzo.clientHeight || 530));
    if (e.tipo === 'borde') {
      capa.append(s('rect', { x: bb.x - 1, y: bb.y - 1, width: bb.width + 2, height: bb.height + 2, class: 'editor__marco', 'vector-effect': 'non-scaling-stroke' }));
      return;
    }
    const k = e.escala * E();
    const u = mmPorPx / k; // un pixel en las unidades del elemento
    const pad = 4 * u;
    const x0 = bb.x - pad, y0 = bb.y - pad, x1 = bb.x + bb.width + pad, y1 = bb.y + bb.height + pad;
    capa.append(s('g', { transform: transformar(e) },
      s('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, class: 'editor__marco', 'vector-effect': 'non-scaling-stroke' }),
      s('line', { x1: (x0 + x1) / 2, y1: y0, x2: (x0 + x1) / 2, y2: y0 - 18 * u, class: 'editor__marco', 'vector-effect': 'non-scaling-stroke' }),
      s('circle', { cx: (x0 + x1) / 2, cy: y0 - 18 * u, r: 6 * u, class: 'editor__asa editor__asa--girar', 'data-asa': 'girar', 'vector-effect': 'non-scaling-stroke' }),
      s('rect', { x: x1 - 6 * u, y: y1 - 6 * u, width: 12 * u, height: 12 * u, class: 'editor__asa editor__asa--escala', 'data-asa': 'escala', 'vector-effect': 'non-scaling-stroke' })));
  }

  function guia(vertical) {
    const capa = lienzo.querySelector('.editor__guias');
    if (!capa) return;
    capa.append(vertical
      ? s('line', { x1: 0, y1: caja[1], x2: 0, y2: caja[1] + caja[3], class: 'editor__guia', 'vector-effect': 'non-scaling-stroke' })
      : s('line', { x1: caja[0], y1: 0, x2: caja[0] + caja[2], y2: 0, class: 'editor__guia', 'vector-effect': 'non-scaling-stroke' }));
  }

  // ——— Arrastrar ———
  function puntoModelo(ev) {
    const pt = lienzo.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const p = pt.matrixTransform(lienzo.getScreenCTM().inverse());
    return { x: p.x / E(), y: -p.y / E() };
  }
  function actualizarEnVivo(e) {
    const g = lienzo.querySelector(`.editor__elemento[data-id="${e.id}"]`);
    if (g) g.setAttribute('transform', transformar(e));
    pintarSeleccion();
  }

  lienzo.addEventListener('pointerdown', (ev) => {
    lienzo.focus({ preventScroll: true });
    const asa = ev.target.closest('[data-asa]');
    const grupo = ev.target.closest('.editor__elemento');
    const p = puntoModelo(ev);
    if (asa && seleccion) {
      const e = porId(seleccion);
      arrastre = { modo: asa.dataset.asa, e, inicio: p, original: { ...e }, cambio: false,
        distancia: Math.hypot(p.x - e.x, p.y - e.y) || 1, angulo: Math.atan2(p.y - e.y, p.x - e.x) * 180 / Math.PI };
    } else if (grupo) {
      // Si hay varios encimados, el de hasta arriba gana (SVG ya lo resuelve así).
      seleccion = grupo.dataset.id;
      const e = porId(seleccion);
      arrastre = e.tipo === 'borde' ? null : { modo: 'mover', e, inicio: p, original: { ...e }, cambio: false };
      pintarSeleccion();
      pintarPanel();
    } else {
      seleccion = null;
      arrastre = null;
      pintarSeleccion();
      pintarPanel();
      return;
    }
    if (arrastre) lienzo.setPointerCapture(ev.pointerId);
  });
  lienzo.addEventListener('pointermove', (ev) => {
    if (!arrastre) return;
    const p = puntoModelo(ev);
    const { e, original: o } = arrastre;
    const capaGuias = lienzo.querySelector('.editor__guias');
    if (capaGuias) capaGuias.replaceChildren();
    if (arrastre.modo === 'mover') {
      let x = o.x + (p.x - arrastre.inicio.x), y = o.y + (p.y - arrastre.inicio.y);
      if (Math.abs(x) < 1.2) { x = 0; guia(true); }
      if (Math.abs(y) < 1.2) { y = 0; guia(false); }
      e.x = r2(x); e.y = r2(y);
    } else if (arrastre.modo === 'escala') {
      const f = Math.hypot(p.x - o.x, p.y - o.y) / arrastre.distancia;
      e.escala = r2(Math.min(4, Math.max(0.12, o.escala * f)));
    } else if (arrastre.modo === 'girar') {
      let g = o.giro + (Math.atan2(p.y - o.y, p.x - o.x) * 180 / Math.PI - arrastre.angulo);
      g = ((g + 540) % 360) - 180;
      const cerca = Math.round(g / 15) * 15;
      if (ev.shiftKey || Math.abs(g - cerca) < 3) g = cerca;
      e.giro = r2(g);
    }
    if (!arrastre.cambio) { historia.push(foto(elementos().map((x) => (x.id === e.id ? o : x)))); if (historia.length > 60) historia.shift(); futuro = []; }
    arrastre.cambio = true;
    actualizarEnVivo(e);
  });
  const soltar = () => {
    if (!arrastre) return;
    const huboCambio = arrastre.cambio;
    arrastre = null;
    const capaGuias = lienzo.querySelector('.editor__guias');
    if (capaGuias) capaGuias.replaceChildren();
    if (huboCambio) { op.alCambiar({}); pintarPanel(); pintarBarra(); }
  };
  lienzo.addEventListener('pointerup', soltar);
  lienzo.addEventListener('pointercancel', soltar);

  lienzo.addEventListener('keydown', (ev) => {
    const ctrl = ev.ctrlKey || ev.metaKey;
    if (ctrl && ev.key.toLowerCase() === 'z') { ev.preventDefault(); if (ev.shiftKey) rehacer(); else deshacer(); return; }
    if (ctrl && ev.key.toLowerCase() === 'y') { ev.preventDefault(); rehacer(); return; }
    const e = seleccion && porId(seleccion);
    if (!e) return;
    if (ctrl && ev.key.toLowerCase() === 'd') { ev.preventDefault(); duplicar(e); return; }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && e.tipo !== 'borde') { ev.preventDefault(); borrar(e); return; }
    const paso = ev.shiftKey ? 2 : 0.5;
    const mov = { ArrowLeft: [-paso, 0], ArrowRight: [paso, 0], ArrowUp: [0, paso], ArrowDown: [0, -paso] }[ev.key];
    if (mov && e.tipo !== 'borde') {
      ev.preventDefault();
      cambio(() => { e.x = r2(e.x + mov[0]); e.y = r2(e.y + mov[1]); });
    }
  });

  // ——— Acciones ———
  function mover(e, paso) {
    const lista = elementos();
    const i = lista.indexOf(e), j = i + paso;
    if (j < 0 || j >= lista.length) return;
    cambio(() => { lista.splice(i, 1); lista.splice(j, 0, e); });
  }
  function duplicar(e) {
    if (e.tipo === 'borde') return;
    const nuevo = { ...copia(e), id: nuevoIdElemento(), x: r2(e.x + 6), y: r2(e.y - 6) };
    cambio(() => { elementos().splice(elementos().indexOf(e) + 1, 0, nuevo); seleccion = nuevo.id; });
  }
  function borrar(e) {
    cambio(() => { elementos().splice(elementos().indexOf(e), 1); seleccion = null; });
    if (e.tipo === 'nombre') aviso('Quitaste el nombre. Vuelve a ponerlo con Agregar → Nombre');
  }
  function agregar(nuevo) {
    cambio(() => { elementos().push(nuevo); seleccion = nuevo.id; });
  }

  // ——— Barra de arriba ———
  function pintarBarra() {
    const pl = op.plana();
    barra.replaceChildren(
      boton([icono('placas'), 'Diseños'], abrirDisenos, 'boton--suave'),
      boton([icono('mas'), 'Agregar'], abrirBiblioteca, 'boton--suave'),
      h('button', { type: 'button', class: 'boton boton--suave boton--cuadro', title: 'Deshacer (Ctrl+Z)', disabled: !historia.length, onclick: deshacer }, '↶'),
      h('button', { type: 'button', class: 'boton boton--suave boton--cuadro', title: 'Rehacer (Ctrl+Y)', disabled: !futuro.length, onclick: rehacer }, '↷'),
      h('span', { class: 'editor__espacio' }),
      h('div', { class: 'chips' }, SILUETAS.map(([v, t]) => h('button', {
        type: 'button', class: `chip-opcion chip-opcion--chica${pl.silueta === v ? ' chip-opcion--activa' : ''}`,
        onclick: () => {
          if (pl.silueta === v) return;
          cambio(() => {
            const antes = op.ajuste ? op.ajuste(pl) : 1;
            pl.silueta = v;
            if (op.alCambiarSilueta) op.alCambiarSilueta(pl, antes);
          }, { forma: true });
        },
      }, t))));
  }

  // ——— Panel: elemento elegido y lista de capas ———
  function pintarPanel() {
    const e = seleccion && porId(seleccion);
    const opcionesColor = op.rollos().map((f) => [f.id, op.nombreRollo(f)]);
    const colorFila = (valor, alCambiar) => h('div', { class: 'color-fila color-fila--chica' },
      h('span', { class: 'muestra muestra--grande', style: `background:${op.colorDe(valor)}` }),
      selector({ etiqueta: 'Color', valor, opciones: opcionesColor, alCambiar, ancho: 'grande' }));

    const props = e ? h('div', { class: 'editor__props' },
      h('div', { class: 'editor__props-titulo' }, h('strong', {}, etiqueta(e)),
        h('span', { class: 'editor__acciones' },
          h('button', { type: 'button', class: 'boton boton--icono', title: 'Subir (más al frente)', onclick: () => mover(e, 1) }, '▲'),
          h('button', { type: 'button', class: 'boton boton--icono', title: 'Bajar (más atrás)', onclick: () => mover(e, -1) }, '▼'),
          e.tipo !== 'borde' ? h('button', { type: 'button', class: 'boton boton--icono', title: 'Duplicar (Ctrl+D)', onclick: () => duplicar(e) }, icono('copiar')) : null,
          e.tipo !== 'borde' ? h('button', { type: 'button', class: 'boton boton--icono borrar', title: 'Borrar (Supr)', onclick: () => borrar(e) }, icono('borrar')) : null)),
      h('div', { class: 'filas' },
        colorFila(e.color, (v) => cambio(() => { e.color = v; })),
        e.tipo === 'borde' ? null : campoConfirmar({ etiqueta: 'Tamaño', valor: String(Math.round(e.escala * 100)), sufijo: '%',
          alConfirmar: (v) => { const n = Number(String(v).replace(',', '.')); if (n >= 10 && n <= 400) cambio(() => { e.escala = n / 100; }); else pintarPanel(); } }),
        e.tipo === 'borde' ? null : campoConfirmar({ etiqueta: 'Giro', valor: String(Math.round(e.giro)), sufijo: '°',
          alConfirmar: (v) => { const n = Number(String(v).replace(',', '.')); if (Number.isFinite(n) && n >= -360 && n <= 360) cambio(() => { e.giro = n; }); else pintarPanel(); } })),
      e.tipo === 'texto' ? h('div', { class: 'filas' },
        campoConfirmar({ etiqueta: 'Texto', valor: e.dato[0], ancho: 'grande', numero: false,
          alConfirmar: (v) => { if (v.trim()) cambio(() => { e.dato = [v.trim(), e.dato[1] || '']; e.fuente = e.fuente || ''; }); else pintarPanel(); } }),
        h('label', { class: 'campo campo--medio' }, h('span', { class: 'campo__etiqueta' }, 'Tipografía'),
          h('button', { type: 'button', class: 'boton boton--suave', onclick: async () => {
            const id = await op.elegirFuenteTexto(e);
            if (id !== null && id !== undefined) cambio(() => { e.fuente = id; });
          } }, e.fuente ? op.nombreFuente(e.fuente) : 'La del nombre'))) : null,
      e.tipo === 'borde' ? h('p', { class: 'vacio' }, 'El borde no se mueve; solo cambia de color o de capa.') : null)
      : h('p', { class: 'editor__ayuda' }, 'Toca un elemento para moverlo. La esquina lo hace más grande o más chico y el círculo de arriba lo gira. Flechas para mover poquito, Supr para borrar.');

    const lista = h('div', { class: 'capas' },
      h('div', { class: 'capas__titulo' }, 'Capas', h('small', {}, 'la de arriba va al frente')),
      [...elementos()].reverse().map((x) => h('button', {
        type: 'button', class: `capa${x.id === seleccion ? ' capa--activa' : ''}`,
        onclick: () => { seleccion = x.id; pintarSeleccion(); pintarPanel(); },
      }, h('span', { class: 'muestra', style: `background:${op.colorDe(x.color)}` }), etiqueta(x))),
      h('div', { class: 'capa capa--fondo' },
        h('span', { class: 'muestra', style: `background:${colorFondo(op.fondo())}` }), op.opcionesFondo ? 'Papel' : 'Fondo',
        h('select', { class: 'capa__select', 'aria-label': 'Color del fondo', onchange: (ev) => cambio(() => op.ponerFondo(ev.target.value)) },
          (op.opcionesFondo ? op.opcionesFondo() : opcionesColor).map(([v, t]) => h('option', { value: v, selected: v === op.fondo() }, t)))));

    // Cuántos colores lleva y qué tanto cambia de color.
    const colores = new Set(elementos().map((x) => x.color));
    const total = new Set([op.fondo(), ...colores]).size;
    const nota = op.nota ? op.nota(elementos(), op.fondo()) : colores.size > 1
      ? h('p', { class: 'nota' }, `${total} colores: arriba del fondo hay ${colores.size} colores en las mismas capas, así que la impresora cambia de color en cada capa del diseño (unos ${colores.size * 5} cambios por placa, compartidos entre todas las esferas de la placa).${total > 4 ? ' Ojo: el AMS Lite tiene 4 lugares.' : ''}`)
      : null;
    panel.replaceChildren(...[props, nota, lista].filter(Boolean));
  }

  // ——— Ventanas: biblioteca y diseños ———
  function miniatura(plana, fondo, colorDe, elementosLista) {
    const contenedor = h('span', { class: 'mini' }, h('span', { class: 'girando' }));
    (async () => {
      try {
        // Un diseño tuyo se dibuja con su propia medida.
        const extra = { silueta: plana.silueta, ...(plana.medidas ? { medidas: plana.medidas } : {}) };
        const forma = await op.dibujo('base2d', extra);
        const borde = await op.dibujo('borde2d', extra);
        const dibujos = await Promise.all(elementosLista.map((e) => (e.tipo === 'borde' ? borde : op.dibujo('elemento2d', { elemento: e }))));
        const [x, y, w, hh] = forma.caja;
        const k = (plana.medidas?.diametro || op.plana().diametro) / 100;
        const id = `clip-${Math.random().toString(36).slice(2)}`;
        const svg = s('svg', { viewBox: `${x - 1} ${y - 1} ${w + 2} ${hh + 2}` },
          s('defs', {}, s('clipPath', { id }, forma.trazos.map((t) => s('path', { d: t })))),
          grupoTrazos(forma, colorFondo(fondo)),
          s('g', { 'clip-path': `url(#${id})` }, elementosLista.map((e, i) => s('g', {
            transform: e.tipo === 'borde' ? null : `translate(${e.x * k} ${-e.y * k}) rotate(${-e.giro}) scale(${e.escala * k})`,
          }, grupoTrazos(dibujos[i], colorDe(e.color), e)))));
        contenedor.replaceChildren(svg);
      } catch (e) { if (!e.cancelado) contenedor.textContent = '—'; }
    })();
    return contenedor;
  }

  function ventana(titulo, descripcion, contenido) {
    const d = h('dialog', { class: 'dialogo dialogo--tipos' },
      h('header', { class: 'dialogo__cabeza' }, h('h2', {}, titulo), descripcion ? h('p', {}, descripcion) : null),
      contenido,
      h('div', { class: 'dialogo__botones' }, boton('Cerrar', () => d.close(), 'boton--suave')));
    d.addEventListener('close', () => d.remove());
    document.body.append(d);
    d.showModal();
    return d;
  }

  function abrirBiblioteca() {
    const color = op.colorNuevo();
    let d;
    const nuevo = (base) => { agregar({ id: nuevoIdElemento(), x: 0, y: 0, giro: 0, color, ...base }); d.close(); };
    const nombreNuevo = op.nuevoNombre ? op.nuevoNombre() : { escala: 1, dato: [74, 26] };
    const tieneNombre = elementos().some((e) => e.tipo === 'nombre');
    const lista = h('div', { class: 'tipos__lista' },
      !tieneNombre ? h('button', { type: 'button', class: 'tipo', onclick: () => nuevo({ tipo: 'nombre', ...nombreNuevo }) },
        h('span', { class: 'tipo__muestra' }, 'Aa'), h('small', {}, `Nombre (cambia en cada ${palabra})`)) : null,
      h('button', { type: 'button', class: 'tipo', onclick: () => nuevo({ tipo: 'texto', escala: 1, dato: ['Feliz Navidad', ''], fuente: '' }) },
        h('span', { class: 'tipo__muestra' }, 'Texto'), h('small', {}, 'Igual en todas: “Feliz Navidad”, “2026”…')),
      !elementos().some((e) => e.tipo === 'borde') ? h('button', { type: 'button', class: 'tipo', onclick: () => nuevo({ tipo: 'borde', escala: 1 }) },
        h('span', { class: 'tipo__muestra' }, '◯'), h('small', {}, op.nombreBorde || 'Borde y corona')) : null,
      LISTA_MOTIVOS.map((m) => {
        const el = { tipo: 'motivo', x: 0, y: 0, escala: 0.62, giro: 0, color, dato: m.id };
        return h('button', { type: 'button', class: 'tipo tipo--dibujo', onclick: () => nuevo({ tipo: 'motivo', escala: m.escala, dato: m.id }) },
          miniaturaSola(el), h('small', {}, m.nombre));
      }));
    d = ventana('Agregar', 'Aparece al centro; luego lo mueves, lo cambias de tamaño y de color.', lista);
  }
  // Un dibujo suelto sobre un círculo claro (para la biblioteca).
  function miniaturaSola(el) {
    const cont = h('span', { class: 'mini mini--sola' }, h('span', { class: 'girando' }));
    op.dibujo('elemento2d', { elemento: { ...el, escala: 1 } }).then((dib) => {
      cont.replaceChildren(s('svg', { viewBox: '-55 -55 110 110' }, s('circle', { r: 50, fill: '#f3eee6' }),
        s('g', { transform: op.trazos ? 'scale(1.6)' : null }, grupoTrazos(dib, op.colorDe(el.color), op.trazos ? { ...el, escala: 1.6 } : el))));
    }).catch(() => { cont.textContent = '—'; });
    return cont;
  }

  function abrirDisenos() {
    let d;
    const usar = async (p) => {
      if (historia.length && !(await confirmar('Cambiar de diseño reemplaza lo que acomodaste. Puedes deshacerlo con ↶. ¿Continuar?', 'Cambiar'))) return;
      cambio(() => {
        const nuevo = p.color ? copia(p) : aplicar(p, op.colorNuevo());
        if (nuevo.silueta) op.plana().silueta = nuevo.silueta;
        // Un diseño tuyo regresa con su medida (si no, un letrero puesto en un llavero redondo se sale).
        if (p.color && nuevo.medidas && op.ponerMedidas) op.ponerMedidas(nuevo.medidas);
        op.plana().elementos = nuevo.elementos.map((e) => ({ ...e, id: nuevoIdElemento() }));
        op.plana().plantilla = p.id;
        if (nuevo.fondo) op.ponerFondo(nuevo.fondo);
        seleccion = null;
      }, { forma: true });
      d.close();
    };
    const tarjeta = (p, colorDe, fondo, elementosLista, quitar) => h('div', { class: 'tipo-propia' },
      h('button', { type: 'button', class: 'tipo tipo--dibujo', onclick: () => usar(p) }, miniatura(p, fondo, colorDe, elementosLista), h('small', {}, p.nombre)),
      quitar ? h('button', { type: 'button', class: 'boton boton--icono', title: 'Borrar', onclick: async () => {
        if (await confirmar(`¿Borrar “${p.nombre}”?`, 'Borrar')) { op.borrarDiseno(p.id); d.close(); abrirDisenos(); }
      } }, icono('borrar')) : null);
    const color = op.colorNuevo();
    const mios = op.misDisenos();
    const contenido = h('div', {},
      h('section', { class: 'tipos__grupo' },
        h('h3', {}, 'Tus diseños'),
        h('div', { class: 'tipos__lista' },
          mios.map((p) => tarjeta({ ...p, color: true }, op.colorDe, p.fondo, p.elementos, true)),
          h('button', { type: 'button', class: 'tipo tipo--agregar', onclick: async () => {
            const nombre = (prompt('Nombre para este diseño:', 'Mi diseño') || '').trim();
            if (!nombre) return;
            op.guardarDiseno(nombre, fotoActual());
            aviso(`Guardado: ${nombre}`);
            d.close(); abrirDisenos();
          } }, icono('mas'), h('small', {}, 'Guardar el que tengo ahora')))),
      h('section', { class: 'tipos__grupo' },
        h('h3', {}, 'Para empezar'),
        h('div', { class: 'tipos__lista' }, LISTA_PLANTILLAS.map((p) => tarjeta(p, op.colorDe, op.fondo(),
          aplicar(p, color).elementos)))));
    d = ventana('Diseños', 'Elige uno para empezar; luego mueve, cambia y pinta lo que quieras.', contenido);
  }

  // Vuelve a dibujar el nombre (cuando cambia el nombre de la vista previa o la tipografía).
  function refrescar() { pintar(); }

  return {
    nodos: [barra, h('div', { class: 'editor__zona' }, lienzo), panel],
    pintar,
    refrescar,
    deseleccionar: () => { seleccion = null; pintarSeleccion(); pintarPanel(); },
    recordar,
  };
}
