// Corre OpenSCAD en segundo plano para que la pantalla no se trabe.
// Recibe { id, scad, archivos: [{ ruta, datos }], formato: 'stl' | 'svg' } y regresa { id, ok, stl, log }.
// Con formato 'svg' (dibujos 2D) el campo stl trae los bytes del SVG.
import OpenSCAD from '../../vendor/openscad/openscad.js';

const FONTS_CONF = '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>/fonts</dir><cachedir>/tmp/fontconfig</cachedir></fontconfig>';
let modulo = null;

async function compilar() {
  if (!modulo) {
    const r = await fetch(new URL('../../vendor/openscad/openscad.wasm', import.meta.url));
    if (!r.ok) throw new Error('No se pudo cargar OpenSCAD (openscad.wasm).');
    modulo = await WebAssembly.compile(await r.arrayBuffer());
  }
  return modulo;
}

self.onmessage = async (e) => {
  const { id, scad, archivos = [], formato = 'stl' } = e.data;
  const salida = formato === 'svg' ? '/salida.svg' : '/salida.stl';
  const log = [];
  try {
    const m = await compilar();
    const inst = await OpenSCAD({
      noInitialRun: true,
      instantiateWasm: (imports, listo) => { WebAssembly.instantiate(m, imports).then((i) => listo(i)); return {}; },
      print: (t) => log.push(t),
      printErr: (t) => log.push(t),
      preRun: [(mod) => { mod.ENV.FONTCONFIG_FILE = '/fonts/fonts.conf'; }],
    });
    inst.FS.mkdir('/fonts');
    inst.FS.writeFile('/fonts/fonts.conf', FONTS_CONF);
    for (const a of archivos) inst.FS.writeFile(a.ruta, a.datos);
    inst.FS.writeFile('/entrada.scad', scad);
    let codigo;
    try {
      codigo = inst.callMain(['/entrada.scad', '-o', salida, '--backend=manifold', ...(formato === 'svg' ? [] : ['--export-format=binstl'])]);
    } catch (err) {
      codigo = typeof err === 'number' ? err : (err && typeof err.status === 'number' ? err.status : -1);
      if (codigo === -1) log.push(`ERROR: ${err && err.message ? err.message : err}`);
    }
    let stl = null;
    try { stl = inst.FS.readFile(salida); } catch (_) { /* no hubo salida */ }
    const ok = codigo === 0 && !!stl;
    self.postMessage({ id, ok, stl: ok ? stl : null, log }, ok && stl.byteOffset === 0 && stl.byteLength === stl.buffer.byteLength ? [stl.buffer] : []);
  } catch (err) {
    log.push(`ERROR: ${err && err.message ? err.message : err}`);
    self.postMessage({ id, ok: false, stl: null, log });
  }
};
