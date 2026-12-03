/* ============================================================
   video-reel.js — "Subir video" en cada propuesta de Reel (solo Laboratorio UNEQ)
   ============================================================
   Desde la propuesta se sube el video grabado, se escriben las instrucciones y se confirma lo que se va a hacer
   (plantilla de la etapa y del tipo + instrucciones, lo prepara el servidor). La edición la hace el servidor de
   video: aquí se crea videoEditor/trabajos/{id} con `reel` (de qué propuesta es) y el resultado aparece en la misma
   propuesta, para verlo, descargarlo y, si es orgánico, publicarlo en la cuenta de UNEQ con un clic. */

import { db, auth, app } from './firebase-config.js';
import { ref, set, push, remove, onValue, query, orderByChild, limitToLast, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/12.17.1/firebase-database.js";
import { getStorage, ref as storageRef, uploadBytesResumable, getDownloadURL, deleteObject }
  from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-functions.js";
import { escaparHtml } from './util-html.js';
import { llamarInstagram, CUENTA_UNEQ } from './instagram-api.js';

const esc = escaparHtml;
const storage = getStorage(app);
const pedir = httpsCallable(getFunctions(app), 'laboratorioEstrategia', { timeout: 120000 });
const TIPOS_VIDEO = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm' };
const MAXIMO = 500 * 1024 * 1024;
const NOMBRE_ETAPA = { atraccion: 'Atracción', conexion: 'Conexión', encuentro: 'Encuentro', venta: 'Venta' };
const NOMBRE_TIPO = { organico: 'Orgánico', pagado: 'Pagado' };
const NIVEL_CORTES = ['Sin cortes', 'Suaves', 'Naturales', 'Rápidos'];
const NIVEL_ZOOM = ['Sin zooms', 'Pocos', 'Algunos', 'Bastantes'];

let trabajos = {};
let escuchando = false;
const cajas = new Set();      // las cajas de video que están en pantalla
const urls = new Map();

function escuchar() {
  if (escuchando) return;
  escuchando = true;
  onValue(query(ref(db, 'videoEditor/trabajos'), orderByChild('creadoEn'), limitToLast(100)),
    (snap) => { trabajos = snap.val() || {}; cajas.forEach(pintar); },
    (err) => { console.error('Videos de Reels: no se pudo leer la lista:', err); escuchando = false; });
}

// Lo llama el Laboratorio UNEQ después de dibujar las propuestas de una generación.
export function conectarVideoReels(contenedor, piezas, info) {
  if (!info || !info.generacionId) return;
  contenedor.querySelectorAll('.lab-propuesta').forEach((card) => {
    const i = Number(card.dataset.i);
    if (!piezas[i] || piezas[i].tipo !== 'reel' || card.querySelector('.lvr')) return;
    const caja = document.createElement('div');
    caja.className = 'lvr';
    caja._info = { ...info, i, piezas };
    card.appendChild(caja);
    cajas.add(caja);
    pintar(caja);
  });
  escuchar();
}

const delReel = (info) => Object.entries(trabajos)
  .filter(([, t]) => t && t.reel && t.reel.generacionId === info.generacionId && Number(t.reel.indice) === info.i)
  .sort((a, b) => (b[1].creadoEn || 0) - (a[1].creadoEn || 0));

function pintar(caja) {
  if (!caja.isConnected && caja.dataset.huella) { cajas.delete(caja); return; }
  const mios = delReel(caja._info);
  const [id, t] = mios[0] || [];
  const publicacion = (t && t.publicacion) || null;
  const huella = JSON.stringify([id, t && t.estado, t && t.avance, t && t.salidaPath, t && t.error, publicacion && publicacion.permalink]);
  if (caja.dataset.huella === huella) return;   // no se redibuja: así no se corta un video que se está viendo
  caja.dataset.huella = huella;
  const boton = (accion, texto, clase = 'btn--ghost') => `<button type="button" class="btn ${clase}" data-lvr="${accion}">${texto}</button>`;
  if (!t) caja.innerHTML = `<div class="lvr__acciones">${boton('subir', '🎬 Subir video', 'btn--primary')}</div>`;
  else if (t.estado === 'pendiente' || t.estado === 'procesando') {
    const demorado = Date.now() - (t.actualizadoEn || t.creadoEn || 0) > 30 * 60 * 1000;
    caja.innerHTML = `<p class="lvr__estado"><span class="lab-spinner"></span> ${t.estado === 'pendiente' ? 'En fila' : `${esc(t.avance || 'Editando')}…`} Suele tardar varios minutos; puedes seguir usando la app.</p>${demorado ? `<div class="lvr__acciones">${boton('eliminar', 'Está tardando demasiado: eliminar')}</div>` : ''}`;
  } else if (t.estado === 'error') {
    caja.innerHTML = `<p class="lab-error">${esc(t.error || 'No se pudo editar el video.')}</p><div class="lvr__acciones">${boton('subir', 'Subir de nuevo', 'btn--primary')}${boton('eliminar', 'Eliminar')}</div>`;
  } else {
    const organico = t.tipo === 'organico';
    caja.innerHTML = `
      <p class="lvr__titulo">✅ Video editado</p>
      <video class="lvr__video" controls playsinline preload="metadata"></video>
      ${Object.values((t.resultado || {}).avisos || {}).map((a) => `<p class="lab-aviso">${esc(a)}</p>`).join('')}
      <div class="lvr__acciones">
        <a class="btn btn--primary hidden" data-descargar target="_blank" rel="noopener">Descargar</a>
        ${organico ? (publicacion && publicacion.permalink !== undefined
          ? `<span class="lvr__publicado">Publicado en Instagram ✓${publicacion.permalink ? ` <a href="${esc(publicacion.permalink)}" target="_blank" rel="noopener noreferrer">Ver</a>` : ''}</span>`
          : boton('publicar', 'Publicar en Instagram', 'btn--primary')) : '<span class="text-soft">Pagado: descárgalo y súbelo en el administrador de anuncios.</span>'}
        ${boton('subir', 'Subir otra versión')}${boton('eliminar', 'Eliminar')}
      </div>
      <p class="lab-error hidden" data-lvr-error></p>`;
    ponerVideo(caja, t);
  }
  caja.querySelectorAll('[data-lvr]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.lvr === 'subir') abrirVentana(caja._info);
    else if (b.dataset.lvr === 'eliminar') eliminar(id, t);
    else publicar(caja, b, id);
  }));
}

async function ponerVideo(caja, t) {
  try {
    let url = urls.get(t.salidaPath);
    if (!url) { url = await getDownloadURL(storageRef(storage, t.salidaPath)); urls.set(t.salidaPath, url); }
    const v = caja.querySelector('video');
    const a = caja.querySelector('[data-descargar]');
    if (v) v.src = url;
    if (a) { a.href = url; a.classList.remove('hidden'); }
  } catch (err) { console.error('Videos de Reels: no se pudo abrir el resultado:', err); }
}

async function eliminar(id, t) {
  if (!confirm(`¿Eliminar «${t.nombre}» y sus archivos? No se puede deshacer.`)) return;
  try { await remove(ref(db, `videoEditor/trabajos/${id}`)); }
  catch (err) { console.error(err); alert('Solo puede eliminarlo quien lo creó o el Director Estratégico.'); }
}

async function publicar(caja, boton, id) {
  const pieza = caja._info.piezas[caja._info.i];
  const texto = String(pieza.descripcion || '');
  if (!confirm(`Se publicará este video como Reel en la cuenta de Instagram de UNEQ, con este texto:\n\n${texto.slice(0, 600)}${texto.length > 600 ? '…' : ''}\n\n¿Publicar ahora?`)) return;
  const error = caja.querySelector('[data-lvr-error]');
  error.classList.add('hidden');
  boton.disabled = true;
  boton.textContent = 'Publicando… (1 o 2 minutos)';
  try {
    const r = await llamarInstagram('publicarReel', { cuenta: CUENTA_UNEQ, trabajoId: id, caption: texto }, 380000);
    boton.outerHTML = `<span class="lvr__publicado">Publicado en Instagram ✓${r.permalink ? ` <a href="${esc(r.permalink)}" target="_blank" rel="noopener noreferrer">Ver</a>` : ''}</span>`;
  } catch (err) {
    console.error('Videos de Reels: no se pudo publicar:', err);
    error.textContent = (err && err.message) || 'No se pudo publicar.';
    error.classList.remove('hidden');
    boton.disabled = false;
    boton.textContent = 'Publicar en Instagram';
  }
}

/* ---------------- Ventana: video, instrucciones, revisión y confirmación ---------------- */

function htmlResumen(r, tipo) {
  const o = r.opciones;
  const filas = [
    ['Cortes de pausas', NIVEL_CORTES[o.cortes]], ['Zooms', NIVEL_ZOOM[o.zoom]], ['Subtítulos', o.subtitulos ? 'Sí' : 'No'],
    ['Mejorar imagen y voz', [o.mejoraImagen ? 'imagen' : '', o.mejoraAudio ? 'voz' : ''].filter(Boolean).join(' y ') || 'No'],
    ['Gancho inicial', o.gancho || 'Sin gancho'], ['Nombre de campaña', o.etiqueta || '—'], ['Frases en grande', (o.destacadas || []).join(' · ') || '—'],
    ['Música', r.musica ? `${r.musica.nombre} (volumen ${o.volumenMusica})` : 'Sin música'],
    ['Pantalla final', o.cierre.activo ? `${o.cierre.titulo} ${o.cierre.bajada}`.trim() : 'Sin cierre']
  ];
  return `
    <p>${esc(r.resumen || 'Esto es lo que se aplicará:')}</p>
    <dl class="lvr-ventana__resumen">${filas.map(([n, v]) => `<div><dt>${n}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${r.noSePuede.length ? `<p class="lab-aviso">El editor todavía no puede: ${r.noSePuede.map(esc).join('; ')}.</p>` : ''}
    ${tipo === 'pagado' ? '' : '<p class="text-soft">Cuando esté listo podrás verlo y publicarlo con un clic.</p>'}`;
}

function abrirVentana(info) {
  const pieza = info.piezas[info.i];
  const tipoDado = NOMBRE_TIPO[info.tipoContenido] ? info.tipoContenido : '';
  const fondo = document.createElement('div');
  fondo.className = 'lvr-ventana';
  fondo.innerHTML = `
    <div class="lvr-ventana__caja" role="dialog" aria-modal="true" aria-label="Subir video del Reel">
      <h4>Subir video</h4>
      <p class="text-soft">${esc(pieza.titulo || 'Reel')} · Plantilla de <strong>${esc(NOMBRE_ETAPA[info.etapa] || info.etapa)}</strong>${tipoDado ? ` · <strong>${NOMBRE_TIPO[tipoDado]}</strong>` : ''}</p>
      <div data-paso="datos">
        ${tipoDado ? '' : '<label class="lvr-campo"><span>¿Orgánico o pagado?</span><select data-tipo><option value="organico">Orgánico</option><option value="pagado">Pagado</option></select></label>'}
        <label class="lvr-campo"><span>Video grabado (MP4 o MOV, hasta 5 minutos y 500 MB)</span><input type="file" data-archivo accept=".mp4,.mov,.m4v,.webm,video/*"></label>
        <label class="lvr-campo"><span>Instrucciones para este video (opcional)</span><textarea data-instrucciones rows="4" maxlength="2000" placeholder="Ej: corta las pausas largas, destaca la frase «sin sacrificar tu paz», sin pantalla final."></textarea></label>
      </div>
      <div data-paso="resumen" class="hidden"></div>
      <p class="lab-error hidden" data-error></p>
      <p class="text-soft" data-progreso aria-live="polite"></p>
      <div class="lvr__acciones">
        <button type="button" class="btn btn--primary" data-principal>Revisar edición</button>
        <button type="button" class="btn btn--ghost hidden" data-volver>Cambiar instrucciones</button>
        <button type="button" class="btn btn--ghost" data-cerrar>Cancelar</button>
      </div>
    </div>`;
  (document.getElementById('view-laboratorio-ia') || document.body).appendChild(fondo);
  const q = (s) => fondo.querySelector(s);
  const principal = q('[data-principal]');
  let preparado = null;
  let ocupado = false;
  const cerrar = () => { if (!ocupado) fondo.remove(); };
  const fallo = (texto) => { q('[data-error]').textContent = texto; q('[data-error]').classList.remove('hidden'); };
  const paso = (resumen) => {
    q('[data-paso="datos"]').classList.toggle('hidden', resumen);
    q('[data-paso="resumen"]').classList.toggle('hidden', !resumen);
    q('[data-volver]').classList.toggle('hidden', !resumen);
    principal.textContent = resumen ? 'Confirmar y editar' : 'Revisar edición';
  };
  q('[data-cerrar]').addEventListener('click', cerrar);
  fondo.addEventListener('click', (ev) => { if (ev.target === fondo) cerrar(); });
  q('[data-volver]').addEventListener('click', () => { preparado = null; paso(false); });

  principal.addEventListener('click', async () => {
    q('[data-error]').classList.add('hidden');
    const archivo = q('[data-archivo]').files[0];
    const tipo = tipoDado || q('[data-tipo]').value;
    const ext = archivo ? (archivo.name.split('.').pop() || '').toLowerCase() : '';
    if (!archivo) return fallo('Elige el video que grabaste.');
    if (!TIPOS_VIDEO[ext]) return fallo('Formato no admitido. Sube un MP4 o MOV.');
    if (archivo.size >= MAXIMO) return fallo('El video pesa demasiado (máximo 500 MB).');
    ocupado = true;
    principal.disabled = true;
    if (!preparado) {
      principal.textContent = 'Preparando…';
      try {
        const r = await pedir({ etapa: 'video', accion: 'preparar', etapa_video: info.etapa, tipo, instrucciones: q('[data-instrucciones]').value.trim(), guion: { titulo: pieza.titulo || '', guion: pieza.guion || '', textoPantalla: pieza.textoPantalla || '' } });
        preparado = r.data;
        q('[data-paso="resumen"]').innerHTML = htmlResumen(preparado, tipo);
        paso(true);
      } catch (err) {
        console.error('Videos de Reels: no se pudo preparar la edición:', err);
        paso(false);
        fallo(err.code && String(err.code).startsWith('functions/') && err.message ? err.message : 'No se pudo preparar la edición. Intenta de nuevo.');
      }
      ocupado = false;
      principal.disabled = false;
      return;
    }
    let subido = '';
    try {
      const uid = auth.currentUser.uid;
      const nuevo = push(ref(db, 'videoEditor/trabajos'));
      const videoPath = `video-editor/${uid}/${nuevo.key}/original.${ext}`;
      await new Promise((resolve, reject) => {
        const tarea = uploadBytesResumable(storageRef(storage, videoPath), archivo, { contentType: TIPOS_VIDEO[ext] });
        tarea.on('state_changed', (s) => { q('[data-progreso]').textContent = `Subiendo el video: ${Math.round(100 * s.bytesTransferred / s.totalBytes)}%`; }, reject, resolve);
      });
      subido = videoPath;
      const trabajo = {
        nombre: String(pieza.titulo || 'Reel').slice(0, 80), tipo: tipo === 'pagado' ? 'anuncio' : 'organico', opciones: preparado.opciones, videoPath,
        estado: 'pendiente', creadoPor: uid, creadoEn: serverTimestamp(), creadoPorNombre: (auth.currentUser.displayName || auth.currentUser.email || '').slice(0, 80),
        reel: { generacionId: info.generacionId, indice: info.i, etapa: info.etapa, tipoContenido: tipo }
      };
      if (preparado.musica) trabajo.musicaPath = preparado.musica.path;
      await set(nuevo, trabajo);
      ocupado = false;
      fondo.remove();
    } catch (err) {
      console.error('Videos de Reels: no se pudo enviar el video:', err);
      if (subido) await deleteObject(storageRef(storage, subido)).catch(() => {});
      q('[data-progreso]').textContent = '';
      fallo('No se pudo subir el video. Revisa tu conexión y tu acceso, e intenta de nuevo.');
      ocupado = false;
      principal.disabled = false;
    }
  });
}
