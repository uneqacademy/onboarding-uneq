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
import { NOMBRES_ROL, rolesDePerfil, leerStaffAgendamiento, rolesElegibles, guardarRolElegido, irAVistaDeRol } from '../../js/roles-cuenta.js';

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
    agregarAccionesSesion(rolesElegibles(rolesDePerfil(perfil), datos), rolEsperado);
    onListo(usuario.uid, datos);
  });
}

// Pie del menú: selector de rol (si la cuenta tiene más de uno) y cerrar sesión.
function agregarAccionesSesion(roles, rolActual) {
  const pie = document.querySelector('.adm-sidebar-footer');
  if (!pie || pie.querySelector('.adm-acciones-sesion')) return;
  const acciones = document.createElement('div');
  acciones.className = 'adm-acciones-sesion';
  acciones.style.cssText = 'margin-top:10px; display:flex; flex-direction:column; gap:6px;';

  if (roles.length > 1) {
    const etiqueta = document.createElement('label');
    etiqueta.textContent = 'Viendo como';
    etiqueta.style.cssText = 'font-size:11px; color:rgba(255,255,255,0.45);';
    const selector = document.createElement('select');
    selector.style.cssText = 'width:100%; background:transparent; color:#fff; border:1px solid rgba(255,255,255,0.25); border-radius:6px; padding:6px;';
    roles.forEach(r => {
      const op = document.createElement('option');
      op.value = r;
      op.textContent = NOMBRES_ROL[r] || r;
      op.style.cssText = 'color:#1B2A4A; background:#fff;';
      if (r === rolActual) op.selected = true;
      selector.appendChild(op);
    });
    selector.addEventListener('change', () => { if (selector.value !== rolActual) irAVistaDeRol(selector.value); });
    acciones.appendChild(etiqueta);
    acciones.appendChild(selector);
  }

  const salir = document.createElement('a');
  salir.href = '#';
  salir.textContent = 'Cerrar sesión';
  salir.style.cssText = 'color:rgba(255,255,255,0.7); text-decoration:underline;';
  salir.addEventListener('click', (ev) => { ev.preventDefault(); signOut(auth); });
  acciones.appendChild(salir);
  pie.appendChild(acciones);
}
