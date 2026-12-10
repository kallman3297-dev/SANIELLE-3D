# Sanielle 3D (antes Pez Lab)

App de Sanielle 3D para pedidos, tickets, rollos, cotizaciones y diseños para la Bambu Lab A2L Combo (AMS Lite + kit de corte y dibujo).
Es una app web instalable: en el iPhone se agrega a la pantalla de inicio desde Safari, y en la compu se instala desde Edge o Chrome. Funciona sin internet. Tus datos se quedan en el aparato donde la usas.
Está publicada desde el repo `kallman3297-dev/SANIELLE-3D`.

## Publicar en GitHub (se puede hacer desde el iPhone)
El repo es `kallman3297-dev/SANIELLE-3D` (cuenta personal). En vez de subir 95 archivos, se sube **un solo zip** y GitHub lo publica solo.
1. **Una sola vez**: en el repo, **Add file → Create new file**. En el nombre escribe `.github/workflows/publicar.yml` (las diagonales crean las carpetas), pega el texto de abajo y toca **Commit changes**.
2. **Una sola vez**: **Settings → Pages** → en **Source** elige **GitHub Actions**.
3. **Cada versión nueva**: **Add file → Upload files** → elige `sanielle-3d.zip` → **Commit changes**. Si ya había uno, se reemplaza.
4. En la pestaña **Actions** aparece "Publicar Sanielle 3D"; en 1 o 2 minutos se pone en verde. El link está en **Settings → Pages** (Visit site).
`BRIEF.txt` y `EMPIEZA-AQUI.txt` (tus notas para Claude) no van en el zip ni se suben.

```yaml
name: Publicar Sanielle 3D

on:
  push:
    paths:
      - "*.zip"
  workflow_dispatch:

permissions:
  contents: read
  actions: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  publicar:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.publicar.outputs.page_url }}
    steps:
      - uses: actions/checkout@v5
      - name: Sacar la app del zip
        run: |
          zip=sanielle-3d.zip
          [ -f "$zip" ] || zip=$(ls *.zip | head -n 1)
          unzip -q "$zip" -d crudo
          dentro=$(dirname "$(find crudo -maxdepth 3 -name index.html | sort | head -n 1)")
          mv "$dentro" sitio
      - uses: actions/upload-pages-artifact@v5
        with:
          path: sitio
      - id: publicar
        uses: actions/deploy-pages@v4
```

## Instalar en el iPhone (una sola vez)
1. Abre el link de GitHub Pages en **Safari** (no en Chrome).
2. Toca el botón **Compartir** (el cuadrito con flecha hacia arriba) → **Agregar a pantalla de inicio** → **Agregar**.
3. Abre la app siempre desde ese ícono. Lo que anotes ahí no aparece en la pestaña de Safari ni en la compu: cada uno guarda lo suyo.
4. Una vez por semana: arriba toca el botón del respaldo → **Guardar copia** → **Guardar en Archivos** (o mándatela por WhatsApp).

## Instalar en la compu (una sola vez)
1. Abre el link de GitHub Pages en **Edge** o **Chrome** en tu compu.
2. En la barra de direcciones aparece un ícono para instalar (en Chrome, una pantallita con flecha; en Edge, unos cuadritos con +). Dale clic → **Instalar**.
   Si no aparece, búscalo en el menú de tres puntos (**⋮** en Chrome, **…** en Edge): la opción dice **Instalar**.
3. Queda con el ícono de Sanielle 3D en el menú Inicio. Ánclalo a la barra de tareas si quieres.
4. La primera vez descarga unos 15 MB (el motor 3D y las tipografías). Déjala abierta un minuto con internet; después funciona sin internet.

## Primer uso
1. Arriba a la derecha toca **Activa el respaldo automático** y elige dónde guardar `sanielle3d-respaldo.json`
   (mejor en una carpeta de Google Drive u OneDrive). Desde ahí, cada cambio se copia solo a ese archivo.
2. Entra a **Configuración** y ponle nombre y color a tus 8 rollos. Revisa tu hora de trabajo y las refacciones.
3. Abre la **Calculadora**, captura una impresión real y guárdala en el historial.

## Importar desde Bambu Studio
1. En Bambu Studio lamina la placa y usa **Archivo → Exportar → Export plate sliced file** (sale un `.gcode.3mf`).
2. Arrástralo a la Calculadora (o toca el recuadro punteado). Llena solo los gramos por color, el tiempo y las piezas.
3. Si un color sale marcado, elige el rollo correcto y toca **Guardar este color en el rollo**: la próxima vez lo reconoce solo.

Si después de reiniciar la compu el botón de arriba dice **Toca para reconectar el respaldo**, tócalo y da Permitir.

## Esferas navideñas
1. En el inicio abre **Esferas navideñas**.
2. Elige tamaño, patrón y gancho. En **Nombre** elige medallón (placa aparte a 2 colores), relieve o sin nombre, y la tipografía.
3. Escribe los nombres, uno por renglón (`Familia/Pérez` sale en dos renglones). Toca un nombre abajo para verlo en 3D.
4. En **Colores** elige el rollo de cada pieza. **Placas** te enseña cómo queda acomodado.
5. **Descargar 3MF**: un solo archivo con todas las piezas, cada una con su filamento y repartidas en placas por color.
   **Cotizar** manda los gramos estimados a la calculadora. **STL** baja cada pieza suelta en un .zip.
6. Abre **Cómo imprimirlas** en la misma pantalla para ver el perfil y los pasos de Bambu Studio.

**Planas para colgar (editor):** arriba elige **Plana**.
1. **Diseños**: elige uno para empezar (17: copos, árbol, reno, gorro, muñeco, campanas, bastones, siluetas de estrella y pino…).
2. Toca cualquier elemento en la esfera y arrástralo. La esquina lo hace más grande o más chico y el círculo de arriba lo gira.
   Flechas = mover poquito, Supr = borrar, Ctrl+Z = deshacer, Ctrl+D = duplicar.
3. Abajo de la esfera eliges su **color**, su tamaño y giro exactos, y lo subes o bajas de capa (la de arriba tapa a las de abajo).
4. **Agregar**: más dibujos, un texto fijo (“Feliz Navidad”, “2026”, con su propia tipografía) o el nombre si lo quitaste.
5. **Diseños → Guardar el que tengo ahora** para reusarlo. Un mismo acomodo sirve para todos los nombres de la lista.
Con 2 colores la impresora cambia de color una vez por placa; cada color extra suma cambios en las 5 capas del diseño (la app te dice cuántos).
El agujero de la corona mide 4.5 mm para el hilo o el gancho.

## Planos seriados
1. Arrastra un **STL o 3MF** (o **Usar el ejemplo**). Si sale acostado, cambia **Lo de arriba del modelo es**. Pon el tamaño (lo más largo).
2. **Material**: cartulina gruesa, cartón gris, cartón corrugado o PLA impreso. El grosor decide las capas y el ancho de las ranuras (+ holgura).
3. **Cómo se arma**:
   - **Entramado**: planos en X y en Y que se cruzan con ranuras (las X con la ranura abajo, las Y arriba).
   - **Costillas sobre espina**: costillas C1, C2… que entran en una espina.
   - **Apilados**: capas pegadas una sobre otra; la pluma dibuja dónde va la de arriba y hay hoyo para una varilla.
4. **Armado** te enseña cómo queda en 3D; **Hojas para cortar**, cómo quedan en la hoja (la pluma escribe el número de cada pieza).
5. **SVG para cortar** (negro = pluma, rojo = cuchilla; un .zip si son varias hojas) o **3MF para imprimir** las piezas en PLA.

## Rompecabezas
1. Sube una imagen (o **Usar el ejemplo**), pon el ancho y elige cuántas piezas (12 a 100). **Revolver** cambia la forma de las piezas.
2. **Impreso en 3D a colores**: la imagen se simplifica a 2–4 colores (los del AMS Lite) y cada color ya trae el rollo más parecido (cámbialo si quieres).
   - **Piezas sueltas en placas**: cada pieza aparte, no se pegan entre ellas.
   - **Armado (se desprenden)**: todo junto con holgura entre piezas (0.3 mm); si se pegan, súbela a 0.4.
   - **Charola**: una bandeja donde entra el rompecabezas armado.
3. **Cartulina**: te da un .zip con la imagen a tamaño real (300 dpi) y los cortes en SVG (rojo) para imprimir y cortar en Bambu Suite.
4. Pestañas **Armado**, **Piezas** (separadas) y **3D** (cómo quedan en las placas).

## ¿Cabe en la cama?
1. Arrastra uno o varios **STL** o **3MF** (de MakerWorld, de un cliente o tuyos). De un 3MF salen todas sus piezas.
2. Cada pieza dice si **cabe** (o si cabe girándola 90°), **cuántas caben por placa** y los gramos y el tiempo aproximados.
3. Si no cabe, toca **Ajustar a la cama**: la deja a la escala más grande que sí cabe. También puedes poner la escala y las copias a mano.
4. **Placas** te enseña cómo quedan acomodadas; **Descargar 3MF acomodado** te las da listas para Bambu Studio.
5. **Cotizar** manda el estimado a la Calculadora. Es aproximado (±20 %): para cobrar exacto, lamina y arrastra el .gcode.3mf.
   En **Cómo la imprimes** ajusta el relleno y los gramos por hora de tu A2L para que el estimado se parezca a lo real.

## Marcos de vitral (resina)
1. **Imagen**: arrastra un PNG o JPG (o toca **Usar el ejemplo**). Si el PNG tiene fondo transparente, ese fondo no se imprime.
2. **Medida y forma**: ancho en mm; **Toda la imagen** (rectángulo) o **Quitar el fondo** (solo la figura, tipo atrapasol); aro para colgar.
3. **Colores y detalle**: cuántos colores de resina y qué tanto simplificar (menos detalle = celdas más grandes).
4. **Marco**: líneas **Automáticas** (donde cambia el color) o **Las negras de mi dibujo** (para dibujos con contorno, tipo libro para colorear); grosor y alto de las paredes; **Sin fondo** (se pega sobre cinta) o **Fondo transparente 0.6 mm**.
5. Pestañas **Vitral** (cómo queda), **Guía** (números de color en cada celda) y **3D**. Abajo: mililitros de resina por color.
6. **Descargar 3MF** (marco y fondo ya con su filamento), **Guía para imprimir** (SVG a tamaño real: imprímela al 100 %), **STL** y **Cotizar**.

## Pedidos y rollos (con tickets)
1. Toca **Nuevo pedido**. Pon el cliente y **lo que pidieron**: un renglón por cosa (qué, cuántos y precio de cada uno). La app suma, resta el descuento y saca el total.
   También puedes hacerlo desde la **Calculadora** con **Hacer pedido**: el precio, el costo y los gramos salen de la cotización.
2. Pon el anticipo (**Ya pagó**), la fecha de entrega y el **filamento que usa** (rollo y gramos; Bambu Studio te los dice al laminar). El costo sale solo del filamento.
3. **Ticket**: cada pedido tiene su botón. Sale con el logo, folio, lo que pidieron, total, anticipo y lo que resta. **Mandar imagen** abre el menú de compartir del iPhone (WhatsApp, Fotos…); también hay texto e imprimir. Tu contacto y el mensaje final se ponen en **Tus datos en el ticket**.
4. **Anotar lo que imprimí**: para lo que no es pedido (piezas para vender, pruebas, fallos). Pones qué, cuántas piezas y los gramos de cada rollo (de todo junto o de cada pieza) y se restan en el momento.
5. Avanza el pedido: Pendiente → Imprimiendo → **Listo** (aquí se descuentan los gramos de cada rollo) → **Entregado** (aquí cuenta como venta del mes).
6. **Agregar rollo** o el lápiz de cada rollo: color, material, lo que pagaste, envío, tamaño (250 g, ½, 1, 2 o 3 kg u otro), cuánto le queda y cuántos cerrados tienes. **Ajustar** para corregir lo que le queda (o pesarlo con todo y carrete), **Usé…** para un solo rollo y **Rollo nuevo** al cambiarlo. Avisa cuando queda poco o cuando tus pedidos piden más de lo que tienes.
7. **Ganancias**: el mes actual y los meses con ventas, y **Descargar pedidos (Excel)**.

## Letreros y llaveros
El mismo editor de las esferas planas, con otras formas: **Letrero 20 × 8 cm** (dos hoyitos arriba), **Placa 15 × 5 cm** (sin hoyitos), **Llavero 6 × 2.5 cm**, **Llavero redondo 4 cm** u **Otra medida**.
Al cambiar de medida el diseño se acomoda solo. Fondo de 3 mm (cámbialo en **Ajustes de impresión**).
Las placas se acomodan como rectángulos: en una cama caben 3 letreros de 20 × 8 cm.

## Tarjetas y etiquetas (pluma y cuchilla)
1. **Formato**: etiqueta 5 × 9 con hoyito, tarjeta 10 × 15, A6, redonda 7 cm u otra medida.
2. **Diseño**: el mismo editor. En **Color** cada cosa dice quién la hace: *Pluma · línea*, *Pluma 2*, *Pluma · relleno* o *Cuchilla · calado* (corta una ventanita).
3. **Letra del nombre**: 9 letras de un solo trazo (la pluma escribe cada letra como a mano). En un texto escribe `{nombre}` para que ahí vaya el nombre de cada tarjeta.
4. **Nombres**: uno por renglón; **Tarjetas de cada nombre** para hacer varias iguales.
5. **Descargar SVG**: una hoja carta (o A4) con todas acomodadas; si son varias hojas, un .zip.
   Colores del archivo: negro = pluma, verde = pluma 2, azul = relleno, rojo = corte. En Bambu Suite asigna un proceso a cada color.
**Papel y tinta** solo cambia la vista previa. Haz la primera hoja en papel normal para ajustar presión y profundidad.

## Tipografías
Trae 26 gratuitas de Google Fonts (cursivas, redondas, rectas, con remates y navideñas). Se pueden usar en lo que vendas.
Para agregar una tuya: en el selector de tipografía, grupo **Tuyas**, toca **Agregar .ttf u .otf**. Se guarda en tus datos y en el respaldo.

## Comprobar que todo funciona
Abre `pruebas.html` con internet: `https://TU-USUARIO.github.io/pez-lab/pruebas.html`. Debe decir ✅ y todas en verde. Tarda unos segundos porque también prueba el motor 3D.

## Cómo está armado
- `nucleo/` — lo que comparten todas las herramientas: datos, guardado, respaldo, fórmulas y piezas de interfaz.
- `herramientas/registro.js` — la lista de tarjetas del inicio. Una herramienta nueva = una carpeta + una línea aquí.
- `herramientas/<nombre>/` — cada herramienta en su propia carpeta.
- `nucleo/motor3d/` — el motor 3D: OpenSCAD en segundo plano, vista previa, 3MF para Bambu Studio, acomodo en placas y tipografías.
- `herramientas/esferas/esfera.scad` y `plana.scad` — los modelos de la esfera 3D y de las piezas planas (esferas, letreros, placas y llaveros). Abre en OpenSCAD de escritorio y está escrito para la versión 2021 que usa MakerWorld (falta probarlo allá).
- `herramientas/letreros/` — solo la configuración: usa el generador de `esferas.js` (`montarGenerador`).
- `herramientas/planos/` — `rebanar.js` corta el modelo en planos, calcula ranuras y acomoda en hojas; `planos.scad` les da grosor.
- `herramientas/rompecabezas/` — `piezas.js` hace los cortes con pestaña y separa las piezas; `rompecabezas.scad` arma el 3D por color.
- `herramientas/cabe/` — revisa medidas y estima gramos (`estimar.js`); `nucleo/motor3d/leer3mf.js` lee las piezas de un 3MF.
- `herramientas/vitral/` — `vitral-imagen.js` convierte la imagen en celdas y líneas (sin navegador, tiene pruebas); `vitral.scad` las vuelve 3D importando `lineas.svg` y `silueta.svg`.
- `herramientas/rollos/` — pedidos, rollos y ganancias (`pedidos.js` tiene las cuentas).
- `herramientas/tarjetas/` — tarjetas para pluma y cuchilla; `nucleo/trazo.js` escribe con las letras de un trazo de `fuentes/trazo.json`.
- `vendor/` — OpenSCAD y three.js (ver `vendor/LEEME.txt`). `fuentes/` — las tipografías y `licencias.txt`.
- `pruebas/casos.js` y `pruebas/casos-motor.js` — casos de prueba con resultados calculados a mano.
- Dinero en centavos y porcentajes en centésimas: nunca hay errores de redondeo.

## Cambiar el nombre del programa
Se cambia en 3 lugares: `index.html` (título, barra y nombre en el iPhone), `manifest.webmanifest` y `nucleo/app.js` (constante `NOMBRE`). El logo es `logo.png` y los íconos `icono-180.png`, `icono-192.png` e `icono-512.png`.
No cambies `BD` en `nucleo/datos.js`: es el nombre interno del almacén y ahí están tus datos.

## Publicar cambios
Al subir cambios, aumenta `VERSION` en `sw.js` para que la app instalada se actualice. Si agregas un archivo nuevo, agrégalo también a la lista `ARCHIVOS` de `sw.js` (si no, esa parte no funciona sin internet).
