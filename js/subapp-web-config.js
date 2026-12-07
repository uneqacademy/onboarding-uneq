/* ============================================================
   subapp-web-config.js — Configuración de la sub app «Laboratorio UNEQ»: descripción y Skills de cada página web
   ============================================================
   Se guarda en estrategias/configWeb/{página} = {descripcion, skills} (mismas reglas de «estrategias»: Dirección
   General y Director Estratégico). Sin nada guardado se muestra el borrador de web-paginas.js. */

import { db } from './firebase-config.js';
import { ref, get, set } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { escaparHtml } from './util-html.js';
import { GENERAL, ESTRATEGIAS_WEB, TODAS_LAS_PAGINAS } from './web-paginas.js';

const esc = escaparHtml;
const RUTA = 'estrategias/configWeb';

export const htmlCajaWeb = () => `
  <div class="panel mb-24">
    <div class="panel__header"><h3>🌐 Páginas web</h3></div>
    <div class="panel__body">
      <p class="text-soft">La descripción y las Skills que sigue la IA al crear cada página.</p>
      <button type="button" class="btn btn--primary" id="sub-web-abrir">Abrir →</button>
    </div>
  </div>`;

function htmlPaginaWeb(p, guardado) {
  const v = guardado || p;
  return `
    <details class="fi-pregunta" data-pagina="${p.id}">
      <summary><span class="fi-titulo">${esc(p.nombre)}${guardado ? '' : '<span class="fi-borrador">Borrador</span>'}</span></summary>
      <div class="fi-cuerpo">
        <label class="fi-campo"><span>Descripción</span><textarea rows="3" maxlength="1500" data-campo="descripcion">${esc(v.descripcion)}</textarea></label>
        <label class="fi-campo"><span>Skills (cómo debe armarla la IA)</span><textarea rows="8" maxlength="8000" data-campo="skills">${esc(v.skills)}</textarea></label>
        <div class="fi-acciones">
          <button type="button" class="btn btn--primary" data-act="guardar">Guardar</button>
          <button type="button" class="btn btn--ghost" data-act="borrador">Volver al borrador</button>
          <span class="text-soft" data-estado aria-live="polite"></span>
        </div>
      </div>
    </details>`;
}

function montar(panel) {
  const pendientes = new Set();   // páginas con cambios sin guardar

  const marcar = (caja, texto) => { caja.querySelector('[data-estado]').textContent = texto; };

  panel.addEventListener('input', (ev) => {
    const caja = ev.target.closest('[data-pagina]');
    if (!caja) return;
    pendientes.add(caja.dataset.pagina);
    marcar(caja, 'Cambios sin guardar');
  });

  panel.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-act]');
    if (!b) return;
    const caja = b.closest('[data-pagina]');
    const id = caja.dataset.pagina;
    const campo = (c) => caja.querySelector(`[data-campo="${c}"]`);
    if (b.dataset.act === 'borrador') {
      if (!confirm('¿Reemplazar lo escrito por el borrador inicial? Se aplica al guardar.')) return;
      const original = TODAS_LAS_PAGINAS.find((p) => p.id === id);
      campo('descripcion').value = original.descripcion;
      campo('skills').value = original.skills;
      pendientes.add(id);
      marcar(caja, 'Cambios sin guardar');
      return;
    }
    const valores = { descripcion: campo('descripcion').value.trim(), skills: campo('skills').value.trim() };
    b.disabled = true;
    marcar(caja, 'Guardando…');
    try {
      await set(ref(db, `${RUTA}/${id}`), valores);
      // Si siguió escribiendo mientras se guardaba, quedan cambios pendientes.
      const igual = campo('descripcion').value.trim() === valores.descripcion && campo('skills').value.trim() === valores.skills;
      if (igual) pendientes.delete(id);
      caja.querySelector('.fi-borrador')?.remove();
      marcar(caja, igual ? 'Guardado ✓' : 'Cambios sin guardar');
    } catch (err) {
      console.error('No se pudo guardar la página web:', err);
      marcar(caja, 'No se pudo guardar. Intenta de nuevo.');
    }
    b.disabled = false;
  });

  panel.innerHTML = '<p class="text-soft">Cargando…</p>';
  get(ref(db, RUTA)).then((s) => {
    const guardado = s.val() || {};
    panel.innerHTML = `
      ${htmlPaginaWeb(GENERAL, guardado[GENERAL.id])}
      ${ESTRATEGIAS_WEB.map((e) => `
        <h3 class="fi-seccion">${esc(e.nombre)}</h3>
        <p class="text-soft fi-ayuda">${esc(e.nota)}</p>
        ${e.paginas.map((p) => htmlPaginaWeb(p, guardado[p.id])).join('')}`).join('')}`;
  }).catch((err) => {
    // Sin leer lo guardado no se muestra nada editable: así no se pisa con un borrador.
    console.error('No se pudieron cargar las páginas web:', err);
    panel.innerHTML = '<p class="text-soft">No se pudieron cargar las páginas. Revisa tu conexión y vuelve a abrirlas.</p>';
  });

  return { hayCambios: () => pendientes.size > 0 };
}

// `volver` vuelve a pintar la Configuración.
export function conectarCajaWeb(cont, volver) {
  cont.querySelector('#sub-web-abrir')?.addEventListener('click', () => {
    cont.innerHTML = `
      <div class="sub-pagina">
        <button type="button" class="btn btn--ghost sub-pagina__volver">← Volver a Configuración</button>
        <h2 class="sub-pagina__titulo">Páginas web</h2>
        <div data-panel-web></div>
      </div>`;
    const titulo = document.getElementById('topbar-title');
    if (titulo) titulo.textContent = 'Configuración · Páginas web';
    window.scrollTo(0, 0);
    const estado = montar(cont.querySelector('[data-panel-web]'));
    cont.querySelector('.sub-pagina__volver').addEventListener('click', () => {
      if (estado.hayCambios() && !confirm('Hay cambios sin guardar. ¿Salir y descartarlos?')) return;
      volver();
      if (titulo) titulo.textContent = 'Configuración';
      cont.querySelector('#sub-web-abrir')?.focus();
    });
  });
}
