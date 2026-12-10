// Calculadora de costos y precio (v1).
import { h, campo, selector, boton, seccion, confirmar, aviso, elegir } from '../../nucleo/ui.js';
import { icono } from '../../nucleo/iconos.js';
import { pesos, porcentaje, horasMinutos } from '../../nucleo/dinero.js';
import { cotizar } from '../../nucleo/calculos.js';
import { nuevoId } from '../../nucleo/datos.js';
import { leerArchivoBambu, rolloParecido } from '../../nucleo/bambu.js';

const vacia = (estado) => ({
  id: null,
  nombre: '',
  filamentos: [{ filamentoId: estado.filamentos[0]?.id || '', gramos: 0 }],
  minutosImpresion: 0,
  minutosManual: 0,
  piezas: 1,
  extras: [],
  usarComision: false,
  sinGuardar: false,
});

const copia = (x) => JSON.parse(JSON.stringify(x));

// Completa lo que le falte a un borrador (los que mandan otras herramientas o un respaldo viejo).
function completar(borrador, estado) {
  const base = vacia(estado);
  for (const k of ['filamentos', 'extras']) if (!Array.isArray(borrador[k])) borrador[k] = base[k];
  if (typeof borrador.nombre !== 'string') borrador.nombre = '';
  return borrador;
}

export function montar(cont, { estado, guardar, ir }) {
  if (!estado.borrador) estado.borrador = vacia(estado);
  completar(estado.borrador, estado);
  const b = () => estado.borrador;
  const resultadoCaja = h('aside', { class: 'tarjeta resultado' });
  let ultimaImportacion = null; // { imagen, texto } solo mientras la pantalla está abierta

  const cambio = (fn) => (v) => { fn(v); b().sinGuardar = true; guardar(); pintarResultado(); };
  const estructura = (fn) => { fn(); b().sinGuardar = true; guardar(); pintar(); };

  function calcular() {
    try { return cotizar(b(), estado.config, estado.filamentos); }
    catch (e) { return { error: e.message }; }
  }

  // ——— Importar desde Bambu Studio ———
  function importarZona() {
    const entrada = h('input', { type: 'file', accept: '.3mf', hidden: true, onchange: (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (f) importar(f);
    } });
    return h('div', {
      class: 'tarjeta zona-importar', role: 'button', tabindex: '0',
      onclick: () => entrada.click(),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); entrada.click(); } },
    },
    ultimaImportacion?.imagen ? h('img', { src: ultimaImportacion.imagen, alt: '', class: 'zona-importar__imagen' }) : h('span', { class: 'tarjeta-herr__icono' }, icono('respaldo')),
    h('span', { class: 'zona-importar__texto' },
      h('strong', {}, ultimaImportacion ? ultimaImportacion.texto : 'Arrastra aquí tu .gcode.3mf'),
      h('span', {}, ultimaImportacion
        ? 'Revisa que cada color sea el rollo correcto. Arrastra otro archivo para cambiar.'
        : 'O toca para elegirlo. Llena solo los gramos por color, el tiempo y las piezas.')),
    entrada);
  }

  async function importar(archivo) {
    if (!/\.3mf$/i.test(archivo.name)) { aviso('Ese archivo no es .3mf'); return; }
    let leido;
    try { leido = await leerArchivoBambu(await archivo.arrayBuffer(), archivo.name); }
    catch (e) { aviso(e.message); return; }
    let placa = leido.placas[0];
    if (leido.placas.length > 1) {
      const i = await elegir('El archivo tiene varias placas. ¿Cuál cotizas?', leido.placas.map((p) => ({
        titulo: `Placa ${p.indice}`,
        detalle: `${horasMinutos(p.minutos)} · ${p.filamentos.reduce((s, f) => s + f.gramos, 0)} g · ${p.objetos.length} pieza${p.objetos.length === 1 ? '' : 's'}`,
        imagen: p.imagen,
      })));
      if (i === null) return;
      placa = leido.placas[i];
    }
    if (b().sinGuardar && !(await confirmar('Importar empieza una cotización nueva y la actual tiene cambios sin guardar. ¿Continuar?', 'Importar'))) return;

    const usados = new Set();
    const lineas = placa.filamentos.map((f) => {
      const { rollo, seguro } = rolloParecido(f, estado.filamentos, usados);
      if (rollo) usados.add(rollo.id);
      return { filamentoId: rollo?.id || '', gramos: f.gramos, colorArchivo: f.color, tipoArchivo: f.tipo, seguro };
    });
    estado.borrador = {
      ...vacia(estado),
      nombre: leido.placas.length > 1 ? `${leido.nombre} · placa ${placa.indice}` : leido.nombre,
      filamentos: lineas.length ? lineas : vacia(estado).filamentos,
      minutosImpresion: placa.minutos,
      piezas: Math.max(1, placa.objetos.length),
      origen: { archivo: archivo.name, placa: placa.indice },
      sinGuardar: true,
    };
    const gramos = lineas.reduce((s, l) => s + l.gramos, 0);
    ultimaImportacion = {
      imagen: placa.imagen,
      texto: `${archivo.name} · ${horasMinutos(placa.minutos)} · ${gramos} g en ${lineas.length} color${lineas.length === 1 ? '' : 'es'}`,
    };
    guardar();
    pintar();
    const dudosos = lineas.filter((l) => !l.seguro).length;
    aviso(dudosos ? `Listo. Revisa ${dudosos === 1 ? 'el color marcado' : `los ${dudosos} colores marcados`}` : 'Listo: datos importados');
  }

  // ——— Formulario ———
  function trabajo() {
    return seccion('Trabajo', null,
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Nombre', tipo: 'texto', valor: b().nombre, alCambiar: cambio((v) => { b().nombre = v; }), ancho: 'grande' }),
        campo({ etiqueta: 'Piezas por placa', tipo: 'entero', valor: b().piezas, min: 1, alCambiar: cambio((v) => { b().piezas = v; }), ancho: 'chico' })));
  }

  function filamentos() {
    if (!estado.filamentos.length) {
      return seccion('Filamento', null, h('p', { class: 'vacio' }, 'Primero agrega tus rollos en Configuración.'),
        h('div', { class: 'botones' }, boton('Ir a Configuración', () => ir('configuracion'), 'boton--suave')));
    }
    const opciones = estado.filamentos.map((f) => [f.id, [f.color, f.tipo, f.acabado].filter(Boolean).join(' · ')]);
    return seccion('Filamento', 'Un renglón por color. Los gramos vienen en Bambu Studio o Bambu Handy.',
      h('div', { class: 'lista' }, b().filamentos.map((linea, i) => {
        // Si el rollo se borró (o no hay ninguno elegido), se dice; si no, el selector enseñaría otro rollo que no cuenta en el costo.
        const existe = estado.filamentos.some((f) => f.id === linea.filamentoId);
        return h('div', { class: `renglon${(linea.colorArchivo && !linea.seguro) || !existe ? ' renglon--revisar' : ''}` },
        selector({ etiqueta: `Color ${i + 1}`, valor: linea.filamentoId,
          opciones: existe ? opciones : [[linea.filamentoId || '', linea.filamentoId ? '— Rollo borrado: elige otro —' : '— Elige el rollo —'], ...opciones],
          alCambiar: (v) => estructura(() => { linea.filamentoId = v; linea.seguro = true; }), ancho: 'grande' }),
        campo({ etiqueta: 'Gramos', tipo: 'entero', valor: linea.gramos, sufijo: h('i', {}, 'g'), alCambiar: cambio((v) => { linea.gramos = v; }), ancho: 'chico' }),
        b().filamentos.length > 1
          ? h('button', { type: 'button', class: 'boton boton--icono', title: 'Quitar', onclick: () => estructura(() => b().filamentos.splice(i, 1)) }, icono('borrar'))
          : null,
        linea.colorArchivo ? colorDelArchivo(linea) : null);
      })),
      h('div', { class: 'botones' }, boton([icono('mas'), 'Agregar color'], () => estructura(() => {
        const usados = new Set(b().filamentos.map((f) => f.filamentoId));
        const siguiente = estado.filamentos.find((f) => !usados.has(f.id)) || estado.filamentos[0];
        b().filamentos.push({ filamentoId: siguiente.id, gramos: 0 });
      }), 'boton--suave')));
  }

  // Muestra el color que trae el archivo y permite guardarlo en el rollo elegido.
  function colorDelArchivo(linea) {
    const rollo = estado.filamentos.find((r) => r.id === linea.filamentoId);
    const yaCoincide = rollo && (rollo.colorHex || '').toUpperCase() === linea.colorArchivo;
    return h('div', { class: 'color-archivo' },
      h('span', { class: 'muestra', style: `background:${linea.colorArchivo}` }),
      h('span', {}, `En el archivo: ${linea.tipoArchivo} ${linea.colorArchivo}`),
      linea.seguro ? null : h('b', {}, ' · revisa que sea el rollo correcto'),
      rollo && !yaCoincide ? h('button', { type: 'button', class: 'enlace', onclick: () => estructura(() => {
        rollo.colorHex = linea.colorArchivo;
        linea.seguro = true;
        aviso(`“${rollo.color}” recordará este color`);
      }) }, 'Guardar este color en el rollo') : null);
  }

  function tiempo() {
    const m = b().minutosImpresion;
    let horas = Math.floor(m / 60);
    let mins = m % 60;
    const actualizar = () => { b().minutosImpresion = horas * 60 + mins; };
    return seccion('Tiempo', 'Lo que tarda la impresora y lo que te toma a ti.',
      h('div', { class: 'filas' },
        campo({ etiqueta: 'Horas', tipo: 'entero', valor: horas, sufijo: h('i', {}, 'h'), alCambiar: cambio((v) => { horas = v; actualizar(); }), ancho: 'chico' }),
        campo({ etiqueta: 'Minutos', tipo: 'entero', valor: mins, sufijo: h('i', {}, 'min'), alCambiar: cambio((v) => { mins = v; actualizar(); }), ancho: 'chico' }),
        campo({ etiqueta: 'Trabajo manual', tipo: 'entero', valor: b().minutosManual, sufijo: h('i', {}, 'min'), alCambiar: cambio((v) => { b().minutosManual = v; }), ancho: 'medio',
          ayuda: 'Quitar soportes, lijar, pintar, armar' })));
  }

  function extras() {
    return seccion('Extras', 'Argollas, imanes, pintura, empaque, envío…',
      b().extras.length ? h('div', { class: 'lista' }, b().extras.map((e, i) => h('div', { class: 'renglon' },
        campo({ etiqueta: 'Concepto', tipo: 'texto', valor: e.nombre, alCambiar: cambio((v) => { e.nombre = v; }), ancho: 'medio' }),
        campo({ etiqueta: 'Cantidad', tipo: 'entero', valor: e.cantidad, alCambiar: cambio((v) => { e.cantidad = v; }), ancho: 'chico' }),
        campo({ etiqueta: 'Costo c/u', valor: e.costoC, alCambiar: cambio((v) => { e.costoC = v; }), ancho: 'chico' }),
        h('button', { type: 'button', class: 'boton boton--icono', title: 'Quitar', onclick: () => estructura(() => b().extras.splice(i, 1)) }, icono('borrar'))))) : null,
      h('div', { class: 'botones' }, boton([icono('mas'), 'Agregar extra'], () => estructura(() => {
        b().extras.push({ nombre: '', cantidad: 1, costoC: 0 });
      }), 'boton--suave')));
  }

  function comision() {
    const com = estado.config.comision;
    return seccion('Venta', null,
      h('label', { class: 'interruptor' },
        h('input', { type: 'checkbox', checked: b().usarComision, onchange: (e) => cambio((v) => { b().usarComision = v; })(e.target.checked) }),
        h('span', {}, `Cobrar con ${com.nombre || 'comisión'} (${porcentaje(com.porcentajeC)})`)),
      com.porcentajeC ? null : h('p', { class: 'campo__ayuda', style: 'margin:6px 0 0' }, 'Pon el porcentaje en Configuración.'));
  }

  // ——— Resultado ———
  function pintarResultado() {
    const r = calcular();
    if (r.error) { resultadoCaja.replaceChildren(h('p', {}, r.error)); return; }
    const filasDesglose = [
      ['Filamento', `${r.gramos} g`, r.filamento],
      ['Luz', horasMinutos(r.minutos), r.luz],
      ['Desgaste de la impresora', null, r.desgaste],
      ['Refacciones', null, r.refacciones],
      ['Fallos', porcentaje(estado.config.fallosC), r.fallos],
      ['Tu trabajo', `${b().minutosManual} min`, r.trabajo],
      ['Extras', null, r.extras],
    ];
    resultadoCaja.replaceChildren(
      h('div', { class: 'resultado__precio' },
        h('small', {}, r.piezas > 1 ? 'Precio sugerido por pieza' : 'Precio sugerido'),
        h('strong', {}, pesos(r.porPieza)),
        h('span', {}, r.piezas > 1 ? `${r.piezas} piezas = ${pesos(r.total)}` : `Margen ${porcentaje(estado.config.margenC)}, redondeado`)),
      h('div', { class: 'resumen' },
        h('div', {}, h('small', {}, r.piezas > 1 ? 'Mínimo por pieza' : 'Precio mínimo'), h('b', {}, pesos(r.minimoPieza))),
        h('div', { class: r.ganancia >= 0 ? 'positivo' : 'negativo' }, h('small', {}, 'Ganancia'), h('b', {}, pesos(r.ganancia))),
        h('div', {}, h('small', {}, 'Costo total'), h('b', {}, pesos(r.costo))),
        cuartoDato(r)),
      h('table', { class: 'desglose' },
        h('tbody', {},
          filasDesglose.map(([n, d, v]) => h('tr', {}, h('td', {}, n, d ? h('small', {}, ` · ${d}`) : null), h('td', {}, pesos(v)))),
          h('tr', { class: 'total' }, h('td', {}, 'Costo total'), h('td', {}, pesos(r.costo))))),
      h('div', { class: 'botones' },
        boton(b().id ? 'Guardar cambios' : 'Guardar en historial', guardarCotizacion, 'boton--acento'),
        b().id && !b().sinGuardar ? boton([icono('rollo'), 'Hacer pedido'], () => {
          estado.pedidoNuevo = { cotizacionId: b().id };
          guardar();
          ir('rollos');
        }, 'boton--suave') : null,
        boton('Nueva', nueva, 'boton--suave')),
    );
  }

  // Cuarto recuadro: comisión, ganancia por pieza o ganancia por hora de impresora.
  function cuartoDato(r) {
    if (b().usarComision) return h('div', {}, h('small', {}, 'Comisión'), h('b', {}, pesos(r.comision)));
    if (r.piezas > 1) return h('div', {}, h('small', {}, 'Ganancia por pieza'), h('b', {}, pesos(r.gananciaPieza)));
    return h('div', {}, h('small', {}, 'Ganancia por hora de impresión'),
      h('b', {}, r.minutos ? pesos(Math.round((r.ganancia * 60) / r.minutos)) : '—'));
  }

  // ——— Historial ———
  function guardarCotizacion() {
    const r = calcular();
    if (r.error) return;
    const entrada = copia(b());
    delete entrada.sinGuardar;
    if (!(entrada.nombre || '').trim()) entrada.nombre = 'Sin nombre';
    const registro = { id: entrada.id || nuevoId(), nombre: entrada.nombre, fecha: new Date().toISOString(), entrada, resultado: r };
    registro.entrada.id = registro.id;
    const i = estado.cotizaciones.findIndex((x) => x.id === registro.id);
    if (i >= 0) estado.cotizaciones[i] = registro; else estado.cotizaciones.unshift(registro);
    b().id = registro.id;
    b().nombre = entrada.nombre;
    b().sinGuardar = false;
    guardar();
    aviso(i >= 0 ? 'Cambios guardados' : 'Guardada en el historial');
    pintar();
  }

  async function nueva() {
    if (b().sinGuardar && !(await confirmar('Esta cotización tiene cambios sin guardar en el historial. ¿Empezar una nueva?', 'Empezar nueva'))) return;
    estado.borrador = vacia(estado);
    guardar();
    pintar();
  }

  async function abrir(reg, duplicar = false) {
    if (b().sinGuardar && !(await confirmar('La cotización actual tiene cambios sin guardar. ¿Abrir otra?', 'Abrir'))) return;
    const entrada = copia(reg.entrada);
    if (duplicar) {
      entrada.id = null;
      entrada.nombre = `${reg.nombre} (copia)`;
    }
    entrada.sinGuardar = duplicar;
    estado.borrador = entrada;
    guardar();
    pintar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (duplicar) aviso('Copia lista para editar');
  }

  function historial() {
    const lista = estado.cotizaciones;
    const fecha = (iso) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
    return seccion('Historial', lista.length ? `${lista.length} cotizaciones guardadas` : null,
      lista.length
        ? h('div', { class: 'historial' }, lista.map((reg) => {
          const r = reg.resultado;
          return h('div', { class: 'historial__item' },
            h('div', {},
              h('strong', {}, reg.nombre),
              h('small', {}, `${fecha(reg.fecha)} · ${r.gramos} g · ${horasMinutos(r.minutos)}${r.piezas > 1 ? ` · ${r.piezas} piezas` : ''}`)),
            h('div', { class: 'historial__precio' }, pesos(r.porPieza), r.piezas > 1 ? h('small', {}, ' c/u') : null),
            h('div', { class: 'historial__acciones' },
              h('button', { type: 'button', class: 'boton boton--icono', title: 'Abrir', onclick: () => abrir(reg) }, icono('abrir')),
              h('button', { type: 'button', class: 'boton boton--icono', title: 'Duplicar', onclick: () => abrir(reg, true) }, icono('copiar')),
              h('button', { type: 'button', class: 'boton boton--icono borrar', title: 'Borrar', onclick: async () => {
                if (!(await confirmar(`¿Borrar “${reg.nombre}” del historial?`, 'Borrar'))) return;
                estado.cotizaciones.splice(estado.cotizaciones.indexOf(reg), 1);
                if (b().id === reg.id) { b().id = null; b().sinGuardar = true; }
                guardar(); pintar();
              } }, icono('borrar'))));
        }))
        : h('p', { class: 'vacio' }, 'Aún no hay cotizaciones. Guarda la primera y aparecerá aquí.'));
  }

  function pintar() {
    cont.replaceChildren(
      h('h1', { class: 'titulo-herr' }, 'Calculadora de costos'),
      h('p', { class: 'subtitulo' }, 'Captura una placa y ve cuánto te cuesta y a cuánto venderla.'),
      h('div', { class: 'calc' },
        h('div', {}, importarZona(), trabajo(), filamentos(), tiempo(), extras(), comision()),
        resultadoCaja),
      historial(),
    );
    pintarResultado();
  }

  // Arrastrar el archivo a cualquier parte de la calculadora
  cont.addEventListener('dragover', (e) => { e.preventDefault(); cont.classList.add('arrastrando'); });
  cont.addEventListener('dragleave', (e) => { if (!cont.contains(e.relatedTarget)) cont.classList.remove('arrastrando'); });
  cont.addEventListener('drop', (e) => {
    e.preventDefault();
    cont.classList.remove('arrastrando');
    const f = e.dataTransfer.files[0];
    if (f) importar(f);
  });

  pintar();
}
