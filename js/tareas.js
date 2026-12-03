/* ============================================================
   tareas.js — menú "Tareas": el checklist propio de cada persona del equipo de trabajo.
   Vive en el Laboratorio UNEQ: vistas «Equipo Estratégico» y Director Estratégico.
   Quien hace la tarea marca pasos, deja su entrega y la pasa a "En revisión"; aprobar o pedir
   correcciones lo hace quien lleva el seguimiento.
   ============================================================ */
import { db, auth } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { getCurrentUserNombre } from './main.js';
import { leerEsDelEquipoDeTareas, ROLES_LABORATORIO } from './roles-cuenta.js';
import { claveCorreo, ESTADOS, ESTADOS_RESPONSABLE, NOMBRE_ETAPA, fechaCorta, ordenarTareas, insignias, htmlContenido } from './tareas-comun.js';
import { ref, get, update, query, orderByChild, equalTo, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const esc = escaparHtml;
let tareas = {};
let verAprobadas = false;
const abiertas = new Set();

const caja = () => document.getElementById('tareas-contenido');
const nav = () => document.querySelector('.nav-item[data-nav="tareas"]');

window.addEventListener('uneq:rol-aplicado', async (e) => {
  const role = e.detail && e.detail.role;
  tareas = {}; abiertas.clear();
  const item = nav();
  if (!item) return;
  const soloTareas = role === 'colaborador';
  item.classList.toggle('hidden', !soloTareas);
  // Las tareas viven en el Laboratorio UNEQ: el equipo las ve como su Checklist; el Director Estratégico, si además tiene propias.
  if (!auth.currentUser || !ROLES_LABORATORIO.includes(role)) return;
  const miembro = await leerEsDelEquipoDeTareas(db, auth.currentUser.email);
  item.classList.toggle('hidden', !(miembro || soloTareas));
  if (soloTareas) abrir();
});

async function abrir() {
  const cont = caja();
  if (!cont || !auth.currentUser) return;
  cont.innerHTML = '<p class="text-soft">Cargando…</p>';
  const clave = claveCorreo(auth.currentUser.email);
  try {
    const snap = await get(query(ref(db, 'tareas/lista'), orderByChild('responsable'), equalTo(clave)));
    tareas = snap.val() || {};
  } catch (err) {
    console.error('No se pudieron leer tus tareas:', err);
    cont.innerHTML = '<p class="text-soft">No se pudieron cargar tus tareas. Si ya no eres parte del equipo de trabajo, habla con quien te asigna.</p>';
    return;
  }
  pintar();
}

function htmlTarea([id, t]) {
  const cerrada = t.estado === 'aprobado';
  const hechos = t.pasosHechos || {};
  const pasos = t.pasos || [];
  const estados = [...new Set([t.estado, ...(cerrada ? [] : ESTADOS_RESPONSABLE)])];
  return `
    <details class="panel tar-item" data-id="${esc(id)}"${abiertas.has(id) ? ' open' : ''}>
      <summary><strong>${esc(t.titulo)}</strong> ${insignias(t)}<br><span class="text-soft">${esc([t.aplicacionNombre, NOMBRE_ETAPA[t.etapa]].filter(Boolean).join(' · '))}${t.aplicacionNombre ? ' · ' : ''}Entrega: ${fechaCorta(t.fechaEntrega)}${pasos.length ? ` · ${pasos.filter((_, i) => hechos['p' + i]).length}/${pasos.length} pasos` : ''}</span></summary>
      <div class="panel__body">
        ${t.detalle ? `<p class="est-desc">${esc(t.detalle)}</p>` : ''}
        ${t.revision ? `<p class="tar-aviso est-desc"><strong>Comentario de revisión:</strong> ${esc(t.revision)}</p>` : ''}
        ${htmlContenido(t)}
        ${pasos.map((p, i) => `<label class="tar-paso"><input type="checkbox" data-paso="p${i}"${hechos['p' + i] ? ' checked' : ''}${cerrada ? ' disabled' : ''}> ${esc(p)}</label>`).join('')}
        <div class="field"><label>Mi entrega (link o comentario)</label><textarea data-campo="entrega" maxlength="2000"${cerrada ? ' disabled' : ''}>${esc(t.entrega || '')}</textarea></div>
        <div class="field-grid"><div class="field"><label>Estado</label><select data-campo="estado"${cerrada ? ' disabled' : ''}>${estados.map(k => `<option value="${esc(k)}"${t.estado === k ? ' selected' : ''}>${esc(ESTADOS[k] || k)}</option>`).join('')}</select></div></div>
        ${cerrada ? '' : '<div class="est-acciones"><button type="button" class="btn btn--primary" data-guardar>Guardar</button></div>'}
      </div>
    </details>`;
}

function pintar() {
  const cont = caja();
  const todas = ordenarTareas(Object.entries(tareas));
  const pendientes = todas.filter(([, t]) => t.estado !== 'aprobado');
  const lista = verAprobadas ? todas.filter(([, t]) => t.estado === 'aprobado') : pendientes;
  cont.innerHTML = `
    <div class="est-cabecera">
      <p class="text-soft">Tu checklist: ${pendientes.length} por completar · ${todas.length - pendientes.length} aprobadas.</p>
      <div class="est-acciones">
        <button type="button" class="btn btn--ghost" data-ver>${verAprobadas ? 'Ver por completar' : 'Ver aprobadas'}</button>
        <button type="button" class="btn btn--ghost" data-recargar>Actualizar</button>
      </div>
    </div>
    ${lista.length ? lista.map(htmlTarea).join('') : `<p class="text-soft est-vacio">${verAprobadas ? 'Todavía no hay tareas aprobadas.' : 'No tienes tareas pendientes. 🎉'}</p>`}`;
  cont.querySelector('[data-ver]').addEventListener('click', () => { verAprobadas = !verAprobadas; pintar(); });
  cont.querySelector('[data-recargar]').addEventListener('click', abrir);
  cont.querySelectorAll('.tar-item').forEach(d => d.addEventListener('toggle', () => { d.open ? abiertas.add(d.dataset.id) : abiertas.delete(d.dataset.id); }));
  cont.querySelectorAll('[data-guardar]').forEach(b => b.addEventListener('click', () => guardar(b)));
}

async function guardar(b) {
  const item = b.closest('.tar-item');
  const id = item.dataset.id;
  const t = tareas[id];
  const pasosHechos = {};
  item.querySelectorAll('[data-paso]').forEach(c => { if (c.checked) pasosHechos[c.dataset.paso] = true; });
  const cambios = { pasosHechos, entrega: item.querySelector('[data-campo="entrega"]').value.trim(), actualizadoEn: serverTimestamp(), actualizadoPorNombre: getCurrentUserNombre() };
  const estado = item.querySelector('[data-campo="estado"]').value;
  if (estado !== t.estado) cambios.estado = estado;
  b.disabled = true; b.textContent = 'Guardando…';
  try { await update(ref(db, `tareas/lista/${id}`), cambios); await abrir(); }
  catch (err) {
    console.error('No se pudo guardar la tarea:', err);
    b.disabled = false; b.textContent = 'Guardar';
    alert('No se pudo guardar. Pulsa «Actualizar» por si la tarea cambió.');
  }
}

nav()?.addEventListener('click', abrir);
