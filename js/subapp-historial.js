/* ============================================================
   subapp-historial.js — «Historial» de la sub app «Laboratorio UNEQ»
   ============================================================
   Las estrategias confirmadas con el Asistente Estratégico, de la más nueva a la más antigua. Cada una se puede
   finalizar (deja de estar disponible para crear contenido, sin borrar nada), reactivar o eliminar (borra la estrategia
   y las tareas de su checklist). Datos: estrategias/activas/{id}, tareas/aplicaciones y tareas/lista. */

import { db } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { ref, get, update, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { textoValor } from './subapp-asistente-chat.js';

const esc = escaparHtml;
const fecha = (ms) => (Number(ms) > 1000000 ? new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(Number(ms))) : '');

export const htmlHistorial = () => `
  <div class="sub-historial">
    <h2 class="sub-historial__titulo">Historial de estrategias</h2>
    <p class="text-soft">Las estrategias que has confirmado, de la más nueva a la más antigua.</p>
    <div id="sub-historial-lista"><p class="text-soft">Cargando…</p></div>
  </div>`;

export function conectarHistorial(cont) {
  const caja = cont.querySelector('#sub-historial-lista');
  if (!caja) return;
  let todas = {};
  const abiertas = new Set();

  function pintar(aviso = '') {
    const pares = Object.entries(todas).filter(([, a]) => a && a.nombre).sort((a, b) => (b[1].confirmadaEn || 0) - (a[1].confirmadaEn || 0));
    caja.innerHTML = `${aviso ? `<p class="sub-historial__aviso" role="status">${esc(aviso)}</p>` : ''}${pares.length ? pares.map(([id, a]) => {
      const activa = a.estado === 'activa';
      return `
      <details class="sub-hist" data-id="${esc(id)}"${abiertas.has(id) ? ' open' : ''}>
        <summary><span class="sub-hist__nombre">${esc(a.nombre)}</span><span class="sub-hist__estado ${activa ? 'is-activa' : ''}">${activa ? 'Activa' : 'Finalizada'}</span><span class="text-soft">${esc(fecha(a.confirmadaEn))}</span></summary>
        <dl class="sub-resumen">${Object.values(a.respuestas || {}).map((r) => `<div><dt>${esc(r.pregunta)}</dt><dd>${esc(textoValor(r, r.valor))}</dd></div>`).join('')}</dl>
        <div class="sub-hist__acciones">
          <button type="button" class="btn btn--ghost" data-act="${activa ? 'finalizar' : 'reactivar'}">${activa ? 'Finalizar' : 'Reactivar'}</button>
          <button type="button" class="btn btn--ghost sub-hist__eliminar" data-act="eliminar">Eliminar</button>
        </div>
      </details>`;
    }).join('') : '<p class="text-soft">Todavía no hay estrategias. Diseña la primera desde el Dashboard.</p>'}`;
    caja.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => { if (d.open) abiertas.add(d.dataset.id); else abiertas.delete(d.dataset.id); }));
  }

  async function cargar(aviso) {
    try { todas = (await get(ref(db, 'estrategias/activas'))).val() || {}; pintar(aviso); }
    catch (err) { console.error('No se pudo leer el historial:', err); caja.innerHTML = '<p class="text-soft">No se pudo cargar el historial. Está disponible para la Dirección y el Director Estratégico.</p>'; }
  }

  caja.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('.sub-hist').dataset.id;
    const a = todas[id];
    const { act } = b.dataset;
    const cambios = {};
    let listo = '';
    try {
      if (act === 'eliminar') {
        if (!confirm(`¿Eliminar «${a.nombre}»? Se borran también las tareas de su checklist. No se puede deshacer.`)) return;
        b.disabled = true;
        cambios[`estrategias/activas/${id}`] = null;
        if (a.aplicacionId) {
          const tareas = (await get(ref(db, 'tareas/lista'))).val() || {};
          Object.entries(tareas).filter(([, t]) => t && t.aplicacionId === a.aplicacionId).forEach(([k]) => { cambios[`tareas/lista/${k}`] = null; });
          cambios[`tareas/aplicaciones/${a.aplicacionId}`] = null;
        }
        listo = 'Estrategia eliminada.';
      } else {
        const finalizar = act === 'finalizar';
        b.disabled = true;
        cambios[`estrategias/activas/${id}/estado`] = finalizar ? 'finalizada' : 'activa';
        cambios[`estrategias/activas/${id}/finalizadaEn`] = finalizar ? serverTimestamp() : null;
        if (a.aplicacionId) cambios[`tareas/aplicaciones/${a.aplicacionId}/archivada`] = finalizar;
        listo = finalizar ? 'Estrategia finalizada.' : 'Estrategia reactivada.';
      }
      await update(ref(db), cambios);
      await cargar(listo);
    } catch (err) {
      console.error('No se pudo cambiar la estrategia:', err);
      b.disabled = false;
      alert('No se pudo completar. Revisa tu conexión e intenta de nuevo.');
    }
  });

  cargar('');
}
