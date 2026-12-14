/* ============================================================
   subapp-funnel.js — Configuración de la sub app «Laboratorio UNEQ»: las 4 etapas del funnel
   ============================================================
   Una caja por etapa, con el mismo color que usa el Laboratorio. Al abrirla se muestra su página (con «Volver») con dos
   pestañas: «Información» (las preguntas que definen la estrategia y el checklist: subapp-funnel-info.js) y «Skills» (cómo
   deben ser los contenidos, secuencias y flujos; se define más adelante).
   Atracción, Conexión y Venta aún no tienen preguntas definidas. */

import { montarInformacion, tieneInformacion } from './subapp-funnel-info.js';
import { montarSkills } from './subapp-skills-video.js';
import { montarSkillsActivos } from './subapp-skills-activos.js';

const ETAPAS = [
  { id: 'atraccion', nombre: 'Atracción' },
  { id: 'conexion', nombre: 'Conexión' },
  { id: 'encuentro', nombre: 'Encuentro' },
  { id: 'venta', nombre: 'Venta' }
];

export const htmlCajasFunnel = () => `
  <h3 class="sub-funnel__titulo">Estrategia por etapa del funnel</h3>
  <div class="sub-funnel">
    ${ETAPAS.map((e, i) => `
      <button type="button" class="sub-etapa" data-etapa="${e.id}">
        <span class="sub-etapa__num" aria-hidden="true">${i + 1}</span>
        <span class="sub-etapa__nombre">${e.nombre}</span>
        <span class="sub-etapa__abrir">Abrir →</span>
      </button>`).join('')}
  </div>`;

const htmlPagina = (e) => `
  <div class="sub-pagina">
    <button type="button" class="btn btn--ghost sub-pagina__volver">← Volver a Configuración</button>
    <h2 class="sub-pagina__titulo">${e.nombre}</h2>
    <div class="sub-pestanas" role="tablist" aria-label="${e.nombre}">
      <button type="button" class="sub-pestana is-active" role="tab" aria-selected="true" data-tab-etapa="info">📝 Información</button>
      <button type="button" class="sub-pestana" role="tab" aria-selected="false" data-tab-etapa="skills">🧠 Skills</button>
    </div>
    <div data-panel-etapa="info">${tieneInformacion(e.id) ? '' : '<div class="sub-pagina__vacio">Aquí irán las preguntas de esta etapa.</div>'}</div>
    <div data-panel-etapa="skills" class="hidden"></div>
  </div>`;

const titulo = (texto) => { const t = document.getElementById('topbar-title'); if (t) t.textContent = texto; };

// `volver` vuelve a pintar la Configuración.
export function conectarCajasFunnel(cont, volver) {
  cont.querySelectorAll('.sub-etapa').forEach((caja) => caja.addEventListener('click', () => {
    const e = ETAPAS.find((x) => x.id === caja.dataset.etapa);
    cont.innerHTML = htmlPagina(e);
    titulo(`Configuración · ${e.nombre}`);
    window.scrollTo(0, 0);
    const info = tieneInformacion(e.id) ? montarInformacion(cont.querySelector('[data-panel-etapa="info"]'), e.id) : null;
    let skillsMontadas = false;
    cont.querySelectorAll('[data-tab-etapa]').forEach((tab) => tab.addEventListener('click', () => {
      cont.querySelectorAll('[data-tab-etapa]').forEach((t) => { t.classList.toggle('is-active', t === tab); t.setAttribute('aria-selected', String(t === tab)); });
      cont.querySelectorAll('[data-panel-etapa]').forEach((p) => p.classList.toggle('hidden', p.dataset.panelEtapa !== tab.dataset.tabEtapa));
      if (tab.dataset.tabEtapa === 'skills' && !skillsMontadas) { skillsMontadas = true;
        const skills = cont.querySelector('[data-panel-etapa="skills"]');
        skills.innerHTML = '<div></div><div></div>';
        montarSkillsActivos(skills.children[0], e.id);
        montarSkills(skills.children[1], e.id);
      }
    }));
    cont.querySelector('.sub-pagina__volver').addEventListener('click', () => {
      if (info && info.hayCambios() && !confirm('Hay cambios sin guardar. ¿Salir y descartarlos?')) return;
      volver();
      titulo('Configuración');
      cont.querySelector(`.sub-etapa[data-etapa="${e.id}"]`)?.focus();
    });
  }));
}
