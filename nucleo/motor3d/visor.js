// Vista previa 3D: girar con el mouse, acercar con la rueda.
import * as T from '../../vendor/three/three-visor.min.js';

export function crearVisor(contenedor) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  } catch (e) {
    contenedor.textContent = 'Tu navegador no pudo mostrar la vista 3D. La descarga del 3MF sí funciona.';
    return { mostrar() {}, destruir() {}, captura: () => null };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  contenedor.append(renderer.domElement);

  const escena = new T.Scene();
  escena.background = new T.Color('#eeeff8');
  const pmrem = new T.PMREMGenerator(renderer);
  escena.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
  escena.environmentIntensity = 0.55;

  const camara = new T.PerspectiveCamera(32, 1, 0.5, 8000);
  const controles = new T.OrbitControls(camara, renderer.domElement);
  controles.enableDamping = true;
  controles.dampingFactor = 0.12;

  const luz = new T.DirectionalLight('#ffffff', 1.4);
  luz.castShadow = true;
  luz.shadow.mapSize.set(2048, 2048);
  escena.add(luz, luz.target, new T.HemisphereLight('#ffffff', '#d4d5ea', 0.35));

  // En las piezas Z es "arriba"; en three.js es Y. Este grupo voltea todo.
  const mundo = new T.Group();
  mundo.rotation.x = -Math.PI / 2;
  escena.add(mundo);

  const sombra = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ opacity: 0.16 }));
  sombra.rotation.x = -Math.PI / 2;
  sombra.receiveShadow = true;
  escena.add(sombra);

  let contenido = new T.Group();
  mundo.add(contenido);

  function tamano() {
    const w = contenedor.clientWidth || 400, hgt = contenedor.clientHeight || 300;
    renderer.setSize(w, hgt, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    camara.aspect = w / hgt;
    camara.updateProjectionMatrix();
  }
  // Solo se dibuja cuando algo cambia (girar, acercar, otro modelo, otro tamaño). Antes se dibujaba
  // 60 veces por segundo aunque nada se moviera: en un modelo grande la página se trababa.
  let activo = true, pendiente = false;
  function pintar() {
    if (!activo || pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => {
      pendiente = false;
      if (!activo) return;
      const sigue = controles.update(); // con la inercia, la cámara sigue moviéndose un poco
      renderer.render(escena, camara);
      if (sigue) pintar();
    });
  }
  controles.addEventListener('change', pintar);
  const observador = new ResizeObserver(() => { tamano(); pintar(); });
  observador.observe(contenedor);
  tamano();
  pintar();

  function geometria(malla) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(malla.vertices, 3));
    g.setIndex(new T.BufferAttribute(malla.indices, 1));
    const sinIndice = g.toNonIndexed(); // caras planas bien definidas
    sinIndice.computeVertexNormals();
    g.dispose();
    return sinIndice;
  }

  function vaciar() {
    contenido.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    mundo.remove(contenido);
    contenido = new T.Group();
    mundo.add(contenido);
    pintar();
  }

  /**
   * piezas: [{ malla, color, matriz? (4×4 por renglones), x?, y? }]
   * opciones: { cama: {x, y} } para dibujar la placa de impresión; encuadrar: false para no mover la cámara
   */
  function mostrar(piezas, opciones = {}) {
    vaciar();
    for (const p of piezas) {
      const mat = new T.MeshStandardMaterial({ color: p.color || '#c8322b', roughness: 0.62, metalness: 0.0 });
      const m = new T.Mesh(geometria(p.malla), mat);
      m.castShadow = true;
      m.receiveShadow = true;
      if (p.matriz) {
        const a = p.matriz;
        m.matrixAutoUpdate = false;
        m.matrix.set(a[0][0], a[0][1], a[0][2], a[0][3], a[1][0], a[1][1], a[1][2], a[1][3], a[2][0], a[2][1], a[2][2], a[2][3], 0, 0, 0, 1);
      }
      contenido.add(m);
    }
    if (opciones.cama) {
      const { x, y } = opciones.cama;
      const placa = new T.Mesh(new T.PlaneGeometry(x, y), new T.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.9 }));
      placa.position.set(x / 2, y / 2, -0.3);
      placa.receiveShadow = true;
      contenido.add(placa);
      const borde = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(x, y)), new T.LineBasicMaterial({ color: '#8a92a0' }));
      borde.position.set(x / 2, y / 2, -0.2);
      contenido.add(borde);
    }
    contenido.updateMatrixWorld(true);
    const caja = new T.Box3().setFromObject(contenido);
    if (caja.isEmpty()) return;
    // La sombra se acomoda abajo del modelo.
    const tam = caja.getSize(new T.Vector3());
    const centro = caja.getCenter(new T.Vector3());
    const radio = Math.max(tam.x, tam.y, tam.z) / 2;
    sombra.position.set(centro.x, caja.min.y - 0.05, centro.z);
    sombra.scale.set(radio * 6, radio * 6, 1);
    luz.position.set(centro.x + radio * 1.5, centro.y + radio * 4, centro.z + radio * 2.5);
    luz.target.position.copy(centro);
    const cam = luz.shadow.camera;
    cam.left = -radio * 2; cam.right = radio * 2; cam.top = radio * 2; cam.bottom = -radio * 2;
    cam.near = 0.5; cam.far = radio * 12;
    cam.updateProjectionMatrix();
    if (opciones.encuadrar !== false) {
      const dist = radio / Math.sin((camara.fov * Math.PI) / 360) * 1.15;
      const dir = opciones.cama ? new T.Vector3(0, 2.2, 1) : new T.Vector3(-0.15, 0.32, 1);
      camara.position.copy(centro).add(dir.normalize().multiplyScalar(dist));
      camara.near = dist / 100; camara.far = dist * 20;
      camara.updateProjectionMatrix();
      controles.target.copy(centro);
      controles.update();
    }
    pintar();
  }

  return {
    mostrar,
    limpiar: vaciar,
    captura: () => { renderer.render(escena, camara); return renderer.domElement.toDataURL('image/png'); },
    destruir() {
      activo = false;
      observador.disconnect();
      vaciar();
      controles.dispose();
      pmrem.dispose();
      // Suelta el contexto WebGL: después de unas 16 visitas a herramientas 3D, Chrome se quejaba.
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
