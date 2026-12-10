// Diseños de partida para las esferas planas y la biblioteca de dibujos.
// Posiciones en un círculo de radio 50 (se escalan solas con el tamaño de la esfera).
// x, y: centro del elemento · escala: 1 = tamaño normal · giro: grados (positivo = contra reloj)

export const MOTIVOS = [
  { id: 'arbol', nombre: 'Árbol', escala: 0.8 },
  { id: 'copo', nombre: 'Copo', escala: 0.8 },
  { id: 'estrella', nombre: 'Estrella', escala: 1 },
  { id: 'nochebuena', nombre: 'Nochebuena', escala: 0.8 },
  { id: 'acebo', nombre: 'Acebo', escala: 0.8 },
  { id: 'regalo', nombre: 'Regalo', escala: 0.7 },
  { id: 'bastones', nombre: 'Bastones', escala: 0.8 },
  { id: 'gorro', nombre: 'Gorro', escala: 0.7 },
  { id: 'muneco', nombre: 'Muñeco de nieve', escala: 0.7 },
  { id: 'campanas', nombre: 'Campanas', escala: 0.8 },
  { id: 'reno', nombre: 'Reno', escala: 0.7 },
  { id: 'esferita', nombre: 'Esferita', escala: 1 },
  { id: 'mono', nombre: 'Moño', escala: 1 },
  { id: 'franja', nombre: 'Franja', escala: 1 },
  { id: 'rombos', nombre: 'Rombos', escala: 1 },
  { id: 'nevada', nombre: 'Nieve (puntos)', escala: 1 },
  { id: 'cielo', nombre: 'Cielo de estrellas', escala: 1 },
];
export const nombreMotivo = (id) => MOTIVOS.find((m) => m.id === id)?.nombre || id;

const borde = () => ({ tipo: 'borde', x: 0, y: 0, escala: 1, giro: 0 });
const nom = (x, y, w, h, escala = 1, giro = 0) => ({ tipo: 'nombre', x, y, escala, giro, dato: [w, h] });
const mot = (motivo, x, y, escala = 1, giro = 0) => ({ tipo: 'motivo', x, y, escala, giro, dato: motivo });
const txt = (texto, x, y, escala = 1, giro = 0) => ({ tipo: 'texto', x, y, escala, giro, dato: [texto, ''] });

export const PLANTILLAS = [
  { id: 'copos', nombre: 'Copos', silueta: 'esfera', elementos: [
    borde(), mot('copo', 0, 32, 0.95), mot('copo', -29, 21, 0.7, 15), mot('copo', 29, 21, 0.7, -15),
    mot('copo', -25, -27, 0.75, -10), mot('copo', 25, -27, 0.75, 10), mot('copo', 0, -38, 0.5), mot('nevada', 0, 0), nom(0, 0, 74, 26)] },
  { id: 'arbol', nombre: 'Árbol', silueta: 'esfera', elementos: [borde(), mot('arbol', 0, 21), nom(0, -25, 70, 20)] },
  { id: 'estrellas', nombre: 'Estrellas', silueta: 'esfera', elementos: [borde(), mot('cielo', 0, 0), nom(0, 0, 74, 26)] },
  { id: 'nochebuena', nombre: 'Nochebuena', silueta: 'esfera', elementos: [borde(), mot('nochebuena', 0, 19), nom(0, -26, 72, 21)] },
  { id: 'acebo', nombre: 'Acebo', silueta: 'esfera', elementos: [
    borde(), mot('acebo', 0, 28), mot('copo', -29, -29, 0.48), mot('copo', 29, -29, 0.48), mot('copo', 0, -38, 0.48), nom(0, -6, 76, 25)] },
  { id: 'regalo', nombre: 'Regalo', silueta: 'esfera', elementos: [borde(), mot('regalo', 0, 18), nom(0, -23, 72, 21)] },
  { id: 'feliz', nombre: 'Feliz Navidad', silueta: 'esfera', elementos: [
    borde(), mot('estrella', -15, 30, 0.5), mot('estrella', 0, 36, 0.81), mot('estrella', 15, 30, 0.5), txt('Feliz Navidad', 0, -27), nom(0, 4, 78, 26)] },
  { id: 'reno', nombre: 'Reno', silueta: 'esfera', elementos: [borde(), mot('reno', 0, 18, 0.75), nom(0, -24, 70, 20)] },
  { id: 'gorro', nombre: 'Gorro', silueta: 'esfera', elementos: [borde(), mot('gorro', 0, 22, 0.95), nom(0, -14, 74, 24)] },
  { id: 'muneco', nombre: 'Muñeco', silueta: 'esfera', elementos: [borde(), mot('muneco', 0, 20, 0.75), nom(0, -24, 70, 20)] },
  { id: 'campanas', nombre: 'Campanas', silueta: 'esfera', elementos: [borde(), mot('campanas', 0, 18, 0.9), nom(0, -24, 72, 20)] },
  { id: 'bastones', nombre: 'Bastones', silueta: 'esfera', elementos: [borde(), mot('bastones', 0, 20, 0.95), nom(0, -24, 72, 20)] },
  { id: 'franjas', nombre: 'Franjas', silueta: 'esfera', elementos: [borde(), mot('franja', 0, 26), mot('franja', 0, -26), nom(0, 0, 74, 26)] },
  { id: 'rombos', nombre: 'Rombos', silueta: 'esfera', elementos: [borde(), mot('rombos', 0, 30.4), mot('rombos', 0, -30.4), nom(0, 0, 74, 26)] },
  { id: 'estrella', nombre: 'Silueta estrella', silueta: 'estrella', elementos: [borde(), nom(0, -3, 50, 18)] },
  { id: 'pino', nombre: 'Silueta pino', silueta: 'pino', elementos: [
    borde(), mot('esferita', -14, 1, 0.5), mot('esferita', 14, 5, 0.5), mot('esferita', -5, 21, 0.42), mot('esferita', 6, 32, 0.36),
    nom(0, -27, 56, 16)] },
  { id: 'liso', nombre: 'Solo nombre', silueta: 'esfera', elementos: [borde(), nom(0, 0, 80, 36)] },
];

let contador = 0;
export const nuevoIdElemento = () => `e${Date.now().toString(36)}${(contador++).toString(36)}`;

// Copia una plantilla con ids nuevos y todos los elementos del color indicado.
export function aplicarPlantilla(p, color) {
  return { silueta: p.silueta, elementos: p.elementos.map((e) => ({ ...JSON.parse(JSON.stringify(e)), id: nuevoIdElemento(), color })) };
}
