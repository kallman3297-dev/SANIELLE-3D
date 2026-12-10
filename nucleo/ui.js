// Piezas de interfaz que comparten todas las herramientas.
import { aEntero, aTexto } from './dinero.js';

// h('div', {class:'x', onclick:fn}, hijo1, 'texto', ...)
export function h(etiqueta, atributos = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const hijo of hijos.flat()) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
  return el;
}

function mostrar(valor, tipo, decimales) {
  if (tipo === 'texto') return valor ?? '';
  if (tipo === 'entero') return String(valor || 0);
  const t = aTexto(valor || 0, decimales);
  if (tipo === 'pesos') return t;
  return t.replace(/0+$/, '').replace(/\.$/, ''); // 10.00 → 10 · 3.50 → 3.5
}

// Campo numérico que guarda enteros escalados (centavos, centésimas, milésimas).
// tipo: 'pesos' | 'porcentaje' | 'entero' | 'milesimas' | 'texto'
export function campo({ etiqueta, valor, alCambiar, tipo = 'pesos', ayuda, sufijo, prefijo, ancho, min = 0 }) {
  const decimales = { pesos: 2, porcentaje: 2, milesimas: 3, entero: 0, texto: null }[tipo];
  const input = h('input', {
    type: 'text',
    value: mostrar(valor, tipo, decimales),
    inputmode: tipo === 'texto' ? null : (decimales ? 'decimal' : 'numeric'),
    autocomplete: 'off',
    spellcheck: 'false',
    oninput: (e) => {
      if (tipo === 'texto') { alCambiar(e.target.value); return; }
      const n = aEntero(e.target.value, decimales);
      const valido = n !== null && n >= min;
      e.target.closest('.campo').classList.toggle('con-error', !valido);
      if (valido) alCambiar(n);
    },
    onfocus: (e) => e.target.select(),
  });
  return h('label', { class: `campo${ancho ? ' campo--' + ancho : ''}` },
    h('span', { class: 'campo__etiqueta' }, etiqueta),
    h('span', { class: 'campo__caja' },
      prefijo ?? (tipo === 'pesos' ? h('i', {}, '$') : null),
      input,
      sufijo ?? (tipo === 'porcentaje' ? h('i', {}, '%') : null)),
    ayuda ? h('small', { class: 'campo__ayuda' }, ayuda) : null);
}

export function selector({ etiqueta, valor, opciones, alCambiar, ayuda, ancho }) {
  const sel = h('select', { onchange: (e) => alCambiar(e.target.value) },
    opciones.map(([v, t]) => h('option', { value: v, selected: v === valor }, t)));
  return h('label', { class: `campo${ancho ? ' campo--' + ancho : ''}` },
    h('span', { class: 'campo__etiqueta' }, etiqueta),
    h('span', { class: 'campo__caja' }, sel),
    ayuda ? h('small', { class: 'campo__ayuda' }, ayuda) : null);
}

export function boton(texto, onclick, clase = '') {
  return h('button', { type: 'button', class: `boton ${clase}`.trim(), onclick }, texto);
}

export function seccion(titulo, descripcion, ...contenido) {
  return h('section', { class: 'tarjeta seccion' },
    h('header', { class: 'seccion__cabeza' },
      h('h2', {}, titulo),
      descripcion ? h('p', {}, descripcion) : null),
    ...contenido);
}

// Confirmación propia (más bonita que la del navegador).
export function confirmar(mensaje, textoSi = 'Sí, continuar') {
  return new Promise((ok) => {
    // Con Esc (o el botón "atrás") el diálogo se cierra sin botón: cuenta como "Cancelar".
    let si = false;
    const d = h('dialog', { class: 'dialogo' },
      h('p', {}, mensaje),
      h('div', { class: 'dialogo__botones' },
        boton('Cancelar', () => d.close(), 'boton--suave'),
        boton(textoSi, () => { si = true; d.close(); }, 'boton--peligro')));
    d.addEventListener('close', () => { d.remove(); ok(si); });
    document.body.append(d);
    d.showModal();
  });
}

// Elegir una opción de una lista (por ejemplo, qué placa importar).
// opciones: [{ titulo, detalle, imagen }] → regresa el índice elegido o null.
export function elegir(mensaje, opciones) {
  return new Promise((ok) => {
    let elegido = null;
    const d = h('dialog', { class: 'dialogo dialogo--ancho' },
      h('p', {}, mensaje),
      h('div', { class: 'opciones' }, opciones.map((o, i) => h('button', {
        type: 'button', class: 'opcion', onclick: () => { elegido = i; d.close(); },
      },
      o.imagen ? h('img', { src: o.imagen, alt: '' }) : null,
      h('strong', {}, o.titulo),
      o.detalle ? h('small', {}, o.detalle) : null))),
      h('div', { class: 'dialogo__botones' }, boton('Cancelar', () => d.close(), 'boton--suave')));
    d.addEventListener('close', () => { d.remove(); ok(elegido); });
    document.body.append(d);
    d.showModal();
  });
}

let avisoTimer;
export function aviso(texto) {
  let el = document.querySelector('.aviso');
  if (!el) { el = h('div', { class: 'aviso', role: 'status' }); document.body.append(el); }
  el.textContent = texto;
  el.classList.add('aviso--visible');
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => el.classList.remove('aviso--visible'), 2200);
}
