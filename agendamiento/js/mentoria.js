/* ============================================================
   mentoria.js — página pública (sin login) para que los alumnos agenden
   su mentoría personalizada con Maca y Felipe. Lee los horarios libres
   de mentoriasPersonalizadas/cuposPublicos (los arma el servidor con la
   disponibilidad y los calendarios de Google) y, para reservar, escribe
   una "solicitud" y espera el resultado que deja la Cloud Function (el
   proyecto no puede tener funciones HTTPS públicas nuevas).
   ============================================================ */

import { db } from './firebase-config.js';
import { ref, get, push, set, onValue, off } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const ZONA_VIEWER = Intl.DateTimeFormat().resolvedOptions().timeZone;
const VISTAS = ['mp-vista-cargando', 'mp-vista-cerrada', 'mp-vista-calendario', 'mp-vista-datos', 'mp-vista-confirmacion', 'mp-vista-error'];
const $ = (id) => document.getElementById(id);

let cupos = null;        // { dias: { 'YYYY-MM-DD': [ms, ...] }, titulo, descripcion, duracionMinutos }
let diaElegido = null, horarioElegido = null, mesVisible = new Date();

function mostrarVista(id) {
  VISTAS.forEach(v => $(v).classList.toggle('hidden', v !== id));
  const activo = { 'mp-vista-calendario': 0, 'mp-vista-datos': 1, 'mp-vista-confirmacion': 2 }[id];
  document.querySelectorAll('.ag-paso').forEach((el, idx) => {
    el.classList.toggle('is-hecho', activo !== undefined && idx < activo);
    el.classList.toggle('is-activo', idx === activo);
  });
}
function mostrarError(texto) { $('mp-vista-error').textContent = texto; mostrarVista('mp-vista-error'); }

function pedirYEsperar(nodo, datos, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const solicitudRef = push(ref(db, nodo));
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

/* --- Calendario --- */
function claveFecha(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
// Horarios de un día (en la hora del alumno): el servidor guarda los días según Chile, así que se juntan los de
// todas las fechas guardadas y se reparten por el día local de cada horario.
function horariosPorDiaLocal() {
  const porDia = {};
  const limite = Date.now() + 5 * 60000;
  Object.values((cupos && cupos.dias) || {}).forEach(lista => (lista || []).forEach(ms => {
    if (ms < limite) return;
    const clave = claveFecha(new Date(ms));
    (porDia[clave] = porDia[clave] || []).push(ms);
  }));
  Object.values(porDia).forEach(l => l.sort((a, b) => a - b));
  return porDia;
}

function renderCalendario() {
  const porDia = horariosPorDiaLocal();
  const mesTxt = mesVisible.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' });
  $('ag-cal-mes').textContent = mesTxt.charAt(0).toUpperCase() + mesTxt.slice(1);
  const primerDiaMes = new Date(mesVisible.getFullYear(), mesVisible.getMonth(), 1);
  const diasEnMes = new Date(mesVisible.getFullYear(), mesVisible.getMonth() + 1, 0).getDate();
  const offsetInicio = (primerDiaMes.getDay() + 6) % 7;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);

  let html = '';
  for (let i = 0; i < offsetInicio; i++) html += '<div class="ag-cal-dia ag-vacio"></div>';
  for (let d = 1; d <= diasEnMes; d++) {
    const fecha = new Date(mesVisible.getFullYear(), mesVisible.getMonth(), d);
    const clave = claveFecha(fecha);
    const hay = !!porDia[clave] && fecha >= hoy;
    html += `<button type="button" class="ag-cal-dia ${hay ? 'ag-disponible' : ''} ${diaElegido === clave ? 'ag-seleccionado' : ''}" ${hay ? `data-fecha="${clave}"` : 'disabled'}>${d}</button>`;
  }
  $('ag-cal-grid').innerHTML = html;
  $('ag-cal-prev').disabled = mesVisible <= new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  $('ag-cal-grid').querySelectorAll('[data-fecha]').forEach(btn => {
    btn.addEventListener('click', () => { diaElegido = btn.dataset.fecha; renderCalendario(); renderHorarios(); });
  });
}
function renderHorarios() {
  const horas = horariosPorDiaLocal()[diaElegido] || [];
  $('ag-horarios-fecha').textContent = new Date(diaElegido + 'T00:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  $('ag-horarios-grid').innerHTML = horas.map(ms => {
    const hora = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
    return `<button type="button" class="ag-horario-btn" data-ms="${ms}">${hora}</button>`;
  }).join('');
  $('ag-tz-nota').textContent = `Horarios en tu hora local (${ZONA_VIEWER.replace('_', ' ')}). La mentoría dura ${cupos.duracionMinutos || 60} minutos.`;
  $('ag-horarios-bloque').classList.remove('hidden');
  $('ag-horarios-grid').querySelectorAll('[data-ms]').forEach(btn => {
    btn.addEventListener('click', () => elegirHorario(Number(btn.dataset.ms)));
  });
}
function elegirHorario(ms) {
  horarioElegido = ms;
  const fechaTxt = new Date(ms).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  const horaTxt = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
  $('mp-resumen').textContent = `Tu mentoría: ${fechaTxt}, ${horaTxt} hrs.`;
  mostrarVista('mp-vista-datos');
  window.scrollTo(0, 0);
}

$('ag-cal-prev').addEventListener('click', () => { mesVisible = new Date(mesVisible.getFullYear(), mesVisible.getMonth() - 1, 1); renderCalendario(); });
$('ag-cal-next').addEventListener('click', () => { mesVisible = new Date(mesVisible.getFullYear(), mesVisible.getMonth() + 1, 1); renderCalendario(); });
$('mp-volver').addEventListener('click', async () => { await cargar(); });

/* --- Confirmar --- */
$('mp-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const datos = new FormData($('mp-form'));
  const boton = $('mp-confirmar');
  boton.disabled = true; boton.textContent = 'Confirmando…';
  try {
    const r = await pedirYEsperar('mentoriasPersonalizadas/solicitudes', {
      claveSlot: String(horarioElegido),
      nombre: String(datos.get('nombre') || '').trim(), correo: String(datos.get('correo') || '').trim(),
      telefono: String(datos.get('telefono') || '').trim(), tema: String(datos.get('tema') || '').trim()
    });
    if (r.estado === 'ok') { mostrarConfirmacion(r); return; }
    alert(r.mensaje || 'No se pudo agendar. Intenta de nuevo.');
    if (r.estado === 'sin_cupo') await cargar();
  } catch (err) {
    alert('No se pudo agendar. Intenta de nuevo en un momento.');
  } finally {
    boton.disabled = false; boton.textContent = 'Confirmar mentoría';
  }
});

function mostrarConfirmacion(r) {
  $('mp-conf-fecha').textContent = new Date(r.inicioMs).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('mp-conf-hora').textContent = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(r.inicioMs)) + ' hrs';
  const meet = $('mp-conf-meet');
  if (typeof r.meetLink === 'string' && r.meetLink.startsWith('https://')) { meet.href = r.meetLink; meet.classList.remove('hidden'); }
  const wsp = $('mp-conf-whatsapp');
  if (r.whatsapp) { wsp.href = `https://wa.me/${String(r.whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent('Hola, tengo una duda sobre mi mentoría personalizada.')}`; wsp.classList.remove('hidden'); }
  $('mp-conf-calendario').onclick = () => {
    const fmt = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const fin = r.inicioMs + (r.duracionMinutos || 60) * 60000;
    const params = new URLSearchParams({
      action: 'TEMPLATE', text: r.titulo || 'Mentoría personalizada con UNEQ', dates: `${fmt(r.inicioMs)}/${fmt(fin)}`,
      details: r.meetLink ? `Únete por Google Meet: ${r.meetLink}` : 'Mentoría personalizada con el equipo de UNEQ.'
    });
    window.open('https://calendar.google.com/calendar/render?' + params.toString(), '_blank', 'noopener');
  };
  mostrarVista('mp-vista-confirmacion');
  window.scrollTo(0, 0);
}

/* --- Arranque --- */
async function cargar() {
  mostrarVista('mp-vista-cargando');
  try {
    const [cuposSnap, wspSnap] = await Promise.all([get(ref(db, 'mentoriasPersonalizadas/cuposPublicos')), get(ref(db, 'agendamiento/config/general/whatsappDudasNumero'))]);
    cupos = cuposSnap.exists() ? cuposSnap.val() : null;
    const hayHorarios = cupos && cupos.activo && Object.values(cupos.dias || {}).some(l => (l || []).length);
    if (!hayHorarios) {
      const wsp = $('mp-cerrada-whatsapp');
      if (wspSnap.exists() && wspSnap.val()) { wsp.href = `https://wa.me/${String(wspSnap.val()).replace(/\D/g, '')}`; wsp.classList.remove('hidden'); }
      mostrarVista('mp-vista-cerrada');
      return;
    }
    $('mp-titulo').textContent = cupos.titulo || 'Mentoría personalizada';
    if (cupos.descripcion) $('mp-descripcion').textContent = cupos.descripcion;
    diaElegido = null; $('ag-horarios-bloque').classList.add('hidden');
    renderCalendario();
    mostrarVista('mp-vista-calendario');
  } catch (err) {
    console.error('No se pudo cargar la disponibilidad:', err);
    mostrarError('No pudimos cargar la disponibilidad. Intenta de nuevo en un momento.');
  }
}
cargar();
