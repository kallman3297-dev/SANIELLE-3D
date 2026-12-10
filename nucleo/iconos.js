// Íconos de línea (24 × 24). Se dibujan con el color del texto.
const trazos = {
  calculadora: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8 7h8M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 15h.01M12 15h.01M15.5 15v2.5M8.5 18h3.5"/>',
  ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  rollo: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/><path d="M12 4v2.5M20 12h-2.5"/>',
  esfera: '<circle cx="12" cy="13.5" r="7"/><path d="M10.5 6.7V5h3v1.7M12 3v2M5.5 11.5c4 1.6 9 1.6 13 0M5.5 15.5c4 1.6 9 1.6 13 0"/>',
  corte: '<circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M8.3 15.7 17 4M15.7 15.7 7 4"/>',
  tarjeta: '<path d="M7 3.5h10l3 3.5v13.5H4V7z"/><circle cx="12" cy="7.6" r="1.4"/><path d="M8 13.5h8M9.5 17h5"/>',
  planos: '<path d="M9 4h6M6.5 8h11M5 12h14M6 16h12M8.5 20h7"/><path d="M12 3v18" opacity=".45"/>',
  rompecabezas: '<path d="M4.5 9.5h3.3a2.3 2.3 0 1 1 4.4 0h3.3v3.3a2.3 2.3 0 1 1 0 4.4v3.3h-11z"/>',
  vitral: '<path d="M5 21V10a7 7 0 0 1 14 0v11z"/><path d="M12 3v18M5 13h14M8.5 6.5 12 10l3.5-3.5"/>',
  imagen: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9.5" r="1.8"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
  subir: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  letrero: '<rect x="3" y="8.5" width="18" height="10.5" rx="2"/><path d="M7.5 8.5 12 4l4.5 4.5M7.5 13.8h9"/>',
  cama: '<path d="M3 17h18M5 17V9l7-4 7 4v8"/><path d="M9 17v-4h6v4"/>',
  respaldo: '<path d="M12 3v11m0 0 4-4m-4 4-4-4"/><path d="M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
  ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alerta: '<path d="M12 4 3 20h18L12 4Z"/><path d="M12 10v4M12 17h.01"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  copiar: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  borrar: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
  editar: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  abrir: '<path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4"/>',
  descargar: '<path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5"/><path d="M5 19h14"/>',
  placas: '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="1.5"/><rect x="13" y="13" width="7.5" height="7.5" rx="1.5"/>',
  texto: '<path d="M4 18 8.5 6h1L14 18M5.6 14h6.8"/><path d="M19.5 18v-6.5M19.5 13.5a2.6 2.6 0 1 0 0 3.2"/>',
  cubo: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
};

export function icono(nombre, clase = 'icono') {
  const span = document.createElement('span');
  span.className = clase;
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${trazos[nombre] || ''}</svg>`;
  return span;
}
