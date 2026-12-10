// Cuentas de Rollos y pedidos: gramos que quedan, pedidos, cobros y ganancias.
// Dinero en centavos, porcentajes en centésimas y peso en gramos (igual que la calculadora).
import { nuevoId } from '../../nucleo/datos.js';
import { costoFilamento } from '../../nucleo/calculos.js';

export const ESTADOS = [
  ['pendiente', 'Pendiente'],
  ['imprimiendo', 'Imprimiendo'],
  ['listo', 'Listo'],
  ['entregado', 'Entregado'],
  ['cancelado', 'Cancelado'],
];
export const ACTIVOS = ['pendiente', 'imprimiendo', 'listo'];
export const POCO_FILAMENTO = 150; // g: de aquí para abajo, avisa que se acaba
const MAX_MOVIMIENTOS = 400;

export const restanteDe = (r) => (Number.isFinite(r?.restanteG) ? r.restanteG : r?.pesoG || 0);
export const nombreRollo = (r) => (r ? `${r.tipo || ''} ${r.color || ''}`.trim() : 'Rollo borrado');

// ——— Fechas (día local, "AAAA-MM-DD") ———
export const hoyTexto = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const aFecha = (t) => { const [a, m, d] = String(t).split('-').map(Number); return new Date(a, m - 1, d); };
/** Días que faltan para una fecha (negativo = ya pasó). null si no hay fecha. */
export function diasPara(fecha, hoy = new Date()) {
  if (!fecha) return null;
  const a = aFecha(fecha), b = aFecha(hoyTexto(hoy));
  return Math.round((a - b) / 86400000);
}

// ——— Pedido a partir de una cotización guardada ———
/** Precio, costo y gramos de una cotización, escalados a las piezas del pedido. */
export function datosDeCotizacion(reg, piezas) {
  const r = reg.resultado, e = reg.entrada || {};
  const base = Math.max(1, r.piezas || 1);
  const f = Math.max(1, piezas || 1) / base;
  return {
    precioC: (r.porPieza || 0) * Math.max(1, piezas || 1),
    costoC: Math.round((r.costo || 0) * f),
    trabajoC: Math.round((r.trabajo || 0) * f),
    comisionPorcC: r.comisionC || 0,
    gramos: (e.filamentos || []).filter((x) => x.filamentoId && x.gramos > 0)
      .map((x) => ({ filamentoId: x.filamentoId, gramos: Math.round(x.gramos * f) })),
  };
}

export function nuevoPedido(datos = {}) {
  return {
    id: nuevoId(), cliente: '', contacto: '', descripcion: '', cotizacionId: null, piezas: 1,
    precioC: 0, pagadoC: 0, costoC: 0, trabajoC: 0, comisionPorcC: 0, gramos: [],
    articulos: [], descuentoC: 0, folio: null,
    estado: 'pendiente', entrega: '', creado: new Date().toISOString(), entregado: null, descontado: false, notas: '',
    ...datos,
  };
}

// ——— Lo que pidieron y tickets ———
/** Importe de un renglón: cantidad × precio de cada uno. */
export const importe = (a) => Math.round((a.cantidad || 0) * (a.precioC || 0));
/** Renglones con algo escrito y cantidad. */
export const articulosValidos = (articulos) => (articulos || []).filter((a) => String(a.que || '').trim() && a.cantidad > 0);
export const sumaArticulos = (articulos) => articulosValidos(articulos).reduce((s, a) => s + importe(a), 0);

/** Pone en el pedido lo que sale de sus artículos: precio (suma − descuento), piezas y descripción. */
export function aplicarArticulos(p) {
  const arts = articulosValidos(p.articulos);
  if (!arts.length) return p;
  p.precioC = Math.max(0, sumaArticulos(arts) - (p.descuentoC || 0));
  p.piezas = arts.reduce((s, a) => s + a.cantidad, 0);
  p.descripcion = arts.map((a) => `${a.cantidad > 1 ? `${a.cantidad} ` : ''}${a.que.trim()}`).join(', ');
  return p;
}

/** Siguiente número de ticket (folio). */
export function siguienteFolio(estado) {
  estado.config.folio = (estado.config.folio || 0) + 1;
  return estado.config.folio;
}
export const textoFolio = (n) => String(n || 0).padStart(4, '0');
export const NEGOCIO = { nombre: 'Sanielle 3D', contacto: '', nota: '¡Gracias por tu compra!' };

/** Todo lo que va en el ticket de un pedido. */
export function datosTicket(p, negocio = NEGOCIO) {
  const arts = articulosValidos(p.articulos);
  let renglones, subtotalC, descuentoC;
  if (arts.length) {
    renglones = arts.map((a) => ({ que: a.que.trim(), cantidad: a.cantidad, precioC: a.precioC, importeC: importe(a) }));
    subtotalC = renglones.reduce((s, r) => s + r.importeC, 0);
    descuentoC = Math.max(0, subtotalC - (p.precioC || 0));
  } else {
    // Pedido de antes (o de una cotización): un solo renglón con sus piezas.
    const n = Math.max(1, p.piezas || 1);
    const exacto = (p.precioC || 0) % n === 0;
    renglones = [{ que: p.descripcion || 'Pedido', cantidad: n, precioC: exacto ? (p.precioC || 0) / n : null, importeC: p.precioC || 0 }];
    subtotalC = p.precioC || 0;
    descuentoC = 0;
  }
  const totalC = p.precioC || 0;
  const pagadoC = Math.min(totalC, p.pagadoC || 0);
  return {
    negocio: { ...NEGOCIO, ...negocio },
    folio: textoFolio(p.folio), fecha: p.creado ? new Date(p.creado) : new Date(),
    cliente: p.cliente || '', contacto: p.contacto || '', entrega: p.entrega || '', notas: p.notas || '',
    renglones, subtotalC, descuentoC, totalC, pagadoC, restaC: Math.max(0, totalC - pagadoC),
    cancelado: p.estado === 'cancelado',
  };
}

/** El ticket en texto, para mandarlo por WhatsApp. */
export function textoTicket(t, pesos, fecha) {
  const l = [];
  l.push(`*${t.negocio.nombre}*`);
  if (t.negocio.contacto) l.push(t.negocio.contacto);
  l.push(`Ticket ${t.folio} · ${fecha(t.fecha)}`);
  if (t.cliente) l.push(`Cliente: ${t.cliente}`);
  if (t.entrega) l.push(`Entrega: ${t.entrega}`);
  l.push('');
  for (const r of t.renglones) {
    l.push(`${r.cantidad} × ${r.que}${r.precioC != null && r.cantidad > 1 ? ` (${pesos(r.precioC)} c/u)` : ''} … ${pesos(r.importeC)}`);
  }
  l.push('');
  if (t.descuentoC) { l.push(`Subtotal: ${pesos(t.subtotalC)}`); l.push(`Descuento: −${pesos(t.descuentoC)}`); }
  l.push(`*Total: ${pesos(t.totalC)}*`);
  if (t.pagadoC && t.restaC) { l.push(`Anticipo: ${pesos(t.pagadoC)}`); l.push(`*Resta: ${pesos(t.restaC)}*`); }
  else if (t.pagadoC >= t.totalC && t.totalC > 0) l.push('Pagado ✓');
  if (t.negocio.nota) { l.push(''); l.push(t.negocio.nota); }
  return l.join('\n');
}

/** Comisión, ganancia y lo que falta por cobrar de un pedido. */
export function cuentas(p) {
  const comision = Math.round(((p.precioC || 0) * (p.comisionPorcC || 0)) / 10000);
  return {
    comision,
    ganancia: (p.precioC || 0) - comision - (p.costoC || 0),
    falta: p.estado === 'cancelado' ? 0 : Math.max(0, (p.precioC || 0) - (p.pagadoC || 0)),
  };
}

// ——— Filamento ———
/** Anota un movimiento. Se guardan los últimos 400, pero nunca se tiran los de pedidos ya descontados
 *  que todavía no se entregan: con ellos se regresa el filamento si el pedido se cancela o se borra. */
export function anotar(estado, mov) {
  const vivos = new Set((estado.pedidos || []).filter((p) => p.descontado && p.estado !== 'entregado').map((p) => p.id));
  estado.consumos = [{ id: nuevoId(), fecha: new Date().toISOString(), ...mov }, ...(estado.consumos || [])]
    .filter((m, i) => i < MAX_MOVIMIENTOS || (m.pedidoId && vivos.has(m.pedidoId)));
}
/**
 * Resta gramos a un rollo. Si no alcanza y hay rollos de repuesto, abre uno nuevo.
 * → { rollo, gramos, abrioNuevo }
 */
export function usar(estado, filamentoId, gramos, motivo = '', pedidoId = null) {
  const r = estado.filamentos.find((x) => x.id === filamentoId);
  if (!r || !(gramos > 0)) return null;
  let quedan = restanteDe(r);
  let abrioNuevo = false;
  if (quedan < gramos && (r.repuestos || 0) > 0) { quedan += r.pesoG || 1000; r.repuestos -= 1; abrioNuevo = true; }
  // Si no alcanzó, el rollo queda en 0 y se avisa cuánto faltó (seguro pusiste otro sin registrarlo).
  const falto = Math.max(0, gramos - quedan);
  r.restanteG = Math.max(0, quedan - gramos);
  // falto se anota para que, al regresar, solo vuelva lo que de verdad se quitó del rollo.
  anotar(estado, { filamentoId, gramos, motivo, pedidoId, abrioNuevo, ...(falto ? { falto } : {}) });
  return { rollo: r, gramos, abrioNuevo, falto };
}
/** Descuenta de los rollos el filamento de un pedido (solo una vez). */
export function descontar(estado, p) {
  if (p.descontado) return [];
  const hechos = (p.gramos || []).map((g) => usar(estado, g.filamentoId, g.gramos, `Pedido: ${p.cliente || p.descripcion || 'sin nombre'}`, p.id)).filter(Boolean);
  p.descontado = true;
  return hechos;
}
/** Regresa a los rollos lo que se descontó por un pedido (al cancelarlo o borrarlo). */
export function regresar(estado, p) {
  if (!p.descontado) return 0;
  let total = 0;
  for (const m of (estado.consumos || []).filter((x) => x.pedidoId === p.id)) {
    const r = estado.filamentos.find((x) => x.id === m.filamentoId);
    // Si el rollo no alcanzaba, se quitó menos de lo pedido: solo regresa lo que se quitó.
    const tomado = Math.max(0, m.gramos - (m.falto || 0));
    if (r) {
      let quedan = restanteDe(r) + tomado;
      if (m.abrioNuevo && quedan >= (r.pesoG || 1000)) { quedan -= r.pesoG || 1000; r.repuestos = (r.repuestos || 0) + 1; }
      r.restanteG = quedan;
    }
    total += tomado;
  }
  estado.consumos = (estado.consumos || []).filter((x) => x.pedidoId !== p.id);
  p.descontado = false;
  return total;
}
/** Tamaños comunes de rollo, en gramos. */
export const TAMANOS = [[250, '250 g'], [500, '½ kg'], [1000, '1 kg'], [2000, '2 kg'], [3000, '3 kg']];
export const MATERIALES = ['PLA', 'PLA mate', 'PLA seda', 'PETG', 'TPU', 'ABS', 'ASA'];

/** Un rollo que acabas de comprar: lleno, con su precio y tamaño. */
export function rolloComprado(datos = {}) {
  const pesoG = Math.max(1, Math.round(datos.pesoG || 1000));
  return {
    id: nuevoId(), marca: '', tipo: 'PLA', acabado: '', color: 'Nuevo', colorHex: '#d9d4cb', precioC: 0, envioC: 0,
    ...datos, pesoG, restanteG: datos.restanteG ?? pesoG, repuestos: datos.repuestos || 0,
  };
}

/** Lo que cuesta el filamento de unas líneas { filamentoId, gramos }. */
export function costoDeGramos(filamentos, lineas) {
  return (lineas || []).reduce((s, g) => s + costoFilamento(filamentos.find((r) => r.id === g.filamentoId), g.gramos), 0);
}

/** Junta líneas del mismo rollo y quita las vacías. */
export function limpiarLineas(lineas) {
  const m = new Map();
  for (const g of lineas || []) {
    const gramos = Math.round(Number(g.gramos) || 0);
    if (!g.filamentoId || gramos <= 0) continue;
    m.set(g.filamentoId, (m.get(g.filamentoId) || 0) + gramos);
  }
  return [...m].map(([filamentoId, gramos]) => ({ filamentoId, gramos }));
}

/**
 * Anotar lo que imprimiste (sin pedido): "hice 20 llaveros y gasté 80 g de rojo y 15 g de blanco".
 * porPieza: los gramos son de una pieza y se multiplican por las piezas.
 * → lista de lo que se restó a cada rollo (igual que descontar).
 */
export function anotarImpresion(estado, { que = '', piezas = 1, lineas = [], porPieza = false }) {
  const n = Math.max(1, Math.round(piezas || 1));
  const motivo = `${n > 1 ? `${n} × ` : ''}${que.trim() || 'Impresión'}`;
  return limpiarLineas(lineas)
    .map((g) => usar(estado, g.filamentoId, porPieza ? g.gramos * n : g.gramos, motivo))
    .filter(Boolean);
}

/** Pones un rollo nuevo: queda lleno y baja uno de repuesto. */
export function rolloNuevo(estado, r) {
  r.restanteG = r.pesoG || 1000;
  if ((r.repuestos || 0) > 0) r.repuestos -= 1;
  anotar(estado, { filamentoId: r.id, gramos: 0, motivo: 'Rollo nuevo' });
}
/** Lo que pesa en la báscula menos el carrete vacío. */
export const gramosPorPeso = (pesoConCarrete, carreteG) => Math.max(0, Math.round(pesoConCarrete - carreteG));

/** Gramos que necesitan los pedidos que todavía no se imprimen, por rollo. */
export function necesidades(pedidos) {
  const m = new Map();
  for (const p of pedidos) {
    if (p.descontado || !ACTIVOS.includes(p.estado)) continue;
    for (const g of p.gramos || []) m.set(g.filamentoId, (m.get(g.filamentoId) || 0) + g.gramos);
  }
  return m;
}
/** Cómo va cada rollo: lo que queda, lo que piden los pedidos y si alcanza. */
export function estadoRollos(estado) {
  const nec = necesidades(estado.pedidos || []);
  return estado.filamentos.map((r) => {
    const quedan = restanteDe(r);
    const necesita = nec.get(r.id) || 0;
    const total = quedan + (r.repuestos || 0) * (r.pesoG || 1000);
    return { rollo: r, quedan, necesita, falta: Math.max(0, necesita - total), poco: quedan < POCO_FILAMENTO };
  });
}

// ——— Ganancias ———
const mesDe = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
/** Lo vendido en un mes (cuenta cuando se entrega). mes = "AAAA-MM". */
export function resumenMes(pedidos, mes) {
  const r = { mes, pedidos: 0, piezas: 0, ventas: 0, costo: 0, trabajo: 0, comision: 0, ganancia: 0 };
  for (const p of pedidos) {
    if (p.estado !== 'entregado' || !p.entregado || mesDe(p.entregado) !== mes) continue;
    const c = cuentas(p);
    r.pedidos += 1; r.piezas += p.piezas || 0; r.ventas += p.precioC || 0;
    r.costo += p.costoC || 0; r.trabajo += p.trabajoC || 0; r.comision += c.comision; r.ganancia += c.ganancia;
  }
  return r;
}
/** Los últimos n meses, del más reciente al más viejo. */
export function ultimosMeses(pedidos, hoy = new Date(), n = 6) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    return resumenMes(pedidos, mesDe(d.toISOString()));
  });
}
export const porCobrar = (pedidos) => pedidos.reduce((s, p) => s + cuentas(p).falta, 0);

// ——— Exportar ———
/** Pedidos en CSV (se abre en Excel con acentos bien). */
export function pedidosCSV(pedidos, rollos) {
  const n = (c) => (c / 100).toFixed(2);
  const campo = (v) => { const t = String(v ?? ''); return /[",\r\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const filas = [['Cliente', 'Contacto', 'Qué es', 'Piezas', 'Estado', 'Entrega', 'Entregado', 'Precio', 'Pagado', 'Falta', 'Costo', 'Comisión', 'Ganancia', 'Filamento', 'Notas']];
  for (const p of pedidos) {
    const c = cuentas(p);
    // Un pedido cancelado no deja ganancia ni comisión: así, al sumar la columna en Excel, no se infla.
    if (p.estado === 'cancelado') { c.ganancia = 0; c.comision = 0; }
    const fil = (p.gramos || []).map((g) => `${g.gramos} g ${nombreRollo(rollos.find((r) => r.id === g.filamentoId))}`).join(' + ');
    filas.push([p.cliente, p.contacto, p.descripcion, p.piezas, (ESTADOS.find((e) => e[0] === p.estado) || [])[1], p.entrega,
      p.entregado ? hoyTexto(new Date(p.entregado)) : '', n(p.precioC), n(p.pagadoC || 0), n(c.falta), n(p.costoC || 0), n(c.comision), n(c.ganancia), fil, p.notas]);
  }
  return '﻿' + filas.map((f) => f.map(campo).join(',')).join('\r\n');
}
