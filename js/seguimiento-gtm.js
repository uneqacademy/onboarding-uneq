/* ============================================================
   seguimiento-gtm.js — menú «Seguimiento» del Director General: cambiar el contenedor
   de Google Tag Manager de la app. Lo lee js/gtm.js. Solo se guarda el código
   (GTM-XXXXXXX), nunca JavaScript.
   ============================================================ */
import { db, auth } from './firebase-config.js';
import { getCurrentRole } from './main.js';
import { ref, get, set } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const PREDETERMINADO = 'GTM-WVQXZ9VC';   // el mismo de js/gtm.js
const caja = () => document.getElementById('view-seguimiento');

// Admite el código solo o el fragmento completo que entrega Google.
function leerCodigo(texto) {
  const hallados = new Set(String(texto || '').toUpperCase().match(/GTM-[A-Z0-9]{4,12}/g) || []);
  return hallados.size === 1 ? [...hallados][0] : null;
}

async function abrir() {
  const cont = caja();
  if (!cont || getCurrentRole() !== 'directorGeneral') return;
  cont.innerHTML = '<p class="text-soft">Cargando…</p>';
  let actual = PREDETERMINADO;
  try { actual = (await get(ref(db, 'configPublica/gtmId'))).val() || PREDETERMINADO; }
  catch (err) { console.warn('Seguimiento: no se pudo leer el contenedor guardado:', err); }
  cont.innerHTML = `
    <section class="panel mb-24">
      <div class="panel__header"><h3>Google Tag Manager</h3></div>
      <div class="panel__body">
        <p class="text-soft mb-16">Contenedor que mide las visitas de toda la app. Cámbialo solo si Google Tag Manager te entrega otro. Puedes pegar el código <strong>GTM-XXXXXXX</strong> o el fragmento completo.</p>
        <div class="field"><label for="gtm-id">Código del contenedor</label><input id="gtm-id" type="text" autocomplete="off" spellcheck="false"></div>
        <button type="button" class="btn btn--primary" id="gtm-guardar">Guardar</button>
        <p class="text-soft" id="gtm-aviso" role="status" style="margin-top:12px;"></p>
      </div>
    </section>`;
  const campo = cont.querySelector('#gtm-id');
  const aviso = cont.querySelector('#gtm-aviso');
  const boton = cont.querySelector('#gtm-guardar');
  campo.value = actual;
  boton.addEventListener('click', async () => {
    const codigo = leerCodigo(campo.value);
    if (!codigo) { aviso.textContent = 'No reconozco un código GTM. Debe verse así: GTM-ABC1234.'; return; }
    if (codigo !== actual && !confirm(`¿Cambiar el contenedor de ${actual} a ${codigo}? Todo lo que esté configurado en ese contenedor se ejecutará dentro de la app.`)) return;
    boton.disabled = true;
    try {
      await set(ref(db, 'configPublica/gtmId'), codigo);
      actual = codigo;
      campo.value = codigo;
      aviso.textContent = 'Guardado. Se aplica al volver a abrir o actualizar cada página.';
    } catch (err) {
      console.error('Seguimiento: no se pudo guardar:', err);
      aviso.textContent = 'No se pudo guardar. Revisa tu conexión y que las reglas de la base estén publicadas.';
    }
    boton.disabled = false;
  });
}

window.addEventListener('uneq:rol-aplicado', () => { const c = caja(); if (c) c.innerHTML = ''; });
document.querySelector('.nav-item[data-nav="seguimiento"]')?.addEventListener('click', () => { if (auth.currentUser) abrir(); });
