/* ============================================================
   comunidad-uneq.js — orquesta la sección "Comunidad UNEQ": el clic
   en el nav-item y el cambio entre sus 4 subtabs. La carga de
   "Hitos" y "Preguntas" vive en hitos.js / alumno-portal.js;
   "Presentación" e "Historias Reales" se manejan acá mismo, con el
   mismo motor de interacción social que Hitos (fotos, emojis,
   reacciones, comentarios, respuestas, compartir) — mismas clases
   CSS que .hito-* a propósito, para que se vean idénticos.
   ============================================================ */

import { db, auth, storage } from './firebase-config.js';
import { ref, get, set, update, push, remove } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { escaparHtml, linkificarSeguro } from './util-html.js';
import { ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { getCurrentRole, showView, marcarNavActivo } from './main.js';
import { aplicarClampTexto } from './texto-clamp.js';
import { enterEnvia } from './texto-largo.js';
import { etiquetaProgramaHtml } from './etiqueta-programa.js';
import { cargarHitosComunidad } from './hitos.js';
import { cargarPreguntasComunidad } from './alumno-portal.js';
import { marcarCompartido } from './puntos-marcas.js';
import { ordenarFijadasPrimero, registrarFijadas, botonFijar } from './fijados.js';
import { marcaDemo, ocultarParaAlumno, sinDemo } from './demo.js';

const VENTANA_EDICION_MS = 24 * 60 * 60 * 1000;
const TAMANO_MAXIMO_FOTO = 10 * 1024 * 1024;
const PLACEHOLDER_FOTO = 'https://app.somosuneq.com/assets/logos/isotipo-uneq.png';
function dentroDeVentana(createdAt) { return (Date.now() - createdAt) < VENTANA_EDICION_MS; }

// --- Foto de un alumno, leída una por una (mismo patrón que ya usa
//     hitos.js): alumnos/{id}/fotoUrl es pública para cualquier
//     autenticado, aunque la colección "alumnos" completa no lo sea
//     para un alumno. Con caché de sesión para no repetir pedidos. ---
const cacheFotoAlumno = new Map();
function fotoDeAlumno(alumnoId) {
  if (!alumnoId) return Promise.resolve(null);
  if (!cacheFotoAlumno.has(alumnoId)) {
    cacheFotoAlumno.set(alumnoId, get(ref(db, `alumnos/${alumnoId}/fotoUrl`)).then(s => s.exists() ? s.val() : null).catch(() => null));
  }
  return cacheFotoAlumno.get(alumnoId);
}
// Completa, en el sitio, el fotoUrl de cada item que haya quedado sin
// foto porque la lectura masiva de "alumnos" no estaba permitida
// (coach/alumno viendo a otros) — solo pide las que de verdad faltan.
async function completarFotosFaltantes(items) {
  await Promise.all(items.filter(it => !it.fotoUrl && it.alumnoId).map(async it => {
    it.fotoUrl = (await fotoDeAlumno(it.alumnoId)) || '';
  }));
}

// Misma etiqueta con el logo del programa que ya usa Hitos — mismo
// nombre de clase CSS (.hito-etiqueta-programa) a propósito.
function programaLabelCorto(p) {
  return p === 'open' ? 'Open' : p === 'begin' ? 'Begin' : p === 'next' ? 'Next' : p === 'exit' ? 'eXIT' : '—';
}
// --- Herramienta de una sola vez, solo Director: les escribe el
//     programa directo a las publicaciones antiguas que no lo tengan
//     guardado, igual que ya queda en las nuevas desde el principio.
//     Idempotente: correrla de nuevo no hace nada si ya no falta ninguna. ---
async function backfillProgramaEnPublicaciones(boton) {
  if (!confirm('Esto va a revisar Presentaciones e Historias Reales antiguas y completarles el programa (Begin/Next/eXIT) y una referencia al alumno autor, para que el logo de programa y la foto se vean también para los alumnos. ¿Continuar?')) return;
  boton.disabled = true;
  const textoOriginal = boton.textContent;
  boton.textContent = 'Procesando...';
  try {
    const [presSnap, histSnap, alumnosSnap, ciclosSnap] = await Promise.all([
      get(ref(db, 'comunidad/presentaciones')),
      get(ref(db, 'comunidad/historiasReales')),
      get(ref(db, 'alumnos')),
      get(ref(db, 'ciclos'))
    ]);
    const alumnos = alumnosSnap.exists() ? alumnosSnap.val() : {};
    const ciclos = ciclosSnap.exists() ? ciclosSnap.val() : {};
    const alumnoPorAuthUid = {};
    Object.entries(alumnos).forEach(([id, a]) => { if (a.authUid) alumnoPorAuthUid[a.authUid] = { id, ...a }; });

    let actualizadas = 0, sinDatos = 0;

    const presentaciones = presSnap.exists() ? Object.entries(presSnap.val()) : [];
    for (const [alumnoId, p] of presentaciones) {
      if (p.programa) continue;
      const alumno = alumnos[alumnoId];
      const ciclo = alumno && alumno.cicloActualId ? ciclos[alumno.cicloActualId] : null;
      if (ciclo && ciclo.programa) {
        await update(ref(db, `comunidad/presentaciones/${alumnoId}`), { programa: ciclo.programa });
        actualizadas++;
      } else {
        sinDatos++;
      }
    }

    const historias = histSnap.exists() ? Object.entries(histSnap.val()) : [];
    for (const [historiaId, h] of historias) {
      const alumno = alumnoPorAuthUid[h.autorId];
      const ciclo = alumno && alumno.cicloActualId ? ciclos[alumno.cicloActualId] : null;
      const cambios = {};
      if (!h.programa && ciclo && ciclo.programa) cambios.programa = ciclo.programa;
      // alumnoId: para que la foto del autor se pueda resolver después sin
      // depender de la lectura masiva de "alumnos" (que un alumno no puede
      // hacer) — con esto puesto, se resuelve de a una, igual que en Hitos.
      if (!h.alumnoId && alumno) cambios.alumnoId = alumno.id;
      if (Object.keys(cambios).length) {
        await update(ref(db, `comunidad/historiasReales/${historiaId}`), cambios);
        actualizadas++;
      } else if (!h.programa || !h.alumnoId) {
        sinDatos++;
      }
    }

    alert(`Listo. Se actualizaron ${actualizadas} publicaciones.${sinDatos ? `\n${sinDatos} quedaron sin poder resolverse del todo (el alumno ya no tiene un ciclo activo, o no se encontró su ficha) — probablemente alumnos egresados o con la ficha incompleta.` : ''}`);
    cargarPresentacion();
    cargarHistoriasReales();
  } catch (err) {
    console.error('Error en el backfill de programa:', err);
    alert('Hubo un problema. Revisa la consola e intenta de nuevo.');
  } finally {
    boton.disabled = false;
    boton.textContent = textoOriginal;
  }
}

function asegurarBotonBackfillPrograma() {
  if (document.getElementById('btn-backfill-programa')) return;
  const panel = document.getElementById('pres-filtros-staff-panel');
  if (!panel) return;
  panel.insertAdjacentHTML('beforeend', `
    <div style="margin-top:10px; padding-top:10px; border-top:1px solid var(--color-border);">
      <button type="button" id="btn-backfill-programa" class="btn btn--ghost" style="font-size:11px; padding:4px 10px;">🔧 Completar programa y foto del autor en publicaciones antiguas (Presentaciones + Historias Reales)</button>
    </div>`);
  document.getElementById('btn-backfill-programa').addEventListener('click', (ev) => backfillProgramaEnPublicaciones(ev.currentTarget));
}

function etiquetaProgramaSocial(p, vitalicio) {
  return etiquetaProgramaHtml(p, programaLabelCorto(p), vitalicio === true);
}
function formatFecha(ts) {
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
}
function linkifyTexto(texto) {
  return linkificarSeguro(texto, true);
}

let subtabActual = 'hitos';
let presentacionAprobada = false; // controla el candado de las otras 3 pestañas

const CARGADORES = {
  hitos: cargarHitosComunidad,
  preguntaslibres: cargarPreguntasLibres,
  preguntas: cargarPreguntasComunidad,
  presentacion: cargarPresentacion,
  historias: cargarHistoriasReales
};

async function revisarPresentacionAprobada() {
  const role = getCurrentRole();
  if (role !== 'alumno') { presentacionAprobada = true; return; }
  const uid = auth.currentUser?.uid;
  const mapaSnap = uid ? await get(ref(db, `alumnoPorAuthUid/${uid}`)) : null;
  const alumnoId = mapaSnap && mapaSnap.exists() ? mapaSnap.val() : null;
  // El Alumno Demo del director (ids "demo-...") ve toda la Comunidad sin presentarse; los alumnos reales, no.
  if (alumnoId && String(alumnoId).startsWith('demo-')) { presentacionAprobada = true; return; }
  const presSnap = alumnoId ? await get(ref(db, `comunidad/presentaciones/${alumnoId}`)) : null;
  presentacionAprobada = !!(presSnap && presSnap.exists() && presSnap.val().estado === 'aprobada');
}

/* --- Filtros plegables: un solo ícono arriba; al tocarlo se despliegan los filtros de la
       pestaña activa (cada pestaña tiene sus paneles "...-filtros-staff/alumno-panel"). --- */
const btnFiltrosComunidad = document.getElementById('comunidad-btn-filtros');
const puntoFiltrosComunidad = document.getElementById('comunidad-btn-filtros-punto');
const SELECTOR_PANEL_FILTROS = '.panel[id*="-filtros-"]';

function panelesFiltros(nombre) {
  return [...document.querySelectorAll(`#comunidad-vista-${nombre} ${SELECTOR_PANEL_FILTROS}`)];
}

function hayFiltrosActivos(paneles) {
  return paneles.some(panel => !panel.classList.contains('hidden') &&
    [...panel.querySelectorAll('input, select')].some(el => (el.type === 'checkbox' ? el.checked : !!el.value)));
}

function actualizarBotonFiltros() {
  if (!btnFiltrosComunidad) return;
  const paneles = panelesFiltros(subtabActual);
  btnFiltrosComunidad.classList.toggle('hidden', !paneles.length);
  btnFiltrosComunidad.setAttribute('aria-expanded', String(paneles.some(p => p.classList.contains('filtros-abiertos'))));
  // Puntito: hay algún filtro puesto aunque el panel esté cerrado.
  puntoFiltrosComunidad?.classList.toggle('hidden', !hayFiltrosActivos(paneles));
}

btnFiltrosComunidad?.addEventListener('click', () => {
  const paneles = panelesFiltros(subtabActual);
  const abrir = !paneles.some(p => p.classList.contains('filtros-abiertos'));
  paneles.forEach(p => p.classList.toggle('filtros-abiertos', abrir));
  actualizarBotonFiltros();
});

['change', 'input', 'click'].forEach(tipo => {
  document.addEventListener(tipo, (ev) => {
    if (ev.target.closest && ev.target.closest(SELECTOR_PANEL_FILTROS)) setTimeout(actualizarBotonFiltros, 0);
  });
});

function mostrarSubtab(nombre, omitirCandado) {
  const role = getCurrentRole();
  if (role === 'alumno' && !presentacionAprobada && !omitirCandado) nombre = 'presentacion';
  subtabActual = nombre;
  document.querySelectorAll('[data-comunidad-tab]').forEach(btn => btn.classList.toggle('is-activa', btn.dataset.comunidadTab === nombre));
  document.querySelectorAll('.comunidad-vista').forEach(vista => vista.classList.toggle('is-activa', vista.id === `comunidad-vista-${nombre}`));
  // Al cambiar de pestaña los filtros vuelven a quedar plegados, y la pestaña elegida se centra en la fila deslizable.
  document.querySelectorAll(SELECTOR_PANEL_FILTROS).forEach(p => p.classList.remove('filtros-abiertos'));
  document.querySelector(`[data-comunidad-tab="${nombre}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  actualizarBotonFiltros();
  // Los paneles de staff/alumno se muestran u ocultan al terminar de cargar: se revisa de nuevo.
  return Promise.resolve(CARGADORES[nombre]?.()).finally(actualizarBotonFiltros);
}

// Punto de entrada único: siempre revisa el estado real de la
// presentación antes de mostrar cualquier pestaña — así el candado
// no se puede "saltar" cambiando de pestaña directamente, ni queda
// pegado en Presentación si ya fue aprobada después de la última vez
// que se revisó.
// omitirCandado: solo para irAHitoDesdeNotificacion — una notificación
// es siempre sobre TU PROPIO hito (alguien comentó/reaccionó ahí), así
// que el candado de "todavía no ves lo de los demás" no aplica: sería
// bloquearte el acceso a algo tuyo.
async function irAComunidadUneq(nombreDeseado, omitirCandado) {
  await revisarPresentacionAprobada();
  await mostrarSubtab(nombreDeseado, omitirCandado);
}

document.querySelectorAll('[data-comunidad-tab]').forEach(btn => {
  btn.addEventListener('click', () => irAComunidadUneq(btn.dataset.comunidadTab));
});

document.querySelectorAll('.nav-item[data-nav="comunidad-uneq"]').forEach(item => {
  item.addEventListener('click', () => irAComunidadUneq(subtabActual));
});

// Usado por la campanita de notificaciones: entra directo a "Hitos
// de la Comunidad" — sin el candado, porque una notificación siempre
// es sobre tu propio hito — y solo hace scroll una vez que la
// publicación ya está realmente en pantalla — sin simular clics ni
// adivinar cuánto tarda la carga.
// omitirCandado: false cuando el hito es de otra persona (enlace compartido por WhatsApp).
export async function irAHitoDesdeNotificacion(hitoId, omitirCandado = true) {
  showView('view-comunidad-uneq');
  marcarNavActivo('comunidad-uneq');
  const topbar = document.getElementById('topbar-title');
  if (topbar) topbar.textContent = 'Comunidad UNEQ';
  await irAComunidadUneq('hitos', omitirCandado);
  // Si la publicación aún no se pintó (carga en curso), se espera un poco antes de rendirse.
  let elDestino = null;
  for (let intento = 0; intento < 10 && !elDestino; intento++) {
    elDestino = document.getElementById(`hito-${hitoId}`);
    if (!elDestino) await new Promise(resolver => setTimeout(resolver, 300));
  }
  if (elDestino) {
    elDestino.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // Las fotos terminan de cargar después y mueven la página: se vuelve a centrar.
    setTimeout(() => elDestino.scrollIntoView({ block: 'center' }), 900);
    elDestino.style.outline = '3px solid var(--color-accent)';
    setTimeout(() => { elDestino.style.outline = ''; }, 3000);
  }
}

// Enlace compartido por WhatsApp: llega como ...alumnos.somosuneq.com/#hito-ID (ver previewHito
// en las funciones). Se llama al terminar de entrar a la app —con la sesión ya iniciada, pida
// o no contraseña— y lleva directo a esa publicación. Devuelve true si había un enlace.
export async function abrirHitoDeEnlace() {
  // Enlace a una pestaña de la Comunidad (Presentación / Historias Reales), que es lo que se comparte desde ahí.
  const pestana = /^#comunidad-(presentacion|historias)$/.exec(window.location.hash);
  if (pestana) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
    showView('view-comunidad-uneq');
    marcarNavActivo('comunidad-uneq');
    const topbar = document.getElementById('topbar-title');
    if (topbar) topbar.textContent = 'Comunidad UNEQ';
    await irAComunidadUneq(pestana[1], false);
    return true;
  }
  const coincide = /^#(hito|pregunta)-([A-Za-z0-9_-]+)$/.exec(window.location.hash);
  if (!coincide) return false;
  // Se limpia el enlace para que recargar la app o volver a entrar más tarde no repita el salto.
  history.replaceState(null, '', window.location.pathname + window.location.search);
  if (coincide[1] === 'pregunta') await irAPreguntaLibre(coincide[2], false);
  else await irAHitoDesdeNotificacion(coincide[2], false);
  return true;
}

// Lleva a "Preguntas de la Comunidad" y baja hasta esa pregunta (enlace de WhatsApp o notificación).
export async function irAPreguntaLibre(preguntaId, omitirCandado = true) {
  showView('view-comunidad-uneq');
  marcarNavActivo('comunidad-uneq');
  const topbar = document.getElementById('topbar-title');
  if (topbar) topbar.textContent = 'Comunidad UNEQ';
  await irAComunidadUneq('preguntaslibres', omitirCandado);
  let elDestino = null;
  for (let intento = 0; intento < 10 && !elDestino; intento++) {
    elDestino = document.getElementById(`social-${preguntaId}`);
    if (!elDestino) await new Promise(resolver => setTimeout(resolver, 300));
  }
  if (elDestino) {
    elDestino.scrollIntoView({ behavior: 'smooth', block: 'center' });
    elDestino.style.outline = '3px solid var(--color-accent)';
    setTimeout(() => { elDestino.style.outline = ''; }, 3000);
  }
}

// App ya abierta (por ejemplo instalada) y se toca otro enlace de hito.
window.addEventListener('hashchange', () => {
  if (getCurrentRole()) abrirHitoDeEnlace();
});

/* --- Nombre público: el que el alumno eligió mostrar en la Comunidad --- */
function nombrePublicoDeAlumno(a) {
  a = a || {};
  return (a.nombrePublico || `${a.nombre || ''} ${a.apellido || ''}`).trim();
}
function primerNombrePublico(a) {
  return nombrePublicoDeAlumno(a).split(/\s+/)[0] || '';
}

async function obtenerContextoAlumno(uid) {
  const mapaSnap = await get(ref(db, `alumnoPorAuthUid/${uid}`));
  const alumnoId = mapaSnap.exists() ? mapaSnap.val() : null;
  if (!alumnoId) return { alumnoId: null };
  const alumnoSnap = await get(ref(db, `alumnos/${alumnoId}`));
  const alumno = alumnoSnap.exists() ? alumnoSnap.val() : {};
  const nombre = nombrePublicoDeAlumno(alumno);
  let programa = '', coachId = '', vitalicio = false;
  if (alumno.cicloActualId) {
    const cicloSnap = await get(ref(db, `ciclos/${alumno.cicloActualId}`));
    if (cicloSnap.exists()) { programa = cicloSnap.val().programa || ''; coachId = cicloSnap.val().coachId || ''; vitalicio = cicloSnap.val().vitalicio === true; }
  }
  return { alumnoId, nombre, fotoUrl: alumno.fotoUrl || '', programa, vitalicio, coachId };
}

/* ============================================================
   MOTOR SOCIAL COMPARTIDO — fotos, reacciones, comentarios,
   respuestas y compartir. Usado por Presentación e Historias
   Reales. "basePath" es la ruta en la base de datos de esa
   publicación puntual (comunidad/presentaciones/{alumnoId} o
   comunidad/historiasReales/{historiaId}).
   ============================================================ */

function renderRespuestasSociales(basePath, comentarioId, respuestas, nombreDueño, esDueño, esDirector) {
  const lista = Object.entries(sinDemo(respuestas) || {}).sort((a, b) => a[1].createdAt - b[1].createdAt);
  if (!lista.length) return '';
  return `<div class="hito-comentario-respuestas">${lista.map(([respuestaId, r]) => `
    <div class="hito-comentario-respuesta" data-respuesta-id="${respuestaId}">
      <strong>${escaparHtml(r.autorNombre || nombreDueño)}</strong>: <span class="texto-alumno">${linkifyTexto(r.texto)}</span>
      <span class="text-soft" style="font-size:10px; margin-left:6px;">${formatFecha(r.createdAt)}</span>
      ${(esDueño && dentroDeVentana(r.createdAt)) || esDirector ? `<button type="button" class="btn-editar-hito btn-eliminar-respuesta-social" data-base-path="${basePath}" data-comentario-id="${comentarioId}" data-respuesta-id="${respuestaId}" style="margin-left:6px;">Eliminar</button>` : ''}
    </div>`).join('')}</div>`;
}

// Reacción (❤️) a un comentario específico: un toggle por persona, con el total.
function botonReaccionComentarioSocial(comentario, uid, basePath, comentarioId) {
  const reacciones = sinDemo(comentario.reacciones) || {};
  const total = Object.keys(reacciones).length;
  const yaReacciono = !!(uid && reacciones[uid]);
  return `<button type="button" class="btn-reaccion-comentario-social ${yaReacciono ? 'is-activa' : ''}" data-base-path="${escaparHtml(basePath)}" data-comentario-id="${escaparHtml(comentarioId)}" title="${yaReacciono ? 'Quitar mi reacción' : 'Reaccionar a este comentario'}">❤️${total ? ' ' + total : ''}</button>`;
}

function renderComentariosSociales(basePath, comentarios, esDirector, uid, nombreDueño, esDueño, expandido) {
  const todos = Object.entries(sinDemo(comentarios) || {}).sort((a, b) => a[1].createdAt - b[1].createdAt);
  if (!todos.length) return '<p class="text-soft" style="font-size:12px;">Sin comentarios todavía.</p>';
  const lista = expandido ? todos : todos.slice(-2);
  return lista.map(([comentarioId, c]) => `
    <div data-comentario-id="${comentarioId}" style="padding:6px 0; border-bottom:0.5px solid var(--border);">
      <p class="hito-comentario" style="font-size:12.5px; margin:0;">
        <img src="${c.autorFotoUrl || PLACEHOLDER_FOTO}" alt="" class="hito-comentario__foto">
        <strong>${escaparHtml(c.autorNombre || 'Alguien')}</strong>${c.autorTipo === 'staff' ? ' <span class="badge badge--activo" style="font-size:8px;">staff</span>' : ''}
        : <span class="texto-clamp" data-clamp>${linkifyTexto(c.texto)}</span>
      </p>
      <button type="button" class="btn-ver-mas-texto hidden" data-clamp-btn></button>
      <div style="display:flex; gap:10px; margin-top:2px; flex-wrap:wrap;">
        <span class="text-soft" style="font-size:10px;">${formatFecha(c.createdAt)}</span>
        ${botonReaccionComentarioSocial(c, uid, basePath, comentarioId)}
        ${(c.autorId === uid && dentroDeVentana(c.createdAt)) || esDirector ? `<button type="button" class="btn-eliminar-comentario-social" data-base-path="${basePath}" data-comentario-id="${comentarioId}" style="font-size:10px; background:none; border:none; color:#9CA0A8; cursor:pointer; padding:0;">Eliminar</button>` : ''}
        ${esDueño ? `<button type="button" class="btn-responder-comentario" data-base-path="${basePath}" data-comentario-id="${comentarioId}">Responder</button>` : ''}
      </div>
      ${renderRespuestasSociales(basePath, comentarioId, c.respuestas, nombreDueño, esDueño, esDirector)}
    </div>`).join('');
}

function renderTarjetaSocial(basePath, id, item, ctx) {
  const { esDirector, uid, autorFotoUrl, esDueño, puedeEditar, puedeEliminar, onEditar, extraFooterHtml, ocultarCompartirGenerico, extraBotonesHtml } = ctx;
  const yaReacciono = item.reacciones && item.reacciones[uid];
  const totalReacciones = item.reacciones ? Object.keys(sinDemo(item.reacciones)).length : 0;
  const totalComentarios = Object.keys(sinDemo(item.comentarios) || {}).length;
  const comentariosExpandidos = tarjetasComentariosExpandidos.has(basePath);
  return `
  <div class="panel mb-16" id="social-${id}" data-base-path="${basePath}" data-es-dueño="${esDueño ? '1' : '0'}" data-nombre-dueño="${(item.alumnoNombre || '').replace(/"/g, '&quot;')}" data-on-editar="${onEditar || ''}" ${item.titulo !== undefined ? `data-titulo-original="${escaparHtml(item.titulo)}"` : ''}>
    <div class="panel__body">
      <div class="flex-between">
        <div class="hito-autor">
          <span class="hito-autor__fotos"><img src="${autorFotoUrl || PLACEHOLDER_FOTO}" alt=""></span>
          <strong>${escaparHtml(item.alumnoNombre || 'Alumno')}</strong>
          ${etiquetaProgramaSocial(item.programa, item.vitalicio)}
          ${item.estado === 'pendiente' ? '<span class="badge badge--impaga" style="font-size:9px; margin-left:6px;">En Revisión</span>' : ''}
          ${item.fijada ? '<span class="badge badge--activo" style="font-size:9px; margin-left:6px;">📌 Fijada</span>' : ''}
        </div>
      </div>
      ${item.titulo ? `<p class="social-titulo">${escaparHtml(item.titulo)}</p>` : ''}
      <p class="texto-clamp" data-clamp data-texto-original="${(item.texto || '').replace(/"/g, '&quot;')}" style="margin:8px 0 0; white-space:pre-wrap;">${linkifyTexto(item.texto)}</p>
      <button type="button" class="btn-ver-mas-texto hidden" data-clamp-btn></button>
      ${(item.fotos || []).map(f => `<img src="${f.url}" alt="" class="btn-ampliar-foto-hito" data-src="${f.url}" style="max-width:220px; max-height:220px; border-radius:8px; margin:8px 8px 0 0; object-fit:cover; cursor:zoom-in;">`).join('')}
      <p class="text-soft" style="font-size:11px; margin:8px 0 0;">${formatFecha(item.createdAt)}</p>

      <div style="display:flex; gap:8px; margin-top:12px; flex-wrap:wrap; align-items:center;">
        <button type="button" class="btn ${yaReacciono ? 'btn--primary' : 'btn--ghost'} btn-reaccion-social" data-base-path="${basePath}" style="font-size:12px; padding:4px 10px;">❤️ ${totalReacciones}</button>
        <button type="button" class="btn ${comentariosExpandidos ? 'btn--primary' : 'btn--ghost'} btn-comentarios-social" data-base-path="${basePath}" style="font-size:12px; padding:4px 10px;">💬 ${totalComentarios}</button>
        ${extraBotonesHtml || ''}
        ${esDueño && !ocultarCompartirGenerico ? `<button type="button" class="btn btn--ghost btn-compartir-social" data-base-path="${basePath}" data-titulo="${(item.alumnoNombre || '').replace(/"/g, '&quot;')}" style="font-size:12px; padding:4px 10px;">📤 Compartir</button>` : ''}
        ${puedeEditar ? `<button type="button" class="btn btn--ghost btn-editar-social" data-base-path="${basePath}" style="font-size:12px; padding:4px 10px;">✏️ Editar</button>` : ''}
        ${puedeEliminar ? `<button type="button" class="btn btn--ghost btn-eliminar-social" data-base-path="${basePath}" style="font-size:12px; padding:4px 10px; color:#C0392B;">Eliminar</button>` : ''}
      </div>
      ${renderMiniaturasReaccionesSociales(basePath, item.reacciones)}

      <div class="comentarios-social" data-base-path="${basePath}" style="margin-top:12px; border-top:0.5px solid var(--border); padding-top:10px;">
        ${renderComentariosSociales(basePath, item.comentarios, esDirector, uid, item.alumnoNombre, esDueño, comentariosExpandidos)}
      </div>
      <div style="display:flex; gap:8px; margin-top:10px;">
        <textarea class="input-comentario-social input-multilinea" data-autoaltura rows="1" data-base-path="${basePath}" placeholder="Escribe un comentario..." style="flex:1;"></textarea>
        <button type="button" class="btn btn--ghost btn-emoji-picker" data-target-selector=".input-comentario-social[data-base-path='${basePath.replace(/'/g, "\\'")}']" style="font-size:14px; padding:6px 10px;">😊</button>
        <button type="button" class="btn btn--primary btn-enviar-comentario-social" data-base-path="${basePath}" style="font-size:12px; padding:6px 14px;">Enviar</button>
      </div>
    </div>
    ${extraFooterHtml || ''}
  </div>`;
}

function renderMiniaturasReaccionesSociales(basePath, reacciones) {
  const lista = Object.values(sinDemo(reacciones) || {});
  if (!lista.length) return '';
  const primeras5 = lista.slice(0, 5);
  return `<div style="display:flex; align-items:center; margin-top:8px;">
    <div style="display:flex;">${primeras5.map((r, i) => `<img src="${(r && r.fotoUrl) || PLACEHOLDER_FOTO}" alt="" title="${escaparHtml((r && r.nombre) || '')}" style="width:22px; height:22px; border-radius:50%; object-fit:cover; border:2px solid #fff; margin-left:${i === 0 ? '0' : '-8px'};">`).join('')}</div>
    ${lista.length > 5 ? `<span class="text-soft" style="font-size:11.5px; margin-left:8px;">${lista.length} reacciones</span>` : ''}
  </div>`;
}

const tarjetasComentariosExpandidos = new Set();

async function datosPerfilActual() {
  const role = getCurrentRole();
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (role === 'alumno') {
    const mapaSnap = await get(ref(db, `alumnoPorAuthUid/${uid}`));
    const alumnoId = mapaSnap.exists() ? mapaSnap.val() : null;
    const alumnoSnap = alumnoId ? await get(ref(db, `alumnos/${alumnoId}`)) : null;
    const a = alumnoSnap && alumnoSnap.exists() ? alumnoSnap.val() : {};
    return { nombre: nombrePublicoDeAlumno(a), fotoUrl: a.fotoUrl || '', tipo: 'alumno' };
  }
  const usuarioSnap = await get(ref(db, `usuarios/${uid}`));
  const u = usuarioSnap.exists() ? usuarioSnap.val() : {};
  return { nombre: u.nombre || '', fotoUrl: u.fotoUrl || '', tipo: 'staff' };
}

// Se engancha una sola vez; sirve para cualquier feed que use
// renderTarjetaSocial (Presentación e Historias).
let interaccionSocialActiva = false;
function activarInteraccionSocial() {
  if (interaccionSocialActiva) return;
  interaccionSocialActiva = true;

  document.addEventListener('click', async (ev) => {
    const uid = auth.currentUser ? auth.currentUser.uid : null;
    if (!uid) return;

    const btnReaccion = ev.target.closest('.btn-reaccion-social');
    if (btnReaccion) {
      const basePath = btnReaccion.dataset.basePath;
      const refReaccion = ref(db, `${basePath}/reacciones/${uid}`);
      try {
        if ((await get(refReaccion)).exists()) { await remove(refReaccion); }
        else {
          const perfil = await datosPerfilActual();
          await set(refReaccion, { nombre: perfil.nombre, fotoUrl: perfil.fotoUrl, createdAt: Date.now(), ...marcaDemo() });
        }
        recargarTarjeta(basePath);
      } catch (err) { console.error('No se pudo reaccionar:', err); }
      return;
    }

    const btnReaccionComentario = ev.target.closest('.btn-reaccion-comentario-social');
    if (btnReaccionComentario) {
      const { basePath, comentarioId } = btnReaccionComentario.dataset;
      const refReaccion = ref(db, `${basePath}/comentarios/${comentarioId}/reacciones/${uid}`);
      try {
        if ((await get(refReaccion)).exists()) { await remove(refReaccion); }
        else {
          const perfil = await datosPerfilActual();
          await set(refReaccion, { nombre: perfil.nombre, fotoUrl: perfil.fotoUrl, ...marcaDemo() });
        }
        recargarTarjeta(basePath);
      } catch (err) {
        console.error('No se pudo reaccionar al comentario:', err);
        alert('No se pudo registrar tu reacción. Intenta de nuevo.');
      }
      return;
    }

    const btnComentarios = ev.target.closest('.btn-comentarios-social');
    if (btnComentarios) {
      const basePath = btnComentarios.dataset.basePath;
      if (tarjetasComentariosExpandidos.has(basePath)) tarjetasComentariosExpandidos.delete(basePath);
      else tarjetasComentariosExpandidos.add(basePath);
      recargarTarjeta(basePath);
      return;
    }

    const btnCompartir = ev.target.closest('.btn-compartir-social');
    if (btnCompartir) {
      const pestana = (btnCompartir.dataset.basePath || '').includes('historiasReales') ? 'historias' : 'presentacion';
      const mensaje = encodeURIComponent(`¡Quiero compartir con ustedes! ${btnCompartir.dataset.titulo ? `"${btnCompartir.dataset.titulo}" en Universo UNEQ.` : ''}\n\nEntra a la Comunidad UNEQ para verlo y dejarme un comentario:\n${URL_APP_ENLACES}#comunidad-${pestana}`);
      window.open(`https://wa.me/?text=${mensaje}`, '_blank');
      marcarCompartido(btnCompartir.dataset.basePath);
      return;
    }

    const btnEditar = ev.target.closest('.btn-editar-social');
    if (btnEditar) {
      const basePath = btnEditar.dataset.basePath;
      const tarjeta = document.querySelector(`[data-base-path="${cssEscape(basePath)}"].panel`);
      const parrafo = tarjeta?.querySelector('[data-clamp]');
      if (!parrafo) return;
      if (tarjeta.dataset.tituloOriginal !== undefined) {
        // Pregunta de la comunidad: se editan título y detalle.
        const nuevoTitulo = prompt('Edita el título:', tarjeta.dataset.tituloOriginal);
        if (nuevoTitulo === null || nuevoTitulo.trim().length < 5) return;
        const nuevoDetalle = prompt('Edita el detalle (puede quedar vacío):', parrafo.dataset.textoOriginal);
        if (nuevoDetalle === null) return;
        try { await update(ref(db, basePath), { titulo: nuevoTitulo.trim(), texto: nuevoDetalle.trim() }); recargarTarjeta(basePath); }
        catch (err) { console.error('No se pudo editar:', err); alert('No se pudo guardar el cambio. Intenta de nuevo.'); }
        return;
      }
      const nuevo = prompt('Edita tu texto:', parrafo.dataset.textoOriginal);
      if (nuevo === null || !nuevo.trim()) return;
      try { await update(ref(db, basePath), { texto: nuevo.trim() }); recargarTarjeta(basePath); }
      catch (err) { console.error('No se pudo editar:', err); alert('No se pudo guardar el cambio. Intenta de nuevo.'); }
      return;
    }

    const btnEliminar = ev.target.closest('.btn-eliminar-social');
    if (btnEliminar) {
      if (!confirm('¿Eliminar esta publicación?')) return;
      try { await set(ref(db, btnEliminar.dataset.basePath), null); recargarTarjeta(null, btnEliminar.dataset.basePath); }
      catch (err) { console.error('No se pudo eliminar:', err); alert('No se pudo eliminar. Intenta de nuevo.'); }
      return;
    }

    const btnEnviarComentario = ev.target.closest('.btn-enviar-comentario-social');
    if (btnEnviarComentario) {
      const basePath = btnEnviarComentario.dataset.basePath;
      const input = document.querySelector(`.input-comentario-social[data-base-path="${cssEscape(basePath)}"]`);
      if (!input || !input.value.trim()) return;
      try {
        const perfil = await datosPerfilActual();
        await set(push(ref(db, `${basePath}/comentarios`)), {
          autorId: uid, autorNombre: perfil.nombre, autorFotoUrl: perfil.fotoUrl, autorTipo: perfil.tipo, ...marcaDemo(),
          texto: input.value.trim(), createdAt: Date.now()
        });
        input.value = '';
        recargarTarjeta(basePath);
      } catch (err) { console.error('No se pudo comentar:', err); alert('No se pudo enviar el comentario. Intenta de nuevo.'); }
      return;
    }

    const btnEliminarComentario = ev.target.closest('.btn-eliminar-comentario-social');
    if (btnEliminarComentario) {
      if (!confirm('¿Eliminar este comentario?')) return;
      try {
        await remove(ref(db, `${btnEliminarComentario.dataset.basePath}/comentarios/${btnEliminarComentario.dataset.comentarioId}`));
        recargarTarjeta(btnEliminarComentario.dataset.basePath);
      } catch (err) { console.error('No se pudo eliminar el comentario:', err); }
      return;
    }

    const btnResponder = ev.target.closest('.btn-responder-comentario');
    if (btnResponder) {
      const { basePath, comentarioId } = btnResponder.dataset;
      const yaAbierto = document.querySelector(`.form-responder-comentario[data-comentario-id="${comentarioId}"]`);
      if (yaAbierto) { yaAbierto.remove(); return; }
      const contenedorComentario = btnResponder.closest('[data-comentario-id]');
      const form = document.createElement('div');
      form.className = 'form-responder-comentario';
      form.dataset.comentarioId = comentarioId;
      form.dataset.basePath = basePath;
      form.innerHTML = `<textarea class="input-multilinea" data-autoaltura rows="1" placeholder="Escribe tu respuesta..."></textarea><button type="button" class="btn btn--primary btn-enviar-respuesta-social" style="font-size:11px; padding:5px 12px;">Enviar</button>`;
      contenedorComentario.insertAdjacentElement('afterend', form);
      form.querySelector('textarea').focus();
      return;
    }

    const btnEnviarRespuesta = ev.target.closest('.btn-enviar-respuesta-social');
    if (btnEnviarRespuesta) {
      const form = btnEnviarRespuesta.closest('.form-responder-comentario');
      const input = form.querySelector('textarea');
      const { comentarioId, basePath } = form.dataset;
      if (!input.value.trim()) return;
      try {
        const perfil = await datosPerfilActual();
        await set(push(ref(db, `${basePath}/comentarios/${comentarioId}/respuestas`)), {
          autorId: uid, autorNombre: perfil.nombre, texto: input.value.trim(), createdAt: Date.now(), ...marcaDemo()
        });
        recargarTarjeta(basePath);
      } catch (err) { console.error('No se pudo responder:', err); alert('No se pudo enviar la respuesta. Intenta de nuevo.'); }
      return;
    }

    const btnEliminarRespuesta = ev.target.closest('.btn-eliminar-respuesta-social');
    if (btnEliminarRespuesta) {
      if (!confirm('¿Eliminar esta respuesta?')) return;
      const { basePath, comentarioId, respuestaId } = btnEliminarRespuesta.dataset;
      try { await remove(ref(db, `${basePath}/comentarios/${comentarioId}/respuestas/${respuestaId}`)); recargarTarjeta(basePath); }
      catch (err) { console.error('No se pudo eliminar la respuesta:', err); }
      return;
    }

    const imgAmpliar = ev.target.closest('.btn-ampliar-foto-hito');
    if (imgAmpliar) {
      const lightbox = document.getElementById('hito-lightbox-imagen');
      if (lightbox) { document.getElementById('hito-lightbox-imagen-img').src = imgAmpliar.dataset.src; lightbox.classList.remove('hidden'); }
      return;
    }
  });

  document.addEventListener('keypress', (ev) => {
    if (enterEnvia(ev) && ev.target.classList.contains('input-comentario-social')) {
      ev.preventDefault();
      document.querySelector(`.btn-enviar-comentario-social[data-base-path="${cssEscape(ev.target.dataset.basePath)}"]`)?.click();
    }
    if (enterEnvia(ev) && ev.target.matches('.form-responder-comentario textarea')) {
      ev.preventDefault();
      ev.target.closest('.form-responder-comentario').querySelector('.btn-enviar-respuesta-social').click();
    }
  });
}
function cssEscape(s) { return (s || '').replace(/[.:#/]/g, '\\$&'); }
// Al fijar o quitar el fijado (fijados.js) se vuelve a pintar la pestaña abierta.
document.addEventListener('fijado-cambiado', () => { CARGADORES[subtabActual]?.(); });

function recargarTarjeta(basePathOEliminado, forzarRecarga) {
  if (subtabActual === 'presentacion') cargarPresentacion();
  else if (subtabActual === 'historias') cargarHistoriasReales();
  else if (subtabActual === 'preguntaslibres') cargarPreguntasLibres();
}

/* --- Adjuntar y subir fotos (reutilizable para ambos formularios) --- */
function wireAdjuntarFoto(btnId, inputId, previewId, storeArr) {
  const btn = document.getElementById(btnId), input = document.getElementById(inputId);
  if (!btn || !input || btn.dataset.conectado) return;
  btn.dataset.conectado = '1';
  btn.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const seleccionados = Array.from(input.files);
    const pesados = seleccionados.filter(f => f.size > TAMANO_MAXIMO_FOTO);
    if (pesados.length) { alert(`Estas fotos pesan más de 10MB: ${pesados.map(f => f.name).join(', ')}`); input.value = ''; return; }
    storeArr.length = 0; storeArr.push(...seleccionados);
    document.getElementById(previewId).innerHTML = storeArr.map(f => `<span class="text-soft" style="font-size:11px; background:#F0F1F3; padding:3px 8px; border-radius:6px;">🖼️ ${escaparHtml(f.name)}</span>`).join('');
  });
}
async function subirFotos(storagePrefix, id, archivos) {
  const fotos = [];
  for (let i = 0; i < archivos.length; i++) {
    const archivoRef = storageRef(storage, `${storagePrefix}/${id}/${i}_${Date.now()}_${archivos[i].name}`);
    await uploadBytes(archivoRef, archivos[i]);
    fotos.push({ url: await getDownloadURL(archivoRef), nombre: archivos[i].name });
  }
  return fotos;
}

/* ============================================================
   PREGUNTAS DE LA COMUNIDAD (libres) — comunidad/preguntasLibres/{id}
   Cualquier persona publica una pregunta (título + detalle) y la comunidad
   responde con los mismos comentarios, ❤️ y "Responder" que el resto. El
   director puede fijar hasta 3 arriba y moderar. Se comparte por WhatsApp.
   ============================================================ */
const URL_APP_ENLACES = 'https://alumnos.somosuneq.com/';
// Con true, el enlace pasa por hitos.somosuneq.com/?pregunta=ID para mostrar la tarjeta con el título en WhatsApp.
// previewHito (repo de funciones) ya entiende "?pregunta=" desde el 23-oct-2026; con false se comparte el enlace directo a la app.
const USAR_TARJETA_PREVIEW_PREGUNTAS = true;
const DOMINIO_PREVIEW_PREGUNTAS = 'https://hitos.somosuneq.com';

let preguntasLibresActuales = [];
let interaccionPreguntasActiva = false;

function enlacePreguntaLibre(preguntaId) {
  return USAR_TARJETA_PREVIEW_PREGUNTAS
    ? `${DOMINIO_PREVIEW_PREGUNTAS}/?pregunta=${preguntaId}`
    : `${URL_APP_ENLACES}#pregunta-${preguntaId}`;
}

function activarInteraccionPreguntasLibres() {
  if (interaccionPreguntasActiva) return;
  interaccionPreguntasActiva = true;
  document.addEventListener('click', async (ev) => {
    const btnCompartir = ev.target.closest('.btn-compartir-pregunta');
    if (btnCompartir) {
      const { preguntaId, titulo } = btnCompartir.dataset;
      const mensaje = encodeURIComponent(`Tengo una pregunta para la comunidad de Universo UNEQ: "${titulo}"\n\nEntra y respóndeme acá:\n${enlacePreguntaLibre(preguntaId)}`);
      window.open(`https://wa.me/?text=${mensaje}`, '_blank');
      marcarCompartido(`pregunta_${preguntaId}`);
      return;
    }
  });
}

async function cargarPreguntasLibres() {
  activarInteraccionSocial();
  activarInteraccionPreguntasLibres();
  const role = getCurrentRole();
  const esAlumno = role === 'alumno';
  const esDirector = role === 'director' || role === 'directorGeneral';
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (!uid) return;

  const perfil = await datosPerfilActual();
  const ctxAlumno = esAlumno ? await obtenerContextoAlumno(uid) : { alumnoId: null, programa: '' };

  const feedEl = document.getElementById('plc-feed');
  let snap;
  try {
    snap = await get(ref(db, 'comunidad/preguntasLibres'));
  } catch (err) {
    console.error('No se pudieron cargar las preguntas:', err);
    if (feedEl) feedEl.innerHTML = '<p class="text-soft">No se pudo cargar la lista. Recarga la página e intenta de nuevo.</p>';
    return;
  }
  preguntasLibresActuales = Object.entries(snap.exists() ? snap.val() : {})
    .map(([id, p]) => ({ id, ...p }))
    .filter(p => (esDirector || p.estado !== 'oculta') && !ocultarParaAlumno(p));
  registrarFijadas('preguntaslibres', preguntasLibresActuales, p => p.fijadaEn);

  function render() {
    const fDesde = document.getElementById('plc-f-desde')?.value ? new Date(document.getElementById('plc-f-desde').value + 'T00:00:00').getTime() : null;
    const fHasta = document.getElementById('plc-f-hasta')?.value ? new Date(document.getElementById('plc-f-hasta').value + 'T23:59:59').getTime() : null;
    const soloMias = !!document.getElementById('plc-f-mias')?.checked;
    // Fijadas arriba (la fijada más reciente primero), después las más nuevas.
    const lista = preguntasLibresActuales
      .filter(p => (!fDesde || p.createdAt >= fDesde) && (!fHasta || p.createdAt <= fHasta) && (!soloMias || p.autorId === uid))
      .sort((a, b) => (b.fijadaEn || 0) - (a.fijadaEn || 0) || b.createdAt - a.createdAt);
    feedEl.innerHTML = lista.length ? lista.map(p => {
      const esDueño = p.autorId === uid;
      const dentro24h = dentroDeVentana(p.createdAt);
      const tituloAttr = escaparHtml(p.titulo || '');
      const botones = `
        <button type="button" class="btn btn--ghost btn-compartir-pregunta" data-pregunta-id="${escaparHtml(p.id)}" data-titulo="${tituloAttr}" style="font-size:12px; padding:4px 10px;">📤 Compartir</button>
        ${esDirector ? botonFijar('preguntaslibres', `comunidad/preguntasLibres/${p.id}`, p.fijadaEn) : ''}`;
      return renderTarjetaSocial(`comunidad/preguntasLibres/${p.id}`, p.id, { ...p, titulo: p.titulo || '', fijada: !!p.fijadaEn, fotos: [] }, {
        esDirector, uid, autorFotoUrl: p.autorFotoUrl, esDueño,
        puedeEditar: (esDueño && dentro24h) || esDirector, puedeEliminar: (esDueño && dentro24h) || esDirector,
        ocultarCompartirGenerico: true, extraBotonesHtml: botones
      });
    }).join('') : '<p class="text-soft">Todavía no hay preguntas. ¡Haz la primera!</p>';
    aplicarClampTexto(feedEl);
  }
  render();
  ['plc-f-desde', 'plc-f-hasta', 'plc-f-mias'].forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.dataset.conectado) { el.addEventListener('change', render); el.dataset.conectado = '1'; }
  });
  const btnLimpiar = document.getElementById('plc-btn-limpiar');
  if (btnLimpiar && !btnLimpiar.dataset.conectado) {
    btnLimpiar.dataset.conectado = '1';
    btnLimpiar.addEventListener('click', () => {
      ['plc-f-desde', 'plc-f-hasta'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
      const chk = document.getElementById('plc-f-mias'); if (chk) chk.checked = false;
      render();
    });
  }

  const btnPublicar = document.getElementById('plc-btn-publicar');
  if (btnPublicar && !btnPublicar.dataset.conectado) {
    btnPublicar.dataset.conectado = '1';
    btnPublicar.addEventListener('click', async (ev) => {
      const titulo = document.getElementById('plc-titulo-form').value.trim();
      const texto = document.getElementById('plc-texto-form').value.trim();
      const errorEl = document.getElementById('plc-form-error');
      errorEl.classList.add('hidden');
      if (titulo.length < 5) { errorEl.textContent = 'Escribe un título para tu pregunta (al menos unas palabras).'; errorEl.classList.remove('hidden'); return; }
      const btn = ev.currentTarget;
      btn.disabled = true; btn.textContent = 'Publicando...';
      try {
        await set(push(ref(db, 'comunidad/preguntasLibres')), {
          autorId: uid, alumnoId: ctxAlumno.alumnoId || null,
          alumnoNombre: perfil.nombre || ctxAlumno.nombre || 'Alguien',
          autorFotoUrl: perfil.fotoUrl || '', programa: ctxAlumno.programa || null, vitalicio: ctxAlumno.vitalicio === true,
          titulo, texto, createdAt: Date.now(), ...marcaDemo()
        });
        document.getElementById('plc-titulo-form').value = '';
        document.getElementById('plc-texto-form').value = '';
        btn.disabled = false; btn.textContent = 'Publicar pregunta';
        cargarPreguntasLibres();
      } catch (err) {
        console.error('No se pudo publicar la pregunta:', err);
        errorEl.textContent = 'No se pudo publicar. Intenta de nuevo en un momento.';
        errorEl.classList.remove('hidden');
        btn.disabled = false; btn.textContent = 'Publicar pregunta';
      }
    });
  }
}

/* ============================================================
   PRESENTACIÓN
   ============================================================ */
let fotosSeleccionadasPres = [];

async function cargarPresentacion() {
  activarInteraccionSocial();
  const role = getCurrentRole();
  const esAlumno = role === 'alumno';
  const esStaff = !esAlumno;
  const esDirector = role === 'director' || role === 'directorGeneral';
  const esCoach = role === 'coach';
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (!uid) return;

  document.getElementById('pres-filtros-staff-panel')?.classList.toggle('hidden', !esStaff);
  if (esDirector) asegurarBotonBackfillPrograma();
  document.getElementById('pres-filtros-alumno-panel')?.classList.toggle('hidden', !esAlumno);
  wireAdjuntarFoto('pres-btn-adjuntar-foto', 'pres-input-foto', 'pres-fotos-preview', fotosSeleccionadasPres);

  let ctxAlumno = { alumnoId: null };
  if (esAlumno) {
    ctxAlumno = await obtenerContextoAlumno(uid);
    await renderPropiaPresentacion(ctxAlumno);
  }

  let presSnap, alumnosSnap, ciclosSnap, usuariosSnap, propioUsuarioSnap;
  try {
    [presSnap, alumnosSnap, ciclosSnap, usuariosSnap, propioUsuarioSnap] = await Promise.all([
      get(ref(db, 'comunidad/presentaciones')),
      get(ref(db, 'alumnos')).catch(() => null),
      get(ref(db, 'ciclos')).catch(() => null),
      esStaff ? get(ref(db, 'usuarios')).catch(() => null) : Promise.resolve(null),
      // La colección completa de "usuarios" no la puede leer un coach (solo
      // Director/Mentor/Alumno) — pero su propia ficha sí, siempre. La
      // necesitamos aparte para saber si ES coach de cabecera BEGIN.
      esCoach ? get(ref(db, `usuarios/${uid}`)).catch(() => null) : Promise.resolve(null)
    ]);
  } catch (err) {
    console.error('No se pudieron cargar las presentaciones:', err);
    const feedEl = document.getElementById('pres-feed');
    if (feedEl) feedEl.innerHTML = '<p class="text-soft">No se pudo cargar la lista. Recarga la página e intenta de nuevo.</p>';
    return;
  }
  // alumnos/ciclos solo los puede leer completos el staff (Director/Coach/
  // Mentor) — un alumno no tiene permiso para leer la colección entera, así
  // que ahí la lectura falla silenciosamente (.catch arriba) y usamos {}:
  // el nombre igual se ve porque ya viene guardado en la propia publicación
  // (alumnoNombre); la foto cae al genérico de UNEQ en ese caso.
  const alumnos = (alumnosSnap && alumnosSnap.exists()) ? alumnosSnap.val() : {};
  const ciclos = (ciclosSnap && ciclosSnap.exists()) ? ciclosSnap.val() : {};
  const usuarios = usuariosSnap && usuariosSnap.exists() ? usuariosSnap.val() : {};
  // Aprobar una presentación es del Director, del coach asignado al
  // alumno, o (si es BEGIN) del coach de cabecera BEGIN — no de
  // cualquier coach.
  const esCoachCabeceraBegin = esCoach && !!(propioUsuarioSnap && propioUsuarioSnap.exists() && propioUsuarioSnap.val().coachCabeceraBegin);
  const todas = presSnap.exists() ? Object.entries(presSnap.val()).filter(([id, p]) => !ocultarParaAlumno({ alumnoId: id, ...p })) : [];

  const conDatos = todas.map(([alumnoId, p]) => {
    const alumno = alumnos[alumnoId] || {};
    const ciclo = alumno.cicloActualId ? ciclos[alumno.cicloActualId] : null;
    return { alumnoId, ...p, nombre: nombrePublicoDeAlumno(alumno) || p.alumnoNombre || 'Alumno', fotoUrl: alumno.fotoUrl || '', programa: p.programa || (ciclo ? ciclo.programa : ''), vitalicio: p.vitalicio === true || !!(ciclo && ciclo.vitalicio === true), coachId: ciclo ? ciclo.coachId : '' };
  }).filter(p => esDirector || p.estado === 'aprobada' || p.alumnoId === ctxAlumno.alumnoId || (esCoach && (p.coachId === uid || (['begin', 'open'].includes(p.programa) && esCoachCabeceraBegin))))
    .sort((a, b) => b.createdAt - a.createdAt);

  await completarFotosFaltantes(conDatos);

  if (esStaff) {
    const coachEl = document.getElementById('pres-f-coach');
    if (coachEl && !coachEl.dataset.cargado) {
      const coaches = Object.entries(usuarios).filter(([, u]) => {
        const roles = (u.roles && typeof u.roles === 'object') ? u.roles : (u.rol ? { [u.rol]: true } : {});
        return !!roles.coach;
      }).sort((a, b) => (a[1].nombre || '').localeCompare(b[1].nombre || '', 'es'));
      coachEl.innerHTML = '<option value="">Todos</option>' + coaches.map(([id, c]) => `<option value="${escaparHtml(id)}">${escaparHtml(c.nombre || c.email)}</option>`).join('');
      coachEl.dataset.cargado = '1';
    }
    const estEl = document.getElementById('pres-f-estudiante');
    if (estEl) {
      const nombres = [...new Set(conDatos.map(p => p.nombre))].sort((a, b) => a.localeCompare(b, 'es'));
      const previo = estEl.value;
      estEl.innerHTML = '<option value="">Todos</option>' + nombres.map(n => `<option value="${escaparHtml(n)}">${escaparHtml(n)}</option>`).join('');
      if (nombres.includes(previo)) estEl.value = previo;
    }
  }

  function render() {
    let lista = conDatos;
    if (esStaff) {
      const fPrograma = document.getElementById('pres-f-programa')?.value || '';
      const fCoach = document.getElementById('pres-f-coach')?.value || '';
      const fEstudiante = document.getElementById('pres-f-estudiante')?.value || '';
      const fPendientes = document.getElementById('pres-f-pendientes')?.checked || false;
      const fDesde = document.getElementById('pres-f-desde-staff')?.value ? new Date(document.getElementById('pres-f-desde-staff').value + 'T00:00:00').getTime() : null;
      const fHasta = document.getElementById('pres-f-hasta-staff')?.value ? new Date(document.getElementById('pres-f-hasta-staff').value + 'T23:59:59').getTime() : null;
      lista = lista.filter(p =>
        (!fPrograma || p.programa === fPrograma) && (!fCoach || p.coachId === fCoach) &&
        (!fEstudiante || p.nombre === fEstudiante) && (!fPendientes || p.estado === 'pendiente') &&
        (!fDesde || p.createdAt >= fDesde) && (!fHasta || p.createdAt <= fHasta)
      );
      const contadorEl = document.getElementById('pres-contador');
      if (contadorEl) { contadorEl.textContent = `${lista.length} resultado${lista.length === 1 ? '' : 's'}`; contadorEl.classList.remove('hidden'); }
    } else {
      // "conDatos" ya viene filtrado para dejar pasar tu propia
      // presentación aunque esté pendiente — acá solo se agrega la
      // de fecha, sin volver a excluirla.
      const fDesde = document.getElementById('pres-f-desde')?.value ? new Date(document.getElementById('pres-f-desde').value + 'T00:00:00').getTime() : null;
      const fHasta = document.getElementById('pres-f-hasta')?.value ? new Date(document.getElementById('pres-f-hasta').value + 'T23:59:59').getTime() : null;
      lista = lista.filter(p => (!fDesde || p.createdAt >= fDesde) && (!fHasta || p.createdAt <= fHasta));
    }

    registrarFijadas('presentacion', conDatos, p => p.fijadaEn);
    lista = ordenarFijadasPrimero(lista, p => p.fijadaEn);
    const feedEl = document.getElementById('pres-feed');
    feedEl.innerHTML = lista.length ? lista.map(p => {
      const basePath = `comunidad/presentaciones/${p.alumnoId}`;
      const esDueño = p.alumnoId === ctxAlumno.alumnoId;
      const dentro24h = dentroDeVentana(p.createdAt);
      const puedeAprobar = esDirector || p.coachId === uid || (['begin', 'open'].includes(p.programa) && esCoachCabeceraBegin);
      const extraFooterHtml = puedeAprobar && p.estado !== 'aprobada'
        ? `<div style="display:flex; gap:8px; padding:0 14px 14px;"><button type="button" class="btn btn--primary btn-aprobar-presentacion" data-alumno-id="${p.alumnoId}" style="font-size:12px; padding:5px 12px;">✓ Aprobar</button></div>`
        : '';
      return renderTarjetaSocial(basePath, p.alumnoId, { ...p, fijada: !!p.fijadaEn }, {
        esDirector, uid, autorFotoUrl: p.fotoUrl, esDueño,
        puedeEditar: (esDueño && dentro24h) || esDirector, puedeEliminar: (esDueño && dentro24h) || esDirector, extraFooterHtml,
        extraBotonesHtml: esDirector ? botonFijar('presentacion', basePath, p.fijadaEn) : ''
      });
    }).join('') : '<p class="text-soft">No hay presentaciones con ese filtro todavía.</p>';
    aplicarClampTexto(feedEl);

    feedEl.querySelectorAll('.btn-aprobar-presentacion').forEach(btn => btn.addEventListener('click', async () => {
      try { await update(ref(db, `comunidad/presentaciones/${btn.dataset.alumnoId}`), { estado: 'aprobada' }); cargarPresentacion(); }
      catch (err) { console.error('No se pudo aprobar:', err); alert('No se pudo aprobar. Intenta de nuevo.'); }
    }));
  }
  render();
  ['pres-f-programa', 'pres-f-coach', 'pres-f-estudiante', 'pres-f-pendientes', 'pres-f-desde-staff', 'pres-f-hasta-staff', 'pres-f-desde', 'pres-f-hasta'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', render);
  });
}

async function renderPropiaPresentacion(ctxAlumno) {
  const candadoPanel = document.getElementById('pres-candado-panel');
  const pendienteBanner = document.getElementById('pres-pendiente-banner');
  const propioPanel = document.getElementById('pres-propia-panel');
  if (!ctxAlumno.alumnoId) return;

  const snap = await get(ref(db, `comunidad/presentaciones/${ctxAlumno.alumnoId}`));
  const propia = snap.exists() ? snap.val() : null;

  candadoPanel?.classList.toggle('hidden', !!propia);
  if (propia) {
    const enVentana = dentroDeVentana(propia.createdAt);
    pendienteBanner?.classList.toggle('hidden', propia.estado !== 'pendiente' || !enVentana);
    propioPanel?.classList.add('hidden'); // la propia ya se ve en el feed principal de abajo
  } else {
    pendienteBanner?.classList.add('hidden');
    propioPanel?.classList.add('hidden');
  }

  const btnEnviarPres = document.getElementById('pres-btn-enviar');
  if (btnEnviarPres && !btnEnviarPres.dataset.conectado) {
    btnEnviarPres.dataset.conectado = '1';
    btnEnviarPres.addEventListener('click', async (ev) => {
      const texto = document.getElementById('pres-texto-form').value.trim();
      const errorEl = document.getElementById('pres-form-error');
      errorEl.classList.add('hidden');
      if (texto.length < 20) { errorEl.textContent = 'Cuéntanos un poco más — al menos unas líneas.'; errorEl.classList.remove('hidden'); return; }
      if (!ctxAlumno.alumnoId) { errorEl.textContent = 'No pudimos identificar tu ficha de alumno. Recarga la página e intenta de nuevo.'; errorEl.classList.remove('hidden'); return; }
      const btn = ev.currentTarget;
      btn.disabled = true; btn.textContent = 'Enviando...';
      try {
        const fotos = await subirFotos('comunidad-presentaciones', ctxAlumno.alumnoId, fotosSeleccionadasPres);
        await set(ref(db, `comunidad/presentaciones/${ctxAlumno.alumnoId}`), {
          texto, estado: 'pendiente', createdAt: Date.now(), alumnoNombre: ctxAlumno.nombre, fotos, programa: ctxAlumno.programa || null, vitalicio: ctxAlumno.vitalicio === true, ...marcaDemo()
        });
        fotosSeleccionadasPres.length = 0;
        btn.disabled = false; btn.textContent = 'Enviar presentación';
        document.getElementById('pres-texto-form').value = '';
        document.getElementById('pres-fotos-preview').innerHTML = '';
        irAComunidadUneq('presentacion');
      } catch (err) {
        console.error('No se pudo enviar la presentación:', err);
        errorEl.textContent = 'No se pudo enviar. Intenta de nuevo en un momento.';
        errorEl.classList.remove('hidden');
        btn.disabled = false; btn.textContent = 'Enviar presentación';
      }
    });
  }
}

/* ============================================================
   HISTORIAS REALES
   ============================================================ */
let fotosSeleccionadasHist = [];

async function cargarHistoriasReales() {
  activarInteraccionSocial();
  const role = getCurrentRole();
  const esAlumno = role === 'alumno';
  const esStaff = !esAlumno;
  const esDirector = role === 'director' || role === 'directorGeneral';
  const uid = auth.currentUser ? auth.currentUser.uid : null;
  if (!uid) return;

  document.getElementById('hist-publicar-panel')?.classList.toggle('hidden', !esAlumno);
  document.getElementById('hist-filtros-staff-panel')?.classList.toggle('hidden', !esStaff);
  document.getElementById('hist-filtros-alumno-panel')?.classList.toggle('hidden', !esAlumno);
  wireAdjuntarFoto('hist-btn-adjuntar-foto', 'hist-input-foto', 'hist-fotos-preview', fotosSeleccionadasHist);

  let ctxAlumno = { alumnoId: null };
  if (esAlumno) ctxAlumno = await obtenerContextoAlumno(uid);

  let historiasSnap, alumnosSnap, ciclosSnap, usuariosSnap;
  try {
    [historiasSnap, alumnosSnap, ciclosSnap, usuariosSnap] = await Promise.all([
      get(ref(db, 'comunidad/historiasReales')),
      get(ref(db, 'alumnos')).catch(() => null),
      esStaff ? get(ref(db, 'ciclos')) : Promise.resolve(null),
      esStaff ? get(ref(db, 'usuarios')).catch(() => null) : Promise.resolve(null)
    ]);
  } catch (err) {
    console.error('No se pudieron cargar las historias:', err);
    const feedEl = document.getElementById('hist-feed');
    if (feedEl) feedEl.innerHTML = '<p class="text-soft">No se pudo cargar la lista. Recarga la página e intenta de nuevo.</p>';
    return;
  }
  const alumnos = (alumnosSnap && alumnosSnap.exists()) ? alumnosSnap.val() : {};
  const ciclos = ciclosSnap && ciclosSnap.exists() ? ciclosSnap.val() : {};
  const usuarios = usuariosSnap && usuariosSnap.exists() ? usuariosSnap.val() : {};
  const alumnoPorAuthUid = {};
  Object.entries(alumnos).forEach(([id, a]) => { if (a.authUid) alumnoPorAuthUid[a.authUid] = { id, ...a }; });

  let todas = historiasSnap.exists() ? Object.entries(historiasSnap.val()) : [];
  todas = todas.filter(([, h]) => (esDirector || h.estado !== 'oculta') && !ocultarParaAlumno(h))
    .map(([id, h]) => {
      const alumno = alumnoPorAuthUid[h.autorId] || {};
      const ciclo = alumno.cicloActualId ? ciclos[alumno.cicloActualId] : null;
      // alumnoId: el guardado en la propia historia (nuevas, o antiguas ya
      // completadas por el backfill) tiene prioridad; si no, el que el
      // staff puede resolver por autorId con su lectura masiva.
      return { id, ...h, alumnoId: h.alumnoId || alumno.id || null, fotoUrl: alumno.fotoUrl || '', programa: h.programa || (ciclo ? ciclo.programa : ''), vitalicio: h.vitalicio === true || !!(ciclo && ciclo.vitalicio === true), coachId: ciclo ? ciclo.coachId : '' };
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  registrarFijadas('historias', todas, h => h.fijadaEn);
  todas = ordenarFijadasPrimero(todas, h => h.fijadaEn);
  await completarFotosFaltantes(todas);

  if (esStaff) {
    const coachEl = document.getElementById('hist-f-coach');
    if (coachEl && !coachEl.dataset.cargado) {
      const coaches = Object.entries(usuarios).filter(([, u]) => {
        const roles = (u.roles && typeof u.roles === 'object') ? u.roles : (u.rol ? { [u.rol]: true } : {});
        return !!roles.coach;
      }).sort((a, b) => (a[1].nombre || '').localeCompare(b[1].nombre || '', 'es'));
      coachEl.innerHTML = '<option value="">Todos</option>' + coaches.map(([id, c]) => `<option value="${escaparHtml(id)}">${escaparHtml(c.nombre || c.email)}</option>`).join('');
      coachEl.dataset.cargado = '1';
    }
    const estEl = document.getElementById('hist-f-estudiante');
    if (estEl) {
      const nombres = [...new Set(todas.map(h => h.alumnoNombre).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
      const previo = estEl.value;
      estEl.innerHTML = '<option value="">Todos</option>' + nombres.map(n => `<option value="${escaparHtml(n)}">${escaparHtml(n)}</option>`).join('');
      if (nombres.includes(previo)) estEl.value = previo;
    }
  }

  function render() {
    let lista = todas;
    if (esStaff) {
      const fPrograma = document.getElementById('hist-f-programa')?.value || '';
      const fCoach = document.getElementById('hist-f-coach')?.value || '';
      const fEstudiante = document.getElementById('hist-f-estudiante')?.value || '';
      const fDesde = document.getElementById('hist-f-desde-staff')?.value ? new Date(document.getElementById('hist-f-desde-staff').value + 'T00:00:00').getTime() : null;
      const fHasta = document.getElementById('hist-f-hasta-staff')?.value ? new Date(document.getElementById('hist-f-hasta-staff').value + 'T23:59:59').getTime() : null;
      lista = lista.filter(h =>
        (!fPrograma || h.programa === fPrograma) && (!fCoach || h.coachId === fCoach) &&
        (!fEstudiante || h.alumnoNombre === fEstudiante) &&
        (!fDesde || h.createdAt >= fDesde) && (!fHasta || h.createdAt <= fHasta)
      );
      const contadorEl = document.getElementById('hist-contador');
      if (contadorEl) { contadorEl.textContent = `${lista.length} resultado${lista.length === 1 ? '' : 's'}`; contadorEl.classList.remove('hidden'); }
    } else {
      const fDesde = document.getElementById('hist-f-desde')?.value ? new Date(document.getElementById('hist-f-desde').value + 'T00:00:00').getTime() : null;
      const fHasta = document.getElementById('hist-f-hasta')?.value ? new Date(document.getElementById('hist-f-hasta').value + 'T23:59:59').getTime() : null;
      lista = lista.filter(h => (!fDesde || h.createdAt >= fDesde) && (!fHasta || h.createdAt <= fHasta));
    }

    const feedEl = document.getElementById('hist-feed');
    feedEl.innerHTML = lista.length ? lista.map(h => {
      const basePath = `comunidad/historiasReales/${h.id}`;
      const esDueño = h.autorId === uid;
      const dentro24h = dentroDeVentana(h.createdAt);
      return renderTarjetaSocial(basePath, h.id, { ...h, alumnoNombre: h.alumnoNombre, fijada: !!h.fijadaEn }, {
        esDirector, uid, autorFotoUrl: h.fotoUrl, esDueño,
        puedeEditar: (esDueño && dentro24h) || esDirector, puedeEliminar: (esDueño && dentro24h) || esDirector,
        extraBotonesHtml: esDirector ? botonFijar('historias', basePath, h.fijadaEn) : ''
      });
    }).join('') : '<p class="text-soft">Todavía no hay historias que mostrar.</p>';
    aplicarClampTexto(feedEl);
  }
  render();
  ['hist-f-programa', 'hist-f-coach', 'hist-f-estudiante', 'hist-f-desde-staff', 'hist-f-hasta-staff', 'hist-f-desde', 'hist-f-hasta'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', render);
  });

  const btnPublicarHist = document.getElementById('hist-btn-publicar');
  if (btnPublicarHist && !btnPublicarHist.dataset.conectado) {
    btnPublicarHist.dataset.conectado = '1';
    btnPublicarHist.addEventListener('click', async (ev) => {
      const texto = document.getElementById('hist-texto-form').value.trim();
      const errorEl = document.getElementById('hist-form-error');
      errorEl.classList.add('hidden');
      if (texto.length < 10) { errorEl.textContent = 'Escribe un poco más sobre tu historia.'; errorEl.classList.remove('hidden'); return; }
      const btn = ev.currentTarget;
      btn.disabled = true; btn.textContent = 'Publicando...';
      try {
        const nuevoRef = push(ref(db, 'comunidad/historiasReales'));
        const fotos = await subirFotos('comunidad-historias', nuevoRef.key, fotosSeleccionadasHist);
        await set(nuevoRef, { autorId: uid, alumnoId: ctxAlumno.alumnoId || null, alumnoNombre: ctxAlumno.nombre, texto, createdAt: Date.now(), fotos, programa: ctxAlumno.programa || null, ...marcaDemo() });
        fotosSeleccionadasHist.length = 0;
        document.getElementById('hist-texto-form').value = '';
        document.getElementById('hist-fotos-preview').innerHTML = '';
        btn.disabled = false; btn.textContent = 'Publicar';
        cargarHistoriasReales();
      } catch (err) {
        console.error('No se pudo publicar la historia:', err);
        errorEl.textContent = 'No se pudo publicar. Intenta de nuevo en un momento.';
        errorEl.classList.remove('hidden');
        btn.disabled = false; btn.textContent = 'Publicar';
      }
    });
  }
}
