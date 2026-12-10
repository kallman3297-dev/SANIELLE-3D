// Arranque del programa: carga los datos, dibuja el inicio y abre cada herramienta.
import { cargar, estado, guardar, guardarYa, respaldo, alCambiarRespaldo, reconectarRespaldo, elegirArchivoRespaldo } from './datos.js';
import { herramientas } from '../herramientas/registro.js';
import { h, aviso } from './ui.js';
import { icono } from './iconos.js';

// El nombre del programa vive aquí (y en index.html y manifest.webmanifest).
export const NOMBRE = 'Sanielle 3D';

const principal = document.getElementById('principal');
const chip = document.getElementById('chip-respaldo');
const ctx = { estado, guardar, ir: (id) => { location.hash = `#/${id}`; } };

function hora(iso) {
  return new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

// Sin respaldo automático (iPhone, Safari): recuerda hacer una copia si ya pasó una semana.
function manual(r) {
  const dias = r.ultima ? Math.floor((Date.now() - new Date(r.ultima)) / 86400000) : null;
  const hayDatos = (estado.pedidos || []).length > 0;
  if (dias === null) return hayDatos ? ['Haz un respaldo', 'respaldo', 'chip--aviso'] : ['Respaldo', 'respaldo', ''];
  if (dias >= 7) return [`Respaldo de hace ${dias} días`, 'respaldo', 'chip--aviso'];
  return [dias === 0 ? 'Respaldo de hoy' : `Respaldo de hace ${dias} día${dias === 1 ? '' : 's'}`, 'ok', ''];
}

// Indicador de respaldo en la barra de arriba.
function pintarChip(r) {
  const textos = {
    cargando: ['Cargando…', null, ''],
    ok: [r.ultima ? `Respaldo al día · ${hora(r.ultima)}` : 'Respaldo activo', 'ok', 'chip--ok'],
    'sin-archivo': ['Activa el respaldo automático', 'respaldo', 'chip--aviso'],
    permiso: ['Toca para reconectar el respaldo', 'alerta', 'chip--aviso'],
    error: ['No se pudo respaldar · reintentar', 'alerta', 'chip--error'],
    'no-disponible': manual(r),
  };
  const [texto, ic, clase] = textos[r.estado] || textos.cargando;
  chip.className = `chip ${clase}`;
  chip.replaceChildren(ic ? icono(ic) : '', h('span', {}, texto));
  chip.title = r.archivo ? `Archivo: ${r.archivo}` : '';
}

chip.addEventListener('click', async () => {
  try {
    if (respaldo.estado === 'sin-archivo') { await elegirArchivoRespaldo(); aviso('Respaldo automático activado'); }
    else if (respaldo.estado === 'permiso' || respaldo.estado === 'error') await reconectarRespaldo();
    else ctx.ir('configuracion');
  } catch (e) { if (e.name !== 'AbortError') aviso('No se pudo activar el respaldo'); }
});

function tarjeta(t) {
  const contenido = [
    h('span', { class: 'tarjeta-herr__icono' }, icono(t.icono)),
    h('span', { class: 'tarjeta-herr__texto' },
      h('strong', {}, t.nombre),
      h('span', {}, t.descripcion),
      t.id === 'rollos' ? resumenPedidos() : null),
    t.pronto ? h('em', { class: 'etiqueta' }, 'Pronto') : null,
  ];
  return t.pronto
    ? h('div', { class: 'tarjeta tarjeta-herr tarjeta-herr--pronto', 'aria-disabled': 'true' }, ...contenido)
    : h('a', { class: 'tarjeta tarjeta-herr', href: `#/${t.id}` }, ...contenido);
}

// En la tarjeta de pedidos: cuántos hay activos y cuánto te deben (lo primero que quieres ver en el celular).
function resumenPedidos() {
  const activos = (estado.pedidos || []).filter((p) => ['pendiente', 'imprimiendo', 'listo'].includes(p.estado));
  if (!activos.length) return null;
  const deben = activos.reduce((s, p) => s + Math.max(0, (p.precioC || 0) - (p.pagadoC || 0)), 0);
  return h('b', { class: 'tarjeta-herr__resumen' },
    `${activos.length} pedido${activos.length === 1 ? '' : 's'} activo${activos.length === 1 ? '' : 's'}${deben ? ` · te deben $${(deben / 100).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''}`);
}

function inicio() {
  document.title = NOMBRE;
  const n = estado.cotizaciones.length;
  principal.append(
    h('section', { class: 'portada' },
      h('p', { class: 'portada__saludo' }, 'Hola, Jared'),
      h('h1', {}, '¿Qué vamos a hacer hoy?'),
      h('p', { class: 'portada__dato' },
        `${estado.config.impresora.nombre} · ${estado.filamentos.length} rollos · ${n} cotizacion${n === 1 ? '' : 'es'} guardada${n === 1 ? '' : 's'}`)),
    h('div', { class: 'rejilla' }, herramientas.map(tarjeta)),
  );
}

function migas(herr) {
  return h('nav', { class: 'migas' }, h('a', { href: '#/' }, '← Inicio'), h('span', {}, herr.nombre));
}

function problema(titulo, texto) {
  return h('section', { class: 'tarjeta seccion', role: 'alert' },
    h('header', { class: 'seccion__cabeza' }, h('h2', {}, titulo), h('p', {}, texto)),
    h('div', { class: 'botones' }, h('button', { type: 'button', class: 'boton', onclick: () => location.reload() }, 'Recargar')));
}

// Cada vez que cambias de pantalla sube este número. Si una herramienta termina de cargar
// cuando ya te fuiste a otra pantalla, no se dibuja (antes salía encimada en la nueva).
let turno = 0;
// Si llegó una versión nueva del programa, se recarga al cambiar de pantalla (sin perder lo que haces).
let versionNueva = false;

async function mostrar() {
  if (versionNueva) {
    // Primero se guarda lo pendiente (por ejemplo, lo que Cotizar le acaba de pasar a la calculadora).
    try { await guardarYa(); } catch (e) { console.error(e); }
    location.reload();
    return;
  }
  const mio = ++turno;
  const ruta = location.hash.replace(/^#\/?/, '');
  principal.replaceChildren();
  window.scrollTo(0, 0);
  if (!ruta) return inicio();
  const herr = herramientas.find((x) => x.id === ruta && !x.pronto);
  if (!herr) { location.hash = '#/'; return; }
  document.title = `${herr.nombre} · ${NOMBRE}`;
  let modulo;
  try {
    modulo = await herr.cargar();
  } catch (e) {
    if (mio !== turno) return;
    console.error(e);
    principal.append(migas(herr), problema('No se pudo abrir esta herramienta',
      'Revisa tu internet y vuelve a intentar. Si sigue igual, abre la app una vez con internet para que se guarde completo.'));
    return;
  }
  if (mio !== turno) return; // ya estás en otra pantalla
  const cont = h('div', { class: 'herramienta' });
  principal.append(migas(herr), cont);
  try {
    modulo.montar(cont, ctx);
  } catch (e) {
    console.error(e);
    cont.append(problema('Algo falló al abrir esta herramienta', 'Recarga la página. Tus datos están guardados.'));
  }
}

(async () => {
  alCambiarRespaldo(pintarChip);
  try {
    await cargar();
  } catch (e) {
    console.error(e);
    principal.append(problema('No se pudieron leer tus datos',
      'El navegador no dejó abrir el almacén de la app. Cierra otras pestañas de la app y recarga. Si usas una ventana privada, abre una normal.'));
    return;
  }
  window.addEventListener('hashchange', mostrar);
  mostrar();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const habiaVersion = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (habiaVersion) versionNueva = true; });
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Sin modo offline:', e));
  }
})();
