/* Al empezar un ciclo nuevo (otro programa o el mismo) las 3 primeras fases son iguales en todos los niveles:
   si la persona ya publicó hitos de esas fases en un ciclo anterior, decide si los mantiene o empieza de nuevo.
   Lo resuelve la función `hitosNuevoCiclo` (por su sesión); aquí solo se pregunta, una vez por ciclo. */
import { app } from './firebase-config.js';
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { getCurrentRole, esModoDemo } from './main.js';

const llamar = httpsCallable(getFunctions(app), 'hitosNuevoCiclo');
let revisado = false;

function ventana(cantidad) {
  const plural = cantidad === 1 ? 'hito' : 'hitos';
  const fondo = document.createElement('div');
  fondo.className = 'modal-overlay is-visible';
  fondo.id = 'modal-hitos-nuevo-ciclo';
  fondo.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" style="max-width:480px">
      <div class="modal-card__header"><strong>Empiezas un nuevo ciclo</strong></div>
      <div class="modal-card__body">
        <p>Las 3 primeras fases son iguales en todos los programas, y ya publicaste <strong>${cantidad} ${plural}</strong> de esas fases en tu ciclo anterior.</p>
        <p>¿Qué quieres hacer con ellos?</p>
        <div style="display:flex;flex-direction:column;gap:10px;margin-top:14px">
          <button class="btn btn--primary" data-decision="mantener">Mantener mis hitos</button>
          <button class="btn btn--ghost" data-decision="reiniciar">Empezar de nuevo y publicarlos otra vez</button>
          <button class="btn btn--ghost" data-decision="luego" style="font-size:13px">Decidir después</button>
        </div>
        <p class="hint" style="margin-top:12px;font-size:13px">Si empiezas de nuevo, tus hitos anteriores quedan en tu ciclo anterior y puedes publicar cada hito otra vez. Esta elección se hace una sola vez.</p>
        <p class="hidden" id="hitos-nuevo-ciclo-error" style="color:#b3261e;font-size:13px"></p>
      </div>
    </div>`;
  document.body.appendChild(fondo);
  fondo.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-decision]');
    if (!b) return;
    if (b.dataset.decision === 'luego') { fondo.remove(); return; }
    fondo.querySelectorAll('button').forEach(x => { x.disabled = true; });
    try {
      await llamar({ accion: 'decidir', decision: b.dataset.decision });
      location.reload();
    } catch (err) {
      console.error(err);
      const er = fondo.querySelector('#hitos-nuevo-ciclo-error');
      er.textContent = 'No se pudo guardar. Intenta de nuevo.';
      er.classList.remove('hidden');
      fondo.querySelectorAll('button').forEach(x => { x.disabled = false; });
    }
  });
}

async function revisar() {
  if (revisado || getCurrentRole() !== 'alumno' || esModoDemo()) return;
  revisado = true;
  try {
    const r = (await llamar({ accion: 'estado' })).data || {};
    if (r.preguntar) ventana(r.cantidad);
  } catch (err) { console.warn('hitos nuevo ciclo', err); }
}

document.addEventListener('rolCambiado', () => { revisado = false; setTimeout(revisar, 1500); });
