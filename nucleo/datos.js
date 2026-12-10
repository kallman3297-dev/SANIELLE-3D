// Datos compartidos por todas las herramientas.
// Se guardan solos en la compu (IndexedDB) y, si eliges un archivo de
// respaldo, también se copian ahí cada vez que algo cambia.

const VERSION = 1;
const BD = 'taller3d'; // nombre interno: no cambiarlo o se pierden los datos guardados
const ALMACEN = 'kv';

export const nuevoId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export function estadoInicial() {
  const rollo = (n) => ({
    id: nuevoId(), marca: 'México Makers', tipo: 'PLA', acabado: '', color: `Color ${n}`,
    colorHex: '#d9d4cb', precioC: 25110, pesoG: 1000, envioC: 0,
  });
  return {
    version: VERSION,
    config: {
      impresora: {
        nombre: 'Bambu Lab A2L Combo (AMS Lite + kit de corte y dibujo)',
        cama: { x: 330, y: 320, z: 325 },
        precioC: 1790000,   // impresora + AMS Lite + kit, juntos
        horasVida: 5000,    // estimado, por confirmar
        watts: 95,          // referencia de la A1 con PLA; cambia al medir con wattímetro
      },
      luz: {
        escalon: 'excedente',
        tarifas: { basico: 1125, intermedio: 1369, excedente: 3944 }, // milésimas de $/kWh, CFE tarifa 1, 2026
      },
      trabajo: { horaC: 5000 }, // $50/h de arranque, por confirmar
      fallosC: 1000,            // 10%
      margenC: 10000,           // 100% = costo × 2
      comision: { nombre: 'Mercado Pago', porcentajeC: 0 },
      redondeoC: 500,           // al múltiplo de $5
      refacciones: [
        { id: nuevoId(), nombre: 'Boquilla 0.4 mm', costoC: 30000, horas: 1000, uso: 'impresion', estimado: true },
        { id: nuevoId(), nombre: 'Placa de impresión', costoC: 70000, horas: 2000, uso: 'impresion', estimado: true },
        { id: nuevoId(), nombre: 'Cuchilla', costoC: 20000, horas: 50, uso: 'corte', estimado: true },
        { id: nuevoId(), nombre: 'Tapete de corte', costoC: 40000, horas: 100, uso: 'corte', estimado: true },
      ],
    },
    filamentos: [1, 2, 3, 4, 5, 6, 7, 8].map(rollo),
    cotizaciones: [],
    borrador: null,
    pedidos: [],     // Rollos y pedidos
    consumos: [],    // movimientos de filamento (lo que se descuenta de cada rollo)
    tipografias: [], // tipografías que agregues tú (.ttf/.otf)
    esferas: null,   // último diseño de esferas
    tarjetas: null,  // último diseño de tarjetas y etiquetas
    letreros: null,  // último diseño de letreros y llaveros
    vitral: null,    // último marco de vitral (con su imagen)
    cabe: null,      // ajustes de ¿Cabe en la cama? (relleno y gramos por hora)
    rompecabezas: null, // último rompecabezas (con su imagen)
    planos: null,    // ajustes de planos seriados
  };
}

// ——— IndexedDB mínima (clave → valor) ———
let bd;
function abrirBD() {
  if (bd) return Promise.resolve(bd);
  return new Promise((ok, mal) => {
    const pedido = indexedDB.open(BD, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN);
    pedido.onsuccess = () => { bd = pedido.result; ok(bd); };
    pedido.onerror = () => mal(pedido.error);
  });
}
async function leer(clave) {
  const b = await abrirBD();
  return new Promise((ok, mal) => {
    const p = b.transaction(ALMACEN).objectStore(ALMACEN).get(clave);
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
}
async function escribir(clave, valor) {
  const b = await abrirBD();
  return new Promise((ok, mal) => {
    const t = b.transaction(ALMACEN, 'readwrite');
    t.objectStore(ALMACEN).put(valor, clave);
    t.oncomplete = () => ok();
    t.onerror = () => mal(t.error);
  });
}

// ——— Estado y avisos ———
export const estado = {};
const oyentes = new Set();
export const respaldo = { estado: 'cargando', ultima: null, archivo: null };
export function alCambiarRespaldo(fn) { oyentes.add(fn); fn(respaldo); return () => oyentes.delete(fn); }
function avisar() { oyentes.forEach((fn) => fn(respaldo)); }

let manija = null; // archivo de respaldo elegido
export const respaldoAutomaticoDisponible = typeof window !== 'undefined' && 'showSaveFilePicker' in window;

export async function cargar() {
  let guardado = null;
  let leido = false; // si la lectura falla, no se escriben los datos de inicio encima de los tuyos
  try { guardado = await leer('estado'); leido = true; } catch (e) { console.error(e); }
  // Cambios que no alcanzaron a guardarse en IndexedDB al recargar o cerrar (ver guardarPendiente).
  const pendiente = leerPendiente();
  if (pendiente) guardado = pendiente;
  Object.assign(estado, guardado && guardado.version ? migrar(guardado) : estadoInicial());
  if ((!guardado && leido) || pendiente) await escribir('estado', JSON.parse(JSON.stringify(estado)));
  borrarPendiente();
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* sin soporte */ }
  respaldo.ultima = (await leer('ultimoRespaldo').catch(() => null)) || null;
  if (respaldoAutomaticoDisponible) {
    manija = (await leer('archivoRespaldo').catch(() => null)) || null;
    respaldo.archivo = manija ? manija.name : null;
    respaldo.estado = manija ? await revisarPermiso(false) : 'sin-archivo';
  } else {
    respaldo.estado = 'no-disponible';
  }
  avisar();
  return estado;
}

function migrar(e) {
  // Aquí se irán agregando cambios de versión sin perder datos.
  // Un respaldo viejo o parcial puede no traer todas las partes: se llenan con las de inicio.
  const base = estadoInicial();
  const c = e.config || {};
  const objeto = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const config = {
    ...base.config, ...c,
    impresora: { ...base.config.impresora, ...objeto(c.impresora), cama: { ...base.config.impresora.cama, ...objeto(objeto(c.impresora).cama) } },
    luz: { ...base.config.luz, ...objeto(c.luz), tarifas: { ...base.config.luz.tarifas, ...objeto(objeto(c.luz).tarifas) } },
    trabajo: { ...base.config.trabajo, ...objeto(c.trabajo) },
    comision: { ...base.config.comision, ...objeto(c.comision) },
    refacciones: Array.isArray(c.refacciones) ? c.refacciones : base.config.refacciones,
  };
  const nuevo = { ...base, ...e, config, version: VERSION };
  for (const k of ['filamentos', 'cotizaciones', 'pedidos', 'consumos', 'tipografias']) {
    if (!Array.isArray(nuevo[k])) nuevo[k] = base[k];
  }
  return nuevo;
}

// ——— Guardado automático ———
let temporizador = null;
let cambios = 0;   // cuántas veces se pidió guardar
let guardados = 0; // hasta qué cambio ya quedó en IndexedDB
export function guardar() {
  cambios += 1;
  clearTimeout(temporizador);
  temporizador = setTimeout(guardarYa, 300);
}
export async function guardarYa() {
  clearTimeout(temporizador);
  temporizador = null;
  const hasta = cambios;
  await escribir('estado', JSON.parse(JSON.stringify(estado)));
  guardados = Math.max(guardados, hasta);
  if (guardados === cambios) borrarPendiente();
  await copiarAlArchivo();
}

// Al recargar, el navegador cancela lo que IndexedDB no terminó de escribir: si escribiste algo
// y recargaste en menos de un segundo, se perdía. Por eso, al salir, se deja una copia en
// localStorage (que escribe al instante) y la siguiente vez que abre se recupera.
const PENDIENTE = 'pezlab-pendiente';
function leerPendiente() {
  try {
    const t = typeof localStorage !== 'undefined' && localStorage.getItem(PENDIENTE);
    const e = t ? JSON.parse(t) : null;
    return e && e.version && e.config && Array.isArray(e.filamentos) ? e : null;
  } catch (e) { return null; }
}
function borrarPendiente() {
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(PENDIENTE); } catch (e) { /* sin localStorage */ }
}
function guardarPendiente() {
  if (guardados === cambios) return; // nada sin guardar
  try { localStorage.setItem(PENDIENTE, JSON.stringify(estado)); } catch (e) { borrarPendiente(); /* muy grande o sin localStorage: que no quede una copia vieja */ }
  guardarYa();
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') guardarPendiente();
  });
  window.addEventListener('pagehide', guardarPendiente);
}

// ——— Respaldo en archivo ———
export function paqueteDeRespaldo() {
  return JSON.stringify({ app: 'pez-lab', version: VERSION, exportado: new Date().toISOString(), datos: estado }, null, 2);
}

async function revisarPermiso(pedir) {
  if (!manija) return 'sin-archivo';
  const op = { mode: 'readwrite' };
  try {
    if ((await manija.queryPermission(op)) === 'granted') return 'ok';
    if (pedir && (await manija.requestPermission(op)) === 'granted') return 'ok';
  } catch (e) { console.error(e); }
  return 'permiso';
}

async function copiarAlArchivo() {
  if (!manija || respaldo.estado !== 'ok') return;
  try {
    const w = await manija.createWritable();
    await w.write(paqueteDeRespaldo());
    await w.close();
    respaldo.ultima = new Date().toISOString();
    await escribir('ultimoRespaldo', respaldo.ultima);
  } catch (e) {
    console.error(e);
    respaldo.estado = await revisarPermiso(false);
    if (respaldo.estado === 'ok') respaldo.estado = 'error';
  }
  avisar();
}

// Elegir (o cambiar) el archivo donde se copia todo automáticamente.
export async function elegirArchivoRespaldo() {
  manija = await window.showSaveFilePicker({
    suggestedName: `sanielle3d-respaldo.json`,
    id: 'taller3d-respaldo',
    startIn: 'documents',
    types: [{ description: 'Respaldo de Sanielle 3D', accept: { 'application/json': ['.json'] } }],
  });
  await escribir('archivoRespaldo', manija);
  respaldo.archivo = manija.name;
  respaldo.estado = await revisarPermiso(true);
  await copiarAlArchivo();
  avisar();
}

// Después de reiniciar la compu, el navegador puede pedir permiso otra vez.
export async function reconectarRespaldo() {
  respaldo.estado = await revisarPermiso(true);
  await copiarAlArchivo();
  avisar();
}

export async function descargarRespaldo() {
  // Fecha de aquí (no la de Londres): con toISOString, después de las 6 pm salía la de mañana.
  const d = new Date();
  const fecha = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const nombre = `sanielle3d-respaldo-${fecha}.json`;
  const blob = new Blob([paqueteDeRespaldo()], { type: 'application/json' });
  let hecho = false;
  // En el iPhone: menú de compartir (Guardar en Archivos, iCloud, WhatsApp…). En la compu: se descarga.
  const archivo = typeof File !== 'undefined' ? new File([blob], nombre, { type: 'application/json' }) : null;
  if (archivo && matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [archivo] })) {
    try { await navigator.share({ files: [archivo] }); hecho = true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  if (!hecho) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  respaldo.ultima = new Date().toISOString();
  await escribir('ultimoRespaldo', respaldo.ultima).catch(() => {});
  avisar();
  return true;
}

// Reemplaza todos los datos con los de un archivo de respaldo.
export async function importarRespaldo(texto) {
  let json;
  try { json = JSON.parse(texto); } catch (e) { throw new Error('Ese archivo no es un respaldo de la app (no se pudo leer).'); }
  const datos = (json && json.datos) || json;
  if (!datos || typeof datos !== 'object' || !datos.config || typeof datos.config !== 'object' || !Array.isArray(datos.filamentos)) {
    throw new Error('Ese archivo no es un respaldo de la app.');
  }
  Object.keys(estado).forEach((k) => delete estado[k]);
  Object.assign(estado, migrar(datos));
  await guardarYa();
}
