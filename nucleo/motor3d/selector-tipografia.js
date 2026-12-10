// Selector visual de tipografías: cada opción se ve escrita con su propia letra.
import { h, boton, aviso, confirmar } from '../ui.js';
import { icono } from '../iconos.js';
import { todas, GRUPOS, usarEnNavegador, familiaCSS, leerArchivoTipografia } from './tipografias.js';

const estiloDe = (t) => `font-family:"${familiaCSS(t)}", var(--letra); font-weight:${t.peso || 400}`;

// Botón que muestra la tipografía elegida (se usa dentro de los formularios).
export function botonTipografia(t, muestra, alTocar) {
  const texto = h('span', { class: 'tipo-boton__muestra', style: estiloDe(t) }, muestra.replace('/', ' '));
  usarEnNavegador(t).catch(() => {});
  return h('div', { class: 'campo campo--grande' },
    h('span', { class: 'campo__etiqueta' }, 'Tipografía'),
    h('button', { type: 'button', class: 'tipo-boton', onclick: alTocar },
      texto,
      h('span', { class: 'tipo-boton__nombre' }, t.nombre, icono('texto'))));
}

// Abre la ventana para elegir. Regresa el id elegido o null.
export function elegirTipografia({ estado, guardar, actual, muestra = 'Sofía' }) {
  return new Promise((ok) => {
    let elegido = null;
    const rejilla = h('div', { class: 'tipos' });
    const entrada = h('input', { type: 'file', accept: '.ttf,.otf', hidden: true, onchange: async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const t = await leerArchivoTipografia(f);
        estado.tipografias = [...(estado.tipografias || []), t];
        guardar();
        aviso(`Agregada: ${t.nombre}`);
        pintar();
      } catch (err) { aviso(err.message); }
    } });

    function pintar() {
      const lista = todas(estado);
      rejilla.replaceChildren(...GRUPOS.map((g) => {
        const delGrupo = lista.filter((t) => t.grupo === g);
        if (!delGrupo.length && g !== 'Tuyas') return null;
        return h('section', { class: 'tipos__grupo' },
          h('h3', {}, g),
          h('div', { class: 'tipos__lista' },
            delGrupo.map((t) => {
              const tarjeta = h('button', {
                type: 'button', class: `tipo${t.id === actual ? ' tipo--activa' : ''}`, title: t.nota || t.nombre,
                onclick: () => { elegido = t.id; d.close(); },
              },
              h('span', { class: 'tipo__muestra', style: estiloDe(t) }, muestra.replace('/', ' ')),
              h('small', {}, t.nombre, t.nota ? ` · ${t.nota}` : ''));
              usarEnNavegador(t).catch(() => tarjeta.classList.add('tipo--error'));
              if (!t.propia) return tarjeta;
              return h('div', { class: 'tipo-propia' }, tarjeta,
                h('button', { type: 'button', class: 'boton boton--icono', title: 'Quitar', onclick: async () => {
                  if (!(await confirmar(`¿Quitar ${t.nombre}?`, 'Quitar'))) return;
                  estado.tipografias = estado.tipografias.filter((x) => x.id !== t.id);
                  guardar();
                  pintar();
                } }, icono('borrar')));
            }),
            g === 'Tuyas' ? h('button', { type: 'button', class: 'tipo tipo--agregar', onclick: () => entrada.click() },
              icono('mas'), h('small', {}, 'Agregar .ttf u .otf')) : null));
      }));
    }

    const d = h('dialog', { class: 'dialogo dialogo--tipos' },
      h('header', { class: 'dialogo__cabeza' },
        h('h2', {}, 'Tipografía'),
        h('p', {}, 'Todas son gratis (Google Fonts) y puedes vender lo que hagas con ellas. Las tuyas se guardan en tu respaldo.')),
      rejilla,
      entrada,
      h('div', { class: 'dialogo__botones' }, boton('Cerrar', () => d.close(), 'boton--suave')));
    d.addEventListener('close', () => { d.remove(); ok(elegido); });
    document.body.append(d);
    pintar();
    d.showModal();
  });
}
