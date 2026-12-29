/* ============================================================
   bio-instagram.js — «Generar mi Bio» dentro de la tarjeta de Instagram (por ahora solo Alumno Demo)
   ============================================================
   La Bio propuesta se puede editar y aprobar; aprobada queda bloqueada y solo se puede regenerar.
   Instagram no permite cambiar la Bio desde otras apps: se copia y se pega. */

import { escaparHtml as esc } from './util-html.js';
import { baulApi, mensajeBaul } from './baul-api.js';

const MAX = 150;
const largo = (t) => [...t].length;

export async function montarBio(el, botonCabecera) {
  let bio = null, editando = false, ocupado = false, aviso = '';

  function pintar() {
    botonCabecera.textContent = ocupado ? 'Creando…' : bio ? 'Regenerar Bio' : 'Generar mi Bio';
    botonCabecera.disabled = ocupado;
    if (!bio) { el.innerHTML = aviso ? `<p class="lab-error">${esc(aviso)}</p>` : ''; return; }
    el.innerHTML = `
      <div class="ig-bio">
        <div class="ig-bio__cab"><strong>Tu Bio</strong><span class="ig-bio__estado${bio.aprobada ? ' ig-bio__estado--ok' : ''}">${bio.aprobada ? 'Aprobada 🔒' : 'Propuesta'}</span></div>
        ${editando
          ? `<textarea data-texto rows="6">${esc(bio.texto)}</textarea><p class="ig-bio__cuenta" data-cuenta></p>`
          : `<p class="ig-bio__texto">${esc(bio.texto)}</p>`}
        <div class="ig-bio__acciones">
          ${bio.aprobada ? '' : `<button type="button" class="btn btn--primary" data-aprobar>Aprobar</button>
            <button type="button" class="btn btn--ghost" data-editar>${editando ? 'Cancelar' : 'Editar'}</button>`}
          ${editando ? '' : '<button type="button" class="btn btn--ghost" data-copiar>Copiar</button>'}
        </div>
        <p class="ig-bio__enlace">🔗 <strong>Agrega tu link en Instagram:</strong> sin él, tu invitación no lleva a ninguna parte. Entra a «Editar perfil» → «Enlaces» → «Agregar enlace externo».</p>
        ${bio.aprobada ? '<p class="ig-bio__nota">Para usarla: en Instagram, «Editar perfil» → «Biografía», y pégala.</p>' : ''}
        ${aviso ? `<p class="lab-error">${esc(aviso)}</p>` : ''}
      </div>`;
    const caja = el.querySelector('[data-texto]');
    if (caja) {
      const contar = () => {
        const n = largo(caja.value.trim());
        const c = el.querySelector('[data-cuenta]');
        c.textContent = `${n} de ${MAX} caracteres`;
        c.classList.toggle('ig-bio__cuenta--pasada', n > MAX);
        el.querySelector('[data-aprobar]').disabled = !n || n > MAX;
      };
      caja.addEventListener('input', contar);
      contar();
    }
    el.querySelector('[data-editar]')?.addEventListener('click', () => { editando = !editando; aviso = ''; pintar(); });
    el.querySelector('[data-aprobar]')?.addEventListener('click', aprobar);
    el.querySelector('[data-copiar]')?.addEventListener('click', async (ev) => {
      const b = ev.currentTarget;
      try { await navigator.clipboard.writeText(bio.texto); b.textContent = 'Copiada ✓'; }
      catch (err) { b.textContent = 'No se pudo copiar'; }
    });
  }

  async function aprobar(ev) {
    const caja = el.querySelector('[data-texto]');
    const texto = caja ? caja.value : bio.texto;
    ev.currentTarget.disabled = true;
    try { bio = (await baulApi('bioGuardar', { texto, aprobar: true })).bio; editando = false; aviso = ''; pintar(); }
    catch (err) {
      aviso = mensajeBaul(err, 'No se pudo aprobar. Intenta de nuevo.');
      if (caja) { bio = { ...bio, texto }; }
      pintar();
    }
  }

  botonCabecera.addEventListener('click', async () => {
    if (!confirm(`${bio ? 'Regenerar' : 'Generar'} tu Bio usa 1 crédito (1 generación de hoy). ¿Continuar?`)) return;
    ocupado = true; aviso = ''; editando = false; pintar();
    try {
      bio = (await baulApi('bioGenerar')).bio;
      document.dispatchEvent(new CustomEvent('lab:credito'));
    } catch (err) { aviso = mensajeBaul(err, 'No se pudo crear tu Bio. No se descontó el crédito.'); }
    ocupado = false; pintar();
  });

  botonCabecera.disabled = true;
  try { bio = (await baulApi('bioVer')).bio; } catch (err) { console.error('Bio:', err); }
  pintar();
}
