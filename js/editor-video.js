/* ============================================================
   editor-video.js — "Editor de Video" del equipo UNEQ: se sube el video grabado y vuelve editado
   (cortes de pausas, subtítulos, zooms, textos, música y cierre) para usarlo como anuncio u orgánico.
   Acceso: Director/a, Sub-directora y Director Estratégico siempre; el resto del equipo, solo si le
   asignan acceso (videoEditor/acceso/{claveCorreo}). No lo ven los alumnos.
   La edición la hace el servidor (repo de funciones: editor-video.js y video-worker/). Aquí se sube el
   archivo a Storage y se crea videoEditor/trabajos/{id}; el servidor va escribiendo el avance.
   ============================================================ */
import { db, auth, app } from './firebase-config.js';
import { ref, get, set, push, remove, onValue, query, orderByChild, limitToLast, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getStorage, ref as storageRef, uploadBytesResumable, getDownloadURL, deleteObject }
  from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { escaparHtml } from './util-html.js';
import { claveCorreo } from './tareas-comun.js';

const esc = escaparHtml;
const storage = getStorage(app);

const NIVELES_CORTES = ['Sin cortes', 'Suave', 'Natural', 'Rápido'];
const NIVELES_ZOOM = ['Ninguno', 'Pocos', 'Algunos', 'Bastantes'];
const TIPOS_VIDEO = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm' };
const TIPOS_MUSICA = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac' };
const MB = 1024 * 1024;
// Punto de partida de cada tipo; la persona puede cambiar todo.
const PREAJUSTES = {
  anuncio: { cortes: 2, zoom: 2, cierre: true },
  organico: { cortes: 1, zoom: 1, cierre: false }
};

let acceso = false;
let puedeAsignar = false;
let dejarDeEscuchar = null;
let trabajos = {};
let base = null;          // trabajo que se está «ajustando» (reutiliza su video y música)
let subiendo = false;
const urls = new Map();   // salidaPath → dirección de descarga

const $ = (id) => document.getElementById(id);
const nav = () => document.querySelector('.nav-item[data-nav="editor-video"]');

/* ---------------- Quién ve la sección ---------------- */

window.addEventListener('uneq:rol-aplicado', async (e) => {
  const role = e.detail && e.detail.role;
  cerrar();
  acceso = role === 'director' || role === 'directorEstrategico';
  puedeAsignar = acceso;
  const usuario = auth.currentUser;
  if (!acceso && role !== 'alumno' && usuario && usuario.email) {
    try { acceso = (await get(ref(db, `videoEditor/acceso/${claveCorreo(usuario.email)}`))).val() === true; } catch (err) { acceso = false; }
  }
  if (nav()) nav().classList.toggle('hidden', !acceso);
});

function cerrar() {
  if (dejarDeEscuchar) dejarDeEscuchar();
  dejarDeEscuchar = null;
  trabajos = {};
  base = null;
  const cont = $('editor-video-contenido');
  if (cont && !subiendo) cont.innerHTML = '';
}

/* ---------------- Pantalla ---------------- */

const claveAjustes = () => `uneq_editor_video_${auth.currentUser ? auth.currentUser.uid : 'x'}`;
function ajustesGuardados() {
  try { return JSON.parse(localStorage.getItem(claveAjustes())) || null; } catch (e) { return null; }
}
function porDefecto(tipo = 'anuncio') {
  const p = PREAJUSTES[tipo];
  return {
    tipo, cortes: p.cortes, zoom: p.zoom, subtitulos: true, mejoraImagen: true, mejoraAudio: true,
    gancho: '', etiqueta: '', destacadas: [], correcciones: [], volumenMusica: 'medio', musicaDesde: 0,
    cierre: { activo: p.cierre, titulo: 'Únete al grupo', bajada: 'de WhatsApp' }
  };
}

const barra = (id, titulo, niveles, valor) => `
  <div class="field">
    <label for="${id}">${titulo}: <strong id="${id}-nombre">${niveles[valor]}</strong></label>
    <input type="range" id="${id}" min="0" max="${niveles.length - 1}" step="1" value="${valor}">
  </div>`;
const casilla = (id, texto, marcada) => `<label class="ev-casilla"><input type="checkbox" id="${id}"${marcada ? ' checked' : ''}> ${texto}</label>`;

function htmlFormulario(a) {
  return `
    <section class="panel mb-24">
      <div class="panel__header"><h3>${base ? 'Ajustar y volver a generar' : 'Nuevo video'}</h3></div>
      <div class="panel__body">
        ${base ? `<p class="text-soft">Se usará el mismo video${base.musicaPath ? ' y la misma música (salvo que elijas otra)' : ''} de «${esc(base.nombre)}».</p>` : ''}
        <div class="field-grid">
          <div class="field"><label for="ev-nombre">Nombre</label><input id="ev-nombre" maxlength="80" placeholder="Ej. Anuncio Black Forever 1" value="${esc(a.nombre || '')}"></div>
          ${base ? '' : '<div class="field"><label for="ev-video">Video (MP4 o MOV, hasta 5 minutos y 500 MB)</label><input type="file" id="ev-video" accept=".mp4,.mov,.m4v,.webm,video/*"></div>'}
        </div>
        <div class="ev-tipos" role="group" aria-label="Tipo de video">
          <button type="button" class="btn ${a.tipo === 'anuncio' ? 'btn--primary' : 'btn--ghost'}" data-tipo="anuncio" aria-pressed="${a.tipo === 'anuncio'}">Anuncio</button>
          <button type="button" class="btn ${a.tipo === 'organico' ? 'btn--primary' : 'btn--ghost'}" data-tipo="organico" aria-pressed="${a.tipo === 'organico'}">Orgánico</button>
        </div>
        <div class="field-grid">
          ${barra('ev-cortes', 'Cortes de pausas', NIVELES_CORTES, a.cortes)}
          ${barra('ev-zoom', 'Zooms', NIVELES_ZOOM, a.zoom)}
        </div>
        <div class="ev-casillas">
          ${casilla('ev-subtitulos', 'Subtítulos', a.subtitulos)}
          ${casilla('ev-imagen', 'Mejorar imagen', a.mejoraImagen)}
          ${casilla('ev-audio', 'Mejorar voz', a.mejoraAudio)}
        </div>

        <h4>Textos en pantalla <span class="text-soft">(opcionales)</span></h4>
        <div class="field-grid">
          <div class="field"><label for="ev-gancho">Gancho de los primeros 3 segundos</label><input id="ev-gancho" maxlength="70" placeholder="Ej. Tu estrategia te está matando" value="${esc(a.gancho)}"></div>
          <div class="field"><label for="ev-etiqueta">Nombre de la campaña</label><input id="ev-etiqueta" maxlength="30" placeholder="Ej. Black Forever" value="${esc(a.etiqueta)}"></div>
          <div class="field"><label for="ev-destacadas">Frases que salen en grande (una por línea, tal como se dicen)</label><textarea id="ev-destacadas" rows="4">${esc((a.destacadas || []).join('\n'))}</textarea></div>
          <div class="field"><label for="ev-correcciones">Palabras mal escritas (una por línea: mal = bien)</label><textarea id="ev-correcciones" rows="4" placeholder="Unec = UNEQ">${esc((a.correcciones || []).map(c => `${c.de} = ${c.a}`).join('\n'))}</textarea></div>
        </div>

        <h4>Pantalla final</h4>
        ${casilla('ev-cierre', 'Agregar cierre con el logo UNEQ', a.cierre.activo)}
        <div class="field-grid">
          <div class="field"><label for="ev-cierre-titulo">Llamado a la acción</label><input id="ev-cierre-titulo" maxlength="28" value="${esc(a.cierre.titulo)}"></div>
          <div class="field"><label for="ev-cierre-bajada">Segunda línea</label><input id="ev-cierre-bajada" maxlength="36" value="${esc(a.cierre.bajada)}"></div>
        </div>

        <h4>Música <span class="text-soft">(opcional)</span></h4>
        <div class="field-grid">
          <div class="field"><label for="ev-musica">Canción (MP3, WAV o M4A, hasta 50 MB)</label><input type="file" id="ev-musica" accept=".mp3,.wav,.m4a,.aac,audio/*"></div>
          <div class="field"><label for="ev-volumen">Volumen</label><select id="ev-volumen">
            ${['bajo', 'medio', 'alto'].map(v => `<option value="${v}"${a.volumenMusica === v ? ' selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('')}
          </select></div>
          <div class="field"><label for="ev-desde">Partir la canción en el segundo</label><input type="number" id="ev-desde" min="0" max="600" value="${Number(a.musicaDesde) || 0}"></div>
        </div>
        <p class="text-soft">Usa solo canciones sobre las que UNEQ tenga derechos para publicar y hacer publicidad.</p>

        <p class="ev-error hidden" id="ev-error" role="alert"></p>
        <div class="ev-acciones">
          <button type="button" class="btn btn--primary" id="ev-crear">${base ? 'Generar nueva versión' : 'Editar video'}</button>
          ${base ? '<button type="button" class="btn btn--ghost" id="ev-cancelar">Cancelar</button>' : ''}
          <span class="text-soft" id="ev-progreso" aria-live="polite"></span>
        </div>
      </div>
    </section>`;
}

function leerFormulario() {
  const lineas = (id) => $(id).value.split('\n').map(l => l.trim()).filter(Boolean);
  return {
    nombre: $('ev-nombre').value.trim(),
    tipo: document.querySelector('#editor-video-contenido [data-tipo][aria-pressed="true"]').dataset.tipo,
    cortes: Number($('ev-cortes').value),
    zoom: Number($('ev-zoom').value),
    subtitulos: $('ev-subtitulos').checked,
    mejoraImagen: $('ev-imagen').checked,
    mejoraAudio: $('ev-audio').checked,
    gancho: $('ev-gancho').value.trim(),
    etiqueta: $('ev-etiqueta').value.trim(),
    destacadas: lineas('ev-destacadas').slice(0, 10),
    correcciones: lineas('ev-correcciones').map(l => l.split('=').map(x => x.trim())).filter(p => p.length === 2 && p[0] && p[1]).map(([de, a]) => ({ de, a })).slice(0, 20),
    volumenMusica: $('ev-volumen').value,
    musicaDesde: Number($('ev-desde').value) || 0,
    cierre: { activo: $('ev-cierre').checked, titulo: $('ev-cierre-titulo').value.trim(), bajada: $('ev-cierre-bajada').value.trim() }
  };
}

function pintarFormulario(ajustes) {
  const caja = $('ev-formulario');
  const a = { ...porDefecto(), ...ajustes, cierre: { ...porDefecto().cierre, ...((ajustes && ajustes.cierre) || {}) } };
  caja.innerHTML = htmlFormulario(a);
  caja.querySelectorAll('[data-tipo]').forEach(b => b.addEventListener('click', () => {
    caja.querySelectorAll('[data-tipo]').forEach(x => {
      x.setAttribute('aria-pressed', String(x === b));
      x.classList.toggle('btn--primary', x === b);
      x.classList.toggle('btn--ghost', x !== b);
    });
    const p = PREAJUSTES[b.dataset.tipo];
    $('ev-cortes').value = p.cortes; $('ev-zoom').value = p.zoom; $('ev-cierre').checked = p.cierre;
    $('ev-cortes-nombre').textContent = NIVELES_CORTES[p.cortes];
    $('ev-zoom-nombre').textContent = NIVELES_ZOOM[p.zoom];
  }));
  [['ev-cortes', NIVELES_CORTES], ['ev-zoom', NIVELES_ZOOM]].forEach(([id, niveles]) =>
    $(id).addEventListener('input', () => { $(`${id}-nombre`).textContent = niveles[Number($(id).value)]; }));
  $('ev-crear').addEventListener('click', crear);
  if ($('ev-cancelar')) $('ev-cancelar').addEventListener('click', () => { base = null; pintarFormulario(ajustesIniciales()); });
}

// Se recuerdan los controles de la última vez; los textos y el nombre parten en blanco.
function ajustesIniciales() {
  const g = ajustesGuardados();
  return g ? { ...g, nombre: '', gancho: '', destacadas: [] } : porDefecto();
}

/* ---------------- Crear un trabajo ---------------- */

function revisarArchivo(archivo, tipos, maximo, nombre) {
  const ext = (archivo.name.split('.').pop() || '').toLowerCase();
  if (!tipos[ext]) throw new Error(`${nombre}: formato no admitido (${Object.keys(tipos).join(', ')}).`);
  if (archivo.size >= maximo) throw new Error(`${nombre}: el archivo es demasiado pesado (máximo ${Math.round(maximo / MB)} MB).`);
  return { archivo, ext, tipo: tipos[ext] };
}

function subir(ruta, x, etiqueta) {
  return new Promise((resolve, reject) => {
    const tarea = uploadBytesResumable(storageRef(storage, ruta), x.archivo, { contentType: x.tipo });
    tarea.on('state_changed',
      (s) => { const p = $('ev-progreso'); if (p) p.textContent = `Subiendo ${etiqueta}: ${Math.round(100 * s.bytesTransferred / s.totalBytes)}%`; },
      reject, () => resolve(ruta));
  });
}

async function crear() {
  if (subiendo) return;
  const error = $('ev-error');
  const boton = $('ev-crear');
  error.classList.add('hidden');
  const subidos = [];
  try {
    const datos = leerFormulario();
    const { nombre, tipo, ...opciones } = datos;
    const archivoVideo = $('ev-video') && $('ev-video').files[0];
    const archivoMusica = $('ev-musica').files[0];
    if (!base && !archivoVideo) throw new Error('Elige el video que quieres editar.');
    const video = archivoVideo ? revisarArchivo(archivoVideo, TIPOS_VIDEO, 500 * MB, 'Video') : null;
    const musica = archivoMusica ? revisarArchivo(archivoMusica, TIPOS_MUSICA, 50 * MB, 'Música') : null;
    subiendo = true; boton.disabled = true;
    const uid = auth.currentUser.uid;
    const nuevo = push(ref(db, 'videoEditor/trabajos'));
    const carpeta = `video-editor/${uid}/${nuevo.key}`;
    let videoPath = base ? base.videoPath : '';
    let musicaPath = base ? (base.musicaPath || null) : null;
    if (video) { videoPath = await subir(`${carpeta}/original.${video.ext}`, video, 'el video'); subidos.push(videoPath); }
    if (musica) { musicaPath = await subir(`${carpeta}/musica.${musica.ext}`, musica, 'la música'); subidos.push(musicaPath); }
    const trabajo = {
      nombre: nombre || (archivoVideo ? archivoVideo.name.replace(/\.[^.]+$/, '') : base.nombre).slice(0, 80),
      tipo, opciones, videoPath, estado: 'pendiente', creadoPor: uid, creadoEn: serverTimestamp(),
      creadoPorNombre: (auth.currentUser.displayName || auth.currentUser.email || '').slice(0, 80)
    };
    if (musicaPath) trabajo.musicaPath = musicaPath;
    if (base) trabajo.origenId = base.id;
    await set(nuevo, trabajo);
    try { localStorage.setItem(claveAjustes(), JSON.stringify(datos)); } catch (e) { /* sin memoria local */ }
    base = null;
    pintarFormulario(ajustesIniciales());
    $('ev-progreso').textContent = 'Listo: el video quedó en la fila. Puedes seguir usando la app.';
  } catch (err) {
    console.error('Editor de video:', err);
    await Promise.all(subidos.map(r => deleteObject(storageRef(storage, r)).catch(() => {})));
    error.textContent = err && err.code ? 'No se pudo subir. Revisa tu conexión y tu acceso, e intenta de nuevo.' : err.message;
    error.classList.remove('hidden');
    boton.disabled = false;
    $('ev-progreso').textContent = '';
  } finally {
    subiendo = false;
  }
}

/* ---------------- Lista de videos ---------------- */

const ESTADOS = { pendiente: 'En fila', procesando: 'Editando', listo: 'Listo', error: 'Con problema' };
const segundos = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function htmlTrabajo(id, t) {
  const r = t.resultado || {};
  const demorado = ['pendiente', 'procesando'].includes(t.estado) && Date.now() - (t.actualizadoEn || t.creadoEn || 0) > 30 * 60 * 1000;
  return `
    <div class="panel__body">
      <div class="ev-cab"><strong>${esc(t.nombre)}</strong>
        <span class="badge">${t.tipo === 'organico' ? 'Orgánico' : 'Anuncio'}</span>
        <span class="badge ev-estado ev-estado--${esc(t.estado)}">${esc(ESTADOS[t.estado] || t.estado)}</span></div>
      <p class="text-soft">${esc(t.creadoPorNombre || '')} · ${t.creadoEn ? new Date(t.creadoEn).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' }) : ''}</p>
      ${t.estado === 'procesando' ? `<p>${esc(t.avance || 'Editando')}… Suele tardar varios minutos.</p>` : ''}
      ${demorado ? '<p class="ev-error">Está tardando demasiado. Elimínalo y vuelve a intentarlo.</p>' : ''}
      ${t.estado === 'error' ? `<p class="ev-error">${esc(t.error || 'No se pudo editar.')}</p>` : ''}
      ${t.estado === 'listo' ? `
        <video class="ev-video" controls playsinline preload="metadata" data-salida="${esc(t.salidaPath)}"></video>
        <p class="text-soft">De ${segundos(r.duracionOriginal || 0)} a ${segundos(r.duracion || 0)} · ${Number(r.cortes) || 0} cortes</p>
        ${Object.values(r.avisos || {}).map(a => `<p class="ev-error">${esc(a)}</p>`).join('')}
        <details><summary>Lo que se escuchó</summary><p class="text-soft">${esc(t.texto || '')}</p></details>` : ''}
      <div class="ev-acciones">
        ${t.estado === 'listo' ? '<a class="btn btn--primary hidden" data-descargar target="_blank" rel="noopener">Descargar</a>' : ''}
        ${['listo', 'error'].includes(t.estado) ? `<button type="button" class="btn btn--ghost" data-ajustar="${esc(id)}">Ajustar</button>` : ''}
        ${t.estado === 'listo' || t.estado === 'error' || demorado ? `<button type="button" class="btn btn--ghost" data-eliminar="${esc(id)}">Eliminar</button>` : ''}
      </div>
    </div>`;
}

// Solo se redibuja la tarjeta que cambió, para no cortar un video que se está reproduciendo.
function pintarLista() {
  const lista = $('ev-lista');
  if (!lista) return;
  const orden = Object.entries(trabajos).sort((a, b) => (b[1].creadoEn || 0) - (a[1].creadoEn || 0));
  const vigentes = new Set(orden.map(([id]) => id));
  lista.querySelectorAll('[data-trabajo]').forEach(el => { if (!vigentes.has(el.dataset.trabajo)) el.remove(); });
  const vacio = $('ev-vacio');
  if (vacio) vacio.classList.toggle('hidden', orden.length > 0);
  orden.forEach(([id, t], i) => {
    let el = lista.querySelector(`[data-trabajo="${CSS.escape(id)}"]`);
    if (!el) { el = document.createElement('section'); el.className = 'panel ev-tarjeta'; el.dataset.trabajo = id; }
    const huella = JSON.stringify([t.estado, t.avance, t.salidaPath, t.error, t.nombre]);
    if (el.dataset.huella !== huella) {
      el.dataset.huella = huella;
      el.innerHTML = htmlTrabajo(id, t);
      conectarTarjeta(el, t);
    }
    if (lista.children[i] !== el) lista.insertBefore(el, lista.children[i] || null);
  });
}

async function conectarTarjeta(el, t) {
  const ajustar = el.querySelector('[data-ajustar]');
  if (ajustar) ajustar.addEventListener('click', () => {
    if (subiendo) return;
    base = { id: ajustar.dataset.ajustar, nombre: t.nombre, videoPath: t.videoPath, musicaPath: t.musicaPath || null };
    const o = t.opciones || {};
    pintarFormulario({ ...o, tipo: t.tipo, nombre: `${t.nombre} (ajustado)`.slice(0, 80), destacadas: Object.values(o.destacadas || {}), correcciones: Object.values(o.correcciones || {}) });
    $('ev-formulario').scrollIntoView({ behavior: 'smooth' });
  });
  const eliminar = el.querySelector('[data-eliminar]');
  if (eliminar) eliminar.addEventListener('click', async () => {
    if (!confirm(`¿Eliminar «${t.nombre}» y sus archivos? No se puede deshacer.`)) return;
    try { await remove(ref(db, `videoEditor/trabajos/${eliminar.dataset.eliminar}`)); }
    catch (err) { console.error(err); alert('Solo puede eliminarlo quien lo creó o la dirección.'); }
  });
  const video = el.querySelector('video[data-salida]');
  if (video) {
    try {
      let url = urls.get(t.salidaPath);
      if (!url) { url = await getDownloadURL(storageRef(storage, t.salidaPath)); urls.set(t.salidaPath, url); }
      video.src = url;
      const a = el.querySelector('[data-descargar]');
      a.href = url; a.classList.remove('hidden');
    } catch (err) { console.error('Editor de video: no se pudo abrir el resultado', err); }
  }
}

/* ---------------- Quién tiene acceso ---------------- */

async function pintarEquipo() {
  const cont = $('ev-equipo');
  if (!cont || !puedeAsignar) return;
  cont.innerHTML = '<details class="panel mb-24"><summary class="panel__header"><strong>Equipo con acceso al editor</strong></summary><div class="panel__body" id="ev-equipo-lista"><p class="text-soft">Cargando…</p></div></details>';
  const caja = $('ev-equipo-lista');
  let miembros = {}, asignados = {};
  try {
    const [m, a] = await Promise.all([get(ref(db, 'equipoTareas/miembros')), get(ref(db, 'videoEditor/acceso'))]);
    miembros = m.val() || {}; asignados = a.val() || {};
  } catch (err) {
    console.error(err);
    caja.innerHTML = '<p class="text-soft">No se pudo cargar el equipo.</p>';
    return;
  }
  const gente = Object.entries(miembros).filter(([, p]) => p && p.activo !== false)
    .sort((a, b) => String(a[1].nombre).localeCompare(String(b[1].nombre), 'es'));
  caja.innerHTML = `
    <p class="text-soft">La dirección y el Director Estratégico siempre tienen acceso. Marca a quién más del equipo se lo das. Para agregar personas: Estrategias › Equipo.</p>
    ${gente.length ? `<ul class="ev-equipo">${gente.map(([clave, p]) => `
      <li><label><input type="checkbox" data-acceso="${esc(clave)}"${asignados[clave] === true ? ' checked' : ''}>
        <span><strong>${esc(p.nombre)}</strong> <span class="text-soft">${esc(p.cargo || '')} · ${esc(p.correo)}</span></span></label></li>`).join('')}</ul>`
      : '<p class="text-soft">Todavía no hay personas en el equipo.</p>'}
    <p class="text-soft" id="ev-equipo-estado" aria-live="polite"></p>`;
  caja.querySelectorAll('[data-acceso]').forEach(chk => chk.addEventListener('change', async () => {
    chk.disabled = true;
    try {
      await set(ref(db, `videoEditor/acceso/${chk.dataset.acceso}`), chk.checked ? true : null);
      $('ev-equipo-estado').textContent = chk.checked ? 'Acceso dado ✓ (lo verá la próxima vez que entre a la app).' : 'Acceso quitado ✓';
    } catch (err) {
      console.error(err);
      chk.checked = !chk.checked;
      $('ev-equipo-estado').textContent = 'No se pudo cambiar el acceso. Intenta de nuevo.';
    }
    chk.disabled = false;
  }));
}

/* ---------------- Entrada ---------------- */

function entrar() {
  const cont = $('editor-video-contenido');
  if (!cont) return;
  if (!acceso || !auth.currentUser) { cont.innerHTML = '<p class="text-soft">No tienes acceso al Editor de Video.</p>'; return; }
  // Si ya está armada (o hay una subida en curso) no se redibuja.
  if ($('ev-formulario')) return;
  cont.innerHTML = `
    <div id="ev-equipo"></div>
    <div id="ev-formulario"></div>
    <h3>Videos del equipo</h3>
    <p class="text-soft" id="ev-vacio">Todavía no hay videos.</p>
    <div id="ev-lista" class="ev-lista"></div>`;
  pintarFormulario(ajustesIniciales());
  pintarEquipo();
  if (dejarDeEscuchar) dejarDeEscuchar();
  dejarDeEscuchar = onValue(query(ref(db, 'videoEditor/trabajos'), orderByChild('creadoEn'), limitToLast(20)),
    (snap) => { trabajos = snap.val() || {}; pintarLista(); },
    (err) => { console.error(err); $('ev-vacio').textContent = 'No se pudo cargar la lista de videos.'; });
}

document.querySelectorAll('.nav-item[data-nav="editor-video"]').forEach(item => item.addEventListener('click', entrar));
