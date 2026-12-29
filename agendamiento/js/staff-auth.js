/* ============================================================
   staff-auth.js — acceso de las vistas Closer y Director Comercial, que
   viven dentro de la app (app.somosuneq.com; js/auth.js las carga desde
   agendamiento/vista-*.html). No tienen pantalla de ingreso propia: el
   login es uno solo para todo el equipo (index.html). Si no hay sesión,
   o la cuenta no tiene este rol, se manda a esa pantalla, que lleva
   a cada persona a su vista (y deja elegir cuando tiene varios roles).
   El rol vive en agendamiento/staff/{uid}; si la cuenta además tiene
   perfil en la app principal (director, copiloto, mentor…), el
   selector "Viendo como" del menú permite pasar de una vista a otra
   sin volver a escribir la contraseña.
   ============================================================ */

import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";
import { ref, get } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { NOMBRES_ROL, rolesDePerfil, leerStaffAgendamiento, rolesElegibles, guardarRolElegido, irAVistaDeRol, leerEsDelEquipoDeTareas } from '../../js/roles-cuenta.js';

const IR_AL_LOGIN = '/';

export function iniciarSesionStaff(rolEsperado, onListo) {
  const shell = document.getElementById('adm-shell');

  onAuthStateChanged(auth, async (usuario) => {
    if (!usuario) { window.location.replace(IR_AL_LOGIN); return; }
    // Etiqueta de rol que pone el servidor (la usan las reglas de Storage): si falta, se renueva el acceso una vez.
    try { const t = await usuario.getIdTokenResult(); if (!t.claims.equipo && !t.claims.alumno) await usuario.getIdToken(true); } catch (err) { console.error('No se pudo renovar la sesión:', err); }
    const [datos, perfilSnap] = await Promise.all([
      leerStaffAgendamiento(db, usuario.uid),
      get(ref(db, `usuarios/${usuario.uid}`)).catch(() => null)
    ]);
    if (!datos || datos.rol !== rolEsperado) {
      // No tiene este rol: la pantalla de ingreso lo lleva a la vista que sí le corresponde.
      window.location.replace(IR_AL_LOGIN);
      return;
    }
    guardarRolElegido(rolEsperado);
    shell.classList.remove('hidden');
    const nombreEl = document.querySelector('.adm-sidebar-footer strong');
    if (nombreEl) nombreEl.textContent = datos.nombre;
    const perfil = perfilSnap && perfilSnap.exists() ? perfilSnap.val() : null;
    const rolesApp = rolesDePerfil(perfil);
    const conTareas = await leerEsDelEquipoDeTareas(db, usuario.email);
    if (conTareas && !rolesApp.includes('colaborador')) rolesApp.push('colaborador');
    agregarAccionesSesion(rolesElegibles(rolesApp, datos), rolEsperado);
    if (conTareas) agregarPestanaTareas();
    onListo(usuario.uid, datos);
  });
}

// Pestaña "Cambiar de rol" en el menú (solo si la cuenta tiene más de un rol). Se arma acá y no en el HTML
// porque los módulos de cada vista ya registraron sus propios clics de menú; por eso esta pestaña lleva el suyo.
function agregarPestanaCambiarRol(roles, rolActual) {
  const nav = document.querySelector('.adm-nav');
  const contenido = document.querySelector('.adm-content');
  if (!nav || !contenido || document.getElementById('sec-cambiar-rol')) return;

  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'adm-nav-item';
  boton.dataset.seccion = 'cambiar-rol';
  boton.textContent = '🔀 Cambiar de rol';
  nav.appendChild(boton);

  const seccion = document.createElement('section');
  seccion.className = 'adm-seccion';
  seccion.id = 'sec-cambiar-rol';
  const titulo = document.createElement('h1');
  titulo.textContent = 'Cambiar de rol';
  const sub = document.createElement('p');
  sub.className = 'ag-sub';
  sub.textContent = 'Tu cuenta tiene más de un rol. Elige con cuál quieres trabajar; no hace falta volver a ingresar.';
  const lista = document.createElement('div');
  lista.style.cssText = 'display:flex; flex-direction:column; gap:10px; max-width:320px; margin-top:16px;';
  roles.forEach(r => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = r === rolActual ? 'ag-btn ag-btn--ghost' : 'ag-btn ag-btn--primario';
    b.textContent = (NOMBRES_ROL[r] || r) + (r === rolActual ? ' (estás aquí)' : '');
    b.disabled = r === rolActual;
    if (r !== rolActual) b.addEventListener('click', () => irAVistaDeRol(r));
    lista.appendChild(b);
  });
  seccion.append(titulo, sub, lista);
  contenido.appendChild(seccion);

  boton.addEventListener('click', () => {
    document.querySelectorAll('.adm-nav-item').forEach(b => b.classList.remove('is-active'));
    boton.classList.add('is-active');
    document.querySelectorAll('.adm-seccion').forEach(s => s.classList.remove('is-activa'));
    seccion.classList.add('is-activa');
    const lateral = document.getElementById('adm-sidebar');
    const fondo = document.getElementById('sidebar-backdrop');
    if (lateral) lateral.classList.remove('is-abierta');
    if (fondo) fondo.classList.remove('is-visible');
  });
}

// Menú "Tareas": abre el checklist propio (vive en la app principal).
function agregarPestanaTareas() {
  const nav = document.querySelector('.adm-nav');
  if (!nav || nav.querySelector('[data-seccion="tareas"]')) return;
  const boton = document.createElement('button');
  boton.type = 'button';
  boton.className = 'adm-nav-item';
  boton.dataset.seccion = 'tareas';
  boton.textContent = '✅ Tareas';
  boton.addEventListener('click', () => irAVistaDeRol('colaborador'));
  nav.appendChild(boton);
}

// Pie del menú: cerrar sesión.
function agregarAccionesSesion(roles, rolActual) {
  const pie = document.querySelector('.adm-sidebar-footer');
  if (!pie || pie.querySelector('.adm-acciones-sesion')) return;
  const acciones = document.createElement('div');
  acciones.className = 'adm-acciones-sesion';
  acciones.style.cssText = 'margin-top:10px; display:flex; flex-direction:column; gap:6px;';

  if (roles.length > 1) agregarPestanaCambiarRol(roles, rolActual);

  const salir = document.createElement('a');
  salir.href = '#';
  salir.textContent = 'Cerrar sesión';
  salir.style.cssText = 'color:rgba(255,255,255,0.7); text-decoration:underline;';
  salir.addEventListener('click', (ev) => { ev.preventDefault(); signOut(auth); });
  acciones.appendChild(salir);
  pie.appendChild(acciones);
}
