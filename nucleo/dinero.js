// Números exactos: el dinero se guarda en centavos y los porcentajes en
// centésimas de punto (10% = 1000). Nunca se usan decimales sueltos.

// Convierte texto como "251.10", "$1,790", "3.49" a un entero escalado.
// decimales = 2 → centavos; decimales = 3 → milésimas (tarifa de luz).
// Regresa null si el texto no es un número válido.
export function aEntero(texto, decimales = 2) {
  if (texto === null || texto === undefined) return null;
  const limpio = String(texto).replace(/[$,\s%]/g, '');
  if (limpio === '') return 0;
  const m = limpio.match(/^(\d*)(?:\.(\d*))?$/);
  if (!m || (m[1] === '' && (m[2] === undefined || m[2] === ''))) return null;
  const enteros = m[1] === '' ? 0 : parseInt(m[1], 10);
  const frac = (m[2] || '') + '0'.repeat(decimales + 1);
  let valor = enteros * 10 ** decimales + (decimales ? parseInt(frac.slice(0, decimales), 10) : 0);
  if (parseInt(frac[decimales], 10) >= 5) valor += 1; // redondeo normal
  // Números gigantes (ej. 20 nueves) pierden exactitud y se verían como "1e+22": se marcan como no válidos.
  if (!Number.isSafeInteger(valor)) return null;
  return valor;
}

// Convierte un entero escalado a texto con sus decimales: 25110 → "251.10".
export function aTexto(valor, decimales = 2) {
  const signo = valor < 0 ? '-' : '';
  const abs = Math.abs(Math.round(valor));
  if (!decimales) return signo + String(abs);
  const base = 10 ** decimales;
  return `${signo}${Math.floor(abs / base)}.${String(abs % base).padStart(decimales, '0')}`;
}

function miles(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// 179000000 → "$1,790,000.00"
export function pesos(centavos) {
  const signo = centavos < 0 ? '-' : '';
  const abs = Math.abs(Math.round(centavos));
  return `${signo}$${miles(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
}

// 1000 → "10%", 349 → "3.49%"
export function porcentaje(centesimas) {
  const t = aTexto(centesimas, 2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  return `${t}%`;
}

// 150 → "2:30 h"
export function horasMinutos(minutos) {
  const m = Math.max(0, Math.round(minutos));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`;
}

// División entera con redondeo hacia arriba (para no quedar cortos).
export function divArriba(a, b) {
  return Math.ceil(a / b);
}

// Redondea hacia arriba al múltiplo elegido: 8398 con múltiplo 500 → 8500.
export function redondearArriba(centavos, multiplo) {
  if (!multiplo || multiplo <= 0) return centavos;
  return Math.ceil(centavos / multiplo) * multiplo;
}
