// Configuración compartida: se captura una vez y la usan todas las herramientas.
import { h, campo, selector, boton, seccion, confirmar, aviso } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { pesos } from '../../nucleo/dinero.js';
import { costoFilamento, costoLuz, costoPorTiempo } from '../../nucleo/calculos.js';
import {
  nuevoId, respaldo, alCambiarRespaldo, elegirArchivoRespaldo, reconectarRespaldo,
  descargarRespaldo, importarRespaldo, respaldoAutomaticoDisponible,
} from '../../nucleo/datos.js';

export function montar(cont, { estado, guardar }) {
  let c = estado.config;
  const calculados = []; // textos que se recalculan al escribir
  const dato = (fn) => { const el = h('span', { class: 'campo__ayuda' }); calculados.push(() => { el.textContent = fn(); }); return el; };
  const refrescar = () => calculados.forEach((fn) => fn());
  const cambio = (fn) => (v) => { fn(v); guardar(); refrescar(); };

  function pintar() {
    c = estado.config; // por si se importó un respaldo
    calculados.length = 0;
    cont.replaceChildren(
      h('h1', { class: 'titulo-herr' }, 'Configuración'),
      h('p', { class: 'subtitulo' }, 'Se captura una vez y todas las herramientas la usan. Todo se guarda solo.'),
      impresora(), luz(), precio(), filamentos(), refacciones(), respaldoSeccion(),
    );
    refrescar();
  }

  function impresora() {
    const i = c.impresora;
    return seccion('Impresora', 'Su desgaste se reparte entre las horas que imprime.',
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Nombre', tipo: 'texto', valor: i.nombre, alCambiar: cambio((v) => { i.nombre = v; }), ancho: 'grande' }),
        campo({ etiqueta: 'Precio total', valor: i.precioC, alCambiar: cambio((v) => { i.precioC = v; }), ayuda: 'Impresora + AMS Lite + kit, juntos' }),
        campo({ etiqueta: 'Horas de vida', tipo: 'entero', valor: i.horasVida, min: 1, alCambiar: cambio((v) => { i.horasVida = v; }), sufijo: h('i', {}, 'h'), ayuda: 'Estimado, por confirmar' }),
        campo({ etiqueta: 'Consumo promedio', tipo: 'entero', valor: i.watts, alCambiar: cambio((v) => { i.watts = v; }), sufijo: h('i', {}, 'W'), ayuda: '95 W es referencia; mide con wattímetro' })),
      h('p', { class: 'nota' }, dato(() =>
        `Desgaste: ${pesos(costoPorTiempo(i.precioC, i.horasVida, 60))} por hora · Cama: ${i.cama.x} × ${i.cama.y} × ${i.cama.z} mm`)));
  }

  function luz() {
    const l = c.luz;
    const nombres = { basico: 'Básico', intermedio: 'Intermedio', excedente: 'Excedente' };
    return seccion('Luz (CFE)', 'En tu recibo, el último renglón del consumo que tenga kWh (Básico, Intermedio o Excedente) es tu escalón.',
      h('div', { class: 'filas' },
        selector({ etiqueta: 'Mi escalón', valor: l.escalon, opciones: Object.entries(nombres), alCambiar: cambio((v) => { l.escalon = v; }), ayuda: 'Excedente de inicio, para no quedarte corto' }),
        ...Object.entries(nombres).map(([k, n]) => campo({
          etiqueta: `${n} ($/kWh)`, tipo: 'milesimas', valor: l.tarifas[k], ancho: 'chico',
          alCambiar: cambio((v) => { l.tarifas[k] = v; }) }))),
      h('p', { class: 'nota' }, dato(() =>
        `Luz: ${pesos(costoLuz(c.impresora.watts, 60, l.tarifas[l.escalon]))} por hora de impresión con ${c.impresora.watts} W`)));
  }

  function precio() {
    return seccion('Tu trabajo y tu precio', 'Cómo se convierte el costo en precio de venta.',
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Tu hora de trabajo', valor: c.trabajo.horaC, alCambiar: cambio((v) => { c.trabajo.horaC = v; }), ayuda: 'Quitar soportes, lijar, pintar, armar' }),
        campo({ etiqueta: 'Fallos', tipo: 'porcentaje', valor: c.fallosC, alCambiar: cambio((v) => { c.fallosC = v; }), ayuda: 'Extra por impresiones que salen mal' }),
        campo({ etiqueta: 'Margen de ganancia', tipo: 'porcentaje', valor: c.margenC, alCambiar: cambio((v) => { c.margenC = v; }), ayuda: '100% = costo × 2' }),
        campo({ etiqueta: 'Redondear a múltiplos de', valor: c.redondeoC, alCambiar: cambio((v) => { c.redondeoC = v; }), ayuda: 'Ej. $5: 82 → 85' })),
      h('div', { class: 'filas', style: 'margin-top:12px' },
        campo({ etiqueta: 'Comisión de venta', tipo: 'texto', valor: c.comision.nombre, alCambiar: cambio((v) => { c.comision.nombre = v; }), ayuda: 'Se activa por cotización' }),
        campo({ etiqueta: 'Porcentaje de comisión', tipo: 'porcentaje', valor: c.comision.porcentajeC, alCambiar: cambio((v) => { c.comision.porcentajeC = Math.min(v, 9900); }), ayuda: 'Lo que te cobra Mercado Pago o Mercado Libre' })));
  }

  function filamentos() {
    const lista = h('div', { class: 'lista' }, estado.filamentos.map((f, i) => {
      const muestra = h('input', { type: 'color', value: f.colorHex || '#d9d4cb', oninput: (e) => { f.colorHex = e.target.value; guardar(); } });
      return h('div', { class: 'renglon' },
        campo({ etiqueta: 'Color', tipo: 'texto', valor: f.color, prefijo: muestra, alCambiar: cambio((v) => { f.color = v; }), ancho: 'medio' }),
        campo({ etiqueta: 'Marca', tipo: 'texto', valor: f.marca, alCambiar: cambio((v) => { f.marca = v; }) }),
        campo({ etiqueta: 'Tipo', tipo: 'texto', valor: f.tipo, alCambiar: cambio((v) => { f.tipo = v; }), ancho: 'mini' }),
        campo({ etiqueta: 'Acabado', tipo: 'texto', valor: f.acabado, alCambiar: cambio((v) => { f.acabado = v; }), ancho: 'mini' }),
        campo({ etiqueta: 'Precio del rollo', valor: f.precioC, alCambiar: cambio((v) => { f.precioC = v; }), ancho: 'chico' }),
        campo({ etiqueta: 'Peso', tipo: 'entero', valor: f.pesoG, min: 1, sufijo: h('i', {}, 'g'), alCambiar: cambio((v) => { f.pesoG = v; }), ancho: 'mini' }),
        campo({ etiqueta: 'Envío', valor: f.envioC, alCambiar: cambio((v) => { f.envioC = v; }), ancho: 'chico',
          ayuda: dato(() => `${pesos(costoFilamento(f, 100))} por 100 g`) }),
        h('div', { class: 'botones', style: 'margin:0' },
          h('button', { type: 'button', class: 'boton boton--icono', title: 'Duplicar', onclick: () => {
            // La copia es otro rollo: empieza lleno y sin repuestos (no hereda lo que le queda al original).
            const { restanteG, repuestos, ...datos } = f;
            estado.filamentos.splice(i + 1, 0, { ...datos, id: nuevoId(), color: `${f.color} (copia)` }); guardar(); pintar();
          } }, icono('copiar')),
          h('button', { type: 'button', class: 'boton boton--icono', title: 'Borrar', onclick: async () => {
            const pendientes = (estado.pedidos || []).filter((p) => ['pendiente', 'imprimiendo', 'listo'].includes(p.estado) && !p.descontado
              && (p.gramos || []).some((g) => g.filamentoId === f.id)).length;
            const nota = pendientes ? ` Lo usa${pendientes === 1 ? ' 1 pedido' : `n ${pendientes} pedidos`} sin imprimir: ese filamento ya no se descontará.` : '';
            if (await confirmar(`¿Borrar el rollo “${f.color}”?${nota}`, 'Borrar')) { estado.filamentos.splice(i, 1); guardar(); pintar(); }
          } }, icono('borrar'))));
    }));
    return seccion('Filamentos', `${estado.filamentos.length} rollos. Ponle su color y nombre a cada uno.`,
      lista,
      h('div', { class: 'botones' }, boton([icono('mas'), 'Agregar rollo'], () => {
        estado.filamentos.push({ id: nuevoId(), marca: '', tipo: 'PLA', acabado: '', color: 'Nuevo', colorHex: '#d9d4cb', precioC: 0, pesoG: 1000, envioC: 0 });
        guardar(); pintar();
      }, 'boton--suave')));
  }

  function refacciones() {
    const lista = h('div', { class: 'lista' }, c.refacciones.map((r, i) => h('div', { class: 'renglon' },
      campo({ etiqueta: 'Refacción', tipo: 'texto', valor: r.nombre, alCambiar: cambio((v) => { r.nombre = v; }), ancho: 'medio' }),
      campo({ etiqueta: 'Costo', valor: r.costoC, alCambiar: cambio((v) => { r.costoC = v; r.estimado = false; }), ancho: 'chico' }),
      campo({ etiqueta: 'Dura', tipo: 'entero', valor: r.horas, min: 1, sufijo: h('i', {}, 'h'), alCambiar: cambio((v) => { r.horas = v; r.estimado = false; }), ancho: 'chico',
        ayuda: dato(() => `${pesos(costoPorTiempo(r.costoC, r.horas, 60))} por hora${r.estimado ? ' · estimado' : ''}`) }),
      selector({ etiqueta: 'Se gasta al', valor: r.uso, opciones: [['impresion', 'Imprimir'], ['corte', 'Cortar y dibujar']], alCambiar: cambio((v) => { r.uso = v; }), ancho: 'chico' }),
      h('button', { type: 'button', class: 'boton boton--icono', title: 'Borrar', onclick: async () => {
        if (await confirmar(`¿Borrar “${r.nombre}”?`, 'Borrar')) { c.refacciones.splice(i, 1); guardar(); pintar(); }
      } }, icono('borrar')))));
    return seccion('Refacciones', 'Se reparten entre las horas de uso. Las de corte se usarán en la cotización de corte y dibujo.',
      h('p', { class: 'nota' }, 'Costos y duraciones de arranque son estimados míos: cámbialos por los reales.'),
      lista,
      h('div', { class: 'botones' }, boton([icono('mas'), 'Agregar refacción'], () => {
        c.refacciones.push({ id: nuevoId(), nombre: 'Nueva', costoC: 0, horas: 1000, uso: 'impresion' }); guardar(); pintar();
      }, 'boton--suave')));
  }

  function respaldoSeccion() {
    const estadoTexto = h('p', { class: 'nota' });
    const botones = h('div', { class: 'botones' });
    if (quitarOyente) quitarOyente();
    quitarOyente = alCambiarRespaldo((r) => {
      if (!cont.isConnected) { quitarOyente(); return; }
      pintarBotones(botones);
      const t = {
        ok: `Respaldo automático activo en “${r.archivo}”. Se actualiza solo con cada cambio.`,
        'sin-archivo': 'Elige un archivo y cada cambio se copiará ahí solo. Te recomiendo una carpeta de Google Drive o OneDrive para tener copia en la nube.',
        permiso: `Windows pide permiso otra vez para escribir en “${r.archivo}”. Toca Reconectar.`,
        error: 'No se pudo escribir el respaldo. Toca Reconectar o elige otro archivo.',
        'no-disponible': `Aquí no hay respaldo automático (el iPhone no lo permite). Toca Guardar copia una vez por semana y elige “Guardar en Archivos” o mándatela por WhatsApp.${r.ultima ? ` Última copia: ${new Date(r.ultima).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}.` : ' Todavía no has guardado ninguna.'}`,
      }[r.estado] || '';
      estadoTexto.textContent = t;
    });
    return seccion('Respaldo', 'Tus datos viven en este aparato (lo del celular no aparece en la compu). El respaldo es tu seguro.', estadoTexto, botones);
  }

  function pintarBotones(botones) {
    const archivo = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      if (!(await confirmar('Esto reemplaza TODOS tus datos con los del archivo. ¿Continuar?', 'Reemplazar'))) return;
      try { await importarRespaldo(await f.text()); aviso('Datos importados'); pintar(); }
      catch (err) { aviso(err.message || 'No se pudo leer el archivo'); }
    } });
    botones.replaceChildren(...[
      respaldoAutomaticoDisponible ? boton([icono('respaldo'), respaldo.archivo ? 'Cambiar archivo' : 'Activar respaldo automático'], async () => {
        try { await elegirArchivoRespaldo(); aviso('Respaldo automático activado'); }
        catch (e) { if (e.name !== 'AbortError') aviso('No se pudo activar'); }
      }, respaldo.archivo ? 'boton--suave' : 'boton--acento') : null,
      respaldo.estado === 'permiso' || respaldo.estado === 'error' ? boton('Reconectar', () => reconectarRespaldo(), 'boton--acento') : null,
      boton([icono('descargar'), respaldoAutomaticoDisponible ? 'Descargar copia' : 'Guardar copia'], async () => { if (await descargarRespaldo()) aviso('Copia lista'); }, respaldoAutomaticoDisponible ? 'boton--suave' : 'boton--acento'),
      boton('Importar respaldo', () => archivo.click(), 'boton--suave'),
      archivo].filter(Boolean));
  }

  let quitarOyente = null;
  pintar();
}
