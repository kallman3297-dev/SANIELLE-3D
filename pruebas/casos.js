// Casos de prueba de las fórmulas. Los resultados esperados se calcularon a mano.
import { aEntero, aTexto, pesos, porcentaje, horasMinutos, redondearArriba } from '../nucleo/dinero.js';
import { costoFilamento, costoLuz, costoPorTiempo, cotizar } from '../nucleo/calculos.js';
import { leerArchivoBambu, leerSliceInfo, rolloParecido } from '../nucleo/bambu.js';
import { casosMotor, casosOpenSCAD, casosTarjetas, casosPedidos, casosVitral, casosCabe, casosRompecabezas, casosPlanos, casosRevisionGestion, casosRevisionDiseno, casosRevisionApp, casosRevisionMotor, casosTickets } from './casos-motor.js';

const rollo = { id: 'r1', tipo: 'PLA', color: 'Rojo', precioC: 25110, pesoG: 1000, envioC: 0 };
const rollo2 = { id: 'r2', tipo: 'PLA', color: 'Blanco', precioC: 30000, pesoG: 1000, envioC: 5000 };
const config = {
  impresora: { precioC: 1790000, horasVida: 5000, watts: 95 },
  luz: { escalon: 'excedente', tarifas: { basico: 1125, intermedio: 1369, excedente: 3944 } },
  trabajo: { horaC: 5000 },
  fallosC: 1000, margenC: 10000, redondeoC: 500,
  comision: { nombre: 'Mercado Pago', porcentajeC: 349 },
  refacciones: [
    { nombre: 'Boquilla', costoC: 30000, horas: 1000, uso: 'impresion' },
    { nombre: 'Placa', costoC: 70000, horas: 2000, uso: 'impresion' },
    { nombre: 'Cuchilla', costoC: 20000, horas: 50, uso: 'corte' },
  ],
};
const base = {
  filamentos: [{ filamentoId: 'r1', gramos: 50 }],
  minutosImpresion: 150, minutosManual: 15, piezas: 1,
  extras: [{ nombre: 'Argolla', cantidad: 1, costoC: 300 }],
  usarComision: false,
};

export const casos = [
  // Lectura de números
  ['"251.10" → 25110 centavos', () => aEntero('251.10'), 25110],
  ['"$1,790" → 179000 centavos', () => aEntero('$1,790'), 179000],
  ['"3.49" % → 349', () => aEntero('3.49'), 349],
  ['"1.369" $/kWh → 1369 milésimas', () => aEntero('1.369', 3), 1369],
  ['"0.005" → redondea a 1 centavo', () => aEntero('0.005'), 1],
  ['"abc" no es número', () => aEntero('abc'), null],
  ['"12" entero → 12', () => aEntero('12', 0), 12],
  ['25110 → "251.10"', () => aTexto(25110), '251.10'],
  ['Formato $1,790,000.00', () => pesos(179000000), '$1,790,000.00'],
  ['Formato 3.49%', () => porcentaje(349), '3.49%'],
  ['Formato 2:30 h', () => horasMinutos(150), '2:30 h'],
  ['Redondeo 82 → 85 (múltiplo $5)', () => redondearArriba(8200, 500), 8500],
  ['Redondeo 85 se queda en 85', () => redondearArriba(8500, 500), 8500],

  // Piezas de la fórmula
  ['Filamento: 50 g de rollo $251.10/kg = $12.56', () => costoFilamento(rollo, 50), 1256],
  ['Filamento con envío: 20 g de ($300 + $50)/kg = $7.00', () => costoFilamento(rollo2, 20), 700],
  ['Luz: 95 W × 2.5 h × $3.944 = $0.94', () => costoLuz(95, 150, 3944), 94],
  ['Luz del brief: 100 W × 5 h × $3.944 = $1.97', () => costoLuz(100, 300, 3944), 197],
  ['Desgaste: $17,900 ÷ 5000 h × 2.5 h = $8.95', () => costoPorTiempo(1790000, 5000, 150), 895],
  ['Boquilla: $300 ÷ 1000 h × 2.5 h = $0.75', () => costoPorTiempo(30000, 1000, 150), 75],
  ['Placa: $700 ÷ 2000 h × 2.5 h = $0.875 → $0.88', () => costoPorTiempo(70000, 2000, 150), 88],

  // Cotización completa (sin comisión)
  // máquina = 12.56 + 0.94 + 8.95 + (0.75 + 0.88) = 24.08 · fallos 10% = 2.41
  // trabajo = 50 × 15/60 = 12.50 · extras = 3.00 · costo = 41.99
  // sugerido = 41.99 × 2 = 83.98 → 85.00 · ganancia = 43.01
  ['Costo total = $41.99', () => cotizar(base, config, [rollo]).costo, 4199],
  ['Fallos solo sobre material, luz y máquina = $2.41', () => cotizar(base, config, [rollo]).fallos, 241],
  ['La cuchilla (corte) no entra al imprimir = $1.63', () => cotizar(base, config, [rollo]).refacciones, 163],
  ['Precio mínimo = $41.99', () => cotizar(base, config, [rollo]).minimo, 4199],
  ['Precio sugerido = $85.00', () => cotizar(base, config, [rollo]).total, 8500],
  ['Ganancia = $43.01', () => cotizar(base, config, [rollo]).ganancia, 4301],

  // Con comisión 3.49%
  // mínimo = 41.99 ÷ 0.9651 = 43.508… → 43.51 · sugerido = 83.98 ÷ 0.9651 = 87.017… → 90.00
  // comisión = 90 × 3.49% = 3.141 → 3.14 · ganancia = 90 − 3.14 − 41.99 = 44.87
  ['Con comisión: mínimo = $43.51', () => cotizar({ ...base, usarComision: true }, config, [rollo]).minimo, 4351],
  ['Con comisión: sugerido = $90.00', () => cotizar({ ...base, usarComision: true }, config, [rollo]).total, 9000],
  ['Con comisión: comisión = $3.14', () => cotizar({ ...base, usarComision: true }, config, [rollo]).comision, 314],
  ['Con comisión: ganancia = $44.87', () => cotizar({ ...base, usarComision: true }, config, [rollo]).ganancia, 4487],

  // 4 piezas por placa: 83.98 ÷ 4 = 20.995 → 21.00 → $25.00 c/u · total $100
  ['4 piezas: $25.00 por pieza', () => cotizar({ ...base, piezas: 4 }, config, [rollo]).porPieza, 2500],
  ['4 piezas: total $100.00', () => cotizar({ ...base, piezas: 4 }, config, [rollo]).total, 10000],
  ['4 piezas: mínimo por pieza $10.50', () => cotizar({ ...base, piezas: 4 }, config, [rollo]).minimoPieza, 1050],

  // Multicolor: 50 g rojo ($12.56) + 20 g blanco con envío ($7.00) = $19.56
  ['Multicolor: filamento = $19.56', () => cotizar({ ...base, filamentos: [{ filamentoId: 'r1', gramos: 50 }, { filamentoId: 'r2', gramos: 20 }] }, config, [rollo, rollo2]).filamento, 1956],
  ['Multicolor: 70 g en total', () => cotizar({ ...base, filamentos: [{ filamentoId: 'r1', gramos: 50 }, { filamentoId: 'r2', gramos: 20 }] }, config, [rollo, rollo2]).gramos, 70],

  // Casos raros
  ['Todo en cero no truena: precio $0', () => cotizar({ filamentos: [], minutosImpresion: 0, minutosManual: 0, piezas: 1, extras: [] }, config, []).total, 0],
  ['Rollo borrado cuenta $0', () => cotizar({ ...base, filamentos: [{ filamentoId: 'x', gramos: 50 }] }, config, [rollo]).filamento, 0],
];

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Pruebas del lector de .gcode.3mf con un archivo de ejemplo (pruebas/ejemplo.gcode.3mf).
// Placa 1: 9000 s, rojo 35.20 g + blanco 15.10 g, 4 esferas. Placa 2: 3723.5 s, PETG negro 12 g, 1 llavero (otro omitido).
async function casosArchivo(buffer) {
  const a = await leerArchivoBambu(buffer, 'Esferas navidad.gcode.3mf');
  const [p1, p2] = a.placas;
  const rollos = [
    { id: 'rojo', tipo: 'PLA', colorHex: '#E01010' },
    { id: 'blanco', tipo: 'PLA', colorHex: '#F5F5F5' },
    { id: 'negro', tipo: 'PETG', colorHex: '#111111' },
  ];
  return [
    ['Archivo: nombre sin extensión', a.nombre, 'Esferas navidad'],
    ['Archivo: encuentra 2 placas', a.placas.length, 2],
    ['Placa 1: 9000 s = 150 min', p1.minutos, 150],
    ['Placa 1: gramos por color hacia arriba (35.2 → 36, 15.1 → 16)', p1.filamentos.map((f) => f.gramos), [36, 16]],
    ['Placa 1: colores sin transparencia', p1.filamentos.map((f) => f.color), ['#FF0000', '#FFFFFF']],
    ['Placa 1: 4 piezas', p1.objetos.length, 4],
    ['Placa 1: nombre con &', p1.objetos[0], 'Esfera & gancho'],
    ['Placa 1: peso total 50.3 g', p1.gramosTotales, 50.3],
    ['Placa 2: 3723.5 s = 63 min (hacia arriba)', p2.minutos, 63],
    ['Placa 2: ignora colores con 0 g', p2.filamentos.length, 1],
    ['Placa 2: no cuenta objetos omitidos', p2.objetos.length, 1],
    ['Placa 2: detecta soportes', p2.soporte, true],
    ['Rojo del archivo → rollo rojo', rolloParecido(p1.filamentos[0], rollos).rollo.id, 'rojo'],
    ['Blanco del archivo → rollo blanco', rolloParecido(p1.filamentos[1], rollos).rollo.id, 'blanco'],
    ['PETG negro → rollo negro PETG', rolloParecido(p2.filamentos[0], rollos).rollo.id, 'negro'],
    ['Verde sin rollo parecido → marcar para revisar', rolloParecido({ tipo: 'PLA', color: '#00FF00' }, rollos).seguro, false],
    ['Archivo sin laminar → sin placas', leerSliceInfo('<config></config>').length, 0],
  ];
}

// extras: { cargarArchivo(ruta) → ArrayBuffer, conOpenSCAD: true en el navegador }
export async function correr(cargarEjemplo, extras = {}) {
  const res = casos.map(([nombre, fn, esperado]) => {
    let obtenido;
    try { obtenido = fn(); } catch (e) { obtenido = `Error: ${e.message}`; }
    return { nombre, esperado, obtenido, ok: igual(obtenido, esperado) };
  });
  if (cargarEjemplo) {
    try {
      for (const [nombre, obtenido, esperado] of await casosArchivo(await cargarEjemplo())) {
        res.push({ nombre, esperado, obtenido, ok: igual(obtenido, esperado) });
      }
    } catch (e) {
      res.push({ nombre: 'Leer el .gcode.3mf de ejemplo', esperado: 'sin error', obtenido: e.message, ok: false });
    }
  }
  const grupos = [['Motor 3D', () => casosMotor(extras)], ['Tarjetas y letreros', () => casosTarjetas(extras)], ['Rollos y pedidos', () => casosPedidos()], ['Marcos de vitral', () => casosVitral()], ['¿Cabe en la cama?', () => casosCabe()], ['Rompecabezas', () => casosRompecabezas()], ['Planos seriados', () => casosPlanos()], ['Revisión: gestión', () => casosRevisionGestion()], ['Revisión: diseño y modelos', () => casosRevisionDiseno(extras)], ['Revisión: la app completa', () => casosRevisionApp(extras)], ['Revisión: motor 3D', () => casosRevisionMotor()], ['Pedidos, tickets y rollos', () => casosTickets()]];
  if (extras.conOpenSCAD) grupos.push(['OpenSCAD en el navegador', casosOpenSCAD]);
  for (const [titulo, fn] of grupos) {
    try {
      for (const [nombre, obtenido, esperado] of await fn()) res.push({ nombre, esperado, obtenido, ok: igual(obtenido, esperado) });
    } catch (e) {
      res.push({ nombre: titulo, esperado: 'sin error', obtenido: e.message, ok: false });
    }
  }
  return res;
}
