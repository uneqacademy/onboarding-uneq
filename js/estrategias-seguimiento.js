/* ============================================================
   estrategias-seguimiento.js — pestaña "Seguimiento" de Estrategias: aplicar una estrategia con su fecha clave
   (se genera el checklist: una tarea por cada requerimiento), asignar, revisar y ver el avance.
   Las aplicaciones terminadas se archivan; no se borran.
   ============================================================ */
import { db, auth } from './firebase-config.js';
import { escaparHtml } from './util-html.js';
import { getCurrentUserNombre } from './main.js';
import { leerMiembros } from './estrategias-equipo.js';
import { ESTADOS, PASOS, NOMBRE_TIPO, NOMBRE_ETAPA, sumarDias, fechaCorta, atrasada, ordenarTareas, insignias, conEnlaces, htmlContenido,
  htmlProgreso, htmlEntregables, htmlIndicaciones, htmlRecurso, irAlRecurso, avanceDe } from './tareas-comun.js';
import { ref, get, update, push, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";

const esc = escaparHtml;
let miembros = {}, aplicaciones = {}, tareas = {};
let filtro = { aplicacion: '', persona: '', estado: '' };
let porAplicar = null;   // estrategia elegida en la biblioteca con "Aplicar"
const abiertas = new Set();

const activos = () => Object.entries(miembros).filter(([, m]) => m.activo !== false).sort((a, b) => String(a[1].nombre).localeCompare(String(b[1].nombre), 'es'));
const nombreDe = (k) => (miembros[k] ? miembros[k].nombre : (k ? k.replace(/,/g, '.') : 'Sin asignar'));
const opcionesPersona = (actual) => {
  const lista = activos().map(([k, m]) => [k, `${m.nombre} · ${m.cargo}`]);
  if (actual && !lista.some(([k]) => k === actual)) lista.push([actual, `${nombreDe(actual)} (fuera del equipo)`]);
  return `<option value="">Sin asignar</option>${lista.map(([k, n]) => `<option value="${esc(k)}"${k === actual ? ' selected' : ''}>${esc(n)}</option>`).join('')}`;
};

export function prepararAplicacion(estrategia, id) { porAplicar = { id, estrategia }; }

export async function abrirSeguimiento(cont) {
  cont.innerHTML = '<p class="text-soft">Cargando…</p>';
  try {
    const [m, a, t] = await Promise.all([leerMiembros(), get(ref(db, 'tareas/aplicaciones')), get(ref(db, 'tareas/lista'))]);
    miembros = m; aplicaciones = a.val() || {}; tareas = t.val() || {};
  } catch (err) {
    console.error('No se pudo cargar el seguimiento:', err);
    cont.innerHTML = '<p class="text-soft">No se pudo cargar el seguimiento.</p>';
    return;
  }
  pintar(cont);
}

function lineasDe(e) {
  const salida = [];
  Object.keys(NOMBRE_ETAPA).forEach(etapa => {
    const et = (e.etapas || {})[etapa];
    if (!et) return;
    ['imagenes', 'videos', 'textos'].forEach(tipo => Object.values(et[tipo] || {}).filter(Boolean).forEach(l => salida.push({ etapa, tipo, l, descripcionEtapa: et.descripcion || '' })));
  });
  return salida;
}

function htmlAplicar() {
  const e = porAplicar.estrategia;
  const n = lineasDe(e).length;
  return `
    <section class="panel tar-aplicar">
      <div class="panel__header"><h3>Aplicar «${esc(e.nombre)}»</h3></div>
      <div class="panel__body">
        <p class="text-soft est-desc">Se creará el checklist con ${n} ${n === 1 ? 'tarea' : 'tareas'}. Los plazos se calculan desde la fecha clave.</p>
        <div class="field-grid">
          <div class="field"><label for="ap-nombre">Nombre de esta aplicación</label><input id="ap-nombre" maxlength="120" value="${esc(e.nombre)}"></div>
          <div class="field"><label for="ap-fecha">Fecha clave</label><input id="ap-fecha" type="date"></div>
          ${['imagenes', 'videos', 'textos'].map(t => `<div class="field"><label for="ap-${t}">Responsable de ${NOMBRE_TIPO[t].toLowerCase()}</label><select id="ap-${t}">${opcionesPersona('')}</select></div>`).join('')}
        </div>
        <p class="est-error hidden" id="ap-error" role="alert"></p>
        <div class="est-acciones">
          <button type="button" class="btn btn--primary" data-seg="crear"${n ? '' : ' disabled'}>Crear checklist</button>
          <button type="button" class="btn btn--ghost" data-seg="no-aplicar">Cancelar</button>
        </div>
        ${n ? '' : '<p class="text-soft">Esta estrategia todavía no tiene requerimientos: agrégalos primero.</p>'}
      </div>
    </section>`;
}

function visibles() {
  return ordenarTareas(Object.entries(tareas).filter(([, t]) => {
    const a = aplicaciones[t.aplicacionId];
    if (filtro.aplicacion ? t.aplicacionId !== filtro.aplicacion : (a && a.archivada)) return false;
    if (filtro.persona === '-' ? t.responsable : (filtro.persona && t.responsable !== filtro.persona)) return false;
    if (filtro.estado === 'atrasada') return atrasada(t);
    return !filtro.estado || t.estado === filtro.estado;
  }));
}

function htmlTarea([id, t]) {
  return `
    <details class="panel tar-item tar-item--${esc(t.estado)}" data-id="${esc(id)}"${abiertas.has(id) ? ' open' : ''}>
      <summary><strong>${esc(t.titulo)}</strong> ${insignias(t)}<br><span class="text-soft">${esc(t.aplicacionNombre || '')}${t.etapa ? ' · ' + esc(NOMBRE_ETAPA[t.etapa] || t.etapa) : ''} · ${esc(nombreDe(t.responsable))} · ${fechaCorta(t.fechaEntrega)}</span></summary>
      <div class="panel__body">
        ${t.detalle ? `<p class="est-desc">${esc(t.detalle)}</p>` : ''}
        ${(t.pasos || []).length ? `<p class="text-soft">Pasos: ${t.pasos.map((p, i) => `${(t.pasosHechos || {})['p' + i] ? '☑' : '☐'} ${esc(p)}`).join(' · ')}</p>` : ''}
        ${htmlContenido(t)}
        ${htmlIndicaciones(t)}
        ${htmlRecurso(t)}
        ${avanceDe(t).total ? htmlProgreso(t) + htmlEntregables(t, false) : ''}
        ${t.entrega ? `<p class="est-desc"><strong>Entrega:</strong> ${conEnlaces(t.entrega)}</p>` : ''}
        <div class="field-grid">
          <div class="field"><label>Responsable</label><select data-campo="responsable">${opcionesPersona(t.responsable)}</select></div>
          <div class="field"><label>Fecha de entrega</label><input type="date" data-campo="fechaEntrega" value="${esc(t.fechaEntrega || '')}"></div>
          <div class="field"><label>Estado</label><select data-campo="estado">${Object.entries(ESTADOS).map(([k, n]) => `<option value="${k}"${t.estado === k ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label>Comentario de revisión</label><textarea data-campo="revision" maxlength="2000">${esc(t.revision || '')}</textarea></div>
        <div class="est-acciones"><button type="button" class="btn btn--primary" data-seg="guardar-tarea">Guardar</button></div>
      </div>
    </details>`;
}

function resumen(lista) {
  const grupos = {};
  lista.forEach(([, t]) => {
    const g = grupos[t.responsable || ''] = grupos[t.responsable || ''] || { total: 0, listas: 0, atrasadas: 0 };
    g.total++; if (t.estado === 'completado') g.listas++; if (atrasada(t)) g.atrasadas++;
  });
  return Object.entries(grupos).map(([k, g]) => `<span class="badge">${esc(nombreDe(k))}: ${g.listas}/${g.total} completadas${g.atrasadas ? ` · ${g.atrasadas} atrasadas` : ''}</span>`).join(' ');
}

function pintar(cont) {
  const apps = Object.entries(aplicaciones).sort((a, b) => (b[1].creadoEn || 0) - (a[1].creadoEn || 0));
  const lista = visibles();
  const app = aplicaciones[filtro.aplicacion];
  cont.innerHTML = `
    ${porAplicar ? htmlAplicar() : ''}
    <div class="field-grid est-filtros">
      <div class="field"><label>Aplicación</label><select data-filtro="aplicacion"><option value="">Todas las activas</option>${apps.map(([k, a]) => `<option value="${esc(k)}"${filtro.aplicacion === k ? ' selected' : ''}>${esc(a.nombre)} · ${fechaCorta(a.fechaClave)}${a.archivada ? ' (archivada)' : ''}</option>`).join('')}</select></div>
      <div class="field"><label>Persona</label><select data-filtro="persona"><option value="">Todas</option><option value="-"${filtro.persona === '-' ? ' selected' : ''}>Sin asignar</option>${activos().map(([k, m]) => `<option value="${esc(k)}"${filtro.persona === k ? ' selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></div>
      <div class="field"><label>Estado</label><select data-filtro="estado"><option value="">Todos</option>${[...Object.entries(ESTADOS), ['atrasada', 'Atrasadas']].map(([k, n]) => `<option value="${k}"${filtro.estado === k ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
    </div>
    ${app ? `<div class="est-acciones tar-barra"><button type="button" class="btn btn--ghost est-mini" data-seg="archivar-app">${app.archivada ? 'Restaurar aplicación' : 'Archivar aplicación'}</button></div>` : ''}
    <div class="tar-resumen">${resumen(lista)}</div>
    ${lista.length ? lista.map(htmlTarea).join('') : `<p class="text-soft est-vacio">${Object.keys(tareas).length ? 'No hay tareas con esos filtros.' : 'Todavía no hay tareas. En la Biblioteca, pulsa «Aplicar» en una estrategia.'}</p>`}
    <details class="panel tar-nueva"><summary><strong>+ Agregar una tarea suelta</strong></summary>
      <div class="panel__body">
        <div class="field-grid">
          <div class="field"><label for="nt-titulo">Tarea</label><input id="nt-titulo" maxlength="160"></div>
          <div class="field"><label for="nt-resp">Responsable</label><select id="nt-resp">${opcionesPersona('')}</select></div>
          <div class="field"><label for="nt-fecha">Fecha de entrega</label><input id="nt-fecha" type="date"></div>
        </div>
        <div class="field"><label for="nt-detalle">Detalle</label><textarea id="nt-detalle" maxlength="2000"></textarea></div>
        <p class="text-soft">${app ? `Quedará dentro de «${esc(app.nombre)}».` : 'Quedará sin estrategia asociada.'}</p>
        <div class="est-acciones"><button type="button" class="btn btn--primary" data-seg="suelta">Crear tarea</button></div>
      </div>
    </details>`;

  cont.querySelectorAll('[data-filtro]').forEach(s => s.addEventListener('change', () => { filtro[s.dataset.filtro] = s.value; pintar(cont); }));
  cont.querySelectorAll('.tar-item').forEach(d => d.addEventListener('toggle', () => { d.open ? abiertas.add(d.dataset.id) : abiertas.delete(d.dataset.id); }));
  cont.querySelectorAll('[data-seg]').forEach(b => b.addEventListener('click', () => accion(cont, b)));
  cont.querySelectorAll('[data-ir]').forEach(b => b.addEventListener('click', () => irAlRecurso(b.dataset.ir)));
}

const firma = () => ({ actualizadoEn: serverTimestamp(), actualizadoPorNombre: getCurrentUserNombre() });
const base = () => ({ estado: 'pendiente', creadoEn: serverTimestamp(), creadoPor: auth.currentUser.uid, ...firma() });

async function accion(cont, b) {
  const tipo = b.dataset.seg;
  const v = (s) => cont.querySelector(s).value.trim();
  if (tipo === 'no-aplicar') { porAplicar = null; pintar(cont); return; }
  const cambios = {};
  let despues = () => {};
  if (tipo === 'crear') {
    const nombre = v('#ap-nombre'), fecha = v('#ap-fecha');
    if (!nombre || !fecha) { const e = cont.querySelector('#ap-error'); e.textContent = 'Ponle nombre y fecha clave.'; e.classList.remove('hidden'); return; }
    const e = porAplicar.estrategia;
    const appId = push(ref(db, 'tareas/aplicaciones')).key;
    cambios[`aplicaciones/${appId}`] = { estrategiaId: porAplicar.id, estrategiaNombre: e.nombre, nombre, fechaClave: fecha, archivada: false, creadoEn: serverTimestamp() };
    lineasDe(e).forEach(({ etapa, tipo: t, l, descripcionEtapa }) => {
      const datos = [l.formato, l.medidas, l.duracion].filter(Boolean).join(' · ');
      cambios[`lista/${push(ref(db, 'tareas/lista')).key}`] = {
        ...base(), aplicacionId: appId, aplicacionNombre: nombre, estrategiaNombre: e.nombre, etapa, tipo: t,
        cantidad: Number(l.cantidad) || 1, pieza: l.tipo || NOMBRE_TIPO[t],
        titulo: `${l.cantidad || 1} × ${l.tipo || NOMBRE_TIPO[t]}`,
        detalle: [datos, l.indicaciones, descripcionEtapa && `Sobre la etapa: ${descripcionEtapa}`, e.descripcion && `Sobre la estrategia: ${e.descripcion}`, e.link && `Link: ${e.link}`, e.palabraClave && `Palabra clave: ${e.palabraClave}`].filter(Boolean).join('\n'),
        fechaEntrega: sumarDias(fecha, l.plazoDias), responsable: v(`#ap-${t}`), pasos: PASOS[t]
      };
    });
    despues = () => { porAplicar = null; filtro = { aplicacion: appId, persona: '', estado: '' }; };
  } else if (tipo === 'guardar-tarea') {
    const item = b.closest('.tar-item');
    item.querySelectorAll('[data-campo]').forEach(c => { cambios[`lista/${item.dataset.id}/${c.dataset.campo}`] = c.value.trim(); });
    Object.entries(firma()).forEach(([k, val]) => { cambios[`lista/${item.dataset.id}/${k}`] = val; });
    const resp = item.querySelector('[data-campo="responsable"]').value;
    cambios[`lista/${item.dataset.id}/responsableNombre`] = resp && miembros[resp] ? miembros[resp].nombre : '';
  } else if (tipo === 'suelta') {
    const titulo = v('#nt-titulo');
    if (!titulo) { alert('Escribe la tarea.'); return; }
    const app = aplicaciones[filtro.aplicacion];
    cambios[`lista/${push(ref(db, 'tareas/lista')).key}`] = {
      ...base(), aplicacionId: filtro.aplicacion || '', aplicacionNombre: app ? app.nombre : '', tipo: 'manual',
      titulo, detalle: v('#nt-detalle'), fechaEntrega: v('#nt-fecha'), responsable: v('#nt-resp')
    };
  } else if (tipo === 'archivar-app') {
    cambios[`aplicaciones/${filtro.aplicacion}/archivada`] = !aplicaciones[filtro.aplicacion].archivada;
  }
  b.disabled = true;
  try {
    await update(ref(db, 'tareas'), cambios);
    despues();
    await abrirSeguimiento(cont);
  } catch (err) {
    console.error('No se pudo guardar:', err);
    b.disabled = false;
    alert('No se pudo guardar. Intenta de nuevo.');
  }
}
