// ¿Cabe en la cama? Sueltas un STL o 3MF y te dice si cabe, a qué escala, cuántas por placa,
// cuánto filamento y tiempo (estimados), te las acomoda en placas y lo manda a cotizar.
import { h, campo, selector, boton, seccion, aviso, confirmar } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { horasMinutos } from '../../nucleo/dinero.js';
import { cotizar } from '../../nucleo/calculos.js';
import { leerSTL, transformar } from '../../nucleo/motor3d/malla.js';
import { leer3MF } from '../../nucleo/motor3d/leer3mf.js';
import { crearVisor } from '../../nucleo/motor3d/visor.js';
import { armarLote, densidadDe } from '../../nucleo/motor3d/lote.js';
import { centrar, medir, escalarMedidas, estimarGramos, revisarCama, maximoPorPlaca, matrizPieza } from './estimar.js';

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

// Revisa el STL antes de leerlo, para dar un aviso claro si viene vacío, cortado o no es STL.
function leerSTLRevisado(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 15) throw new Error('El archivo está vacío.');
  // Algunos programas ponen espacios o una marca (BOM) antes de "solid" en el STL de texto.
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  while (i < bytes.length && i < 200 && [0x20, 0x09, 0x0a, 0x0d].includes(bytes[i])) i++;
  const inicio = new TextDecoder().decode(bytes.subarray(i, Math.min(bytes.length, i + 400)));
  const tamanoBinario = bytes.length >= 84 ? 84 + new DataView(buffer).getUint32(80, true) * 50 : Infinity;
  if (inicio.startsWith('solid') && inicio.includes('facet') && tamanoBinario !== bytes.length) return leerSTL(bytes.subarray(i));
  if (tamanoBinario > bytes.length) throw new Error('No parece un STL o está incompleto. Vuelve a descargarlo o exportarlo.');
  return leerSTL(bytes);
}

const RELLENOS = [[0.1, '10 %'], [0.15, '15 %'], [0.2, '20 %'], [0.4, '40 %'], [1, '100 %']];
let contador = 0;

export function montar(cont, { estado, guardar, ir }) {
  estado.cabe = { relleno: 0.15, gramosHora: 18, ...(estado.cabe || {}) };
  const d = estado.cabe;
  const cama = () => estado.config.impresora.cama || { x: 330, y: 320, z: 325 };
  const rollo = (id) => estado.filamentos.find((r) => r.id === id) || estado.filamentos[0];

  // Los modelos viven solo mientras está abierta la herramienta (pueden ser muy pesados para guardarlos).
  const modelos = [];
  let elegido = null;
  let vista = 'modelo';
  let placaVista = 0;
  let lote = null;
  let visor = null;

  const formulario = h('div', { class: 'gen-form' });
  const segmento = h('div', { class: 'segmentado', role: 'tablist' });
  const visorCaja = h('div', { class: 'visor' });
  const estadoCaja = h('div', { class: 'visor__estado' });
  const resumenCaja = h('div');
  const ponerEstado = (nodos, tipo = '') => {
    estadoCaja.className = `visor__estado${tipo ? ' visor__estado--' + tipo : ''}`;
    estadoCaja.replaceChildren(...[].concat(nodos).filter(Boolean));
  };

  // ——— Cuentas de cada modelo ———
  function calcular(m) {
    const med = escalarMedidas(m.base, m.escala);
    const r = revisarCama(med.tamano, cama());
    m.girar = r.girar; // si solo cabe de lado, se gira 90° sobre la cama
    m.revision = r;
    m.medidas = med;
    const enCama = m.girar ? { ...med, tamano: [med.tamano[1], med.tamano[0], med.tamano[2]] } : med;
    m.porPlaca = r.cabe ? maximoPorPlaca(enCama, cama()) : 0;
    m.gramos = estimarGramos(med, { relleno: d.relleno, densidad: densidadDe(rollo(m.rollo)) });
    m.minutos = (m.gramos / Math.max(1, d.gramosHora)) * 60;
  }
  const recalcularTodo = () => { for (const m of modelos) calcular(m); lote = null; };

  // ——— Abrir archivos ———
  async function abrir(archivos) {
    const lista = [...archivos].filter((f) => /\.(stl|3mf)$/i.test(f.name));
    if (!lista.length) { aviso('Suelta archivos .stl o .3mf'); return; }
    ponerEstado([h('span', { class: 'girando' }), `Abriendo ${lista.length === 1 ? lista[0].name : `${lista.length} archivos`}…`]);
    for (const f of lista) {
      try {
        const buffer = await f.arrayBuffer();
        const base = f.name.replace(/\.(stl|3mf)$/i, '');
        const piezas = /\.stl$/i.test(f.name) ? [{ nombre: base, malla: leerSTLRevisado(buffer) }]
          : (await leer3MF(buffer)).map((p, i, todas) => ({ ...p, nombre: todas.length > 1 ? `${base} · ${p.nombre}` : base }));
        let agregadas = 0;
        for (const p of piezas) {
          if (!p.malla.indices.length) continue;
          agregadas++;
          const malla = centrar(p.malla);
          const m = { id: ++contador, nombre: p.nombre, malla, base: medir(malla), escala: 1, copias: 1, rollo: estado.filamentos[0]?.id, girar: false };
          calcular(m);
          modelos.push(m);
          elegido = m;
        }
        if (!agregadas) throw new Error('No trae ninguna pieza (¿está vacío o dañado?).');
      } catch (e) {
        console.error(e);
        aviso(`${f.name}: ${e.message}`);
      }
    }
    lote = null;
    vista = 'modelo';
    pintarTodo();
  }

  // ——— Placas ———
  function armar() {
    if (lote) return lote;
    const validos = modelos.filter((m) => m.revision.cabe);
    if (!validos.length) return null;
    const objetos = validos.map((m) => ({
      id: `m${m.id}`, nombre: m.nombre,
      partes: [{ nombre: m.nombre, malla: transformar(m.malla, matrizPieza(m.escala, m.girar)), rollo: rollo(m.rollo) }],
    }));
    const copias = validos.flatMap((m) => Array.from({ length: Math.max(1, m.copias) }, () => ({ objeto: `m${m.id}`, grupo: 'todo' })));
    lote = armarLote({ objetos, copias, nombresGrupo: { todo: 'Piezas' }, cama: cama(), maximo: 0 });
    return lote;
  }

  // ——— Vista ———
  function pintarSegmento() {
    const b = (id, ic, t) => h('button', { type: 'button', class: vista === id ? 'activo' : '', onclick: () => { if (vista !== id) { vista = id; pintarSegmento(); pintarVista(); } } }, icono(ic), t);
    segmento.replaceChildren(b('modelo', 'cubo', 'Pieza'), b('placas', 'placas', 'Placas'));
  }
  function pintarVista() {
    if (!modelos.length) {
      visorCaja.replaceChildren(h('div', { class: 'vitral-vacio' }, icono('cubo'), h('p', {}, 'Suelta un STL o 3MF para ver si cabe.')));
      visor = null;
      ponerEstado('Sin piezas todavía');
      return;
    }
    if (!visor) { visorCaja.replaceChildren(); visor = crearVisor(visorCaja); }
    const c = cama();
    if (vista === 'modelo') {
      const m = elegido || modelos[0];
      // En medio de la cama, para ver qué tanto ocupa.
      const enMedio = [[1, 0, 0, c.x / 2], [0, 1, 0, c.y / 2], [0, 0, 1, 0], [0, 0, 0, 1]];
      visor.mostrar([{ malla: transformar(m.malla, matrizPieza(m.escala, m.girar)), color: rollo(m.rollo)?.colorHex || '#c8322b', matriz: enMedio }], { cama: c });
      const [x, y, z] = m.medidas.tamano;
      ponerEstado(m.revision.cabe
        ? `${m.nombre} · ${x.toFixed(0)} × ${y.toFixed(0)} × ${z.toFixed(0)} mm${m.girar ? ' · girada 90° para que quepa' : ''}`
        : [icono('alerta'), `${m.nombre}: ${m.revision.motivo}`], m.revision.cabe ? '' : 'error');
      return;
    }
    try {
      const l = armar();
      if (!l) { ponerEstado([icono('alerta'), 'Ninguna pieza cabe todavía: ajústalas a la cama.'], 'error'); return; }
      if (placaVista >= l.placas.length) placaVista = 0;
      visor.mostrar(l.piezasDePlaca(placaVista).map((p) => ({ malla: p.malla, color: p.rollo?.colorHex || '#c8322b', matriz: p.matriz })), { cama: c });
      const pl = l.placas[placaVista];
      ponerEstado([
        l.placas.length > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', title: 'Placa anterior',
          onclick: () => { placaVista = (placaVista + l.placas.length - 1) % l.placas.length; pintarVista(); } }, '‹') : null,
        `Placa ${placaVista + 1} de ${l.placas.length} · ${pl.piezas.length} pieza${pl.piezas.length === 1 ? '' : 's'}`,
        l.placas.length > 1 ? h('button', { type: 'button', class: 'boton boton--icono boton--flecha', title: 'Placa siguiente',
          onclick: () => { placaVista = (placaVista + 1) % l.placas.length; pintarVista(); } }, '›') : null,
      ]);
    } catch (e) {
      console.error(e);
      ponerEstado([icono('alerta'), e.message], 'error');
    }
  }

  function totales() {
    const validos = modelos.filter((m) => m.revision.cabe);
    const piezas = validos.reduce((s, m) => s + m.copias, 0);
    const gramos = validos.reduce((s, m) => s + m.gramos * m.copias, 0);
    const minutos = validos.reduce((s, m) => s + m.minutos * m.copias, 0);
    return { validos, piezas, gramos, minutos };
  }
  // Acomodar muchas copias tarda (200 cubos ≈ 2 s): las placas se cuentan un momento después,
  // para no trabar la pantalla a cada tecla.
  let temporizadorPlacas = null;
  function contarPlacas(destino) {
    try { const l = armar(); destino.textContent = l ? String(l.placas.length) : '—'; } catch { destino.textContent = '!'; }
  }
  function pintarResumen() {
    clearTimeout(temporizadorPlacas);
    if (!modelos.length) { resumenCaja.replaceChildren(); return; }
    const t = totales();
    const placas = h('b', {}, '…');
    if (lote) contarPlacas(placas);
    else temporizadorPlacas = setTimeout(() => contarPlacas(placas), 400);
    resumenCaja.replaceChildren(h('div', { class: 'resumen' },
      h('div', {}, h('small', {}, 'Piezas'), h('b', {}, String(t.piezas))),
      h('div', {}, h('small', {}, 'Placas'), placas),
      h('div', {}, h('small', {}, 'Filamento (aprox.)'), h('b', {}, `${Math.ceil(t.gramos)} g`)),
      h('div', {}, h('small', {}, 'Tiempo (aprox.)'), h('b', {}, horasMinutos(Math.ceil(t.minutos))))),
    h('p', { class: 'nota' }, 'Gramos y tiempo son estimados (±20 %). Para cobrar exacto, lamina en Bambu Studio y arrastra el .gcode.3mf a la Calculadora.'));
  }

  // ——— Formulario ———
  function tarjetaModelo(m) {
    const r = m.revision;
    const [x, y, z] = m.medidas.tamano;
    const opcionesRollo = estado.filamentos.map((f) => [f.id, `${f.tipo} ${f.color}`]);
    const cambiar = (fn) => (v) => { fn(v); calcular(m); lote = null; elegido = m; pintarTodo(); };
    return h('article', { class: `modelo${m === elegido ? ' modelo--elegido' : ''}${r.cabe ? '' : ' modelo--no'}`, onclick: (e) => {
      if (e.target.closest('input, select, button')) return;
      elegido = m; vista = 'modelo'; pintarSegmento(); pintarModelos(); pintarVista();
    } },
      h('div', { class: 'modelo__cabeza' },
        h('div', {}, h('strong', {}, m.nombre),
          h('span', {}, `${x.toFixed(1)} × ${y.toFixed(1)} × ${z.toFixed(1)} mm${m.escala !== 1 ? ` (al ${Math.round(m.escala * 100)} %)` : ''}`)),
        h('button', { type: 'button', class: 'boton boton--icono borrar', title: 'Quitar', onclick: () => {
          modelos.splice(modelos.indexOf(m), 1);
          if (elegido === m) elegido = modelos[0] || null;
          lote = null; pintarTodo();
        } }, icono('borrar'))),
      h('div', { class: 'modelo__estado' },
        r.cabe
          ? h('span', { class: 'dato dato--bien' }, icono('ok'), m.girar ? ' Cabe girándola 90°' : ' Cabe')
          : h('span', { class: 'dato dato--tarde' }, icono('alerta'), ` ${r.motivo}`),
        r.cabe ? h('span', { class: 'dato' }, m.porPlaca >= 150 ? 'Más de 150 por placa' : `Hasta ${m.porPlaca} por placa`) : null,
        h('span', { class: 'dato' }, `≈ ${m.gramos.toFixed(0)} g · ${horasMinutos(Math.max(1, Math.round(m.minutos)))} c/u`),
        !r.cabe || m.escala !== 1 ? boton(r.cabe ? 'Tamaño original' : `Ajustar a la cama (${Math.floor(r.escalaMax * m.escala * 100)} %)`, () => {
          m.escala = r.cabe ? 1 : Math.floor(m.escala * r.escalaMax * 100) / 100;
          calcular(m); lote = null; elegido = m; pintarTodo();
        }, r.cabe ? 'boton--suave boton--chico' : 'boton--acento boton--chico') : null),
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Escala', tipo: 'entero', valor: Math.round(m.escala * 100), sufijo: h('i', {}, '%'), ancho: 'chico', min: 5,
          alCambiar: cambiar((v) => { m.escala = Math.min(1000, Math.max(5, v)) / 100; }) }),
        campo({ etiqueta: 'Copias', tipo: 'entero', valor: m.copias, min: 1, ancho: 'chico',
          alCambiar: cambiar((v) => { m.copias = Math.min(200, Math.max(1, v)); }) }),
        selector({ etiqueta: 'Rollo', valor: m.rollo, opciones: opcionesRollo, ancho: 'medio',
          alCambiar: cambiar((v) => { m.rollo = v; }) })));
  }

  const listaModelos = h('div', { class: 'modelos' });
  function pintarModelos() { sinPerderFoco(listaModelos, () => listaModelos.replaceChildren(...modelos.map(tarjetaModelo))); }

  function seccionArchivos() {
    const entrada = h('input', { type: 'file', accept: '.stl,.3mf', multiple: true, hidden: true, onchange: (e) => { abrir(e.target.files); e.target.value = ''; } });
    const zona = h('div', { class: 'zona-imagen', ondragover: (e) => { e.preventDefault(); zona.classList.add('zona-imagen--encima'); },
      ondragleave: () => zona.classList.remove('zona-imagen--encima'),
      ondrop: (e) => { e.preventDefault(); zona.classList.remove('zona-imagen--encima'); abrir(e.dataTransfer.files); } },
    icono('cubo'),
    h('div', {},
      h('strong', {}, 'Arrastra aquí tus STL o 3MF'),
      h('small', {}, 'De MakerWorld, de un cliente o tuyos. Puedes soltar varios a la vez.'),
      h('div', { class: 'botones' }, boton([icono('subir'), 'Elegir archivos'], () => entrada.click(), 'boton--acento'))),
    entrada);
    return seccion('Piezas', 'Te digo si cabe en la cama, cuántas caben por placa y cuánto filamento usan.', zona, listaModelos);
  }

  function seccionAjustes() {
    return seccion('Cómo la imprimes', 'Para el estimado de gramos y tiempo.',
      h('div', { class: 'grupo' }, h('span', { class: 'campo__etiqueta' }, 'Relleno'),
        h('div', { class: 'chips' }, RELLENOS.map(([v, t]) => h('button', {
          type: 'button', class: `chip-opcion${v === d.relleno ? ' chip-opcion--activa' : ''}`,
          onclick: () => { d.relleno = v; guardar(); recalcularTodo(); pintarTodo(); },
        }, t)))),
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Gramos por hora', tipo: 'entero', valor: d.gramosHora, sufijo: h('i', {}, 'g/h'), ancho: 'chico',
          ayuda: 'La A2L con PLA hace unos 15 a 25 g/h. Ajústalo comparando con tus .gcode.3mf', min: 5,
          alCambiar: (v) => { d.gramosHora = Math.min(60, Math.max(5, v)); guardar(); recalcularTodo(); pintarTodo(); } })));
  }

  function pintarTodo() {
    pintarModelos();
    pintarSegmento();
    pintarVista();
    pintarResumen();
  }

  // ——— Descargas y cotizar ———
  function descargar(bytes, nombre, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    a.download = nombre.replace(/[\\/:*?"<>|]/g, '-');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const titulo = () => {
    const t = totales();
    return t.validos.length === 1 ? `${t.validos[0].nombre}${t.piezas > 1 ? ` (${t.piezas})` : ''}` : `Piezas acomodadas (${t.piezas})`;
  };
  async function descargar3MF() {
    try {
      const l = armar();
      if (!l) { aviso('Ninguna pieza cabe todavía'); return; }
      ponerEstado([h('span', { class: 'girando' }), 'Armando el 3MF…']);
      descargar(await l.crear3MF(titulo()), `${titulo()}.3mf`, 'model/3mf');
      ponerEstado(`3MF listo: ${l.placas.length} placa${l.placas.length === 1 ? '' : 's'}`);
      aviso('3MF descargado');
    } catch (e) {
      console.error(e);
      aviso(e.message);
    }
  }
  async function mandarACotizar() {
    const t = totales();
    if (!t.validos.length) { aviso('Primero agrega una pieza que quepa'); return; }
    const porRollo = new Map();
    for (const m of t.validos) porRollo.set(m.rollo, (porRollo.get(m.rollo) || 0) + m.gramos * m.copias);
    const entrada = {
      filamentos: [...porRollo].map(([id, g]) => ({ filamentoId: id, gramos: Math.ceil(g) })),
      minutosImpresion: Math.ceil(t.minutos),
      minutosManual: 10,
      piezas: Math.max(1, t.piezas),
      extras: [],
      usarComision: false,
    };
    try { cotizar(entrada, estado.config, estado.filamentos); } catch (e) { aviso(e.message); return; }
    if (estado.borrador?.sinGuardar && !(await confirmar('La calculadora tiene una cotización sin guardar. ¿Reemplazarla con estas piezas?', 'Reemplazar'))) return;
    estado.borrador = { id: null, nombre: titulo(), ...entrada, origen: { generador: 'cabe' }, sinGuardar: true };
    guardar();
    aviso('Estimado mandado a la Calculadora: ajústalo con los datos reales al laminar.');
    ir('calculadora');
  }

  // ——— Pantalla ———
  formulario.replaceChildren(seccionArchivos(), seccionAjustes());
  cont.append(
    h('h1', { class: 'titulo-herr' }, '¿Cabe en la cama?'),
    h('p', { class: 'subtitulo' }, `Suelta un STL o 3MF: te digo si cabe en la cama de ${cama().x} × ${cama().y} × ${cama().z || 325} mm, a qué escala, cuántas caben por placa y cuánto cuesta más o menos.`),
    h('div', { class: 'generador' },
      formulario,
      h('aside', { class: 'tarjeta gen-panel' },
        segmento, visorCaja, estadoCaja, resumenCaja,
        h('div', { class: 'botones botones--panel' },
          boton([icono('descargar'), 'Descargar 3MF acomodado'], descargar3MF, 'boton--acento boton--ancho'),
          boton([icono('calculadora'), 'Cotizar'], mandarACotizar, 'boton--suave')))));
  pintarTodo();
  // Soltar archivos en cualquier parte de la pantalla también funciona.
  cont.addEventListener('dragover', (e) => e.preventDefault());
  cont.addEventListener('drop', (e) => { if (!e.defaultPrevented) { e.preventDefault(); abrir(e.dataTransfer.files); } });
  const observador = new MutationObserver(() => {
    if (!cont.isConnected) { observador.disconnect(); clearTimeout(temporizadorPlacas); visor?.destruir(); }
  });
  observador.observe(document.getElementById('principal') || document.body, { childList: true });
}
