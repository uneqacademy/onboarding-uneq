/* ============================================================
   subapp-funnel.js — Configuración de la sub app «Laboratorio UNEQ»: las 4 etapas del funnel
   ============================================================
   Una caja por etapa, con el mismo color que usa el Laboratorio. Al abrirla se muestra su página (con «Volver») con las
   Skills: cómo deben ser los contenidos de esa etapa. La información de la marca y las estrategias están en las fases de la
   metodología (subapp-fases.js). */

import { montarSkills } from './subapp-skills-video.js';
import { montarSkillsActivos } from './subapp-skills-activos.js';

const ETAPAS = [
  { id: 'atraccion', nombre: 'Atracción' },
  { id: 'conexion', nombre: 'Conexión' },
  { id: 'encuentro', nombre: 'Encuentro' },
  { id: 'venta', nombre: 'Venta' }
];

export const htmlCajasFunnel = () => `
  <h3 class="sub-funnel__titulo">Etapas del funnel: cómo se escriben los contenidos</h3>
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
    <div data-panel-etapa="skills"><div></div><div></div></div>
  </div>`;

const titulo = (texto) => { const t = document.getElementById('topbar-title'); if (t) t.textContent = texto; };

// `volver` vuelve a pintar la Configuración.
export function conectarCajasFunnel(cont, volver) {
  cont.querySelectorAll('.sub-etapa[data-etapa]').forEach((caja) => caja.addEventListener('click', () => {
    const e = ETAPAS.find((x) => x.id === caja.dataset.etapa);
    cont.innerHTML = htmlPagina(e);
    titulo(`Configuración · ${e.nombre}`);
    window.scrollTo(0, 0);
    const skills = cont.querySelector('[data-panel-etapa="skills"]');
    montarSkillsActivos(skills.children[0], e.id);
    montarSkills(skills.children[1], e.id);
    cont.querySelector('.sub-pagina__volver').addEventListener('click', () => {
      volver();
      titulo('Configuración');
      cont.querySelector(`.sub-etapa[data-etapa="${e.id}"]`)?.focus();
    });
  }));
}
