// Guarda una copia del programa para que funcione sin internet.
// Al publicar cambios, sube el número de VERSION para que se actualice.
const VERSION = 'v3.0.1';
const ARCHIVOS = [
  './',
  './index.html',
  './estilos.css',
  './manifest.webmanifest',
  './logo.png',
  './icono-180.png',
  './icono-192.png',
  './icono-512.png',
  './nucleo/app.js',
  './nucleo/bambu.js',
  './nucleo/calculos.js',
  './nucleo/datos.js',
  './nucleo/dinero.js',
  './nucleo/iconos.js',
  './nucleo/ui.js',
  './nucleo/zip-escritor.js',
  './nucleo/zip.js',
  './nucleo/motor3d/acomodo.js',
  './nucleo/motor3d/lote.js',
  './nucleo/motor3d/malla.js',
  './nucleo/motor3d/motor.js',
  './nucleo/motor3d/openscad-trabajador.js',
  './nucleo/motor3d/selector-tipografia.js',
  './nucleo/motor3d/tipografias.js',
  './nucleo/motor3d/tresmf.js',
  './nucleo/motor3d/visor.js',
  './herramientas/registro.js',
  './herramientas/calculadora/calculadora.js',
  './herramientas/configuracion/configuracion.js',
  './herramientas/esferas/esfera.scad',
  './herramientas/esferas/editor-plana.js',
  './herramientas/esferas/esferas.js',
  './herramientas/esferas/plantillas.js',
  './herramientas/esferas/plana.scad',
  './herramientas/tarjetas/tarjetas.js',
  './herramientas/tarjetas/tarjeta.js',
  './herramientas/tarjetas/dibujos.js',
  './herramientas/letreros/letreros.js',
  './herramientas/rollos/rollos.js',
  './herramientas/rollos/pedidos.js',
  './herramientas/rollos/ticket.js',
  './herramientas/vitral/vitral.js',
  './herramientas/vitral/vitral-imagen.js',
  './herramientas/vitral/vitral.scad',
  './herramientas/cabe/cabe.js',
  './herramientas/cabe/estimar.js',
  './nucleo/motor3d/leer3mf.js',
  './herramientas/rompecabezas/rompecabezas.js',
  './herramientas/rompecabezas/piezas.js',
  './herramientas/rompecabezas/rompecabezas.scad',
  './herramientas/planos/planos.js',
  './herramientas/planos/rebanar.js',
  './herramientas/planos/planos.scad',
  './nucleo/trazo.js',
  './fuentes/trazo.json',
  './vendor/openscad/openscad.js',
  './vendor/openscad/openscad.wasm',
  './vendor/three/three-visor.min.js',
  './fuentes/AbrilFatface-Regular.ttf',
  './fuentes/AlfaSlabOne-Regular.ttf',
  './fuentes/Anton-Regular.ttf',
  './fuentes/ArchivoBlack-Regular.ttf',
  './fuentes/BebasNeue-Regular.ttf',
  './fuentes/BerkshireSwash-Regular.ttf',
  './fuentes/Bungee-Regular.ttf',
  './fuentes/CaveatBrush-Regular.ttf',
  './fuentes/Chewy-Regular.ttf',
  './fuentes/CinzelDecorative-Bold.ttf',
  './fuentes/Cookie-Regular.ttf',
  './fuentes/Courgette-Regular.ttf',
  './fuentes/Damion-Regular.ttf',
  './fuentes/DancingScript-Variable.ttf',
  './fuentes/EmilysCandy-Regular.ttf',
  './fuentes/Fredoka-Variable.ttf',
  './fuentes/KaushanScript-Regular.ttf',
  './fuentes/LeckerliOne-Regular.ttf',
  './fuentes/LilitaOne-Regular.ttf',
  './fuentes/Lobster-Regular.ttf',
  './fuentes/LobsterTwo-Bold.ttf',
  './fuentes/LuckiestGuy-Regular.ttf',
  './fuentes/MountainsofChristmas-Bold.ttf',
  './fuentes/Pacifico-Regular.ttf',
  './fuentes/Poppins-Bold.ttf',
  './fuentes/TitanOne-Regular.ttf',
];

// 'no-cache' le pregunta al servidor si el archivo cambió (si no cambió, no se vuelve a bajar).
// Sin esto el navegador podía dar copias viejas de hasta 10 minutos y mezclar versiones.
const alDia = (pedido) => new Request(pedido, { cache: 'no-cache' });

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map(alDia))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Lo pesado (OpenSCAD, visor 3D y tipografías) casi no cambia: se usa la copia guardada.
// Lo demás primero intenta internet (para recibir cambios) y, si no hay, usa la copia.
const FIJOS = /\/(vendor|fuentes)\//;

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // solo los archivos de Pez Lab
  const guardar = (r) => {
    if (r.ok && r.status === 200) {
      const copia = r.clone();
      e.waitUntil(caches.open(VERSION).then((c) => c.put(e.request, copia)).catch(() => {}));
    }
    return r;
  };
  if (FIJOS.test(url.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((guardado) => guardado || fetch(e.request).then(guardar)));
    return;
  }
  e.respondWith(
    fetch(e.request.mode === 'navigate' ? e.request : alDia(e.request))
      .then(guardar)
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || Response.error())),
  );
});
