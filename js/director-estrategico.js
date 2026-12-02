/* ============================================================
   director-estrategico.js — cuentas de Director Estratégico (solo las gestiona el Director, en Configuración).
   Rol "directorEstrategico" en usuarios/{uid}/roles: solo accede a la sección Estrategias (estrategias.js).
   Si el correo ya tiene cuenta del equipo (también Closer o Director Comercial), se le suma el rol a la
   misma cuenta y al entrar elige con cuál (roles-cuenta.js).
   ============================================================ */
import { db, firebaseConfig, app } from './firebase-config.js';
import { solicitarRecuperacion } from './recuperar-clave.js';
import { escaparHtml } from './util-html.js';
import { getCurrentRole, esSubdirectora } from './main.js';
import { NOMBRES_ROL, rolesDePerfil } from './roles-cuenta.js';
import { ref, get, set, update } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut as signOutSecundaria } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

const ROL = 'directorEstrategico';
const normal = (correo) => String(correo || '').trim().toLowerCase();

function generarPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const azar = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(azar, n => chars[n % chars.length]).join('');
}

async function leerCuentas() {
  const [u, s] = await Promise.all([get(ref(db, 'usuarios')), get(ref(db, 'agendamiento/staff'))]);
  return { usuarios: u.val() || {}, staff: s.val() || {} };
}

async function pintar() {
  const cont = document.getElementById('panel-director-estrategico');
  if (!cont) return;
  if (getCurrentRole() !== 'director' || esSubdirectora()) { cont.classList.add('hidden'); return; }
  cont.classList.remove('hidden');

  let cuentas = { usuarios: {}, staff: {} };
  try { cuentas = await leerCuentas(); } catch (err) { console.error('No se pudieron leer las cuentas:', err); }
  const lista = Object.entries(cuentas.usuarios).filter(([, u]) => u && u.roles && u.roles[ROL] === true);
  const otrosRoles = (uid, u) => [
    ...rolesDePerfil(u).filter(r => r !== ROL),
    ...(cuentas.staff[uid] ? [cuentas.staff[uid].rol] : [])
  ];

  cont.innerHTML = `
    <div class="panel__header"><h3>Director Estratégico</h3></div>
    <div class="panel__body">
      <p class="text-soft" style="margin:0 0 12px; font-size:13px;">Solo accede a <strong>Estrategias</strong> (configuración de estrategias y tareas). Si el correo ya tiene una cuenta del equipo, se le agrega el rol y al entrar puede elegir con cuál.</p>
      <div>
        ${lista.length ? lista.map(([uid, u]) => `
          <div class="flex-between" style="padding:8px 0; border-bottom:1px solid #EEF0F4; gap:8px; flex-wrap:wrap;">
            <div><strong>${escaparHtml(u.nombre || '—')}</strong> <span class="text-soft">· ${escaparHtml(u.email || '')}</span>
              ${otrosRoles(uid, u).map(r => `<span class="badge" style="margin-left:6px;">${escaparHtml(NOMBRES_ROL[r] || r)}</span>`).join('')}
              ${u.activo === false ? '<span class="badge" style="margin-left:6px;">Desactivada</span>' : ''}</div>
            <div style="display:flex; gap:6px;">
              <button class="btn btn--ghost direst-reset" data-email="${escaparHtml(u.email || '')}" style="font-size:12px; padding:4px 10px;">Enviar correo de contraseña</button>
              <button class="btn btn--ghost direst-quitar" data-uid="${escaparHtml(uid)}" style="font-size:12px; padding:4px 10px;">Quitar rol</button>
            </div>
          </div>`).join('') : '<p class="text-soft" style="margin:0 0 12px;">Todavía no hay un Director Estratégico.</p>'}
      </div>
      <div class="field-grid" style="margin-top:14px;">
        <div class="field"><label>Nombre</label><input id="direst-nombre" placeholder="Nombre y apellido"></div>
        <div class="field"><label>Correo</label><input id="direst-email" type="email" placeholder="correo@ejemplo.com"></div>
      </div>
      <p id="direst-error" class="hidden" style="color:#C0392B; font-size:13px; margin:6px 0;"></p>
      <button class="btn btn--primary" id="direst-crear">Agregar Director Estratégico</button>
      <div id="direst-creada" class="hidden" style="margin-top:12px; padding:12px; background:#F7F8FA; border-radius:10px; font-size:13px;"></div>
    </div>`;

  cont.querySelectorAll('.direst-reset').forEach(b => b.addEventListener('click', async () => {
    try { await solicitarRecuperacion(app, b.dataset.email); alert(`Listo: se envió a ${b.dataset.email} un correo para elegir su contraseña.`); }
    catch (err) { alert('No se pudo enviar el correo. Revisa que el correo esté bien escrito.'); }
  }));
  cont.querySelectorAll('.direst-quitar').forEach(b => b.addEventListener('click', async () => {
    const uid = b.dataset.uid;
    const u = cuentas.usuarios[uid] || {};
    const otros = otrosRoles(uid, u);
    const aviso = otros.length
      ? `¿Quitarle el rol de Director Estratégico a ${u.nombre || u.email}? Conserva sus otros roles.`
      : `¿Quitarle el rol de Director Estratégico a ${u.nombre || u.email}? No tiene otros roles, así que su cuenta quedará desactivada.`;
    if (!confirm(aviso)) return;
    const cambios = { [`usuarios/${uid}/roles/${ROL}`]: null };
    // Con otro rol (también Closer o Director Comercial) la cuenta sigue activa.
    if (!otros.length) cambios[`usuarios/${uid}/activo`] = false;
    try { await update(ref(db), cambios); }
    catch (err) { console.error(err); alert('No se pudo quitar el rol. Intenta de nuevo.'); }
    pintar();
  }));
  cont.querySelector('#direst-crear').addEventListener('click', crear);
}

function avisar(texto) {
  const caja = document.getElementById('direst-creada');
  caja.textContent = texto;
  caja.classList.remove('hidden');
}

async function crear(ev) {
  const btn = ev.currentTarget;
  const errorEl = document.getElementById('direst-error');
  errorEl.classList.add('hidden');
  const nombre = document.getElementById('direst-nombre').value.trim();
  const email = document.getElementById('direst-email').value.trim();
  if (!nombre || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errorEl.textContent = 'Completa el nombre y un correo válido.'; errorEl.classList.remove('hidden'); return;
  }
  btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    const { usuarios, staff } = await leerCuentas();
    const existente = Object.entries(usuarios).find(([, u]) => u && normal(u.email) === normal(email));
    if (existente) {
      const [uid, datos] = existente;
      const roles = { ...(datos.roles || (datos.rol ? { [datos.rol]: true } : {})), [ROL]: true };
      await update(ref(db, `usuarios/${uid}`), { roles, rol: null, activo: true });
      await pintar();
      avisar(`${datos.nombre || email} ya tenía una cuenta: se le agregó el rol a la misma cuenta, sin contraseña nueva.`);
      return;
    }
    // Cuenta que hoy solo es Closer o Director Comercial: se usa la misma.
    const deAgenda = Object.entries(staff).find(([, s]) => s && normal(s.correo || s.email) === normal(email));
    if (deAgenda) {
      const [uid, datos] = deAgenda;
      await set(ref(db, `usuarios/${uid}`), { nombre: datos.nombre || nombre, email, roles: { [ROL]: true }, activo: true });
      await pintar();
      avisar(`${datos.nombre || email} ya tenía una cuenta de ${NOMBRES_ROL[datos.rol] || 'agendamiento'}: se le agregó el rol, sin contraseña nueva.`);
      return;
    }
    const password = generarPassword();
    let secundaria = null;
    try {
      secundaria = initializeApp(firebaseConfig, 'crear-direst-' + Date.now());
      const authSec = getAuth(secundaria);
      const cred = await createUserWithEmailAndPassword(authSec, email, password);
      await signOutSecundaria(authSec);
      await set(ref(db, `usuarios/${cred.user.uid}`), { nombre, email, roles: { [ROL]: true }, activo: true });
    } finally { if (secundaria) await deleteApp(secundaria); }
    await pintar();
    const caja = document.getElementById('direst-creada');
    caja.innerHTML = `Cuenta creada. Compártele estos datos (la contraseña no se vuelve a mostrar):<br><strong>Correo:</strong> ${escaparHtml(email)}<br><strong>Contraseña:</strong> <code>${escaparHtml(password)}</code>`;
    caja.classList.remove('hidden');
  } catch (err) {
    console.error('No se pudo agregar el Director Estratégico:', err);
    errorEl.textContent = err.code === 'auth/email-already-in-use' ? 'Ese correo ya tiene una cuenta que no es del equipo (por ejemplo, de alumno). Usa otro correo.' : 'No se pudo guardar. Intenta de nuevo.';
    errorEl.classList.remove('hidden');
    btn.disabled = false; btn.textContent = 'Agregar Director Estratégico';
  }
}

document.querySelector('.nav-item[data-nav="configuracion"]')?.addEventListener('click', pintar);
