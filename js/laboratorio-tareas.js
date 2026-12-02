/* ============================================================
   laboratorio-tareas.js — bloque "Tareas de tus estrategias" del Laboratorio UNEQ.
   El servidor lista las tareas abiertas (de Estrategias) y, al crear, usa la estrategia y el requerimiento,
   copia lo generado en la tarea y actualiza su estado. Aquí solo se dibuja y se pide.
   ============================================================ */
import { escaparHtml } from './util-html.js';
import { NOMBRE_ETAPA, ESTADOS, fechaCorta, atrasada } from './tareas-comun.js';

const esc = escaparHtml;

// pedirTareas() → lista; crear(tarea, formato, boton) genera; formatos: { id: {nombre} }
export async function pintarTareasLaboratorio(cont, { pedirTareas, crear, formatos }) {
  if (!cont) return;
  const abierto = !!cont.querySelector('details[open]');
  let tareas;
  try { tareas = await pedirTareas(); }
  catch (err) {
    console.error('Laboratorio UNEQ: no se pudieron leer las tareas:', err);
    cont.innerHTML = '<p class="text-soft">No se pudieron cargar las tareas de tus estrategias.</p>';
    return;
  }
  if (!tareas.length) {
    cont.innerHTML = '<p class="text-soft">No hay tareas de estrategias por crear. Se generan al «Aplicar» una estrategia en la sección Estrategias.</p>';
    return;
  }
  cont.innerHTML = `
    <details class="lab-historial__item luneq-tareas"${abierto ? ' open' : ''}>
      <summary><strong>Tareas de tus estrategias</strong> · ${tareas.length} por trabajar</summary>
      <div class="lab-historial__cuerpo">
        <p class="text-soft">El Laboratorio crea textos, guiones y lo que va escrito en cada imagen, siguiendo la estrategia. Los diseños y videos finales los produce el equipo.</p>
        ${tareas.map((t, i) => `
          <div class="luneq-tarea">
            <div><strong>${esc(t.titulo)}</strong> <span class="lab-chip">${esc(NOMBRE_ETAPA[t.etapa] || t.etapa)}</span>
              <br><span class="text-soft">${esc(t.aplicacionNombre)} · Entrega: ${fechaCorta(t.fechaEntrega)} · ${esc(ESTADOS[t.estado] || t.estado)}${atrasada(t) ? ' · Atrasada' : ''}${t.generadas ? ` · ${t.generadas}/${t.total} ya creadas` : ''}</span></div>
            <div class="luneq-tarea__accion">
              <select data-formato-tarea="${i}" aria-label="Formato">${Object.keys(formatos).map(f => `<option value="${esc(f)}"${f === t.formato ? ' selected' : ''}>${esc((formatos[f] || {}).nombre || f)}</option>`).join('')}</select>
              <button type="button" class="btn btn--primary" data-crear-tarea="${i}" data-generar-pagado>${t.rehacer ? 'Volver a crear' : 'Crear'} ${t.cantidad}</button>
            </div>
          </div>`).join('')}
      </div>
    </details>`;
  cont.querySelectorAll('[data-crear-tarea]').forEach(b => b.addEventListener('click', () => {
    const i = Number(b.dataset.crearTarea);
    crear(tareas[i], cont.querySelector(`[data-formato-tarea="${i}"]`).value, b);
  }));
}
