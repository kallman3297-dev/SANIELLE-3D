// Rollos y pedidos: qué te encargaron, para cuándo, cuánto te deben, cuánto filamento queda y cuánto ganaste.
import { h, campo, selector, boton, seccion, confirmar, aviso } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { pesos, aTexto } from '../../nucleo/dinero.js';
import {
  ESTADOS, ACTIVOS, POCO_FILAMENTO, restanteDe, nombreRollo, hoyTexto, diasPara, datosDeCotizacion, nuevoPedido,
  cuentas, usar, descontar, regresar, rolloNuevo, gramosPorPeso, estadoRollos, ultimosMeses, porCobrar, pedidosCSV, anotar,
  TAMANOS, rolloComprado, costoDeGramos, limpiarLineas, anotarImpresion,
  importe, sumaArticulos, articulosValidos, aplicarArticulos, siguienteFolio, textoFolio,
} from './pedidos.js';
import { abrirTicket } from './ticket.js';

const TIPOS = ['PLA', 'PETG', 'TPU', 'ABS', 'ASA', 'Otro'];

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (m) => { const [a, n] = m.split('-').map(Number); return `${MESES[n - 1]} ${a}`; };
const fechaCorta = (t) => { const [a, m, d] = t.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }); };
const nombreEstado = (id) => (ESTADOS.find((e) => e[0] === id) || ESTADOS[0])[1];

function cuandoTexto(p) {
  if (p.estado === 'entregado' && p.entregado) {
    return { texto: new Date(p.entregado).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }), tarde: false, pronto: false, hecho: true };
  }
  if (!p.entrega) return null;
  const d = diasPara(p.entrega);
  const cuando = d === 0 ? 'hoy' : d === 1 ? 'mañana' : d === -1 ? 'ayer' : d > 0 ? `en ${d} días` : `hace ${-d} días`;
  const tarde = d < 0 && ACTIVOS.includes(p.estado);
  return { texto: `${fechaCorta(p.entrega)} · ${cuando}`, tarde, pronto: d >= 0 && d <= 2 && ACTIVOS.includes(p.estado) };
}

export function montar(cont, { estado, guardar, ir }) {
  if (!Array.isArray(estado.pedidos)) estado.pedidos = [];
  if (!Array.isArray(estado.consumos)) estado.consumos = [];
  let filtro = 'activos';

  const rollo = (id) => estado.filamentos.find((r) => r.id === id);
  const listaGramos = (gramos) => (gramos || []).map((g) => `${g.gramos} g ${rollo(g.filamentoId)?.color || '?'}`).join(' · ');
  // Lo que de verdad se quitó a los rollos por este pedido (lo que regresaría al cancelarlo).
  const loDescontado = (p) => listaGramos((estado.consumos || []).filter((m) => m.pedidoId === p.id && m.gramos > 0)
    .map((m) => ({ filamentoId: m.filamentoId, gramos: Math.max(0, m.gramos - (m.falto || 0)) }))) || listaGramos(p.gramos);
  const muestra = (r) => h('span', { class: 'muestra', style: `background:${r?.colorHex || '#ccc'}` });
  // Botones de opción (uno elegido); al tocar uno se marca sin volver a pintar lo demás.
  const opcionesChip = (opciones, valor, alElegir) => h('div', { class: 'chips' }, opciones.map(([v, t]) =>
    h('button', { type: 'button', class: `chip-opcion chip-opcion--chica${v === valor ? ' chip-opcion--activa' : ''}`, onclick: (e) => {
      e.currentTarget.parentElement.querySelectorAll('.chip-opcion').forEach((b) => b.classList.toggle('chip-opcion--activa', b === e.currentTarget));
      alElegir(v);
    } }, t)));
  function abrir(dlg) {
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  // Renglones de filamento: qué rollo y cuántos gramos (para anotar lo impreso y para pedidos sin cotización).
  function editorLineas(lineas, alCambiar, { minimo = 1 } = {}) {
    const caja = h('div', { class: 'lineas' });
    function pintarLineas() {
      caja.replaceChildren(
        ...lineas.map((g, i) => h('div', { class: 'linea' },
          selector({ etiqueta: 'Rollo', valor: g.filamentoId, ancho: 'grande',
            opciones: estado.filamentos.map((r) => [r.id, `${r.color}${r.tipo ? ` · ${r.tipo}` : ''} (quedan ${restanteDe(r)} g)`]),
            alCambiar: (v) => { g.filamentoId = v; alCambiar(); } }),
          campo({ etiqueta: 'Gramos', tipo: 'entero', valor: g.gramos, sufijo: h('i', {}, 'g'), ancho: 'chico',
            alCambiar: (v) => { g.gramos = v; alCambiar(); } }),
          lineas.length > minimo ? h('button', { type: 'button', class: 'boton boton--icono borrar', title: 'Quitar', 'aria-label': 'Quitar este color',
            onclick: () => { lineas.splice(i, 1); pintarLineas(); alCambiar(); } }, icono('borrar')) : null)),
        h('button', { type: 'button', class: 'boton boton--suave boton--chico lineas__mas', onclick: () => {
          const usados = new Set(lineas.map((x) => x.filamentoId));
          const libre = estado.filamentos.find((r) => !usados.has(r.id)) || estado.filamentos[0];
          lineas.push({ filamentoId: libre?.id, gramos: 0 });
          pintarLineas(); alCambiar();
          caja.querySelectorAll('.linea input')[lineas.length - 1]?.focus();
        } }, icono('mas'), lineas.length ? 'Otro color' : 'Agregar filamento'));
    }
    pintarLineas();
    return caja;
  }

  function avisarDescuento(hechos) {
    if (!hechos.length) return false;
    const nuevos = hechos.filter((x) => x.abrioNuevo).map((x) => x.rollo.color);
    const faltaron = hechos.filter((x) => x.falto > 0);
    aviso(`Se descontaron ${hechos.map((x) => `${x.gramos} g de ${x.rollo.color}`).join(', ')}${nuevos.length ? ` (rollo nuevo de ${nuevos.join(', ')})` : ''}`);
    if (faltaron.length) {
      setTimeout(async () => {
        const texto = `${faltaron.map((x) => `${x.rollo.color} no alcanzaba (faltaron ${x.falto} g)`).join('; ')} y quedó en 0 g. Si pusiste otro rollo, escribe cuánto le queda.`;
        if (await confirmar(texto, 'Ajustar ahora')) ajustarRollo(faltaron[0].rollo, 'ajustar');
      }, 400);
    }
    return true;
  }

  // ——— Cambiar el estado de un pedido ———
  // Regresa true si ya se mostró un aviso (el del filamento descontado).
  async function ponerEstado(p, nuevo) {
    if (p.estado === nuevo) return false;
    if (nuevo === 'cancelado' && p.descontado) {
      if (await confirmar(`¿Regresar a los rollos el filamento de este pedido (${loDescontado(p)})? Si ya lo imprimiste, di que no.`, 'Sí, regresarlo')) regresar(estado, p);
    }
    p.estado = nuevo;
    if (nuevo === 'entregado' && !p.entregado) p.entregado = new Date().toISOString();
    if (nuevo !== 'entregado') p.entregado = null;
    let avisado = false;
    if ((nuevo === 'listo' || nuevo === 'entregado') && !p.descontado) avisado = avisarDescuento(descontar(estado, p));
    guardar(); pintar();
    return avisado;
  }

  // ——— Formulario de pedido ———
  function editarPedido(original, pre = {}) {
    const p = original ? JSON.parse(JSON.stringify(original)) : nuevoPedido(pre.cotizacionId ? { cotizacionId: pre.cotizacionId } : {});
    const reg = () => estado.cotizaciones.find((c) => c.id === p.cotizacionId) || null;
    // Al editar, el precio solo se respeta si lo escribiste a mano; si es el de la cotización, se recalcula con las piezas.
    let precioManual = Boolean(original) && (!reg() || datosDeCotizacion(reg(), p.piezas).precioC !== p.precioC);
    let precioInput = null;
    let costoInput = null;
    let piezasTocadas = Boolean(original);
    // Sin cotización, el costo sale del filamento que pongas (si no lo escribiste a mano).
    let costoManual = Boolean(original) && !reg() && (p.costoC || 0) !== costoDeGramos(estado.filamentos, p.gramos);
    function costoDelFilamento() {
      if (reg() || costoManual) return;
      p.costoC = costoDeGramos(estado.filamentos, limpiarLineas(p.gramos));
      if (costoInput) costoInput.value = aTexto(p.costoC);
    }
    function deCotizacion() {
      const c = reg();
      if (!c) return;
      const datos = datosDeCotizacion(c, p.piezas);
      Object.assign(p, { costoC: datos.costoC, trabajoC: datos.trabajoC, comisionPorcC: datos.comisionPorcC, gramos: datos.gramos });
      if (!precioManual) p.precioC = datos.precioC;
      if (!p.descripcion) p.descripcion = c.nombre;
    }
    if (!original && p.cotizacionId) {
      const c = reg();
      if (c) { p.piezas = c.resultado.piezas || 1; deCotizacion(); }
    }
    const cuerpo = h('div', { class: 'formulario-pedido' });
    const vistaPrevia = h('div', { class: 'pedido-cuentas' });
    function pintarCuentas() {
      const c = cuentas(p);
      const rollos = estadoRollos({ ...estado, pedidos: [...estado.pedidos.filter((x) => x.id !== p.id), { ...p, descontado: original?.descontado && JSON.stringify(original.gramos) === JSON.stringify(p.gramos) }] });
      const faltan = rollos.filter((x) => x.falta > 0 && p.gramos.some((g) => g.filamentoId === x.rollo.id));
      vistaPrevia.replaceChildren(...[
        h('div', { class: 'resumen' },
          h('div', {}, h('small', {}, 'Costo'), h('b', {}, pesos(p.costoC || 0))),
          h('div', { class: c.ganancia >= 0 ? 'positivo' : 'negativo' }, h('small', {}, 'Ganancia'), h('b', {}, pesos(c.ganancia)))),
        p.gramos.length ? h('p', { class: 'pedido-cuentas__gramos' }, 'Usa ', ...p.gramos.flatMap((g, i) => [i ? ' · ' : '', muestra(rollo(g.filamentoId)), ` ${g.gramos} g ${rollo(g.filamentoId)?.color || ''}`])) : null,
        faltan.length ? h('p', { class: 'nota nota--alerta' }, icono('alerta'), ` No te alcanza: faltan ${faltan.map((x) => `${x.falta} g de ${x.rollo.color}`).join(', ')} contando tus repuestos.`) : null].filter(Boolean));
    }
    // Pedido sin cotización: lo que pidieron va en renglones (qué, cuántos, precio de cada uno) y se suma solo.
    if (!reg() && !(p.articulos || []).length) {
      const n = Math.max(1, p.piezas || 1);
      p.articulos = original && (p.descripcion || p.precioC)
        ? [(p.precioC || 0) % n === 0 ? { que: p.descripcion, cantidad: n, precioC: (p.precioC || 0) / n } : { que: n > 1 ? `${p.descripcion} (${n} piezas)` : p.descripcion, cantidad: 1, precioC: p.precioC || 0 }]
        : [{ que: '', cantidad: 1, precioC: 0 }];
    }
    p.articulos = (p.articulos || []).map((a) => ({ ...a }));
    function editorArticulos() {
      const caja = h('div', { class: 'articulos' });
      const total = h('div', { class: 'articulos__total' });
      function pintarTotal() {
        const suma = sumaArticulos(p.articulos);
        total.replaceChildren(
          h('span', {}, p.descuentoC ? `${pesos(suma)} − ${pesos(p.descuentoC)} de descuento` : 'Total'),
          h('b', {}, pesos(Math.max(0, suma - (p.descuentoC || 0)))));
      }
      const cambio = () => { aplicarArticulos(p); pintarTotal(); pintarCuentas(); };
      function pintarRenglones() {
        caja.replaceChildren(
          ...p.articulos.map((a, i) => {
            const imp = h('span', { class: 'articulo__importe' }, pesos(importe(a)));
            const recalcular = () => { imp.textContent = pesos(importe(a)); cambio(); };
            return h('div', { class: 'articulo' },
              campo({ etiqueta: 'Qué', tipo: 'texto', valor: a.que, ancho: 'grande', alCambiar: (v) => { a.que = v; cambio(); } }),
              campo({ etiqueta: 'Cuántos', tipo: 'entero', valor: a.cantidad, ancho: 'mini', alCambiar: (v) => { a.cantidad = v; recalcular(); } }),
              campo({ etiqueta: 'Precio c/u', valor: a.precioC, ancho: 'chico', alCambiar: (v) => { a.precioC = v; recalcular(); } }),
              imp,
              p.articulos.length > 1 ? h('button', { type: 'button', class: 'boton boton--icono borrar', title: 'Quitar', 'aria-label': 'Quitar este renglón',
                onclick: () => { p.articulos.splice(i, 1); pintarRenglones(); cambio(); } }, icono('borrar')) : h('span'));
          }),
          h('div', { class: 'articulos__pie' },
            h('button', { type: 'button', class: 'boton boton--suave boton--chico', onclick: () => {
              p.articulos.push({ que: '', cantidad: 1, precioC: 0 });
              pintarRenglones();
              caja.querySelectorAll('.articulo')[p.articulos.length - 1]?.querySelector('input')?.focus();
            } }, icono('mas'), 'Agregar otra cosa'),
            campo({ etiqueta: 'Descuento', valor: p.descuentoC || 0, ancho: 'chico', alCambiar: (v) => { p.descuentoC = v; cambio(); } })),
          total);
        pintarTotal();
      }
      pintarRenglones();
      return h('div', { class: 'pedido-articulos' }, h('span', { class: 'campo__etiqueta' }, 'Lo que pidieron'), caja);
    }
    function pintarForm() {
      const conCotizacion = Boolean(reg());
      const hayCotizaciones = estado.cotizaciones.length > 0 || conCotizacion;
      cuerpo.replaceChildren(...[
        h('div', { class: 'filas' },
          campo({ etiqueta: 'Cliente', tipo: 'texto', valor: p.cliente, ancho: 'grande', alCambiar: (v) => { p.cliente = v; } }),
          campo({ etiqueta: 'Teléfono o contacto', tipo: 'texto', valor: p.contacto, ancho: 'medio', alCambiar: (v) => { p.contacto = v; } })),
        hayCotizaciones ? h('div', { class: 'filas' },
          selector({ etiqueta: 'De una cotización', valor: p.cotizacionId || '', ancho: 'grande',
            opciones: [['', '— No, lo escribo aquí —'], ...estado.cotizaciones.map((c) => [c.id, `${c.nombre} · ${pesos(c.resultado.porPieza)}${c.resultado.piezas > 1 ? ' c/u' : ''}`])],
            ayuda: 'Toma el precio, el costo y los gramos de la Calculadora',
            alCambiar: (v) => {
              p.cotizacionId = v || null; precioManual = false;
              if (!v) {
                p.gramos = []; costoManual = false; costoDelFilamento();
                if (!articulosValidos(p.articulos).length) p.articulos = [{ que: p.descripcion || '', cantidad: Math.max(1, p.piezas || 1), precioC: Math.round((p.precioC || 0) / Math.max(1, p.piezas || 1)) }];
                aplicarArticulos(p);
              } else p.articulos = [];
              // Pedido nuevo: toma las piezas de la cotización (igual que el botón Hacer pedido), salvo que ya las hayas puesto.
              if (reg() && !piezasTocadas) p.piezas = reg().resultado.piezas || 1;
              deCotizacion(); pintarForm();
            } })) : null,
        conCotizacion ? h('div', { class: 'filas' },
          campo({ etiqueta: 'Qué es', tipo: 'texto', valor: p.descripcion, ancho: 'grande', alCambiar: (v) => { p.descripcion = v; } }),
          // Sin volver a pintar el formulario: así no se pierde el cursor mientras escribes (ej. "12").
          campo({ etiqueta: 'Piezas', tipo: 'entero', valor: p.piezas, min: 1, ancho: 'chico', alCambiar: (v) => {
            p.piezas = Math.max(1, v); piezasTocadas = true; deCotizacion();
            if (precioInput) precioInput.value = aTexto(p.precioC);
            pintarCuentas();
          } }),
          (() => {
            const c = campo({ etiqueta: 'Precio total', valor: p.precioC, ancho: 'chico', ayuda: !precioManual ? 'De la cotización' : null,
              alCambiar: (v) => { p.precioC = v; precioManual = true; pintarCuentas(); } });
            precioInput = c.querySelector('input');
            return c;
          })()) : editorArticulos(),
        h('div', { class: 'filas' },
          campo({ etiqueta: 'Ya pagó', valor: p.pagadoC, ancho: 'chico', ayuda: 'Anticipo o todo', alCambiar: (v) => { p.pagadoC = v; } }),
          conCotizacion ? null : (() => {
            const c = campo({ etiqueta: 'Costo', valor: p.costoC, ancho: 'chico', ayuda: costoManual ? 'Escrito a mano' : 'Del filamento',
              alCambiar: (v) => { p.costoC = v; costoManual = true; pintarCuentas(); } });
            costoInput = c.querySelector('input');
            return c;
          })(),
          // medio y no chico: en el celular la fecha no cabía en 110 px y se cortaba.
          h('label', { class: 'campo campo--medio' }, h('span', { class: 'campo__etiqueta' }, 'Entrega'),
            h('span', { class: 'campo__caja' }, h('input', { type: 'date', value: p.entrega || '', onchange: (e) => { p.entrega = e.target.value; } })))),
        conCotizacion ? null : h('div', { class: 'pedido-filamento' },
          h('span', { class: 'campo__etiqueta' }, 'Filamento que usa'),
          h('small', { class: 'campo__ayuda' }, 'Se resta de tus rollos al marcarlo Listo. Bambu Studio te dice los gramos al laminar.'),
          editorLineas(p.gramos, () => { costoDelFilamento(); pintarCuentas(); }, { minimo: 0 })),
        h('div', { class: 'filas' },
          campo({ etiqueta: 'Notas', tipo: 'texto', valor: p.notas, ancho: 'grande', alCambiar: (v) => { p.notas = v; } }),
          original ? selector({ etiqueta: 'Estado', valor: p.estado, ancho: 'medio', opciones: ESTADOS, alCambiar: (v) => { p.estado = v; } }) : null),
        vistaPrevia].filter(Boolean));
      pintarCuentas();
    }
    pintarForm();
    const dlg = h('dialog', { class: 'dialogo dialogo--pedido' },
      h('header', { class: 'dialogo__cabeza' }, h('h2', {}, original ? 'Editar pedido' : 'Nuevo pedido')),
      cuerpo,
      h('div', { class: 'dialogo__botones' },
        boton('Cancelar', () => dlg.close(), 'boton--suave'),
        boton(original ? 'Guardar cambios' : 'Guardar pedido', guardarPedido, 'boton--acento')));
    async function guardarPedido() {
      if (!reg()) { p.articulos = articulosValidos(p.articulos); aplicarArticulos(p); }
      if (!p.cliente.trim() && !p.descripcion.trim()) { aviso('Escribe el cliente o lo que pidieron'); return; }
      p.gramos = limpiarLineas(p.gramos);
      const estadoNuevo = p.estado;
      if (original) {
        p.estado = original.estado; p.entregado = original.entregado;
        // Si cambió lo que se usa y ya se había descontado, se rehace el descuento
        // (si lo vas a cancelar, no: al cancelarlo se pregunta si se regresa lo descontado).
        let avisado = false;
        if (original.descontado && estadoNuevo !== 'cancelado' && JSON.stringify(original.gramos) !== JSON.stringify(p.gramos)) {
          regresar(estado, original);
          p.descontado = false;
          avisado = avisarDescuento(descontar(estado, p));
        }
        Object.assign(original, p);
        dlg.close();
        guardar(); pintar(); // lo editado ya queda guardado aunque la pregunta de abajo se cierre con Esc
        avisado = (await ponerEstado(original, estadoNuevo)) || avisado;
        guardar(); pintar();
        if (!avisado) aviso('Pedido guardado');
      } else {
        p.folio = siguienteFolio(estado);
        estado.pedidos.unshift(p);
        dlg.close();
        guardar(); pintar();
        aviso(`Pedido ${textoFolio(p.folio)} agregado`);
      }
    }
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  // ——— Ajustar un rollo ———
  function ajustarRollo(r, modo) {
    let gramos = modo === 'usar' ? 0 : restanteDe(r);
    let motivo = modo === 'usar' ? 'Prueba o fallo' : '';
    let peso = 0;
    let carrete = r.carreteG ?? 250;
    let repuestos = r.repuestos || 0;
    const nota = h('small', { class: 'campo__ayuda' });
    const calcular = () => { if (peso > 0) { gramos = gramosPorPeso(peso, carrete); nota.textContent = `Quedan ${gramos} g`; } };
    const contenido = modo === 'usar'
      ? [h('div', { class: 'filas' },
          campo({ etiqueta: 'Gramos que usaste', tipo: 'entero', valor: 0, ancho: 'chico', alCambiar: (v) => { gramos = v; } }),
          campo({ etiqueta: 'En qué', tipo: 'texto', valor: motivo, ancho: 'grande', alCambiar: (v) => { motivo = v; } }))]
      : [h('div', { class: 'filas' },
          campo({ etiqueta: 'Gramos que quedan', tipo: 'entero', valor: gramos, ancho: 'chico', alCambiar: (v) => { gramos = v; peso = 0; nota.textContent = ''; } }),
          campo({ etiqueta: 'Rollos cerrados de repuesto', tipo: 'entero', valor: repuestos, ancho: 'medio', alCambiar: (v) => { repuestos = v; } })),
        h('p', { class: 'nota' }, 'O pésalo en la báscula con todo y carrete:'),
        h('div', { class: 'filas' },
          campo({ etiqueta: 'Pesa', tipo: 'entero', valor: 0, sufijo: h('i', {}, 'g'), ancho: 'chico', alCambiar: (v) => { peso = v; calcular(); } }),
          campo({ etiqueta: 'Carrete vacío', tipo: 'entero', valor: carrete, sufijo: h('i', {}, 'g'), ancho: 'chico', ayuda: 'Pesa uno vacío una vez',
            alCambiar: (v) => { carrete = v; calcular(); } }),
          nota)];
    const dlg = h('dialog', { class: 'dialogo' },
      h('header', { class: 'dialogo__cabeza' }, h('h2', {}, muestra(r), ` ${nombreRollo(r)}`),
        h('p', {}, modo === 'usar' ? 'Para pruebas, fallos o algo que no fue pedido.' : `Quedan ${restanteDe(r)} g de ${r.pesoG} g.`)),
      ...contenido,
      h('div', { class: 'dialogo__botones' },
        boton('Cancelar', () => dlg.close(), 'boton--suave'),
        boton('Guardar', () => {
          if (modo === 'usar') {
            const hecho = usar(estado, r.id, gramos, motivo);
            if (hecho) aviso(hecho.falto
              ? `${r.color} solo tenía ${gramos - hecho.falto} g y quedó en 0 g. Si pusiste otro rollo, toca Ajustar.`
              : `Se descontaron ${gramos} g de ${r.color}${hecho.abrioNuevo ? ' (rollo nuevo)' : ''}`);
          } else {
            r.restanteG = Math.max(0, gramos); r.repuestos = Math.max(0, repuestos); r.carreteG = carrete;
            anotar(estado, { filamentoId: r.id, gramos: 0, motivo: `Ajuste: quedan ${r.restanteG} g` });
          }
          dlg.close(); guardar(); pintar();
        }, 'boton--acento')));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
  }

  // ——— Agregar o editar un rollo (lo que te costó y de qué tamaño es) ———
  function editarRollo(original) {
    const r = original ? { ...original, restanteG: restanteDe(original) } : rolloComprado({ color: '' });
    let otroTamano = !TAMANOS.some(([g]) => g === r.pesoG);
    let quedanTocado = Boolean(original);
    const quedanCaja = h('div', { class: 'filas' });
    const tamanoCaja = h('div', { class: 'rollo-tamano' });
    const porKilo = h('small', { class: 'campo__ayuda' });
    const pintarPorKilo = () => { porKilo.textContent = r.precioC ? `Te sale en ${pesos(costoDeGramos([r], [{ filamentoId: r.id, gramos: 1000 }]))} el kilo, contando el envío` : ''; };
    function pintarQuedan() {
      quedanCaja.replaceChildren(
        campo({ etiqueta: 'Le quedan', tipo: 'entero', valor: r.restanteG, sufijo: h('i', {}, 'g'), ancho: 'chico',
          ayuda: original ? 'Si no sabes, usa Ajustar y pésalo' : 'Si está cerrado, está lleno',
          alCambiar: (v) => { r.restanteG = v; quedanTocado = true; } }),
        campo({ etiqueta: 'Cerrados iguales', tipo: 'entero', valor: r.repuestos || 0, ancho: 'chico', ayuda: 'Rollos de repuesto',
          alCambiar: (v) => { r.repuestos = v; } }));
    }
    function ponerPeso(g) {
      r.pesoG = Math.max(1, g);
      if (!quedanTocado) { r.restanteG = r.pesoG; pintarQuedan(); }
      pintarPorKilo();
    }
    function pintarTamano() {
      tamanoCaja.replaceChildren(...[
        h('span', { class: 'campo__etiqueta' }, 'Tamaño del rollo'),
        opcionesChip([...TAMANOS, ['otro', 'Otro']], otroTamano ? 'otro' : r.pesoG, (v) => {
          otroTamano = v === 'otro';
          if (!otroTamano) ponerPeso(v);
          pintarTamano();
        }),
        otroTamano ? campo({ etiqueta: 'Cuántos gramos trae', tipo: 'entero', valor: r.pesoG, min: 1, sufijo: h('i', {}, 'g'), ancho: 'chico', alCambiar: ponerPeso }) : null].filter(Boolean));
    }
    const tipos = TIPOS.includes(r.tipo) || !r.tipo ? TIPOS : [r.tipo, ...TIPOS];
    const colorInput = h('input', { type: 'color', value: r.colorHex || '#d9d4cb', 'aria-label': 'Color de muestra', oninput: (e) => { r.colorHex = e.target.value; } });
    pintarQuedan(); pintarTamano(); pintarPorKilo();
    const dlg = h('dialog', { class: 'dialogo dialogo--pedido' },
      h('header', { class: 'dialogo__cabeza' }, h('h2', {}, original ? 'Editar rollo' : 'Agregar rollo'),
        h('p', {}, 'Toca el cuadrito para elegir el color de muestra.')),
      h('div', { class: 'formulario-pedido' },
        h('div', { class: 'filas' },
          campo({ etiqueta: 'Color', tipo: 'texto', valor: r.color, prefijo: colorInput, ancho: 'grande', alCambiar: (v) => { r.color = v; } }),
          selector({ etiqueta: 'Material', valor: r.tipo || 'PLA', ancho: 'chico', opciones: tipos.map((t) => [t, t]), alCambiar: (v) => { r.tipo = v; } })),
        h('div', { class: 'filas' },
          campo({ etiqueta: 'Acabado', tipo: 'texto', valor: r.acabado, ancho: 'medio', ayuda: 'Mate, seda, brillante…', alCambiar: (v) => { r.acabado = v; } }),
          campo({ etiqueta: 'Marca', tipo: 'texto', valor: r.marca, ancho: 'medio', alCambiar: (v) => { r.marca = v; } })),
        tamanoCaja,
        h('div', { class: 'filas' },
          campo({ etiqueta: 'Lo que pagaste', valor: r.precioC, ancho: 'chico', ayuda: 'Por este rollo', alCambiar: (v) => { r.precioC = v; pintarPorKilo(); } }),
          campo({ etiqueta: 'Envío', valor: r.envioC || 0, ancho: 'chico', ayuda: 'Si pagaste', alCambiar: (v) => { r.envioC = v; pintarPorKilo(); } })),
        porKilo,
        quedanCaja),
      h('div', { class: 'dialogo__botones' },
        original ? h('button', { type: 'button', class: 'boton boton--suave borrar dialogo__izquierda', onclick: async () => {
          const pendientes = estado.pedidos.filter((p) => ACTIVOS.includes(p.estado) && !p.descontado && (p.gramos || []).some((g) => g.filamentoId === original.id)).length;
          const nota = pendientes ? ` Lo usa${pendientes === 1 ? ' 1 pedido' : `n ${pendientes} pedidos`} sin imprimir: ese filamento ya no se descontará.` : '';
          if (!(await confirmar(`¿Quitar el rollo “${original.color}”? Úsalo cuando ya no lo tengas.${nota}`, 'Quitar'))) return;
          estado.filamentos.splice(estado.filamentos.indexOf(original), 1);
          dlg.close(); guardar(); pintar(); aviso('Rollo quitado');
        } }, icono('borrar'), 'Quitar') : null,
        boton('Cancelar', () => dlg.close(), 'boton--suave'),
        boton(original ? 'Guardar' : 'Agregar rollo', () => {
          r.color = r.color.trim() || 'Sin nombre';
          r.restanteG = Math.max(0, Math.round(r.restanteG || 0));
          r.repuestos = Math.max(0, Math.round(r.repuestos || 0));
          if (original) {
            const antes = restanteDe(original);
            Object.assign(original, r);
            if (antes !== r.restanteG) anotar(estado, { filamentoId: original.id, gramos: 0, motivo: `Ajuste: quedan ${r.restanteG} g` });
            aviso('Rollo guardado');
          } else {
            estado.filamentos.push(r);
            anotar(estado, { filamentoId: r.id, gramos: 0, motivo: `Rollo agregado${r.precioC ? ` · ${pesos(r.precioC)}` : ''}` });
            aviso(`${r.color} agregado`);
          }
          dlg.close(); guardar(); pintar();
        }, 'boton--acento')));
    abrir(dlg);
  }

  // ——— Anotar lo que imprimiste: piezas, gramos y de qué rollos (se restan en el momento) ———
  function anotarLoImpreso() {
    if (!estado.filamentos.length) { aviso('Primero agrega tus rollos'); editarRollo(null); return; }
    const d = { que: '', piezas: 1, porPieza: false, lineas: [{ filamentoId: estado.filamentos[0].id, gramos: 0 }] };
    const resumen = h('p', { class: 'nota anotar__resumen' });
    const totales = () => limpiarLineas(d.lineas).map((g) => ({ ...g, gramos: d.porPieza ? g.gramos * d.piezas : g.gramos }));
    function pintarResumen() {
      const t = totales();
      resumen.textContent = t.length
        ? `Se restan ${t.map((g) => `${g.gramos} g de ${rollo(g.filamentoId)?.color || '?'}`).join(', ')}. De filamento te costó ${pesos(costoDeGramos(estado.filamentos, t))}${d.piezas > 1 ? ` (${pesos(Math.round(costoDeGramos(estado.filamentos, t) / d.piezas))} cada pieza)` : ''}.`
        : 'Pon los gramos: Bambu Studio te los dice al laminar, o la app de Bambu cuando termina.';
    }
    const dlg = h('dialog', { class: 'dialogo dialogo--pedido' },
      h('header', { class: 'dialogo__cabeza' }, h('h2', {}, 'Anotar lo que imprimí'),
        h('p', {}, 'Pruebas, piezas para vender o fallos. Si es de un pedido, mejor márcalo Listo y se resta solo.')),
      h('div', { class: 'formulario-pedido' },
        h('div', { class: 'filas' },
          campo({ etiqueta: 'Qué imprimiste', tipo: 'texto', valor: '', ancho: 'grande', alCambiar: (v) => { d.que = v; } }),
          campo({ etiqueta: 'Piezas', tipo: 'entero', valor: 1, min: 1, ancho: 'chico', alCambiar: (v) => { d.piezas = Math.max(1, v); pintarResumen(); } })),
        h('div', { class: 'rollo-tamano' },
          h('span', { class: 'campo__etiqueta' }, 'Los gramos son'),
          opcionesChip([[false, 'De todo junto'], [true, 'De cada pieza']], false, (v) => { d.porPieza = v; pintarResumen(); })),
        editorLineas(d.lineas, pintarResumen),
        resumen),
      h('div', { class: 'dialogo__botones' },
        boton('Cancelar', () => dlg.close(), 'boton--suave'),
        boton('Restar de mis rollos', () => {
          if (!totales().length) { aviso('Pon cuántos gramos gastaste'); return; }
          const hechos = anotarImpresion(estado, d);
          dlg.close(); guardar(); pintar();
          avisarDescuento(hechos);
        }, 'boton--acento')));
    pintarResumen();
    abrir(dlg);
    dlg.querySelector('input')?.focus();
  }

  // ——— Secciones ———
  function tablero() {
    const activos = estado.pedidos.filter((p) => ACTIVOS.includes(p.estado));
    const tarde = activos.filter((p) => p.entrega && diasPara(p.entrega) < 0).length;
    const semana = activos.filter((p) => p.entrega && diasPara(p.entrega) >= 0 && diasPara(p.entrega) <= 7).length;
    const mes = ultimosMeses(estado.pedidos, new Date(), 1)[0];
    return h('div', { class: 'tablero' },
      h('div', {}, h('small', {}, 'Pedidos activos'), h('b', {}, String(activos.length))),
      h('div', { class: tarde ? 'negativo' : '' }, h('small', {}, tarde ? 'Atrasados' : 'Para entregar en 7 días'), h('b', {}, String(tarde || semana))),
      h('div', {}, h('small', {}, 'Te deben'), h('b', {}, pesos(porCobrar(estado.pedidos)))),
      h('div', { class: 'positivo' }, h('small', {}, `Ganancia de ${MESES[new Date().getMonth()]}`), h('b', {}, pesos(mes.ganancia))));
  }

  function tarjetaPedido(p) {
    const c = cuentas(p);
    const cuando = cuandoTexto(p);
    const pasos = ESTADOS.filter(([id]) => id !== 'cancelado');
    return h('article', { class: `pedido${p.estado === 'cancelado' ? ' pedido--cancelado' : ''}${cuando?.tarde ? ' pedido--tarde' : ''}` },
      h('div', { class: 'pedido__cabeza' },
        h('div', {},
          h('strong', {}, p.cliente || 'Sin nombre', p.folio ? h('small', { class: 'pedido__folio' }, ` #${textoFolio(p.folio)}`) : null),
          h('span', {}, [p.descripcion, p.piezas > 1 ? `${p.piezas} piezas` : null].filter(Boolean).join(' · '))),
        h('div', { class: 'pedido__precio' }, pesos(p.precioC),
          c.falta > 0 ? h('small', { class: 'pedido__falta' }, `faltan ${pesos(c.falta)}`) : p.estado !== 'cancelado' ? h('small', { class: 'pedido__pagado' }, icono('ok'), ' pagado') : null)),
      h('div', { class: 'pedido__datos' },
        cuando ? h('span', { class: cuando.tarde ? 'dato dato--tarde' : cuando.pronto ? 'dato dato--pronto' : 'dato' }, cuando.tarde ? icono('alerta') : null, `${cuando.hecho ? 'Entregado' : 'Entrega'} ${cuando.texto}`) : null,
        p.contacto ? h('span', { class: 'dato' }, p.contacto) : null,
        p.gramos?.length ? h('span', { class: 'dato' }, `${listaGramos(p.gramos)}${p.descontado ? ' · ya descontado' : ''}`) : null,
        p.estado === 'cancelado' ? null : h('span', { class: `dato ${c.ganancia >= 0 ? 'dato--bien' : 'dato--mal'}` }, `Ganancia ${pesos(c.ganancia)}`),
        p.notas ? h('span', { class: 'dato' }, p.notas) : null),
      h('div', { class: 'pedido__pie' },
        p.estado === 'cancelado'
          ? h('span', { class: 'dato' }, 'Cancelado')
          : h('div', { class: 'pasos', role: 'radiogroup', 'aria-label': 'Estado del pedido' }, pasos.map(([id, t], i) => {
            const actual = pasos.findIndex(([x]) => x === p.estado);
            return h('button', { type: 'button', role: 'radio', 'aria-checked': id === p.estado ? 'true' : 'false',
              class: `paso${i < actual ? ' paso--hecho' : ''}${id === p.estado ? ' paso--actual' : ''}`, onclick: () => ponerEstado(p, id) }, t);
          })),
        h('div', { class: 'pedido__acciones' },
          c.falta > 0 ? boton('Ya pagó todo', () => { p.pagadoC = p.precioC; guardar(); pintar(); aviso('Pedido pagado'); }, 'boton--suave boton--chico') : null,
          boton([icono('texto'), 'Ticket'], () => abrirTicket({ estado, pedido: p, guardar: () => { guardar(); pintar(); } }), 'boton--suave boton--chico'),
          h('button', { type: 'button', class: 'boton boton--icono', title: 'Editar', 'aria-label': 'Editar pedido', onclick: () => editarPedido(p) }, icono('editar')),
          h('button', { type: 'button', class: 'boton boton--icono borrar', title: 'Borrar', onclick: async () => {
            if (!(await confirmar(`¿Borrar el pedido de “${p.cliente || p.descripcion}”?`, 'Borrar'))) return;
            if (p.descontado && p.estado !== 'entregado' && await confirmar(`¿Regresar a los rollos ${loDescontado(p)}? Si ya lo imprimiste, di que no.`, 'Sí, regresarlo')) regresar(estado, p);
            estado.pedidos.splice(estado.pedidos.indexOf(p), 1); guardar(); pintar();
          } }, icono('borrar')))));
  }

  function seccionPedidos() {
    const grupos = {
      activos: estado.pedidos.filter((p) => ACTIVOS.includes(p.estado))
        .sort((a, b) => (a.entrega || '9999').localeCompare(b.entrega || '9999')),
      entregados: estado.pedidos.filter((p) => p.estado === 'entregado').sort((a, b) => (b.entregado || '').localeCompare(a.entregado || '')),
      todos: estado.pedidos,
    };
    const lista = grupos[filtro];
    const chips = h('div', { class: 'chips' }, [['activos', `Activos (${grupos.activos.length})`], ['entregados', `Entregados (${grupos.entregados.length})`], ['todos', 'Todos']]
      .map(([v, t]) => h('button', { type: 'button', class: `chip-opcion chip-opcion--chica${v === filtro ? ' chip-opcion--activa' : ''}`, onclick: () => { filtro = v; pintar(); } }, t)));
    return seccion('Pedidos', 'Al marcarlo Listo se descuenta su filamento de los rollos. Las ventas cuentan el día que lo entregas.',
      h('div', { class: 'pedidos__barra' }, chips),
      lista.length ? h('div', { class: 'pedidos' }, lista.map(tarjetaPedido))
        : h('p', { class: 'vacio' }, filtro === 'activos' ? 'No hay pedidos pendientes. Agrega uno con Nuevo pedido.' : 'Nada por aquí todavía.'));
  }

  function seccionRollos() {
    const info = estadoRollos(estado);
    const recientes = estado.consumos.slice(0, 8);
    const hace = (iso) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    const sinNombre = estado.filamentos.filter((r) => /^Color \d+$/.test(r.color)).length;
    return seccion('Rollos', `Cuánto queda en cada uno. Se avisa abajo de ${POCO_FILAMENTO} g o si no alcanza para tus pedidos.`,
      h('div', { class: 'pedidos__barra' },
        boton([icono('mas'), 'Agregar rollo'], () => editarRollo(null), 'boton--suave'),
        boton([icono('rollo'), 'Anotar lo que imprimí'], anotarLoImpreso, 'boton--suave')),
      sinNombre ? h('p', { class: 'nota nota--alerta' }, icono('alerta'), ` ${sinNombre} rollo${sinNombre === 1 ? ' sigue' : 's siguen'} con nombre de ejemplo. Toca el lápiz de cada uno y pon su color, lo que te costó y su tamaño; quita los que no tengas.`) : null,
      estado.filamentos.length ? null : h('p', { class: 'vacio' }, 'No tienes rollos. Agrega los que tengas con Agregar rollo.'),
      h('div', { class: 'rollos' }, info.map(({ rollo: r, quedan, necesita, falta, poco }) => {
        const pct = Math.max(0, Math.min(100, (quedan / (r.pesoG || 1000)) * 100));
        return h('div', { class: `rollo${poco || falta ? ' rollo--alerta' : ''}` },
          h('div', { class: 'rollo__cabeza' }, muestra(r),
            h('div', {}, h('strong', {}, r.color), h('small', {}, [r.tipo, r.acabado, r.marca, r.precioC ? pesos(r.precioC) : null].filter(Boolean).join(' · '))),
            h('button', { type: 'button', class: 'boton boton--icono rollo__editar', title: 'Editar rollo', 'aria-label': `Editar ${r.color}`, onclick: () => editarRollo(r) }, icono('editar'))),
          h('div', { class: 'nivel', title: `${quedan} de ${r.pesoG} g` }, h('span', { style: `width:${pct}%;background:${r.colorHex || '#999'}` })),
          h('div', { class: 'rollo__datos' },
            h('b', {}, `${quedan} g`), h('small', {}, ` de ${r.pesoG} g`),
            r.repuestos ? h('small', {}, ` · ${r.repuestos} de repuesto`) : null),
          necesita ? h('small', { class: 'rollo__pedidos' }, `Tus pedidos piden ${necesita} g`) : null,
          falta ? h('small', { class: 'rollo__alerta' }, icono('alerta'), ` Te faltan ${falta} g: compra otro rollo`) : poco ? h('small', { class: 'rollo__alerta' }, icono('alerta'), ' Se está acabando') : null,
          h('div', { class: 'rollo__botones' },
            boton('Usé…', () => ajustarRollo(r, 'usar'), 'boton--suave boton--chico'),
            boton('Ajustar', () => ajustarRollo(r, 'ajustar'), 'boton--suave boton--chico'),
            boton('Rollo nuevo', async () => {
              if (!(await confirmar(`¿Pusiste un rollo nuevo de ${r.color}? Queda en ${r.pesoG} g${r.repuestos ? ' y se resta uno de repuesto' : ''}.`, 'Sí, rollo nuevo'))) return;
              rolloNuevo(estado, r); guardar(); pintar();
            }, 'boton--suave boton--chico')));
      })),
      recientes.length ? h('details', { class: 'movimientos' }, h('summary', {}, 'Movimientos recientes'),
        h('ul', {}, recientes.map((m) => {
          const r = rollo(m.filamentoId);
          return h('li', {}, muestra(r), h('span', {}, `${hace(m.fecha)} · ${r?.color || '?'}`),
            h('span', {}, m.gramos ? `−${m.gramos} g` : ''), h('small', {}, `${m.motivo || ''}${m.abrioNuevo ? ' · rollo nuevo' : ''}`));
        }))) : null);
  }

  function seccionGanancias() {
    // El mes actual siempre; de los anteriores, solo los que tuvieron ventas (en el celular, seis meses en ceros eran pura lista).
    const meses = ultimosMeses(estado.pedidos, new Date(), 6).filter((m, i) => i === 0 || m.ventas > 0);
    const max = Math.max(1, ...meses.map((m) => m.ventas));
    const actual = meses[0];
    return seccion('Ganancias', 'Por mes, contando lo que ya entregaste. Tu trabajo va dentro del costo: es aparte de la ganancia.',
      h('div', { class: 'meses' }, meses.map((m) => h('div', { class: 'mes' },
        h('span', { class: 'mes__nombre' }, nombreMes(m.mes)),
        h('div', { class: 'mes__barras' },
          h('span', { class: 'mes__ventas', style: `width:${(m.ventas / max) * 100}%` }),
          h('span', { class: 'mes__ganancia', style: `width:${(Math.max(0, m.ganancia) / max) * 100}%` })),
        h('span', { class: 'mes__cifras' }, h('b', {}, pesos(m.ganancia)), h('small', {}, ` de ${pesos(m.ventas)} · ${m.pedidos} pedido${m.pedidos === 1 ? '' : 's'}`))))),
      h('p', { class: 'leyenda' }, h('span', { class: 'mes__ventas' }), 'Ventas ', h('span', { class: 'mes__ganancia' }), 'Ganancia'),
      actual.pedidos ? h('p', { class: 'nota' }, `En ${MESES[new Date().getMonth()]}: vendiste ${pesos(actual.ventas)}; costos ${pesos(actual.costo)} (ahí van ${pesos(actual.trabajo)} de tu trabajo)${actual.comision ? `, comisiones ${pesos(actual.comision)}` : ''}; ganancia ${pesos(actual.ganancia)}.`) : null,
      h('div', { class: 'botones' },
        estado.pedidos.length ? boton([icono('descargar'), 'Descargar pedidos (Excel)'], () => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([pedidosCSV(estado.pedidos, estado.filamentos)], { type: 'text/csv;charset=utf-8' }));
          a.download = `Pedidos Sanielle 3D ${hoyTexto()}.csv`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        }, 'boton--suave') : null,
        boton([icono('calculadora'), 'Ir a la calculadora'], () => ir('calculadora'), 'boton--suave')));
  }

  function pintar() {
    cont.replaceChildren(
      h('h1', { class: 'titulo-herr' }, 'Pedidos y rollos'),
      h('p', { class: 'subtitulo' }, 'Qué te encargaron y para cuándo, sus tickets, cuánto te deben, cuánto filamento te queda y cuánto ganaste.'),
      tablero(),
      h('div', { class: 'acciones-rapidas' },
        boton([icono('mas'), 'Nuevo pedido'], () => editarPedido(null), 'boton--acento'),
        boton([icono('rollo'), 'Anotar lo que imprimí'], anotarLoImpreso, 'boton--suave')),
      seccionPedidos(),
      seccionRollos(),
      seccionGanancias());
  }
  pintar();

  // Pedido que viene de la calculadora
  if (estado.pedidoNuevo) {
    const pre = estado.pedidoNuevo;
    delete estado.pedidoNuevo;
    guardar();
    editarPedido(null, pre);
  }
}
