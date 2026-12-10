// Ticket de un pedido: una imagen con el logo de Sanielle 3D para mandar por WhatsApp o imprimir,
// o el mismo ticket en texto.
import { h, campo, boton, aviso } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { pesos } from '../../nucleo/dinero.js';
import { datosTicket, textoTicket, textoFolio, siguienteFolio, NEGOCIO } from './pedidos.js';

const AZUL = '#3c44b2', AZUL_OSCURO = '#1d2266', ROSA = '#c23f74', ROSA_CLARO = '#f8c8d4', ROSA_SUAVE = '#fdeef3';
const GRIS = '#636892', LINEA = '#d9dbee', VERDE = '#0f6e7a';
const LETRA = '-apple-system, "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif';
const ANCHO = 760; // px de la imagen (se ve a la mitad en pantalla: nítida en el iPhone)

const fechaLarga = (d) => d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
const fechaEntrega = (t) => {
  const [a, m, d] = t.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
};

let logo = null;
function cargarLogo() {
  if (!logo) {
    logo = new Promise((ok) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ok(null); // sin logo, el ticket sale igual
      i.src = new URL('../../logo.png', import.meta.url).href;
    });
  }
  return logo;
}

/** Parte un texto en renglones que quepan en `ancho`. */
function partir(ctx, texto, ancho) {
  const palabras = String(texto).split(/\s+/).filter(Boolean);
  const lineas = [];
  let linea = '';
  for (const p of palabras) {
    const prueba = linea ? `${linea} ${p}` : p;
    if (ctx.measureText(prueba).width <= ancho || !linea) linea = prueba;
    else { lineas.push(linea); linea = p; }
  }
  if (linea) lineas.push(linea);
  return lineas.length ? lineas : [''];
}

function estrella(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function rectRedondo(ctx, x, y, w, alto, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + alto, r);
  ctx.arcTo(x + w, y + alto, x, y + alto, r);
  ctx.arcTo(x, y + alto, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function punteada(ctx, y, pad) {
  ctx.strokeStyle = LINEA; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(ANCHO - pad, y); ctx.stroke();
  ctx.setLineDash([]);
}

/** Dibuja el ticket; regresa hasta dónde llegó (para saber el alto). */
function dibujar(ctx, t, img) {
  const pad = 48, W = ANCHO;
  const texto = (s, x, y, { tam = 26, peso = 400, color = AZUL_OSCURO, alinear = 'left' } = {}) => {
    ctx.font = `${peso} ${tam}px ${LETRA}`; ctx.fillStyle = color; ctx.textAlign = alinear; ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, x, y);
  };
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, 100000);

  // Banda azul con el logo, el nombre y el contacto
  let y = 0;
  const logoTam = img ? 200 : 0;
  ctx.font = `700 42px ${LETRA}`;
  const nombre = partir(ctx, t.negocio.nombre || NEGOCIO.nombre, W - pad * 2);
  ctx.font = `400 25px ${LETRA}`;
  const contacto = t.negocio.contacto ? partir(ctx, t.negocio.contacto, W - pad * 2) : [];
  const banda = 40 + (img ? logoTam + 22 : 10) + nombre.length * 50 + contacto.length * 34 + 30;
  ctx.fillStyle = AZUL; ctx.fillRect(0, 0, W, banda);
  estrella(ctx, 90, 70, 22, ROSA_CLARO); estrella(ctx, 130, 118, 11, ROSA_CLARO);
  estrella(ctx, W - 96, banda - 80, 20, ROSA_CLARO); estrella(ctx, W - 140, banda - 118, 10, ROSA_CLARO);
  y = 40;
  if (img) { ctx.drawImage(img, (W - logoTam) / 2, y, logoTam, logoTam); y += logoTam + 22; } else y += 10;
  for (const l of nombre) { y += 42; texto(l, W / 2, y, { tam: 42, peso: 700, color: '#fff', alinear: 'center' }); y += 8; }
  for (const l of contacto) { y += 30; texto(l, W / 2, y, { tam: 25, color: ROSA_CLARO, alinear: 'center' }); y += 4; }
  y = banda;
  ctx.fillStyle = ROSA_CLARO; ctx.fillRect(0, y, W, 10);
  y += 10;

  // Folio, fecha y cliente
  y += 54;
  texto('TICKET', pad, y, { tam: 24, peso: 700, color: ROSA });
  texto(`No. ${t.folio}`, W - pad, y, { tam: 30, peso: 700, alinear: 'right' });
  y += 38;
  texto(fechaLarga(t.fecha), pad, y, { tam: 24, color: GRIS });
  if (t.cliente) {
    y += 52; texto('Cliente', pad, y, { tam: 22, color: GRIS });
    ctx.font = `700 30px ${LETRA}`;
    for (const l of partir(ctx, t.cliente, W - pad * 2)) { y += 38; texto(l, pad, y, { tam: 30, peso: 700 }); }
    if (t.contacto) { y += 32; texto(t.contacto, pad, y, { tam: 24, color: GRIS }); }
  }
  if (t.entrega) {
    y += 46; texto('Entrega', pad, y, { tam: 22, color: GRIS });
    y += 34; texto(fechaEntrega(t.entrega), pad, y, { tam: 27, peso: 600 });
  }

  // Lo que pidieron
  y += 34; punteada(ctx, y, pad);
  y += 40;
  texto('Cant.', pad, y, { tam: 20, peso: 600, color: GRIS });
  texto('Descripción', pad + 96, y, { tam: 20, peso: 600, color: GRIS });
  texto('Importe', W - pad, y, { tam: 20, peso: 600, color: GRIS, alinear: 'right' });
  const anchoQue = W - pad * 2 - 96 - 190;
  for (const r of t.renglones) {
    y += 46;
    texto(String(r.cantidad), pad + 20, y, { tam: 28, peso: 700, alinear: 'center' });
    texto(pesos(r.importeC), W - pad, y, { tam: 28, peso: 700, alinear: 'right' });
    ctx.font = `500 27px ${LETRA}`;
    partir(ctx, r.que, anchoQue).forEach((l, i) => { if (i) y += 34; texto(l, pad + 96, y, { tam: 27, peso: 500 }); });
    if (r.cantidad > 1 && r.precioC != null) { y += 30; texto(`${pesos(r.precioC)} c/u`, pad + 96, y, { tam: 22, color: GRIS }); }
  }
  y += 30; punteada(ctx, y, pad);

  // Cuentas
  const fila = (etq, valor, opc = {}) => { y += opc.alto || 42; texto(etq, pad, y, { tam: 26, color: opc.color || GRIS, peso: opc.peso || 400 }); texto(valor, W - pad, y, { tam: 26, color: opc.color || AZUL_OSCURO, peso: opc.peso || 600, alinear: 'right' }); };
  if (t.descuentoC) { fila('Subtotal', pesos(t.subtotalC)); fila('Descuento', `−${pesos(t.descuentoC)}`, { color: ROSA }); }
  y += 26;
  ctx.fillStyle = ROSA_SUAVE; rectRedondo(ctx, pad - 16, y, W - pad * 2 + 32, 84, 18); ctx.fill();
  texto('Total', pad + 4, y + 55, { tam: 32, peso: 700 });
  texto(pesos(t.totalC), W - pad - 4, y + 57, { tam: 44, peso: 800, color: AZUL, alinear: 'right' });
  y += 84;
  if (t.cancelado) {
    y += 56; texto('PEDIDO CANCELADO', W / 2, y, { tam: 30, peso: 800, color: '#c2361d', alinear: 'center' });
  } else if (t.totalC > 0 && t.restaC === 0) {
    y += 30;
    ctx.strokeStyle = VERDE; ctx.lineWidth = 4; rectRedondo(ctx, W / 2 - 120, y, 240, 64, 14); ctx.stroke();
    texto('PAGADO ✓', W / 2, y + 44, { tam: 30, peso: 800, color: VERDE, alinear: 'center' });
    y += 64;
  } else if (t.pagadoC > 0) {
    fila('Anticipo', pesos(t.pagadoC), { alto: 54 });
    fila('Resta por pagar', pesos(t.restaC), { color: ROSA, peso: 700 });
  } else {
    fila('Por pagar', pesos(t.restaC), { alto: 54, color: ROSA, peso: 700 });
  }

  if (t.notas) {
    y += 40;
    ctx.font = `400 23px ${LETRA}`;
    partir(ctx, `Nota: ${t.notas}`, W - pad * 2).forEach((l, i) => { if (i) y += 30; texto(l, pad, y, { tam: 23, color: GRIS }); });
  }

  // Mensaje final
  if (t.negocio.nota) {
    y += 44; punteada(ctx, y, pad);
    ctx.font = `600 28px ${LETRA}`;
    const lineas = partir(ctx, t.negocio.nota, W - pad * 2 - 100);
    y += 14;
    for (const l of lineas) { y += 38; texto(l, W / 2, y, { tam: 28, peso: 600, color: ROSA, alinear: 'center' }); }
    estrella(ctx, pad + 14, y - 12, 14, ROSA_CLARO); estrella(ctx, W - pad - 14, y - 12, 14, ROSA_CLARO);
  }
  return y + 48;
}

/** El ticket como imagen (canvas). */
export async function dibujarTicket(t) {
  const img = await cargarLogo();
  const prueba = document.createElement('canvas');
  prueba.width = ANCHO; prueba.height = 10;
  const alto = Math.ceil(dibujar(prueba.getContext('2d'), t, img));
  const c = document.createElement('canvas');
  c.width = ANCHO; c.height = alto;
  dibujar(c.getContext('2d'), t, img);
  return c;
}

/** Abre el ticket de un pedido: imagen, compartir, imprimir y tus datos. */
export function abrirTicket({ estado, pedido, guardar }) {
  if (!estado.config.negocio) estado.config.negocio = { ...NEGOCIO };
  const negocio = estado.config.negocio;
  if (!pedido.folio) { pedido.folio = siguienteFolio(estado); guardar(); }
  const imagen = h('img', { class: 'ticket__imagen', alt: `Ticket ${textoFolio(pedido.folio)}` });
  let blob = null;
  let turno = 0;
  async function generar() {
    const mio = ++turno;
    const c = await dibujarTicket(datosTicket(pedido, negocio));
    if (mio !== turno) return;
    imagen.src = c.toDataURL('image/png');
    blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
  let espera = null;
  const regenerar = () => { clearTimeout(espera); espera = setTimeout(() => { guardar(); generar(); }, 350); };

  const nombreArchivo = () => `Ticket ${textoFolio(pedido.folio)}${pedido.cliente ? ` ${pedido.cliente}` : ''}.png`.replace(/[\\/:*?"<>|]/g, '');
  function descargar() {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombreArchivo();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  // En el iPhone abre el menú de compartir (WhatsApp, Fotos, Archivos…); en la compu, lo descarga.
  async function compartirImagen() {
    if (!blob) { aviso('Espera tantito, se está armando el ticket'); return; }
    const archivo = new File([blob], nombreArchivo(), { type: 'image/png' });
    const tactil = matchMedia('(pointer: coarse)').matches;
    if (tactil && navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try { await navigator.share({ files: [archivo] }); } catch (e) { if (e.name !== 'AbortError') descargar(); }
    } else descargar();
  }
  async function compartirTexto() {
    const texto = textoTicket(datosTicket(pedido, negocio), pesos, (d) => d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }));
    const tactil = matchMedia('(pointer: coarse)').matches;
    if (tactil && navigator.share) {
      try { await navigator.share({ text: texto }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(texto); aviso('Ticket copiado: pégalo en WhatsApp'); } catch (e) { aviso('No se pudo copiar'); }
  }
  async function imprimir() {
    if (!imagen.src) return;
    const caja = h('div', { class: 'ticket-imprimir' }, h('img', { src: imagen.src, alt: '' }));
    document.body.append(caja);
    try { await caja.querySelector('img').decode(); } catch (e) { /* igual se imprime */ }
    const quitar = () => { caja.remove(); window.removeEventListener('afterprint', quitar); };
    window.addEventListener('afterprint', quitar);
    window.print();
  }

  const dlg = h('dialog', { class: 'dialogo dialogo--ticket' },
    h('header', { class: 'dialogo__cabeza' }, h('h2', {}, `Ticket ${textoFolio(pedido.folio)}`),
      h('p', {}, pedido.cliente || pedido.descripcion || '')),
    h('div', { class: 'ticket__vista' }, imagen),
    h('div', { class: 'ticket__acciones' },
      boton([icono('subir'), 'Mandar imagen'], compartirImagen, 'boton--acento'),
      boton([icono('texto'), 'Mandar como texto'], compartirTexto, 'boton--suave'),
      boton([icono('descargar'), 'Imprimir'], imprimir, 'boton--suave')),
    h('details', { class: 'ticket__datos' },
      h('summary', {}, 'Tus datos en el ticket'),
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Nombre del negocio', tipo: 'texto', valor: negocio.nombre, ancho: 'grande', alCambiar: (v) => { negocio.nombre = v; regenerar(); } }),
        campo({ etiqueta: 'WhatsApp, Instagram…', tipo: 'texto', valor: negocio.contacto, ancho: 'grande', ayuda: 'Sale abajo del nombre', alCambiar: (v) => { negocio.contacto = v; regenerar(); } }),
        campo({ etiqueta: 'Mensaje al final', tipo: 'texto', valor: negocio.nota, ancho: 'grande', alCambiar: (v) => { negocio.nota = v; regenerar(); } }))),
    h('div', { class: 'dialogo__botones' }, boton('Listo', () => dlg.close(), 'boton--suave')));
  dlg.addEventListener('close', () => { clearTimeout(espera); guardar(); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
  generar();
}
