// Letreros, placas y llaveros con nombre: el mismo editor y el mismo lote que las esferas planas.
// Solo cambian las formas, las medidas y los diseños de partida.
import { montarGenerador } from '../esferas/esferas.js';
import { nuevoIdElemento } from '../esferas/plantillas.js';

const FORMATOS = [
  { id: 'letrero', nombre: 'Letrero 20 × 8 cm', silueta: 'letrero', ancho: 200, alto: 80 },
  { id: 'placa', nombre: 'Placa 15 × 5 cm', silueta: 'placa', ancho: 150, alto: 50 },
  { id: 'llavero', nombre: 'Llavero 6 × 2.5 cm', silueta: 'llavero', ancho: 60, alto: 25 },
  { id: 'redondo', nombre: 'Llavero redondo 4 cm', silueta: 'llavero_redondo', ancho: 40, alto: 40 },
];
const SILUETAS = [['letrero', 'Con hoyitos'], ['placa', 'Sin hoyitos'], ['llavero', 'Llavero'], ['llavero_redondo', 'Llavero redondo']];

// Diseños pensados para una caja de 200 × 100 (100 = el lado corto); se achican solos si no caben.
const borde = () => ({ tipo: 'borde', x: 0, y: 0, escala: 1, giro: 0 });
const nom = (x, y, w, h) => ({ tipo: 'nombre', x, y, escala: 1, giro: 0, dato: [w, h] });
const mot = (id, x, y, escala, giro = 0) => ({ tipo: 'motivo', x, y, escala, giro, dato: id });
const txt = (texto, x, y, escala) => ({ tipo: 'texto', x, y, escala, giro: 0, dato: [texto, ''] });
const PLANTILLAS = [
  { id: 'solo', nombre: 'Solo el nombre', elementos: [borde(), nom(0, 0, 176, 70)] },
  { id: 'estrellas', nombre: 'Estrellas', elementos: [borde(), mot('estrella', -80, 0, 1.15, 12), mot('estrella', 80, 0, 1.15, -12), nom(0, 0, 130, 62)] },
  { id: 'arbol', nombre: 'Árbol', elementos: [borde(), mot('arbol', -70, 0, 0.95), nom(22, 0, 130, 62)] },
  { id: 'copos', nombre: 'Copos', elementos: [borde(), mot('copo', -82, 28, 0.45, 10), mot('copo', 82, -28, 0.45, -10), mot('copo', 84, 30, 0.32), mot('copo', -84, -30, 0.32), nom(0, 0, 140, 62)] },
  { id: 'familia', nombre: 'Familia', elementos: [borde(), txt('Familia', 0, 28, 1.5), nom(0, -12, 170, 46)] },
  { id: 'bienvenidos', nombre: 'Bienvenidos', elementos: [borde(), nom(0, 12, 170, 50), txt('¡Bienvenidos!', 0, -30, 2)] },
  { id: 'nochebuena', nombre: 'Nochebuena', elementos: [borde(), mot('nochebuena', -74, 0, 0.75), mot('acebo', 76, -26, 0.5, -20), nom(18, 4, 130, 58)] },
  { id: 'liso', nombre: 'Sin borde', elementos: [nom(0, 0, 186, 76)] },
];

const medidasDe = (pl) => (pl.silueta === 'llavero_redondo' ? { w: pl.diametro, h: pl.diametro } : { w: pl.ancho, h: pl.alto });
// Qué tanto se achica un diseño de 200 × 100 para que quepa en esta forma.
function ajuste(plana) {
  const E = plana.diametro / 100;
  const { w, h } = medidasDe(plana);
  return Math.min(1, w / E / 200, h / E / 100) * (plana.silueta === 'llavero_redondo' ? 0.95 : 1);
}
const r = (v, n = 100) => Math.round(v * n) / n;
// Al cambiar de forma o de medida, el diseño se acomoda solo a la nueva proporción.
function reacomodar(plana, antes) {
  const k = ajuste(plana) / antes;
  if (!Array.isArray(plana.elementos) || Math.abs(k - 1) < 1e-6) return;
  for (const e of plana.elementos) {
    if (e.tipo === 'borde') continue;
    e.x = r(e.x * k); e.y = r(e.y * k); e.escala = r(e.escala * k, 1000);
  }
}
function aplicarPlantilla(p, color, plana) {
  const f = ajuste(plana);
  return {
    elementos: p.elementos.map((e) => ({
      ...JSON.parse(JSON.stringify(e)), id: nuevoIdElemento(), color,
      ...(e.tipo === 'borde' ? {} : { x: r(e.x * f), y: r(e.y * f), escala: r(e.escala * f, 1000) }),
    })),
  };
}

// Campo de medida que aplica el cambio al salir o con Enter: mientras escribes no se pierde el cursor
// y el diseño no se encoge y se agranda con cada tecla.
function campoMedida(h, { etiqueta, valor, alCambiar }) {
  const input = h('input', {
    type: 'text', value: String(valor), inputmode: 'numeric', autocomplete: 'off', spellcheck: 'false',
    onfocus: (ev) => ev.target.select(),
    onkeydown: (ev) => { if (ev.key === 'Enter') ev.target.blur(); },
    onchange: (ev) => {
      const v = Math.round(Number(String(ev.target.value).trim().replace(',', '.')));
      const bien = ev.target.value.trim() !== '' && Number.isFinite(v) && v >= 20 && v <= 300;
      ev.target.closest('.campo').classList.toggle('con-error', !bien);
      if (bien) alCambiar(v);
    },
  });
  return h('label', { class: 'campo campo--chico' },
    h('span', { class: 'campo__etiqueta' }, etiqueta),
    h('span', { class: 'campo__caja' }, input, h('i', {}, 'mm')),
    h('small', { class: 'campo__ayuda' }, 'De 20 a 300 mm'));
}

// Medidas: formatos rápidos u otra medida. El lado corto define la escala de los dibujos.
function seccionMedidas({ d, cambio, chips, h, recordar, pintarEditor }) {
  const pl = d.plana;
  const activo = FORMATOS.find((f) => f.silueta === pl.silueta && f.ancho === pl.ancho && f.alto === pl.alto)?.id || 'otra';
  const redondo = pl.silueta === 'llavero_redondo';
  // Lo que tenía antes se mide justo al cambiar (la silueta pudo cambiar desde el editor).
  const medir = (fn) => {
    const antes = ajuste(pl);
    fn();
    pl.diametro = Math.min(pl.ancho, pl.alto);
    reacomodar(pl, antes);
  };
  const medida = (fn) => (v) => {
    if (recordar) recordar();
    cambio(() => medir(() => fn(v)))();
    if (pintarEditor) pintarEditor();
  };
  return h('div', { class: 'grupo' },
    h('span', { class: 'campo__etiqueta' }, 'Medida'),
    chips([...FORMATOS.map((f) => [f.id, f.nombre]), ['otra', 'Otra medida']], activo, (v) => {
      if (v === activo) return;
      if (recordar) recordar();
      cambio(() => medir(() => {
        const f = FORMATOS.find((x) => x.id === v);
        if (f) Object.assign(pl, { silueta: f.silueta, ancho: f.ancho, alto: f.alto });
        else pl.ancho = Math.round(pl.ancho * 1.25);
      }), { redibujar: true })();
    }),
    activo === 'otra' ? h('div', { class: 'filas' },
      campoMedida(h, { etiqueta: redondo ? 'Diámetro' : 'Ancho', valor: redondo ? pl.diametro : pl.ancho,
        alCambiar: medida((v) => { if (redondo) { pl.ancho = v; pl.alto = v; } else pl.ancho = v; }) }),
      redondo ? null : campoMedida(h, { etiqueta: 'Alto', valor: pl.alto, alCambiar: medida((v) => { pl.alto = v; }) })) : null);
}

export const CONFIG_LETREROS = {
  clave: 'letreros',
  soloPlana: true,
  titulo: 'Letreros y llaveros',
  subtitulo: 'Letreros para la puerta, placas y llaveros con nombre. El mismo editor que las esferas planas; descarga un 3MF con todo acomodado por color.',
  palabra: 'letrero', plural: 'letreros', icono: 'letrero',
  piezaPlana: '', grupoPlana: 'Letreros y llaveros',
  nombres: 'Familia/Pérez López\nSofía\nMateo',
  plana: { diametro: 80, silueta: 'letrero', ancho: 200, alto: 80, plantilla: 'estrellas', elementos: null, grosor: 3 },
  siluetas: SILUETAS,
  plantillas: PLANTILLAS,
  aplicarPlantilla,
  // El nombre nuevo se achica como los diseños de partida, para que quepa en la forma.
  nuevoNombre: (plana) => ({ escala: plana ? r(ajuste(plana), 1000) : 1, dato: [150, 60] }),
  nombreBorde: 'Borde',
  alCambiarSilueta: reacomodar,
  ajuste,
  seccionMedidas,
  pasoFinal: 'El letrero con hoyitos lleva dos de 4.5 mm arriba para colgarlo con un cordón; los llaveros llevan uno para la argolla. La placa sin hoyitos va pegada o con cinta doble cara.',
};

export function montar(cont, ctx) { return montarGenerador(cont, ctx, CONFIG_LETREROS); }
