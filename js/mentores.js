/* ============================================================
   mentores.js
   Rol Mentor: gestión de cuentas (Director), Dashboard del
   mentor (KPI por programa + matriz de alumnos activos con
   detalle expandible), y su propio perfil (foto + NPS resumido).

   El NPS resumido y la creación de mentorías con link quedan
   para la próxima etapa — acá solo el placeholder ya conectado
   a la UI, para no reprocesar todo de nuevo después.
   ============================================================ */

import { db, auth, storage, firebaseConfig, app } from './firebase-config.js';
import { solicitarRecuperacion } from './recuperar-clave.js';
import { escaparHtml, sanearHtml, textoAlumnoAHtml } from './util-html.js';
import { renderAdjuntosMentor } from './adjuntos.js';
import { botonAsistenciaHtml, abrirAsistenciaVivo, textoAsistentes } from './asistencia-vivo.js';
import { ref, get, set, update, push } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut as signOutSecundaria, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";
import { aplicarClampTexto } from './texto-clamp.js';
import { abrirSubirSesion, abrirSesionComoDireccion, pintarPortadaSesiones } from './sesion-mentor.js';
import { getCurrentRole, setNav } from './main.js';
import { programaLabel } from './ciclos.js';
import { textoPrograma, etiquetaProgramaHtml } from './etiqueta-programa.js';

export const PLACEHOLDER_FOTO_PERFIL = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="#E4E7EC"/><circle cx="40" cy="32" r="14" fill="#9AA4B2"/><ellipse cx="40" cy="70" rx="24" ry="18" fill="#9AA4B2"/></svg>'
);

/* --- Compatibilidad: cuentas viejas tienen "rol" (string), las nuevas
       tienen "roles" (objeto con varios a la vez). --- */
function normalizarRoles(perfil) {
  if (perfil.roles && typeof perfil.roles === 'object') return { ...perfil.roles };
  if (perfil.rol) return { [perfil.rol]: true };
  return {};
}
function tieneRol(perfil, rol) {
  return !!normalizarRoles(perfil)[rol];
}

const FASE_LABELS = { fase1: 'Fase 1', fase2: 'Fase 2', fase3: 'Fase 3', fase4: 'Fase 4' };
// Compatible con datos viejos (imagenes: ["url", ...]) y nuevos
// (archivos: [{url, nombre, tipo}, ...]) — mismo patrón que en
// alumno-portal.js, para la vista del mentor.
function renderArchivosAdjuntosMentor(archivos, imagenesLegado) {
  return renderAdjuntosMentor(archivos, imagenesLegado);
}
const URL_REDES = {
  Instagram: u => `https://instagram.com/${u.replace(/^@/, '')}`,
  Facebook: u => `https://facebook.com/${u.replace(/^@/, '')}`,
  TikTok: u => `https://tiktok.com/@${u.replace(/^@/, '')}`,
  YouTube: u => `https://youtube.com/@${u.replace(/^@/, '')}`,
  LinkedIn: u => `https://linkedin.com/in/${u.replace(/^@/, '')}`,
  Otro: u => (u.startsWith('http') ? u : `https://${u}`)
};
function urlRed(plataforma, usuario) {
  const fn = URL_REDES[plataforma] || URL_REDES.Otro;
  return fn((usuario || '').trim());
}
function formatFechaCorta(fechaStr) {
  if (!fechaStr) return '—';
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(fechaStr + 'T00:00:00'));
}
function generarPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let pass = '';
  for (let i = 0; i < 10; i++) pass += chars[Math.floor(Math.random() * chars.length)];
  return pass;
}

/* ============================================================
   DIRECTOR: gestión de cuentas de mentor
   ============================================================ */
document.getElementById('btn-sesion-de-mentor')?.addEventListener('click', () => abrirSesionComoDireccion());

async function cargarMentoresView() {
  if (getCurrentRole() !== 'director') return;
  const tbody = document.getElementById('tabla-mentores-body');
  if (!tbody) return;

  const [usuariosSnap, npsMentoriasSnap] = await Promise.all([
    get(ref(db, 'usuarios')),
    get(ref(db, 'npsMentorias'))
  ]);
  const usuarios = usuariosSnap.exists() ? usuariosSnap.val() : {};
  const npsMentoriasTodos = npsMentoriasSnap.exists() ? npsMentoriasSnap.val() : {};
  tbody.innerHTML = '';

  const mentoresOrdenados = Object.entries(usuarios)
    .filter(([, u]) => tieneRol(u, 'mentor'))
    .sort(([, a], [, b]) => {
      const oa = typeof a.orden === 'number' ? a.orden : 999;
      const ob = typeof b.orden === 'number' ? b.orden : 999;
      if (oa !== ob) return oa - ob;
      return (a.nombre || '').localeCompare(b.nombre || '', 'es');
    });

  // Mover a alguien renumera TODA la lista de una vez (0,1,2,3...) —
  // así nunca puede quedar un número repetido o "de mentira" entre
  // medio, que era lo que hacía que las flechas fallaran a veces sí y
  // a veces no. Simple y siempre correcto, sin casos especiales.
  async function moverMentor(uid, direccion) {
    const idx = mentoresOrdenados.findIndex(([id]) => id === uid);
    const nuevoIdx = idx + direccion;
    if (idx === -1 || nuevoIdx < 0 || nuevoIdx >= mentoresOrdenados.length) return;

    const copia = [...mentoresOrdenados];
    [copia[idx], copia[nuevoIdx]] = [copia[nuevoIdx], copia[idx]];

    await Promise.all(copia.map(([id], nuevaPos) => update(ref(db, `usuarios/${id}`), { orden: nuevaPos })));
    await cargarMentoresView();
  }

  mentoresOrdenados
    .forEach(([uid, mentor], idx, listaOrdenada) => {
      const { promedio, total } = calcularNpsResumenMentor(npsMentoriasTodos[uid]);
      const npsTexto = textoNpsGeneral(promedio, total, '—');

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn--ghost btn-orden-mentor-arriba" style="font-size:11px; padding:2px 7px;" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="btn btn--ghost btn-orden-mentor-abajo" style="font-size:11px; padding:2px 7px;" ${idx === listaOrdenada.length - 1 ? 'disabled' : ''}>↓</button>
        </td>
        <td>${escaparHtml(mentor.nombre || '')}</td>
        <td>${escaparHtml(mentor.email || '')}</td>
        <td><span class="badge ${mentor.activo === false ? 'badge--impaga' : 'badge--activo'}">${mentor.activo === false ? 'Inactivo' : 'Activo'}</span></td>
        <td title="Promedio de las evaluaciones de los últimos 60 días">${npsTexto}</td>
        <td style="display:flex; gap:6px; flex-wrap:wrap;">
          <button class="btn btn--ghost btn-mentorias-mentor" style="font-size:11px; padding:4px 8px;">Mentorías</button>
          <button class="btn btn--ghost btn-portada-sesiones" style="font-size:11px; padding:4px 8px;">Portada y título</button>
          <button class="btn btn--ghost btn-gestionar-roles-mentor" style="font-size:11px; padding:4px 8px;">Roles</button>
          <button class="btn btn--ghost btn-editar-datos-mentor" style="font-size:11px; padding:4px 8px;">Editar Datos</button>
          <button class="btn btn--ghost btn-restablecer-password-mentor" style="font-size:11px; padding:4px 8px;">Restablecer Contraseña</button>
          <button class="btn btn--ghost btn-eliminar-mentor" style="font-size:11px; padding:4px 8px;">Eliminar</button>
        </td>`;
      tbody.appendChild(tr);

      const btnArriba = tr.querySelector('.btn-orden-mentor-arriba');
      if (btnArriba) btnArriba.addEventListener('click', () => moverMentor(uid, -1));
      const btnAbajo = tr.querySelector('.btn-orden-mentor-abajo');
      if (btnAbajo) btnAbajo.addEventListener('click', () => moverMentor(uid, 1));

      tr.querySelector('.btn-restablecer-password-mentor').addEventListener('click', (ev) => enviarResetPasswordMentor(mentor.email, ev.target));

      let filaEditarDatosMentor = null;
      tr.querySelector('.btn-editar-datos-mentor').addEventListener('click', () => {
        if (filaEditarDatosMentor) { filaEditarDatosMentor.remove(); filaEditarDatosMentor = null; return; }
        filaEditarDatosMentor = document.createElement('tr');
        filaEditarDatosMentor.innerHTML = `
          <td colspan="5" style="background:#F7F8FA; padding:14px 16px;">
            <div class="field-grid mb-16">
              <div class="field"><label>Nombre</label><input class="edit-nombre-mentor" value="${escaparHtml(mentor.nombre || '')}"></div>
              <div class="field"><label>Correo</label><input class="edit-email-mentor" type="email" value="${escaparHtml(mentor.email || '')}"></div>
              <div class="field"><label>Teléfono</label><input class="edit-telefono-mentor" data-telefono value="${escaparHtml(mentor.telefono || '')}"></div>
            </div>
            <button class="btn btn--primary btn-guardar-datos-mentor" style="font-size:11px; padding:4px 10px;">Guardar</button>
          </td>`;
        tr.insertAdjacentElement('afterend', filaEditarDatosMentor);

        filaEditarDatosMentor.querySelector('.btn-guardar-datos-mentor').addEventListener('click', async () => {
          await update(ref(db, `usuarios/${uid}`), {
            nombre: filaEditarDatosMentor.querySelector('.edit-nombre-mentor').value.trim(),
            email: filaEditarDatosMentor.querySelector('.edit-email-mentor').value.trim(),
            telefono: filaEditarDatosMentor.querySelector('.edit-telefono-mentor').value.trim()
          });
          await cargarMentoresView();
        });
      });

      let filaRolesMentor = null;
      tr.querySelector('.btn-gestionar-roles-mentor').addEventListener('click', () => {
        if (filaRolesMentor) { filaRolesMentor.remove(); filaRolesMentor = null; return; }
        const rolesActuales = normalizarRoles(mentor);
        filaRolesMentor = document.createElement('tr');
        filaRolesMentor.innerHTML = `
          <td colspan="5" style="background:#F7F8FA; padding:14px 16px;">
            <div style="display:flex; align-items:center; gap:16px; flex-wrap:wrap;">
              <label style="font-weight:400;"><input type="checkbox" class="chk-rol-mentor-m" ${rolesActuales.mentor ? 'checked' : ''}> Mentor</label>
              <label style="font-weight:400;"><input type="checkbox" class="chk-rol-coach-m" ${rolesActuales.coach ? 'checked' : ''}> Copiloto</label>
              <label style="font-weight:400;" title="Ve y hace todo como el Director, salvo Pagos, contratos y Configuración"><input type="checkbox" class="chk-rol-subdirectora-m" ${rolesActuales.subdirectora ? 'checked' : ''}> Sub-directora</label>
              <span class="text-soft" style="font-size:12px;">El rol Director se asigna aparte, en Firebase Console.</span>
              <button class="btn btn--primary btn-guardar-roles-mentor" style="font-size:11px; padding:4px 10px;">Guardar</button>
            </div>
          </td>`;
        tr.insertAdjacentElement('afterend', filaRolesMentor);

        filaRolesMentor.querySelector('.btn-guardar-roles-mentor').addEventListener('click', async () => {
          const nuevosRoles = {
            ...rolesActuales,
            mentor: filaRolesMentor.querySelector('.chk-rol-mentor-m').checked,
            coach: filaRolesMentor.querySelector('.chk-rol-coach-m').checked,
            subdirectora: filaRolesMentor.querySelector('.chk-rol-subdirectora-m').checked
          };
          if (!Object.values(nuevosRoles).some(Boolean)) {
            alert('Debe quedar con al menos un rol activo. Para sacarle todos los accesos, usa "Eliminar".');
            return;
          }
          await update(ref(db, `usuarios/${uid}`), { roles: nuevosRoles, rol: null });
          await cargarMentoresView();
        });
      });

      let filaPortadaSesiones = null;
      tr.querySelector('.btn-portada-sesiones').addEventListener('click', async () => {
        if (filaPortadaSesiones) { filaPortadaSesiones.remove(); filaPortadaSesiones = null; return; }
        filaPortadaSesiones = document.createElement('tr');
        filaPortadaSesiones.innerHTML = '<td colspan="6" style="background:#F7F8FA; padding:14px 16px;"><p class="text-soft" style="font-size:13px; margin:0;">Cargando...</p></td>';
        tr.insertAdjacentElement('afterend', filaPortadaSesiones);
        const celda = filaPortadaSesiones.querySelector('td');
        try { await pintarPortadaSesiones(uid, celda); }
        catch (err) { console.error(err); celda.textContent = 'No se pudo cargar. Intenta de nuevo.'; }
      });

      let filaMentoriasMentor = null;
      tr.querySelector('.btn-mentorias-mentor').addEventListener('click', async () => {
        if (filaMentoriasMentor) { filaMentoriasMentor.remove(); filaMentoriasMentor = null; return; }
        filaMentoriasMentor = document.createElement('tr');
        filaMentoriasMentor.innerHTML = '<td colspan="6" class="panel-mentorias-director" style="background:#F7F8FA; padding:14px 16px;"><p class="text-soft" style="font-size:13px; margin:0;">Cargando...</p></td>';
        tr.insertAdjacentElement('afterend', filaMentoriasMentor);
        await renderPanelMentoriasDirector(uid, filaMentoriasMentor.querySelector('.panel-mentorias-director'));
      });

      tr.querySelector('.btn-eliminar-mentor').addEventListener('click', async () => {
        const confirmado = confirm(`¿Eliminar a ${mentor.nombre || mentor.email}? Ya no va a poder entrar a la app.`);
        if (!confirmado) return;
        await set(ref(db, `usuarios/${uid}`), null);
        await cargarMentoresView();
      });
    });

  await cargarTemasMentoresDirector(usuarios);
}

/* --- Director: todas las mentorías de un mentor (con estado, NPS y comentarios),
       puede eliminar cualquiera. Eliminar borra SOLO la mentoría: sus evaluaciones
       NPS y preguntas se conservan y siguen visibles abajo en "eliminadas". --- */
async function renderPanelMentoriasDirector(mentorUid, contenedor) {
  const [mentoriasSnap, npsSnap] = await Promise.all([
    get(ref(db, `mentorias/${mentorUid}`)),
    get(ref(db, `npsMentorias/${mentorUid}`))
  ]);
  const mentorias = mentoriasSnap.exists() ? mentoriasSnap.val() : {};
  const nps = npsSnap.exists() ? npsSnap.val() : {};

  const promedioDe = (entradas) => {
    const p = entradas.map(e => e.puntaje).filter(x => typeof x === 'number');
    return p.length ? `${(p.reduce((a, b) => a + b, 0) / p.length).toFixed(1)} ★ (${p.length})` : '—';
  };
  const etiquetaEstado = (m) => m.estado === 'dictada'
    ? '<span class="badge badge--activo" style="font-size:10px;">✓ Dictada</span>'
    : (m.estado === 'no_dictada'
      ? '<span class="badge badge--impaga" style="font-size:10px;">✓ No Dictada</span>'
      : '<span class="text-soft" style="font-size:11px;">Pendiente</span>');

  const activas = Object.entries(mentorias).sort((a, b) => (b[1].fecha || '').localeCompare(a[1].fecha || ''));
  const eliminadas = Object.entries(nps)
    .filter(([mentoriaId]) => !mentorias[mentoriaId])
    .map(([mentoriaId, resp]) => ({ mentoriaId, entradas: Object.values(resp || {}) }))
    .filter(x => x.entradas.length)
    .sort((a, b) => Math.max(...b.entradas.map(e => e.createdAt || 0)) - Math.max(...a.entradas.map(e => e.createdAt || 0)));

  const fila = (id, titulo, extraHtml, entradas, puedeEliminar) => `
    <div class="mentoria-director-item" data-mentoria-id="${id}" style="padding:10px 0; border-bottom:0.5px solid var(--border); font-size:13px;">
      <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
        <div style="flex:1; min-width:200px;">${titulo}</div>
        <div>${extraHtml}</div>
        <div>NPS: <strong>${promedioDe(entradas)}</strong></div>
        <button type="button" class="btn btn--ghost btn-ver-coment-dir" style="font-size:11px; padding:3px 8px;" ${entradas.length ? '' : 'disabled'}>Ver comentarios</button>
        ${puedeEliminar && mentorias[id].estado !== 'no_dictada' ? `<button type="button" class="btn btn--ghost btn-sesion-dir" style="font-size:11px; padding:3px 8px;">${mentorias[id].sesion ? 'Editar sesión' : 'Subir sesión'}</button>` : ''}
        ${puedeEliminar ? '<button type="button" class="btn btn--ghost btn-eliminar-mentoria-dir" style="font-size:11px; padding:3px 8px; color:#C0392B;">Eliminar</button>' : ''}
      </div>
      <div class="coment-dir hidden" style="margin-top:8px; padding:4px 12px; background:#fff; border-radius:8px;">${renderEntradasNps(entradas)}</div>
    </div>`;

  contenedor.innerHTML = `
    <strong style="font-size:13px;">Mentorías</strong>
    ${activas.length ? activas.map(([id, m]) => fila(
      id,
      `${formatFechaCorta(m.fecha)} · ${m.inicioTimestamp ? formatearHorarioParaTabla(m.inicioTimestamp) : (m.hora || '—')}${badgeExclusivaMentoria(m)}`,
      etiquetaEstado(m),
      nps[id] ? Object.values(nps[id]) : [],
      true
    )).join('') : '<p class="text-soft" style="font-size:13px; margin:6px 0 0;">Este mentor no tiene mentorías.</p>'}
    ${eliminadas.length ? `
      <strong style="font-size:13px; display:block; margin-top:16px;">Mentorías eliminadas (evaluaciones conservadas)</strong>
      ${eliminadas.map(x => {
        const ts = x.entradas.map(e => e.createdAt || 0).filter(Boolean);
        const rango = ts.length ? `respuestas del ${new Date(Math.min(...ts)).toLocaleDateString('es-CL')} al ${new Date(Math.max(...ts)).toLocaleDateString('es-CL')}` : 'sin fecha';
        return fila(x.mentoriaId, `Sesión eliminada · ${rango}`, '<span class="text-soft" style="font-size:11px;">Eliminada</span>', x.entradas, false);
      }).join('')}` : ''}`;

  contenedor.querySelectorAll('.mentoria-director-item').forEach(item => {
    const id = item.dataset.mentoriaId;
    const btnComent = item.querySelector('.btn-ver-coment-dir');
    const cajaComent = item.querySelector('.coment-dir');
    if (btnComent) btnComent.addEventListener('click', () => cajaComent.classList.toggle('hidden'));
    const btnSesion = item.querySelector('.btn-sesion-dir');
    if (btnSesion) btnSesion.addEventListener('click', () => abrirSesionComoDireccion({ mentorId: mentorUid, mentoriaId: id, alPublicar: () => renderPanelMentoriasDirector(mentorUid, contenedor) }));
    const btnEliminar = item.querySelector('.btn-eliminar-mentoria-dir');
    if (btnEliminar) btnEliminar.addEventListener('click', async () => {
      if (!confirm('¿Eliminar esta mentoría? Se borra solo la sesión; sus evaluaciones NPS y preguntas se conservan. Esta acción no se puede deshacer.')) return;
      btnEliminar.disabled = true;
      try {
        await set(ref(db, `mentorias/${mentorUid}/${id}`), null);
        await renderPanelMentoriasDirector(mentorUid, contenedor);
      } catch (err) {
        console.error('No se pudo eliminar la mentoría:', err);
        alert('No se pudo eliminar. Revisa que las reglas nuevas estén publicadas e intenta de nuevo.');
        btnEliminar.disabled = false;
      }
    });
  });
}

/* --- Director: ve las temáticas de todos los mentores (solo lectura de
       lo que cada uno ya escribió) y puede sugerirles nuevas. --- */
async function cargarTemasMentoresDirector(usuarios) {
  const cont = document.getElementById('director-temas-mentores-lista');
  if (!cont) return;

  const mentoresEntries = Object.entries(usuarios).filter(([, u]) => tieneRol(u, 'mentor'));
  const sugerenciasSnap = await get(ref(db, 'sugerenciasTemas'));
  const sugerenciasTodas = sugerenciasSnap.exists() ? sugerenciasSnap.val() : {};

  cont.innerHTML = mentoresEntries.map(([uid, mentor]) => {
    const temas = Array.isArray(mentor.temasBox) ? mentor.temasBox : [];
    const sugerenciasMentor = sugerenciasTodas[uid] ? Object.entries(sugerenciasTodas[uid]) : [];
    const pendientes = sugerenciasMentor.filter(([, s]) => s.estado === 'pendiente');
    return `
      <div data-mentor-temas-id="${uid}" style="padding:12px 0; border-bottom:0.5px solid var(--border);">
        <strong>${escaparHtml(mentor.nombre || mentor.email)}</strong>
        <p class="text-soft" style="font-size:12.5px; margin:4px 0 8px;">
          ${temas.length ? temas.map(t => escaparHtml(t)).join(', ') : 'Aún no ha agregado ninguna.'}
          ${pendientes.length ? `<br><span style="color:#B8860B;">Sugerencias pendientes: ${pendientes.map(([, s]) => escaparHtml(s.texto)).join(', ')}</span>` : ''}
        </p>
        <div style="display:flex; gap:8px;">
          <input type="text" class="input-sugerir-tema" placeholder="Sugerir una temática (máx. 2 palabras)..." style="flex:1; font-size:12.5px; padding:6px 10px;">
          <button type="button" class="btn btn--ghost btn-sugerir-tema" style="font-size:11px; padding:6px 12px;">Sugerir</button>
        </div>
      </div>`;
  }).join('') || '<p class="text-soft">Aún no hay mentores.</p>';

  cont.querySelectorAll('[data-mentor-temas-id]').forEach(fila => {
    const uidMentor = fila.dataset.mentorTemasId;
    fila.querySelector('.btn-sugerir-tema').addEventListener('click', async (ev) => {
      const input = fila.querySelector('.input-sugerir-tema');
      const texto = input.value.trim();
      if (!texto) return;
      if (texto.split(/\s+/).length > 2) {
        alert('La temática no puede tener más de 2 palabras.');
        return;
      }
      ev.target.disabled = true;
      try {
        await push(ref(db, `sugerenciasTemas/${uidMentor}`), {
          texto, estado: 'pendiente', creadoPor: auth.currentUser.uid, createdAt: Date.now()
        });
        input.value = '';
        const usuariosActualizados = (await get(ref(db, 'usuarios'))).val() || {};
        await cargarTemasMentoresDirector(usuariosActualizados);
      } catch (err) {
        alert('No se pudo enviar la sugerencia. Intenta de nuevo.');
        ev.target.disabled = false;
      }
    });
  });
}

const btnCrearMentor = document.getElementById('btn-crear-mentor');
if (btnCrearMentor) {
  btnCrearMentor.addEventListener('click', async () => {
    const errorEl = document.getElementById('nuevo-mentor-error');
    errorEl.classList.add('hidden');
    document.getElementById('panel-mentor-creado').classList.add('hidden');
    const nombre = document.getElementById('nuevo-mentor-nombre').value.trim();
    const email = document.getElementById('nuevo-mentor-email').value.trim();
    const tambienCoach = document.getElementById('nuevo-mentor-tambien-coach').checked;

    if (!nombre || !email) {
      errorEl.textContent = 'Completa nombre y correo.';
      errorEl.classList.remove('hidden');
      return;
    }

    btnCrearMentor.disabled = true;
    btnCrearMentor.textContent = 'Creando...';

    try {
      const usuariosSnap = await get(ref(db, 'usuarios'));
      const usuarios = usuariosSnap.exists() ? usuariosSnap.val() : {};
      const existente = Object.entries(usuarios).find(([, u]) => (u.email || '').toLowerCase() === email.toLowerCase());

      if (existente) {
        const [uidExistente, datosExistente] = existente;
        const rolesNuevos = { ...normalizarRoles(datosExistente), mentor: true };
        if (tambienCoach) rolesNuevos.coach = true;
        await update(ref(db, `usuarios/${uidExistente}`), { roles: rolesNuevos, rol: null });

        document.getElementById('nuevo-mentor-nombre').value = '';
        document.getElementById('nuevo-mentor-email').value = '';
        document.getElementById('nuevo-mentor-tambien-coach').checked = false;
        alert(`${datosExistente.nombre || email} ya tenía una cuenta — se le agregó el rol de Mentor${tambienCoach ? ' y Copiloto' : ''} a la misma cuenta, sin generar contraseña nueva.`);
        await cargarMentoresView();
        return;
      }

      const password = generarPassword();
      let secundaria = null;
      try {
        secundaria = initializeApp(firebaseConfig, 'crear-mentor-' + Date.now());
        const authSecundaria = getAuth(secundaria);
        const credencial = await createUserWithEmailAndPassword(authSecundaria, email, password);
        const nuevoUid = credencial.user.uid;
        await signOutSecundaria(authSecundaria);

        const roles = { mentor: true };
        if (tambienCoach) roles.coach = true;
        await set(ref(db, `usuarios/${nuevoUid}`), { nombre, email, roles, activo: true });

        document.getElementById('nuevo-mentor-nombre').value = '';
        document.getElementById('nuevo-mentor-email').value = '';
        document.getElementById('nuevo-mentor-tambien-coach').checked = false;
        document.getElementById('mentor-creado-email').value = email;
        document.getElementById('mentor-creado-password').value = password;
        document.getElementById('panel-mentor-creado').classList.remove('hidden');

        await cargarMentoresView();
      } finally {
        if (secundaria) await deleteApp(secundaria);
      }
    } catch (err) {
      errorEl.textContent = err.code === 'auth/email-already-in-use'
        ? 'Ese correo ya tiene una cuenta creada.'
        : 'No se pudo crear la cuenta. Intenta de nuevo.';
      errorEl.classList.remove('hidden');
    } finally {
      btnCrearMentor.disabled = false;
      btnCrearMentor.textContent = 'Crear Cuenta de Mentor';
    }
  });
}

const btnCopiarPasswordMentor = document.getElementById('btn-copiar-password-mentor');
if (btnCopiarPasswordMentor) {
  btnCopiarPasswordMentor.addEventListener('click', () => {
    const valor = document.getElementById('mentor-creado-password').value;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(valor)
        .then(() => { btnCopiarPasswordMentor.textContent = '¡Copiada! ✓'; setTimeout(() => { btnCopiarPasswordMentor.textContent = 'Copiar contraseña'; }, 1500); })
        .catch(() => alert('No se pudo copiar automático — selecciónala manualmente del campo.'));
    }
  });
}

async function enviarResetPasswordMentor(email, boton) {
  if (!email) return;
  const textoOriginal = boton.textContent;
  boton.disabled = true;
  boton.textContent = 'Enviando...';
  try {
    await solicitarRecuperacion(app, email);
    alert(`Listo — le mandamos un correo a ${email} con un enlace para que elija su nueva contraseña.`);
  } catch (err) {
    alert('No se pudo enviar el correo. Revisa que el email esté bien escrito.');
  } finally {
    boton.disabled = false;
    boton.textContent = textoOriginal;
  }
}

document.querySelectorAll('.nav-item[data-nav="mentores"]').forEach(item => {
  item.addEventListener('click', cargarMentoresView);
});

/* --- Director y Sub-directora: todas las mentorías juntas, con filtro por mentor --- */
let mentoriasDirectorCache = [];   // [{ mentorId, mentorNombre, id, m, entradas }]

export async function cargarMentoriasDirector() {
  if (getCurrentRole() !== 'director') return;
  const tbody = document.getElementById('tabla-mentorias-director-body');
  const filtro = document.getElementById('mentorias-dir-filtro');
  if (!tbody || !filtro) return;
  if (!mentoriasDirectorCache.length) tbody.innerHTML = '<tr><td colspan="6" class="text-soft">Cargando...</td></tr>';
  try {
    const [usuariosSnap, npsSnap] = await Promise.all([get(ref(db, 'usuarios')), get(ref(db, 'npsMentorias'))]);
    const nps = npsSnap.exists() ? npsSnap.val() : {};
    const mentores = Object.entries(usuariosSnap.exists() ? usuariosSnap.val() : {})
      .filter(([, u]) => tieneRol(u, 'mentor'))
      .map(([id, u]) => [id, u.nombre || u.email || 'Mentor'])
      .sort((a, b) => a[1].localeCompare(b[1], 'es'));
    // Las mentorías se leen mentor por mentor (así lo permiten las reglas).
    const porMentor = await Promise.all(mentores.map(([id]) => get(ref(db, `mentorias/${id}`))));
    mentoriasDirectorCache = mentores.flatMap(([mentorId, mentorNombre], i) =>
      Object.entries(porMentor[i].exists() ? porMentor[i].val() : {}).map(([id, m]) =>
        ({ mentorId, mentorNombre, id, m, entradas: Object.values((nps[mentorId] || {})[id] || {}) })))
      .sort((a, b) => `${b.m.fecha || ''} ${b.m.hora || ''}`.localeCompare(`${a.m.fecha || ''} ${a.m.hora || ''}`));
    const elegido = filtro.value;
    filtro.innerHTML = '<option value="">Todos los mentores</option>' + mentores.map(([id, n]) => `<option value="${escaparHtml(id)}">${escaparHtml(n)}</option>`).join('');
    filtro.value = mentores.some(([id]) => id === elegido) ? elegido : '';
    pintarMentoriasDirector();
  } catch (err) {
    console.error('No se pudieron cargar las mentorías:', err);
    tbody.innerHTML = '<tr><td colspan="6" class="text-soft">No se pudieron cargar las mentorías. Intenta de nuevo.</td></tr>';
  }
}

function pintarMentoriasDirector() {
  const tbody = document.getElementById('tabla-mentorias-director-body');
  const mentor = document.getElementById('mentorias-dir-filtro').value;
  const filas = mentoriasDirectorCache.filter(x => !mentor || x.mentorId === mentor || x.m.coanfitrionId === mentor);
  tbody.innerHTML = filas.length ? '' : '<tr><td colspan="6" class="text-soft">No hay mentorías.</td></tr>';
  filas.forEach(({ mentorId, mentorNombre, id, m, entradas }) => {
    const puntajes = entradas.map(e => e.puntaje).filter(p => typeof p === 'number');
    const promedio = puntajes.length ? `${(puntajes.reduce((a, b) => a + b, 0) / puntajes.length).toFixed(1)} ★ (${puntajes.length})` : '—';
    const estado = m.estado === 'dictada' ? '<span class="badge badge--activo" style="font-size:11px;">✓ Dictada</span>'
      : m.estado === 'no_dictada' ? '<span class="badge badge--impaga" style="font-size:11px;">✓ No Dictada</span>'
        : '<span class="text-soft" style="font-size:12px;">Pendiente</span>';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${formatFechaCorta(m.fecha)}${badgeExclusivaMentoria(m)}</td>
      <td>${m.inicioTimestamp ? formatearHorarioParaTabla(m.inicioTimestamp) : escaparHtml(m.hora || '—')}</td>
      <td>${escaparHtml(m.coanfitrionNombre ? `${mentorNombre} y ${m.coanfitrionNombre}` : mentorNombre)}</td>
      <td>${estado}</td>
      <td>${promedio}${entradas.length ? '<br><button type="button" class="btn btn--ghost btn-coment" style="font-size:11px; padding:3px 8px; margin-top:4px;">Ver comentarios</button>' : ''}</td>
      <td>
        ${m.sesion ? '<span class="badge badge--activo" style="font-size:10px;">✓ Publicada</span> ' : ''}
        ${/^https:\/\//.test((m.sesion && m.sesion.resumenPdfUrl) || m.resumenUrl || '') ? `<a href="${escaparHtml((m.sesion && m.sesion.resumenPdfUrl) || m.resumenUrl)}" target="_blank" rel="noopener">Ver Resumen ↗</a> ` : ''}
        ${m.estado === 'no_dictada' ? '' : `<button type="button" class="btn btn--ghost btn-sesion" style="font-size:11px; padding:4px 8px;">${m.sesion ? 'Editar sesión' : 'Subir sesión'}</button>`}
      </td>`;
    tbody.appendChild(tr);
    tr.querySelector('.btn-sesion')?.addEventListener('click', () => abrirSesionComoDireccion({ mentorId, mentoriaId: id, alPublicar: cargarMentoriasDirector }));
    let comentarios = null;
    tr.querySelector('.btn-coment')?.addEventListener('click', () => {
      if (comentarios) { comentarios.remove(); comentarios = null; return; }
      comentarios = document.createElement('tr');
      comentarios.innerHTML = `<td colspan="6" style="background:#F7F8FA; padding:14px 16px;">${renderEntradasNps(entradas)}</td>`;
      tr.insertAdjacentElement('afterend', comentarios);
    });
  });
}

document.querySelectorAll('.nav-item[data-nav="mentorias-director"]').forEach(item => {
  item.addEventListener('click', cargarMentoriasDirector);
});
document.getElementById('mentorias-dir-filtro')?.addEventListener('change', pintarMentoriasDirector);
// Se puede partir con el mentor que está filtrado.
document.getElementById('btn-subir-sesion-mentorias')?.addEventListener('click', () => abrirSesionComoDireccion({ mentorId: document.getElementById('mentorias-dir-filtro').value, alPublicar: cargarMentoriasDirector }));

/* ============================================================
   MENTOR: Dashboard (solo KPIs) y Alumnos (matriz con filtros)
   ============================================================ */
function renderDetalleAlumnoMentor(alumno, ciclo) {
  const dir = alumno.direccion || {};
  const direccionTexto = [[dir.calle, dir.numero].filter(Boolean).join(' '), dir.departamento, dir.comuna, dir.region, dir.pais]
    .filter(Boolean).join(', ') || '—';
  const redes = alumno.redesSociales ? Object.values(alumno.redesSociales) : [];
  const redesHtml = redes.length
    ? redes.map(r => `<a href="${urlRed(r.plataforma, r.usuario)}" target="_blank" rel="noopener">${r.plataforma}</a>`).join(' · ')
    : '—';

  return `
    <td colspan="7" style="background:#F7F8FA; padding:16px;">
      <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:10px 20px; font-size:13px;">
        <div><strong>Correo:</strong> ${escaparHtml(alumno.email || '—')}</div>
        <div><strong>Cumpleaños:</strong> ${formatFechaCorta(alumno.fechaNacimiento)}</div>
        <div><strong>País:</strong> ${dir.pais || '—'}</div>
        <div><strong>Teléfono:</strong> ${escaparHtml(alumno.telefono || '—')}</div>
        <div><strong>Ocupación:</strong> ${alumno.ocupacion || '—'}${alumno.ocupacionEspecialidad ? ` (${alumno.ocupacionEspecialidad})` : ''}</div>
        <div><strong>Ingreso / Egreso:</strong> ${formatFechaCorta(ciclo.fechaIngreso)} — ${formatFechaCorta(ciclo.fechaEgreso)}</div>
        <div><strong>Facturación actual:</strong> ${ciclo.facturacionActual || '—'}</div>
        <div><strong>Objetivo facturación:</strong> ${ciclo.objetivoFacturacion || '—'}</div>
        <div><strong>Dirección:</strong> ${direccionTexto}</div>
        <div style="grid-column: span 3;"><strong>Situación actual:</strong> ${ciclo.situacionPersonal || '—'}</div>
        <div style="grid-column: span 3;"><strong>Objetivos futuros:</strong> ${ciclo.objetivosPersonales || '—'}</div>
        <div style="grid-column: span 3;"><strong>Redes sociales:</strong> ${redesHtml}</div>
      </div>
    </td>`;
}

export async function cargarDashboardMentor() {
  if (getCurrentRole() !== 'mentor') return;
  const [alumnosSnap, ciclosSnap] = await Promise.all([get(ref(db, 'alumnos')), get(ref(db, 'ciclos'))]);
  const alumnos = alumnosSnap.exists() ? alumnosSnap.val() : {};
  const ciclos = ciclosSnap.exists() ? ciclosSnap.val() : {};

  // Mismas reglas que el Dashboard del director: sin el Alumno Demo y un solo conteo por proyecto
  // (dos socias que comparten ciclo cuentan 1), para que todos vean los mismos números.
  let open = 0, begin = 0, next = 0, exit = 0;
  const proyectosContados = new Set();
  Object.entries(alumnos).forEach(([alumnoId, alumno]) => {
    if (alumno.esDemo) return;
    const ciclo = alumno.cicloActualId ? ciclos[alumno.cicloActualId] : null;
    if (!ciclo || ciclo.estadoAlumno !== 'activo') return;
    const claveProyecto = alumno.cicloActualId || alumnoId;
    if (proyectosContados.has(claveProyecto)) return;
    proyectosContados.add(claveProyecto);
    if (ciclo.programa === 'open') open++;
    else if (ciclo.programa === 'begin') begin++;
    else if (ciclo.programa === 'next') next++;
    else if (ciclo.programa === 'exit') exit++;
  });

  const setTexto = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setTexto('kpi-mentor-open', open);
  setTexto('kpi-mentor-begin', begin);
  setTexto('kpi-mentor-next', next);
  setTexto('kpi-mentor-exit', exit);
  setTexto('kpi-mentor-total', open + begin + next + exit);

  await cargarAccesosRapidosDashboardMentor();
}

// Próxima sesión en vivo + última pregunta de BOX Inteligente — para
// que el mentor tenga acceso rápido desde el Dashboard, sin tener que
// entrar a cada sección para ver si hay algo nuevo.
async function cargarAccesosRapidosDashboardMentor() {
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (!uid) return;

  const [mentoriasSnap, boxSnap] = await Promise.all([
    get(ref(db, `mentorias/${uid}`)),
    get(ref(db, `box/${uid}`))
  ]);

  // --- Próxima sesión en vivo (la más cercana que todavía no pasa) ---
  const textoProxima = document.getElementById('dashboard-proxima-sesion-texto');
  const subProxima = document.getElementById('dashboard-proxima-sesion-sub');
  if (textoProxima && subProxima) {
    const ahora = Date.now();
    const mentorias = [
      ...(mentoriasSnap.exists() ? Object.values(mentoriasSnap.val()) : []),
      ...(await mentoriasComoCoanfitrion(uid)).map(c => c.m)
    ];
    const proximas = mentorias
      .map(m => ({ ...m, instante: m.inicioTimestamp || new Date(`${m.fecha}T${(m.hora || '00:00')}`).getTime() }))
      .filter(m => m.instante && m.instante >= ahora)
      .sort((a, b) => a.instante - b.instante);

    if (proximas.length) {
      const fechaObj = new Date(proximas[0].instante);
      textoProxima.textContent = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(fechaObj);
      subProxima.textContent = 'Toca para ver los detalles →';
    } else {
      textoProxima.textContent = 'No tienes sesiones agendadas';
      subProxima.textContent = 'Agrega una desde "Mis Mentorías" →';
    }
  }

  // --- Última pregunta de BOX Inteligente ---
  const textoUltima = document.getElementById('dashboard-ultima-pregunta-texto');
  const subUltima = document.getElementById('dashboard-ultima-pregunta-sub');
  if (textoUltima && subUltima) {
    const preguntas = boxSnap.exists() ? Object.values(boxSnap.val()) : [];
    preguntas.sort((a, b) => b.createdAt - a.createdAt);
    if (preguntas.length) {
      const ultima = preguntas[0];
      const texto = String(ultima.pregunta || '').replace(/s+/g, ' ').trim();
      textoUltima.textContent = texto ? `"${texto.slice(0, 90)}${texto.length > 90 ? '…' : ''}"` : 'Pregunta sin texto (revisa los adjuntos)';
      const porRevisar = preguntas.filter(p => p.respuesta && (p.respuesta.estadoRevision || 'sin_revisar') === 'sin_revisar').length;
      if (!ultima.respuesta) subUltima.textContent = '⏳ Sin respuesta todavía — toca para verla →';
      else if (porRevisar) subUltima.textContent = `⏳ ${porRevisar === 1 ? '1 respuesta' : `${porRevisar} respuestas`} por revisar — toca para verlas →`;
      else subUltima.textContent = 'Ya revisada — toca para verla →';
    } else {
      textoUltima.textContent = 'Todavía no te han preguntado nada';
      subUltima.textContent = '';
    }
  }
}

const cardProximaSesion = document.getElementById('card-dashboard-proxima-sesion');
if (cardProximaSesion) cardProximaSesion.addEventListener('click', () => setNav('mentorias-mentor'));
const cardUltimaPregunta = document.getElementById('card-dashboard-ultima-pregunta');
if (cardUltimaPregunta) cardUltimaPregunta.addEventListener('click', () => setNav('box-consultas'));

let alumnosMentorCache = []; // [{ alumno, ciclo, nombreCompleto, coachNombre }]

export async function cargarAlumnosMentor() {
  if (getCurrentRole() !== 'mentor') return;
  const tbody = document.getElementById('tabla-matriz-mentor');
  if (!tbody) return;

  const [alumnosSnap, ciclosSnap, usuariosSnap] = await Promise.all([
    get(ref(db, 'alumnos')),
    get(ref(db, 'ciclos')),
    get(ref(db, 'usuarios'))
  ]);
  const alumnos = alumnosSnap.exists() ? alumnosSnap.val() : {};
  const ciclos = ciclosSnap.exists() ? ciclosSnap.val() : {};
  const usuarios = usuariosSnap.exists() ? usuariosSnap.val() : {};

  // Igual que en las otras tablas — 2 personas que comparten el mismo
  // ciclo ("socias") aparecen como 1 sola fila con nombre combinado,
  // no 2 filas separadas.
  const gruposVistos = new Set();
  alumnosMentorCache = Object.entries(alumnos)
    .map(([alumnoId, alumno]) => {
      if (alumno.esDemo) return null; // el Alumno Demo nunca cuenta ni aparece (igual que en el director)
      const ciclo = alumno.cicloActualId ? ciclos[alumno.cicloActualId] : null;
      if (!ciclo || ciclo.estadoAlumno !== 'activo') return null;
      const claveGrupo = alumno.cicloActualId || alumnoId;
      if (gruposVistos.has(claveGrupo)) return null;
      gruposVistos.add(claveGrupo);

      const coachNombre = ciclo.coachId && usuarios[ciclo.coachId] ? (usuarios[ciclo.coachId].nombre || usuarios[ciclo.coachId].email) : '—';
      const nombreCompleto = Object.values(alumnos)
        .filter(a => a.cicloActualId === alumno.cicloActualId && !a.esDemo)
        .map(a => `${a.nombre || ''} ${a.apellido || ''}`.trim())
        .filter(Boolean)
        .join(' y ') || '(sin nombre)';
      return { alumno, ciclo, nombreCompleto, coachNombre };
    })
    .filter(Boolean);

  renderMatrizMentor();
}

function renderMatrizMentor() {
  const tbody = document.getElementById('tabla-matriz-mentor');
  if (!tbody) return;

  const filtroNombre = (document.getElementById('filtro-mentor-nombre')?.value || '').toLowerCase();
  const filtroPrograma = document.getElementById('filtro-mentor-programa')?.value || '';
  const filtroFase = document.getElementById('filtro-mentor-fase')?.value || '';
  const filtroCoach = (document.getElementById('filtro-mentor-coach')?.value || '').toLowerCase();

  tbody.innerHTML = '';

  alumnosMentorCache
    .filter(item => {
      if (filtroNombre && !item.nombreCompleto.toLowerCase().includes(filtroNombre)) return false;
      if (filtroPrograma && item.ciclo.programa !== filtroPrograma) return false;
      if (filtroFase) {
        const faseActual = item.ciclo.faseMetodologia || 'sin-definir';
        if (faseActual !== filtroFase) return false;
      }
      if (filtroCoach && !item.coachNombre.toLowerCase().includes(filtroCoach)) return false;
      return true;
    })
    .forEach(({ alumno, ciclo, nombreCompleto, coachNombre }) => {
      const fase = FASE_LABELS[ciclo.faseMetodologia] || 'Sin definir';
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><img src="${escaparHtml(alumno.fotoUrl || PLACEHOLDER_FOTO_PERFIL)}" alt="" style="width:28px; height:28px; border-radius:50%; object-fit:cover;"></td>
        <td>${escaparHtml(nombreCompleto)}</td>
        <td>${textoPrograma(programaLabel(ciclo.programa), ciclo)}</td>
        <td>${fase}</td>
        <td>${escaparHtml(coachNombre)}</td>
        <td><span class="badge badge--activo">Activo</span></td>
        <td><button class="btn btn--ghost btn-ver-mas-alumno" style="font-size:11px; padding:4px 8px;">Ver más</button></td>`;
      tbody.appendChild(tr);

      let filaDetalle = null;
      tr.querySelector('.btn-ver-mas-alumno').addEventListener('click', () => {
        if (filaDetalle) { filaDetalle.remove(); filaDetalle = null; return; }
        filaDetalle = document.createElement('tr');
        filaDetalle.innerHTML = renderDetalleAlumnoMentor(alumno, ciclo);
        tr.insertAdjacentElement('afterend', filaDetalle);
      });
    });
}

['filtro-mentor-nombre', 'filtro-mentor-coach'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', renderMatrizMentor);
});
['filtro-mentor-programa', 'filtro-mentor-fase'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('change', renderMatrizMentor);
});

document.querySelectorAll('.nav-item[data-nav="dashboard"]').forEach(item => {
  item.addEventListener('click', cargarDashboardMentor);
});
document.querySelectorAll('.nav-item[data-nav="alumnos"]').forEach(item => {
  item.addEventListener('click', cargarAlumnosMentor);
});

/* ============================================================
   MENTOR: mi perfil (foto + NPS resumido — el NPS real llega
   con las mentorías, en la próxima etapa)
   ============================================================ */
/* --- NPS general del mentor: SOLO evaluaciones de los últimos 60 días.
       (El NPS de cada sesión y todas las evaluaciones/comentarios
       históricos NO se tocan: siguen completos.) --- */
const NPS_VENTANA_DIAS = 60;

function calcularNpsResumenMentor(npsMentoriasData) {
  if (!npsMentoriasData) return { promedio: null, total: 0 };
  const desde = Date.now() - NPS_VENTANA_DIAS * 24 * 60 * 60 * 1000;
  const todasLasEntradas = Object.values(npsMentoriasData).flatMap(m => Object.values(m || {}));
  const puntajes = todasLasEntradas
    .filter(e => e && typeof e.createdAt === 'number' && e.createdAt >= desde)
    .map(e => e.puntaje)
    .filter(p => typeof p === 'number');
  if (!puntajes.length) return { promedio: null, total: 0 };
  return { promedio: puntajes.reduce((a, b) => a + b, 0) / puntajes.length, total: puntajes.length };
}

function textoNpsGeneral(promedio, total, vacio) {
  return promedio !== null ? `${promedio.toFixed(1)} ★ (${total}) · 60 días` : vacio;
}

function escaparHtmlMentores(texto) {
  return String(texto == null ? '' : texto)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* --- Lista de evaluaciones de una sesión (anónimas): puntaje + fecha + comentario --- */
function renderEntradasNps(entradas) {
  const lista = [...entradas].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (!lista.length) return '<p class="text-soft" style="font-size:13px; margin:0;">Aún no hay evaluaciones.</p>';
  return lista.map(e => {
    const fecha = e.createdAt ? new Date(e.createdAt).toLocaleDateString('es-CL') : '';
    return `
      <div style="padding:8px 0; border-bottom:0.5px solid var(--border); font-size:13px;">
        <strong>${typeof e.puntaje === 'number' ? e.puntaje : '—'} / 10</strong>
        <span class="text-soft" style="font-size:11px; margin-left:8px;">${fecha}</span>
        ${e.comentario ? `<p style="margin:4px 0 0; white-space:pre-wrap;">${escaparHtmlMentores(e.comentario)}</p>` : ''}
      </div>`;
  }).join('');
}

// Guarda en la carpeta privada y borra la copia antigua del perfil, de una sola vez.
function guardarDatoPrivado(uid, campo, valor) {
  return update(ref(db), {
    [`mentorPrivado/${uid}/${campo}`]: valor,
    [`usuarios/${uid}/${campo}`]: null
  });
}

export async function cargarPerfilMentor() {
  if (getCurrentRole() !== 'mentor') return;
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  const preview = document.getElementById('mentor-foto-preview');
  if (!uid || !preview) return;

  const [usuarioSnap, npsSnap, privadoSnap] = await Promise.all([
    get(ref(db, `usuarios/${uid}`)),
    get(ref(db, `npsMentorias/${uid}`)),
    get(ref(db, `mentorPrivado/${uid}`)).catch(() => null)
  ]);
  // Lo privado vive en mentorPrivado/ (usuarios/ lo pueden leer los alumnos).
  const datos = { ...(usuarioSnap.val() || {}), ...((privadoSnap && privadoSnap.val()) || {}) };
  preview.src = datos.fotoUrl || PLACEHOLDER_FOTO_PERFIL;

  const previewIA = document.getElementById('mentor-foto-ia-preview');
  if (previewIA) previewIA.src = datos.fotoIA || PLACEHOLDER_FOTO_PERFIL;

  const instruccionesEl = document.getElementById('mentor-instrucciones-estilo');
  const instruccionesTextoEl = document.getElementById('mentor-instrucciones-texto');
  const campoInstruccionesEl = document.getElementById('campo-instrucciones-estilo');
  const btnGuardarInstruccionesEl = document.getElementById('btn-guardar-instrucciones-mentor');
  const btnEditarInstruccionesEl = document.getElementById('btn-editar-instrucciones-mentor');
  if (instruccionesEl) {
    const valorInstrucciones = datos.instruccionesEstilo || '';
    instruccionesEl.value = valorInstrucciones;
    const hayInstrucciones = !!valorInstrucciones.trim();
    if (instruccionesTextoEl) {
      instruccionesTextoEl.textContent = valorInstrucciones;
      instruccionesTextoEl.classList.toggle('hidden', !hayInstrucciones);
    }
    if (campoInstruccionesEl) campoInstruccionesEl.classList.toggle('hidden', hayInstrucciones);
    if (btnGuardarInstruccionesEl) btnGuardarInstruccionesEl.classList.toggle('hidden', hayInstrucciones);
    if (btnEditarInstruccionesEl) btnEditarInstruccionesEl.classList.toggle('hidden', !hayInstrucciones);
  }

  const { promedio, total } = calcularNpsResumenMentor(npsSnap.exists() ? npsSnap.val() : null);
  const npsEl = document.getElementById('mentor-nps-resumen');
  if (npsEl) npsEl.textContent = promedio !== null ? textoNpsGeneral(promedio, total, '') : 'Sin evaluaciones en los últimos 60 días';

  const bioTextarea = document.getElementById('mentor-bio');
  const bioTexto = document.getElementById('mentor-bio-texto');
  const btnGuardarBio = document.getElementById('btn-guardar-bio-mentor');
  const btnEditarBio = document.getElementById('btn-editar-bio-mentor');
  if (bioTextarea) {
    bioTextarea.value = datos.bio || '';
    const tieneBio = !!(datos.bio && datos.bio.trim());
    if (bioTexto) {
      bioTexto.textContent = datos.bio || 'Aún no has escrito tu presentación.';
      bioTexto.classList.toggle('hidden', !tieneBio);
    }
    bioTextarea.classList.toggle('hidden', tieneBio);
    bioTextarea.disabled = tieneBio;
    if (btnGuardarBio) btnGuardarBio.classList.toggle('hidden', tieneBio);
    if (btnEditarBio) btnEditarBio.classList.toggle('hidden', !tieneBio);
  }

  const infoPrivadaTextarea = document.getElementById('mentor-info-privada');
  const infoPrivadaTexto = document.getElementById('mentor-info-privada-texto');
  const btnGuardarInfoPrivada = document.getElementById('btn-guardar-info-privada-mentor');
  const btnEditarInfoPrivada = document.getElementById('btn-editar-info-privada-mentor');
  if (infoPrivadaTextarea) {
    infoPrivadaTextarea.value = datos.infoEntrenamientoIA || '';
    const tieneInfoPrivada = !!(datos.infoEntrenamientoIA && datos.infoEntrenamientoIA.trim());
    if (infoPrivadaTexto) {
      infoPrivadaTexto.textContent = datos.infoEntrenamientoIA || 'Aún no has agregado nada acá.';
      infoPrivadaTexto.classList.toggle('hidden', !tieneInfoPrivada);
    }
    infoPrivadaTextarea.classList.toggle('hidden', tieneInfoPrivada);
    infoPrivadaTextarea.disabled = tieneInfoPrivada;
    if (btnGuardarInfoPrivada) btnGuardarInfoPrivada.classList.toggle('hidden', tieneInfoPrivada);
    if (btnEditarInfoPrivada) btnEditarInfoPrivada.classList.toggle('hidden', !tieneInfoPrivada);
  }

  const temasInput = document.getElementById('mentor-temas-input');
  const temasListaEl = document.getElementById('mentor-temas-lista');
  const btnEditarTemas = document.getElementById('btn-editar-temas-mentor');
  const btnGuardarTemasEl = document.getElementById('btn-guardar-temas-mentor');
  if (temasInput) {
    const temasArray = Array.isArray(datos.temasBox) ? datos.temasBox : [];
    temasInput.value = temasArray.join(', ');

    const hayTemasGuardados = temasArray.length > 0;
    if (temasListaEl) {
      if (hayTemasGuardados) {
        const primeras3 = temasArray.slice(0, 3);
        const resto = temasArray.slice(3);
        temasListaEl.innerHTML = `<strong>En Sesiones en Vivo se ve:</strong> ${primeras3.join(', ')}` +
          (resto.length ? `<br><strong>También disponibles para filtros:</strong> ${resto.join(', ')}` : '');
      }
      temasListaEl.classList.toggle('hidden', !hayTemasGuardados);
    }
    temasInput.classList.toggle('hidden', hayTemasGuardados);
    if (btnGuardarTemasEl) btnGuardarTemasEl.classList.toggle('hidden', hayTemasGuardados);
    if (btnEditarTemas) btnEditarTemas.classList.toggle('hidden', !hayTemasGuardados);
  }

  // --- Sugerencias del director: el mentor las ve acá y decide si las acepta ---
  const sugerenciasCont = document.getElementById('mentor-sugerencias-director-cont');
  const sugerenciasListaEl = document.getElementById('mentor-sugerencias-director-lista');
  if (sugerenciasCont && sugerenciasListaEl) {
    const uidMentorActual = auth.currentUser ? auth.currentUser.uid : null;
    if (uidMentorActual) {
      const sugerenciasSnap = await get(ref(db, `sugerenciasTemas/${uidMentorActual}`));
      const sugerencias = sugerenciasSnap.exists()
        ? Object.entries(sugerenciasSnap.val()).filter(([, s]) => s.estado === 'pendiente')
        : [];
      sugerenciasCont.classList.toggle('hidden', sugerencias.length === 0);
      sugerenciasListaEl.innerHTML = sugerencias.map(([id, s]) => `
        <div class="flex-between" data-sugerencia-id="${id}" style="padding:8px 0; border-bottom:0.5px solid var(--border);">
          <span style="font-size:13px;">${escaparHtml(s.texto)}</span>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn btn--primary btn-aceptar-sugerencia" style="font-size:11px; padding:4px 10px;">Aceptar</button>
            <button type="button" class="btn btn--ghost btn-rechazar-sugerencia" style="font-size:11px; padding:4px 10px;">Rechazar</button>
          </div>
        </div>`).join('');

      sugerenciasListaEl.querySelectorAll('.btn-aceptar-sugerencia').forEach(btn => {
        btn.addEventListener('click', async () => {
          const fila = btn.closest('[data-sugerencia-id]');
          const id = fila.dataset.sugerenciaId;
          const texto = fila.querySelector('span').textContent;
          btn.disabled = true;
          try {
            const actualSnap = await get(ref(db, `usuarios/${uidMentorActual}/temasBox`));
            const actual = actualSnap.exists() ? actualSnap.val() : [];
            await update(ref(db, `usuarios/${uidMentorActual}`), { temasBox: [...actual, texto] });
            await update(ref(db, `sugerenciasTemas/${uidMentorActual}/${id}`), { estado: 'aceptada' });
            await cargarPerfilMentor();
          } catch (err) {
            alert('No se pudo aceptar. Intenta de nuevo.');
            btn.disabled = false;
          }
        });
      });
      sugerenciasListaEl.querySelectorAll('.btn-rechazar-sugerencia').forEach(btn => {
        btn.addEventListener('click', async () => {
          const fila = btn.closest('[data-sugerencia-id]');
          const id = fila.dataset.sugerenciaId;
          btn.disabled = true;
          try {
            await update(ref(db, `sugerenciasTemas/${uidMentorActual}/${id}`), { estado: 'rechazada' });
            await cargarPerfilMentor();
          } catch (err) {
            alert('No se pudo rechazar. Intenta de nuevo.');
            btn.disabled = false;
          }
        });
      });
    }
  }

  // --- Horario Recurrente (informativo, independiente de las sesiones agendadas) ---
  const horarioRecDia = document.getElementById('mentor-horario-recurrente-dia');
  const horarioRecHora = document.getElementById('mentor-horario-recurrente-hora');
  const horarioRecCampos = document.getElementById('mentor-horario-recurrente-campos');
  const horarioRecTexto = document.getElementById('mentor-horario-recurrente-texto');
  const btnEditarHorarioRec = document.getElementById('btn-editar-horario-recurrente');
  const btnGuardarHorarioRec = document.getElementById('btn-guardar-horario-recurrente');
  if (horarioRecDia && horarioRecHora) {
    const hr = datos.horarioRecurrente || {};
    horarioRecDia.value = hr.dia || '';
    horarioRecHora.value = hr.hora || '';

    const yaGuardado = !!(hr.dia && hr.hora);
    if (horarioRecTexto) {
      horarioRecTexto.textContent = yaGuardado ? `${hr.dia}, ${hr.hora} hrs. ${hr.zonaCreador ? banderaDeZona(hr.zonaCreador) : ''}` : '';
      horarioRecTexto.classList.toggle('hidden', !yaGuardado);
    }
    if (horarioRecCampos) horarioRecCampos.classList.toggle('hidden', yaGuardado);
    if (btnGuardarHorarioRec) btnGuardarHorarioRec.classList.toggle('hidden', yaGuardado);
    if (btnEditarHorarioRec) btnEditarHorarioRec.classList.toggle('hidden', !yaGuardado);
  }
}

const btnEditarTemasMentor = document.getElementById('btn-editar-temas-mentor');
if (btnEditarTemasMentor) {
  btnEditarTemasMentor.addEventListener('click', () => {
    document.getElementById('mentor-temas-lista').classList.add('hidden');
    document.getElementById('mentor-temas-input').classList.remove('hidden');
    document.getElementById('btn-guardar-temas-mentor').classList.remove('hidden');
    btnEditarTemasMentor.classList.add('hidden');
  });
}

function parsearTemasTexto(texto) {
  return texto.split(',').map(t => t.trim()).filter(Boolean);
}

const btnGuardarTemasMentor = document.getElementById('btn-guardar-temas-mentor');
if (btnGuardarTemasMentor) {
  btnGuardarTemasMentor.addEventListener('click', async () => {
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    if (!uid) return;
    const errorEl = document.getElementById('mentor-temas-error');
    errorEl.classList.add('hidden');

    const temas = parsearTemasTexto(document.getElementById('mentor-temas-input').value);
    const conMasDeDosPalabras = temas.filter(t => t.split(/\s+/).length > 2);
    if (conMasDeDosPalabras.length) {
      errorEl.textContent = `Estas temáticas tienen más de 2 palabras — acórtalas: ${conMasDeDosPalabras.join(', ')}`;
      errorEl.classList.remove('hidden');
      return;
    }

    btnGuardarTemasMentor.disabled = true;
    try {
      await update(ref(db, `usuarios/${uid}`), { temasBox: temas });
      await cargarPerfilMentor();
    } finally {
      btnGuardarTemasMentor.disabled = false;
    }
  });
}

const btnGuardarBioMentor = document.getElementById('btn-guardar-bio-mentor');
if (btnGuardarBioMentor) {
  btnGuardarBioMentor.addEventListener('click', async () => {
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    const bio = document.getElementById('mentor-bio').value.trim();
    if (!uid || !bio) { alert('Escribe tu presentación antes de guardar.'); return; }
    btnGuardarBioMentor.disabled = true;
    try {
      await update(ref(db, `usuarios/${uid}`), { bio });
      await cargarPerfilMentor();
    } finally {
      btnGuardarBioMentor.disabled = false;
    }
  });
}

const btnEditarBioMentor = document.getElementById('btn-editar-bio-mentor');
if (btnEditarBioMentor) {
  btnEditarBioMentor.addEventListener('click', () => {
    document.getElementById('mentor-bio-texto').classList.add('hidden');
    document.getElementById('mentor-bio').classList.remove('hidden');
    document.getElementById('mentor-bio').disabled = false;
    document.getElementById('btn-guardar-bio-mentor').classList.remove('hidden');
    btnEditarBioMentor.classList.add('hidden');
  });
}

const btnGuardarInfoPrivadaMentor = document.getElementById('btn-guardar-info-privada-mentor');
if (btnGuardarInfoPrivadaMentor) {
  btnGuardarInfoPrivadaMentor.addEventListener('click', async () => {
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    const infoEntrenamientoIA = document.getElementById('mentor-info-privada').value.trim();
    if (!uid || !infoEntrenamientoIA) { alert('Escribe algo antes de guardar.'); return; }
    btnGuardarInfoPrivadaMentor.disabled = true;
    try {
      await guardarDatoPrivado(uid, 'infoEntrenamientoIA', infoEntrenamientoIA);
      await cargarPerfilMentor();
    } finally {
      btnGuardarInfoPrivadaMentor.disabled = false;
    }
  });
}

const btnEditarInfoPrivadaMentor = document.getElementById('btn-editar-info-privada-mentor');
if (btnEditarInfoPrivadaMentor) {
  btnEditarInfoPrivadaMentor.addEventListener('click', () => {
    document.getElementById('mentor-info-privada-texto').classList.add('hidden');
    document.getElementById('mentor-info-privada').classList.remove('hidden');
    document.getElementById('mentor-info-privada').disabled = false;
    document.getElementById('btn-guardar-info-privada-mentor').classList.remove('hidden');
    btnEditarInfoPrivadaMentor.classList.add('hidden');
  });
}

const btnCambiarFotoMentor = document.getElementById('btn-cambiar-foto-mentor');
const inputFotoMentor = document.getElementById('mentor-foto-input');
if (btnCambiarFotoMentor && inputFotoMentor) {
  btnCambiarFotoMentor.addEventListener('click', () => { if (!btnCambiarFotoMentor.disabled) inputFotoMentor.click(); });
  inputFotoMentor.addEventListener('change', async () => {
    const file = inputFotoMentor.files[0];
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    if (!file || !uid) return;
    btnCambiarFotoMentor.disabled = true;
    const textoOriginal = btnCambiarFotoMentor.textContent;
    btnCambiarFotoMentor.textContent = 'Subiendo...';
    try {
      const archivoRef = storageRef(storage, `fotos-perfil/${uid}`);
      await uploadBytes(archivoRef, file);
      const url = await getDownloadURL(archivoRef);
      await update(ref(db, `usuarios/${uid}`), { fotoUrl: url });
      document.getElementById('mentor-foto-preview').src = url;
    } catch (err) {
      alert('No se pudo subir la foto. Intenta de nuevo.');
    } finally {
      btnCambiarFotoMentor.disabled = false;
      btnCambiarFotoMentor.textContent = textoOriginal;
      inputFotoMentor.value = '';
    }
  });
}

export { cargarMentoresView };

/* ============================================================
   MENTOR: Mis Mentorías (crear con link de acceso + link de NPS
   por sesión, automático)
   ============================================================ */
function construirLinkNpsMentoria(mentorId, mentoriaId, tema) {
  const url = new URL('nps-mentoria.html', 'https://alumnos.somosuneq.com/');
  url.searchParams.set('mentor', mentorId);
  url.searchParams.set('mentoria', mentoriaId);
  url.searchParams.set('tema', tema);
  return url.href;
}

export async function actualizarNotificacionesMentor() {
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (!uid || getCurrentRole() !== 'mentor') return;

  const [boxSnap, boxBeginSnap, preguntasVivoSnap] = await Promise.all([
    get(ref(db, `box/${uid}`)),
    get(ref(db, 'boxBegin')),
    get(ref(db, `preguntasVivo/${uid}`))
  ]);

  const hayBoxIA = boxSnap.exists() && Object.values(boxSnap.val()).some(p => p.respuesta && p.respuesta.estadoRevision === 'sin_revisar');
  const hayBoxBegin = boxBeginSnap.exists() && Object.values(boxBeginSnap.val()).some(p => !p.respuesta);
  let hayVivoSinRevisar = false;
  if (preguntasVivoSnap.exists()) {
    Object.values(preguntasVivoSnap.val()).forEach(mentoria => {
      if (Object.values(mentoria || {}).some(p => !p.revisada)) hayVivoSinRevisar = true;
    });
  }

  document.querySelector('.nav-item[data-nav="box-consultas"]')?.classList.toggle('tiene-notificacion', hayBoxIA || hayBoxBegin);
  document.querySelector('.nav-item[data-nav="dashboard"]')?.classList.toggle('tiene-notificacion', hayVivoSinRevisar);
}

async function cargarMentoriasView() {
  if (getCurrentRole() !== 'mentor') return;
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  const tbody = document.getElementById('tabla-mentorias-body');
  if (!uid || !tbody) return;

  const [mentoriasSnap, npsSnap, asistenciaSnap] = await Promise.all([
    get(ref(db, `mentorias/${uid}`)),
    get(ref(db, `npsMentorias/${uid}`)),
    get(ref(db, `asistenciaVivo/mentorias/${uid}`)).catch(() => null)
  ]);
  const asistencias = asistenciaSnap && asistenciaSnap.exists() ? asistenciaSnap.val() : {};
  const mentorias = mentoriasSnap.exists() ? mentoriasSnap.val() : {};
  const npsTodas = npsSnap.exists() ? npsSnap.val() : {};

  // Las propias más las que dicta junto a otra persona (están guardadas bajo quien las creó).
  const propias = Object.entries(mentorias).map(([mentoriaId, m]) => ({
    ownerUid: uid, ownerNombre: '', mentoriaId, m,
    entradas: Object.values(npsTodas[mentoriaId] || {}),
    asistentes: Object.keys(asistencias[mentoriaId] || {}).length
  }));
  const compartidas = await Promise.all((await mentoriasComoCoanfitrion(uid)).map(async (c) => {
    const [n, a] = await Promise.all([
      get(ref(db, `npsMentorias/${c.ownerUid}/${c.mentoriaId}`)).catch(() => null),
      get(ref(db, `asistenciaVivo/mentorias/${c.ownerUid}/${c.mentoriaId}`)).catch(() => null)
    ]);
    return {
      ...c,
      entradas: n && n.exists() ? Object.values(n.val()) : [],
      asistentes: a && a.exists() ? Object.keys(a.val()).length : 0
    };
  }));

  tbody.innerHTML = '';
  [...propias, ...compartidas]
    .sort((a, b) => (b.m.fecha || '').localeCompare(a.m.fecha || ''))
    .forEach(({ ownerUid, ownerNombre, mentoriaId, m, entradas, asistentes }) => {
      const esPropia = ownerUid === uid;
      const con = esPropia ? m.coanfitrionNombre : ownerNombre;
      const puntajes = entradas.map(e => e.puntaje).filter(p => typeof p === 'number');
      const promedioTexto = puntajes.length
        ? `${(puntajes.reduce((a, b) => a + b, 0) / puntajes.length).toFixed(1)} ★ (${puntajes.length})`
        : '—';

      const tr = document.createElement('tr');
      const estadoMentoria = m.estado === 'dictada' ? 'dictada' : (m.estado === 'no_dictada' ? 'no_dictada' : '');
      tr.innerHTML = `
        <td>${formatFechaCorta(m.fecha)}${badgeExclusivaMentoria(m)}${con ? `<br><span class="text-soft" style="font-size:11px;">Con ${escaparHtml(con)}</span>` : ''}</td>
        <td>${m.inicioTimestamp ? formatearHorarioParaTabla(m.inicioTimestamp) : (m.hora || '—')}</td>
        <td>${m.link ? `<a href="${m.link}" target="_blank" rel="noopener">Ir al link</a>` : '—'}</td>
        <td>${promedioTexto}${entradas.length ? '<br><button class="btn btn--ghost btn-ver-comentarios-nps" style="font-size:11px; padding:4px 8px; margin-top:4px;">Ver comentarios</button>' : ''}</td>
        <td>
          ${m.sesion ? '<span class="badge badge--activo" style="font-size:10px;">✓ Publicada</span><br>' : ''}
          ${m.resumenUrl ? `<a href="${(m.sesion && m.sesion.resumenPdfUrl) || m.resumenUrl}" target="_blank" rel="noopener">Ver Resumen ↗</a><br>` : ''}
          ${estadoMentoria === 'no_dictada' ? '—' : !esPropia ? `<span class="text-soft" style="font-size:11px;">La sube ${escaparHtml(ownerNombre)}</span>` : `<button class="btn btn--ghost btn-subir-sesion" style="font-size:11px; padding:4px 8px; margin-top:4px;">${m.sesion ? 'Editar sesión' : 'Subir sesión'}</button>`}
        </td>
        <td><button class="btn btn--ghost btn-ver-preguntas-vivo" style="font-size:11px; padding:4px 8px;">Ver Preguntas</button></td>
        <td>${botonAsistenciaHtml(asistentes)}</td>
        <td><button class="btn btn--ghost btn-copiar-link-nps-mentoria" style="font-size:11px; padding:4px 8px;">Copiar Link NPS</button></td>
        <td>
          ${estadoMentoria === 'dictada'
            ? '<span class="badge badge--activo" style="font-size:11px;">✓ Dictada</span>'
            : estadoMentoria === 'no_dictada'
              ? '<span class="badge badge--impaga" style="font-size:11px;">✓ No Dictada</span>'
              : `<div style="display:flex; gap:6px; flex-wrap:wrap;">
                   <button class="btn btn--ghost btn-marcar-dictada" style="font-size:11px; padding:4px 8px;">Marcar Dictada</button>
                   <button class="btn btn--ghost btn-toggle-no-dictada" style="font-size:11px; padding:4px 8px; color:#C0392B;">Marcar No Dictada</button>
                 </div>`}
        </td>`;
      tbody.appendChild(tr);

      const cambiarEstadoMentoria = async (nuevoEstado, textoConfirmacion) => {
        if (!confirm(textoConfirmacion)) return;
        await update(ref(db, `mentorias/${ownerUid}/${mentoriaId}`), { estado: nuevoEstado });
        await cargarMentoriasView();
      };
      const btnDictada = tr.querySelector('.btn-marcar-dictada');
      if (btnDictada) btnDictada.addEventListener('click', () => cambiarEstadoMentoria('dictada',
        '¿Marcar esta sesión como "Dictada"? Una vez marcada queda bloqueada y no podrás cambiarla.'));
      const btnNoDictada = tr.querySelector('.btn-toggle-no-dictada');
      if (btnNoDictada) btnNoDictada.addEventListener('click', () => cambiarEstadoMentoria('no_dictada',
        '¿Marcar esta sesión como "No Dictada"? Una vez marcada queda bloqueada y no podrás cambiarla. Si necesitas agendarla de nuevo, tendrás que crear una mentoría nueva.'));

      tr.querySelector('.btn-asistencia-vivo').addEventListener('click', () => abrirAsistenciaVivo({
        tipo: 'mentorias', ownerUid, sesionId: mentoriaId, fecha: m.fecha,
        alGuardar: (n) => { tr.querySelector('.asistencia-vivo-contador').textContent = textoAsistentes(n); }
      }));

      let filaComentariosNps = null;
      const btnComentariosNps = tr.querySelector('.btn-ver-comentarios-nps');
      if (btnComentariosNps) btnComentariosNps.addEventListener('click', () => {
        if (filaComentariosNps) { filaComentariosNps.remove(); filaComentariosNps = null; return; }
        filaComentariosNps = document.createElement('tr');
        filaComentariosNps.innerHTML = `<td colspan="9" style="background:#F7F8FA; padding:14px 16px;">${renderEntradasNps(entradas)}</td>`;
        tr.insertAdjacentElement('afterend', filaComentariosNps);
      });

      let filaPreguntasVivo = null;
      tr.querySelector('.btn-ver-preguntas-vivo').addEventListener('click', async () => {
        if (filaPreguntasVivo) { filaPreguntasVivo.remove(); filaPreguntasVivo = null; return; }
        const snap = await get(ref(db, `preguntasVivo/${ownerUid}/${mentoriaId}`));
        const preguntasObj = snap.exists() ? snap.val() : {};
        const preguntas = Object.entries(preguntasObj).sort((a, b) => a[1].createdAt - b[1].createdAt);
        filaPreguntasVivo = document.createElement('tr');
        filaPreguntasVivo.innerHTML = `
          <td colspan="9" style="background:#F7F8FA; padding:14px 16px;">
            ${preguntas.length ? preguntas.map(([preguntaId, p]) => `
              <div class="pregunta-vivo-item" data-pregunta-id="${preguntaId}" style="padding:8px 0; border-bottom:0.5px solid var(--border); font-size:13px;">
                <strong>${escaparHtml(p.alumnoNombre || 'Alumno')}</strong>
                <p class="texto-alumno" style="margin:4px 0;">${textoAlumnoAHtml(p.texto || '')}</p>
                ${renderAdjuntosMentor(p.archivos, p.imagenes)}
                ${p.revisada
                  ? '<span class="badge badge--activo" style="font-size:10px;">✓ Revisada</span>'
                  : '<button type="button" class="btn btn--ghost btn-marcar-revisada" style="font-size:11px; padding:3px 8px;">Marcar Revisada</button>'}
              </div>`).join('') : '<p class="text-soft" style="font-size:13px;">Aún no hay preguntas para esta sesión.</p>'}
          </td>`;
        tr.insertAdjacentElement('afterend', filaPreguntasVivo);

        filaPreguntasVivo.querySelectorAll('.btn-marcar-revisada').forEach(btn => {
          btn.addEventListener('click', async () => {
            const item = btn.closest('.pregunta-vivo-item');
            const preguntaId = item.dataset.preguntaId;
            btn.disabled = true;
            try {
              await update(ref(db, `preguntasVivo/${ownerUid}/${mentoriaId}/${preguntaId}`), { revisada: true });
              btn.outerHTML = '<span class="badge badge--activo" style="font-size:10px;">✓ Revisada</span>';
              await actualizarNotificacionesMentor();
            } catch (err) {
              alert('No se pudo marcar. Intenta de nuevo.');
              btn.disabled = false;
            }
          });
        });
      });

      const btnSubirSesion = tr.querySelector('.btn-subir-sesion');
      if (btnSubirSesion) btnSubirSesion.addEventListener('click', () => abrirSubirSesion({ mentoriaId, mentoria: m, alPublicar: cargarMentoriasView }));

      tr.querySelector('.btn-copiar-link-nps-mentoria').addEventListener('click', () => {
        const url = construirLinkNpsMentoria(ownerUid, mentoriaId, '');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url)
            .then(() => alert('Link copiado — mándalo a los asistentes al terminar la sesión.'))
            .catch(() => prompt('Copia este link manualmente:', url));
        } else {
          prompt('Copia este link manualmente:', url);
        }
      });
    });
}

/* ============================================================
   Horarios multi-zona: cada quien agenda en SU hora local (la que
   ya tiene configurada su dispositivo, se detecta sola), y a quien
   sea que lo mire después (mentor, coach, alumno, director, en
   cualquier zona) se le muestra convertido a su propia hora, con
   la de Chile siempre visible como referencia fija (🇨🇱).
   Guardamos inicioTimestamp (instante exacto, sin ambigüedad) +
   zonaCreador, además de fecha/hora en su equivalente Chile (para
   que el resto del sistema, que ya asumía Chile, siga funcionando
   igual sin tocarlo).
   ============================================================ */
function zonaHorariaLocal() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// Mapa de zona horaria (IANA) → código de país, cubriendo todo el
// continente americano (norte, centro, sur y caribe). Lo que no
// calce con ningún país de la tabla muestra 🌍 en vez de arriesgar
// una bandera equivocada.
const ZONA_A_PAIS = {
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US',
  'America/Anchorage': 'US', 'Pacific/Honolulu': 'US', 'America/Phoenix': 'US', 'America/Detroit': 'US',
  'America/Indiana/Indianapolis': 'US', 'America/Boise': 'US',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA',
  'America/Halifax': 'CA', 'America/St_Johns': 'CA', 'America/Regina': 'CA',
  'America/Mexico_City': 'MX', 'America/Cancun': 'MX', 'America/Tijuana': 'MX', 'America/Monterrey': 'MX',
  'America/Chihuahua': 'MX', 'America/Hermosillo': 'MX', 'America/Mazatlan': 'MX', 'America/Merida': 'MX',
  'America/Guatemala': 'GT', 'America/Belize': 'BZ', 'America/Tegucigalpa': 'HN', 'America/El_Salvador': 'SV',
  'America/Managua': 'NI', 'America/Costa_Rica': 'CR', 'America/Panama': 'PA',
  'America/Havana': 'CU', 'America/Santo_Domingo': 'DO', 'America/Port-au-Prince': 'HT',
  'America/Jamaica': 'JM', 'America/Puerto_Rico': 'PR', 'America/Nassau': 'BS',
  'America/Barbados': 'BB', 'America/Port_of_Spain': 'TT',
  'America/Bogota': 'CO', 'America/Caracas': 'VE', 'America/Guayaquil': 'EC', 'America/Lima': 'PE',
  'America/La_Paz': 'BO', 'America/Santiago': 'CL', 'America/Punta_Arenas': 'CL',
  'America/Argentina/Buenos_Aires': 'AR', 'America/Argentina/Cordoba': 'AR', 'America/Argentina/Mendoza': 'AR',
  'America/Argentina/Salta': 'AR', 'America/Argentina/Ushuaia': 'AR', 'America/Argentina/Rio_Gallegos': 'AR',
  'America/Asuncion': 'PY', 'America/Montevideo': 'UY',
  'America/Sao_Paulo': 'BR', 'America/Manaus': 'BR', 'America/Recife': 'BR', 'America/Fortaleza': 'BR',
  'America/Bahia': 'BR', 'America/Belem': 'BR', 'America/Cuiaba': 'BR', 'America/Campo_Grande': 'BR',
  'America/Porto_Velho': 'BR', 'America/Boa_Vista': 'BR', 'America/Rio_Branco': 'BR', 'America/Araguaina': 'BR', 'America/Maceio': 'BR',
  'America/Guyana': 'GY', 'America/Paramaribo': 'SR', 'America/Cayenne': 'GF'
};
function banderaDeZona(zona) {
  const codigo = ZONA_A_PAIS[zona];
  if (!codigo) return '🌍';
  return codigo.replace(/./g, c => String.fromCodePoint(127397 + c.charCodeAt(0)));
}

function fechaHoraChileDesdeInstante(fechaObj) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(fechaObj);
  const obtener = (tipo) => partes.find(p => p.type === tipo)?.value || '';
  return { fecha: `${obtener('year')}-${obtener('month')}-${obtener('day')}`, hora: `${obtener('hour')}:${obtener('minute')}` };
}

function formatearHoraEnZona(fechaObj, zona) {
  return new Intl.DateTimeFormat('es-CL', { timeZone: zona, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(fechaObj);
}

// Versión compacta para celdas de tabla: solo la hora (sin fecha, esa
// ya va en la columna de al lado), con la de Chile siempre visible.
function formatearHorarioParaTabla(timestampMs) {
  const fechaObj = new Date(timestampMs);
  const soloHora = (zona) => new Intl.DateTimeFormat('es-CL', { timeZone: zona, hour: '2-digit', minute: '2-digit', hour12: false }).format(fechaObj);
  const zonaViewer = zonaHorariaLocal();
  if (zonaViewer === 'America/Santiago') return `${soloHora(zonaViewer)} 🇨🇱`;
  return `${soloHora(zonaViewer)} ${banderaDeZona(zonaViewer)} · ${soloHora('America/Santiago')} 🇨🇱`;
}

// Muestra "Estás agendando a las X tu hora (zona) → equivale a las Y hora Chile"
// apenas se llenan fecha+hora, ANTES de guardar.
function conectarPreviewHorario(idFecha, idHora, idPreview) {
  const inputFecha = document.getElementById(idFecha);
  const inputHora = document.getElementById(idHora);
  const preview = document.getElementById(idPreview);
  if (!inputFecha || !inputHora || !preview) return;

  const actualizar = () => {
    if (!inputFecha.value || !inputHora.value) { preview.classList.add('hidden'); return; }
    const fechaObj = new Date(`${inputFecha.value}T${inputHora.value}`);
    if (isNaN(fechaObj.getTime())) { preview.classList.add('hidden'); return; }
    const zona = zonaHorariaLocal();
    if (zona === 'America/Santiago') {
      preview.textContent = `🇨🇱 ${formatearHoraEnZona(fechaObj, zona)} hora Chile.`;
    } else {
      preview.textContent = `Estás agendando a las ${inputHora.value} ${banderaDeZona(zona)} tu hora (${zona.split('/').pop().replace('_', ' ')}) → equivale a las ${formatearHoraEnZona(fechaObj, 'America/Santiago')} 🇨🇱 hora Chile.`;
    }
    preview.classList.remove('hidden');
  };
  inputFecha.addEventListener('input', actualizar);
  inputHora.addEventListener('input', actualizar);
}
conectarPreviewHorario('mentoria-fecha', 'mentoria-hora', 'mentoria-preview-horario');

/* Sesiones que dictan dos personas: la guarda quien la crea, con coanfitrionId/coanfitrionNombre. */
async function otrosMentores(uid, soloDireccion = false) {
  const snap = await get(ref(db, 'usuarios'));
  return Object.entries(snap.exists() ? snap.val() : {})
    .filter(([id, u]) => id !== uid && u.activo !== false && tieneRol(u, 'mentor') && (!soloDireccion || tieneRol(u, 'director')))
    .map(([id, u]) => [id, u.nombre || u.email || 'Mentor'])
    .sort((a, b) => a[1].localeCompare(b[1], 'es'));
}

async function mentoriasComoCoanfitrion(uid) {
  try {
    const mentores = await otrosMentores(uid);
    const snaps = await Promise.all(mentores.map(([id]) => get(ref(db, `mentorias/${id}`)).catch(() => null)));
    return mentores.flatMap(([ownerUid, ownerNombre], i) =>
      Object.entries(snaps[i] && snaps[i].exists() ? snaps[i].val() : {})
        .filter(([, m]) => m.coanfitrionId === uid)
        .map(([mentoriaId, m]) => ({ ownerUid, ownerNombre, mentoriaId, m })));
  } catch (err) {
    console.error('No se pudieron cargar las sesiones compartidas:', err);
    return [];
  }
}

const selectExclusivaMentoria = document.getElementById('mentoria-exclusiva');
if (selectExclusivaMentoria) {
  selectExclusivaMentoria.addEventListener('change', async () => {
    const campo = document.getElementById('campo-mentoria-coanfitrion');
    const select = document.getElementById('mentoria-coanfitrion');
    const esOpen = selectExclusivaMentoria.value === 'open';
    campo.classList.toggle('hidden', !esOpen);
    if (!esOpen) { select.value = ''; return; }
    if (select.options.length > 1 || !auth.currentUser) return;
    try {
      const mentores = await otrosMentores(auth.currentUser.uid, true);   // hoy la sesión compartida es entre Maca y Felipe (dirección)
      select.innerHTML = '<option value="">Solo yo</option>' + mentores.map(([id, n]) => `<option value="${escaparHtml(id)}">${escaparHtml(n)}</option>`).join('');
    } catch (err) {
      console.error('No se pudo cargar la lista de mentores:', err);
    }
  });
}

const btnAgregarMentoria = document.getElementById('btn-agregar-mentoria');
if (btnAgregarMentoria) {
  btnAgregarMentoria.addEventListener('click', async () => {
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    const fechaInput = document.getElementById('mentoria-fecha').value;
    const horaInput = document.getElementById('mentoria-hora').value;
    const link = document.getElementById('mentoria-link').value.trim();
    // '' = general (BEGIN/NEXT/eXIT); 'begin' u 'open' = exclusiva de ese nivel.
    const exclusivaPrograma = document.getElementById('mentoria-exclusiva').value;

    if (!uid || !fechaInput) {
      alert('Completa al menos la Fecha.');
      return;
    }

    btnAgregarMentoria.disabled = true;
    try {
      // La fecha/hora que escribió el mentor se interpreta en SU propia
      // zona (la de su dispositivo) — de ahí sacamos el instante exacto
      // y el equivalente en hora Chile para el resto del sistema.
      const inicioLocal = new Date(`${fechaInput}T${horaInput || '00:00'}`);
      const inicioTimestamp = inicioLocal.getTime();
      const zonaCreador = zonaHorariaLocal();
      const { fecha, hora } = fechaHoraChileDesdeInstante(inicioLocal);

      const selectCo = document.getElementById('mentoria-coanfitrion');
      const coId = exclusivaPrograma === 'open' ? selectCo.value : '';
      const nuevaRef = push(ref(db, `mentorias/${uid}`));
      await set(nuevaRef, { fecha, hora, inicioTimestamp, zonaCreador, link, exclusivaBegin: exclusivaPrograma === 'begin', exclusivaPrograma: exclusivaPrograma || null, coanfitrionId: coId || null, coanfitrionNombre: coId ? selectCo.selectedOptions[0].textContent : null, createdAt: Date.now() });
      selectCo.value = '';
      document.getElementById('campo-mentoria-coanfitrion').classList.add('hidden');

      document.getElementById('mentoria-fecha').value = '';
      document.getElementById('mentoria-hora').value = '';
      document.getElementById('mentoria-link').value = '';
      document.getElementById('mentoria-exclusiva').value = '';
      document.getElementById('mentoria-preview-horario').classList.add('hidden');

      await cargarMentoriasView();
    } finally {
      btnAgregarMentoria.disabled = false;
    }
  });
}

document.querySelectorAll('.nav-item[data-nav="dashboard"]').forEach(item => {
  item.addEventListener('click', cargarMentoriasView);
});

export { cargarMentoriasView };

/* ============================================================
   MENTOR: BOX Inteligente — recibe preguntas de alumnos y
   responde con texto, audio o imagen.
   ============================================================ */
const ESTADO_LABELS_BOX = { sin_revisar: 'Sin Revisar', confirmada: 'Confirmada', intervenida: 'Intervenida' };
const ESTADO_CLASES_BOX = { sin_revisar: 'badge--impaga', confirmada: 'badge--activo', intervenida: 'badge--activo' };

function renderRespuestaMentorIA(preguntaId, p, mentorId) {
  const r = p.respuesta;
  if (!r) return '<p class="text-soft" style="font-size:13px;">El Mentor IA todavía no responde esta pregunta.</p>';

  const ESTADO_LABELS = ESTADO_LABELS_BOX;
  const ESTADO_CLASES = ESTADO_CLASES_BOX;
  const estado = r.estadoRevision || 'sin_revisar';

  return `
    <div style="margin-top:8px; padding:10px; background:#F7F8FA; border-radius:8px;">
      <div class="flex-between" style="margin-bottom:6px;">
        <strong style="font-size:12px;">Respuesta del Mentor IA</strong>
        <span class="badge ${ESTADO_CLASES[estado]}" style="font-size:10px;">${ESTADO_LABELS[estado]}</span>
      </div>
      <p class="respuesta-texto-actual" style="margin:4px 0; white-space:pre-wrap;">${escaparHtml(r.texto || '')}</p>
      <div class="acciones-revision" style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
        <button type="button" class="btn btn--ghost btn-confirmar-respuesta" style="font-size:11px; padding:4px 8px;">✓ Confirmar sin cambios</button>
        <button type="button" class="btn btn--ghost btn-complementar-respuesta" style="font-size:11px; padding:4px 8px;">✏️ Complementar / Editar</button>
      </div>
    </div>`;
}

export async function cargarBoxMentor() {
  if (getCurrentRole() !== 'mentor') return;
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  const contenedor = document.getElementById('box-mentor-contenido');
  if (!uid || !contenedor) return;

  const [snap, propioSnap, alumnosSnap, ciclosSnap] = await Promise.all([
    get(ref(db, `box/${uid}`)),
    get(ref(db, `usuarios/${uid}/temasBox`)),
    // Solo para mostrar el programa: si fallan, las preguntas se ven igual.
    get(ref(db, 'alumnos')).catch(() => null),
    get(ref(db, 'ciclos')).catch(() => null)
  ]);
  const alumnosBox = alumnosSnap && alumnosSnap.exists() ? alumnosSnap.val() : {};
  const ciclosBox = ciclosSnap && ciclosSnap.exists() ? ciclosSnap.val() : {};
  const programaDeAlumno = alumnoId => {
    const ciclo = ciclosBox[alumnosBox[alumnoId]?.cicloActualId];
    return ciclo ? etiquetaProgramaHtml(ciclo.programa, programaLabel(ciclo.programa), ciclo.vitalicio === true) : '';
  };
  const preguntas = snap.exists() ? Object.entries(snap.val()) : [];
  const misTemasBox = propioSnap.exists() ? propioSnap.val() : [];
  preguntas.sort((a, b) => b[1].createdAt - a[1].createdAt);

  const filtroEstadoEl = document.getElementById('box-mentor-filtro-estado');
  const filtroAlumnoEl = document.getElementById('box-mentor-filtro-alumno');
  const filtroDesdeEl = document.getElementById('box-mentor-filtro-desde');
  const filtroHastaEl = document.getElementById('box-mentor-filtro-hasta');

  if (filtroAlumnoEl && !filtroAlumnoEl.dataset.cargado) {
    const alumnos = [...new Map(preguntas.map(([, p]) => [p.alumnoId, p.alumnoNombre || 'Alumno'])).entries()];
    filtroAlumnoEl.innerHTML = '<option value="">Todos</option>' + alumnos.map(([id, nombre]) => `<option value="${escaparHtml(id)}">${escaparHtml(nombre)}</option>`).join('');
    filtroAlumnoEl.dataset.cargado = '1';
  }

  function render() {
    const fEstado = filtroEstadoEl ? filtroEstadoEl.value : '';
    const fAlumno = filtroAlumnoEl ? filtroAlumnoEl.value : '';
    const fDesde = filtroDesdeEl && filtroDesdeEl.value ? new Date(filtroDesdeEl.value + 'T00:00:00').getTime() : null;
    const fHasta = filtroHastaEl && filtroHastaEl.value ? new Date(filtroHastaEl.value + 'T23:59:59').getTime() : null;

    const filtradas = preguntas.filter(([, p]) => {
      const estado = (p.respuesta && p.respuesta.estadoRevision) || 'sin_revisar';
      return (!fEstado || estado === fEstado) &&
        (!fAlumno || p.alumnoId === fAlumno) &&
        (!fDesde || p.createdAt >= fDesde) &&
        (!fHasta || p.createdAt <= fHasta) &&
        !!p.respuesta; // solo mostramos las que ya tienen respuesta del Mentor IA
    });

    if (!filtradas.length) {
      contenedor.innerHTML = '<p class="text-soft">No hay preguntas con ese filtro.</p>';
      return;
    }

    contenedor.innerHTML = '';
    filtradas.forEach(([preguntaId, p]) => {
      const fecha = new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(p.createdAt));
      const estado = (p.respuesta && p.respuesta.estadoRevision) || 'sin_revisar';
      const bloque = document.createElement('div');
      bloque.style.cssText = 'padding:14px 0; border-bottom:0.5px solid var(--border); cursor:pointer;';
      bloque.setAttribute('data-fila-box-mentor', '');
      bloque.innerHTML = `
        <div class="flex-between" style="align-items:flex-start; gap:10px;">
          <div style="flex:1; min-width:0;">
            <strong>${escaparHtml(p.alumnoNombre || 'Alumno')}</strong> ${programaDeAlumno(p.alumnoId)} <span class="text-soft" style="font-size:12px;">— ${fecha}</span>
            <p class="texto-clamp" data-clamp style="margin:6px 0 0;">${textoAlumnoAHtml(p.pregunta || '')}</p>
            <button type="button" class="btn-ver-mas-texto hidden" data-clamp-btn></button>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
            <span class="badge badge--activo" style="font-size:10px; white-space:nowrap;">${escaparHtml(p.tematica || 'Sin tema')}</span>
            <span class="badge ${ESTADO_CLASES_BOX[estado]}" style="font-size:10px; white-space:nowrap;">${ESTADO_LABELS_BOX[estado]}</span>
            <span class="text-soft" style="font-size:16px;" data-flecha-box-mentor>▾</span>
          </div>
        </div>
        <div class="hidden" style="margin-top:10px;" data-detalle-box-mentor>
          <div style="display:flex; align-items:center; gap:8px; margin-bottom:10px;">
            <label style="font-size:11px; margin:0;">Temática:</label>
            <select class="select-tematica-pregunta" style="font-size:12px; padding:4px 8px; width:auto;">
              ${misTemasBox.map(t => `<option value="${escaparHtml(t)}" ${t === p.tematica ? 'selected' : ''}>${escaparHtml(t)}</option>`).join('')}
              ${p.tematica && !misTemasBox.includes(p.tematica) ? `<option value="${p.tematica}" selected>${p.tematica}</option>` : ''}
            </select>
            <button type="button" class="btn btn--ghost btn-guardar-tematica-pregunta" style="font-size:11px; padding:4px 10px;">Guardar</button>
          </div>
          ${renderArchivosAdjuntosMentor(p.archivos, p.imagenes)}
          ${renderRespuestaMentorIA(preguntaId, p, uid)}
        </div>
      `;
      contenedor.appendChild(bloque);
      aplicarClampTexto(bloque);

      const selectTematicaPregunta = bloque.querySelector('.select-tematica-pregunta');
      const btnGuardarTematicaPregunta = bloque.querySelector('.btn-guardar-tematica-pregunta');
      if (btnGuardarTematicaPregunta) {
        btnGuardarTematicaPregunta.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          btnGuardarTematicaPregunta.disabled = true;
          try {
            await update(ref(db, `box/${uid}/${preguntaId}`), { tematica: selectTematicaPregunta.value });
            await cargarBoxMentor();
          } catch (err) {
            alert('No se pudo actualizar la temática. Intenta de nuevo.');
            btnGuardarTematicaPregunta.disabled = false;
          }
        });
      }

      bloque.addEventListener('click', (ev) => {
        if (ev.target.closest('[data-detalle-box-mentor]') || ev.target.closest('[data-clamp-btn]')) return;
        const detalle = bloque.querySelector('[data-detalle-box-mentor]');
        const flecha = bloque.querySelector('[data-flecha-box-mentor]');
        const ahoraOculto = detalle.classList.toggle('hidden');
        flecha.textContent = ahoraOculto ? '▾' : '▴';
      });

      const btnConfirmar = bloque.querySelector('.btn-confirmar-respuesta');
      const btnComplementar = bloque.querySelector('.btn-complementar-respuesta');

      if (btnConfirmar) {
        btnConfirmar.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          btnConfirmar.disabled = true;
          try {
            await update(ref(db, `box/${uid}/${preguntaId}/respuesta`), { estadoRevision: 'confirmada', revisadoEn: Date.now() });
            await cargarBoxMentor();
          } catch (err) {
            alert('No se pudo confirmar. Intenta de nuevo.');
            btnConfirmar.disabled = false;
          }
        });
      }

      if (btnComplementar) {
        btnComplementar.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const contenedorRespuesta = bloque.querySelector('.acciones-revision').parentElement;
          const textoActual = p.respuesta.texto || '';
          contenedorRespuesta.innerHTML = `
            <textarea class="texto-edicion-respuesta" style="min-height:220px;">${textoActual}</textarea>
            <div style="margin-top:8px; display:flex; gap:8px;">
              <button type="button" class="btn btn--primary btn-guardar-complemento" style="font-size:11px; padding:4px 10px;">Guardar</button>
              <button type="button" class="btn btn--ghost btn-cancelar-complemento" style="font-size:11px; padding:4px 10px;">Cancelar</button>
            </div>`;

          contenedorRespuesta.querySelector('.btn-cancelar-complemento').addEventListener('click', (ev2) => {
            ev2.stopPropagation();
            cargarBoxMentor();
          });
          contenedorRespuesta.querySelector('.btn-guardar-complemento').addEventListener('click', async (ev2) => {
            ev2.stopPropagation();
            const nuevoTexto = contenedorRespuesta.querySelector('.texto-edicion-respuesta').value.trim();
            if (!nuevoTexto) { alert('La respuesta no puede quedar vacía.'); return; }
            ev2.target.disabled = true;
            try {
              await update(ref(db, `box/${uid}/${preguntaId}/respuesta`), {
                texto: nuevoTexto,
                estadoRevision: 'intervenida',
                revisadoEn: Date.now()
              });
              await cargarBoxMentor();
            } catch (err) {
              alert('No se pudo guardar. Intenta de nuevo.');
              ev2.target.disabled = false;
            }
          });
        });
      }
    });
  }

  render();
  if (filtroEstadoEl) filtroEstadoEl.onchange = render;
  if (filtroAlumnoEl) filtroAlumnoEl.onchange = render;
  if (filtroDesdeEl) filtroDesdeEl.onchange = render;
  if (filtroHastaEl) filtroHastaEl.onchange = render;
  await actualizarNotificacionesMentor();
}

document.querySelectorAll('.nav-item[data-nav="box-consultas"]').forEach(item => {
  item.addEventListener('click', cargarBoxMentor);
});

/* ============================================================
   BOX DE CONSULTAS BEGIN — bandeja compartida: cualquier mentor puede
   responder cualquier pregunta (primero en escribir, gana).
   Sin IA, respuesta 100% manual.
   ============================================================ */
async function cargarBoxBeginMentor() {
  const listadoEl = document.getElementById('box-begin-mentor-listado');
  if (!listadoEl) return;
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (!uid) return;

  const snap = await get(ref(db, 'boxBegin'));
  const todas = snap.exists() ? Object.entries(snap.val()) : [];

  const filtroEstadoEl = document.getElementById('box-begin-mentor-filtro-estado');
  const filtroTematicaEl = document.getElementById('box-begin-mentor-filtro-tematica');
  const filtroAlumnoEl = document.getElementById('box-begin-mentor-filtro-alumno');
  const filtroRespondioEl = document.getElementById('box-begin-mentor-filtro-respondio');
  const filtroDesdeEl = document.getElementById('box-begin-mentor-filtro-desde');
  const filtroHastaEl = document.getElementById('box-begin-mentor-filtro-hasta');

  if (filtroTematicaEl) {
    const tematicas = [...new Set(todas.map(([, p]) => p.tematica).filter(Boolean))].sort();
    const valorPrevio = filtroTematicaEl.value;
    filtroTematicaEl.innerHTML = '<option value="">Todas</option>' + tematicas.map(t => `<option value="${escaparHtml(t)}">${escaparHtml(t)}</option>`).join('');
    if (tematicas.includes(valorPrevio)) filtroTematicaEl.value = valorPrevio;
  }
  if (filtroAlumnoEl) {
    const alumnos = [...new Map(todas.map(([, p]) => [p.alumnoId, p.alumnoNombre])).entries()];
    const valorPrevio = filtroAlumnoEl.value;
    filtroAlumnoEl.innerHTML = '<option value="">Todos</option>' + alumnos.map(([id, nombre]) => `<option value="${escaparHtml(id)}">${escaparHtml(nombre)}</option>`).join('');
    filtroAlumnoEl.value = valorPrevio;
  }
  if (filtroRespondioEl) {
    const mentoresQueRespondieron = [...new Map(
      todas.filter(([, p]) => p.respuesta).map(([, p]) => [p.respuesta.mentorId, p.respuesta.mentorNombre])
    ).entries()];
    const valorPrevio = filtroRespondioEl.value;
    filtroRespondioEl.innerHTML = '<option value="">Todos</option>' + mentoresQueRespondieron.map(([id, nombre]) => `<option value="${escaparHtml(id)}">${escaparHtml(nombre)}</option>`).join('');
    filtroRespondioEl.value = valorPrevio;
  }

  function render() {
    const fEstado = filtroEstadoEl ? filtroEstadoEl.value : 'pendientes';
    const fTematica = filtroTematicaEl ? filtroTematicaEl.value : '';
    const fAlumno = filtroAlumnoEl ? filtroAlumnoEl.value : '';
    const fRespondio = filtroRespondioEl ? filtroRespondioEl.value : '';
    const fDesde = filtroDesdeEl && filtroDesdeEl.value ? new Date(filtroDesdeEl.value + 'T00:00:00').getTime() : null;
    const fHasta = filtroHastaEl && filtroHastaEl.value ? new Date(filtroHastaEl.value + 'T23:59:59').getTime() : null;

    const filtradas = todas
      .filter(([, p]) => {
        if (fEstado === 'pendientes' && p.respuesta) return false;
        if (fEstado === 'respondidas' && !p.respuesta) return false;
        if (fTematica && p.tematica !== fTematica) return false;
        if (fAlumno && p.alumnoId !== fAlumno) return false;
        if (fRespondio && (!p.respuesta || p.respuesta.mentorId !== fRespondio)) return false;
        if (fDesde && p.createdAt < fDesde) return false;
        if (fHasta && p.createdAt > fHasta) return false;
        return true;
      })
      .sort((a, b) => b[1].createdAt - a[1].createdAt);

    listadoEl.innerHTML = '';
    if (!filtradas.length) {
      listadoEl.innerHTML = '<p class="text-soft">No hay preguntas con ese filtro.</p>';
      return;
    }

    filtradas.forEach(([preguntaId, p]) => {
      const fecha = new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(p.createdAt));
      const bloque = document.createElement('div');
      bloque.style.cssText = 'padding:14px 0; border-bottom:0.5px solid var(--border); cursor:pointer;';
      bloque.innerHTML = `
        <div class="flex-between" style="align-items:flex-start; gap:10px;">
          <div style="flex:1; min-width:0;">
            <strong>${escaparHtml(p.alumnoNombre || 'Alumno')}</strong> <span class="text-soft" style="font-size:12px;">— ${fecha}</span>
            <span class="badge badge--activo" style="font-size:10px; margin-left:6px;">${p.tematica || 'Sin temática'}</span>
            <p class="texto-alumno" style="margin:6px 0 0;">${textoAlumnoAHtml(p.pregunta || '')}</p>
            ${p.respuesta ? `<p class="text-soft" style="margin:4px 0 0; font-size:11px;">Respondida por ${escaparHtml(p.respuesta.mentorNombre || 'un mentor')}</p>` : ''}
          </div>
          <span class="badge ${p.respuesta ? 'badge--activo' : 'badge--impaga'}" style="font-size:10px; white-space:nowrap;">${p.respuesta ? '✓ Respondida — solo lectura' : 'No respondida — puedes responder'}</span>
        </div>
        <div class="hidden" style="margin-top:10px;" data-detalle-box-begin></div>`;
      listadoEl.appendChild(bloque);

      bloque.addEventListener('click', (ev) => {
        if (ev.target.closest('[data-detalle-box-begin]')) return;
        const detalle = bloque.querySelector('[data-detalle-box-begin]');
        const quedaOculto = detalle.classList.toggle('hidden');
        if (quedaOculto || detalle.dataset.cargado) return;
        detalle.dataset.cargado = '1';
        detalle.innerHTML = `
          ${renderAdjuntosMentor(p.archivos, p.imagenes)}
          ${p.respuesta
            ? `<div style="padding:10px; background:#F7F8FA; border-radius:8px;"><strong style="font-size:12px;">Respuesta de ${escaparHtml(p.respuesta.mentorNombre || 'un mentor')}</strong><p style="margin:4px 0 0; white-space:pre-wrap;">${escaparHtml(p.respuesta.texto || '')}</p></div>`
            : `<textarea class="box-begin-textarea-respuesta" placeholder="Escribe la respuesta..." style="min-height:120px; width:100%;"></textarea>
               <button type="button" class="btn btn--primary btn-responder-box-begin" style="font-size:12px; margin-top:8px;">Enviar Respuesta</button>`}
        `;
        const btnResponder = detalle.querySelector('.btn-responder-box-begin');
        if (btnResponder) {
          btnResponder.addEventListener('click', async (ev2) => {
            ev2.stopPropagation();
            const texto = detalle.querySelector('.box-begin-textarea-respuesta').value.trim();
            if (!texto) { alert('Escribe una respuesta antes de enviar.'); return; }
            btnResponder.disabled = true;
            try {
              const mentorSnap = await get(ref(db, `usuarios/${uid}`));
              const mentorDatos = mentorSnap.exists() ? mentorSnap.val() : {};
              await update(ref(db, `boxBegin/${preguntaId}`), {
                respuesta: { texto, mentorId: uid, mentorNombre: mentorDatos.nombre || mentorDatos.email || 'Mentor', createdAt: Date.now() }
              });
              await cargarBoxBeginMentor();
            } catch (err) {
              alert('No se pudo enviar — alguien más ya la había respondido justo antes que tú.');
              btnResponder.disabled = false;
              await cargarBoxBeginMentor();
            }
          });
        }
      });
    });
  }

  render();
  [filtroEstadoEl, filtroTematicaEl, filtroAlumnoEl, filtroRespondioEl, filtroDesdeEl, filtroHastaEl].forEach(el => {
    if (el) el.onchange = render;
  });
}

document.querySelectorAll('.nav-item[data-nav="box-consultas"]').forEach(item => {
  item.addEventListener('click', cargarBoxBeginMentor);
});

/* ============================================================
   Mentor IA — foto exclusiva, instrucciones de estilo, y
   conocimiento adicional (texto libre o archivos). Todo esto
   alimenta al Mentor IA del BOX Inteligente junto con lo
   automático (resúmenes, respuestas validadas, presentación,
   temáticas).
   ============================================================ */
const btnCambiarFotoIaMentor = document.getElementById('btn-cambiar-foto-ia-mentor');
const inputFotoIaMentor = document.getElementById('mentor-foto-ia-input');
if (btnCambiarFotoIaMentor && inputFotoIaMentor) {
  btnCambiarFotoIaMentor.addEventListener('click', () => inputFotoIaMentor.click());
  inputFotoIaMentor.addEventListener('change', async () => {
    const file = inputFotoIaMentor.files[0];
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    if (!file || !uid) return;
    btnCambiarFotoIaMentor.disabled = true;
    try {
      const archivoRef = storageRef(storage, `fotos-perfil-ia/${uid}`);
      await uploadBytes(archivoRef, file);
      const url = await getDownloadURL(archivoRef);
      await update(ref(db, `usuarios/${uid}`), { fotoIA: url });
      document.getElementById('mentor-foto-ia-preview').src = url;
    } catch (err) {
      alert('No se pudo subir la foto. Intenta de nuevo.');
    } finally {
      btnCambiarFotoIaMentor.disabled = false;
      inputFotoIaMentor.value = '';
    }
  });
}

const btnGuardarInstruccionesMentor = document.getElementById('btn-guardar-instrucciones-mentor');
if (btnGuardarInstruccionesMentor) {
  btnGuardarInstruccionesMentor.addEventListener('click', async () => {
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    const texto = document.getElementById('mentor-instrucciones-estilo').value.trim();
    if (!uid || !texto) { alert('Escribe algo antes de guardar.'); return; }
    btnGuardarInstruccionesMentor.disabled = true;
    try {
      await guardarDatoPrivado(uid, 'instruccionesEstilo', texto);
      await cargarPerfilMentor();
    } finally {
      btnGuardarInstruccionesMentor.disabled = false;
    }
  });
}

const btnEditarInstruccionesMentor = document.getElementById('btn-editar-instrucciones-mentor');
if (btnEditarInstruccionesMentor) {
  btnEditarInstruccionesMentor.addEventListener('click', () => {
    document.getElementById('mentor-instrucciones-texto').classList.add('hidden');
    document.getElementById('campo-instrucciones-estilo').classList.remove('hidden');
    document.getElementById('btn-guardar-instrucciones-mentor').classList.remove('hidden');
    btnEditarInstruccionesMentor.classList.add('hidden');
  });
}

/* --- Conocimiento Adicional: texto libre o archivo, con título --- */
let archivoConocimientoSeleccionado = null;
const btnAdjuntarArchivoConocimiento = document.getElementById('btn-adjuntar-archivo-conocimiento');
const inputArchivoConocimiento = document.getElementById('input-archivo-conocimiento');
if (btnAdjuntarArchivoConocimiento && inputArchivoConocimiento) {
  btnAdjuntarArchivoConocimiento.addEventListener('click', () => inputArchivoConocimiento.click());
  inputArchivoConocimiento.addEventListener('change', () => {
    const archivo = inputArchivoConocimiento.files[0] || null;
    if (archivo && archivo.size > 10 * 1024 * 1024) {
      alert('El archivo pesa más de 10MB. Elige uno más liviano.');
      inputArchivoConocimiento.value = '';
      archivoConocimientoSeleccionado = null;
      document.getElementById('conocimiento-archivo-nombre').textContent = '';
      return;
    }
    archivoConocimientoSeleccionado = archivo;
    document.getElementById('conocimiento-archivo-nombre').textContent = archivoConocimientoSeleccionado ? `📄 ${archivoConocimientoSeleccionado.name}` : '';
  });
}

async function cargarConocimientoMentor() {
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  const listadoEl = document.getElementById('conocimiento-listado');
  if (!uid || !listadoEl) return;

  const snap = await get(ref(db, `conocimientoMentor/${uid}`));
  const entradas = snap.exists() ? Object.entries(snap.val()) : [];
  entradas.sort((a, b) => b[1].createdAt - a[1].createdAt);

  listadoEl.innerHTML = entradas.length
    ? entradas.map(([entradaId, e]) => `
        <div class="panel mb-16" style="padding:12px;">
          <div class="flex-between">
            <strong style="font-size:13px;">${escaparHtml(e.titulo || '(sin título)')}</strong>
            <button type="button" class="btn btn--ghost btn-eliminar-conocimiento" data-id="${entradaId}" style="font-size:11px; padding:2px 8px;">Eliminar</button>
          </div>
          ${e.texto ? `<p class="texto-alumno" style="margin:6px 0 0; font-size:13px;">${escaparHtml(e.texto)}</p>` : ''}
          ${e.archivoUrl ? `<a href="${escaparHtml(e.archivoUrl)}" target="_blank" rel="noopener" style="font-size:12px;">📄 ${escaparHtml(e.archivoNombre || 'Ver archivo')}</a>` : ''}
        </div>`).join('')
    : '<p class="text-soft">Aún no has agregado conocimiento adicional.</p>';

  listadoEl.querySelectorAll('.btn-eliminar-conocimiento').forEach(btn => {
    btn.addEventListener('click', async () => {
      const confirmado = confirm('¿Eliminar este contenido? Tu Mentor IA ya no lo va a usar.');
      if (!confirmado) return;
      await set(ref(db, `conocimientoMentor/${uid}/${btn.dataset.id}`), null);
      await cargarConocimientoMentor();
    });
  });
}

const btnAgregarConocimiento = document.getElementById('btn-agregar-conocimiento');
if (btnAgregarConocimiento) {
  btnAgregarConocimiento.addEventListener('click', async () => {
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    const titulo = document.getElementById('conocimiento-titulo').value.trim();
    const texto = document.getElementById('conocimiento-texto').value.trim();
    if (!uid || !titulo || (!texto && !archivoConocimientoSeleccionado)) {
      alert('Escribe un título, y al menos texto o un archivo.');
      return;
    }
    btnAgregarConocimiento.disabled = true;
    try {
      const entradaId = push(ref(db, `conocimientoMentor/${uid}`)).key;
      let archivoUrl = null;
      let archivoNombre = null;
      if (archivoConocimientoSeleccionado) {
        const archivoRef = storageRef(storage, `conocimiento-mentor/${uid}/${entradaId}`);
        await uploadBytes(archivoRef, archivoConocimientoSeleccionado);
        archivoUrl = await getDownloadURL(archivoRef);
        archivoNombre = archivoConocimientoSeleccionado.name;
      }
      await set(ref(db, `conocimientoMentor/${uid}/${entradaId}`), {
        titulo, texto: texto || null, archivoUrl, archivoNombre, createdAt: Date.now()
      });

      document.getElementById('conocimiento-titulo').value = '';
      document.getElementById('conocimiento-texto').value = '';
      document.getElementById('conocimiento-archivo-nombre').textContent = '';
      inputArchivoConocimiento.value = '';
      archivoConocimientoSeleccionado = null;

      await cargarConocimientoMentor();
    } catch (err) {
      alert('No se pudo agregar. Intenta de nuevo.');
    } finally {
      btnAgregarConocimiento.disabled = false;
    }
  });
}

document.querySelectorAll('.nav-item[data-nav="dashboard"]').forEach(item => {
  item.addEventListener('click', cargarConocimientoMentor);
});

const btnGuardarHorarioRecurrente = document.getElementById('btn-guardar-horario-recurrente');
if (btnGuardarHorarioRecurrente) {
  btnGuardarHorarioRecurrente.addEventListener('click', async () => {
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    if (!uid) return;
    const dia = document.getElementById('mentor-horario-recurrente-dia').value;
    const hora = document.getElementById('mentor-horario-recurrente-hora').value;

    // Antes se guardaba "null" en silencio si faltaba uno de los dos
    // campos, pero igual avisaba "guardado" — quedaba sin efecto sin
    // que el mentor se diera cuenta.
    if (!dia || !hora) {
      alert('Elige el día y la hora antes de guardar.');
      return;
    }

    btnGuardarHorarioRecurrente.disabled = true;
    try {
      await update(ref(db, `usuarios/${uid}`), { horarioRecurrente: { dia, hora, zonaCreador: zonaHorariaLocal() } });
      await cargarPerfilMentor();
    } catch (err) {
      alert('No se pudo guardar. Intenta de nuevo.');
      btnGuardarHorarioRecurrente.disabled = false;
    }
  });
}

const btnEditarHorarioRecurrente = document.getElementById('btn-editar-horario-recurrente');
if (btnEditarHorarioRecurrente) {
  btnEditarHorarioRecurrente.addEventListener('click', () => {
    document.getElementById('mentor-horario-recurrente-texto').classList.add('hidden');
    document.getElementById('mentor-horario-recurrente-campos').classList.remove('hidden');
    document.getElementById('btn-guardar-horario-recurrente').classList.remove('hidden');
    btnEditarHorarioRecurrente.classList.add('hidden');
  });
}

document.querySelectorAll('.nav-item[data-nav="mentorias-mentor"]').forEach(item => {
  item.addEventListener('click', cargarMentoriasView);
});
document.querySelectorAll('.nav-item[data-nav="mi-clon-ia"]').forEach(item => {
  item.addEventListener('click', cargarPerfilMentor);
});

// Etiqueta de una mentoría exclusiva de un nivel (las antiguas solo traen exclusivaBegin).
function badgeExclusivaMentoria(m) {
  const programa = m.exclusivaPrograma || (m.exclusivaBegin ? 'begin' : '');
  if (programa === 'begin') return ' <span class="badge badge--activo" style="font-size:9px;" title="Solo la ven alumnos BEGIN">BEGIN</span>';
  if (programa === 'open') return ' <span class="badge badge--activo" style="font-size:9px;" title="Solo la ven alumnos OPEN">OPEN</span>';
  return '';
}
