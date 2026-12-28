/* ============================================================
   paleta-marca.js — la paleta de colores de la persona (1 a 3 tonos)
   ============================================================
   Se guarda en este navegador, igual que los emojis favoritos. La usan las plantillas de carrusel (por defecto)
   y la IA del Laboratorio al generar contenidos. */

import { normalizarHex } from './instagram-lamina.js';
import { conectarSelector } from './selector-color.js';

export const NOMBRES_PALETA = ['Principal', 'Destacado', 'Apoyo'];
const COLORES_NUEVOS = ['#1c4190', '#e8590c', '#2f9e8f'];

let dueno = 'x';
const clave = () => `uneq_lab_paleta_${dueno}`;
export function fijarDuenoPaleta(id) { dueno = id || 'x'; }

export function paletaActual() {
  try {
    const v = JSON.parse(localStorage.getItem(clave()));
    return Array.isArray(v) ? v.map(c => normalizarHex(c, '')).filter(Boolean).slice(0, 3) : [];
  } catch (e) { return []; }
}

function guardar(lista) {
  try {
    localStorage.setItem(clave(), JSON.stringify(lista));
    localStorage.removeItem('uneqPlantillasColores');   // la paleta nueva manda sobre los colores ajustados antes
  } catch (e) { /* opcional */ }
  document.dispatchEvent(new CustomEvent('uneq-plantilla'));
}

export function htmlPaleta() {
  return `<div class="lab-paleta" data-paleta></div>`;
}

export function conectarPaleta(raiz) {
  const caja = raiz.querySelector('[data-paleta]');
  if (!caja) return;
  const pintar = () => {
    const lista = paletaActual();
    caja.innerHTML = `
      <strong>Tu paleta de colores</strong> <span class="text-soft">(opcional, de 1 a 3)</span>
      <div class="lab-paleta__fila">
        ${lista.map((c, i) => `<span class="lab-paleta__color"><label><input type="color" value="${c}" data-i="${i}"><span>${NOMBRES_PALETA[i]}</span></label><button type="button" data-quitar="${i}" aria-label="Quitar color ${NOMBRES_PALETA[i]}">×</button></span>`).join('')}
        ${lista.length < 3 ? '<button type="button" class="btn btn--ghost" data-agregar>+ Agregar color</button>' : ''}
      </div>
      <p class="text-soft lab-emojis__nota">${lista.length ? 'Guardado ✓ Tus próximos contenidos usarán estos tonos.' : 'Elige los colores de tu marca y tus contenidos se crearán con esos tonos.'}</p>`;
  };
  conectarSelector(caja);
  caja.addEventListener('change', (e) => {
    const i = e.target.dataset.i;
    if (i === undefined) return;
    const lista = paletaActual(); lista[Number(i)] = e.target.value; guardar(lista); pintar();
  });
  caja.addEventListener('click', (e) => {
    const lista = paletaActual();
    if (e.target.closest('[data-agregar]')) lista.push(COLORES_NUEVOS[lista.length]);
    else if (e.target.closest('[data-quitar]')) lista.splice(Number(e.target.closest('[data-quitar]').dataset.quitar), 1);
    else return;
    guardar(lista); pintar();
  });
  pintar();
}
