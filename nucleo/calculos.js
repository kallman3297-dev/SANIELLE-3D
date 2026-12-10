// Fórmulas de la calculadora. Todo entra y sale en enteros:
//   dinero en centavos · porcentajes en centésimas (10% = 1000)
//   tarifa de luz en milésimas de peso por kWh (1.369 $/kWh = 1369)
//   peso en gramos · tiempo en minutos
import { divArriba, redondearArriba } from './dinero.js';

const CIEN_POR_CIENTO = 10000;

// (precio + envío) ÷ peso del rollo × gramos usados
export function costoFilamento(rollo, gramos) {
  if (!rollo || !rollo.pesoG || !gramos || gramos <= 0) return 0;
  return Math.round(((rollo.precioC + (rollo.envioC || 0)) * gramos) / rollo.pesoG);
}

// W ÷ 1000 × horas × $/kWh  →  centavos = W × min × milésimas ÷ 600,000
export function costoLuz(watts, minutos, tarifaMilesimas) {
  if (!watts || !minutos || !tarifaMilesimas) return 0;
  return Math.round((watts * minutos * tarifaMilesimas) / 600000);
}

// Algo que cuesta X y dura N horas: X ÷ N × horas usadas
export function costoPorTiempo(costoC, horasVida, minutos) {
  if (!costoC || !horasVida || !minutos) return 0;
  return Math.round((costoC * minutos) / (horasVida * 60));
}

export function aplicarPorcentaje(centavos, centesimas) {
  return Math.round((centavos * (centesimas || 0)) / CIEN_POR_CIENTO);
}

// Calcula una cotización completa.
// entrada: { filamentos:[{filamentoId, gramos}], minutosImpresion, minutosManual,
//            piezas, extras:[{nombre, cantidad, costoC}], usarComision }
export function cotizar(entrada, config, rollos) {
  const minutos = Math.max(0, entrada.minutosImpresion || 0);
  const piezas = Math.max(1, entrada.piezas || 1);

  const lineasFilamento = (entrada.filamentos || []).map((f) => {
    const rollo = rollos.find((r) => r.id === f.filamentoId);
    return {
      filamentoId: f.filamentoId,
      nombre: rollo ? `${rollo.tipo} ${rollo.color}`.trim() : 'Filamento borrado',
      gramos: f.gramos || 0,
      costoC: costoFilamento(rollo, f.gramos),
    };
  });
  const filamento = lineasFilamento.reduce((s, l) => s + l.costoC, 0);
  const gramos = lineasFilamento.reduce((s, l) => s + l.gramos, 0);

  const tarifa = config.luz.tarifas[config.luz.escalon] || 0;
  const luz = costoLuz(config.impresora.watts, minutos, tarifa);
  const desgaste = costoPorTiempo(config.impresora.precioC, config.impresora.horasVida, minutos);
  const refacciones = (config.refacciones || [])
    .filter((r) => r.uso === 'impresion')
    .reduce((s, r) => s + costoPorTiempo(r.costoC, r.horas, minutos), 0);

  // Los fallos solo encarecen lo que se desperdicia al repetir: material, luz y máquina.
  const maquina = filamento + luz + desgaste + refacciones;
  const fallos = aplicarPorcentaje(maquina, config.fallosC);
  const trabajo = Math.round((config.trabajo.horaC * Math.max(0, entrada.minutosManual || 0)) / 60);
  const extras = (entrada.extras || []).reduce(
    (s, e) => s + Math.max(0, e.cantidad || 0) * Math.max(0, e.costoC || 0), 0);
  const costo = maquina + fallos + trabajo + extras;

  const comisionC = entrada.usarComision ? (config.comision.porcentajeC || 0) : 0;
  const restante = CIEN_POR_CIENTO - comisionC;
  if (restante <= 0) throw new Error('La comisión no puede ser de 100% o más.');

  // Precio mínimo: cubre el costo y la comisión; con esto no pierdes, pero tampoco ganas.
  const minimo = divArriba(costo * CIEN_POR_CIENTO, restante);
  const minimoPieza = divArriba(minimo, piezas);

  // Precio sugerido = costo × (1 + margen) ÷ (1 − comisión), por pieza y redondeado hacia arriba.
  const porPieza = redondearArriba(
    divArriba(costo * (CIEN_POR_CIENTO + config.margenC), restante * piezas),
    config.redondeoC,
  );
  const total = porPieza * piezas;
  const comision = aplicarPorcentaje(total, comisionC);
  const ganancia = total - comision - costo;

  return {
    lineasFilamento, gramos, minutos, piezas,
    filamento, luz, desgaste, refacciones, maquina, fallos, trabajo, extras, costo,
    comisionC, minimo, minimoPieza, porPieza, total, comision, ganancia,
    gananciaPieza: Math.floor(ganancia / piezas),
  };
}
