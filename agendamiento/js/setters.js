/* Setters: el Director Comercial agrega a su equipo (rol "setter" en usuarios/{uid}/roles; las reglas solo le dejan ese rol). */
import { asignarRoles, quitarRol, leerCuentas, rolesDe, correoOk } from '../../js/cuentas-equipo.js';
import { escaparHtml as esc } from '../../js/util-html.js';

export function iniciarSetters({ app, db }) {
  const cuerpo = document.querySelector('#tabla-setters tbody');
  const aviso = document.getElementById('setter-aviso');
  const boton = document.getElementById('btn-agregar-setter');
  if (!cuerpo || !boton) return;

  async function pintar() {
    let cuentas;
    try { cuentas = await leerCuentas(db); }
    catch (err) { console.error('Setters:', err); cuerpo.innerHTML = '<tr><td colspan="3">No se pudo cargar la lista.</td></tr>'; return; }
    const lista = Object.entries(cuentas.usuarios).filter(([, u]) => u && u.activo !== false && rolesDe(u).includes('setter'))
      .sort((a, b) => String(a[1].nombre || '').localeCompare(String(b[1].nombre || ''), 'es'));
    cuerpo.innerHTML = lista.length ? lista.map(([uid, u]) => `<tr><td>${esc(u.nombre || '—')}</td><td>${esc(u.email || '')}</td>
      <td><button type="button" class="ag-btn ag-btn--ghost" style="width:auto;" data-quitar-setter="${esc(uid)}">Quitar rol</button></td></tr>`).join('')
      : '<tr><td colspan="3">Todavía no hay setters.</td></tr>';
    cuerpo.querySelectorAll('[data-quitar-setter]').forEach(b => b.addEventListener('click', async () => {
      const uid = b.dataset.quitarSetter;
      const u = cuentas.usuarios[uid];
      if (!confirm(`¿Quitarle el rol de Setter a ${u.nombre || u.email}?`)) return;
      try { await quitarRol({ db, uid, usuario: u, rol: 'setter', staff: cuentas.staff }); await pintar(); }
      catch (err) { console.error(err); aviso.textContent = 'No se pudo quitar el rol. Intenta de nuevo.'; }
    }));
  }

  boton.addEventListener('click', async () => {
    const nombre = document.getElementById('setter-nombre').value.trim();
    const email = document.getElementById('setter-correo').value.trim().toLowerCase();
    if (!nombre || !correoOk(email)) { aviso.textContent = 'Completa el nombre y un correo válido.'; return; }
    boton.disabled = true; aviso.textContent = 'Guardando…';
    try {
      const r = await asignarRoles({ app, db, nombre, email, roles: ['setter'], completo: false });
      aviso.textContent = r.nueva
        ? `Cuenta creada. Compártele estos datos (la contraseña no se vuelve a mostrar): entrar en app.somosuneq.com · correo ${email} · contraseña ${r.password}`
        : `${r.nombre} ya tenía una cuenta: se le agregó el rol, con su misma contraseña.`;
      document.getElementById('setter-nombre').value = '';
      document.getElementById('setter-correo').value = '';
      await pintar();
    } catch (err) {
      console.error('No se pudo agregar el setter:', err);
      aviso.textContent = err.paraMostrar ? err.message : 'No se pudo guardar. Intenta de nuevo.';
    } finally { boton.disabled = false; }
  });

  document.querySelector('.adm-nav-item[data-seccion="setters"]')?.addEventListener('click', pintar);
}
