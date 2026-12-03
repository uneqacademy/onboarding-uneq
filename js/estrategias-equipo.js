/* ============================================================
   estrategias-equipo.js — "Equipo" del Laboratorio UNEQ: el Director Estratégico agrega a su gente y le asigna
   funciones (una o varias). Estar en el equipo abre el Laboratorio UNEQ (vista «Equipo Estratégico»).
   Si el correo ya tiene cuenta en la app (cualquier rol), no se toca: al entrar puede elegir ese rol.
   Si no tiene, se le crea una cuenta (rol "colaborador").
   Quitar a alguien solo lo desactiva: pierde el acceso y sus tareas quedan en el historial.
   ============================================================ */
import { db, firebaseConfig, app } from './firebase-config.js';
import { solicitarRecuperacion } from './recuperar-clave.js';
import { escaparHtml } from './util-html.js';
import { claveCorreo, correoValido } from './tareas-comun.js';
import { FUNCIONES_EQUIPO } from './roles-cuenta.js';
import { ref, get, set, update, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut as signOutSecundaria } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

const esc = escaparHtml;
const RUTA = 'equipoTareas/miembros';
const funcionesDe = (p) => Object.keys(FUNCIONES_EQUIPO).filter((r) => p && p.roles && p.roles[r]);
let miembros = {};
let editando = null;   // clave de quien se está editando

function generarPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const azar = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(azar, n => chars[n % chars.length]).join('');
}

export async function leerMiembros() {
  miembros = (await get(ref(db, RUTA))).val() || {};
  return miembros;
}

export async function abrirEquipo(cont, aviso = '') {
  cont.innerHTML = '<p class="text-soft">Cargando…</p>';
  try { await leerMiembros(); }
  catch (err) { console.error(err); cont.innerHTML = '<p class="text-soft">No se pudo cargar el equipo.</p>'; return; }
  pintar(cont, aviso);
}

function pintar(cont, aviso) {
  const gente = Object.entries(miembros).sort((a, b) => (a[1].activo === false) - (b[1].activo === false) || String(a[1].nombre).localeCompare(String(b[1].nombre), 'es'));
  const m = editando ? miembros[editando] : null;
  cont.innerHTML = `
    <section class="panel">
      <div class="panel__header"><h3>${m ? 'Editar persona' : 'Agregar a tu equipo'}</h3></div>
      <div class="panel__body">
        <div class="field-grid">
          <div class="field"><label for="eq-nombre">Nombre</label><input id="eq-nombre" maxlength="80" value="${esc(m ? m.nombre : '')}"></div>
          <div class="field"><label for="eq-correo">Correo</label><input id="eq-correo" type="email" maxlength="120" value="${esc(m ? m.correo : '')}"${m ? ' disabled' : ''}></div>
          <div class="field"><label for="eq-cargo">Cargo (opcional)</label><input id="eq-cargo" maxlength="80" value="${esc(m ? m.cargo : '')}" placeholder="Si lo dejas vacío, se usan sus roles"></div>
        </div>
        <fieldset class="eq-roles"><legend>Roles (puede tener más de uno)</legend>
          ${Object.entries(FUNCIONES_EQUIPO).map(([r, n]) => `<label><input type="checkbox" data-funcion="${r}"${funcionesDe(m).includes(r) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}
        </fieldset>
        <p class="est-error hidden" id="eq-error" role="alert"></p>
        <div class="est-acciones">
          <button type="button" class="btn btn--primary" id="eq-guardar">${m ? 'Guardar cambios' : 'Agregar al equipo'}</button>
          ${m ? '<button type="button" class="btn btn--ghost" id="eq-cancelar">Cancelar</button>' : ''}
        </div>
        <div id="eq-aviso" class="tar-aviso${aviso ? '' : ' hidden'}">${aviso}</div>
      </div>
    </section>
    ${gente.length ? gente.map(([k, p]) => `
      <div class="panel"><div class="panel__body est-persona">
        <div><strong>${esc(p.nombre)}</strong> ${(funcionesDe(p).length ? funcionesDe(p).map((r) => FUNCIONES_EQUIPO[r]) : [p.cargo]).map((t) => `<span class="badge">${esc(t)}</span>`).join(' ')}${p.activo === false ? ' <span class="badge">Fuera del equipo</span>' : ''}<br><span class="text-soft">${esc(p.correo)}</span></div>
        <div class="est-acciones">
          <button type="button" class="btn btn--ghost est-mini" data-editar="${esc(k)}">Editar</button>
          <button type="button" class="btn btn--ghost est-mini" data-clave="${esc(p.correo)}">Enviar correo de contraseña</button>
          <button type="button" class="btn btn--ghost est-mini" data-activo="${esc(k)}">${p.activo === false ? 'Reincorporar' : 'Quitar del equipo'}</button>
        </div>
      </div></div>`).join('') : '<p class="text-soft est-vacio">Todavía no has agregado a nadie.</p>'}`;

  cont.querySelector('#eq-guardar').addEventListener('click', (ev) => guardar(cont, ev.currentTarget));
  cont.querySelector('#eq-cancelar')?.addEventListener('click', () => { editando = null; pintar(cont, ''); });
  cont.querySelectorAll('[data-editar]').forEach(b => b.addEventListener('click', () => { editando = b.dataset.editar; pintar(cont, ''); window.scrollTo(0, 0); }));
  cont.querySelectorAll('[data-clave]').forEach(b => b.addEventListener('click', async () => {
    try { await solicitarRecuperacion(app, b.dataset.clave); alert(`Listo: se envió a ${b.dataset.clave} un correo para elegir su contraseña.`); }
    catch (err) { alert('No se pudo enviar el correo.'); }
  }));
  cont.querySelectorAll('[data-activo]').forEach(b => b.addEventListener('click', async () => {
    const p = miembros[b.dataset.activo];
    const sacar = p.activo !== false;
    if (sacar && !confirm(`¿Quitar a ${p.nombre} del equipo? Perderá el acceso al Laboratorio UNEQ y a sus tareas; tú podrás reasignarlas en Seguimiento.`)) return;
    try { await update(ref(db, `${RUTA}/${b.dataset.activo}`), { activo: !sacar }); abrirEquipo(cont); }
    catch (err) { console.error(err); alert('No se pudo cambiar. Intenta de nuevo.'); }
  }));
}

async function guardar(cont, btn) {
  const errorEl = cont.querySelector('#eq-error');
  const fallo = (t) => { errorEl.textContent = t; errorEl.classList.remove('hidden'); };
  errorEl.classList.add('hidden');
  const nombre = cont.querySelector('#eq-nombre').value.trim();
  const correo = cont.querySelector('#eq-correo').value.trim().toLowerCase();
  const roles = Object.fromEntries([...cont.querySelectorAll('[data-funcion]:checked')].map((c) => [c.dataset.funcion, true]));
  const cargo = cont.querySelector('#eq-cargo').value.trim() || Object.keys(roles).map((r) => FUNCIONES_EQUIPO[r]).join(', ').slice(0, 80);
  if (!nombre || !correoValido(correo)) return fallo('Completa el nombre y un correo válido.');
  if (!Object.keys(roles).length) return fallo('Marca al menos un rol.');
  const clave = editando || claveCorreo(correo);
  if (!editando && miembros[clave] && miembros[clave].activo !== false) return fallo('Ese correo ya está en tu equipo.');
  btn.disabled = true;
  try {
    const previo = miembros[clave] || {};
    await set(ref(db, `${RUTA}/${clave}`), { nombre, correo, cargo, roles, activo: editando ? previo.activo !== false : true, creadoEn: previo.creadoEn || serverTimestamp() });
    if (editando) { editando = null; await abrirEquipo(cont, 'Cambios guardados.'); return; }
    await abrirEquipo(cont, await asegurarCuenta(nombre, correo));
  } catch (err) {
    console.error('No se pudo guardar en el equipo:', err);
    btn.disabled = false;
    fallo('No se pudo guardar. Intenta de nuevo.');
  }
}

// Crea la cuenta solo si el correo no tiene una. Devuelve el aviso a mostrar (ya escapado).
async function asegurarCuenta(nombre, correo) {
  const password = generarPassword();
  let secundaria = null;
  try {
    secundaria = initializeApp(firebaseConfig, 'crear-colaborador-' + Date.now());
    const authSec = getAuth(secundaria);
    const cred = await createUserWithEmailAndPassword(authSec, correo, password);
    await signOutSecundaria(authSec);
    await set(ref(db, `usuarios/${cred.user.uid}`), { nombre, email: correo, roles: { colaborador: true }, activo: true });
    return `Agregado. Se creó su cuenta; compártele estos datos (la contraseña no se vuelve a mostrar):<br><strong>Entrar en:</strong> app.somosuneq.com<br><strong>Correo:</strong> ${esc(correo)}<br><strong>Contraseña:</strong> <code>${esc(password)}</code>`;
  } catch (err) {
    if (err.code === 'auth/email-already-in-use') return `Agregado. <strong>${esc(correo)}</strong> ya tiene cuenta en la app: al volver a entrar, con su misma contraseña, podrá elegir <strong>Equipo Estratégico</strong>.`;
    console.error('No se pudo crear la cuenta:', err);
    return `Quedó en tu equipo, pero no se pudo crear su cuenta de acceso. Quítalo del equipo y agrégalo de nuevo.`;
  } finally { if (secundaria) await deleteApp(secundaria); }
}
