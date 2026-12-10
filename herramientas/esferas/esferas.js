// Esferas navideñas: 3D (dos piezas que encajan) o planas para colgar con diseños navideños.
// Modo lote con lista de nombres: un solo 3MF con todo acomodado en placas por color.
// La parte plana también la usan Letreros y llaveros (montarGenerador con otra configuración).
import { h, campo, selector, boton, seccion, aviso, confirmar } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { pesos, horasMinutos } from '../../nucleo/dinero.js';
import { cotizar } from '../../nucleo/calculos.js';
import { renderizar, cargarSCAD, cancelarTodo, eco } from '../../nucleo/motor3d/motor.js';
import { crearVisor } from '../../nucleo/motor3d/visor.js';
import { armarLote } from '../../nucleo/motor3d/lote.js';
import { escribirSTL } from '../../nucleo/motor3d/malla.js';
import { crearZip } from '../../nucleo/zip-escritor.js';
import { elegirTipografia, botonTipografia } from '../../nucleo/motor3d/selector-tipografia.js';
import { buscar, nombreOpenSCAD, proporcionTexto } from '../../nucleo/motor3d/tipografias.js';
import { crearEditor, etiquetaElemento } from './editor-plana.js';
import { PLANTILLAS, aplicarPlantilla } from './plantillas.js';

const SCAD = new URL('./esfera.scad', import.meta.url).href;
const SCAD_PLANA = new URL('./plana.scad', import.meta.url).href;
const GRAMOS_POR_HORA = 20; // estimado para cotizar antes de laminar

const PATRONES = [
  ['liso', 'Liso'], ['gajos', 'Gajos'], ['facetado', 'Facetado'], ['rombos', 'Calado'], ['copos', 'Copos'],
];
const ESTILOS = [
  ['medallon', 'Medallón', 'Placa aparte a 2 colores; se pega en un asiento plano'],
  ['relieve', 'En relieve', 'Letras sobre la esfera, del mismo color'],
  ['sin', 'Sin nombre', 'Solo la esfera'],
];

// Configuración de esta herramienta (Letreros y llaveros trae la suya).
export const CONFIG_ESFERAS = {
  clave: 'esferas',
  soloPlana: false,
  titulo: 'Esferas navideñas',
  subtitulo: 'En 3D o planas para colgar. Escribe los nombres, elige el diseño y descarga un 3MF con todo acomodado por color.',
  palabra: 'esfera', plural: 'esferas', icono: 'esfera',
  piezaPlana: 'Esfera plana', grupoPlana: 'Esferas planas',
  plana: { diametro: 80, silueta: 'esfera', plantilla: 'copos', elementos: null, grosor: 2.4 },
  pasoFinal: 'Pasa un hilo o un gancho por el agujero de 4.5 mm de la corona.',
};

function porDefecto(estado, cfg = CONFIG_ESFERAS) {
  const r = estado.filamentos;
  return {
    diametro: 60, patron: 'liso', gancho: 'corona', estilo: 'medallon', fuente: 'pacifico', borde: true,
    nombres: cfg.nombres || 'Sofía\nMateo\nValentina', cantidad: 1, previa: 0,
    colores: { esfera: r[0]?.id || '', abajo: '', fondo: (r[1] || r[0])?.id || '', letras: (r[2] || r[0])?.id || '' },
    maximo: 0, holgura: 0.15, pared: 1.6, alto: 0.8,
    tipo: cfg.soloPlana ? 'plana' : '3d',
    plana: { ...cfg.plana },
    misDisenos: [],
    coloresPlana: { fondo: r[0]?.id || '', diseno: (r[1] || r[0])?.id || '' },
  };
}

// Lee el SVG que exporta OpenSCAD: el recuadro y los trazos.
function leerSVG(texto) {
  const caja = (texto.match(/viewBox="([^"]+)"/) || [])[1];
  const trazos = [...texto.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
  return { caja: caja ? caja.split(/\s+/).map(Number) : null, trazos };
}

export function montar(cont, ctx) { return montarGenerador(cont, ctx, CONFIG_ESFERAS); }

export function montarGenerador(cont, { estado, guardar, ir }, cfg = CONFIG_ESFERAS) {
  const clave = cfg.clave;
  const base = porDefecto(estado, cfg);
  estado[clave] = { ...base, ...(estado[clave] || {}) };
  estado[clave].colores = { ...base.colores, ...(estado[clave].colores || {}) };
  estado[clave].plana = { ...base.plana, ...(estado[clave].plana || {}) };
  estado[clave].coloresPlana = { ...base.coloresPlana, ...(estado[clave].coloresPlana || {}) };
  const d = estado[clave];
  if (cfg.soloPlana) d.tipo = 'plana';
  const esPlana = () => d.tipo === 'plana';
  const sinNombre = () => !esPlana() && d.estilo === 'sin';
  const LISTA_PLANTILLAS = cfg.plantillas || PLANTILLAS;
  const aplicarDiseno = (p, color) => (cfg.aplicarPlantilla ? cfg.aplicarPlantilla(p, color, d.plana) : aplicarPlantilla(p, color));
  const Palabra = cfg.palabra[0].toUpperCase() + cfg.palabra.slice(1);
  const Plural = cfg.plural[0].toUpperCase() + cfg.plural.slice(1);
  if (!Array.isArray(d.plana.elementos)) {
    const p = LISTA_PLANTILLAS.find((x) => x.id === (d.plana.diseno || d.plana.plantilla)) || LISTA_PLANTILLAS[0];
    Object.assign(d.plana, aplicarDiseno(p, d.coloresPlana.diseno), { plantilla: p.id });
    if (!d.plana.silueta) d.plana.silueta = cfg.plana.silueta;
    delete d.plana.diseno;
  }
  if (!Array.isArray(d.misDisenos)) d.misDisenos = [];
  const rollo = (id) => estado.filamentos.find((f) => f.id === id) || estado.filamentos[0] || null;
  const colorDe = (id) => rollo(id)?.colorHex || '#c8322b';
  const nombreRollo = (f) => (f ? [f.color, f.tipo, f.acabado].filter(Boolean).join(' · ') : 'Sin rollo');

  let visor = null;
  let vista = 'esfera';
  let placaVista = 0;
  let lote = null;        // resultado de armarLote para el diseño actual
  let generando = false;
  let version = 0;        // cambia con cada edición; si cambia a medio cálculo, se descarta
  let temporizador = null;
  let avanzadoAbierto = false;

  // ——— Nombres ———
  const nombres = () => (sinNombre()
    ? Array.from({ length: Math.max(1, d.cantidad || 1) }, () => '')
    : d.nombres.split('\n').map((s) => s.trim()).filter(Boolean));
  const nombrePrevia = () => {
    const n = nombres();
    return n[Math.min(d.previa, n.length - 1)] ?? (sinNombre() ? '' : 'Sofía');
  };

  // ——— Parámetros para esfera.scad ———
  async function parametros(nombre, parte, extra = {}) {
    const tipo = buscar(estado, d.fuente);
    if (esPlana()) return parametrosPlana(nombre, parte, extra, tipo);
    const depende = parte === 'medallon_letras'
      || (d.estilo === 'relieve' && (parte === 'arriba' || (parte === 'abajo' && ['gajos', 'rombos', 'copos'].includes(d.patron))));
    const texto = d.estilo === 'sin' ? '' : (depende ? nombre : 'X');
    return {
      tipografia: depende ? tipo : null,
      parametros: {
        diametro: d.diametro, pared: d.pared, patron: d.patron, gancho: d.gancho,
        nombre: texto, estilo_nombre: d.estilo, fuente: nombreOpenSCAD(tipo), borde: d.borde,
        alto_letras: d.alto, proporcion_texto: depende && texto ? await proporcionTexto(texto, tipo) : 1,
        holgura: d.holgura, parte,
      },
    };
  }
  // ——— Esferas planas: elementos → OpenSCAD ———
  const r3 = (x) => Math.round(x * 1000) / 1000;
  // Medida de la pieza plana (las rectangulares también tienen ancho y alto).
  const medidasPlana = () => {
    const { diametro, ancho, alto } = d.plana;
    return { diametro, ...(ancho ? { ancho } : {}), ...(alto ? { alto } : {}) };
  };
  function capasPlana() {
    const m = new Map();
    for (const e of d.plana.elementos) if (!m.has(e.color)) m.set(e.color, m.size + 1);
    return m;
  }
  function datoSCAD(e) {
    if (e.tipo === 'nombre') return e.dato;
    if (e.tipo === 'texto') return [e.dato[0], e.fuente ? nombreOpenSCAD(buscar(estado, e.fuente)) : ''];
    if (e.tipo === 'motivo') return e.dato;
    return 0;
  }
  const elementoSCAD = (e, capa) => [e.tipo, r3(e.x), r3(e.y), r3(e.escala), r3(e.giro), capa, datoSCAD(e)];
  const fuentesDe = (lista, tipo) => lista.filter((e) => e.tipo === 'texto').map((e) => (e.fuente ? buscar(estado, e.fuente) : tipo));
  async function parametrosPlana(nombre, parte, extra, tipo) {
    const m = { ...medidasPlana(), ...(extra.medidas || {}) }; // extra.medidas: las de un diseño guardado
    const base = { diametro: m.diametro, silueta: extra.silueta || d.plana.silueta, fuente: nombreOpenSCAD(tipo),
      ancho: m.ancho || m.diametro, alto: m.alto || m.diametro, grosor: d.plana.grosor || 2.4 };
    if (parte === 'elemento2d') {
      const e = extra.elemento;
      const conNombre = e.tipo === 'nombre' ? (nombrePrevia() || 'Sofía') : '';
      return {
        tipografias: [...(conNombre ? [tipo] : []), ...fuentesDe([e], tipo)],
        parametros: { ...base, silueta: 'esfera', diametro: 100, parte, indice: 0, elementos: [[e.tipo, 0, 0, 1, 0, 1, datoSCAD(e)]],
          nombre: conNombre, proporcion_texto: conNombre ? await proporcionTexto(conNombre, tipo) : 1 },
      };
    }
    if (!parte.startsWith('capa:')) return { tipografias: [], parametros: { ...base, parte, elementos: [], nombre: '' } };
    const k = Number(parte.slice(5));
    const capas = capasPlana();
    const lista = d.plana.elementos;
    // La capa lleva el nombre si un nombre es de su color o si un nombre de otro color la tapa
    // (puede haber más de un nombre: Duplicar también copia el nombre).
    const ultimoNombre = lista.map((e) => e.tipo).lastIndexOf('nombre');
    const depende = ultimoNombre >= 0 && lista.some((e, i) => capas.get(e.color) === k && (e.tipo === 'nombre' || i < ultimoNombre));
    const texto = depende ? nombre : '';
    return {
      tipografias: [...(texto ? [tipo] : []), ...fuentesDe(lista, tipo)],
      parametros: { ...base, parte: 'capa', capa: k, elementos: lista.map((e) => elementoSCAD(e, capas.get(e.color))),
        nombre: texto, proporcion_texto: texto ? await proporcionTexto(texto, tipo) : 1 },
    };
  }
  // Dibujo 2D para el editor (SVG de OpenSCAD ya leído).
  async function dibujoPlana(parte, extra = {}) {
    const scad = await cargarSCAD(SCAD_PLANA);
    const tipo = buscar(estado, d.fuente);
    const { parametros: p, tipografias } = await parametrosPlana('', parte, extra, tipo);
    return leerSVG((await renderizar({ scad, parametros: p, tipografias, formato: 'svg' })).svg);
  }

  const partes = () => (esPlana() ? ['base', ...[...capasPlana().values()].map((k) => `capa:${k}`)]
    : d.estilo === 'medallon' ? ['arriba', 'abajo', 'medallon_base', 'medallon_letras'] : ['arriba', 'abajo']);
  async function generarParte(nombre, parte, extra = {}) {
    const scad = await cargarSCAD(esPlana() ? SCAD_PLANA : SCAD);
    const { parametros: p, tipografia, tipografias } = await parametros(nombre, parte, extra);
    return renderizar({ scad, parametros: p, tipografia, tipografias, formato: extra.formato || 'stl' });
  }
  // Un color puede quedar vacío (tapado por completo por otro color o fuera de la pieza),
  // igual que las letras de un medallón sin texto: esa parte no se imprime y no es un error.
  const AVISO_VACIO = 'Un color quedó tapado por completo o fuera de la pieza: esa capa no se imprime.';
  async function generarOpcional(nombre, parte) {
    try {
      return await generarParte(nombre, parte);
    } catch (e) {
      if (e.vacio && (parte.startsWith('capa:') || parte === 'medallon_letras')) return null;
      throw e;
    }
  }
  const rolloDeParte = (parte) => (parte.startsWith('capa:')
    ? rollo([...capasPlana()].find(([, k]) => `capa:${k}` === parte)?.[0])
    : rollo({
    arriba: d.colores.esfera, abajo: d.colores.abajo || d.colores.esfera,
    medallon_base: d.colores.fondo, medallon_letras: d.colores.letras,
    base: d.coloresPlana.fondo,
  }[parte]));

  // ——— Interfaz ———
  const visorCaja = h('div', { class: 'visor' });
  const estadoCaja = h('div', { class: 'visor__estado' });
  const resumenCaja = h('div', { class: 'gen-resumen' });
  const fichaCaja = h('div');
  const segmento = h('div', { class: 'segmentado' });
  const formulario = h('div');

  let cajaColores = null;
  function pintarFormulario() {
    cajaColores = seccionColores();
    formulario.replaceChildren(cfg.soloPlana ? '' : seccionTipo(), esPlana() ? seccionPlana() : seccionDiseno(),
      seccionNombre(), seccionLista(), cajaColores, seccionAvanzado());
  }
  // Cuando el editor cambia colores, la sección de colores rápidos se pone al día.
  function actualizarColores() {
    if (!cajaColores || !cajaColores.isConnected) return;
    const nueva = seccionColores();
    cajaColores.replaceWith(nueva);
    cajaColores = nueva;
  }

  function seccionTipo() {
    return h('div', { class: 'segmentado segmentado--tipo' },
      [['3d', 'esfera', '3D', 'Dos piezas que encajan'], ['plana', 'placas', 'Plana', 'Para colgar, con diseño navideño']].map(([v, ic, t, sub]) =>
        h('button', { type: 'button', class: d.tipo === v ? 'activo' : '', onclick: () => {
          if (d.tipo === v) return;
          cambio(() => { d.tipo = v; d.previa = 0; vista = 'esfera'; }, { redibujar: true })();
        } }, icono(ic), h('span', {}, h('b', {}, t), h('small', {}, sub)))));
  }

  // ——— Esferas planas: editor ———
  const editor = crearEditor({
    plana: () => d.plana,
    fondo: () => d.coloresPlana.fondo,
    ponerFondo: (id) => { d.coloresPlana.fondo = id; },
    rollos: () => estado.filamentos,
    colorDe: (id) => colorDe(id),
    nombreRollo,
    colorNuevo: () => d.coloresPlana.diseno || estado.filamentos[0]?.id,
    dibujo: dibujoPlana,
    alCambiar: ({ forma = false } = {}) => {
      guardar(); lote = null; actualizarColores();
      if (forma) actualizarMedidas(); // la silueta o la medida pudo cambiar (deshacer, otra forma, un diseño tuyo)
      programarVista(700);
    },
    medidas: medidasPlana,
    ponerMedidas: (m) => { Object.assign(d.plana, m); },
    misDisenos: () => d.misDisenos,
    guardarDiseno: (nombre, foto) => { d.misDisenos.push({ id: `d${Date.now().toString(36)}`, nombre, ...foto }); guardar(); },
    borrarDiseno: (id) => { d.misDisenos = d.misDisenos.filter((x) => x.id !== id); guardar(); },
    elegirFuenteTexto: (e) => elegirTipografia({ estado, guardar, actual: e.fuente || d.fuente, muestra: e.dato[0] }),
    nombreFuente: (id) => buscar(estado, id).nombre,
    siluetas: cfg.siluetas,
    plantillas: cfg.plantillas,
    aplicarPlantilla: cfg.aplicarPlantilla ? (p, c) => cfg.aplicarPlantilla(p, c, d.plana) : undefined,
    palabra: cfg.palabra,
    nuevoNombre: cfg.nuevoNombre ? () => cfg.nuevoNombre(d.plana) : undefined,
    nombreBorde: cfg.nombreBorde,
    ajuste: cfg.ajuste,
    alCambiarSilueta: cfg.alCambiarSilueta,
  });
  // Medidas de la pieza plana (arriba del editor). Letreros y llaveros trae las suyas.
  let cajaMedidas = null;
  function medidasNodo() {
    if (cfg.seccionMedidas) {
      return cfg.seccionMedidas({ d, cambio, chips, campo, h, recordar: editor.recordar, pintarEditor: () => editor.pintar(), programarVista });
    }
    const tamanos = [60, 70, 80, 100];
    const otro = !tamanos.includes(d.plana.diametro);
    return h('div', { class: 'filas filas--centro editor__tamano' },
      h('span', { class: 'campo__etiqueta' }, 'Tamaño'),
      chips([...tamanos.map((t) => [t, `${t} mm`]), ['otro', 'Otro']], otro ? 'otro' : d.plana.diametro,
        (v) => {
          if (v === (otro ? 'otro' : d.plana.diametro)) return; // ya está elegido (y "Otro" no borra tu medida)
          editor.recordar();
          cambio((x) => { d.plana.diametro = x === 'otro' ? 90 : x; }, { redibujar: true })(v);
        }),
      // Al escribir no se vuelve a pintar el formulario (se perdería lo que escribes): solo el editor.
      otro ? campo({ etiqueta: 'Medida', tipo: 'entero', valor: d.plana.diametro, sufijo: h('i', {}, 'mm'), ancho: 'mini',
        alCambiar: (v) => { if (v >= 50 && v <= 150 && v !== d.plana.diametro) { cambio(() => { d.plana.diametro = v; })(); editor.pintar(); } } }) : null);
  }
  function actualizarMedidas() {
    if (!cajaMedidas || !cajaMedidas.isConnected) return;
    const nueva = medidasNodo();
    cajaMedidas.replaceWith(nueva);
    cajaMedidas = nueva;
  }
  function seccionPlana() {
    cajaMedidas = medidasNodo();
    const sec = seccion('Diseño', null, cajaMedidas, ...editor.nodos);
    sec.classList.add('editor');
    requestAnimationFrame(() => editor.pintar());
    return sec;
  }

  const cambio = (fn, { redibujar = false } = {}) => (v) => {
    fn(v); guardar(); lote = null;
    if (redibujar) pintarFormulario();
    programarVista();
  };

  function chips(opciones, valor, alCambiar, clase = '') {
    return h('div', { class: `chips ${clase}`.trim(), role: 'radiogroup' }, opciones.map(([v, t, ayuda]) => h('button', {
      type: 'button', class: `chip-opcion${v === valor ? ' chip-opcion--activa' : ''}`, role: 'radio',
      'aria-checked': v === valor ? 'true' : 'false', title: ayuda || null, onclick: () => alCambiar(v),
    }, t)));
  }

  function seccionDiseno() {
    const otros = ![40, 60, 80].includes(d.diametro);
    return seccion('Diseño', null,
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Tamaño'),
        h('div', { class: 'filas filas--centro' },
          chips([[40, '40 mm'], [60, '60 mm'], [80, '80 mm'], ['otro', 'Otro']], otros ? 'otro' : d.diametro,
            cambio((v) => { d.diametro = v === 'otro' ? 70 : v; }, { redibujar: true })),
          // Mientras escribes (un 1 antes del 100) no se genera una esfera de otra medida.
          otros ? campo({ etiqueta: 'Diámetro', tipo: 'entero', valor: d.diametro, sufijo: h('i', {}, 'mm'), ancho: 'mini',
            alCambiar: (v) => { if (v >= 40 && v <= 110 && v !== d.diametro) cambio(() => { d.diametro = v; })(); } }) : null)),
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Patrón'),
        chips(PATRONES, d.patron, cambio((v) => { d.patron = v; }, { redibujar: true }))),
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Gancho'),
        chips([['corona', 'Corona clásica'], ['argolla', 'Argolla']], d.gancho, cambio((v) => { d.gancho = v; }, { redibujar: true }))));
  }

  function seccionNombre() {
    if (esPlana()) {
      return seccion('Nombre', 'La tipografía; los nombres van en la lista de abajo.', h('div', { class: 'filas filas--centro' },
        botonTipografia(buscar(estado, d.fuente), nombrePrevia() || 'Sofía', async () => {
          const id = await elegirTipografia({ estado, guardar, actual: d.fuente, muestra: nombrePrevia() || 'Sofía' });
          if (id) cambio(() => { d.fuente = id; }, { redibujar: true })();
        })));
    }
    const estilo = ESTILOS.find((e) => e[0] === d.estilo);
    return seccion('Nombre', estilo[2],
      h('div', { class: 'grupo' }, chips(ESTILOS, d.estilo, cambio((v) => { d.estilo = v; d.previa = 0; }, { redibujar: true }))),
      d.estilo === 'sin' ? null : h('div', { class: 'filas filas--centro' },
        botonTipografia(buscar(estado, d.fuente), nombrePrevia() || 'Sofía', async () => {
          const id = await elegirTipografia({ estado, guardar, actual: d.fuente, muestra: nombrePrevia() || 'Sofía' });
          if (id) cambio(() => { d.fuente = id; }, { redibujar: true })();
        }),
        d.estilo === 'medallon' ? h('label', { class: 'interruptor' },
          h('input', { type: 'checkbox', checked: d.borde, onchange: (e) => cambio(() => { d.borde = e.target.checked; })() }),
          'Borde del color de las letras') : null));
  }

  function seccionLista() {
    if (sinNombre()) {
      return seccion('Cantidad', null, h('div', { class: 'filas' },
        campo({ etiqueta: '¿Cuántas esferas?', tipo: 'entero', valor: d.cantidad, min: 1, ancho: 'medio', alCambiar: cambio((v) => { d.cantidad = Math.min(200, v); }) })));
    }
    const lista = nombres();
    const area = h('textarea', {
      class: 'lista-nombres', rows: Math.min(10, Math.max(4, lista.length + 1)), spellcheck: 'false',
      placeholder: 'Un nombre por renglón', oninput: (e) => {
        d.nombres = e.target.value; guardar(); lote = null;
        pintarFichasNombres();
        programarVista();
      },
    }, d.nombres);
    const fichas = h('div', { class: 'chips chips--nombres' });
    function pintarFichasNombres() {
      const n = nombres();
      if (d.previa >= n.length) d.previa = 0;
      const muestra = formulario.querySelector('.tipo-boton__muestra');
      if (muestra) muestra.textContent = (nombrePrevia() || 'Sofía').replace('/', ' ');
      if (esPlana()) editor.refrescar();
      fichas.replaceChildren(
        h('span', { class: 'chips__titulo' }, n.length ? `${n.length} ${n.length === 1 ? cfg.palabra : cfg.plural} · ver:` : 'Escribe al menos un nombre'),
        ...n.map((nom, i) => h('button', {
          type: 'button', class: `chip-opcion chip-opcion--chica${i === d.previa ? ' chip-opcion--activa' : ''}`,
          onclick: () => { d.previa = i; guardar(); pintarFichasNombres(); programarVista(0); },
        }, nom.replace('/', ' '))));
    }
    pintarFichasNombres();
    return seccion('Nombres', `Un nombre por renglón: sale ${cfg.palabra === 'esfera' ? 'una' : 'un'} ${cfg.palabra} por cada uno. Usa / para partir en dos renglones (Familia/Pérez).`,
      area, fichas);
  }

  function seccionColores() {
    if (!estado.filamentos.length) {
      return seccion('Colores', null, h('p', { class: 'vacio' }, 'Primero agrega tus rollos en Configuración.'),
        h('div', { class: 'botones' }, boton('Ir a Configuración', () => ir('configuracion'), 'boton--suave')));
    }
    const opciones = estado.filamentos.map((f) => [f.id, nombreRollo(f)]);
    const fila = (etiqueta, clave, extra = []) => h('div', { class: 'color-fila' },
      h('span', { class: 'muestra muestra--grande', style: `background:${colorDe(d.colores[clave] || d.colores.esfera)}` }),
      selector({ etiqueta, valor: d.colores[clave], opciones: [...extra, ...opciones], ancho: 'grande',
        alCambiar: cambio((v) => { d.colores[clave] = v; }, { redibujar: true }) }));
    const sinColor = estado.filamentos.every((f) => !f.colorHex || f.colorHex.toLowerCase() === '#d9d4cb');
    const notaColor = sinColor ? h('p', { class: 'nota' }, 'Tus rollos todavía no tienen color. Ponle el color real a cada uno en Configuración para que la vista previa se vea igual.') : null;
    if (esPlana()) {
      const usados = new Set(d.plana.elementos.map((e) => e.color));
      const todoIgual = usados.size === 1 ? [...usados][0] : '';
      return seccion('Colores rápidos', 'Para pintar elemento por elemento, tócalo en el diseño.',
        notaColor,
        h('div', { class: 'lista' },
          h('div', { class: 'color-fila' },
            h('span', { class: 'muestra muestra--grande', style: `background:${colorDe(d.coloresPlana.fondo)}` }),
            selector({ etiqueta: 'Fondo', valor: d.coloresPlana.fondo, opciones, ancho: 'grande',
              alCambiar: cambio((v) => { d.coloresPlana.fondo = v; }, { redibujar: true }) })),
          h('div', { class: 'color-fila' },
            h('span', { class: 'muestra muestra--grande', style: `background:${todoIgual ? colorDe(todoIgual) : 'conic-gradient(#b3261e 0 33%, #c9971c 0 66%, #1f5c3a 0)'}` }),
            selector({ etiqueta: 'Todo lo de encima (nombre, dibujos y borde)', valor: todoIgual, opciones: [...(todoIgual ? [] : [['', 'Varios colores']]), ...opciones], ancho: 'grande',
              alCambiar: cambio((v) => { if (!v) return; d.coloresPlana.diseno = v; d.plana.elementos.forEach((e) => { e.color = v; }); }, { redibujar: true }) }))));
    }
    return seccion('Colores', 'Cada pieza sale asignada a su rollo en el 3MF.',
      notaColor,
      h('div', { class: 'lista' },
        fila('Esfera', 'esfera'),
        fila('Parte de abajo', 'abajo', [['', 'Igual que la esfera']]),
        d.estilo === 'medallon' ? fila('Fondo del medallón', 'fondo') : null,
        d.estilo === 'medallon' ? fila('Letras y borde', 'letras') : null));
  }

  function seccionAvanzado() {
    return h('details', { class: 'tarjeta seccion avanzado', open: avanzadoAbierto, ontoggle: (e) => { avanzadoAbierto = e.target.open; } },
      h('summary', {}, 'Ajustes de impresión'),
      esPlana() ? h('div', { class: 'filas' },
        campo({ etiqueta: 'Piezas por placa', tipo: 'entero', valor: d.maximo, ancho: 'chico', ayuda: '0 = llenar la placa',
          alCambiar: cambio((v) => { d.maximo = v; }) }),
        campo({ etiqueta: 'Grosor del fondo', tipo: 'milesimas', valor: Math.round((d.plana.grosor || 2.4) * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: 'Múltiplo de 0.2 mm',
          alCambiar: cambio((v) => { d.plana.grosor = Math.min(4, Math.max(1.6, Math.round(v / 200) / 5)); }) })) :
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Piezas por placa', tipo: 'entero', valor: d.maximo, ancho: 'chico', ayuda: '0 = llenar la placa',
          alCambiar: cambio((v) => { d.maximo = v; }) }),
        campo({ etiqueta: 'Pared', tipo: 'milesimas', valor: Math.round(d.pared * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: '1.6 mm',
          alCambiar: cambio((v) => { d.pared = Math.min(3, Math.max(1.2, v / 1000)); }) }),
        campo({ etiqueta: 'Holgura de la ceja', tipo: 'milesimas', valor: Math.round(d.holgura * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: 'Más si no entra; menos si queda floja',
          alCambiar: cambio((v) => { d.holgura = Math.min(0.5, Math.max(0.05, v / 1000)); }) }),
        campo({ etiqueta: 'Alto de las letras', tipo: 'milesimas', valor: Math.round(d.alto * 1000), sufijo: h('i', {}, 'mm'), ancho: 'chico', ayuda: '0.8 mm',
          alCambiar: cambio((v) => { d.alto = Math.min(2, Math.max(0.4, v / 1000)); }) })));
  }

  // ——— Vista previa ———
  function programarVista(espera = 450) {
    version++;
    if (generando) { cancelarTodo(); generando = false; }
    clearTimeout(temporizador);
    pintarSegmento();
    temporizador = setTimeout(() => (vista === 'esfera' ? mostrarEsfera() : mostrarPlacas()), espera);
  }

  function ponerEstado(texto, tipo = '') {
    estadoCaja.className = `visor__estado${tipo ? ' visor__estado--' + tipo : ''}`;
    estadoCaja.replaceChildren(...(Array.isArray(texto) ? texto : [texto]).filter(Boolean));
  }
  const barra = (hechas, total) => h('span', { class: 'progreso' }, h('span', { style: `width:${Math.round((hechas / total) * 100)}%` }));

  async function mostrarEsfera() {
    const v = version;
    const nombre = nombrePrevia();
    ponerEstado([h('span', { class: 'girando' }), 'Generando vista previa…']);
    try {
      const piezas = [];
      const avisos = new Set();
      for (const parte of partes()) {
        const r = await generarOpcional(nombre, parte);
        if (v !== version) return;
        if (!r) { avisos.add(AVISO_VACIO); continue; }
        r.avisos.forEach((a) => avisos.add(a));
        piezas.push({ malla: r.malla, color: rolloDeParte(parte)?.colorHex || '#c8322b', matriz: eco(r, 'armado') });
      }
      if (!visor) visor = crearVisor(visorCaja);
      visor.mostrar(piezas);
      ponerEstado(avisos.size ? [icono('alerta'), [...avisos][0]] : (nombre ? `Vista previa: ${nombre.replace('/', ' ')}` : 'Vista previa'), avisos.size ? 'aviso' : '');
    } catch (e) {
      if (e.cancelado || v !== version) return;
      console.error(e, e.log);
      ponerEstado([icono('alerta'), `No se pudo generar: ${e.message}`], 'error');
    }
  }

  // Genera todas las piezas del lote (una vez por pieza distinta) y las acomoda en placas.
  async function generarLote() {
    if (lote) return lote;
    const v = version;
    const lista = nombres();
    if (!lista.length) throw new Error('Escribe al menos un nombre.');
    if (!estado.filamentos.length) throw new Error('Primero agrega tus rollos en Configuración.');
    generando = true;
    const objetos = new Map();
    const copias = [];
    const tareas = [];
    for (const [i, nombre] of lista.entries()) {
      if (esPlana()) { tareas.push({ i, nombre, parte: 'plana' }); continue; }
      for (const parte of partes()) {
        if (parte === 'medallon_letras') continue; // va dentro del objeto del medallón
        tareas.push({ i, nombre, parte });
      }
    }
    const total = tareas.length;
    let hechas = 0;
    try {
      for (const t of tareas) {
        ponerEstado([barra(hechas, total), `Generando piezas ${hechas + 1} de ${total}…`]);
        let idObjeto, objeto;
        if (t.parte === 'plana') {
          const piezas = [];
          for (const parte of partes()) {
            const r = await generarOpcional(t.nombre, parte);
            if (v !== version) return null;
            if (!r) continue;
            const rr = rolloDeParte(parte);
            piezas.push({ nombre: parte === 'base' ? 'Fondo' : `Capa ${rr?.color || ''}`.trim(), malla: r.malla, rollo: rr });
          }
          idObjeto = `plana:${t.nombre}`;
          objeto = { id: idObjeto, nombre: `${cfg.piezaPlana} ${t.nombre.replace('/', ' ')}`.trim(), partes: piezas };
        } else if (t.parte === 'medallon_base') {
          const base = await generarParte(t.nombre, 'medallon_base');
          const letras = await generarOpcional(t.nombre, 'medallon_letras');
          if (v !== version) return null;
          idObjeto = `medallon:${t.nombre}`;
          objeto = { id: idObjeto, nombre: `Medallón ${t.nombre.replace('/', ' ')}`, partes: [
            { nombre: 'Fondo', malla: base.malla, rollo: rolloDeParte('medallon_base') },
            ...(letras ? [{ nombre: 'Letras', malla: letras.malla, rollo: rolloDeParte('medallon_letras') }] : [])] };
        } else {
          const r = await generarParte(t.nombre, t.parte);
          if (v !== version) return null;
          const { parametros: p } = await parametros(t.nombre, t.parte);
          idObjeto = `${t.parte}:${p.nombre}`;
          const titulo = t.parte === 'arriba' ? 'Esfera arriba' : 'Esfera abajo';
          objeto = { id: idObjeto, nombre: p.nombre && p.nombre !== 'X' ? `${titulo} ${p.nombre.replace('/', ' ')}` : titulo,
            partes: [{ nombre: titulo, malla: r.malla, rollo: rolloDeParte(t.parte) }] };
        }
        if (!objetos.has(idObjeto)) objetos.set(idObjeto, objeto);
        const grupo = t.parte === 'plana' ? 'planas' : t.parte === 'medallon_base' ? 'medallones' : `esfera:${objeto.partes[0].rollo?.id}`;
        copias.push({ objeto: idObjeto, grupo });
        hechas++;
      }
      const nombresGrupo = {};
      for (const c of copias) {
        if (c.grupo === 'medallones') nombresGrupo[c.grupo] = 'Medallones';
        else if (c.grupo === 'planas') nombresGrupo[c.grupo] = cfg.grupoPlana;
        else nombresGrupo[c.grupo] = `Esferas · ${rollo(c.grupo.split(':')[1])?.color || 'color'}`;
      }
      const armado = armarLote({
        objetos: [...objetos.values()], copias, nombresGrupo,
        cama: estado.config.impresora.cama || { x: 330, y: 320 }, maximo: d.maximo,
      });
      if (v !== version) return null;
      lote = armado;
      return lote;
    } finally {
      generando = false;
    }
  }

  async function mostrarPlacas() {
    const v = version;
    try {
      const l = await generarLote();
      if (!l || v !== version) return;
      if (placaVista >= l.placas.length) placaVista = 0;
      if (!visor) visor = crearVisor(visorCaja);
      visor.mostrar(l.piezasDePlaca(placaVista).map((p) => ({ malla: p.malla, color: p.rollo?.colorHex || '#c8322b', matriz: p.matriz })),
        { cama: estado.config.impresora.cama || { x: 330, y: 320 } });
      const pl = l.placas[placaVista];
      ponerEstado([
        l.placas.length > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', title: 'Placa anterior',
          onclick: () => { placaVista = (placaVista + l.placas.length - 1) % l.placas.length; mostrarPlacas(); } }, '‹') : null,
        `Placa ${placaVista + 1} de ${l.placas.length} · ${pl.nombre} · ${pl.piezas.length} pieza${pl.piezas.length === 1 ? '' : 's'}`,
        l.placas.length > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', title: 'Placa siguiente',
          onclick: () => { placaVista = (placaVista + 1) % l.placas.length; mostrarPlacas(); } }, '›') : null,
      ]);
      pintarResumen();
    } catch (e) {
      if (e.cancelado || v !== version) return;
      console.error(e, e.log);
      ponerEstado([icono('alerta'), e.message], 'error');
    }
  }

  function pintarSegmento() {
    segmento.replaceChildren(
      h('button', { type: 'button', class: vista === 'esfera' ? 'activo' : '', onclick: () => { if (vista !== 'esfera') { vista = 'esfera'; programarVista(0); } } }, icono(cfg.icono), Palabra),
      h('button', { type: 'button', class: vista === 'placas' ? 'activo' : '', onclick: () => { if (vista !== 'placas') { vista = 'placas'; placaVista = 0; programarVista(0); } } }, icono('placas'), 'Placas'));
    pintarResumen();
  }

  function pintarResumen() {
    const n = nombres().length;
    const filas = [h('div', {}, h('small', {}, Plural), h('b', {}, String(n)))];
    if (lote) {
      const gramos = lote.gramos.reduce((s, g) => s + g.gramos, 0);
      filas.push(h('div', {}, h('small', {}, 'Placas'), h('b', {}, String(lote.placas.length))));
      filas.push(h('div', {}, h('small', {}, 'Filamento aprox.'), h('b', {}, `${Math.ceil(gramos)} g`)));
      const c = cotizacion();
      if (c && !c.error) filas.push(h('div', {}, h('small', {}, 'Precio sugerido c/u'), h('b', {}, pesos(c.porPieza))));
    }
    resumenCaja.replaceChildren(h('div', { class: 'resumen' }, filas));
    pintarFicha();
  }

  function pintarFicha() {
    const lineas = lote ? lote.filamentos.map((f) => h('li', {},
      h('span', { class: 'muestra', style: `background:${f.rollo?.colorHex || '#ccc'}` }),
      `Filamento ${f.numero}: ${nombreRollo(f.rollo)}`)) : [];
    const pasosPlanas = [
      'Antes de abrirlo, sincroniza el AMS Lite en Bambu Studio para que la lista tenga tus rollos. Si la lista tiene menos filamentos de los que usa el archivo, Bambu Studio pone todo en el filamento 1.',
      'Abre el 3MF. Si avisa que solo carga la geometría, está bien: los colores y las placas sí vienen.',
      `Perfil Pez Lab · Plano multicolor: capa 0.20 mm (el fondo mide ${d.plana.grosor || 2.4} mm y el diseño 1.0 mm, así el cambio de color cae justo entre capas), 3 paredes, relleno 15 %, planchado en la cara de arriba y sin soportes.`,
      `Con 2 colores cambia de color una sola vez por placa. Cada color extra arriba del fondo agrega cambios en las 5 capas del diseño; mientras más ${cfg.plural} metas en la misma placa, menos purga toca a cada una.`,
      cfg.pasoFinal,
    ];
    fichaCaja.replaceChildren(h('details', { class: 'ficha' },
      h('summary', {}, 'Cómo imprimirlas'),
      esPlana() ? h('ol', {}, pasosPlanas.map((t) => h('li', {}, t))) : h('ol', {},
        h('li', {}, 'Antes de abrirlo, sincroniza el AMS Lite en Bambu Studio para que la lista tenga tus 4 rollos. Si la lista tiene menos filamentos de los que usa el archivo, Bambu Studio pone todo en el filamento 1.'),
        h('li', {}, 'Abre el 3MF. Si avisa que solo carga la geometría, está bien: los colores y las placas sí vienen.'),
        h('li', {}, 'Usa el perfil Pez Lab · Esfera: capa 0.20 mm, 2 paredes, relleno 0 a 15 %, sin soportes y borde de adherencia (brim) de 3 mm en todas las piezas: las mitades de abajo se apoyan en una orilla de 1 mm y sin brim se pueden despegar.'),
        h('li', {}, 'Placas de medallones: capa 0.20 mm para que el cambio de color caiga justo entre capas (fondo 1.2 mm, letras 0.8 mm). Solo cambia de color una vez por placa.'),
        h('li', {}, 'Antes de imprimir, revisa que cada filamento esté en el rollo correcto del AMS.'),
        h('li', {}, 'Para armar: mete la ceja de abajo en la esfera hasta que asiente. Si queda floja, una gota de pegamento; el medallón va pegado en su asiento.')),
      lineas.length ? h('ul', { class: 'ficha__filamentos' }, lineas) : h('p', { class: 'vacio' }, 'Genera las placas para ver qué rollo va en cada filamento.'),
      lote && lote.filamentos.length > 4 ? h('p', { class: 'nota' }, `Este diseño usa ${lote.filamentos.length} rollos y el AMS Lite tiene 4 lugares: tendrás que cambiar un rollo a mano.`) : null));
  }

  // ——— Cotizar, 3MF y STL ———
  function cotizacion() {
    if (!lote) return null;
    const gramos = lote.gramos.filter((g) => g.rollo);
    const total = gramos.reduce((s, g) => s + g.gramos, 0);
    const entrada = {
      filamentos: gramos.map((g) => ({ filamentoId: g.rollo.id, gramos: Math.ceil(g.gramos) })),
      minutosImpresion: Math.ceil((total / GRAMOS_POR_HORA) * 60),
      minutosManual: (esPlana() ? 1 : 2) * nombres().length,
      piezas: nombres().length,
      extras: [],
      usarComision: false,
    };
    try { return { entrada, ...cotizar(entrada, estado.config, estado.filamentos) }; } catch (e) { return { error: e.message }; }
  }

  async function conLote(fn) {
    try {
      const l = await generarLote();
      if (!l) return;
      pintarResumen();
      if (vista === 'esfera') ponerEstado(`Listo: ${l.placas.length} placa${l.placas.length === 1 ? '' : 's'}`);
      await fn(l);
    } catch (e) {
      if (e.cancelado) return;
      console.error(e, e.log);
      ponerEstado([icono('alerta'), e.message], 'error');
      aviso(e.message);
    }
  }

  const titulo = () => {
    const n = nombres().length;
    if (esPlana()) return n === 1 ? `${cfg.piezaPlana} ${nombres()[0].replace('/', ' ')}`.trim() : `${cfg.grupoPlana} (${n} nombres)`;
    return sinNombre() ? `Esferas ${d.diametro} mm (${n})` : (n === 1 ? `Esfera ${nombres()[0].replace('/', ' ')}` : `Esferas navideñas (${n} nombres)`);
  };

  function descargar(bytes, nombre, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    a.download = nombre.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  const descargar3MF = () => conLote(async (l) => {
    ponerEstado([h('span', { class: 'girando' }), 'Armando el 3MF…']);
    const bytes = await l.crear3MF(titulo());
    descargar(bytes, `${titulo()}.3mf`, 'model/3mf');
    // En la vista de placas se regresa a las flechas para recorrerlas.
    if (vista === 'placas' && lote === l) mostrarPlacas();
    else ponerEstado(`3MF listo: ${l.placas.length} placa${l.placas.length === 1 ? '' : 's'}, ${l.filamentos.length} filamento${l.filamentos.length === 1 ? '' : 's'}`);
    aviso('3MF descargado');
  });

  const descargarSTL = () => conLote(async (l) => {
    const archivos = [];
    for (const o of l.proyecto.objetos) for (const p of o.partes) {
      const nombre = `${o.nombre}${o.partes.length > 1 ? ' - ' + p.nombre : ''}.stl`.replace(/[\\/:*?"<>|]/g, '-');
      if (!archivos.some((a) => a.nombre === nombre)) archivos.push({ nombre, datos: escribirSTL(p.malla, nombre) });
    }
    descargar(await crearZip(archivos), `${titulo()} (STL).zip`, 'application/zip');
    aviso('STL descargados en un .zip');
  });

  const mandarACotizar = () => conLote(async () => {
    const c = cotizacion();
    if (!c || c.error) { aviso(c?.error || 'No se pudo cotizar'); return; }
    if (estado.borrador?.sinGuardar && !(await confirmar(`La calculadora tiene una cotización sin guardar. ¿Reemplazarla con estas ${cfg.plural}?`, 'Reemplazar'))) return;
    estado.borrador = {
      id: null, nombre: titulo(), ...c.entrada, origen: { generador: clave }, sinGuardar: true,
    };
    guardar();
    aviso(`Tiempo estimado ${horasMinutos(c.entrada.minutosImpresion)}: cámbialo por el real al laminar`);
    ir('calculadora');
  });

  // ——— Armar la pantalla ———
  pintarFormulario();
  pintarSegmento();
  cont.append(
    h('h1', { class: 'titulo-herr' }, cfg.titulo),
    h('p', { class: 'subtitulo' }, cfg.subtitulo),
    h('div', { class: 'generador' },
      formulario,
      h('aside', { class: 'tarjeta gen-panel' },
        segmento,
        visorCaja,
        estadoCaja,
        resumenCaja,
        h('div', { class: 'botones botones--panel' },
          boton([icono('descargar'), 'Descargar 3MF'], descargar3MF, 'boton--acento boton--ancho'),
          boton([icono('calculadora'), 'Cotizar'], mandarACotizar, 'boton--suave'),
          boton('STL', descargarSTL, 'boton--suave')),
        fichaCaja)));
  programarVista(0);

  // Al salir de la herramienta se apaga el visor.
  // Lo que se estaba calculando se cancela para que no le quite el motor a la siguiente herramienta.
  const observador = new MutationObserver(() => {
    if (!cont.isConnected) {
      observador.disconnect(); clearTimeout(temporizador);
      version++; generando = false; cancelarTodo();
      if (visor) visor.destruir();
    }
  });
  observador.observe(document.getElementById('principal') || document.body, { childList: true });
}
