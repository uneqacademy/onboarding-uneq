/* ============================================================
   subapp-web-config.js — Configuración de la sub app «Laboratorio UNEQ»: descripción y Skills de cada página web
   ============================================================
   Se guarda en estrategias/configWeb/{página} = {descripcion, skills} (mismas reglas de «estrategias»: Dirección
   General y Director Estratégico). Sin nada guardado se muestra el borrador de web-paginas.js. */

import { db } from './firebase-config.js';
import { ref, get, set } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { escaparHtml } from './util-html.js';
import { GENERAL, ESTRATEGIAS_WEB, TODAS_LAS_PAGINAS } from './web-paginas.js';
import { DATOS_EMPRESA, TEXTOS, paginaLegal } from './web-legales.js';
import { LEGALES } from '../web-publica/render.js';

const esc = escaparHtml;
const RUTA = 'estrategias/configWeb';
const RUTA_LEGAL = 'estrategias/configLegal';   // {datos, textos}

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

/* ---------------- Páginas legales ---------------- */

function montarLegales(panel) {
  let pendiente = false;
  const decir = (texto) => { panel.querySelector('[data-estado-legal]').textContent = texto; };
  const leer = () => ({
    datos: Object.fromEntries(DATOS_EMPRESA.map((d) => [d.id, panel.querySelector(`[data-dato="${d.id}"]`).value.trim()])),
    textos: Object.fromEntries(LEGALES.map((l) => [l.slug, panel.querySelector(`[data-legal="${l.slug}"]`).value.trim()]))
  });

  panel.addEventListener('input', () => { pendiente = true; decir('Cambios sin guardar'); });

  panel.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-act-legal]');
    if (!b) return;
    const accion = b.dataset.actLegal;
    if (accion === 'tipo') {
      if (!confirm('¿Reemplazar lo escrito por el texto tipo? Se aplica al guardar.')) return;
      panel.querySelector(`[data-legal="${b.dataset.slug}"]`).value = TEXTOS[b.dataset.slug];
      pendiente = true;
      decir('Cambios sin guardar');
      return;
    }
    const valores = leer();
    if (accion === 'publicar') {
      const faltan = DATOS_EMPRESA.filter((d) => !valores.datos[d.id]).map((d) => d.nombre);
      if (faltan.length) return decir(`Falta completar: ${faltan.join(', ')}.`);
      if (!confirm('¿Publicar las tres páginas legales? Las podrá ver cualquier persona.')) return;
    }
    b.disabled = true;
    decir(accion === 'publicar' ? 'Publicando…' : 'Guardando…');
    try {
      await set(ref(db, RUTA_LEGAL), valores);
      pendiente = false;
      if (accion === 'publicar') {
        const fecha = new Date().toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' });
        for (const l of LEGALES) {
          const pagina = paginaLegal(l.slug, valores.textos[l.slug], valores.datos, fecha);
          await set(ref(db, `webPublicas/${l.slug}`), { contenido: JSON.stringify(pagina), paginaId: `legal-${l.slug}`, publicadaEn: Date.now() });
        }
        decir('Publicadas ✓ Ya funcionan los enlaces de todas tus páginas.');
      } else decir('Guardado ✓ (para que se vean en internet, pulsa «Guardar y publicar»)');
    } catch (err) {
      console.error('Páginas legales:', err);
      decir('No se pudo. Intenta de nuevo.');
    }
    b.disabled = false;
  });

  panel.innerHTML = '<p class="text-soft">Cargando…</p>';
  get(ref(db, RUTA_LEGAL)).then((s) => {
    const g = s.val() || {};
    panel.innerHTML = `
      <h3 class="fi-seccion">Páginas legales</h3>
      <p class="text-soft fi-ayuda">Toda página que crees las enlaza sola al final. Son textos tipo: conviene que los revise un abogado.</p>
      <details class="fi-pregunta">
        <summary><span class="fi-titulo">Datos de la empresa</span></summary>
        <div class="fi-cuerpo">${DATOS_EMPRESA.map((d) => `
          <label class="fi-campo"><span>${esc(d.nombre)}</span><input type="text" maxlength="200" data-dato="${d.id}" value="${esc((g.datos || {})[d.id] ?? d.inicial)}"></label>`).join('')}
        </div>
      </details>
      ${LEGALES.map((l) => `
        <details class="fi-pregunta">
          <summary><span class="fi-titulo">${esc(l.nombre)}</span></summary>
          <div class="fi-cuerpo">
            <label class="fi-campo"><span>Texto («## » abre un apartado; {empresa}, {rut}, {domicilio}, {correo} y {fecha} se completan solos)</span><textarea rows="14" maxlength="20000" data-legal="${l.slug}">${esc((g.textos || {})[l.slug] || TEXTOS[l.slug])}</textarea></label>
            <div class="fi-acciones">
              <button type="button" class="btn btn--ghost" data-act-legal="tipo" data-slug="${l.slug}">Volver al texto tipo</button>
              <a href="https://web.somosuneq.com/${l.slug}" target="_blank" rel="noopener">web.somosuneq.com/${l.slug}</a>
            </div>
          </div>
        </details>`).join('')}
      <div class="fi-acciones mb-24">
        <button type="button" class="btn btn--primary" data-act-legal="publicar">Guardar y publicar las 3 páginas</button>
        <button type="button" class="btn btn--ghost" data-act-legal="guardar">Solo guardar</button>
        <span class="text-soft" data-estado-legal aria-live="polite"></span>
      </div>`;
  }).catch((err) => {
    console.error('No se pudieron cargar las páginas legales:', err);
    panel.innerHTML = '<p class="text-soft">No se pudieron cargar las páginas legales. Revisa tu conexión y vuelve a abrirlas.</p>';
  });

  return { hayCambios: () => pendiente };
}

// `volver` vuelve a pintar la Configuración.
export function conectarCajaWeb(cont, volver) {
  cont.querySelector('#sub-web-abrir')?.addEventListener('click', () => {
    cont.innerHTML = `
      <div class="sub-pagina">
        <button type="button" class="btn btn--ghost sub-pagina__volver">← Volver a Configuración</button>
        <h2 class="sub-pagina__titulo">Páginas web</h2>
        <div data-panel-legal></div>
        <div data-panel-web></div>
      </div>`;
    const titulo = document.getElementById('topbar-title');
    if (titulo) titulo.textContent = 'Configuración · Páginas web';
    window.scrollTo(0, 0);
    const estado = montar(cont.querySelector('[data-panel-web]'));
    const legales = montarLegales(cont.querySelector('[data-panel-legal]'));
    cont.querySelector('.sub-pagina__volver').addEventListener('click', () => {
      if ((estado.hayCambios() || legales.hayCambios()) && !confirm('Hay cambios sin guardar. ¿Salir y descartarlos?')) return;
      volver();
      if (titulo) titulo.textContent = 'Configuración';
      cont.querySelector('#sub-web-abrir')?.focus();
    });
  });
}
