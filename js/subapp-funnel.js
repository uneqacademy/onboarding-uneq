/* ============================================================
   subapp-funnel.js — Configuración de la sub app «Laboratorio UNEQ»: las 4 etapas del funnel
   ============================================================
   Una caja por etapa, con el mismo color que usa el Laboratorio. Al abrirla se muestra su página (con «Volver»), donde
   irán las preguntas que definen la estrategia y que enviarán la información actualizada al Laboratorio.
   Por ahora las páginas están en blanco: las preguntas de cada etapa se agregan después. */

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
    <div class="sub-pagina__preguntas" data-preguntas="${e.id}"></div>
  </div>`;

const titulo = (texto) => { const t = document.getElementById('topbar-title'); if (t) t.textContent = texto; };

// `volver` vuelve a pintar la Configuración.
export function conectarCajasFunnel(cont, volver) {
  cont.querySelectorAll('.sub-etapa').forEach((caja) => caja.addEventListener('click', () => {
    const e = ETAPAS.find((x) => x.id === caja.dataset.etapa);
    cont.innerHTML = htmlPagina(e);
    titulo(`Configuración · ${e.nombre}`);
    window.scrollTo(0, 0);
    cont.querySelector('.sub-pagina__volver').addEventListener('click', () => {
      volver();
      titulo('Configuración');
      cont.querySelector(`.sub-etapa[data-etapa="${e.id}"]`)?.focus();
    });
  }));
}
