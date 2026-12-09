/* ============================================================
   tareas.js — menú "Tareas": el checklist propio de cada persona del equipo de trabajo.
   Vive en el Laboratorio UNEQ: vistas «Equipo Estratégico» y Director Estratégico.
   Quien hace la tarea marca entregables, deja su link y su entrega y la pasa a "En revisión"; aprobar o pedir
   correcciones lo hace la Directora Comunicacional (o el Director Estratégico). Una vez aprobada y con los ajustes
   hechos, quien la hizo la marca como "Completada".
   La Directora Comunicacional ve además la pestaña «Por aprobar» con las tareas de todo el equipo.
   ============================================================ */
import { db, auth } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { getCurrentUserNombre } from './main.js';
import { leerEsDelEquipoDeTareas, ROLES_LABORATORIO } from './roles-cuenta.js';
import { claveCorreo, ESTADOS, ESTADOS_RESPONSABLE, NOMBRE_ETAPA, fechaCorta, ordenarTareas, insignias, htmlContenido, conEnlaces,
  htmlProgreso, htmlEntregables, htmlIndicaciones, htmlRecurso, irAlRecurso, avanceDe } from './tareas-comun.js';
import { ref, get, update, query, orderByChild, equalTo, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const esc = escaparHtml;
let tareas = {};          // las mías
let todas = {};           // las de todo el equipo (solo la Directora Comunicacional)
let esDirectora = false;
let modo = 'mias';        // «mias» o «aprobar»
let verCompletadas = false;
let filtroAprobar = 'revision';
const abiertas = new Set();

const caja = () => document.getElementById('tareas-contenido');
const nav = () => document.querySelector('.nav-item[data-nav="tareas"]');

// ¿Este correo tiene el rol de Directora Comunicacional en el equipo?
async function leerEsDirectora(correo) {
  try { return (await get(ref(db, `equipoTareas/miembros/${claveCorreo(correo)}/roles/directoraComunicacional`))).val() === true; }
  catch (err) { return false; }
}

window.addEventListener('uneq:rol-aplicado', async (e) => {
  const role = e.detail && e.detail.role;
  tareas = {}; todas = {}; esDirectora = false; modo = 'mias'; abiertas.clear();
  const item = nav();
  if (!item) return;
  const soloTareas = role === 'colaborador';
  item.classList.toggle('hidden', !soloTareas);
  // Las tareas viven en el Laboratorio UNEQ: el equipo las ve como su Checklist; el Director Estratégico, si además tiene propias.
  if (!auth.currentUser || !ROLES_LABORATORIO.includes(role)) return;
  const miembro = await leerEsDelEquipoDeTareas(db, auth.currentUser.email);
  item.classList.toggle('hidden', !(miembro || soloTareas));
  if (miembro) esDirectora = await leerEsDirectora(auth.currentUser.email);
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
    todas = esDirectora ? ((await get(ref(db, 'tareas/lista'))).val() || {}) : {};
  } catch (err) {
    console.error('No se pudieron leer tus tareas:', err);
    cont.innerHTML = '<p class="text-soft">No se pudieron cargar tus tareas. Si ya no eres parte del equipo de trabajo, habla con quien te asigna.</p>';
    return;
  }
  pintar();
}

/* ---------------- Mis tareas ---------------- */

function htmlTarea([id, t]) {
  const cerrada = t.estado === 'completado';
  const hechos = t.pasosHechos || {};
  const pasos = t.pasos || [];
  // Aprobada: lo único que falta es marcarla como completada, una vez hechos los ajustes.
  const estados = t.estado === 'aprobado' ? ['aprobado', 'completado'] : [...new Set([t.estado, ...(cerrada ? [] : ESTADOS_RESPONSABLE)])];
  const { hechos: listos, total } = avanceDe(t);
  const meta = [t.aplicacionNombre, NOMBRE_ETAPA[t.etapa]].filter(Boolean).join(' · ');
  return `
    <details class="panel tar-item tar-item--${esc(t.estado)}" data-id="${esc(id)}"${abiertas.has(id) ? ' open' : ''}>
      <summary><strong>${esc(t.titulo)}</strong> ${insignias(t)}<br><span class="text-soft">${esc(meta)}${meta ? ' · ' : ''}Entrega: ${fechaCorta(t.fechaEntrega)}${total ? ` · ${listos}/${total} entregables` : (pasos.length ? ` · ${pasos.filter((_, i) => hechos['p' + i]).length}/${pasos.length} pasos` : '')}</span></summary>
      <div class="panel__body">
        ${t.estado === 'aprobado' ? '<p class="tar-aviso tar-aviso--ok est-desc"><strong>¡Aprobada!</strong> Haz los ajustes que te pidieron y, cuando estén listos, márcala como <strong>Completado</strong>.</p>' : ''}
        ${t.revision ? `<p class="tar-aviso est-desc"><strong>Comentario de revisión:</strong> ${esc(t.revision)}</p>` : ''}
        ${htmlIndicaciones(t)}
        ${t.detalle ? `<details class="tar-contenido"><summary><strong>Contexto de la estrategia</strong></summary><div>${esc(t.detalle)}</div></details>` : ''}
        ${htmlContenido(t)}
        ${htmlRecurso(t)}
        ${total ? htmlProgreso(t) + htmlEntregables(t, !cerrada) : ''}
        ${pasos.map((p, i) => `<label class="tar-paso"><input type="checkbox" data-paso="p${i}"${hechos['p' + i] ? ' checked' : ''}${cerrada ? ' disabled' : ''}> ${esc(p)}</label>`).join('')}
        ${t.seccion ? `<div class="field"><label>Link al documento (Google Docs u otro)</label><input type="url" data-campo="enlace" maxlength="500" placeholder="https://…" value="${esc(t.enlace || '')}"${cerrada ? ' disabled' : ''}></div>` : ''}
        <div class="field"><label>Mi entrega (link o comentario)</label><textarea data-campo="entrega" maxlength="2000"${cerrada ? ' disabled' : ''}>${esc(t.entrega || '')}</textarea></div>
        <div class="field-grid"><div class="field"><label>Estado</label><select data-campo="estado"${cerrada ? ' disabled' : ''}>${estados.map(k => `<option value="${esc(k)}"${t.estado === k ? ' selected' : ''}>${esc(ESTADOS[k] || k)}</option>`).join('')}</select></div></div>
        ${cerrada ? '' : '<div class="est-acciones"><button type="button" class="btn btn--primary" data-guardar>Guardar</button></div>'}
      </div>
    </details>`;
}

function pintarMias(cont) {
  const lista = ordenarTareas(Object.entries(tareas));
  const pendientes = lista.filter(([, t]) => t.estado !== 'completado');
  const mostrar = verCompletadas ? lista.filter(([, t]) => t.estado === 'completado') : pendientes;
  const enRevision = lista.filter(([, t]) => t.estado === 'revision').length;
  return `
    <div class="est-cabecera">
      <p class="text-soft">Tu checklist: ${pendientes.length} por completar${enRevision ? ` (${enRevision} esperando aprobación)` : ''} · ${lista.length - pendientes.length} completadas.</p>
      <div class="est-acciones">
        <button type="button" class="btn btn--ghost" data-ver>${verCompletadas ? 'Ver por completar' : 'Ver completadas'}</button>
        <button type="button" class="btn btn--ghost" data-recargar>Actualizar</button>
      </div>
    </div>
    ${mostrar.length ? mostrar.map(htmlTarea).join('') : `<p class="text-soft est-vacio">${verCompletadas ? 'Todavía no hay tareas completadas.' : 'No tienes tareas pendientes. 🎉'}</p>`}`;
}

/* ---------------- Por aprobar (Directora Comunicacional) ---------------- */

const nombreResp = (t) => t.responsableNombre || (t.responsable ? t.responsable.replace(/,/g, '.') : 'Sin asignar');

function htmlRevision([id, t]) {
  const { hechos: listos, total } = avanceDe(t);
  const pendienteDeRevisar = t.estado === 'revision';
  return `
    <details class="panel tar-item tar-item--${esc(t.estado)}" data-id="${esc(id)}"${abiertas.has(id) ? ' open' : ''}>
      <summary><strong>${esc(t.titulo)}</strong> ${insignias(t)}<br><span class="text-soft">${esc(t.aplicacionNombre || '')}${t.aplicacionNombre ? ' · ' : ''}${esc(nombreResp(t))} · Entrega: ${fechaCorta(t.fechaEntrega)}${total ? ` · ${listos}/${total} entregables` : ''}</span></summary>
      <div class="panel__body">
        ${htmlIndicaciones(t)}
        ${htmlRecurso(t)}
        ${total ? htmlProgreso(t) + htmlEntregables(t, false) : ''}
        ${t.entrega ? `<p class="est-desc"><strong>Entrega:</strong> ${conEnlaces(t.entrega)}</p>` : '<p class="text-soft est-desc">Todavía no dejó una entrega escrita.</p>'}
        ${pendienteDeRevisar || t.estado === 'correcciones' ? `
          <div class="field"><label>Comentario para quien la hizo${pendienteDeRevisar ? ' (obligatorio si pides correcciones)' : ''}</label><textarea data-campo="revision" maxlength="2000">${esc(t.revision || '')}</textarea></div>
          ${pendienteDeRevisar ? `<div class="est-acciones">
            <button type="button" class="btn btn--primary tar-btn-ok" data-decidir="aprobado">✓ Aprobar</button>
            <button type="button" class="btn btn--ghost tar-btn-corr" data-decidir="correcciones">Pedir correcciones</button>
          </div>` : '<p class="text-soft">Quien la hizo está haciendo las correcciones; volverá a pasarla a revisión.</p>'}`
    : (t.revision ? `<p class="tar-aviso est-desc"><strong>Tu comentario:</strong> ${esc(t.revision)}</p>` : '')}
      </div>
    </details>`;
}

function pintarAprobar() {
  const lista = ordenarTareas(Object.entries(todas));
  const cuenta = (e) => lista.filter(([, t]) => t.estado === e).length;
  const filtros = [['revision', 'En revisión'], ['correcciones', 'Con correcciones'], ['aprobado', 'Aprobadas'], ['completado', 'Completadas'], ['', 'Todas']];
  const mostrar = lista.filter(([, t]) => !filtroAprobar || t.estado === filtroAprobar);
  return `
    <div class="est-cabecera">
      <p class="text-soft">${cuenta('revision') ? `Tienes <strong>${cuenta('revision')}</strong> ${cuenta('revision') === 1 ? 'tarea' : 'tareas'} esperando tu aprobación.` : 'No hay tareas esperando tu aprobación.'}</p>
      <div class="est-acciones"><button type="button" class="btn btn--ghost" data-recargar>Actualizar</button></div>
    </div>
    <div class="tar-filtros">${filtros.map(([k, n]) => `<button type="button" class="tar-filtro${filtroAprobar === k ? ' is-activo' : ''}" data-filtro="${k}">${n}${k ? ` <span class="badge">${cuenta(k)}</span>` : ''}</button>`).join('')}</div>
    ${mostrar.length ? mostrar.map(htmlRevision).join('') : '<p class="text-soft est-vacio">No hay tareas en este estado.</p>'}`;
}

/* ---------------- Pantalla ---------------- */

function pintar() {
  const cont = caja();
  if (!cont) return;
  const pestanas = esDirectora ? `
    <div class="tar-pestanas" role="tablist">
      <button type="button" class="tar-pestana${modo === 'mias' ? ' is-activo' : ''}" data-modo="mias">Mis tareas</button>
      <button type="button" class="tar-pestana${modo === 'aprobar' ? ' is-activo' : ''}" data-modo="aprobar">Por aprobar${Object.values(todas).filter((t) => t.estado === 'revision').length ? ` <span class="badge">${Object.values(todas).filter((t) => t.estado === 'revision').length}</span>` : ''}</button>
    </div>` : '';
  cont.innerHTML = pestanas + (modo === 'aprobar' && esDirectora ? pintarAprobar() : pintarMias());
  cont.querySelectorAll('[data-modo]').forEach(b => b.addEventListener('click', () => { modo = b.dataset.modo; pintar(); }));
  cont.querySelectorAll('[data-filtro]').forEach(b => b.addEventListener('click', () => { filtroAprobar = b.dataset.filtro; pintar(); }));
  cont.querySelector('[data-ver]')?.addEventListener('click', () => { verCompletadas = !verCompletadas; pintar(); });
  cont.querySelector('[data-recargar]')?.addEventListener('click', abrir);
  cont.querySelectorAll('.tar-item').forEach(d => d.addEventListener('toggle', () => { d.open ? abiertas.add(d.dataset.id) : abiertas.delete(d.dataset.id); }));
  cont.querySelectorAll('[data-guardar]').forEach(b => b.addEventListener('click', () => guardar(b)));
  cont.querySelectorAll('[data-decidir]').forEach(b => b.addEventListener('click', () => decidir(b)));
  cont.querySelectorAll('[data-ir]').forEach(b => b.addEventListener('click', () => irAlRecurso(b.dataset.ir)));
}

async function guardar(b) {
  const item = b.closest('.tar-item');
  const id = item.dataset.id;
  const t = tareas[id];
  const pasosHechos = {};
  item.querySelectorAll('[data-paso]').forEach(c => { if (c.checked) pasosHechos[c.dataset.paso] = true; });
  const cambios = { pasosHechos, entrega: item.querySelector('[data-campo="entrega"]').value.trim(), actualizadoEn: serverTimestamp(), actualizadoPorNombre: getCurrentUserNombre() };
  const enlace = item.querySelector('[data-campo="enlace"]');
  if (enlace) cambios.enlace = enlace.value.trim();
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

// Directora Comunicacional: aprobar o pedir correcciones.
async function decidir(b) {
  const item = b.closest('.tar-item');
  const id = item.dataset.id;
  const estado = b.dataset.decidir;
  const comentario = item.querySelector('[data-campo="revision"]').value.trim();
  if (estado === 'correcciones' && !comentario) { alert('Cuéntale qué debe corregir en el comentario.'); return; }
  item.querySelectorAll('[data-decidir]').forEach(x => { x.disabled = true; });
  try {
    await update(ref(db, `tareas/lista/${id}`), { estado, revision: comentario, actualizadoEn: serverTimestamp(), actualizadoPorNombre: getCurrentUserNombre() });
    await abrir();
  } catch (err) {
    console.error('No se pudo guardar la revisión:', err);
    item.querySelectorAll('[data-decidir]').forEach(x => { x.disabled = false; });
    alert('No se pudo guardar. Pulsa «Actualizar» por si la tarea cambió.');
  }
}

nav()?.addEventListener('click', abrir);
