/* ============================================================
   subapp-skills-activos.js — Skills de cada etapa: ángulos y copys
   ============================================================
   Cantidad e instrucciones para la IA de cada activo, por separado para orgánico y pagado. Las de partida las
   entrega el servidor; lo que se guarda en estrategias/configSkills/{etapa}/activos/{tipo}/{activo} manda. */

import { db, app } from './firebase-config.js';
import { ref, set } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { escaparHtml } from './util-html.js';

const esc = escaparHtml;
const TIPOS = [['organico', '🌱 Orgánico'], ['pagado', '📣 Pagado']];

export function montarSkillsActivos(panel, etapa) {
  const htmlActivo = (tipo, a) => `
    <details class="fi-pregunta" data-tipo="${tipo}" data-activo="${esc(a.id)}">
      <summary><span class="fi-titulo">${esc(a.nombre)}</span></summary>
      <div class="fi-cuerpo">
        <label class="fi-campo"><span>Cantidad de partida (se puede cambiar antes de generar)</span><input type="number" min="1" max="10" data-campo="cantidad" value="${a.cantidad}"></label>
        <label class="fi-campo"><span>Instrucciones para la IA</span><textarea rows="5" maxlength="4000" data-campo="instrucciones">${esc(a.instrucciones)}</textarea></label>
        <div class="fi-acciones"><button type="button" class="btn btn--primary" data-act="guardar">Guardar</button><span class="text-soft" data-estado aria-live="polite"></span></div>
      </div>
    </details>`;

  panel.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-act="guardar"]');
    if (!b) return;
    const caja = b.closest('[data-activo]');
    const estado = caja.querySelector('[data-estado]');
    const cantidad = Math.max(1, Math.min(10, Math.round(Number(caja.querySelector('[data-campo="cantidad"]').value)) || 1));
    b.disabled = true;
    estado.textContent = 'Guardando…';
    try {
      await set(ref(db, `estrategias/configSkills/${etapa}/activos/${caja.dataset.tipo}/${caja.dataset.activo}`), { cantidad, instrucciones: caja.querySelector('[data-campo="instrucciones"]').value.trim() });
      caja.querySelector('[data-campo="cantidad"]').value = cantidad;
      estado.textContent = 'Guardado ✓';
    } catch (err) {
      console.error('No se pudo guardar la Skill:', err);
      estado.textContent = 'No se pudo guardar. Intenta de nuevo.';
    }
    b.disabled = false;
  });

  panel.innerHTML = '<p class="text-soft">Cargando…</p>';
  (async () => {
    try {
      const pedir = httpsCallable(getFunctions(app), 'laboratorioEstrategia');
      const { config } = (await pedir({ uneq: true, etapa: 'activos', funnel: etapa, accion: 'config' })).data;
      panel.innerHTML = TIPOS.map(([t, n]) => `<h3 class="fi-seccion">Copys · ${n}</h3>${config[t].filter((a) => a.id !== 'angulos').map((a) => htmlActivo(t, a)).join('')}`).join('');
    } catch (err) {
      console.error('No se pudieron cargar las Skills de ángulos y copys:', err);
      panel.innerHTML = '<p class="text-soft">No se pudieron cargar las Skills de ángulos y copys. Revisa tu conexión y vuelve a abrir la etapa.</p>';
    }
  })();
}
