// Lista de herramientas. Para agregar una nueva:
// 1) crea su carpeta en herramientas/  2) agrega aquí una línea  3) agrega sus archivos a ARCHIVOS en sw.js.
// Las demás herramientas no se tocan. Una idea que todavía no existe se pone con pronto: true (sale como "Pronto").
export const herramientas = [
  {
    id: 'rollos',
    nombre: 'Pedidos y rollos',
    descripcion: 'Pedidos, tickets, cobros, lo que queda de cada rollo y tus ganancias del mes.',
    icono: 'rollo',
    cargar: () => import('./rollos/rollos.js'),
  },
  {
    id: 'calculadora',
    nombre: 'Calculadora de costos',
    descripcion: 'Cuánto te cuesta una impresión y a cuánto venderla.',
    icono: 'calculadora',
    cargar: () => import('./calculadora/calculadora.js'),
  },
  {
    id: 'esferas',
    nombre: 'Esferas navideñas',
    descripcion: 'Nombres en lote, patrón, tamaño y gancho. Un 3MF con todo acomodado por color.',
    icono: 'esfera',
    cargar: () => import('./esferas/esferas.js'),
  },
  {
    id: 'tarjetas',
    nombre: 'Tarjetas y etiquetas',
    descripcion: 'La pluma escribe cada nombre y la cuchilla corta. Hojas en SVG para Bambu Suite.',
    icono: 'tarjeta',
    cargar: () => import('./tarjetas/tarjetas.js'),
  },
  {
    id: 'letreros',
    nombre: 'Letreros y llaveros',
    descripcion: 'Letreros, placas y llaveros con nombre, con el editor de capas de colores. 3MF por lote.',
    icono: 'letrero',
    cargar: () => import('./letreros/letreros.js'),
  },
  {
    id: 'vitral',
    nombre: 'Marcos de vitral',
    descripcion: 'De una imagen a un marco 3D para llenar con resina de colores, con guía numerada.',
    icono: 'vitral',
    cargar: () => import('./vitral/vitral.js'),
  },
  {
    id: 'rompecabezas',
    nombre: 'Rompecabezas',
    descripcion: 'De una imagen a piezas que embonan: en 3D a colores o en cartulina para imprimir y cortar.',
    icono: 'rompecabezas',
    cargar: () => import('./rompecabezas/rompecabezas.js'),
  },
  {
    id: 'planos',
    nombre: 'Planos seriados',
    descripcion: 'Un modelo 3D en planos paralelos (entramado, costillas o capas) numerados para cortar o imprimir.',
    icono: 'planos',
    cargar: () => import('./planos/planos.js'),
  },
  {
    id: 'cabe',
    nombre: '¿Cabe en la cama?',
    descripcion: 'Suelta un STL o 3MF: si cabe, a qué escala, cuántas por placa, gramos y tiempo aproximados.',
    icono: 'cama',
    cargar: () => import('./cabe/cabe.js'),
  },
  {
    id: 'configuracion',
    nombre: 'Configuración',
    descripcion: 'Filamentos, impresora, luz, tu hora y tu margen. Y el respaldo.',
    icono: 'ajustes',
    cargar: () => import('./configuracion/configuracion.js'),
  },
];
