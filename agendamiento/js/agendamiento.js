/* ============================================================
   agendamiento.js — página pública (sin login) del lead. Ya conecta
   a Firebase de verdad: lee agendamiento/cuposPublicos y
   agendamiento/config/preguntas (lectura pública, sin sesión), y
   para reservar/confirmar escribe una "solicitud" y espera el
   resultado que escribe la Cloud Function — mismo patrón que
   arreglar-correo.html, porque este proyecto no puede tener
   funciones HTTPS públicas nuevas (política de Google Cloud).

   Con ?token=XXX en la URL entra en modo reagendar/cancelar.
   ============================================================ */

import { db } from './firebase-config.js';
import { ref, get, push, set, onValue, off } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const ZONA_VIEWER = Intl.DateTimeFormat().resolvedOptions().timeZone;
const params = new URLSearchParams(window.location.search);
const tokenAccion = params.get('token');

const els = {};
['ag-vista-cargando', 'ag-vista-calendario', 'ag-vista-preguntas', 'ag-vista-confirmacion', 'ag-vista-accion', 'ag-vista-resultado', 'ag-vista-error',
 'ag-cal-mes', 'ag-cal-grid', 'ag-cal-prev', 'ag-cal-next', 'ag-horarios-bloque', 'ag-horarios-fecha', 'ag-horarios-grid', 'ag-tz-nota',
 'ag-reserva-timer', 'ag-preguntas-resumen', 'ag-form-preguntas', 'ag-btn-volver-horarios', 'ag-btn-confirmar',
 'ag-conf-fecha', 'ag-conf-hora', 'ag-btn-agregar-calendario', 'ag-btn-whatsapp-dudas',
 'ag-accion-fecha', 'ag-accion-hora', 'ag-btn-ir-reagendar', 'ag-btn-cancelar-cita',
 'ag-resultado-icono', 'ag-resultado-titulo', 'ag-resultado-texto', 'ag-resultado-whatsapp'
].forEach(id => { els[id] = document.getElementById(id); });

/* --- Seguimiento de pasos (Google Tag Manager) ---
   Cada vez que la persona avanza a un paso nuevo:
   1) cambia el "#" al final de la URL (calendario, horarios, datos,
      confirmada...), sin recargar la página, sin tocar el ?token= y
      sin agregar entradas al historial (el botón Atrás sigue igual);
   2) se avisa a GTM con un evento "agendamiento_paso" en el dataLayer.
   Nunca se envían datos personales ni el token del link. */
const PASOS_POR_VISTA = {
  'ag-vista-calendario': ['calendario', 1],
  'ag-vista-preguntas': ['datos', 3],
  'ag-vista-confirmacion': ['confirmada', 4],
  'ag-vista-accion': ['gestionar', 0],
  'ag-vista-error': ['error', 0]
};
let ultimoPasoRegistrado = null;
function registrarPaso(clave, numero) {
  if (clave === ultimoPasoRegistrado) return;
  ultimoPasoRegistrado = clave;
  const flujo = modoReagendar ? 'reagendar' : (tokenAccion ? 'gestion' : 'nueva');
  try { history.replaceState(null, '', location.pathname + location.search + '#' + clave); } catch (e) { /* no es grave */ }
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: 'agendamiento_paso',
    paso_clave: clave,
    paso_numero: numero,
    flujo,
    page_location: location.origin + location.pathname + '#' + clave,
    page_path: location.pathname + '#' + clave
  });
}

function mostrarVista(id) {
  ['ag-vista-cargando', 'ag-vista-calendario', 'ag-vista-preguntas', 'ag-vista-confirmacion', 'ag-vista-accion', 'ag-vista-resultado', 'ag-vista-error'].forEach(v => {
    els[v].classList.toggle('hidden', v !== id);
  });
  document.querySelectorAll('.ag-paso').forEach((el, idx) => {
    const activoIdx = { 'ag-vista-calendario': 0, 'ag-vista-preguntas': 1, 'ag-vista-confirmacion': 2 }[id];
    el.classList.toggle('is-hecho', activoIdx !== undefined && idx < activoIdx);
    el.classList.toggle('is-activo', idx === activoIdx);
  });
  if (PASOS_POR_VISTA[id]) registrarPaso(...PASOS_POR_VISTA[id]);
}
function mostrarError(texto) { els['ag-vista-error'].textContent = texto; mostrarVista('ag-vista-error'); }

/* --- Escribe una solicitud y espera su "resultado" (mismo patrón que arreglar-correo.html) --- */
function pedirYEsperar(nodo, datos, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const solicitudRef = push(ref(db, nodo));
    // Si la escritura falla (reglas, clave inválida, sin conexión) se avisa al tiro; antes la pantalla se quedaba en "Confirmando…" para siempre.
    set(solicitudRef, { ...datos, createdAt: Date.now() }).then(() => {
      const timeoutId = setTimeout(() => { off(solicitudRef); reject(new Error('Se demoró demasiado. Intenta de nuevo.')); }, timeoutMs);
      onValue(solicitudRef, (snap) => {
        const val = snap.val();
        if (!val || !val.resultado) return;
        clearTimeout(timeoutId); off(solicitudRef);
        resolve(val.resultado);
      });
    }).catch((err) => { console.error('No se pudo enviar la solicitud:', err); reject(err); });
  });
}

// Las respuestas se guardan con el texto de la pregunta como clave, y la base no acepta . $ # [ ] / en una clave
// (por ejemplo el "Ej.:" de una pregunta hacía fallar todo el envío). Se limpian y se acortan.
function claveRespuesta(texto) {
  return String(texto || '').replace(/[.$#\[\]\/]/g, '').replace(/\s+/g, ' ').trim().slice(0, 250);
}

let configGlobal = { general: {}, preguntas: {} };
let diaElegido = null, mesVisible = new Date();
let holdActual = null; // { holdId, claveSlot, expiraEn }
let holdIntervalo = null;
let modoReagendar = false;
let itiInstance = null; // instancia de intl-tel-input (input de WhatsApp)

/* --- Calendario público --- */
async function cargarCupos() {
  const snap = await get(ref(db, 'agendamiento/cuposPublicos'));
  return snap.exists() ? snap.val() : {};
}
function claveFecha(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

/* --- Reglas del Director aplicadas también acá ---
   Los cupos vienen de una caché que se recalcula en el servidor. Para que
   el calendario respete SIEMPRE la anticipación mínima y el máximo de días
   hacia el futuro (aunque la caché esté un poco desactualizada), se filtran
   de nuevo antes de mostrarlos. Los días se cuentan según el día en Chile,
   que es como están guardados los cupos. */
function fechaChileHoy() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); }
function sumarDiasAFecha(fechaStr, dias) {
  const d = new Date(fechaStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
function cuposVigentes(clave) {
  const g = configGlobal.general || {};
  const diasMax = g.diasMaximoFuturo || 14;
  const anticipacionMs = (g.anticipacionMinimaHoras ?? 2) * 3600000;
  if (clave > sumarDiasAFecha(fechaChileHoy(), diasMax)) return {};
  const limite = Date.now() + anticipacionMs;
  return Object.fromEntries(Object.entries((configGlobal.cupos || {})[clave] || {}).filter(([ms, c]) => c > 0 && Number(ms) >= limite));
}

async function iniciarCalendario() {
  const [genSnap, preguntasSnap, cupos] = await Promise.all([
    get(ref(db, 'agendamiento/config/general')), get(ref(db, 'agendamiento/config/preguntas')), cargarCupos()
  ]);
  configGlobal.general = genSnap.exists() ? genSnap.val() : {};
  configGlobal.preguntas = preguntasSnap.exists() ? Object.entries(preguntasSnap.val() || {}) : [];
  configGlobal.cupos = cupos;
  renderCalendario();
  mostrarVista('ag-vista-calendario');
}

function renderCalendario() {
  const mesTxt = mesVisible.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });
  els['ag-cal-mes'].textContent = mesTxt.charAt(0).toUpperCase() + mesTxt.slice(1);

  const primerDiaMes = new Date(mesVisible.getFullYear(), mesVisible.getMonth(), 1);
  const diasEnMes = new Date(mesVisible.getFullYear(), mesVisible.getMonth() + 1, 0).getDate();
  const offsetInicio = (primerDiaMes.getDay() + 6) % 7;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);

  let html = '';
  for (let i = 0; i < offsetInicio; i++) html += '<div class="ag-cal-dia ag-vacio"></div>';
  for (let d = 1; d <= diasEnMes; d++) {
    const fecha = new Date(mesVisible.getFullYear(), mesVisible.getMonth(), d);
    const clave = claveFecha(fecha);
    const hayCupo = Object.keys(cuposVigentes(clave)).length > 0 && fecha >= hoy;
    const esSeleccionado = diaElegido === clave;
    html += `<button type="button" class="ag-cal-dia ${hayCupo ? 'ag-disponible' : ''} ${esSeleccionado ? 'ag-seleccionado' : ''}" ${hayCupo ? `data-fecha="${clave}"` : 'disabled'}>${d}</button>`;
  }
  els['ag-cal-grid'].innerHTML = html;
  els['ag-cal-prev'].disabled = mesVisible <= new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  els['ag-cal-grid'].querySelectorAll('[data-fecha]').forEach(btn => {
    btn.addEventListener('click', () => { diaElegido = btn.dataset.fecha; renderCalendario(); renderHorarios(); registrarPaso('horarios', 2); });
  });
}
function renderHorarios() {
  const horas = cuposVigentes(diaElegido);
  const fechaObj = new Date(diaElegido + 'T00:00:00');
  els['ag-horarios-fecha'].textContent = fechaObj.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  const entradas = Object.entries(horas).filter(([, c]) => c > 0).sort((a, b) => Number(a[0]) - Number(b[0]));
  els['ag-horarios-grid'].innerHTML = entradas.map(([ms]) => {
    const hora = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: ZONA_VIEWER }).format(new Date(Number(ms)));
    return `<button type="button" class="ag-horario-btn" data-ms="${ms}">${hora}</button>`;
  }).join('');
  els['ag-tz-nota'].textContent = `Horarios en tu hora local (${ZONA_VIEWER.replace('_', ' ')}).`;
  els['ag-horarios-bloque'].classList.remove('hidden');
  els['ag-horarios-grid'].querySelectorAll('[data-ms]').forEach(btn => {
    btn.addEventListener('click', () => seleccionarHorario(Number(btn.dataset.ms)));
  });
}

/* --- Hold + preguntas (agenda nueva) --- */
async function seleccionarHorario(inicioMs) {
  mostrarVista('ag-vista-cargando');
  try {
    const resultado = await pedirYEsperar('agendamiento/solicitudesHold', { claveSlot: String(inicioMs) });
    if (resultado.estado !== 'ok') {
      alert('Ese horario ya no está disponible. Elige otro.');
      configGlobal.cupos = await cargarCupos();
      renderCalendario();
      if (modoReagendar) mostrarVista('ag-vista-calendario'); else { renderHorarios(); mostrarVista('ag-vista-calendario'); }
      return;
    }
    if (modoReagendar) {
      await confirmarReagendo(inicioMs, resultado.holdId);
      return;
    }
    holdActual = { holdId: resultado.holdId, claveSlot: String(inicioMs), expiraEn: resultado.expiraEn, inicioMs };
    iniciarHold();
  } catch (err) {
    mostrarError('No pudimos procesar tu reserva. Intenta de nuevo en un momento.');
  }
}
async function confirmarReagendo(inicioMs, holdId) {
  mostrarVista('ag-vista-cargando');
  try {
    const resultado = await pedirYEsperar('agendamiento/solicitudesAccion', {
      token: tokenAccion, accion: 'reagendar', nuevaClaveSlot: String(inicioMs), nuevoHoldId: holdId
    });
    if (resultado.estado !== 'ok') {
      alert(resultado.mensaje || 'No se pudo reagendar. Intenta de nuevo.');
      configGlobal.cupos = await cargarCupos();
      renderCalendario(); mostrarVista('ag-vista-calendario');
      return;
    }
    mostrarConfirmacion(resultado);
  } catch (err) {
    mostrarError('No se pudo reagendar. Intenta de nuevo en un momento.');
  }
}
function iniciarHold() {
  clearInterval(holdIntervalo);
  renderPreguntas();
  mostrarVista('ag-vista-preguntas');
  actualizarTimerHold();
  holdIntervalo = setInterval(actualizarTimerHold, 1000);
}
function actualizarTimerHold() {
  const restante = holdActual.expiraEn - Date.now();
  if (restante <= 0) {
    clearInterval(holdIntervalo);
    alert('Se acabó el tiempo para completar la reserva. Ese horario quedó libre de nuevo — elige uno para seguir.');
    volverACalendario();
    return;
  }
  const m = Math.floor(restante / 60000), s = Math.floor((restante % 60000) / 1000);
  els['ag-reserva-timer'].textContent = `${m}:${String(s).padStart(2, '0')}`;
}
async function volverACalendario() {
  clearInterval(holdIntervalo);
  holdActual = null;
  configGlobal.cupos = await cargarCupos();
  renderCalendario();
  mostrarVista('ag-vista-calendario');
}

// Texto escrito por el Director Comercial (preguntas y opciones): se escapa antes de pintarlo.
function escHtml(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// Preguntas con opciones: lista hacia abajo; casilla redonda si se elige una sola, cuadrada si se pueden elegir varias.
function renderOpciones(p, opciones, multiple, req) {
  const tipo = multiple ? 'checkbox' : 'radio';
  const items = opciones.map(o => `<label class="ag-opcion"><input type="${tipo}" name="op_${escHtml(p.id)}" value="${escHtml(o)}"><span class="ag-opcion-marca ag-opcion-marca--${tipo}"></span><span class="ag-opcion-texto">${escHtml(o)}</span></label>`).join('');
  return `<fieldset class="ag-field ag-pregunta" data-pregunta-id="${escHtml(p.id)}" data-multiple="${multiple ? '1' : '0'}"><legend>${escHtml(p.texto)} ${req}</legend><div class="ag-opciones-lista">${items}</div>${multiple ? '<small class="ag-hint">Puedes marcar más de una.</small>' : ''}</fieldset>`;
}
function renderPregunta(p) {
  const req = p.obligatoria ? '<span class="ag-req">*</span>' : '<span style="color:var(--color-ink-soft); font-weight:400;">(opcional)</span>';
  const texto = escHtml(p.texto);
  if (p.tipo === 'texto_corto' || p.tipo === 'numero' || p.tipo === 'telefono' || p.tipo === 'correo') {
    const tipoInput = { numero: 'number', telefono: 'tel', correo: 'email' }[p.tipo] || 'text';
    return `<div class="ag-field"><label>${texto} ${req}</label><input type="${tipoInput}" name="${escHtml(p.id)}" ${p.obligatoria ? 'required' : ''}></div>`;
  }
  if (p.tipo === 'texto_largo') return `<div class="ag-field"><label>${texto} ${req}</label><textarea name="${escHtml(p.id)}" ${p.obligatoria ? 'required' : ''}></textarea></div>`;
  if (p.tipo === 'si_no') return renderOpciones(p, ['Sí', 'No'], false, req);
  if (p.tipo === 'seleccion_unica' || p.tipo === 'seleccion_multiple') return renderOpciones(p, p.opciones || [], p.tipo === 'seleccion_multiple', req);
  return '';
}
function renderPreguntas() {
  const fechaTxt = new Date(holdActual.inicioMs).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  const horaTxt = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: ZONA_VIEWER }).format(new Date(holdActual.inicioMs));
  els['ag-preguntas-resumen'].textContent = `Tu llamada: ${fechaTxt}, ${horaTxt} hrs.`;
  const camposFijos = `
    <div class="ag-field"><label>Nombre completo <span class="ag-req">*</span></label><input type="text" name="nombre" required></div>
    <div class="ag-field"><label>Correo <span class="ag-req">*</span></label><input type="email" name="correo" required></div>
    <div class="ag-field"><label>Teléfono (con WhatsApp) <span class="ag-req">*</span></label><input type="tel" name="telefono" required></div>`;
  // El id de cada pregunta es la clave en la base (las preguntas guardadas no repiten el id adentro): sin él,
  // las opciones no se podían leer al confirmar y el botón "Confirmar agenda" no hacía nada.
  const listaPreguntas = configGlobal.preguntas.map(([id, p]) => ({ ...p, id })).sort((a, b) => (a.orden || 0) - (b.orden || 0));
  els['ag-form-preguntas'].innerHTML = camposFijos + listaPreguntas.map(renderPregunta).join('');

  /* --- Teléfono con bandera de país y detección automática --- */
  if (itiInstance) { itiInstance.destroy(); itiInstance = null; }
  const inputTelefono = els['ag-form-preguntas'].querySelector('input[name="telefono"]');
  if (inputTelefono && window.intlTelInput) {
    itiInstance = window.intlTelInput(inputTelefono, {
      initialCountry: 'auto',
      separateDialCode: true,
      preferredCountries: ['cl', 'ar', 'pe', 'co', 'mx'],
      utilsScript: 'https://cdn.jsdelivr.net/npm/intl-tel-input@18.2.1/build/js/utils.js',
      geoIpLookup: (callback) => {
        fetch('https://ipapi.co/json')
          .then(r => r.json())
          .then(d => callback((d && d.country_code) || 'cl'))
          .catch(() => callback('cl'));
      }
    });
  }

}
els['ag-btn-volver-horarios'].addEventListener('click', volverACalendario);
els['ag-form-preguntas'].addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const listaPreguntas = configGlobal.preguntas.map(([id, p]) => ({ id, ...p }));
  const respuestas = {};
  let faltaAlguna = false;
  els['ag-form-preguntas'].querySelectorAll('[data-pregunta-id]').forEach(cont => {
    const p = listaPreguntas.find(x => x.id === cont.dataset.preguntaId);
    if (!p) return;
    const elegidas = [...cont.querySelectorAll('input:checked')].map(i => i.value);
    if (p.obligatoria && !elegidas.length) { cont.style.outline = '1.5px solid var(--color-danger)'; faltaAlguna = true; }
    else { cont.style.outline = 'none'; if (elegidas.length) respuestas[claveRespuesta(p.texto)] = elegidas.join(', '); }
  });
  if (faltaAlguna) { alert('Falta responder alguna pregunta obligatoria.'); return; }

  if (itiInstance && !itiInstance.isValidNumber()) {
    const contInput = els['ag-form-preguntas'].querySelector('input[name="telefono"]');
    contInput.style.outline = '1.5px solid var(--color-danger)';
    alert('Revisa tu número de WhatsApp, no parece válido.');
    return;
  }

  const datos = new FormData(els['ag-form-preguntas']);
  const nombre = datos.get('nombre'), correo = datos.get('correo');
  const telefono = itiInstance ? itiInstance.getNumber() : datos.get('telefono');
  listaPreguntas.forEach(p => {
    if (['texto_corto', 'texto_largo', 'numero', 'telefono', 'correo'].includes(p.tipo)) {
      const v = datos.get(p.id); if (v) respuestas[claveRespuesta(p.texto)] = v;
    }
  });

  els['ag-btn-confirmar'].disabled = true; els['ag-btn-confirmar'].textContent = 'Confirmando…';
  try {
    const resultado = await pedirYEsperar('agendamiento/solicitudesConfirmar', {
      holdId: holdActual.holdId, claveSlot: holdActual.claveSlot, nombre, correo, telefono, respuestas
    });
    clearInterval(holdIntervalo);
    if (resultado.estado !== 'ok') { alert(resultado.mensaje || 'No se pudo confirmar. Intenta de nuevo.'); volverACalendario(); return; }
    mostrarConfirmacion(resultado);
  } catch (err) {
    alert('No se pudo confirmar. Intenta de nuevo.');
  } finally {
    els['ag-btn-confirmar'].disabled = false; els['ag-btn-confirmar'].textContent = 'Confirmar agenda';
  }
});

function mostrarConfirmacion(resultado) {
  els['ag-conf-fecha'].textContent = new Date(resultado.inicioMs).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: ZONA_VIEWER });
  els['ag-conf-hora'].textContent = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: ZONA_VIEWER }).format(new Date(resultado.inicioMs)) + ' hrs';
  els['ag-btn-whatsapp-dudas'].href = `https://wa.me/${resultado.whatsappDudasNumero}?text=${encodeURIComponent('Hola, tengo una duda sobre mi llamada agendada.')}`;
  els['ag-btn-agregar-calendario'].onclick = () => {
    const link = construirLinkGoogleCalendar(resultado.inicioMs, resultado.duracionMinutos, resultado.meetLink);
    window.open(link, '_blank', 'noopener');
  };
  mostrarVista('ag-vista-confirmacion');
}
/* --- Abre la pantalla de Google Calendar con el evento prellenado; la persona
   solo hace clic en Guardar. En el teléfono, si tiene la app de Calendar
   instalada, el sistema la abre directo ahí; si no, abre en el navegador. --- */
function construirLinkGoogleCalendar(inicioMs, duracionMinutos, meetLink) {
  const fmt = (d) => new Date(d).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const fin = inicioMs + duracionMinutos * 60000;
  const detalles = meetLink
    ? `Llamada con el equipo de UNEQ.\n\nÚnete por Google Meet: ${meetLink}`
    : 'Llamada con el equipo de UNEQ.';
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: 'Llamada con Universo UNEQ',
    dates: `${fmt(inicioMs)}/${fmt(fin)}`,
    details: detalles
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}


els['ag-cal-prev'].addEventListener('click', () => { mesVisible.setMonth(mesVisible.getMonth() - 1); renderCalendario(); });
els['ag-cal-next'].addEventListener('click', () => { mesVisible.setMonth(mesVisible.getMonth() + 1); renderCalendario(); });

/* --- Modo reagendar / cancelar (?token=) --- */
async function iniciarModoAccion() {
  mostrarVista('ag-vista-cargando');
  try {
    const resultado = await pedirYEsperar('agendamiento/solicitudesAccion', { token: tokenAccion, accion: 'consultar' });
    if (resultado.estado !== 'ok') { mostrarError(resultado.mensaje || 'Este link ya no es válido.'); return; }
    if (resultado.citaEstado !== 'agendada') { mostrarError('Esta cita ya no está activa (fue cancelada o reagendada anteriormente).'); return; }

    els['ag-accion-fecha'].textContent = new Date(resultado.inicioMs).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: ZONA_VIEWER });
    els['ag-accion-hora'].textContent = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: ZONA_VIEWER }).format(new Date(resultado.inicioMs)) + ' hrs';
    els['ag-btn-ir-reagendar'].disabled = !!resultado.reagendoUsado;
    if (resultado.reagendoUsado) els['ag-btn-ir-reagendar'].textContent = 'Ya usaste tu opción de reagendar';
    mostrarVista('ag-vista-accion');

    els['ag-btn-ir-reagendar'].onclick = async () => {
      if (resultado.reagendoUsado) return;
      modoReagendar = true;
      await iniciarCalendario();
    };
    els['ag-btn-cancelar-cita'].onclick = async () => {
      if (!confirm('¿Seguro que quieres cancelar tu llamada con UNEQ?')) return;
      mostrarVista('ag-vista-cargando');
      const r = await pedirYEsperar('agendamiento/solicitudesAccion', { token: tokenAccion, accion: 'cancelar' });
      mostrarResultadoAccion(r.estado === 'ok', r.mensaje || 'Tu cita fue cancelada.');
    };
  } catch (err) {
    mostrarError('No pudimos cargar tu cita. Intenta de nuevo en un momento.');
  }
}
function mostrarResultadoAccion(ok, texto) {
  els['ag-resultado-icono'].textContent = ok ? '✓' : '✕';
  els['ag-resultado-icono'].style.background = ok ? 'var(--color-accent-soft)' : 'var(--color-danger-soft)';
  els['ag-resultado-icono'].style.color = ok ? 'var(--color-accent)' : 'var(--color-danger)';
  els['ag-resultado-titulo'].textContent = ok ? '¡Listo!' : 'No pudimos hacerlo';
  els['ag-resultado-texto'].textContent = texto;
  if (!ok) {
    els['ag-resultado-whatsapp'].classList.remove('hidden');
    els['ag-resultado-whatsapp'].href = `https://wa.me/${configGlobal.general.whatsappDudasNumero || ''}`;
  }
  mostrarVista('ag-vista-resultado');
  registrarPaso(ok ? 'cancelada' : 'error-cancelacion', 0);
}

/* --- Arranque --- */
(async function init() {
  if (tokenAccion) { await iniciarModoAccion(); return; }
  await iniciarCalendario();
})();
