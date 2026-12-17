/* ============================================================
   notificaciones-equipo.js — campanita de mentores y copilotos.
   Usa la misma campanita del alumno (notificaciones.js), pero con
   pendientes: se calculan al momento, no se guarda nada, y cada
   uno desaparece cuando se resuelve.
   - Mentor: respuestas del BOX por revisar, preguntas para sus
     sesiones, y sesiones pasadas sin asistencia o sin resumen.
   - Copiloto de cabecera: lo mismo de sus sesiones grupales.
   El BOX BEGIN de respuesta manual está desactivado: no se avisa.
   ============================================================ */

import { db, auth } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { ref, get } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getCurrentRole } from './main.js';
import { pendientesMentor, pendientesCopiloto, sinVer } from './pendientes-equipo.js';

const ROLES = ['mentor', 'coach'];
const SEGUNDOS_ENTRE_REVISIONES = 60;

const btnCampana = document.getElementById('notif-btn-campana');
const badgeEl = document.getElementById('notif-badge');
const listaEl = document.getElementById('notif-lista');
let ultimaRevision = 0;
let turno = 0;          // descarta respuestas que llegan después de cambiar de rol
let campanaPropia = false;

const valor = async (ruta) => {
  const snap = await get(ref(db, ruta));
  return snap.exists() ? snap.val() : {};
};
const hoyEnChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

async function leerPendientes(rol, uid) {
  if (rol === 'mentor') {
    const [box, preguntas, sesiones, asistencia] = await Promise.all(
      [`box/${uid}`, `preguntasVivo/${uid}`, `mentorias/${uid}`, `asistenciaVivo/mentorias/${uid}`].map(valor));
    return pendientesMentor({ box, preguntas, sesiones, asistencia }, hoyEnChile());
  }
  const perfil = await valor(`usuarios/${uid}`);
  if (perfil.coachCabeceraBegin !== true) return [];
  const [preguntas, sesiones, asistencia] = await Promise.all(
    [`preguntasVivoBegin/${uid}`, `sesionesBegin/${uid}`, `asistenciaVivo/sesionesBegin/${uid}`].map(valor));
  return pendientesCopiloto({ preguntas, sesiones, asistencia }, hoyEnChile());
}

// Lo que ya se abrió desde la campanita se recuerda en este dispositivo.
const claveVistos = () => `uneq.campanaEquipo.${auth.currentUser ? auth.currentUser.uid : ''}`;
function leerVistos() {
  try { return new Set(JSON.parse(localStorage.getItem(claveVistos()) || '[]')); } catch (err) { return new Set(); }
}
function guardarVistos(ids) {
  try {
    localStorage.setItem(claveVistos(), JSON.stringify([...new Set([...leerVistos(), ...ids])].slice(-1000)));
  } catch (err) { /* sin almacenamiento local: el número reaparece al recargar */ }
}

// Abre la sección del pendiente (con clic en el menú, para que además se recarguen sus datos).
function abrir(seccion, destino) {
  document.querySelector(`.nav-item[data-nav="${seccion}"]`)?.click();
  setTimeout(() => document.getElementById(destino)?.closest('.panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
}

function pintar(pendientes) {
  const vistos = leerVistos();
  const nuevos = pendientes.filter((p) => sinVer(p, vistos)).length;
  badgeEl.textContent = nuevos > 9 ? '9+' : String(nuevos);
  badgeEl.classList.toggle('hidden', nuevos === 0);
  if (!pendientes.length) {
    listaEl.innerHTML = '<p class="notif-vacio">No tienes pendientes. 🎉</p>';
    return;
  }
  listaEl.innerHTML = pendientes.map((p, i) => `
    <button type="button" class="notif-item ${sinVer(p, vistos) ? 'no-leida' : ''}" data-indice="${i}">${escaparHtml(p.texto)}</button>`).join('');
  listaEl.querySelectorAll('.notif-item').forEach((item) => {
    item.addEventListener('click', () => {
      const p = pendientes[Number(item.dataset.indice)];
      document.getElementById('notif-btn-cerrar')?.click();
      guardarVistos(p.ids);
      pintar(pendientes);
      abrir(p.seccion, p.destino);
    });
  });
}

export async function actualizarCampanaEquipo() {
  const rol = getCurrentRole();
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  const miTurno = ++turno;
  if (!uid || !ROLES.includes(rol)) {
    // La del alumno la maneja notificaciones.js: aquí solo se retira la del equipo.
    if (campanaPropia && rol !== 'alumno') {
      btnCampana?.classList.add('hidden');
      listaEl.innerHTML = '';
    }
    campanaPropia = false;
    return;
  }
  campanaPropia = true;
  ultimaRevision = Date.now();
  btnCampana?.classList.remove('hidden');
  try {
    const pendientes = await leerPendientes(rol, uid);
    if (miTurno === turno && getCurrentRole() === rol) pintar(pendientes);
  } catch (err) {
    console.error('No se pudieron calcular los pendientes de la campanita:', err);
  }
}

const refrescarSiToca = () => {
  if (campanaPropia && ROLES.includes(getCurrentRole()) && Date.now() - ultimaRevision > SEGUNDOS_ENTRE_REVISIONES * 1000) actualizarCampanaEquipo();
};
btnCampana?.addEventListener('click', refrescarSiToca);
document.addEventListener('uneq:seccion', refrescarSiToca);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refrescarSiToca(); });
