/* ============================================================
   ficha-lead.js — ficha completa de un lead (ventana emergente) para
   los paneles de Closer y Director Comercial: nombre, teléfono, correo,
   las respuestas que dio al agendar, datos de la llamada y bitácora.
   Todo lo escribe una persona (el lead o el closer), así que se escapa
   antes de pintarlo.
   ============================================================ */

function esc(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fechaLarga(ms) {
  return new Date(ms).toLocaleString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

function fila(etiqueta, valorHtml) {
  return `<div class="adm-ficha__fila"><span>${etiqueta}</span><div>${valorHtml}</div></div>`;
}

/* datos: { nombre, correo, telefono, respuestas, inicioMs, meetLink, closerNombre, estadoTxt, programaTxt, origenTxt, bitacora } */
export function abrirFichaLead(datos) {
  cerrarFichaLead();
  const digitos = String(datos.telefono || '').replace(/\D/g, '');
  const telefono = datos.telefono
    ? `<a href="tel:${esc(datos.telefono)}">${esc(datos.telefono)}</a>${digitos ? ` · <a href="https://wa.me/${digitos}" target="_blank" rel="noopener">Escribir por WhatsApp</a>` : ''}`
    : '—';
  const correo = datos.correo ? `<a href="mailto:${esc(datos.correo)}">${esc(datos.correo)}</a>` : '—';
  const meet = String(datos.meetLink || '').startsWith('https://')
    ? `<a href="${esc(datos.meetLink)}" target="_blank" rel="noopener">Abrir Google Meet</a>` : '';

  const respuestas = Object.entries(datos.respuestas || {});
  const bloqueRespuestas = respuestas.length
    ? `<dl class="adm-ficha__respuestas">${respuestas.map(([p, r]) => `<dt>${esc(p)}</dt><dd>${esc(r)}</dd>`).join('')}</dl>`
    : '<p class="adm-ficha__vacio">Este lead no tiene respuestas guardadas.</p>';

  const bitacora = Object.values(datos.bitacora || {}).sort((a, b) => b.fecha - a.fecha);

  const fondo = document.createElement('div');
  fondo.className = 'adm-ficha-fondo';
  fondo.id = 'adm-ficha-fondo';
  fondo.innerHTML = `
    <div class="adm-ficha" role="dialog" aria-modal="true" aria-label="Ficha del lead">
      <div class="adm-ficha__cabecera">
        <h2>${esc(datos.nombre || 'Lead sin nombre')}</h2>
        <button type="button" class="adm-ficha__cerrar" aria-label="Cerrar">✕</button>
      </div>
      ${fila('Teléfono', telefono)}
      ${fila('Correo', correo)}
      ${datos.inicioMs ? fila('Llamada', esc(fechaLarga(datos.inicioMs)) + (meet ? ' · ' + meet : '')) : ''}
      ${datos.closerNombre ? fila('Closer', esc(datos.closerNombre)) : ''}
      ${datos.estadoTxt ? fila('Estado', esc(datos.estadoTxt) + (datos.programaTxt ? ` (${esc(datos.programaTxt)})` : '')) : ''}
      ${datos.origenTxt ? fila('Origen', esc(datos.origenTxt)) : ''}
      <h3>Respuestas al agendar</h3>
      ${bloqueRespuestas}
      ${bitacora.length ? `<h3>Bitácora</h3><div class="adm-bitacora-lista">${bitacora.map(b => `<div class="adm-bitacora-entrada"><time>${new Date(b.fecha).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>${esc(b.texto)}</div>`).join('')}</div>` : ''}
    </div>`;
  fondo.addEventListener('click', (ev) => { if (ev.target === fondo) cerrarFichaLead(); });
  fondo.querySelector('.adm-ficha__cerrar').addEventListener('click', cerrarFichaLead);
  document.addEventListener('keydown', cerrarConEscape);
  document.body.appendChild(fondo);
  fondo.querySelector('.adm-ficha__cerrar').focus();
}

function cerrarConEscape(ev) { if (ev.key === 'Escape') cerrarFichaLead(); }

export function cerrarFichaLead() {
  const abierta = document.getElementById('adm-ficha-fondo');
  if (abierta) abierta.remove();
  document.removeEventListener('keydown', cerrarConEscape);
}
