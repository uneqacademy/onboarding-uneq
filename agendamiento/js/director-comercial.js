/* ============================================================
   director-comercial.js — panel real, conectado a Firebase. Mismo
   HTML/CSS ya validado en la vista previa; acá solo cambia de
   dónde vienen y a dónde van los datos (antes: localStorage / ahora:
   agendamiento/config, agendamiento/staff, agendamiento/citas).
   ============================================================ */

import { db, app } from './firebase-config.js';
import { solicitarRecuperacion } from '../../js/recuperar-clave.js';
import { ref, get, set, update, push, remove, onValue } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getAuth, sendPasswordResetEmail, EmailAuthProvider, reauthenticateWithCredential, updateEmail, updatePassword } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";
import { getStorage, ref as sref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { iniciarSesionStaff } from './staff-auth.js';
import { abrirFichaLead } from './ficha-lead.js';
import { activarSelectoresTelefono } from '../../js/telefono-pais.js';
import { iniciarSetters } from './setters.js';

const authInstance = getAuth();
const storageInstance = getStorage();

/* Lista de países (código + nombre en español), generada con Intl para no
   mantener una lista a mano. Si el navegador no soporta esta API (muy
   poco común hoy), cae a una lista corta de respaldo. */
function listaPaises() {
  try {
    const codigos = Intl.supportedValuesOf('region').filter(c => /^[A-Z]{2}$/.test(c));
    const nombres = new Intl.DisplayNames(['es'], { type: 'region' });
    return codigos.map(c => ({ codigo: c, nombre: nombres.of(c) })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  } catch (err) {
    return [
      { codigo: 'CL', nombre: 'Chile' }, { codigo: 'AR', nombre: 'Argentina' }, { codigo: 'PE', nombre: 'Perú' },
      { codigo: 'CO', nombre: 'Colombia' }, { codigo: 'MX', nombre: 'México' }, { codigo: 'ES', nombre: 'España' },
      { codigo: 'US', nombre: 'Estados Unidos' }
    ];
  }
}

const TIPOS_PREGUNTA = [
  { valor: 'texto_corto', etiqueta: 'Texto corto' }, { valor: 'texto_largo', etiqueta: 'Texto largo' },
  { valor: 'seleccion_unica', etiqueta: 'Selección única' }, { valor: 'seleccion_multiple', etiqueta: 'Selección múltiple' },
  { valor: 'numero', etiqueta: 'Número' }, { valor: 'si_no', etiqueta: 'Sí / No' },
  { valor: 'telefono', etiqueta: 'Teléfono' }, { valor: 'correo', etiqueta: 'Correo' }
];

let general = {}, preguntas = [], recordatorios = {}, closers = [], citasTodas = [], leadsTodos = [];
let miUid = null, misDatos = {};

/* Programas que un closer puede cerrar (mismo orden que en su panel). */
const PROGRAMAS = [{ v: 'open', t: 'Open' }, { v: 'begin', t: 'Begin' }, { v: 'next', t: 'Next' }, { v: 'exit', t: 'eXIT' }];
const ESTADOS_LLAMADA_REALIZADA = ['se_presento', 'en_seguimiento', 'cerrado', 'baja'];

// Escapa texto antes de pintarlo con innerHTML (los nombres de leads los escribe cualquier persona en la página pública).
function esc(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* --- Navegación (igual que antes) --- */
document.querySelectorAll('.adm-nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.adm-nav-item').forEach(b => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    document.querySelectorAll('.adm-seccion').forEach(s => s.classList.remove('is-activa'));
    document.getElementById('sec-' + btn.dataset.seccion).classList.add('is-activa');
    if (btn.dataset.seccion === 'disponibilidad') cargarSemanaTipo();
    cerrarCajon();
  });
});

/* --- Menú tipo cajón (solo se ve en móvil) --- */
function abrirCajon() {
  document.getElementById('adm-sidebar').classList.add('is-abierta');
  document.getElementById('sidebar-backdrop').classList.add('is-visible');
}
function cerrarCajon() {
  document.getElementById('adm-sidebar').classList.remove('is-abierta');
  document.getElementById('sidebar-backdrop').classList.remove('is-visible');
}
document.getElementById('btn-hamburguesa').addEventListener('click', abrirCajon);
document.getElementById('sidebar-backdrop').addEventListener('click', cerrarCajon);
function mostrarToast(texto) {
  const toast = document.getElementById('toast');
  toast.textContent = texto; toast.classList.add('is-visible');
  setTimeout(() => toast.classList.remove('is-visible'), 2200);
}

/* --- GENERAL --- */
function renderGeneral() {
  document.getElementById('gen-anticipacion').value = general.anticipacionMinimaHoras ?? 2;
  document.getElementById('gen-dias-futuro').value = general.diasMaximoFuturo ?? 14;
  document.getElementById('gen-duracion').value = general.duracionMinutos ?? 45;
  document.getElementById('gen-colchon').value = general.colchonMinutos ?? 10;
  document.getElementById('gen-whatsapp-dudas').value = general.whatsappDudasNumero || '';
}
document.querySelector('[data-guardar="general"]').addEventListener('click', async () => {
  general = {
    ...general,
    anticipacionMinimaHoras: Number(document.getElementById('gen-anticipacion').value) || 0,
    diasMaximoFuturo: Number(document.getElementById('gen-dias-futuro').value) || 1,
    duracionMinutos: Number(document.getElementById('gen-duracion').value) || 30,
    colchonMinutos: Number(document.getElementById('gen-colchon').value) || 0,
    whatsappDudasNumero: document.getElementById('gen-whatsapp-dudas').value.trim()
  };
  await set(ref(db, 'agendamiento/config/general'), general);
  mostrarToast('✅ Configuración general guardada');
});

/* --- PREGUNTAS --- */
function renderPreguntas() {
  const cont = document.getElementById('preguntas-lista');
  cont.innerHTML = preguntas.map((p, idx) => `
    <div class="adm-pregunta-card" data-id="${p.id}">
      <div class="adm-pregunta-card__header">
        <span class="badge-tipo">${TIPOS_PREGUNTA.find(t => t.valor === p.tipo).etiqueta}</span>
        <div class="adm-pregunta-card__acciones">
          <button type="button" class="adm-icon-btn" data-accion="subir" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="adm-icon-btn" data-accion="bajar" ${idx === preguntas.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="adm-icon-btn adm-icon-btn--danger" data-accion="eliminar">🗑</button>
        </div>
      </div>
      <div class="ag-field" style="margin-bottom:8px;"><select data-campo="tipo">${TIPOS_PREGUNTA.map(t => `<option value="${t.valor}" ${t.valor === p.tipo ? 'selected' : ''}>${t.etiqueta}</option>`).join('')}</select></div>
      <div class="ag-field" style="margin-bottom:0;"><input type="text" data-campo="texto" value="${(p.texto || '').replace(/"/g, '&quot;')}" placeholder="Texto de la pregunta"></div>
      ${p.tipo === 'seleccion_unica' || p.tipo === 'seleccion_multiple' ? `
        <div class="adm-opciones-lista">
          ${(p.opciones || []).map((o, oi) => `<span class="op">${o} <button type="button" data-quitar-opcion="${oi}">✕</button></span>`).join('')}
          <button type="button" class="adm-btn-agregar-opcion" data-accion="agregar-opcion">+ opción</button>
        </div>` : ''}
      <label class="adm-toggle-obligatoria"><input type="checkbox" data-campo="obligatoria" ${p.obligatoria ? 'checked' : ''}> Obligatoria</label>
    </div>`).join('');

  cont.querySelectorAll('.adm-pregunta-card').forEach(card => {
    const id = card.dataset.id; const p = preguntas.find(x => x.id === id);
    card.querySelector('[data-campo="tipo"]').addEventListener('change', async (e) => { p.tipo = e.target.value; await guardarPregunta(p); renderPreguntas(); });
    card.querySelector('[data-campo="texto"]').addEventListener('input', (e) => { p.texto = e.target.value; });
    card.querySelector('[data-campo="texto"]').addEventListener('blur', () => guardarPregunta(p));
    card.querySelector('[data-campo="obligatoria"]').addEventListener('change', async (e) => { p.obligatoria = e.target.checked; await guardarPregunta(p); });
    card.querySelectorAll('[data-quitar-opcion]').forEach(b => b.addEventListener('click', async () => { p.opciones.splice(Number(b.dataset.quitarOpcion), 1); await guardarPregunta(p); renderPreguntas(); }));
    const btnOp = card.querySelector('[data-accion="agregar-opcion"]');
    if (btnOp) btnOp.addEventListener('click', async () => { const t = prompt('Texto de la nueva opción:'); if (t && t.trim()) { p.opciones = p.opciones || []; p.opciones.push(t.trim()); await guardarPregunta(p); renderPreguntas(); } });
    card.querySelector('[data-accion="eliminar"]').addEventListener('click', async () => {
      if (!confirm('¿Eliminar esta pregunta?')) return;
      await set(ref(db, `agendamiento/config/preguntas/${id}`), null);
      preguntas = preguntas.filter(x => x.id !== id);
      renderPreguntas(); mostrarToast('Pregunta eliminada');
    });
    card.querySelector('[data-accion="subir"]').addEventListener('click', () => moverPregunta(id, -1));
    card.querySelector('[data-accion="bajar"]').addEventListener('click', () => moverPregunta(id, 1));
  });
}
async function guardarPregunta(p) { await set(ref(db, `agendamiento/config/preguntas/${p.id}`), { tipo: p.tipo, texto: p.texto, obligatoria: p.obligatoria, opciones: p.opciones || [], orden: p.orden }); }
async function moverPregunta(id, delta) {
  const idx = preguntas.findIndex(x => x.id === id);
  const nuevoIdx = idx + delta;
  if (nuevoIdx < 0 || nuevoIdx >= preguntas.length) return;
  const [item] = preguntas.splice(idx, 1);
  preguntas.splice(nuevoIdx, 0, item);
  await Promise.all(preguntas.map((p, i) => { p.orden = i; return guardarPregunta(p); }));
  renderPreguntas();
}
document.getElementById('btn-agregar-pregunta').addEventListener('click', async () => {
  const id = push(ref(db, 'agendamiento/config/preguntas')).key;
  const p = { id, tipo: 'texto_corto', texto: '', obligatoria: true, opciones: [], orden: preguntas.length };
  preguntas.push(p);
  await guardarPregunta(p);
  renderPreguntas();
  mostrarToast('Pregunta agregada — edítala y se guarda sola');
});

/* --- ROTACIÓN (vive dentro de config/general) --- */
function renderRotacion() { document.getElementById('rot-periodo').value = general.rotacionPeriodo || 'semanal'; }
document.querySelector('[data-guardar="rotacion"]').addEventListener('click', async () => {
  general = { ...general, rotacionPeriodo: document.getElementById('rot-periodo').value };
  await update(ref(db, 'agendamiento/config/general'), { rotacionPeriodo: general.rotacionPeriodo });
  mostrarToast('✅ Reparto rotativo guardado');
});

/* --- RECORDATORIOS --- */
function renderRecordatorios() {
  const cont = document.getElementById('recordatorios-lista');
  const lista = [
    { id: 'r1', etiqueta: 'Recordatorio 1', ...( recordatorios.r1 || { modo: 'mismo_dia', horaFija: '09:00', minutosAntes: 60, canalCorreo: true, canalWhatsapp: false, plantilla: '' }) },
    { id: 'r2', etiqueta: 'Recordatorio 2', ...( recordatorios.r2 || { modo: 'minutos_antes', horaFija: '09:00', minutosAntes: 15, canalCorreo: false, canalWhatsapp: true, plantilla: '' }) }
  ];
  cont.innerHTML = lista.map(r => `
    <div class="adm-recordatorio-card" data-id="${r.id}">
      <h3>${r.etiqueta}</h3>
      <div class="ag-field"><label>¿Cuándo se envía?</label>
        <select data-campo="modo">
          <option value="mismo_dia" ${r.modo === 'mismo_dia' ? 'selected' : ''}>El mismo día, a una hora fija</option>
          <option value="minutos_antes" ${r.modo === 'minutos_antes' ? 'selected' : ''}>X minutos antes de la llamada</option>
        </select></div>
      <div class="ag-field" data-campo-hora style="${r.modo !== 'mismo_dia' ? 'display:none;' : ''}"><label>Hora del envío (hora local del lead)</label><input type="time" data-campo="horaFija" value="${r.horaFija}"></div>
      <div class="ag-field" data-campo-minutos style="${r.modo !== 'minutos_antes' ? 'display:none;' : ''}"><label>Minutos antes de la llamada</label><input type="number" data-campo="minutosAntes" min="1" value="${r.minutosAntes}"></div>
      <div class="adm-canal-opciones">
        <label><input type="checkbox" data-campo="canalCorreo" ${r.canalCorreo ? 'checked' : ''}> Correo</label>
        <label><input type="checkbox" data-campo="canalWhatsapp" ${r.canalWhatsapp ? 'checked' : ''}> WhatsApp</label>
      </div>
      <div class="ag-field" style="margin-bottom:0;"><label>Plantilla del mensaje</label><textarea data-campo="plantilla">${r.plantilla || ''}</textarea>
        <small class="ag-hint">Variables disponibles: {{nombre}}, {{fecha}}, {{hora}}, {{minutos}}, {{linkMeet}}. Este texto es el del correo; el de WhatsApp es la plantilla aprobada en FunnelChat (se edita allá).</small></div>
    </div>`).join('');

  cont.querySelectorAll('.adm-recordatorio-card').forEach(card => {
    const id = card.dataset.id; const r = lista.find(x => x.id === id);
    card.querySelector('[data-campo="modo"]').addEventListener('change', (e) => {
      r.modo = e.target.value;
      card.querySelector('[data-campo-hora]').style.display = r.modo === 'mismo_dia' ? '' : 'none';
      card.querySelector('[data-campo-minutos]').style.display = r.modo === 'minutos_antes' ? '' : 'none';
    });
    card.querySelector('[data-campo="horaFija"]').addEventListener('input', (e) => { r.horaFija = e.target.value; });
    card.querySelector('[data-campo="minutosAntes"]').addEventListener('input', (e) => { r.minutosAntes = Number(e.target.value); });
    card.querySelector('[data-campo="canalCorreo"]').addEventListener('change', (e) => { r.canalCorreo = e.target.checked; });
    card.querySelector('[data-campo="canalWhatsapp"]').addEventListener('change', (e) => { r.canalWhatsapp = e.target.checked; });
    card.querySelector('[data-campo="plantilla"]').addEventListener('input', (e) => { r.plantilla = e.target.value; });
  });
  recordatorios = { r1: lista[0], r2: lista[1] };
}
document.querySelector('[data-guardar="recordatorios"]').addEventListener('click', async () => {
  if ((!recordatorios.r1.canalCorreo && !recordatorios.r1.canalWhatsapp) || (!recordatorios.r2.canalCorreo && !recordatorios.r2.canalWhatsapp)) {
    mostrarToast('⚠️ Elige al menos un canal para cada recordatorio'); return;
  }
  try {
    await set(ref(db, 'agendamiento/config/recordatorios'), recordatorios);
    mostrarToast('✅ Recordatorios guardados');
  } catch (err) {
    console.error('No se pudieron guardar los recordatorios:', err);
    mostrarToast('⚠️ No se pudieron guardar los recordatorios: ' + err.message);
  }
});

/* --- CLOSERS --- */
/* Las citas solo guardan agendada/cancelada/reagendada (las escriben las funciones); lo que pasó en la llamada
   (se presentó, No-Show, cierre) lo marca el closer en sus leads. Por eso "realizadas" y "cerradas" salen de los leads.
   Una cita reagendada no cuenta como recibida: la reemplaza la cita nueva. */
function contarParaCloser(closerId) {
  const leadsCloser = leadsTodos.filter(l => l.closerId === closerId);
  return {
    recibidas: citasTodas.filter(c => c.closerUid === closerId && c.estado !== 'reagendada').length,
    realizadas: leadsCloser.filter(l => ESTADOS_LLAMADA_REALIZADA.includes(l.estado)).length,
    cerradas: leadsCloser.filter(l => l.estado === 'cerrado').length
  };
}
// Estado que se muestra en la Agenda General: el de la cita, afinado con lo que marcó el closer.
function estadoVisibleCita(c, leadPorCita) {
  if (c.estado !== 'agendada') return c.estado;
  const lead = leadPorCita[c.id];
  if (!lead) return 'agendada';
  if (lead.estado === 'no_show') return 'no_show';
  if (lead.estado === 'cerrado') return 'cerrada';
  return 'realizada';
}
function renderClosers() {
  const tbody = document.querySelector('#tabla-closers tbody');
  tbody.innerHTML = closers.map(c => {
    const cont = contarParaCloser(c.id);
    const foto = c.fotoUrl
      ? `<img src="${esc(c.fotoUrl)}" alt="" style="width:36px; height:36px; border-radius:50%; object-fit:cover;">`
      : `<span style="display:inline-flex; width:36px; height:36px; border-radius:50%; background:var(--color-borde); align-items:center; justify-content:center; font-size:13px; color:var(--color-ink-soft);">${esc((c.nombre || '?').charAt(0).toUpperCase())}</span>`;
    return `
    <tr data-id="${c.id}">
      <td class="adm-td-libre">${foto}</td>
      <td data-th="Nombre">${esc(c.nombre)} ${esc(c.apellido || '')}</td>
      <td data-th="Correo">${esc(c.correo)}</td>
      <td data-th="WhatsApp">${esc(c.whatsapp || '—')}</td>
      <td data-th="País">${esc(c.pais || '—')}</td>
      <td data-th="Agendas Recibidas">${cont.recibidas}</td>
      <td data-th="Llamadas Realizadas">${cont.realizadas}</td>
      <td data-th="Ventas Cerradas">${cont.cerradas}</td>
      <td data-th="Estado"><span class="adm-badge-estado ${c.activo ? 'activo' : 'inactivo'}">${c.activo ? 'Activo' : 'Inactivo'}</span></td>
      <td class="adm-acciones-cell">
        <button type="button" class="ag-btn ag-btn--ghost" style="width:auto; padding:6px 10px; font-size:12px;" data-accion="editar">Editar</button>
        <button type="button" class="ag-btn ag-btn--ghost" style="width:auto; padding:6px 10px; font-size:12px;" data-accion="reset-password">Restablecer contraseña</button>
        <button type="button" class="ag-btn ag-btn--ghost" style="width:auto; padding:6px 10px; font-size:12px;" data-accion="toggle">${c.activo ? 'Desactivar' : 'Activar'}</button>
      </td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('[data-accion="toggle"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.closest('tr').dataset.id; const c = closers.find(x => x.id === id);
      c.activo = !c.activo;
      await update(ref(db, `agendamiento/staff/${id}`), { activo: c.activo });
      renderClosers(); mostrarToast(c.activo ? `${c.nombre} activado` : `${c.nombre} desactivado`);
    });
  });
  tbody.querySelectorAll('[data-accion="reset-password"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.closest('tr').dataset.id; const c = closers.find(x => x.id === id);
      if (!confirm(`¿Enviar correo de restablecer contraseña a ${c.nombre} (${c.correo})?`)) return;
      btn.disabled = true;
      try {
        await solicitarRecuperacion(app, c.correo);
        mostrarToast(`✅ Le llegó un correo a ${c.correo} para restablecer su contraseña`);
      } catch (err) {
        mostrarToast('⚠️ No se pudo enviar el correo: ' + (err.code || err.message));
      } finally { btn.disabled = false; }
    });
  });
  tbody.querySelectorAll('[data-accion="editar"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.closest('tr').dataset.id; const c = closers.find(x => x.id === id);
      cargarCloserEnFormulario(c);
    });
  });
}

function poblarSelectPaises(selectEl, valorActual) {
  selectEl.innerHTML = listaPaises().map(p => `<option value="${p.nombre}" ${p.nombre === valorActual ? 'selected' : ''}>${p.nombre}</option>`).join('');
}
poblarSelectPaises(document.getElementById('closer-pais'), '');

function limpiarFormularioCloser() {
  document.getElementById('closer-id-edicion').value = '';
  document.getElementById('closer-nombre').value = '';
  document.getElementById('closer-apellido').value = '';
  document.getElementById('closer-correo').value = '';
  document.getElementById('closer-whatsapp').value = '';
  document.getElementById('closer-fecha-nacimiento').value = '';
  poblarSelectPaises(document.getElementById('closer-pais'), '');
  document.getElementById('closer-foto').value = '';
  const preview = document.getElementById('closer-foto-preview');
  preview.src = ''; preview.classList.add('hidden');
  document.getElementById('closer-panel-titulo').textContent = 'Agregar closer';
  document.getElementById('btn-agregar-closer').textContent = '+ Agregar';
  document.getElementById('closer-correo').disabled = false;
  document.getElementById('btn-cancelar-edicion-closer').style.display = 'none';
}
function cargarCloserEnFormulario(c) {
  document.getElementById('closer-id-edicion').value = c.id;
  document.getElementById('closer-nombre').value = c.nombre || '';
  document.getElementById('closer-apellido').value = c.apellido || '';
  document.getElementById('closer-correo').value = c.correo || '';
  document.getElementById('closer-correo').disabled = true; // el correo no se cambia al editar (es el login)
  document.getElementById('closer-whatsapp').value = c.whatsapp || '';
  document.getElementById('closer-fecha-nacimiento').value = c.fechaNacimiento || '';
  poblarSelectPaises(document.getElementById('closer-pais'), c.pais || '');
  const preview = document.getElementById('closer-foto-preview');
  if (c.fotoUrl) { preview.src = c.fotoUrl; preview.classList.remove('hidden'); } else { preview.classList.add('hidden'); }
  document.getElementById('closer-panel-titulo').textContent = `Editando a ${c.nombre}`;
  document.getElementById('btn-agregar-closer').textContent = 'Guardar cambios';
  document.getElementById('btn-cancelar-edicion-closer').style.display = '';
  document.getElementById('sec-closers').scrollIntoView({ behavior: 'smooth', block: 'end' });
}
document.getElementById('btn-cancelar-edicion-closer').addEventListener('click', limpiarFormularioCloser);

async function subirFotoCloser(uid, archivo) {
  const storageRef = sref(storageInstance, `fotos-perfil/${uid}`);
  await uploadBytes(storageRef, archivo);
  return await getDownloadURL(storageRef);
}

document.getElementById('btn-agregar-closer').addEventListener('click', async () => {
  const idEdicion = document.getElementById('closer-id-edicion').value;
  const nombre = document.getElementById('closer-nombre').value.trim();
  const apellido = document.getElementById('closer-apellido').value.trim();
  const correo = document.getElementById('closer-correo').value.trim();
  const whatsapp = document.getElementById('closer-whatsapp').value.trim();
  const fechaNacimiento = document.getElementById('closer-fecha-nacimiento').value;
  const pais = document.getElementById('closer-pais').value;
  const archivoFoto = document.getElementById('closer-foto').files[0] || null;

  if (!nombre || !apellido || !correo || !whatsapp || !fechaNacimiento || !pais) {
    mostrarToast('⚠️ Completa todos los campos obligatorios'); return;
  }

  const btn = document.getElementById('btn-agregar-closer');
  btn.disabled = true;

  if (idEdicion) {
    // --- Editar closer existente ---
    btn.textContent = 'Guardando...';
    try {
      const datos = { nombre, apellido, whatsapp, fechaNacimiento, pais };
      if (archivoFoto) datos.fotoUrl = await subirFotoCloser(idEdicion, archivoFoto);
      await update(ref(db, `agendamiento/staff/${idEdicion}`), datos);
      const c = closers.find(x => x.id === idEdicion);
      Object.assign(c, datos);
      renderClosers();
      limpiarFormularioCloser();
      mostrarToast(`✅ ${nombre} actualizado`);
    } catch (err) {
      mostrarToast('⚠️ No se pudo guardar: ' + err.message);
    } finally { btn.disabled = false; }
    return;
  }

  // --- Agregar closer nuevo ---
  btn.textContent = 'Creando...';
  try {
    const solicitudRef = push(ref(db, 'agendamiento/solicitudesCloser'));
    await set(solicitudRef, { nombre, apellido, correo, whatsapp, fechaNacimiento, pais, rol: 'closer', createdAt: Date.now() });
    const resultado = await new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => reject(new Error('timeout')), 15000);
      onValue(solicitudRef, (snap) => {
        const val = snap.val();
        if (!val || !val.resultado) return;
        clearTimeout(timeoutId);
        if (val.resultado.estado === 'ok') resolve(val.resultado);
        else reject(new Error(val.resultado.mensaje));
      });
    });
    if (archivoFoto) {
      const fotoUrl = await subirFotoCloser(resultado.uid, archivoFoto);
      await update(ref(db, `agendamiento/staff/${resultado.uid}`), { fotoUrl });
    }
    mostrarToast(`✅ ${nombre} ya puede iniciar sesión — le llegó un correo con su acceso`);
    limpiarFormularioCloser();
    const staffSnap = await get(ref(db, 'agendamiento/staff'));
    closers = staffSnap.exists() ? Object.entries(staffSnap.val()).filter(([, s]) => s.rol === 'closer').map(([id, s]) => ({ id, ...s })) : [];
    renderClosers();
    actualizarSelectFiltroCloser();
  } catch (err) {
    mostrarToast('⚠️ ' + err.message);
  } finally { btn.disabled = false; btn.textContent = idEdicion ? 'Guardar cambios' : '+ Agregar'; }
});

/* --- AGENDA GENERAL --- */
function actualizarSelectFiltroCloser() {
  const sel = document.getElementById('filtro-closer');
  const actual = sel.value;
  sel.innerHTML = '<option value="">Todos</option>' + closers.map(c => `<option value="${c.id}">${esc(c.nombre)} ${esc(c.apellido || '')}</option>`).join('');
  sel.value = actual;
}

document.getElementById('filtro-rango').addEventListener('change', (e) => {
  const esPersonalizado = e.target.value === 'personalizado';
  document.getElementById('filtro-fecha-desde-cont').style.display = esPersonalizado ? '' : 'none';
  document.getElementById('filtro-fecha-hasta-cont').style.display = esPersonalizado ? '' : 'none';
  renderAgendaGeneral();
});
document.getElementById('filtro-fecha-desde').addEventListener('change', renderAgendaGeneral);
document.getElementById('filtro-fecha-hasta').addEventListener('change', renderAgendaGeneral);
document.getElementById('filtro-closer').addEventListener('change', renderAgendaGeneral);
document.getElementById('filtro-estado').addEventListener('change', renderAgendaGeneral);

function rangoFechasElegido() {
  const rango = document.getElementById('filtro-rango').value;
  const ahora = Date.now();
  if (rango === 'todo') return { desde: -Infinity, hasta: Infinity };
  if (rango === 'personalizado') {
    const desdeStr = document.getElementById('filtro-fecha-desde').value;
    const hastaStr = document.getElementById('filtro-fecha-hasta').value;
    return {
      desde: desdeStr ? new Date(desdeStr + 'T00:00:00').getTime() : -Infinity,
      hasta: hastaStr ? new Date(hastaStr + 'T23:59:59').getTime() : Infinity
    };
  }
  const dias = Number(rango);
  return { desde: ahora - dias * 24 * 60 * 60 * 1000, hasta: Infinity };
}
const ETIQUETAS_ESTADO = { agendada: 'Agendada', cancelada: 'Cancelada', reagendada: 'Reagendada', no_show: 'No-Show', realizada: 'Realizada', cerrada: 'Cerrada' };
function renderAgendaGeneral() {
  const staffPorId = Object.fromEntries(closers.map(c => [c.id, c]));
  const leadPorCita = Object.fromEntries(leadsTodos.filter(l => l.citaId).map(l => [l.citaId, l]));
  const { desde, hasta } = rangoFechasElegido();
  const closerElegido = document.getElementById('filtro-closer').value;
  const estadoElegido = document.getElementById('filtro-estado').value;

  const filtradas = citasTodas
    .map(c => ({ ...c, estadoVisible: estadoVisibleCita(c, leadPorCita) }))
    .filter(c => c.inicioMs >= desde && c.inicioMs <= hasta)
    .filter(c => !closerElegido || c.closerUid === closerElegido)
    .filter(c => !estadoElegido || c.estadoVisible === estadoElegido)
    .sort((a, b) => b.inicioMs - a.inicioMs);

  document.querySelector('#tabla-agenda tbody').innerHTML = filtradas.map(c => `
    <tr>
      <td data-th="Fecha">${new Date(c.inicioMs).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })}</td>
      <td data-th="Hora">${new Date(c.inicioMs).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })}</td>
      <td data-th="Closer">${esc((staffPorId[c.closerUid] && staffPorId[c.closerUid].nombre) || '—')}</td>
      <td data-th="Lead"><button type="button" class="adm-enlace-ficha" data-ficha="${esc(c.id)}">${esc(c.leadNombre)}</button></td>
      <td data-th="Estado"><span class="adm-badge-estado ${c.estadoVisible === 'agendada' || c.estadoVisible === 'cerrada' ? 'activo' : 'inactivo'}">${ETIQUETAS_ESTADO[c.estadoVisible] || esc(c.estadoVisible)}</span></td>
    </tr>`).join('') || '<tr><td colspan="5" style="color:var(--color-ink-soft);">No hay llamadas en este rango.</td></tr>';
}

/* --- LEADS: cada persona que agendó (y los leads manuales de los closers), con su ficha completa --- */
function nombreCloser(id) {
  const c = closers.find(x => x.id === id);
  return c ? (`${c.nombre || ''} ${c.apellido || ''}`.trim() || c.correo) : '—';
}
const ETIQUETAS_LEAD = { se_presento: 'Se presenta a llamada', en_seguimiento: 'En Seguimiento', cerrado: 'Cerrado', no_show: 'No-Show', baja: 'Dado de baja' };
function nombreProgramaLead(v) { const p = PROGRAMAS.find(x => x.v === v); return p ? p.t : (v || ''); }

function listaDeLeads() {
  const leadPorCita = Object.fromEntries(leadsTodos.filter(l => l.citaId).map(l => [l.citaId, l]));
  const deCitas = citasTodas.filter(c => c.estado !== 'reagendada').map(c => {
    const l = leadPorCita[c.id];
    return {
      id: c.id, nombre: c.leadNombre, correo: c.leadCorreo, telefono: c.leadTelefono, respuestas: c.respuestas,
      inicioMs: c.inicioMs, meetLink: c.meetLink, closerNombre: nombreCloser(c.closerUid),
      estadoTxt: l ? (ETIQUETAS_LEAD[l.estado] || l.estado) : (ETIQUETAS_ESTADO[c.estado] || c.estado),
      programaTxt: l && l.estado === 'cerrado' ? nombreProgramaLead(l.programa) : '',
      origenTxt: 'Agendó en la página', bitacora: l && l.bitacora, orden: c.inicioMs || c.createdAt || 0
    };
  });
  const manuales = leadsTodos.filter(l => !l.citaId).map(l => ({
    id: l.id, nombre: l.nombre, correo: l.correo, telefono: l.telefono, respuestas: null,
    inicioMs: null, closerNombre: nombreCloser(l.closerId),
    estadoTxt: ETIQUETAS_LEAD[l.estado] || l.estado, programaTxt: l.estado === 'cerrado' ? nombreProgramaLead(l.programa) : '',
    origenTxt: 'Agregado a mano por el closer', bitacora: l.bitacora, orden: l.createdAt || 0
  }));
  return [...deCitas, ...manuales].sort((a, b) => b.orden - a.orden);
}

function renderLeadsDirector() {
  const texto = (document.getElementById('leads-buscar').value || '').trim().toLowerCase();
  const lista = listaDeLeads().filter(l => !texto || [l.nombre, l.correo, l.telefono].some(v => String(v || '').toLowerCase().includes(texto)));
  document.querySelector('#tabla-leads tbody').innerHTML = lista.map(l => `
    <tr>
      <td data-th="Llamada">${l.inicioMs ? new Date(l.inicioMs).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : 'Sin llamada'}</td>
      <td data-th="Lead">${esc(l.nombre)}</td>
      <td data-th="Contacto" style="overflow-wrap:anywhere;">${esc(l.telefono || '—')}<br><span style="color:var(--color-ink-soft);">${esc(l.correo || '')}</span></td>
      <td data-th="Closer">${esc(l.closerNombre)}</td>
      <td data-th="Estado">${esc(l.estadoTxt)}${l.programaTxt ? ` (${esc(l.programaTxt)})` : ''}</td>
      <td data-th="Ficha"><button type="button" class="adm-btn-chico adm-btn-chico--accent" style="white-space:nowrap;" data-ficha="${esc(l.id)}">👤 Ver ficha</button></td>
    </tr>`).join('') || '<tr><td colspan="6" style="color:var(--color-ink-soft);">Todavía no hay leads.</td></tr>';
}

async function cargarCitasYLeads() {
  const citasSnap = await get(ref(db, 'agendamiento/citas'));
  citasTodas = citasSnap.exists() ? Object.entries(citasSnap.val()).map(([id, c]) => ({ id, ...c })) : [];
  const leadsSnaps = await Promise.all(closers.map(c => get(ref(db, `agendamiento/leadsPorCloser/${c.id}`))));
  leadsTodos = leadsSnaps.flatMap((snap, i) => snap.exists() ? Object.entries(snap.val()).map(([id, l]) => ({ id, closerId: closers[i].id, ...l })) : []);
}

function abrirFichaPorId(id) {
  const datos = listaDeLeads().find(l => l.id === id);
  if (datos) abrirFichaLead(datos);
}
['tabla-leads', 'tabla-agenda'].forEach(idTabla => {
  document.getElementById(idTabla).addEventListener('click', (ev) => {
    const boton = ev.target.closest('[data-ficha]');
    if (boton) abrirFichaPorId(boton.dataset.ficha);
  });
});
document.getElementById('leads-buscar').addEventListener('input', renderLeadsDirector);
document.getElementById('leads-actualizar').addEventListener('click', async (ev) => {
  const boton = ev.currentTarget;
  boton.disabled = true;
  try {
    await cargarCitasYLeads();
    renderLeadsDirector(); renderAgendaGeneral(); renderCierres(); renderClosers();
    mostrarToast('✅ Leads actualizados');
  } catch (err) {
    console.error('No se pudieron actualizar los leads:', err);
    mostrarToast('⚠️ No se pudieron actualizar los leads');
  } finally { boton.disabled = false; }
});

/* --- CIERRES POR PROGRAMA (incluye Open) --- */
function renderCierres() {
  const cerrados = leadsTodos.filter(l => l.estado === 'cerrado');
  const fila = (nombre, lista) => {
    const celdas = PROGRAMAS.map(p => lista.filter(l => l.programa === p.v).length);
    return `<tr><td data-th="Closer">${esc(nombre)}</td>${celdas.map((n, i) => `<td data-th="${PROGRAMAS[i].t}">${n}</td>`).join('')}<td data-th="Total"><strong>${lista.length}</strong></td></tr>`;
  };
  document.querySelector('#tabla-cierres tbody').innerHTML =
    closers.map(c => fila(`${c.nombre || ''} ${c.apellido || ''}`.trim() || c.correo, cerrados.filter(l => l.closerId === c.id))).join('') +
    fila('Total', cerrados);
  const activos = leadsTodos.filter(l => !l.archivada);
  const cuenta = (e) => activos.filter(l => l.estado === e).length;
  document.getElementById('cierres-resumen').textContent =
    `Leads activos hoy: ${activos.length} (${cuenta('se_presento')} recién presentados a la llamada, ${cuenta('en_seguimiento')} en seguimiento). ` +
    `Incluye los leads agregados a mano por los closers.`;
}

/* --- MIS DATOS --- */
function renderMisDatos() {
  document.getElementById('misdatos-nombre').value = misDatos.nombre || '';
  document.getElementById('misdatos-correo').value = misDatos.correo || '';
}
document.getElementById('btn-guardar-misdatos').addEventListener('click', async () => {
  const nombre = document.getElementById('misdatos-nombre').value.trim();
  const correo = document.getElementById('misdatos-correo').value.trim();
  if (!nombre || !correo) { mostrarToast('⚠️ Completa nombre y correo'); return; }

  const btn = document.getElementById('btn-guardar-misdatos');
  btn.disabled = true; btn.textContent = 'Guardando...';
  try {
    const correoCambio = correo !== misDatos.correo;
    if (correoCambio) {
      const actual = prompt('Escribe tu contraseña actual para confirmar el cambio de correo:');
      if (!actual) { btn.disabled = false; btn.textContent = 'Guardar cambios'; return; }
      const usuario = authInstance.currentUser;
      const credencial = EmailAuthProvider.credential(usuario.email, actual);
      await reauthenticateWithCredential(usuario, credencial);
      await updateEmail(usuario, correo);
    }
    await update(ref(db, `agendamiento/staff/${miUid}`), { nombre, correo });
    misDatos = { ...misDatos, nombre, correo };
    document.getElementById('adm-sesion-nombre').textContent = nombre;
    mostrarToast('✅ Datos actualizados');
  } catch (err) {
    if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
      mostrarToast('⚠️ Tu contraseña actual no es correcta');
    } else if (err.code === 'auth/operation-not-allowed' || err.code === 'auth/requires-recent-login') {
      mostrarToast('⚠️ Tu proyecto de Firebase requiere verificar el correo nuevo antes de aplicarlo. Avísame para ajustarlo.');
    } else {
      mostrarToast('⚠️ No se pudo guardar: ' + (err.code || err.message));
    }
  } finally { btn.disabled = false; btn.textContent = 'Guardar cambios'; }
});

document.getElementById('btn-cambiar-password-misdatos').addEventListener('click', async () => {
  const actual = document.getElementById('misdatos-password-actual').value;
  const nueva = document.getElementById('misdatos-password-nueva').value;
  const repetir = document.getElementById('misdatos-password-repetir').value;

  if (!actual || !nueva || !repetir) { mostrarToast('⚠️ Completa las 3 contraseñas'); return; }
  if (nueva.length < 6) { mostrarToast('⚠️ La contraseña nueva debe tener al menos 6 caracteres'); return; }
  if (nueva !== repetir) { mostrarToast('⚠️ La contraseña nueva no coincide en ambos campos'); return; }

  const btn = document.getElementById('btn-cambiar-password-misdatos');
  btn.disabled = true; btn.textContent = 'Cambiando...';
  try {
    const usuario = authInstance.currentUser;
    const credencial = EmailAuthProvider.credential(usuario.email, actual);
    await reauthenticateWithCredential(usuario, credencial);
    await updatePassword(usuario, nueva);
    document.getElementById('misdatos-password-actual').value = '';
    document.getElementById('misdatos-password-nueva').value = '';
    document.getElementById('misdatos-password-repetir').value = '';
    mostrarToast('✅ Contraseña actualizada');
  } catch (err) {
    if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
      mostrarToast('⚠️ Tu contraseña actual no es correcta');
    } else {
      mostrarToast('⚠️ No se pudo cambiar: ' + (err.code || err.message));
    }
  } finally { btn.disabled = false; btn.textContent = 'Cambiar contraseña'; }
});

/* --- DISPONIBILIDAD DE CLOSERS (semana tipo, solo lectura) --- */
const SEM_DIAS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
const SEM_DIAS_LABEL = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const SEM_DIAS_LARGO = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const SEM_HORAS = Array.from({ length: 21 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`);
const SEM_COLORES = ['#1257B0', '#2F9E8F', '#E8A33D', '#8E5BD9', '#D64545', '#4D7C0F', '#DB2777', '#0E7490'];
let semClosers = [];       // [{ id, nombre, color, disp, horas }] — solo closers activos
let semSeleccion = null;   // null = todos; si no, arreglo de ids

function semCeldaLibre(disp, dia, i) { return !!(disp && disp[dia] && disp[dia][i]); }
function semActivos() { return semSeleccion ? semClosers.filter(c => semSeleccion.includes(c.id)) : semClosers; }
function semElegir(id) {
  if (id === 'todos') semSeleccion = null;
  else if (semSeleccion === null) semSeleccion = [id];
  else {
    semSeleccion = semSeleccion.includes(id) ? semSeleccion.filter(x => x !== id) : semSeleccion.concat(id);
    if (!semSeleccion.length || semSeleccion.length === semClosers.length) semSeleccion = null;
  }
  renderSemanaTipo();
}

async function cargarSemanaTipo() {
  const estado = document.getElementById('sem-estado');
  estado.textContent = 'Cargando disponibilidad…';
  try {
    const staffSnap = await get(ref(db, 'agendamiento/staff'));
    const activos = staffSnap.exists()
      ? Object.entries(staffSnap.val()).filter(([, s]) => s.rol === 'closer' && s.activo !== false).map(([id, s]) => ({ id, ...s }))
          .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id))
      : [];
    const dispSnaps = await Promise.all(activos.map(c => get(ref(db, `agendamiento/disponibilidad/${c.id}`))));
    semClosers = activos.map((c, idx) => {
      const disp = dispSnaps[idx].exists() ? dispSnaps[idx].val() : null;
      let celdas = 0;
      if (disp) SEM_DIAS.forEach(d => SEM_HORAS.forEach((_, i) => { if (disp[d] && disp[d][i]) celdas++; }));
      return {
        id: c.id,
        nombre: `${c.nombre || ''} ${c.apellido || ''}`.trim() || c.correo || 'Closer',
        color: SEM_COLORES[idx % SEM_COLORES.length],
        disp: celdas ? disp : null,
        horas: celdas / 2
      };
    });
    if (semSeleccion) {
      semSeleccion = semSeleccion.filter(id => semClosers.some(c => c.id === id));
      if (!semSeleccion.length || semSeleccion.length === semClosers.length) semSeleccion = null;
    }
    estado.textContent = '';
    document.getElementById('sem-actualizado').textContent = `Actualizado a las ${new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
    renderSemanaTipo();
  } catch (err) {
    estado.textContent = 'No pudimos cargar la disponibilidad. Intenta de nuevo con "Actualizar".';
  }
}

function renderSemanaTipo() {
  const chips = document.getElementById('sem-chips');
  const grid = document.getElementById('sem-grid');
  const detalle = document.getElementById('sem-detalle');
  const leyenda = document.getElementById('sem-leyenda');
  const resumen = document.getElementById('sem-resumen');
  chips.innerHTML = ''; grid.innerHTML = ''; leyenda.innerHTML = ''; resumen.textContent = '';

  if (!semClosers.length) {
    document.getElementById('sem-estado').textContent = 'Aún no hay closers activos. Agrega uno en la pestaña Closers.';
    detalle.textContent = '';
    return;
  }
  document.getElementById('sem-estado').textContent = '';

  const crearChip = (id, on, contenido) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'adm-sem-chip' + (on ? ' is-on' : '');
    contenido(b);
    b.addEventListener('click', () => semElegir(id));
    chips.appendChild(b);
  };
  crearChip('todos', semSeleccion === null, b => { b.textContent = 'Todos'; });
  semClosers.forEach(c => crearChip(c.id, semSeleccion !== null && semSeleccion.includes(c.id), b => {
    const punto = document.createElement('span');
    punto.className = 'adm-sem-punto'; punto.style.background = c.color;
    b.appendChild(punto);
    b.appendChild(document.createTextNode(c.nombre));
    if (!c.disp) {
      const aviso = document.createElement('span');
      aviso.className = 'adm-sem-aviso'; aviso.textContent = '⚠ sin horarios';
      b.appendChild(aviso);
    }
  }));

  const activos = semActivos();
  const multi = activos.length > 1;
  resumen.textContent = activos.map(c => c.disp
    ? `${c.nombre}: ${c.horas.toLocaleString('es-CL', { maximumFractionDigits: 1 })} h por semana`
    : `${c.nombre}: sin disponibilidad cargada`).join('   ·   ');

  grid.appendChild(document.createElement('div'));
  SEM_DIAS_LABEL.forEach(d => {
    const cab = document.createElement('div');
    cab.className = 'adm-sem-cab'; cab.textContent = d;
    grid.appendChild(cab);
  });
  SEM_HORAS.forEach((hora, i) => {
    const etiqueta = document.createElement('div');
    etiqueta.className = 'adm-sem-hora' + (i % 2 ? ' is-media' : '');
    etiqueta.textContent = hora;
    grid.appendChild(etiqueta);
    const fin = SEM_HORAS[i + 1] || '19:30';
    SEM_DIAS.forEach((dia, d) => {
      const quienes = activos.filter(c => semCeldaLibre(c.disp, dia, i));
      const cel = document.createElement('div');
      cel.className = 'adm-sem-celda';
      if (multi) {
        cel.classList.add('n' + Math.min(quienes.length, 3));
        if (quienes.length) cel.textContent = String(quienes.length);
      } else if (quienes.length) {
        cel.style.background = activos[0].color; cel.style.borderColor = 'transparent';
      }
      const texto = `${SEM_DIAS_LARGO[d]} ${hora} a ${fin} — ${quienes.length ? quienes.map(c => c.nombre).join(', ') : 'nadie disponible'}`;
      cel.addEventListener('mouseenter', () => { detalle.textContent = texto; });
      cel.addEventListener('click', () => { detalle.textContent = texto; });
      grid.appendChild(cel);
    });
  });

  const cuadro = (clase, fondo) => {
    const item = document.createElement('span');
    item.className = 'adm-sem-leyenda-item';
    const q = document.createElement('span');
    q.className = 'cuadro ' + (clase || ''); if (fondo) { q.style.background = fondo; q.style.borderColor = 'transparent'; }
    item.appendChild(q);
    return item;
  };
  if (multi) {
    leyenda.appendChild(document.createTextNode('Closers disponibles:'));
    [0, 1, 2, 3].forEach(n => {
      const it = cuadro('n' + n);
      it.appendChild(document.createTextNode(n === 3 ? '3 o más' : String(n)));
      leyenda.appendChild(it);
    });
  } else {
    const it = cuadro('', activos[0].color);
    it.appendChild(document.createTextNode('Disponible'));
    leyenda.appendChild(it);
  }
  detalle.textContent = activos.every(c => !c.disp)
    ? (multi ? 'Ninguno de los closers seleccionados cargó su disponibilidad todavía.' : 'Este closer todavía no cargó su disponibilidad. Pídele que marque sus horarios en «Mi Disponibilidad».')
    : 'Pasa el cursor (o toca) una celda para ver quién está disponible.';
}
document.getElementById('sem-actualizar').addEventListener('click', cargarSemanaTipo);
/* --- fin disponibilidad de closers --- */

/* --- Calendarios de Google: qué calendarios cuentan como "ocupado" para cada closer --- */
let calendariosGoogle = null; // { actualizadoEn, items: [{ id, nombre }] }

async function cargarCalendariosGoogle() {
  try {
    const snap = await get(ref(db, 'agendamiento/calendariosGoogle'));
    calendariosGoogle = snap.exists() ? snap.val() : null;
  } catch (err) {
    console.error('No se pudo leer la lista de calendarios:', err);
    calendariosGoogle = null;
  }
  renderCalendariosGoogle();
  renderMentorias();
}

function renderCalendariosGoogle() {
  const cont = document.getElementById('cal-lista');
  const estado = document.getElementById('cal-estado');
  const items = calendariosGoogle && Array.isArray(calendariosGoogle.items) ? calendariosGoogle.items : [];
  if (!items.length) {
    estado.textContent = '';
    cont.innerHTML = '<p style="color:var(--color-ink-soft);">Aún no hay una lista de calendarios. Presiona "Actualizar lista de calendarios".</p>';
    return;
  }
  estado.textContent = 'Lista actualizada el ' + new Date(calendariosGoogle.actualizadoEn).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' });
  const activos = closers.filter(c => c.activo !== false);
  cont.innerHTML = activos.map(c => {
    const elegidos = Object.values(c.calendariosOcupado || {});
    const idsLista = new Set(items.map(i => i.id));
    // Si alguno elegido ya no aparece en la lista, se muestra igual para no perderlo sin querer.
    const extra = elegidos.filter(id => !idsLista.has(id)).map(id => ({ id, nombre: id }));
    const filas = [...items, ...extra].map(i => `
      <label style="display:flex; align-items:center; gap:10px; padding:6px 0; font-size:14px; cursor:pointer;">
        <input type="checkbox" data-cal-id="${esc(i.id)}" ${elegidos.includes(i.id) ? 'checked' : ''}>
        <span>${esc(i.nombre)}</span>
      </label>`).join('');
    return `
    <div class="ag-panel" style="margin-bottom:16px;" data-closer="${esc(c.id)}">
      <h2 style="font-size:15px;">${esc(c.nombre)} ${esc(c.apellido || '')}</h2>
      <p class="ag-sub" style="margin-bottom:8px;">Marca los calendarios que, cuando estén ocupados, deben bloquear los horarios de ${esc(c.nombre)}.</p>
      ${filas}
      <button type="button" class="ag-btn ag-btn--primario" style="width:auto; margin-top:10px;" data-accion="guardar-calendarios">Guardar</button>
    </div>`;
  }).join('');
  cont.querySelectorAll('[data-accion="guardar-calendarios"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const panel = btn.closest('[data-closer]');
      const id = panel.dataset.closer;
      const marcados = [...panel.querySelectorAll('input[data-cal-id]:checked')].map(i => i.dataset.calId);
      btn.disabled = true;
      try {
        await set(ref(db, `agendamiento/staff/${id}/calendariosOcupado`), marcados.length ? marcados : null);
        const c = closers.find(x => x.id === id);
        if (c) c.calendariosOcupado = marcados.length ? marcados : null;
        mostrarToast(marcados.length ? '✅ Guardado. En unos minutos se bloquearán los horarios ocupados.' : '✅ Guardado. Ya no se bloquea nada desde Google Calendar.');
      } catch (err) {
        mostrarToast('⚠️ No se pudo guardar: ' + err.message);
      } finally { btn.disabled = false; }
    });
  });
}

async function pedirListaCalendarios() {
  const btn = document.getElementById('cal-actualizar');
  const estado = document.getElementById('cal-estado');
  btn.disabled = true;
  estado.textContent = 'Leyendo tus calendarios de Google…';
  try {
    const solicitudRef = push(ref(db, 'agendamiento/solicitudesCalendarios'));
    await set(solicitudRef, { createdAt: Date.now() });
    await new Promise((resolve, reject) => {
      let apagar = () => {};
      const timeoutId = setTimeout(() => { apagar(); reject(new Error('Tardó demasiado. Intenta de nuevo en un momento.')); }, 30000);
      apagar = onValue(solicitudRef, (snap) => {
        const val = snap.val();
        if (!val || !val.resultado) return;
        clearTimeout(timeoutId);
        apagar();
        if (val.resultado.estado === 'ok') resolve(); else reject(new Error(val.resultado.mensaje || 'No se pudo leer la lista.'));
      });
    });
    try { await remove(solicitudRef); } catch (e) { /* no es crítico */ }
    await cargarCalendariosGoogle();
    mostrarToast('✅ Lista de calendarios actualizada');
  } catch (err) {
    estado.textContent = '';
    mostrarToast('⚠️ ' + err.message);
  } finally { btn.disabled = false; }
}
document.getElementById('cal-actualizar').addEventListener('click', pedirListaCalendarios);
/* --- fin calendarios de Google --- */

/* --- MENTORÍAS CON ALUMNOS: agenda pública /mentoria para mentorías personalizadas con Maca y Felipe ---
   Config en mentoriasPersonalizadas/config (la lee el servidor para armar los horarios y crear el evento en
   el calendario de destino). Lo que se edita acá vive en este objeto hasta que se pulsa Guardar. */
const URL_MENTORIAS = 'https://app.somosuneq.com/mentoria';
const DIAS_MP = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
const DIAS_MP_LABEL = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const HORAS_MP = Array.from({ length: 21 }, (_, i) => `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
let mentoriasConfig = null, mentoriasReservas = [], mentoriasCupos = null, arrastreMP = false, valorArrastreMP = false;

function configMentoriasPorDefecto() {
  const items = (calendariosGoogle && calendariosGoogle.items) || [];
  const agencia = items.find(i => /agencia uneq/i.test(i.nombre));
  return {
    activo: false, titulo: 'Mentoría personalizada con Maca y Felipe', descripcion: 'Elige el día y horario que más te acomode.',
    duracionMinutos: 60, colchonMinutos: 10, anticipacionMinimaHoras: 24, diasMaximoFuturo: 21, soloAlumnos: true,
    calendarioDestino: agencia ? { id: agencia.id, nombre: agencia.nombre } : null, calendariosOcupado: [],
    disponibilidad: Object.fromEntries(DIAS_MP.map((d, i) => [d, HORAS_MP.map((h, k) => i < 5 && k >= 2 && k < 18)]))
  };
}

async function cargarMentorias() {
  try {
    const [cfgSnap, resSnap, cuposSnap] = await Promise.all([
      get(ref(db, 'mentoriasPersonalizadas/config')), get(ref(db, 'mentoriasPersonalizadas/reservas')), get(ref(db, 'mentoriasPersonalizadas/cuposPublicos'))
    ]);
    mentoriasConfig = { ...configMentoriasPorDefecto(), ...(cfgSnap.exists() ? cfgSnap.val() : {}) };
    mentoriasConfig.calendariosOcupado = Object.values(mentoriasConfig.calendariosOcupado || {});
    DIAS_MP.forEach(d => { if (!Array.isArray(mentoriasConfig.disponibilidad[d])) mentoriasConfig.disponibilidad[d] = HORAS_MP.map(() => false); });
    mentoriasReservas = resSnap.exists() ? Object.entries(resSnap.val()).map(([id, r]) => ({ id, ...r })) : [];
    mentoriasCupos = cuposSnap.exists() ? cuposSnap.val() : null;
  } catch (err) {
    console.error('No se pudo cargar la configuración de mentorías:', err);
    mostrarToast('⚠️ No se pudo cargar la sección de mentorías');
    return;
  }
  renderMentorias();
}

function renderMentorias() {
  const cfg = mentoriasConfig;
  if (!cfg) return;
  const cont = document.getElementById('mp-contenido');
  const items = (calendariosGoogle && Array.isArray(calendariosGoogle.items)) ? calendariosGoogle.items : [];
  const idsLista = new Set(items.map(i => i.id));
  const destinoId = cfg.calendarioDestino && cfg.calendarioDestino.id;
  const extras = cfg.calendariosOcupado.filter(id => !idsLista.has(id)).map(id => ({ id, nombre: id }));
  const todos = [...items, ...extras];
  const opcionesDestino = (destinoId && !idsLista.has(destinoId) ? [{ id: destinoId, nombre: cfg.calendarioDestino.nombre || destinoId }] : []).concat(items)
    .map(i => `<option value="${esc(i.id)}" ${i.id === destinoId ? 'selected' : ''}>${esc(i.nombre)}</option>`).join('');

  const estadoHorarios = !cfg.activo ? 'Cerrado: los alumnos ven "no hay horarios por ahora".'
    : mentoriasCupos && mentoriasCupos.actualizadoEn
      ? `Se ofrecen ${Object.values(mentoriasCupos.dias || {}).reduce((n, l) => n + (l || []).length, 0)} horarios en los próximos ${cfg.diasMaximoFuturo} días (actualizado ${new Date(mentoriasCupos.actualizadoEn).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })}${mentoriasCupos.error ? ' — con un error al leer Google Calendar' : ''}).`
      : 'Guarda los cambios para que se calculen los horarios.';

  cont.innerHTML = `
    <div class="ag-panel" style="margin-bottom:16px;">
      <label style="display:flex; gap:10px; align-items:center; font-weight:600; cursor:pointer;"><input type="checkbox" id="mp-activo" ${cfg.activo ? 'checked' : ''}> Mentorías abiertas a reservas</label>
      <p class="ag-sub" style="margin:8px 0 12px;">${esc(estadoHorarios)}</p>
      <label style="font-size:13px; color:var(--color-ink-soft);">Link para compartir con los alumnos</label>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
        <input type="text" readonly id="mp-link" value="${URL_MENTORIAS}" style="flex:1; min-width:220px; padding:10px 12px; border:1px solid var(--color-border); border-radius:8px; background:var(--color-surface-alt);">
        <button type="button" class="ag-btn ag-btn--ghost" style="width:auto;" id="mp-copiar">Copiar link</button>
        <a class="ag-btn ag-btn--ghost" style="width:auto; text-decoration:none;" href="${URL_MENTORIAS}" target="_blank" rel="noopener">Ver página</a>
      </div>
    </div>

    <div class="ag-panel" style="margin-bottom:16px;">
      <h2 style="font-size:15px;">Datos de la mentoría</h2>
      <div class="ag-field"><label>Título (lo ven los alumnos)</label><input type="text" data-mp="titulo" maxlength="120" value="${esc(cfg.titulo)}"></div>
      <div class="ag-field"><label>Texto debajo del título</label><input type="text" data-mp="descripcion" maxlength="300" value="${esc(cfg.descripcion || '')}"></div>
      <div class="adm-fila">
        <div class="ag-field"><label>Duración (minutos)</label><input type="number" min="15" step="15" data-mp="duracionMinutos" value="${esc(cfg.duracionMinutos)}"></div>
        <div class="ag-field"><label>Colchón antes y después (minutos)</label><input type="number" min="0" step="5" data-mp="colchonMinutos" value="${esc(cfg.colchonMinutos)}"></div>
      </div>
      <div class="adm-fila">
        <div class="ag-field"><label>Anticipación mínima (horas)</label><input type="number" min="0" data-mp="anticipacionMinimaHoras" value="${esc(cfg.anticipacionMinimaHoras)}"></div>
        <div class="ag-field"><label>Cuántos días hacia adelante se puede reservar</label><input type="number" min="1" max="90" data-mp="diasMaximoFuturo" value="${esc(cfg.diasMaximoFuturo)}"></div>
      </div>
      <label style="display:flex; gap:10px; align-items:flex-start; cursor:pointer; font-size:14px;"><input type="checkbox" data-mp-check="soloAlumnos" ${cfg.soloAlumnos ? 'checked' : ''} style="margin-top:3px;"> <span>Solo alumnos: el correo que escriban debe ser el de su ficha en la app. Si lo desmarcas, cualquiera con el link puede reservar.</span></label>
    </div>

    <div class="ag-panel" style="margin-bottom:16px;">
      <h2 style="font-size:15px;">Calendarios</h2>
      <p class="ag-sub" style="margin-bottom:10px;">Cada mentoría se crea con su Meet en el calendario de destino e invita al alumno. Ese calendario cuenta siempre como ocupado, y puedes sumar otros para que nunca se solape con nada.</p>
      ${items.length ? `
      <div class="ag-field"><label>Calendario de destino</label><select id="mp-destino">${opcionesDestino}</select></div>
      <label style="font-size:13px; color:var(--color-ink-soft);">Además, no ofrecer horarios en que esté ocupado:</label>
      <div id="mp-cruzar" style="margin-top:6px;">${todos.map(i => `
        <label style="display:flex; align-items:center; gap:10px; padding:5px 0; font-size:14px; cursor:pointer;">
          <input type="checkbox" data-mp-cal="${esc(i.id)}" ${i.id === destinoId || cfg.calendariosOcupado.includes(i.id) ? 'checked' : ''} ${i.id === destinoId ? 'disabled' : ''}>
          <span>${esc(i.nombre)}${i.id === destinoId ? ' <em style="color:var(--color-ink-soft);">(destino, siempre cuenta)</em>' : ''}</span>
        </label>`).join('')}</div>`
      : '<p style="color:var(--color-ink-soft);">Primero carga tus calendarios: ve a "Calendarios de Google" y pulsa "Actualizar lista de calendarios".</p>'}
    </div>

    <div class="ag-panel" style="margin-bottom:16px;">
      <h2 style="font-size:15px;">Horarios en que ofrecen mentorías</h2>
      <p class="ag-sub" style="margin-bottom:10px;">Marca (o arrastra) las franjas de la semana, en hora de Chile. Se repiten cada semana y se descuenta todo lo que esté ocupado en los calendarios de arriba.</p>
      <div class="adm-disp-grid" id="mp-disp-grid"></div>
    </div>

    <button type="button" class="ag-btn ag-btn--primario" style="width:auto;" id="mp-guardar">Guardar cambios</button>

    <h2 style="font-size:16px; margin:28px 0 10px;">Mentorías agendadas</h2>
    <table class="adm-tabla" id="tabla-mentorias">
      <thead><tr><th>Fecha</th><th>Alumno</th><th>Contacto</th><th>Qué quiere trabajar</th><th>Ficha</th></tr></thead>
      <tbody></tbody>
    </table>`;

  // Campos de texto y números
  cont.querySelectorAll('[data-mp]').forEach(input => {
    input.addEventListener('input', () => { cfg[input.dataset.mp] = input.type === 'number' ? Number(input.value) : input.value; });
  });
  cont.querySelector('[data-mp-check="soloAlumnos"]').addEventListener('change', (e) => { cfg.soloAlumnos = e.target.checked; });
  document.getElementById('mp-activo').addEventListener('change', (e) => { cfg.activo = e.target.checked; });
  document.getElementById('mp-copiar').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(URL_MENTORIAS); mostrarToast('✅ Link copiado'); }
    catch (err) { document.getElementById('mp-link').select(); mostrarToast('Selecciona el link y cópialo con Ctrl+C'); }
  });
  const destino = document.getElementById('mp-destino');
  if (destino) {
    destino.addEventListener('change', () => {
      const it = todos.find(i => i.id === destino.value);
      cfg.calendarioDestino = it ? { id: it.id, nombre: it.nombre } : null;
      renderMentorias();
    });
    cont.querySelectorAll('[data-mp-cal]').forEach(chk => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.mpCal;
        cfg.calendariosOcupado = chk.checked ? [...new Set([...cfg.calendariosOcupado, id])] : cfg.calendariosOcupado.filter(x => x !== id);
      });
    });
  }

  // Cuadrícula semanal (clic o arrastrar)
  const grid = document.getElementById('mp-disp-grid');
  let html = '<div></div>' + DIAS_MP_LABEL.map(d => `<div class="cabecera">${d}</div>`).join('');
  HORAS_MP.forEach((hora, h) => {
    html += `<div class="hora-label">${hora}</div>`;
    DIAS_MP.forEach(dia => { html += `<div class="adm-disp-celda ${cfg.disponibilidad[dia][h] ? 'is-activa' : ''}" data-dia="${dia}" data-h="${h}"></div>`; });
  });
  grid.innerHTML = html;
  const aplicar = (celda, valor) => { cfg.disponibilidad[celda.dataset.dia][Number(celda.dataset.h)] = valor; celda.classList.toggle('is-activa', valor); };
  grid.querySelectorAll('.adm-disp-celda').forEach(celda => {
    const empezar = (e) => { e.preventDefault(); arrastreMP = true; valorArrastreMP = !cfg.disponibilidad[celda.dataset.dia][Number(celda.dataset.h)]; aplicar(celda, valorArrastreMP); };
    celda.addEventListener('mousedown', empezar);
    celda.addEventListener('touchstart', empezar, { passive: false });
    celda.addEventListener('mouseenter', () => { if (arrastreMP) aplicar(celda, valorArrastreMP); });
  });
  grid.addEventListener('touchmove', (e) => {
    if (!arrastreMP) return;
    e.preventDefault();
    const t = e.touches[0];
    const el = document.elementFromPoint(t.clientX, t.clientY);
    if (el && el.classList.contains('adm-disp-celda')) aplicar(el, valorArrastreMP);
  }, { passive: false });

  document.getElementById('mp-guardar').addEventListener('click', guardarMentorias);
  renderReservasMentorias();
}
document.addEventListener('mouseup', () => { arrastreMP = false; });
document.addEventListener('touchend', () => { arrastreMP = false; });

async function guardarMentorias() {
  const cfg = mentoriasConfig;
  if (!cfg.calendarioDestino || !cfg.calendarioDestino.id) { mostrarToast('⚠️ Elige el calendario de destino'); return; }
  if (!(cfg.duracionMinutos >= 15)) { mostrarToast('⚠️ La duración debe ser de al menos 15 minutos'); return; }
  const boton = document.getElementById('mp-guardar');
  boton.disabled = true;
  try {
    await set(ref(db, 'mentoriasPersonalizadas/config'), {
      activo: !!cfg.activo, titulo: String(cfg.titulo || '').trim() || 'Mentoría personalizada', descripcion: String(cfg.descripcion || '').trim(),
      duracionMinutos: cfg.duracionMinutos, colchonMinutos: Math.max(0, cfg.colchonMinutos || 0),
      anticipacionMinimaHoras: Math.max(0, cfg.anticipacionMinimaHoras || 0), diasMaximoFuturo: Math.min(90, Math.max(1, cfg.diasMaximoFuturo || 21)),
      soloAlumnos: !!cfg.soloAlumnos, calendarioDestino: cfg.calendarioDestino,
      calendariosOcupado: cfg.calendariosOcupado.filter(id => id !== cfg.calendarioDestino.id), disponibilidad: cfg.disponibilidad
    });
    mostrarToast(cfg.activo ? '✅ Guardado. En un momento se actualizan los horarios que ven los alumnos.' : '✅ Guardado. Las reservas siguen cerradas hasta que marques "abiertas".');
    setTimeout(async () => { try { const s = await get(ref(db, 'mentoriasPersonalizadas/cuposPublicos')); mentoriasCupos = s.exists() ? s.val() : null; renderMentorias(); } catch (e) { /* no es crítico */ } }, 6000);
  } catch (err) {
    console.error('No se pudo guardar la configuración de mentorías:', err);
    mostrarToast('⚠️ No se pudo guardar: ' + err.message);
  } finally { boton.disabled = false; }
}

function renderReservasMentorias() {
  const desde = Date.now() - 86400000;
  const lista = mentoriasReservas.filter(r => r.inicioMs >= desde).sort((a, b) => a.inicioMs - b.inicioMs);
  document.querySelector('#tabla-mentorias tbody').innerHTML = lista.map(r => `
    <tr>
      <td data-th="Fecha">${esc(new Date(r.inicioMs).toLocaleString('es-CL', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }))}</td>
      <td data-th="Alumno">${esc(r.nombre)}</td>
      <td data-th="Contacto" style="overflow-wrap:anywhere;">${esc(r.telefono || '—')}<br><span style="color:var(--color-ink-soft);">${esc(r.correo || '')}</span></td>
      <td data-th="Qué quiere trabajar" style="max-width:280px; overflow-wrap:anywhere;">${esc(String(r.tema || '').slice(0, 140))}${String(r.tema || '').length > 140 ? '…' : ''}</td>
      <td data-th="Ficha"><button type="button" class="adm-btn-chico adm-btn-chico--accent" style="white-space:nowrap;" data-mp-ficha="${esc(r.id)}">👤 Ver ficha</button></td>
    </tr>`).join('') || '<tr><td colspan="5" style="color:var(--color-ink-soft);">Todavía no hay mentorías agendadas.</td></tr>';
  document.querySelectorAll('[data-mp-ficha]').forEach(b => b.addEventListener('click', () => {
    const r = mentoriasReservas.find(x => x.id === b.dataset.mpFicha);
    if (!r) return;
    abrirFichaLead({
      nombre: r.nombre, correo: r.correo, telefono: r.telefono, respuestas: { '¿Qué quiere trabajar en la mentoría?': r.tema || '' },
      inicioMs: r.inicioMs, meetLink: r.meetLink, estadoTxt: 'Mentoría agendada', origenTxt: 'Reservó en /mentoria'
    });
  }));
}

/* --- Arranque --- */
iniciarSesionStaff('directorComercial', async (uid) => {
  miUid = uid;
  const [genSnap, preguntasSnap, recordSnap, staffSnap, citasSnap] = await Promise.all([
    get(ref(db, 'agendamiento/config/general')), get(ref(db, 'agendamiento/config/preguntas')),
    get(ref(db, 'agendamiento/config/recordatorios')), get(ref(db, 'agendamiento/staff')), get(ref(db, 'agendamiento/citas'))
  ]);
  general = genSnap.exists() ? genSnap.val() : {};
  preguntas = preguntasSnap.exists() ? Object.entries(preguntasSnap.val()).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.orden || 0) - (b.orden || 0)) : [];
  recordatorios = recordSnap.exists() ? recordSnap.val() : {};
  closers = staffSnap.exists() ? Object.entries(staffSnap.val()).filter(([, s]) => s.rol === 'closer').map(([id, s]) => ({ id, ...s })) : [];
  citasTodas = citasSnap.exists() ? Object.entries(citasSnap.val()).map(([id, c]) => ({ id, ...c })) : [];
  misDatos = staffSnap.exists() && staffSnap.val()[miUid] ? staffSnap.val()[miUid] : {};
  // Los leads se leen closer por closer (las reglas no dan lectura del nodo completo).
  try {
    const leadsSnaps = await Promise.all(closers.map(c => get(ref(db, `agendamiento/leadsPorCloser/${c.id}`))));
    leadsTodos = leadsSnaps.flatMap((s, i) => s.exists() ? Object.entries(s.val()).map(([id, l]) => ({ id, closerId: closers[i].id, ...l })) : []);
  } catch (err) {
    console.error('No se pudieron cargar los leads de los closers:', err);
    leadsTodos = [];
  }

  renderGeneral(); renderPreguntas(); renderRotacion(); renderRecordatorios(); renderClosers();
  actualizarSelectFiltroCloser();
  renderAgendaGeneral();
  renderCierres();
  renderLeadsDirector();
  cargarCalendariosGoogle().then(cargarMentorias);
  renderMisDatos();
  if (misDatos.nombre) document.getElementById('adm-sesion-nombre').textContent = misDatos.nombre;
});

// Selector de código de país (bandera) en los campos de teléfono.
activarSelectoresTelefono();

iniciarSetters({ app, db });
