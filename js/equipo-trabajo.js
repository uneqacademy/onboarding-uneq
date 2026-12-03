/* ============================================================
   equipo-trabajo.js — "Equipo de Trabajo": cada dirección asigna los roles que dependen de ella.
   · Director General → Gerente de Finanzas, Director Académico, Director Comercial y Director Estratégico.
   · Director Académico → Copiloto, Mentor y Sub-directora.
   · Gerente de Finanzas → Asistente de Finanzas y Contador.
   (Setters y Closers: panel del Director Comercial. Equipo estratégico: Laboratorio UNEQ › Equipo.)
   El Director Comercial vive en agendamiento/staff: su alta la hace la función agendamientoAltaStaff.
   ============================================================ */
import { db, app, auth } from './firebase-config.js';
import { solicitarRecuperacion } from './recuperar-clave.js';
import { escaparHtml } from './util-html.js';
import { getCurrentRole, esSubdirectora } from './main.js';
import { ASIGNA, NOMBRES_ROL } from './roles-cuenta.js';
import { asignarRoles, quitarRol, leerCuentas, rolesDe, correoOk } from './cuentas-equipo.js';
import { ref, set, update, push, onValue } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const esc = escaparHtml;
const DC = 'directorComercial';
const NOTA = {
  directorGeneral: 'Aquí asignas las direcciones. Cada director agrega después a las personas que dependen de él.',
  director: 'Aquí asignas los roles de la dirección académica.',
  gerenteFinanzas: 'Aquí asignas los roles del área de finanzas.'
};

const caja = () => document.getElementById('view-equipo-trabajo');
const puede = () => { const r = getCurrentRole(); return (r === 'director' && esSubdirectora()) ? [] : (ASIGNA[r] || []); };

// Roles de una cuenta, sumando el de agendamiento si lo tiene activo.
function personas({ usuarios, staff }) {
  const lista = new Map();
  Object.entries(usuarios).forEach(([uid, u]) => {
    if (u) lista.set(uid, { uid, nombre: u.nombre || '', email: u.email || '', activo: u.activo !== false, usuario: u, roles: rolesDe(u) });
  });
  Object.entries(staff).forEach(([uid, s]) => {
    if (!s || s.activo === false) return;
    const p = lista.get(uid) || { uid, nombre: s.nombre || '', email: s.correo || '', activo: true, usuario: null, roles: [] };
    p.roles = [...p.roles, s.rol];
    p.activo = true;
    lista.set(uid, p);
  });
  return [...lista.values()];
}

async function abrir(avisoHtml = '') {
  const cont = caja();
  const asignables = puede();
  if (!cont || !asignables.length) return;
  if (!cont.innerHTML) cont.innerHTML = '<p class="text-soft">Cargando…</p>';
  let cuentas;
  try { cuentas = await leerCuentas(db); }
  catch (err) { console.error('Equipo de Trabajo:', err); cont.innerHTML = '<p class="text-soft">No se pudo cargar el equipo.</p>'; return; }
  const gente = personas(cuentas)
    .filter(p => p.activo && p.roles.some(r => asignables.includes(r)))
    .sort((a, b) => String(a.nombre || a.email).localeCompare(String(b.nombre || b.email), 'es'));
  cont.innerHTML = `
    <p class="text-soft mb-16">${esc(NOTA[getCurrentRole()] || '')} Si un correo ya tiene cuenta, se le suma el rol y al entrar elige con cuál.</p>
    <section class="panel mb-24">
      <div class="panel__header"><h3>Asignar un rol</h3></div>
      <div class="panel__body">
        <div class="field-grid">
          <div class="field"><label for="et-nombre">Nombre</label><input id="et-nombre" maxlength="80" placeholder="Nombre y apellido"></div>
          <div class="field"><label for="et-email">Correo</label><input id="et-email" type="email" maxlength="120" placeholder="correo@ejemplo.com"></div>
        </div>
        <fieldset class="eq-roles"><legend>Roles</legend>
          ${asignables.map(r => `<label><input type="checkbox" data-asignar="${r}"> ${esc(NOMBRES_ROL[r] || r)}</label>`).join('')}
        </fieldset>
        <p id="et-error" class="est-error hidden" role="alert"></p>
        <button type="button" class="btn btn--primary" id="et-guardar">Asignar</button>
        <div id="et-aviso" class="tar-aviso${avisoHtml ? '' : ' hidden'}">${avisoHtml}</div>
      </div>
    </section>
    <section class="panel">
      <div class="panel__header"><h3>Equipo</h3></div>
      <div class="panel__body">
        ${gente.length ? gente.map(p => `
          <div class="et-persona">
            <div><strong>${esc(p.nombre || '—')}</strong> <span class="text-soft">· ${esc(p.email)}</span><br>
              ${p.roles.map(r => `<span class="badge et-rol">${esc(NOMBRES_ROL[r] || r)}${asignables.includes(r) ? `<button type="button" data-quitar="${esc(p.uid)}" data-rol="${esc(r)}" title="Quitar este rol" aria-label="Quitar ${esc(NOMBRES_ROL[r] || r)}">×</button>` : ''}</span>`).join('')}
            </div>
            <div class="et-acciones"><button type="button" class="btn btn--ghost est-mini" data-clave="${esc(p.email)}">Enviar correo de contraseña</button></div>
          </div>`).join('') : '<p class="text-soft">Todavía no hay nadie con estos roles.</p>'}
      </div>
    </section>`;

  cont.querySelector('#et-guardar').addEventListener('click', (ev) => guardar(ev.currentTarget, cuentas));
  cont.querySelectorAll('[data-clave]').forEach(b => b.addEventListener('click', async () => {
    try { await solicitarRecuperacion(app, b.dataset.clave); alert(`Listo: se envió a ${b.dataset.clave} un correo para elegir su contraseña.`); }
    catch (err) { alert('No se pudo enviar el correo.'); }
  }));
  cont.querySelectorAll('[data-quitar]').forEach(b => b.addEventListener('click', async () => {
    const { quitar: uid, rol } = b.dataset;
    const p = personas(cuentas).find(x => x.uid === uid);
    if (!confirm(`¿Quitarle el rol de ${NOMBRES_ROL[rol] || rol} a ${p.nombre || p.email}? Si no tiene otros roles, ya no podrá entrar.`)) return;
    b.disabled = true;
    try {
      if (rol === DC) await update(ref(db, `agendamiento/staff/${uid}`), { activo: false });
      else await quitarRol({ db, uid, usuario: p.usuario, rol, staff: cuentas.staff });
      await abrir();
    } catch (err) { console.error(err); b.disabled = false; alert('No se pudo quitar el rol. Intenta de nuevo.'); }
  }));
}

// El Director Comercial se crea con la misma solicitud que usa la agenda (la función crea el acceso y le escribe).
async function altaDirectorComercial(nombre, email) {
  const solicitud = push(ref(db, 'agendamiento/solicitudesCloser'));
  await set(solicitud, { nombre, correo: email, rol: DC, createdAt: Date.now() });
  await new Promise((resolve, reject) => {
    let dejar = () => {};
    const limite = setTimeout(() => { dejar(); reject(Object.assign(new Error('El alta del Director Comercial está tardando. Revisa la lista en un momento.'), { paraMostrar: true })); }, 20000);
    dejar = onValue(solicitud, (snap) => {
      const r = snap.val() && snap.val().resultado;
      if (!r) return;
      clearTimeout(limite); setTimeout(() => dejar(), 0);
      if (r.estado === 'ok') resolve(r);
      else reject(Object.assign(new Error(r.mensaje || 'No se pudo crear el Director Comercial.'), { paraMostrar: true }));
    });
  });
}

async function guardar(btn, cuentas) {
  const cont = caja();
  const errorEl = cont.querySelector('#et-error');
  const fallo = (t) => { errorEl.textContent = t; errorEl.classList.remove('hidden'); };
  errorEl.classList.add('hidden');
  const nombre = cont.querySelector('#et-nombre').value.trim();
  const email = cont.querySelector('#et-email').value.trim().toLowerCase();
  const roles = [...cont.querySelectorAll('[data-asignar]:checked')].map(c => c.dataset.asignar);
  if (!nombre || !correoOk(email)) return fallo('Completa el nombre y un correo válido.');
  if (!roles.length) return fallo('Marca al menos un rol.');
  const enAgenda = Object.values(cuentas.staff).find(s => s && s.activo !== false && String(s.correo || '').toLowerCase() === email);
  if (roles.includes(DC) && enAgenda && enAgenda.rol === 'closer' && !confirm('Esa persona hoy es Closer. En la agenda solo puede tener un rol: pasará a ser Director Comercial. ¿Continuar?')) return;
  btn.disabled = true; btn.textContent = 'Guardando…';
  const rolActual = getCurrentRole();
  try {
    const deApp = roles.filter(r => r !== DC);
    let aviso = '';
    if (deApp.length) {
      const r = await asignarRoles({ app, db, nombre, email, roles: deApp, completo: rolActual === 'directorGeneral' || rolActual === 'director' });
      aviso = r.nueva
        ? `Cuenta creada. Compártele estos datos (la contraseña no se vuelve a mostrar):<br><strong>Entrar en:</strong> app.somosuneq.com<br><strong>Correo:</strong> ${esc(email)}<br><strong>Contraseña:</strong> <code>${esc(r.password)}</code>`
        : `${esc(r.nombre)} ya tenía una cuenta: se le agregó el rol, con su misma contraseña.`;
    }
    if (roles.includes(DC)) {
      await altaDirectorComercial(nombre, email);
      aviso += `${aviso ? '<br>' : ''}Director Comercial asignado; le llega un correo con el aviso de su acceso.`;
    }
    await abrir(aviso);
  } catch (err) {
    console.error('No se pudo asignar el rol:', err);
    btn.disabled = false; btn.textContent = 'Asignar';
    fallo(err.paraMostrar ? err.message : 'No se pudo guardar. Intenta de nuevo.');
  }
}

window.addEventListener('uneq:rol-aplicado', () => { const c = caja(); if (c) c.innerHTML = ''; });
document.querySelector('.nav-item[data-nav="equipo-trabajo"]')?.addEventListener('click', () => { if (auth.currentUser) abrir(); });
